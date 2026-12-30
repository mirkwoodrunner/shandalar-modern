using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Godot;

namespace ShandalarModern;

/// <summary>
/// Card art from Scryfall, saved on this computer after the first download. The only art that ships with the game is that of
/// Spectral Chaos, which Scryfall doesn't have (godot/ChaosArt/SOURCES.md). Its cards name no artist.
/// Art/art.json says which picture belongs to a card (scripts/godot-art.mjs), and pictures can be fetched
/// several at a time. Only a card that isn't in there has to be searched for, which Scryfall wants done slowly.
/// Scryfall asks for the artist to be named wherever cropped art is shown, so that is kept with it.
/// A card whose art can't be fetched has large rules text in its place, and is tried again.
/// </summary>
public static class CardArt
{
    /// <summary>Another folder for all that is saved about cards, with --art=folder, to try a first start.</summary>
    public static readonly string Root = Main.Argument("art") is { Length: > 0 } folder ? folder : "user:/";
    private static readonly string Folder = $"{Root}/art";
    // Scryfall refuses more than about two searches a second. Its pictures have no such limit.
    private static readonly TimeSpan Pause = TimeSpan.FromMilliseconds(550);
    private const int AtOnce = 10, Ahead = 6;
    /// <summary>After a lost connection, nothing is tried for this long, or each card would wait for a timeout.</summary>
    private const ulong Rest = 30_000;

    public sealed record Picture(Image Image, string Artist);

    private static readonly Dictionary<string, string[]?> Known = JsonSerializer.Deserialize<Dictionary<string, string[]?>>(FileAccess.GetFileAsString("res://Art/art.json"))!;
    private static readonly Dictionary<string, Task<bool>> Asked = [];
    private static readonly SemaphoreSlim Lines = new(AtOnce), Searches = new(1);
    private static readonly System.Net.Http.HttpClient Web = Open();
    private static ulong _restsUntil;

    private static System.Net.Http.HttpClient Open()
    {
        DirAccess.MakeDirRecursiveAbsolute(Folder);
        var http = new System.Net.Http.HttpClient { Timeout = TimeSpan.FromSeconds(15) };
        http.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("CardArtLoader", "1.0"));
        http.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("*/*"));
        return http;
    }

    // The artist is saved last, so it says that the picture is complete. Looked up once, as the disk is slow to ask.
    private static readonly ConcurrentDictionary<string, bool> Files = new(DirAccess.GetFilesAt(Folder).Where(f => f.EndsWith(".txt")).Select(f => KeyValuePair.Create(f[..^4], true)));
    /// <summary>The name of a card's saved files. It says which picture they are, so that another one is fetched anew.</summary>
    private static string Stem(string id) => Known.GetValueOrDefault(id) is { } known ? $"{id}-{known[0][..8]}" : id;
    public static bool Saved(string id) => Files.ContainsKey(Stem(id)) || Shipped.ContainsKey(id);

    // Beside the game and not in its pack, like the music, or every update would download it again.
    private static readonly string Beside = OS.HasFeature("editor") ? ProjectSettings.GlobalizePath("res://ChaosArt")
        : System.IO.Path.Combine(System.IO.Path.GetDirectoryName(OS.GetExecutablePath())!, "art");
    private static readonly Dictionary<string, string> Shipped = System.IO.Directory.Exists(Beside)
        ? System.IO.Directory.GetFiles(Beside, "*.jpg").ToDictionary(f => System.IO.Path.GetFileNameWithoutExtension(f)) : [];
    /// <summary>The art of Spectral Chaos is here. A build from the source alone has none.</summary>
    public static bool HasShipped => Shipped.Count > 0;

    /// <summary>The saved picture, or null. Works on any thread.</summary>
    public static Picture? Read(string id)
    {
        if (!Saved(id)) return null;
        var image = new Image();
        var shipped = Shipped.GetValueOrDefault(id);
        var stem = Stem(id);
        if (image.LoadJpgFromBuffer(FileAccess.GetFileAsBytes(shipped ?? $"{Folder}/{stem}.jpg")) == Error.Ok) return new(image, shipped is null ? FileAccess.GetFileAsString($"{Folder}/{stem}.txt") : "");
        image.Dispose();
        if (shipped is not null) return null;
        DirAccess.RemoveAbsolute($"{Folder}/{stem}.txt");
        Files.TryRemove(stem, out _);
        return null;
    }

    /// <summary>Fetches a card's art, unless it is here or on its way already. True once it is here. Call it on the main thread.</summary>
    public static Task<bool> FetchAsync(string id, string name)
    {
        if (!GameSettings.CardArt || DisplayServer.GetName() == "headless") return Task.FromResult(false);
        if (Saved(id)) return Task.FromResult(true);
        // Scryfall may have another card of this name, but not this one.
        if (Known.TryGetValue(id, out var known) && known is null) return Task.FromResult(false);
        if (Asked.TryGetValue(id, out var coming)) return coming;
        var fetched = Task.Run(() => GetAsync(id, name));
        Asked[id] = fetched;
        _ = Forget();
        return fetched;

        async Task Forget()
        {
            await fetched;
            Asked.Remove(id);
        }
    }

    /// <summary>
    /// Fetches the art of every card, a few at a time, so that nobody has to wait for it later and the game needs no
    /// connection any more. Without one it tries again now and then. Call it once, on the main thread.
    /// </summary>
    /// <param name="first">The cards that will be needed first.</param>
    public static async Task FetchAllAsync(string[] first)
    {
        var all = first.Concat(Known.Keys).Distinct().Where(id => Known.GetValueOrDefault(id) is not null).ToArray();
        All = all.Length;
        while (true)
        {
            var queue = new Queue<string>(await Task.Run(() => all.Where(id => !Saved(id)).ToArray()));
            Here = All - queue.Count;
            if (queue.Count == 0) return;
            await Task.WhenAll(Enumerable.Range(0, Ahead).Select(_ => Next(queue)));
            // It ends without a pause only once every card has had its turn, and then only the missing ones are left.
            await Task.Delay(TimeSpan.FromMilliseconds(Rest));
        }

        static async Task Next(Queue<string> queue)
        {
            while (GameSettings.CardArt && !Offline && queue.TryDequeue(out var id)) if (await FetchAsync(id, "")) Here++;
        }
    }

    /// <summary>How many cards have art at all, and how many of them are on this computer.</summary>
    public static int All { get; private set; }
    public static int Here { get; private set; }
    /// <summary>The card will have art, but not yet.</summary>
    public static bool Coming(string id) => GameSettings.CardArt && !Offline && Known.GetValueOrDefault(id) is not null && !Saved(id);
    /// <summary>The last try failed, and that was not long ago.</summary>
    public static bool Offline => Time.GetTicksMsec() < _restsUntil;

    private static async Task<bool> GetAsync(string id, string name)
    {
        await Lines.WaitAsync();
        try
        {
            if (Offline) return false;
            var art = Known.GetValueOrDefault(id) is { } known
                ? (Url: $"https://cards.scryfall.io/art_crop/front/{known[0][0]}/{known[0][1]}/{known[0]}.jpg", Artist: known[1]) : default;
            var bytes = art.Url is null ? null : await PictureAsync(art.Url);
            // Not in the list, or Scryfall has moved it since.
            if (bytes is null && name.Length > 0 && await SearchAsync(name) is { } found) (art, bytes) = (found, await PictureAsync(found.Url));
            if (bytes is null) return false;
            // The artist is saved last (see Files).
            var stem = Stem(id);
            Save($"{Folder}/{stem}.jpg", bytes);
            Save($"{Folder}/{stem}.txt", art.Artist.ToUtf8Buffer());
            Files[stem] = true;
            return true;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException)
        {
            // A refusal or a lost connection means the rest would fail too.
            _restsUntil = Time.GetTicksMsec() + Rest;
            GD.Print($"No art for {id}: {e.Message}");
            return false;
        }
        finally { Lines.Release(); }
    }

    private static async Task<byte[]?> PictureAsync(string url)
    {
        using var response = await Web.GetAsync(url);
        if (response.StatusCode == HttpStatusCode.NotFound) return null;
        response.EnsureSuccessStatusCode();
        var bytes = await response.Content.ReadAsByteArrayAsync();
        // The login page of a public network answers everything with itself.
        return bytes is [0xFF, 0xD8, ..] ? bytes : throw new HttpRequestException("That is no picture");
    }

    private static async Task<(string Url, string Artist)?> SearchAsync(string name)
    {
        await Searches.WaitAsync();
        try
        {
            // The first printing there was on paper, or in the 1997 computer game (set past). As in scripts/godot-art.mjs.
            var query = Uri.EscapeDataString($"!\"{name}\" (game:paper or set:past)");
            return await FindAsync($"https://api.scryfall.com/cards/search?order=released&dir=asc&unique=prints&include_extras=true&q={query}");
        }
        finally { Searches.Release(); }
    }

    private static async Task<(string Url, string Artist)?> FindAsync(string address, bool again = false)
    {
        await Task.Delay(Pause);
        using var response = await Web.GetAsync(address);
        if (response.StatusCode == HttpStatusCode.TooManyRequests && !again)
        {
            await Task.Delay(response.Headers.RetryAfter?.Delta is { TotalSeconds: < 60 } wait ? wait : TimeSpan.FromSeconds(5));
            return await FindAsync(address, again: true);
        }
        if (response.StatusCode == HttpStatusCode.NotFound) return null;
        response.EnsureSuccessStatusCode();
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var card = json.RootElement;
        if (card.TryGetProperty("data", out var list)) card = list[0];
        return card.TryGetProperty("image_uris", out var uris) ? (uris.GetProperty("art_crop").GetString()!, card.GetProperty("artist").GetString()!) : null;
    }

    private static void Save(string path, byte[] bytes)
    {
        using var file = FileAccess.Open(path, FileAccess.ModeFlags.Write);
        file?.StoreBuffer(bytes);
    }
}
