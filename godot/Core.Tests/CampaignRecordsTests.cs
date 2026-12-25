using System.IO;
using System.Threading.Tasks;
using NUnit.Framework;
using ShandalarModern.Overworld;

namespace ShandalarModern.Tests;

[TestFixture]
public class CampaignRecordsTests
{
    private string _path = null!;

    [SetUp]
    public void Prepare() => _path = Path.Combine(Path.GetTempPath(), Path.GetRandomFileName());

    [TearDown]
    public void Clean() => File.Delete(_path);

    [Test]
    public async Task Relics_and_the_best_score_outlive_a_campaign()
    {
        using var game = new OverworldGame(Generated.Bundle);
        var first = (await game.StartAsync(new(7))).View;
        var records = new CampaignRecords(_path);
        records.Note(first);
        Assert.That(File.Exists(_path), Is.False, "Nothing new, nothing to write");

        records.Note(first with { Relics = ["ward"] });
        records.Note(first with { Relics = ["boots", "ward"], Over = "won", Score = 1200 });
        records.Note(first with { Relics = [], Over = "lost", Score = 90 });
        records = new(_path);
        Assert.That(records.Relics, Is.EqualTo(new[] { "ward", "boots" }));
        Assert.That(records.Best, Is.EqualTo(1200));

        var next = (await game.StartAsync(new(8, Relics: records.Relics, Best: records.Best))).View;
        Assert.That(next.Relics, Is.EquivalentTo(records.Relics));
        Assert.That(next.Threshold, Is.EqualTo(5));
    }

    [TestCase("")]
    [TestCase("null")]
    [TestCase("{ \"relics\": 3 }")]
    [TestCase("{ \"best\": -5, \"relics\": null }")]
    public void A_damaged_file_counts_as_empty(string text)
    {
        File.WriteAllText(_path, text);
        var records = new CampaignRecords(_path);
        Assert.That((records.Relics.Length, records.Best), Is.EqualTo((0, 0)));
    }
}
