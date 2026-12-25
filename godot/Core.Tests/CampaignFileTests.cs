using System.IO;
using System.Threading.Tasks;
using NUnit.Framework;
using ShandalarModern.Overworld;

namespace ShandalarModern.Tests;

[TestFixture]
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
        await game.StartAsync(new(7, "G", "MAGICIAN"));
        var file = new CampaignFile(_path);
        file.Write(await game.SaveAsync());

        var saved = file.Look()!;
        Assert.That((saved.Color, saved.Difficulty, saved.Life, saved.MaxLife), Is.EqualTo(("G", "MAGICIAN", 16, 16)));
        Assert.That((saved.Defeated, saved.Ante), Is.EqualTo((System.Array.Empty<string>(), false)));

        var save = file.Read();
        Assert.That(save, Does.Contain("\"defeated\":[]"));
        file.Write(save.Replace("\"defeated\":[]", "\"defeated\":[\"U\",\"R\"]"));
        Assert.That(file.Look()!.Defeated, Is.EqualTo(new[] { "U", "R" }));

        // From before there was ante.
        Assert.That(save, Does.Contain("\"ante\":false,"));
        file.Write(save.Replace("\"ante\":false,", ""));
        Assert.That(file.Look()!.Ante, Is.False);
        await game.StartAsync(new(7, Ante: true));
        file.Write(await game.SaveAsync());
        Assert.That(file.Look()!.Ante, Is.True);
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
