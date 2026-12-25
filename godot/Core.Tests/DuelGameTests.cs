using System.Collections.Generic;
using System.Linq;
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

    /// <summary>Each deck once in the player's hands and once in the opponent's.</summary>
    [Test]
    public async Task A_whole_duel_plays_through_with_every_deck([Range(0, 14)] int index)
    {
        var decks = await _game.DecksAsync();
        Assert.That(decks, Has.Length.EqualTo(15), "Widen the range above to cover every deck.");
        var step = await _game.BeginAsync(new() { Seed = index + 1, PlayerArchetype = decks[index].Id, Opponent = decks[(index + 4) % 15].Id });
        await PlayOut(step);
    }

    [Test]
    public async Task A_whole_duel_plays_through_and_every_event_is_readable([Range(1, 8)] int seed)
    {
        var seen = await PlayOut(await _game.BeginAsync(Setup(seed)));
        Assert.That(seen, Is.SupersetOf(new[] { "turn", "draw", "land", "tap", "untap", "cast", "resolve", "hit", "life", "over" }));
    }

    /// <summary>With every card that plays with the ante, for cheap, so that they do get played.</summary>
    [Test]
    public async Task A_whole_duel_for_ante_plays_through([Range(1, 10)] int seed)
    {
        string[] ante = ["contract_from_below", "darkpact", "demonic_attorney", "rebirth", "bronze_tablet", "tempest_efreet", "jeweled_bird"];
        string[] deck = [.. Enumerable.Repeat(ante, 4).SelectMany(c => c), .. Enumerable.Repeat("city_of_brass", 12), .. Enumerable.Repeat("sol_ring", 8)];
        // A blue deck too, which steals creatures.
        var step = await _game.BeginAsync(new() { Seed = seed, PlayerDeck = deck, Opponent = seed % 2 == 0 ? "WHITE_WEENIE" : "BOSS_BLUE", Ante = true, Life = 60 });
        Assert.That((step.View.Ante!.Yours.Length, step.View.Ante.Theirs.Length), Is.EqualTo((1, 1)));
        await PlayOut(step);
    }

    [Test]
    public async Task A_duel_can_be_given_up_and_can_be_read_back()
    {
        var step = await _game.BeginAsync(Setup(3) with { CastleMod = System.Text.Json.JsonSerializer.SerializeToElement(new { name = "Inferno", desc = "It burns." }) });
        Assert.That(step.View.Rule, Is.EqualTo(new DuelRule("Inferno", "It burns.")));
        Assert.That(step.Log[^1], Is.EqualTo(new LogLine("p", "Turn 1, your turn", true)));
        step = await _game.ActAsync(new("forfeit"));
        Assert.That((step.Waiting?.Kind, step.View.Winner), Is.EqualTo(("over", "o")));
        Assert.That(step.Log.Select(l => l.Text), Is.EqualTo(new[] { "You give up.", "You lose." }));
    }

    private async Task<HashSet<string>> PlayOut(DuelStep step)
    {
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
        return seen;
    }

    [Test]
    public void Only_one_member_of_a_band_may_lack_banding()
    {
        var ask = new Waiting { Kind = "band", Attackers = ["hero", "pegasus", "giant", "lions"], Banding = ["hero", "pegasus"] };
        Assert.That(ask.CanJoin([], "giant"), Is.True);
        Assert.That(ask.CanJoin(["giant"], "lions"), Is.False);
        Assert.That(ask.CanJoin(["giant"], "hero"), Is.True);
        Assert.That(ask.CanJoin(["hero"], "someone else"), Is.False);
        Assert.That(ask.IsBand(["hero"]), Is.False);
        Assert.That(ask.IsBand(["hero", "pegasus", "giant"]), Is.True);
        Assert.That(ask.IsBand(["hero", "giant", "lions"]), Is.False);
    }

    private static void AssertComplete(DuelEvent e)
    {
        switch (e.Type)
        {
            case "cast" or "resolve" or "countered": Assert.That(e.Item?.Card.Name, Is.Not.Empty); break;
            case "land" or "enter": Assert.That(e.Card?.Controller, Is.EqualTo(e.Who)); break;
            case "draw":
                Assert.That(e.Iid, Is.Not.Null);
                Assert.That(e.Card is null, Is.EqualTo(e.Who == "o"), "Only the player's own draws are shown.");
                break;
            case "hit": Assert.That(e.Amount, Is.Positive); Assert.That(e.Target, Is.Not.Null); break;
            case "control": Assert.That(e.Iid, Is.Not.Null); break;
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
