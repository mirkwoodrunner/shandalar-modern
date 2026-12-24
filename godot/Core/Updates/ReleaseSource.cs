using System;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;

namespace ShandalarModern.Updates;

/// <summary>Where releases are read from. Everything throws on failure.</summary>
public interface IReleaseSource
{
    /// <summary>A small file of the latest release, such as its manifest.</summary>
    Task<byte[]> ReadLatestAsync(string name, CancellationToken stop);

    /// <summary>Writes a file of one release into a stream.</summary>
    /// <param name="read">Called with the size of each piece as it arrives.</param>
    Task DownloadAsync(string tag, string asset, Stream into, Action<long> read, CancellationToken stop);
}

/// <summary>A release or file that isn't there, or that the server refused.</summary>
public sealed class ReleaseUnavailableException(int status) : Exception($"The release answered {status}")
{
    public int Status => status;
}

/// <summary>The repo's GitHub Releases. Nothing about the player is sent.</summary>
public sealed class GitHubReleases : IReleaseSource
{
    public const string Repo = "mirkwoodrunner/shandalar-modern";
    private const int MaxSmallFile = 1 << 20;
    /// <summary>How long nothing may arrive before the connection counts as lost.</summary>
    private static readonly TimeSpan Stall = TimeSpan.FromSeconds(30);
    private static readonly HttpClient Http = Client();

    private static HttpClient Client()
    {
        // No limit for a whole file: a large one on a slow line still arrives. Stall limits each piece.
        var http = new HttpClient { Timeout = Timeout.InfiniteTimeSpan };
        http.DefaultRequestHeaders.UserAgent.ParseAdd("ShandalarModern-Updater");
        return http;
    }

    public async Task<byte[]> ReadLatestAsync(string name, CancellationToken stop)
    {
        using var memory = new MemoryStream();
        await FetchAsync($"https://github.com/{Repo}/releases/latest/download/{name}", memory, _ =>
        {
            if (memory.Length > MaxSmallFile) throw new InvalidDataException($"{name} is too large");
        }, stop).ConfigureAwait(false);
        return memory.ToArray();
    }

    public Task DownloadAsync(string tag, string asset, Stream into, Action<long> read, CancellationToken stop) =>
        FetchAsync($"https://github.com/{Repo}/releases/download/{tag}/{asset}", into, read, stop);

    private static async Task FetchAsync(string url, Stream into, Action<long> read, CancellationToken stop)
    {
        using var stalled = CancellationTokenSource.CreateLinkedTokenSource(stop);
        stalled.CancelAfter(Stall);
        using var response = await Http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, stalled.Token).ConfigureAwait(false);
        if (!response.IsSuccessStatusCode) throw new ReleaseUnavailableException((int)response.StatusCode);
        await using var body = await response.Content.ReadAsStreamAsync(stalled.Token).ConfigureAwait(false);
        var buffer = new byte[64 * 1024];
        while (true)
        {
            stalled.CancelAfter(Stall);
            var got = await body.ReadAsync(buffer, stalled.Token).ConfigureAwait(false);
            if (got == 0) return;
            await into.WriteAsync(buffer.AsMemory(0, got), stop).ConfigureAwait(false);
            read(got);
        }
    }
}

/// <summary>
/// Releases in a folder, for tests and for trying a release before it is published. It holds one folder for
/// each release, named by its tag, with what that release uploads.
/// </summary>
public sealed class FolderReleases(string root) : IReleaseSource
{
    /// <summary>A pause after each piece, to slow a download down.</summary>
    public TimeSpan Pause { get; set; }
    /// <summary>While set, every read fails as a lost connection does.</summary>
    public bool Offline { get; set; }

    public async Task<byte[]> ReadLatestAsync(string name, CancellationToken stop)
    {
        var tags = Directory.Exists(root) ? Directory.GetDirectories(root).Select(d => Path.GetFileName(d)!) : [];
        var latest = tags.Where(t => GameVersion.TryParse(t, out _)).OrderByDescending(GameVersion.Parse).FirstOrDefault();
        return await File.ReadAllBytesAsync(Find(latest ?? "none", name), stop).ConfigureAwait(false);
    }

    public async Task DownloadAsync(string tag, string asset, Stream into, Action<long> read, CancellationToken stop)
    {
        await using var body = File.OpenRead(Find(tag, asset));
        var buffer = new byte[64 * 1024];
        int got;
        while ((got = await body.ReadAsync(buffer, stop).ConfigureAwait(false)) > 0)
        {
            await into.WriteAsync(buffer.AsMemory(0, got), stop).ConfigureAwait(false);
            read(got);
            if (Pause > TimeSpan.Zero) await Task.Delay(Pause, stop).ConfigureAwait(false);
        }
    }

    private string Find(string tag, string name)
    {
        if (Offline) throw new HttpRequestException("Offline");
        var file = Path.Combine(root, tag, name);
        return File.Exists(file) ? file : throw new ReleaseUnavailableException(404);
    }
}
