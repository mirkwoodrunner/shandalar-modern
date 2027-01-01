using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>
/// Painted cards on this computer. Loading one takes a fraction of the time that painting it does, and other
/// threads do most of it. A card whose text has changed since has another file name, and is painted again. Each can be here twice, with its art and without.
/// </summary>
public static class FaceStore
{
    /// <summary>Raise this when cards are painted in another way.</summary>
    private const int Look = 3;
    private static readonly string Folder = $"{CardArt.Root}/faces";
    private static readonly int Threads = Math.Clamp(System.Environment.ProcessorCount - 2, 1, 6);
    private static readonly SemaphoreSlim Lines = new(Threads);
    private static volatile bool _closed;
    /// <summary>The names of all cards that are here, looked up once.</summary>
    private static readonly Lazy<ConcurrentDictionary<string, bool>> Files = new(() =>
    {
        DirAccess.MakeDirRecursiveAbsolute(Folder);
        return new(DirAccess.GetFilesAt(Folder).Where(f => f.EndsWith(Tile)).Select(f => KeyValuePair.Create(f[..^Tile.Length], true)));
    });
    private const string Full = "-full.jpg", Tile = "-tile.jpg";

    /// <summary>The painted card, or else the art to paint it with, if there is any.</summary>
    /// <param name="Bare">It is the one without art.</param>
    public readonly record struct Found(Image? Full, Image? Tile, CardArt.Picture? Art, bool Bare);

    /// <summary>Which of its two faces the card gets now.</summary>
    private static bool Bare(CardView card) => !GameSettings.CardArt || !CardArt.Saved(card.Id);

    /// <summary>The face this card gets now has been painted before.</summary>
    public static bool Has(CardView card) => Files.Value.ContainsKey(NameOf(card, Bare(card)));

    public static Task<Found[]> LoadAsync(IReadOnlyList<CardView> cards) => Task.Run(() =>
    {
        var found = new Found[cards.Count];
        Parallel.For(0, cards.Count, new ParallelOptions { MaxDegreeOfParallelism = Threads }, i => { if (!_closed) found[i] = Load(cards[i]); });
        return found;
    });

    private static Found Load(CardView card)
    {
        var bare = Bare(card);
        var name = NameOf(card, bare);
        if (Files.Value.ContainsKey(name) && Open(name + Full) is { } full)
        {
            if (Open(name + Tile) is { } tile) return new(full, tile, null, bare);
            full.Dispose();
        }
        var art = bare ? null : CardArt.Read(card.Id);
        return new(null, null, art, art is null);
    }

    private static Image? Open(string file)
    {
        var bytes = FileAccess.GetFileAsBytes($"{Folder}/{file}");
        if (bytes.Length == 0) return null;
        var image = new Image();
        if (image.LoadJpgFromBuffer(bytes) == Error.Ok)
        {
            image.Convert(Image.Format.Rgb8);
            image.GenerateMipmaps();
            return image;
        }
        image.Dispose();
        return null;
    }

    /// <summary>Everything that is painted on the card is in its name.</summary>
    private static string NameOf(CardView c, bool bare)
    {
        var painted = string.Join('|', Look, c.Name, c.Cost, c.Type, c.Subtype, c.Text.Replace("--", "\u2014"), c.Color, c.Land, c.Creature, c.Strength,
            // Which picture, so that a card whose art is replaced is painted again.
            bare ? "" : CardArt.Stem(c.Id));
        return $"{c.Id}-{(bare ? "text" : "art")}-{Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(painted)))[..12]}";
    }

    /// <summary>Saves a card on another thread, and lets go of its pictures.</summary>
    public static async Task SaveAsync(CardView card, bool bare, Image full, Image tile)
    {
        await Lines.WaitAsync();
        try { await Task.Run(Write); }
        finally { Lines.Release(); }

        void Write()
        {
            using (full)
            using (tile)
            {
                var name = NameOf(card, bare);
                // One that is here already can't be read.
                Files.Value.TryRemove(name, out _);
                var before = name[..(name.LastIndexOf('-') + 1)];
                foreach (var old in Files.Value.Keys.Where(f => f.StartsWith(before)))
                {
                    Files.Value.TryRemove(old, out _);
                    foreach (var which in new[] { Full, Tile }) DirAccess.RemoveAbsolute($"{Folder}/{old}{which}");
                }
                // The tile is last, so it says that both are complete.
                if (!_closed && Put(full, name + Full) && Put(tile, name + Tile)) Files.Value[name] = true;
            }
        }
    }

    private static bool Put(Image image, string file)
    {
        image.ClearMipmaps();
        // Under another name first, because the game can be closed at any moment.
        using (var part = FileAccess.Open($"{Folder}/{file}.part", FileAccess.ModeFlags.Write))
            if (part is null || !part.StoreBuffer(image.SaveJpgToBuffer(0.93f))) return false;
        return DirAccess.RenameAbsolute($"{Folder}/{file}.part", $"{Folder}/{file}") == Error.Ok;
    }

    /// <summary>Call this when the game closes. What is not saved yet is painted again next time.</summary>
    public static void Close()
    {
        _closed = true;
        for (var i = 0; i < Threads; i++) Lines.Wait(500);
    }
}
