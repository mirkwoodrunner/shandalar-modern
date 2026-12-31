using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;

namespace ShandalarModern.Overworld;

/// <summary>
/// What outlives a campaign: the relics the player has ever taken, and for each card set their best score and the ascension
/// levels they have opened.
/// </summary>
public sealed class CampaignRecords
{
    private const string Classic = "CLASSIC";

    private sealed record Feats(int Best, Dictionary<string, int>? Levels);
    /// <summary>Best and Levels are those of Classic, as they were before there were other sets. Those are in Sets.</summary>
    private sealed record Kept(string[]? Relics, int Best, Dictionary<string, int>? Levels, Dictionary<string, Feats>? Sets = null);

    private readonly CampaignFile _file;
    private readonly Dictionary<string, int> _best = [];
    private readonly Dictionary<string, Dictionary<string, int>> _levels = [];

    /// <summary>The ids of the relics, in the order they were taken.</summary>
    public string[] Relics { get; private set; } = [];
    /// <summary>The highest score with any card set.</summary>
    public int Best => _best.Values.DefaultIfEmpty().Max();

    /// <summary>A missing or damaged file counts as an empty one.</summary>
    public CampaignRecords(string path)
    {
        _file = new(path);
        if (!_file.Exists) return;
        try
        {
            if (JsonSerializer.Deserialize<Kept>(_file.Read(), JsonSerializerOptions.Web) is not { } kept) return;
            var sets = new Dictionary<string, Feats>(kept.Sets ?? []) { [Classic] = new(kept.Best, kept.Levels) };
            foreach (var (cards, feats) in sets)
            {
                if (feats is null) continue;
                _best[cards] = Math.Max(0, feats.Best);
                _levels[cards] = (feats.Levels ?? []).ToDictionary(l => l.Key, l => Math.Max(0, l.Value));
            }
            Relics = [.. (kept.Relics ?? []).Where(r => r is not null)];
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException) { }
    }

    /// <summary>Takes in what is new in this view. If it can't be written, it still counts until the game is closed.</summary>
    public void Note(MapView view)
    {
        string[] relics = [.. Relics.Union(view.Relics)];
        var best = Math.Max(BestOf(view.Cards), view.Score ?? 0);
        if (relics.Length == Relics.Length && best == BestOf(view.Cards)) return;
        (Relics, _best[view.Cards]) = (relics, best);
        Write();
    }

    /// <summary>The best score with a card set.</summary>
    public int BestOf(string cards) => _best.GetValueOrDefault(cards);

    /// <summary>The highest ascension level the player can choose with a card set and a color.</summary>
    public int LevelOf(string cards, string color) => _levels.GetValueOrDefault(cards)?.GetValueOrDefault(color) ?? 0;

    /// <summary>An Ascent of this level was completed with a color, which opens the next one.</summary>
    public void Climbed(string cards, string color, int level)
    {
        if (level < LevelOf(cards, color)) return;
        if (!_levels.TryGetValue(cards, out var levels)) _levels[cards] = levels = [];
        levels[color] = level + 1;
        Write();
    }

    private void Write()
    {
        var others = _best.Keys.Union(_levels.Keys).Where(cards => cards != Classic).ToDictionary(cards => cards, cards => new Feats(BestOf(cards), _levels.GetValueOrDefault(cards)));
        _file.Write(JsonSerializer.Serialize(new Kept(Relics, BestOf(Classic), _levels.GetValueOrDefault(Classic), others), JsonSerializerOptions.Web));
    }
}
