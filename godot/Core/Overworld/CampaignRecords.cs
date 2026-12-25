using System;
using System.IO;
using System.Linq;
using System.Text.Json;

namespace ShandalarModern.Overworld;

/// <summary>What outlives a campaign: the relics the player has ever taken, and their best score.</summary>
public sealed class CampaignRecords
{
    private sealed record Kept(string[]? Relics, int Best);

    private readonly CampaignFile _file;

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
        _file.Write(JsonSerializer.Serialize(new Kept(relics, best), JsonSerializerOptions.Web));
    }
}
