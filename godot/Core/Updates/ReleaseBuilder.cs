using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;

namespace ShandalarModern.Updates;

/// <summary>What the release tool (tools/release) does with an exported build.</summary>
public static class ReleaseBuilder
{
    /// <summary>Lists a build's files. One with the same bytes as in the last release stays with the release that holds it.</summary>
    public static UpdateManifest Describe(string build, GameVersion version, string platform, UpdateManifest? last = null)
    {
        var files = Directory.EnumerateFiles(build, "*", SearchOption.AllDirectories).Select(file =>
        {
            var path = Path.GetRelativePath(build, file).Replace('\\', '/');
            var sum = ManifestFile.Checksum(file);
            var exec = platform == UpdateManifest.Linux && !path.Contains('/') && path.EndsWith(".x86_64", StringComparison.Ordinal);
            var before = last?.Find(path);
            return new ManifestFile(path, new FileInfo(file).Length, sum, exec, before?.Sha256 == sum ? before.Release : version.Tag);
        }).OrderBy(f => f.Path, StringComparer.Ordinal).ToArray();
        return files.Length > 0 ? new(version.ToString(), platform, version.Tag, files) : throw new InvalidOperationException($"No files in {build}");
    }

    /// <summary>The files this release uploads: those no earlier release holds, one for each content.</summary>
    public static List<ManifestFile> NewFiles(UpdateManifest manifest) =>
        [.. manifest.Files.Where(f => f.Release == manifest.Tag).DistinctBy(f => f.Asset)];

    /// <summary>Copies the new files into a folder under their release names.</summary>
    public static void CopyAssets(string build, UpdateManifest manifest, string folder)
    {
        var files = NewFiles(manifest);
        // GitHub changes other signs in a file's name, and then no game could find the file.
        if (files.Find(f => !f.Asset.All(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-' or '_')) is { } odd)
            throw new InvalidOperationException($"GitHub would rename {odd.Path}. Use only letters, digits, dots, dashes and underscores");
        Directory.CreateDirectory(folder);
        foreach (var file in files) File.Copy(Path.Combine(build, file.Path), Path.Combine(folder, file.Asset), overwrite: true);
    }

    /// <summary>Zips the whole build for a first install, in one folder. The Linux binary starts right after unzipping.</summary>
    public static void Zip(string build, UpdateManifest manifest, string file)
    {
        File.Delete(file);
        using (var zip = ZipFile.Open(file, ZipArchiveMode.Create))
            foreach (var item in manifest.Files)
            {
                var entry = zip.CreateEntryFromFile(Path.Combine(build, item.Path), $"ShandalarModern/{item.Path}", CompressionLevel.Optimal);
                entry.ExternalAttributes = Convert.ToInt32(item.Exec ? "100755" : "100644", 8) << 16; // The Unix mode.
            }
        MarkMadeOnUnix(file);
    }

    /// <summary>
    /// .NET on Windows marks a zip's entries as made on Windows. The Deck's file manager then ignores the
    /// Unix mode, and the game would not start. This changes that one byte in each entry of the directory.
    /// </summary>
    private static void MarkMadeOnUnix(string file)
    {
        const byte unix = 3;
        using var stream = new FileStream(file, FileMode.Open, FileAccess.ReadWrite);
        // The end record is the last 22 bytes, because our zips have no comment.
        var end = new byte[22];
        stream.Seek(-end.Length, SeekOrigin.End);
        stream.ReadExactly(end);
        var entries = BitConverter.ToUInt16(end, 10);
        long at = BitConverter.ToUInt32(end, 16);
        if (BitConverter.ToUInt32(end, 0) != 0x06054b50 || entries == ushort.MaxValue || at == uint.MaxValue)
            throw new InvalidDataException($"{file} isn't a plain zip");
        var header = new byte[46];
        for (var i = 0; i < entries; i++)
        {
            stream.Position = at;
            stream.ReadExactly(header);
            if (BitConverter.ToUInt32(header, 0) != 0x02014b50) throw new InvalidDataException($"{file} has a broken directory");
            stream.Position = at + 5;
            stream.WriteByte(unix);
            at += header.Length + BitConverter.ToUInt16(header, 28) + BitConverter.ToUInt16(header, 30) + BitConverter.ToUInt16(header, 32);
        }
    }
}
