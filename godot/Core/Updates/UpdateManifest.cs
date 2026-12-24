using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace ShandalarModern.Updates;

/// <summary>
/// The list of a build's files that a release publishes. The game compares it with its own folder to
/// download only what differs, and trusts it only with its signature (<see cref="ReleaseSigning"/>).
/// </summary>
/// <param name="Tag">The release that published this list, such as "v0.4.1".</param>
public sealed record UpdateManifest(string Version, string Platform, string Tag, ManifestFile[] Files)
{
    public const string Linux = "linux";
    public const string Windows = "windows";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    public static string FileName(string platform) => $"manifest-{platform}.json";
    public static string SignatureName(string platform) => $"{FileName(platform)}.sig";

    [JsonIgnore] public GameVersion Number => GameVersion.Parse(Version);
    [JsonIgnore] public long TotalSize => Files.Sum(f => f.Size);

    public ManifestFile? Find(string path) => Files.FirstOrDefault(f => f.Path == path);

    public string ToJson() => JsonSerializer.Serialize(this, Json);

    /// <summary>Reads a manifest. Throws <see cref="FormatException"/> unless every part of it is whole and safe.</summary>
    public static UpdateManifest FromJson(string text)
    {
        UpdateManifest? manifest;
        try { manifest = JsonSerializer.Deserialize<UpdateManifest>(text, Json); }
        catch (JsonException e) { throw new FormatException($"The manifest isn't JSON: {e.Message}", e); }
        // The parser fills in null for anything that is missing, whatever the types say.
        if (manifest is not { Files.Length: > 0, Platform.Length: > 0 } || !GameVersion.TryParse(manifest.Version, out _))
            throw new FormatException("The manifest has no version, platform or files");
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var file in manifest.Files)
            if (file is null || !file.IsWhole || !seen.Add(file.Path)) throw new FormatException($"A file in the manifest isn't whole: {file?.Path}");
        return manifest;
    }
}

/// <summary>One file of a build.</summary>
/// <param name="Path">Relative to the game's folder, with forward slashes.</param>
/// <param name="Sha256">As 64 lowercase hex digits.</param>
/// <param name="Exec">Marked executable on Linux.</param>
/// <param name="Release">The tag of the release that uploaded it. A file that hasn't changed isn't uploaded again.</param>
public sealed record ManifestFile(string Path, long Size, string Sha256, bool Exec, string Release)
{
    /// <summary>Its name on the release, unique to its content, so the same bytes in two places share one upload.</summary>
    [JsonIgnore] public string Asset => $"{Sha256}-{System.IO.Path.GetFileName(Path)}";

    [JsonIgnore] public bool IsWhole => IsSafePath(Path) && Size >= 0 && GameVersion.TryParse(Release, out _)
        && Sha256 is { Length: 64 } && Sha256.All(c => c is >= '0' and <= '9' or >= 'a' and <= 'f');

    /// <summary>Whether a path stays inside the game's folder.</summary>
    public static bool IsSafePath(string? path) =>
        !string.IsNullOrEmpty(path) && !path.Contains('\\') && !path.Contains(':') && path.Split('/').All(part => part is not ("" or "." or ".."));

    /// <summary>Whether <paramref name="file"/> on disk holds exactly this.</summary>
    public bool Matches(string file) => File.Exists(file) && new FileInfo(file).Length == Size && Checksum(file) == Sha256;

    public static string Checksum(string file)
    {
        using var stream = File.OpenRead(file);
        return Convert.ToHexStringLower(SHA256.HashData(stream));
    }
}
