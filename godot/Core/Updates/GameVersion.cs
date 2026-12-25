using System;
using System.Globalization;

namespace ShandalarModern.Updates;

/// <summary>A build's version: three numbers, compared as numbers, so 0.10.0 is newer than 0.9.3.</summary>
public readonly record struct GameVersion(int Major, int Minor, int Patch) : IComparable<GameVersion>
{
    /// <summary>Reads "0.4.1", or "v0.4.1" as a release's tag has it.</summary>
    public static bool TryParse(string? text, out GameVersion version)
    {
        version = default;
        var parts = (text ?? "").Trim().Split('.');
        if (parts.Length != 3) return false;
        if (parts[0].StartsWith('v')) parts[0] = parts[0][1..];
        var numbers = new int[3];
        for (var i = 0; i < 3; i++)
            if (!int.TryParse(parts[i], NumberStyles.None, CultureInfo.InvariantCulture, out numbers[i])) return false;
        version = new(numbers[0], numbers[1], numbers[2]);
        return true;
    }

    public static GameVersion Parse(string? text) =>
        TryParse(text, out var version) ? version : throw new FormatException($"'{text}' isn't a version such as 0.4.1");

    /// <summary>The name of its release on GitHub, such as "v0.4.1".</summary>
    public string Tag => $"v{this}";

    public int CompareTo(GameVersion other) => (Major, Minor, Patch).CompareTo((other.Major, other.Minor, other.Patch));
    public static bool operator <(GameVersion a, GameVersion b) => a.CompareTo(b) < 0;
    public static bool operator >(GameVersion a, GameVersion b) => a.CompareTo(b) > 0;
    public static bool operator <=(GameVersion a, GameVersion b) => a.CompareTo(b) <= 0;
    public static bool operator >=(GameVersion a, GameVersion b) => a.CompareTo(b) >= 0;

    public override string ToString() => string.Create(CultureInfo.InvariantCulture, $"{Major}.{Minor}.{Patch}");
}
