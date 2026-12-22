using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Godot;

namespace ShandalarModern;

/// <summary>
/// Card art from Scryfall, saved on this computer after the first download. No art ships with the game.
/// Picks the same printing as the web game (src/utils/scryfallArt.js): the oldest classic one.
/// Scryfall asks for the artist to be named wherever cropped art is shown, so that is kept with it.
/// A card whose art can't be fetched simply has none, and is tried again next time.
/// </summary>
public static class CardArt
{
    private const string Folder = "user://art";
    private const string ClassicSets = "(set:lea OR set:leb OR set:2ed OR set:3ed OR set:4ed)";
    // Scryfall refuses more than about two searches a second.
    private static readonly TimeSpan Pause = TimeSpan.FromMilliseconds(550);

    public sealed record Picture(Image Image, string Artist);

    /// <param name="cards">Card id and name.</param>
    /// <param name="progress">Called on the caller's thread with how many are done.</param>
    public static async Task<Dictionary<string, Picture>> LoadAsync(
        IReadOnlyCollection<(string Id, string Name)> cards, Action<int> progress, CancellationToken stop)
    {
        DirAccess.MakeDirRecursiveAbsolute(Folder);
        var art = new Dictionary<string, Picture>();
        using var http = new System.Net.Http.HttpClient { Timeout = TimeSpan.FromSeconds(15) };
        http.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("CardArtLoader", "1.0"));
        http.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("*/*"));

        var offline = false;
        foreach (var (id, name) in cards)
        {
            var path = $"{Folder}/{id}.jpg";
            var credit = $"{Folder}/{id}.txt";
            var artist = FileAccess.GetFileAsString(credit);
            var bytes = artist.Length > 0 && FileAccess.FileExists(path) ? FileAccess.GetFileAsBytes(path) : null;
            if (bytes is null && !offline)
            {
                try
                {
                    if (await DownloadAsync(http, name, stop) is { } got)
                    {
                        (bytes, artist) = got;
                        Save(path, bytes);
                        Save(credit, artist.ToUtf8Buffer());
                    }
                }
                // A refusal or a lost connection means the rest would fail too, one timeout at a time.
                catch (HttpRequestException e) { offline = true; GD.Print($"No art for {name}: {e.Message}"); }
                catch (TaskCanceledException) when (!stop.IsCancellationRequested) { offline = true; }
            }
            if (bytes is not null)
            {
                var image = new Image();
                if (image.LoadJpgFromBuffer(bytes) == Error.Ok) art[id] = new(image, artist);
                else DirAccess.RemoveAbsolute(path);
            }
            progress(cards.TakeWhile(c => c.Id != id).Count() + 1);
        }
        return art;
    }

    private static async Task<(byte[], string)?> DownloadAsync(System.Net.Http.HttpClient http, string name, CancellationToken stop)
    {
        var query = Uri.EscapeDataString($"!\"{name}\" {ClassicSets}");
        var found = await FindAsync(http, $"https://api.scryfall.com/cards/search?order=released&dir=asc&unique=prints&q={query}", stop)
            ?? await FindAsync(http, $"https://api.scryfall.com/cards/named?exact={Uri.EscapeDataString(name)}", stop);
        return found is { } art ? (await http.GetByteArrayAsync(art.Url, stop), art.Artist) : null;
    }

    private static async Task<(string Url, string Artist)?> FindAsync(System.Net.Http.HttpClient http, string address, CancellationToken stop, bool again = false)
    {
        await Task.Delay(Pause, stop);
        using var response = await http.GetAsync(address, stop);
        if (response.StatusCode == System.Net.HttpStatusCode.TooManyRequests && !again)
        {
            await Task.Delay(response.Headers.RetryAfter?.Delta is { TotalSeconds: < 60 } wait ? wait : TimeSpan.FromSeconds(5), stop);
            return await FindAsync(http, address, stop, again: true);
        }
        if (response.StatusCode == System.Net.HttpStatusCode.NotFound) return null;
        response.EnsureSuccessStatusCode();
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(stop));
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
