using System.Collections.Generic;
using System.Threading.Tasks;
using NUnit.Framework;
using ShandalarModern.Duel;

namespace ShandalarModern.Tests;

[FixtureLifeCycle(LifeCycle.InstancePerTestCase)]
public class DuelGameTests
{
    private readonly DuelGame _game = new(Generated.Bundle);

    [TearDown]
    public void Close() => _game.Dispose();

    private static DuelSetup Setup(int seed) => new() { Seed = seed, PlayerArchetype = "RED_BURN", Opponent = "WHITE_WEENIE" };

    [Test]
    public async Task A_whole_duel_plays_through_and_every_event_is_readable([Range(1, 8)] int seed)
    {
        var step = await _game.BeginAsync(Setup(seed));
        var seen = new HashSet<string>();
        for (var i = 0; i < 4000 && step.Waiting?.Kind != "over"; i++)
        {
            step = step.Waiting is null ? await _game.NextAsync() : await _game.ActAsync(Autoplayer.Choose(step));
            foreach (var e in step.Events)
            {
                seen.Add(e.Type);
                AssertComplete(e);
            }
        }
        Assert.That(step.Waiting?.Kind, Is.EqualTo("over"));
        Assert.That(step.View.Winner, Is.EqualTo("p").Or.EqualTo("o"));
        Assert.That(seen, Is.SupersetOf(new[] { "turn", "draw", "land", "tap", "untap", "cast", "resolve", "hit", "life", "over" }));
    }

    private static void AssertComplete(DuelEvent e)
    {
        switch (e.Type)
        {
            case "cast" or "resolve": Assert.That(e.Item?.Card.Name, Is.Not.Empty); break;
            case "land" or "enter": Assert.That(e.Card?.Controller, Is.EqualTo(e.Who)); break;
            case "draw":
                Assert.That(e.Iid, Is.Not.Null);
                Assert.That(e.Card is null, Is.EqualTo(e.Who == "o"), "Only the player's own draws are shown.");
                break;
            case "hit": Assert.That(e.Amount, Is.Positive); Assert.That(e.Source, Is.Not.Null); break;
            case "life": Assert.That(e.Now, Is.Not.EqualTo(e.Was)); break;
            case "attack" or "tap" or "untap": Assert.That(e.Iids, Is.Not.Empty); break;
            case "leave": Assert.That(e.Left, Is.Not.Empty); break;
            case "block": Assert.That(e.Blocks, Is.Not.Empty); break;
        }
    }

    [Test]
    public async Task An_action_nobody_asked_for_is_refused()
    {
        await _game.BeginAsync(Setup(1));
        Assert.That(async () => await _game.ActAsync(new("endTurn")), Throws.Exception.With.Message.Contains("Nothing is asking"));
    }
}
