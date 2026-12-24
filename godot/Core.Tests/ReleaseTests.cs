using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using NUnit.Framework;
using ShandalarModern.Updates;

namespace ShandalarModern.Tests;

/// <summary>What a release is made of: versions, the list of files, its signature and the zip.</summary>
[FixtureLifeCycle(LifeCycle.InstancePerTestCase)]
public class ReleaseTests
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), $"shandalar-release-{Guid.NewGuid():N}");
    private string Build => Path.Combine(_root, "build");

    [TearDown]
    public void Clean()
    {
        if (Directory.Exists(_root)) Directory.Delete(_root, recursive: true);
    }

    private void Write(string path, string text)
    {
        var file = Path.Combine(Build, path);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, text);
    }

    private UpdateManifest Describe(string version, UpdateManifest? last = null) =>
        ReleaseBuilder.Describe(Build, GameVersion.Parse(version), UpdateManifest.Linux, last);

    [Test]
    public void Versions_compare_as_numbers()
    {
        Assert.That(GameVersion.Parse("0.10.0") > GameVersion.Parse("0.9.3"));
        Assert.That(GameVersion.Parse("1.0.0") > GameVersion.Parse("0.99.99"));
        Assert.That(GameVersion.Parse("v0.4.1"), Is.EqualTo(GameVersion.Parse(" 0.4.1 ")));
        Assert.That(GameVersion.Parse("0.4.1").Tag, Is.EqualTo("v0.4.1"));
    }

    [Test]
    public void Anything_else_is_not_a_version([Values(null, "", "0.4", "0.4.1.2", "0.-1.2", "0.4.x", "1..2", "+1.2.3", "0.4.1-beta", "12345678900.0.0")] string? text) =>
        Assert.That(GameVersion.TryParse(text, out _), Is.False);

    [Test]
    public void A_build_is_listed_and_unchanged_files_stay_with_the_release_that_holds_them()
    {
        Write("ShandalarModern.x86_64", "engine");
        Write("ShandalarModern.pck", "pack 1");
        Write("data/Same.dll", "the same");
        Write("more/Same.dll", "the same");
        var first = Describe("0.1.0");
        Assert.That(first.Files.Select(f => f.Path), Is.EqualTo(new[] { "ShandalarModern.pck", "ShandalarModern.x86_64", "data/Same.dll", "more/Same.dll" }));
        Assert.That(first.Files.Where(f => f.Exec).Select(f => f.Path), Is.EqualTo(new[] { "ShandalarModern.x86_64" }));
        Assert.That(ReleaseBuilder.NewFiles(first), Has.Count.EqualTo(3), "the same bytes are uploaded once");

        Write("ShandalarModern.pck", "pack 2");
        var second = Describe("0.1.1", first);
        Assert.That(ReleaseBuilder.NewFiles(second).Select(f => f.Path), Is.EqualTo(new[] { "ShandalarModern.pck" }));
        Assert.That(second.Find("ShandalarModern.x86_64")!.Release, Is.EqualTo("v0.1.0"));
        ReleaseBuilder.CopyAssets(Build, second, Path.Combine(_root, "upload"));
        Assert.That(Directory.GetFiles(Path.Combine(_root, "upload")).Select(Path.GetFileName), Is.EqualTo(new[] { second.Find("ShandalarModern.pck")!.Asset }));
    }

    [Test]
    public void A_manifest_survives_being_written_and_read()
    {
        Write("ShandalarModern.pck", "pack");
        var json = Describe("0.2.0").ToJson();
        Assert.That(UpdateManifest.FromJson(json).ToJson(), Is.EqualTo(json));
    }

    [Test]
    public void A_manifest_that_is_not_whole_or_not_safe_is_refused()
    {
        Write("ShandalarModern.pck", "pack");
        var good = Describe("0.2.0");
        var file = good.Files[0];
        void Refused(params ManifestFile[] files) => Assert.Throws<FormatException>(() => UpdateManifest.FromJson((good with { Files = files }).ToJson()));
        foreach (var path in new[] { "../x.pck", "/etc/passwd", "a\\b.dll", "C:/x.dll", "a//b", "a/./b", "a/..", "", null! }) Refused(file with { Path = path });
        Refused(file with { Sha256 = file.Sha256.ToUpperInvariant() });
        Refused(file with { Sha256 = null! });
        Refused(file with { Size = -1 });
        Refused(file with { Release = null! });
        Refused(file, file with { Path = file.Path.ToUpperInvariant() });
        Refused();
        foreach (var text in new[] { "", "null", "{}", "{ not json", """{"version":"0.1.0","platform":"linux","files":[null]}""" })
            Assert.Throws<FormatException>(() => UpdateManifest.FromJson(text), text);
    }

    [Test]
    public void A_signature_fits_one_key_and_exactly_those_bytes()
    {
        var (key, other) = (ReleaseSigning.NewKey(), ReleaseSigning.NewKey());
        var data = Encoding.UTF8.GetBytes("0.1.0");
        var signature = ReleaseSigning.Sign(data, key.Private);
        Assert.That(ReleaseSigning.Verify(data, signature, key.Public));
        Assert.That(ReleaseSigning.IsPair(key.Private, key.Public));
        Assert.That(ReleaseSigning.IsPair(other.Private, key.Public), Is.False);
        Assert.That(ReleaseSigning.Verify(Encoding.UTF8.GetBytes("0.1.1"), signature, key.Public), Is.False);
        Assert.That(ReleaseSigning.Verify(data, signature, other.Public), Is.False);
        Assert.That(ReleaseSigning.Verify(data, signature, ""), Is.False);
        Assert.That(ReleaseSigning.Verify(data, "not base64!", key.Public), Is.False);
        Assert.That(ReleaseSigning.Verify(data, signature, "-----BEGIN PUBLIC KEY-----\nAAAA\n-----END PUBLIC KEY-----"), Is.False);
    }

    [Test]
    public void The_game_holds_only_the_public_half_of_its_key()
    {
        Assert.That(ReleaseKey.Public, Does.StartWith("-----BEGIN PUBLIC KEY-----").And.Not.Contains("PRIVATE"));
        using var key = ECDsa.Create();
        key.ImportFromPem(ReleaseKey.Public);
        Assert.That(key.KeySize, Is.EqualTo(256));
    }

    [Test]
    public void The_zip_keeps_the_linux_binary_executable()
    {
        Write("ShandalarModern.x86_64", "engine");
        Write("data/Core.dll", "core");
        var file = Path.Combine(_root, "game.zip");
        ReleaseBuilder.Zip(Build, Describe("0.1.0"), file);
        using (var zip = ZipFile.OpenRead(file))
        {
            string Mode(string name) => Convert.ToString((zip.GetEntry(name)!.ExternalAttributes >> 16) & 0xFFFF, 8);
            Assert.That(Mode("ShandalarModern/ShandalarModern.x86_64"), Is.EqualTo("100755"));
            Assert.That(Mode("ShandalarModern/data/Core.dll"), Is.EqualTo("100644"));
        }
        // Each entry of the directory starts with this signature. The sixth byte says where it was made: 3 is Unix.
        var bytes = File.ReadAllBytes(file);
        var made = Enumerable.Range(0, bytes.Length - 6).Where(i => bytes.AsSpan(i, 4).SequenceEqual("PK\x01\x02"u8)).Select(i => bytes[i + 5]);
        Assert.That(made, Is.EqualTo(new byte[] { 3, 3 }));
    }
}
