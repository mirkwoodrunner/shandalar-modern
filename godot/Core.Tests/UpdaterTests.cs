using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using NUnit.Framework;
using ShandalarModern.Updates;

namespace ShandalarModern.Tests;

/// <summary>The game updating itself, against releases in a temporary folder signed with a key made for the test.</summary>
[FixtureLifeCycle(LifeCycle.InstancePerTestCase)]
public class UpdaterTests
{
    private const string Pack = "ShandalarModern.pck";
    private const string Exe = "ShandalarModern.exe";
    private const string Core = "data_ShandalarModern.Godot_windows_x86_64/ShandalarModern.Core.dll";

    private readonly string _root = Path.Combine(Path.GetTempPath(), $"shandalar-updates-{Guid.NewGuid():N}");
    private readonly (string Private, string Public) _key = ReleaseSigning.NewKey();
    private UpdateManifest? _last;

    private string Game => Path.Combine(_root, "game");
    private string Releases => Path.Combine(_root, "releases");

    [TearDown]
    public void Clean()
    {
        if (Directory.Exists(_root)) Directory.Delete(_root, recursive: true);
    }

    private static Dictionary<string, string> Build(string pack, string core = "core 1", string exe = "engine 1") => new() { [Pack] = pack, [Core] = core, [Exe] = exe };

    private static void Write(string folder, string path, string text)
    {
        var file = Path.Combine(folder, path);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, text);
    }

    /// <summary>Makes a release the way the release tool does.</summary>
    private UpdateManifest Release(string version, Dictionary<string, string> files, bool install = false, string? key = null)
    {
        var build = Path.Combine(_root, "builds", version);
        foreach (var (path, text) in files)
        {
            Write(build, path, text);
            if (install) Write(Game, path, text);
        }
        _last = ReleaseBuilder.Describe(build, GameVersion.Parse(version), UpdateManifest.Windows, _last);
        ReleaseBuilder.CopyAssets(build, _last, Path.Combine(Releases, _last.Tag));
        Publish(_last, key);
        return _last;
    }

    private void Publish(UpdateManifest manifest, string? key = null)
    {
        Write(Path.Combine(Releases, manifest.Tag), UpdateManifest.FileName(UpdateManifest.Windows), manifest.ToJson());
        Write(Path.Combine(Releases, manifest.Tag), UpdateManifest.SignatureName(UpdateManifest.Windows),
            ReleaseSigning.Sign(Encoding.UTF8.GetBytes(manifest.ToJson()), key ?? _key.Private));
    }

    private GameUpdater Updater(string running, IReleaseSource? source = null, string? key = null) =>
        new(Game, UpdateManifest.Windows, GameVersion.Parse(running), key ?? _key.Public, source ?? new FolderReleases(Releases));

    /// <summary>The files in the game's folder and what is in them, without the staging.</summary>
    private Dictionary<string, string> Files(bool previous = false) => Directory.GetFiles(Game, "*", SearchOption.AllDirectories)
        .Select(f => Path.GetRelativePath(Game, f).Replace('\\', '/'))
        .Where(p => !p.StartsWith(GameUpdater.StagingName) && (previous || !p.StartsWith(GameUpdater.PreviousName)))
        .ToDictionary(p => p, p => File.ReadAllText(Path.Combine(Game, p)));

    private static void Failed(GameUpdater updater, UpdateProblem problem) =>
        Assert.That((updater.State, updater.Problem), Is.EqualTo((UpdateState.Failed, problem)));

    // -- Looking ---------------------------------------------------------------------------------------------

    [Test]
    public async Task The_newest_version_has_nothing_to_offer()
    {
        Release("0.1.0", Build("pack 1"), install: true);
        var updater = Updater("0.1.0");
        await updater.CheckAsync();
        Assert.That(updater.State, Is.EqualTo(UpdateState.Current));
        Assert.That(updater.CanUpdate, Is.False);
        Assert.That(UpdateText.Notice(updater), Is.Null);
    }

    [Test]
    public async Task A_newer_version_is_offered_with_only_what_differs()
    {
        Release("0.9.0", Build("pack 1"), install: true);
        Release("0.10.0", Build("pack 2, longer"));
        var updater = Updater("0.9.0");
        await updater.CheckAsync();
        Assert.That(updater.State, Is.EqualTo(UpdateState.Available));
        Assert.That(updater.DownloadSize, Is.EqualTo("pack 2, longer".Length));
        Assert.That(UpdateText.Notice(updater), Is.EqualTo("Version 0.10.0 is ready (0.1 MB)"));
    }

    [Test]
    public async Task A_release_not_signed_with_the_games_key_is_refused()
    {
        Release("0.1.0", Build("pack 1"), install: true);
        var manifest = Release("0.2.0", Build("pack 2"), key: ReleaseSigning.NewKey().Private);
        var updater = Updater("0.1.0");
        await updater.CheckAsync();
        Failed(updater, UpdateProblem.NotSigned);
        await updater.UpdateAsync();
        Assert.That(Files()[Pack], Is.EqualTo("pack 1"));

        // The same for a list that was changed after it was signed, and for a game without a key.
        Publish(manifest);
        File.AppendAllText(Path.Combine(Releases, "v0.2.0", UpdateManifest.FileName(UpdateManifest.Windows)), " ");
        await updater.CheckAsync();
        Failed(updater, UpdateProblem.NotSigned);
        Publish(manifest);
        var keyless = Updater("0.1.0", key: "");
        await keyless.CheckAsync();
        Failed(keyless, UpdateProblem.NotSigned);
    }

    [Test]
    public async Task A_release_for_another_system_is_refused()
    {
        Release("0.1.0", Build("pack 1"), install: true);
        Publish(Release("0.2.0", Build("pack 2")) with { Platform = UpdateManifest.Linux });
        var updater = Updater("0.1.0");
        await updater.CheckAsync();
        Failed(updater, UpdateProblem.OtherPlatform);
    }

    [Test]
    public async Task Without_a_connection_or_a_release_the_start_screen_stays_quiet()
    {
        var updater = Updater("0.1.0");
        await updater.CheckAsync();
        Failed(updater, UpdateProblem.NoRelease);
        Assert.That(UpdateText.Notice(updater), Is.Null);
        var offline = Updater("0.1.0", new FolderReleases(Releases) { Offline = true });
        await offline.CheckAsync();
        Failed(offline, UpdateProblem.NoConnection);
        Assert.That(UpdateText.Notice(offline), Is.Null);
        Assert.That(offline.CanUpdate, Is.False);
        Assert.That(offline.CanCheck, Is.True);
    }

    [Test]
    public async Task A_folder_that_cant_be_written_is_found_before_anything_downloads()
    {
        Release("0.1.0", Build("pack 1"), install: true);
        Release("0.2.0", Build("pack 2"));
        Write(Game, GameUpdater.StagingName, "a file where the staging folder goes");
        var updater = Updater("0.1.0");
        await updater.CheckAsync();
        Assert.That(updater.State, Is.EqualTo(UpdateState.CantInstall));
        Assert.That(updater.CanUpdate, Is.False);
    }

    // -- Updating --------------------------------------------------------------------------------------------

    [Test]
    public async Task An_update_swaps_in_the_new_files_and_keeps_the_old_ones()
    {
        Release("0.1.0", Build("pack 1"), install: true);
        Release("0.2.0", Build("pack 2", core: "core 2"));
        Write(Game, "notes.txt", "mine");
        var updater = Updater("0.1.0");
        await updater.CheckAsync();
        await updater.UpdateAsync();
        Assert.That(updater.State, Is.EqualTo(UpdateState.Installed), updater.Problem.ToString());
        Assert.That(Files(), Is.EquivalentTo(new Dictionary<string, string>(Build("pack 2", core: "core 2")) { ["notes.txt"] = "mine" }));
        Assert.That(File.ReadAllText(Path.Combine(updater.Previous, Pack)), Is.EqualTo("pack 1"));
        Assert.That(File.ReadAllText(Path.Combine(updater.Previous, Core)), Is.EqualTo("core 1"));
        Assert.That(File.Exists(Path.Combine(updater.Previous, Exe)), Is.False);
        Assert.That(Directory.Exists(updater.Staging), Is.False);
        Assert.That((updater.Restart, updater.CanCheck, updater.CanUpdate, updater.CanGoBack), Is.EqualTo((true, false, false, false)));

        var restarted = Updater("0.2.0");
        await restarted.CheckAsync();
        Assert.That(restarted.State, Is.EqualTo(UpdateState.Current));
        Assert.That(restarted.PreviousVersion, Is.EqualTo(GameVersion.Parse("0.1.0")));
    }

    [Test]
    public async Task Several_versions_behind_each_file_comes_from_the_release_that_holds_it()
    {
        Release("0.1.0", Build("pack 1"), install: true);
        Release("0.2.0", Build("pack 2"));
        Release("0.3.0", Build("pack 2", core: "core 3"));
        var source = new Watched(new(Releases));
        var updater = Updater("0.1.0", source);
        await updater.CheckAsync();
        await updater.UpdateAsync();
        Assert.That(source.Downloads, Is.EquivalentTo(new[] { $"v0.2.0 {Pack}", "v0.3.0 ShandalarModern.Core.dll" }));
        Assert.That(Files(), Is.EquivalentTo(Build("pack 2", core: "core 3")));
    }

    [TestCase("pack X", Description = "The same size but other bytes")]
    [TestCase("pack 2 and much more")]
    [TestCase("p")]
    [TestCase(null, Description = "Missing from the release")]
    public async Task A_damaged_file_leaves_the_game_as_it_was(string? arrives)
    {
        Release("0.1.0", Build("pack 1"), install: true);
        var asset = Path.Combine(Releases, "v0.2.0", Release("0.2.0", Build("pack 2", core: "core 2")).Find(Pack)!.Asset);
        if (arrives is null) File.Delete(asset);
        else File.WriteAllText(asset, arrives);
        var before = Files(previous: true);
        var updater = Updater("0.1.0");
        await updater.CheckAsync();
        await updater.UpdateAsync();
        Failed(updater, UpdateProblem.Damaged);
        Assert.That(Files(previous: true), Is.EquivalentTo(before));

        File.WriteAllText(asset, "pack 2");
        await updater.UpdateAsync();
        Assert.That(updater.State, Is.EqualTo(UpdateState.Installed));
        Assert.That(updater.Downloaded, Is.EqualTo(updater.DownloadSize));
    }

    [Test]
    public async Task A_lost_connection_keeps_what_arrived_for_the_next_try()
    {
        Release("0.1.0", Build("pack 1"), install: true);
        Release("0.2.0", Build("pack 2", core: "core 2"));
        var source = new Watched(new(Releases)) { LoseAfter = 1 };
        var updater = Updater("0.1.0", source);
        await updater.CheckAsync();
        await updater.UpdateAsync();
        Failed(updater, UpdateProblem.NoConnection);
        Assert.That(Files(), Is.EquivalentTo(Build("pack 1")));

        source.LoseAfter = int.MaxValue;
        source.Downloads.Clear();
        await updater.UpdateAsync();
        Assert.That(updater.State, Is.EqualTo(UpdateState.Installed));
        Assert.That(source.Downloads, Has.Count.EqualTo(1));
    }

    [Test]
    public async Task A_download_can_be_stopped_and_tried_again()
    {
        var large = new string('p', 600_000);
        Release("0.1.0", Build("pack 1"), install: true);
        Release("0.2.0", Build(large));
        var updater = Updater("0.1.0", new FolderReleases(Releases) { Pause = TimeSpan.FromMilliseconds(30) });
        await updater.CheckAsync();
        var update = updater.UpdateAsync();
        Assert.That(() => updater.Downloaded, Is.GreaterThan(0).After(5000, 5));
        updater.Cancel();
        await update;
        Failed(updater, UpdateProblem.Cancelled);
        Assert.That(Files(previous: true), Is.EquivalentTo(Build("pack 1")));
        await updater.UpdateAsync();
        Assert.That(Files(), Is.EquivalentTo(Build(large)));
    }

    [Test]
    [Platform("Win", Reason = "Only Windows refuses to move an open file")]
    public async Task A_swap_that_fails_halfway_is_undone()
    {
        Release("0.1.0", Build("pack 1"), install: true);
        Write(Game, "previous/ShandalarModern.pck", "pack 0");
        Write(Game, "previous/version.txt", "0.0.9");
        Release("0.2.0", Build("pack 2", core: "core 2", exe: "engine 2"));
        var before = Files(previous: true);
        var updater = Updater("0.1.0");
        await updater.CheckAsync();
        // The last of the three, so the other two are in by then.
        await using (new FileStream(Path.Combine(Game, Core), FileMode.Open, FileAccess.Read, FileShare.Read)) await updater.UpdateAsync();
        Failed(updater, UpdateProblem.CantWrite);
        Assert.That(Files(previous: true), Is.EquivalentTo(before));
        await updater.UpdateAsync();
        Assert.That(updater.State, Is.EqualTo(UpdateState.Installed));
    }

    // -- Going back ------------------------------------------------------------------------------------------

    [Test]
    public async Task Going_back_restores_the_old_files_and_takes_away_the_added_ones()
    {
        Release("0.1.0", Build("pack 1"), install: true);
        Release("0.2.0", new(Build("pack 2", core: "core 2")) { ["data/New.dll"] = "new" });
        var updater = Updater("0.1.0");
        Assert.That(updater.CanGoBack, Is.False);
        await updater.CheckAsync();
        await updater.UpdateAsync();
        Assert.That(Files(), Does.ContainKey("data/New.dll"));

        var restarted = Updater("0.2.0");
        Assert.That(restarted.CanGoBack, Is.True);
        await restarted.GoBackAsync();
        Assert.That(restarted.State, Is.EqualTo(UpdateState.WentBack), restarted.Problem.ToString());
        Assert.That(restarted.Restart, Is.True);
        Assert.That(Files(previous: true), Is.EquivalentTo(Build("pack 1")));

        var older = Updater("0.1.0");
        await older.CheckAsync();
        Assert.That(older.State, Is.EqualTo(UpdateState.Available));
    }

    [Test]
    [Platform("Win", Reason = "Only Windows refuses to move an open file")]
    public async Task Going_back_that_fails_halfway_is_undone()
    {
        Release("0.1.0", Build("pack 1"), install: true);
        Release("0.2.0", Build("pack 2", core: "core 2"));
        var updater = Updater("0.1.0");
        await updater.CheckAsync();
        await updater.UpdateAsync();
        var before = Files(previous: true);
        var restarted = Updater("0.2.0");
        await using (new FileStream(Path.Combine(Game, Core), FileMode.Open, FileAccess.Read, FileShare.Read)) await restarted.GoBackAsync();
        Failed(restarted, UpdateProblem.CantWrite);
        Assert.That(Files(previous: true), Is.EquivalentTo(before));
        Assert.That(restarted.CanGoBack, Is.True);
    }

    [Test]
    public void A_file_that_GitHub_would_rename_is_not_released()
    {
        var files = new Dictionary<string, string>(Build("pack 1")) { ["licenses/V8 LICENSE.txt"] = "text" };
        Assert.That(() => Release("0.1.0", files), Throws.InvalidOperationException.With.Message.Contains("licenses/V8 LICENSE.txt"));
        Assert.That(Directory.Exists(Path.Combine(Releases, "v0.1.0")), Is.False);
    }

    /// <summary>Notes each download, and can lose the connection after so many.</summary>
    private sealed class Watched(FolderReleases inner) : IReleaseSource
    {
        public List<string> Downloads { get; } = [];
        public int LoseAfter { get; set; } = int.MaxValue;

        public Task<byte[]> ReadLatestAsync(string name, CancellationToken stop) => inner.ReadLatestAsync(name, stop);

        public Task DownloadAsync(string tag, string asset, Stream into, Action<long> read, CancellationToken stop)
        {
            inner.Offline = Downloads.Count >= LoseAfter;
            Downloads.Add($"{tag} {asset[65..]}");
            return inner.DownloadAsync(tag, asset, into, read, stop);
        }
    }
}
