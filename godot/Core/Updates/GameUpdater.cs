using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace ShandalarModern.Updates;

public enum UpdateState
{
    /// <summary>Not looked yet.</summary>
    Idle,
    Checking,
    /// <summary>The running version is the newest.</summary>
    Current,
    Available,
    Downloading,
    /// <summary>The new files are in place. The next start runs them.</summary>
    Installed,
    /// <summary>The last try failed, and the game's folder is as it was.</summary>
    Failed,
    /// <summary>There is a newer version, but the game's folder can't be written.</summary>
    CantInstall,
    GoingBack,
    /// <summary>The previous version's files are back. The next start runs them.</summary>
    WentBack,
}

public enum UpdateProblem { None, NoConnection, NoRelease, NotSigned, Damaged, OtherPlatform, CantWrite, Cancelled }

/// <summary>
/// Looks for a newer release, downloads the files that differ from the game's folder and swaps them in, all
/// or nothing. Every file is checked against a list that the game's key signed before anything changes.
/// The work runs on other threads and never throws. Whoever shows it reads <see cref="State"/> each frame.
/// Saves are not in the game's folder, so an update never touches them.
/// <para>
/// Godot opens its pack again for every file it loads. Once <see cref="Restart"/> is true, the pack on disk is
/// not the one this run started with, so nothing more may be loaded: the game has to be closed.
/// </para>
/// </summary>
public sealed class GameUpdater(string folder, string platform, GameVersion running, string publicKey, IReleaseSource source)
{
    public const string StagingName = "update-staging";
    public const string PreviousName = "previous";
    private const string VersionFile = "version.txt";
    /// <summary>In the previous folder: the files the update added, which had nothing in their place.</summary>
    private const string AddedFile = "added.txt";

    private readonly Lock _lock = new();
    private CancellationTokenSource _stop = new();
    private UpdateManifest? _manifest;
    private List<ManifestFile> _plan = [];
    private long _downloaded;

    public GameVersion Running => running;
    public UpdateState State { get; private set; }
    public UpdateProblem Problem { get; private set; }
    /// <summary>The newer version, or the one gone back to.</summary>
    public GameVersion Offered { get; private set; }
    /// <summary>The files that differ, in bytes.</summary>
    public long DownloadSize { get; private set; }
    public long Downloaded => Interlocked.Read(ref _downloaded);

    public string Staging => Path.Combine(folder, StagingName);
    public string Previous => Path.Combine(folder, PreviousName);

    public bool Busy => State is UpdateState.Checking or UpdateState.Downloading or UpdateState.GoingBack;
    /// <summary>The files on disk are no longer the ones that are running.</summary>
    public bool Restart => State is UpdateState.Installed or UpdateState.WentBack;
    public bool CanCheck => !Busy && !Restart;
    public bool CanUpdate => State == UpdateState.Available || (State == UpdateState.Failed && _manifest is not null);
    public bool CanGoBack => !Busy && !Restart && PreviousVersion is not null;

    /// <summary>The version the last update replaced, while its files are kept.</summary>
    public GameVersion? PreviousVersion
    {
        get
        {
            try { return GameVersion.TryParse(File.ReadAllText(Path.Combine(Previous, VersionFile)), out var version) ? version : null; }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
        }
    }

    // -- Looking ---------------------------------------------------------------------------------------------

    public Task CheckAsync()
    {
        if (!Begin(UpdateState.Checking, () => CanCheck)) return Task.CompletedTask;
        return Work(async stop =>
        {
            _manifest = null;
            var json = await source.ReadLatestAsync(UpdateManifest.FileName(platform), stop);
            var signature = await source.ReadLatestAsync(UpdateManifest.SignatureName(platform), stop);
            if (!ReleaseSigning.Verify(json, Encoding.UTF8.GetString(signature), publicKey)) { Set(UpdateState.Failed, UpdateProblem.NotSigned); return; }
            var manifest = UpdateManifest.FromJson(Encoding.UTF8.GetString(json));
            if (manifest.Platform != platform) { Set(UpdateState.Failed, UpdateProblem.OtherPlatform); return; }
            Offered = manifest.Number;
            if (Offered <= running) { Set(UpdateState.Current); return; }
            var plan = new List<ManifestFile>();
            foreach (var file in manifest.Files)
            {
                stop.ThrowIfCancellationRequested();
                if (!file.Matches(Path.Combine(folder, file.Path))) plan.Add(file);
            }
            (_manifest, _plan, DownloadSize) = (manifest, plan, plan.Sum(f => f.Size));
            Interlocked.Exchange(ref _downloaded, 0);
            Set(CanWrite() ? UpdateState.Available : UpdateState.CantInstall);
        });
    }

    private bool CanWrite()
    {
        try
        {
            Directory.CreateDirectory(Staging);
            var probe = Path.Combine(Staging, "probe");
            File.WriteAllText(probe, "");
            File.Delete(probe);
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
    }

    // -- Updating --------------------------------------------------------------------------------------------

    public Task UpdateAsync()
    {
        if (!Begin(UpdateState.Downloading, () => CanUpdate)) return Task.CompletedTask;
        return Work(async stop =>
        {
            Interlocked.Exchange(ref _downloaded, 0);
            var staged = Path.Combine(Staging, _manifest!.Version);
            foreach (var file in _plan) await FetchAsync(file, Path.Combine(staged, file.Path), stop);
            stop.ThrowIfCancellationRequested();
            Install(staged);
            TryDelete(Staging);
            Set(UpdateState.Installed);
        });
    }

    /// <summary>Stops looking or downloading. What has arrived is kept for the next try.</summary>
    public void Cancel()
    {
        lock (_lock) if (Busy) _stop.Cancel();
    }

    private async Task FetchAsync(ManifestFile file, string staged, CancellationToken stop)
    {
        if (file.Matches(staged))
        {
            Interlocked.Add(ref _downloaded, file.Size);
            return;
        }
        Directory.CreateDirectory(Path.GetDirectoryName(staged)!);
        var part = $"{staged}.part";
        long got = 0;
        try
        {
            await using (var into = File.Create(part))
                await source.DownloadAsync(file.Release, file.Asset, into, piece =>
                {
                    got += piece;
                    Interlocked.Add(ref _downloaded, piece);
                    if (got > file.Size) throw new InvalidDataException($"More arrived than {file.Path} is");
                }, stop);
            if (!file.Matches(part)) throw new InvalidDataException($"{file.Path} arrived damaged");
            File.Move(part, staged, overwrite: true);
        }
        catch (Exception e)
        {
            Interlocked.Add(ref _downloaded, -got);
            TryDelete(part);
            // The list has it, so the release is broken, not missing.
            if (e is ReleaseUnavailableException { Status: 404 }) throw new InvalidDataException($"{file.Path} is missing from {file.Release}", e);
            throw;
        }
    }

    /// <summary>
    /// Moves each old file into the previous folder and each new one into its place. That works while the
    /// game runs, on Windows too. If one move fails, all of them are undone.
    /// </summary>
    private void Install(string staged)
    {
        // The version before last waits next to the staging until this one is in.
        var older = Path.Combine(Staging, "older");
        TryDelete(older);
        if (Directory.Exists(Previous)) Directory.Move(Previous, older);
        var moves = new Moves();
        try
        {
            Directory.CreateDirectory(Previous);
            var added = new List<string>();
            foreach (var file in _plan)
            {
                var target = Path.Combine(folder, file.Path);
                if (File.Exists(target)) moves.Move(target, Path.Combine(Previous, file.Path));
                else added.Add(file.Path);
                moves.Move(Path.Combine(staged, file.Path), target);
                if (file.Exec && !OperatingSystem.IsWindows())
                    File.SetUnixFileMode(target, File.GetUnixFileMode(target) | UnixFileMode.UserExecute | UnixFileMode.GroupExecute | UnixFileMode.OtherExecute);
            }
            File.WriteAllLines(Path.Combine(Previous, AddedFile), added);
            File.WriteAllText(Path.Combine(Previous, VersionFile), running.ToString());
        }
        catch
        {
            moves.Undo();
            TryDelete(Previous);
            if (Directory.Exists(older)) Directory.Move(older, Previous);
            throw;
        }
    }

    // -- Going back ------------------------------------------------------------------------------------------

    /// <summary>Puts the previous version's files back and takes away the ones the update added.</summary>
    public Task GoBackAsync()
    {
        if (!Begin(UpdateState.GoingBack, () => CanGoBack)) return Task.CompletedTask;
        return Work(_ =>
        {
            var back = PreviousVersion!.Value;
            var newer = Path.Combine(Staging, "newer");
            TryDelete(newer);
            var kept = Directory.GetFiles(Previous, "*", SearchOption.AllDirectories).Select(f => Path.GetRelativePath(Previous, f).Replace('\\', '/'))
                .Where(p => p is not (VersionFile or AddedFile)).ToArray();
            var added = File.ReadAllLines(Path.Combine(Previous, AddedFile)).Where(ManifestFile.IsSafePath);
            var moves = new Moves();
            try
            {
                foreach (var path in kept.Concat(added))
                    if (File.Exists(Path.Combine(folder, path))) moves.Move(Path.Combine(folder, path), Path.Combine(newer, path));
                foreach (var path in kept) moves.Move(Path.Combine(Previous, path), Path.Combine(folder, path));
            }
            catch
            {
                moves.Undo();
                throw;
            }
            TryDelete(Previous);
            TryDelete(Staging);
            Offered = back;
            Set(UpdateState.WentBack);
            return Task.CompletedTask;
        });
    }

    // -- The rest --------------------------------------------------------------------------------------------

    /// <summary>File moves that can be undone together.</summary>
    private sealed class Moves
    {
        private readonly Stack<(string From, string To)> _done = [];

        public void Move(string from, string to)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(to)!);
            File.Move(from, to);
            _done.Push((from, to));
        }

        public void Undo()
        {
            while (_done.TryPop(out var move)) File.Move(move.To, move.From);
        }
    }

    private bool Begin(UpdateState state, Func<bool> allowed)
    {
        lock (_lock)
        {
            if (!allowed()) return false;
            _stop = new();
            Set(state);
            return true;
        }
    }

    private Task Work(Func<CancellationToken, Task> work)
    {
        var stop = _stop.Token;
        return Task.Run(async () =>
        {
            try { await work(stop); }
            catch (Exception e)
            {
                Set(UpdateState.Failed, e switch
                {
                    OperationCanceledException when stop.IsCancellationRequested => UpdateProblem.Cancelled,
                    ReleaseUnavailableException { Status: 404 } => UpdateProblem.NoRelease,
                    ReleaseUnavailableException or HttpRequestException or OperationCanceledException or HttpIOException => UpdateProblem.NoConnection,
                    IOException { InnerException: System.Net.Sockets.SocketException } => UpdateProblem.NoConnection,
                    InvalidDataException or FormatException => UpdateProblem.Damaged,
                    IOException or UnauthorizedAccessException => UpdateProblem.CantWrite,
                    _ => UpdateProblem.Damaged,
                });
            }
        });
    }

    private void Set(UpdateState state, UpdateProblem problem = UpdateProblem.None)
    {
        lock (_lock) (Problem, State) = (problem, state);
    }

    /// <summary>Deletes a file or folder. If it can't, the next update will: nothing ever runs from there.</summary>
    private static void TryDelete(string path)
    {
        try
        {
            if (Directory.Exists(path)) Directory.Delete(path, recursive: true);
            else File.Delete(path);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
