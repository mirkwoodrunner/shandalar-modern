using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;

namespace ShandalarModern.Overworld;

/// <summary>The little that the title screen says about a saved campaign. Defeated has the colors of the mages, and Level is an Ascent's.</summary>
public sealed record SavedCampaign(string Color, string Difficulty, int Life, int MaxLife, string[] Defeated, bool Ante, string Name = "", int Level = 0, string Cards = "CLASSIC");

/// <summary>The file of one saved campaign.</summary>
public sealed class CampaignFile(string path)
{
    public bool Exists => File.Exists(path);

    public DateTime Written => File.GetLastWriteTimeUtc(path);

    public string Read() => File.ReadAllText(path);

    /// <summary>Replaces the save in one step, so a crash or a full disk leaves the old one whole.</summary>
    public void Write(string text)
    {
        var fresh = path + ".new";
        using (var file = File.Create(fresh))
        {
            file.Write(Encoding.UTF8.GetBytes(text));
            file.Flush(flushToDisk: true);
        }
        File.Move(fresh, path, overwrite: true);
    }

    /// <summary>What the title screen says about the save. Null if it can't tell, for example with a damaged file.</summary>
    public SavedCampaign? Look()
    {
        try
        {
            using var save = JsonDocument.Parse(Read());
            var run = save.RootElement.GetProperty("state").GetProperty("run");
            var you = run.GetProperty("you");
            return new(you.GetProperty("color").GetString()!, run.GetProperty("difficulty").GetString()!, you.GetProperty("life").GetInt32(),
                you.GetProperty("maxLife").GetInt32(), [.. run.GetProperty("defeated").EnumerateArray().Select(mage => mage.GetString()!)],
                run.TryGetProperty("ante", out var ante) && ante.GetBoolean(), run.TryGetProperty("name", out var name) ? name.GetString()! : "",
                run.TryGetProperty("level", out var level) ? level.GetInt32() : 0,
                run.TryGetProperty("cards", out var cards) ? cards.GetString()! : "CLASSIC");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or KeyNotFoundException or InvalidOperationException or FormatException)
        {
            return null;
        }
    }

    public void Delete() => File.Delete(path);
}
