using System;
using System.IO;
using System.Linq;
using System.Text;
using ShandalarModern.Updates;

// Run by scripts/godot-release.mjs:
//   keygen <private key file> <ReleaseKey.cs>            makes the signing key, once
//   pack <key> <build> <platform> <version> <out> [last manifest]
//                                                        puts everything a release uploads into <out>
try
{
    switch (args)
    {
        case ["keygen", var file, var source]: KeyGen(file, source); break;
        case ["pack", var key, var build, var platform, var version, var into, .. var last]: Pack(key, build, platform, version, into, last.FirstOrDefault()); break;
        default: throw new ArgumentException("Use keygen or pack");
    }
    return 0;
}
catch (Exception e)
{
    Console.Error.WriteLine(e.Message);
    return 1;
}

static void KeyGen(string file, string source)
{
    if (File.Exists(file)) throw new IOException($"There is a key in {file} already. With a new one, every player would have to install again.");
    const string empty = "Public = \"\";";
    var code = File.ReadAllText(source);
    if (!code.Contains(empty)) throw new InvalidOperationException($"{source} holds a key already");
    var (secret, open) = ReleaseSigning.NewKey();
    Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(file))!);
    var options = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
    if (!OperatingSystem.IsWindows()) options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
    using (var writer = new StreamWriter(file, options)) writer.Write(secret);
    File.WriteAllText(source, code.Replace(empty, $"Public = \"{open.Trim().ReplaceLineEndings("\\n")}\";"));
    Console.WriteLine($"The private key is in {file}. Back it up, and never commit it.");
}

static void Pack(string key, string build, string platform, string version, string into, string? last)
{
    var secret = File.ReadAllText(key);
    if (!ReleaseSigning.IsPair(secret, ReleaseKey.Public)) throw new InvalidOperationException("This isn't the key the game holds, so the game would refuse the release");
    var before = last is null ? null : UpdateManifest.FromJson(File.ReadAllText(last));
    var number = GameVersion.Parse(version);
    if (before is not null && number <= before.Number) throw new InvalidOperationException($"{version} isn't newer than the last release, {before.Version}");
    var manifest = ReleaseBuilder.Describe(build, number, platform, before);
    ReleaseBuilder.CopyAssets(build, manifest, into);
    var json = Encoding.UTF8.GetBytes(manifest.ToJson());
    File.WriteAllBytes(Path.Combine(into, UpdateManifest.FileName(platform)), json);
    File.WriteAllText(Path.Combine(into, UpdateManifest.SignatureName(platform)), ReleaseSigning.Sign(json, secret));
    ReleaseBuilder.Zip(build, manifest, Path.Combine(into, $"ShandalarModern-{version}-{platform}.zip"));
    var fresh = ReleaseBuilder.NewFiles(manifest);
    Console.WriteLine($"{platform}: {manifest.Files.Length} files, {UpdateText.Size(manifest.TotalSize)}. New: {fresh.Count}, {UpdateText.Size(fresh.Sum(f => f.Size))}.");
}
