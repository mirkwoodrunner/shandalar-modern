using System.IO;
using System.Linq;
using System.Threading.Tasks;
using NUnit.Framework;
using ShandalarModern.Overworld;

namespace ShandalarModern.Tests;

[TestFixture]
[FixtureLifeCycle(LifeCycle.InstancePerTestCase)]
public class CampaignFileTests
{
    private string _path = null!;

    [SetUp]
    public void Prepare() => _path = Path.GetTempFileName();

    [TearDown]
    public void Clean() => File.Delete(_path);

    /// <summary>The real save, so that this fails when src/session changes what the title screen reads.</summary>
    [Test]
    public async Task The_title_screen_can_tell_whose_campaign_is_saved()
    {
        using var game = new OverworldGame(Generated.Bundle);
        await game.StartAsync(new(7, "G", "MAGICIAN", Name: "Tala"));
        var file = new CampaignFile(_path);
        file.Write(await game.SaveAsync());

        var saved = file.Look()!;
        Assert.That((saved.Color, saved.Difficulty, saved.Life, saved.MaxLife), Is.EqualTo(("G", "MAGICIAN", 16, 16)));
        Assert.That((saved.Defeated, saved.Ante), Is.EqualTo((System.Array.Empty<string>(), false)));
        Assert.That(saved.Name, Is.EqualTo("Tala"));

        var save = file.Read();
        Assert.That(save, Does.Contain("\"defeated\":[]"));
        file.Write(save.Replace("\"defeated\":[]", "\"defeated\":[\"U\",\"R\"]"));
        Assert.That(file.Look()!.Defeated, Is.EqualTo(new[] { "U", "R" }));

        // From before there was ante.
        Assert.That(save, Does.Contain("\"ante\":false,"));
        file.Write(save.Replace("\"ante\":false,", ""));
        Assert.That(file.Look()!.Ante, Is.False);
        await game.StartAsync(new(7, Ante: true, Cards: "SPECTRAL_CHAOS"));
        file.Write(await game.SaveAsync());
        Assert.That((file.Look()!.Ante, file.Look()!.Cards), Is.EqualTo((true, "SPECTRAL_CHAOS")));
    }

    [Test]
    public async Task An_Ascent_is_saved_described_and_continued_like_a_campaign()
    {
        var file = new CampaignFile(_path);
        using var game = new OverworldGame(Generated.Bundle);
        var start = await game.StartAsync(new(7, "G", Name: "Tala", Mode: "ascent", Cards: "CLASSIC", Level: 3));
        Assert.That(start.View.Act!.Stops, Has.Length.GreaterThan(6));
        Assert.That(start.View.Window!.Kind, Is.EqualTo("gift"));
        // Whatever the wishes are for this seed, and whatever they ask on the way.
        var now = await game.ChooseAsync(start.View.Window.Choices[0].Id);
        while (now.Window is { } window) now = await game.ChooseAsync(window.Cards.Length > 0 ? window.Cards[0].Id : window.Choices[0].Id);
        var foe = now.Act!.Stops.First(s => s.Open);
        Assert.That(foe.About, Does.EndWith(" life"));
        var met = await game.TravelAsync(foe.Id);
        // As from when the rules were chosen without the cards.
        file.Write((await game.SaveAsync()).Replace("\"cards\":\"CLASSIC\",\"ruleset\":\"CLASSIC\"", "\"ruleset\":\"MODERN\""));
        var saved = file.Look()!;
        Assert.That((saved.Name, saved.Color, saved.Level, saved.Ante, saved.Cards), Is.EqualTo(("Tala", "G", 3, false, "CLASSIC")));

        using var later = new OverworldGame(Generated.Bundle);
        var back = (await later.ResumeAsync(file.Read())).View;
        Assert.That((back.Act!.At, back.Window!.Title), Is.EqualTo((met.Act!.At, met.Window!.Title)));
        Assert.That((await later.ChooseAsync("fight")).Duel!.Ruleset, Is.EqualTo("MODERN"));
    }

    [TestCase("")]
    [TestCase("{ \"format\": 1")]
    [TestCase("{ \"state\": 3 }")]
    [TestCase("{ \"state\": { \"run\": { \"you\": { \"color\": \"W\" } } } }")]
    public void A_damaged_save_is_not_described(string text)
    {
        File.WriteAllText(_path, text);
        Assert.That(new CampaignFile(_path).Look(), Is.Null);
    }

    [Test]
    public void A_missing_save_is_not_described()
    {
        File.Delete(_path);
        Assert.That(new CampaignFile(_path).Look(), Is.Null);
    }
}
