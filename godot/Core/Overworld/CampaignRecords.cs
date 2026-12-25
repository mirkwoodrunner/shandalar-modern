using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;

namespace ShandalarModern.Overworld;

/// <summary>What outlives a campaign: the relics the player has ever taken, their best score, and the ascension levels they have opened.</summary>
public sealed class CampaignRecords
{
    private sealed record Kept(string[]? Relics, int Best, Dictionary<string, int>? Levels);

    private readonly CampaignFile _file;
    private readonly Dictionary<string, int> _levels = [];

    /// <summary>The ids of the relics, in the order they were taken.</summary>
    public string[] Relics { get; private set; } = [];
    public int Best { get; private set; }

    /// <summary>A missing or damaged file counts as an empty one.</summary>
    public CampaignRecords(string path)
    {
        _file = new(path);
        if (!_file.Exists) return;
        try
        {
            if (JsonSerializer.Deserialize<Kept>(_file.Read(), JsonSerializerOptions.Web) is not { } kept) return;
            foreach (var (color, level) in kept.Levels ?? []) _levels[color] = Math.Max(0, level);
            (Relics, Best) = ([.. (kept.Relics ?? []).Where(r => r is not null)], Math.Max(0, kept.Best));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException) { }
    }

    /// <summary>Takes in what is new in this view. If it can't be written, it still counts until the game is closed.</summary>
    public void Note(MapView view)
    {
        string[] relics = [.. Relics.Union(view.Relics)];
        var best = Math.Max(Best, view.Score ?? 0);
        if (relics.Length == Relics.Length && best == Best) return;
        (Relics, Best) = (relics, best);
        Write();
    }

    /// <summary>The highest ascension level the player can choose with a color.</summary>
    public int LevelOf(string color) => _levels.GetValueOrDefault(color);

    /// <summary>An Ascent of this level was completed with a color, which opens the next one.</summary>
    public void Climbed(string color, int level)
    {
        if (level < LevelOf(color)) return;
        _levels[color] = level + 1;
        Write();
    }

    private void Write() => _file.Write(JsonSerializer.Serialize(new Kept(Relics, Best, _levels), JsonSerializerOptions.Web));
}
