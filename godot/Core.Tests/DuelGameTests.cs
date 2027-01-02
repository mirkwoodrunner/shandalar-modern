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

    /// <summary>Each deck of Classic once in the player's hands and once in the opponent's. Those of other sets are only started, in duelFlow.test.js.</summary>
    [Test]
    public async Task A_whole_duel_plays_through_with_every_deck([Range(0, 63)] int index)
    {
        var decks = (await _game.DecksAsync()).Where(d => d.Set == "CLASSIC").ToArray();
        Assert.That(decks, Has.Length.EqualTo(64), "Widen the range above to cover every deck.");
        var step = await _game.BeginAsync(new() { Seed = index + 1, PlayerArchetype = decks[index].Id, Opponent = decks[(index + 4) % 64].Id });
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
    public async Task A_whole_duel_plays_through_by_each_ruleset([Values("CLASSIC", "MODERN", "CONTEMPORARY")] string rules, [Range(1, 3)] int seed)
        => await PlayOut(await _game.BeginAsync(Setup(seed) with { Ruleset = rules }));

    [Test]
    public async Task The_sandbox_leads_to_a_duel_with_the_chosen_hand()
    {
        var step = await _game.OpenSandboxAsync();
        Assert.That(step.Window!.Most, Is.GreaterThan(0).And.LessThan(step.Window.Cards.Length));
        await _game.ChooseSandboxAsync("in:serra_angel");
        var duel = (await _game.ChooseSandboxAsync("play")).Duel!;
        Assert.That(duel.Hand, Has.Length.EqualTo(6));
        var opening = await _game.BeginAsync(new() { Seed = 5, PlayerArchetype = duel.PlayerArchetype, Opponent = duel.Opponent, Hand = duel.Hand });
        Assert.That(opening.View.You.Hand.Select(c => c.Id), Is.SupersetOf(new[] { "serra_angel", "plains" }));
        Assert.That(opening.View.You.Hand, Has.Length.EqualTo(7));
        await PlayOut(opening);
        await _game.OpenSandboxAsync();
        Assert.That(await _game.ChooseSandboxAsync("back"), Is.EqualTo(new SandboxStep(null, null)));
    }

    [Test]
    public async Task A_duel_can_be_given_up_and_can_be_read_back()
    {
        var step = await _game.BeginAsync(Setup(3) with { CastleMod = System.Text.Json.JsonSerializer.SerializeToElement(new { name = "Inferno", desc = "It burns." }) });
        Assert.That(step.View.Rule, Is.EqualTo(new DuelRule("Inferno", "It burns.")));
        Assert.That(step.Log[^1], Is.EqualTo(new LogLine("p", "Turn 1, player", true)));
        step = await _game.ActAsync(new("forfeit"));
        Assert.That((step.Waiting?.Kind, step.View.Winner), Is.EqualTo(("over", "o")));
        Assert.That(step.Log.Select(l => l.Text), Is.EqualTo(new[] { "You concede.", "You lose." }));
    }

    [Test]
    public async Task A_dungeon_adds_its_rule_to_the_duel()
    {
        var setup = System.Text.Json.JsonSerializer.Deserialize<DuelSetup>(
            """{"seed":3,"opponent":"RED_BURN","playerArchetype":"GREEN_STOMPY","dungeonMod":"MANA_SURGE"}""", System.Text.Json.JsonSerializerOptions.Web)!;
        var step = await _game.BeginAsync(setup);
        Assert.That(step.View.Rule?.Name, Is.EqualTo("Mana Surge"));
        Assert.That(step.View.You.Mana, Is.EqualTo("C"));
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
        // A draw is an ending too, as when both players are at 0 at once.
        Assert.That(step.View.Winner, Is.EqualTo("p").Or.EqualTo("o").Or.EqualTo("draw"));
        return seen;
    }

    private static string[] Copies(params (string Card, int Count)[] cards) => [.. cards.SelectMany(c => Enumerable.Repeat(c.Card, c.Count))];

    [Test]
    public async Task A_two_headed_giant_blocks_two_attackers()
    {
        const string giant = "two_headed_giant_of_foriys";
        var step = await _game.BeginAsync(new()
        {
            // A deck of its own, as this game only comes about with these cards in this order.
            Seed = 7, PlayerDeck = Copies(("lightning_bolt", 2), ("chain_lightning", 2), ("fireball", 3), ("disintegrate", 2), ("pyrotechnics", 2), ("earthquake", 2), ("monss_goblin_raiders", 3), ("goblin_balloon_brigade", 2), ("goblin_king", 2), ("ironclaw_orcs", 2), ("hurloon_minotaur", 2), ("hill_giant", 2), ("dragon_whelp", 2), ("shivan_dragon", 1), ("mountain", 19)),
            Opponent = "WHITE_WEENIE", Hand = [giant, "mountain", "mountain", "mountain", "mountain", "mountain"],
        });
        PlayerAction? twice = null;
        while (twice is null && step.Waiting?.Kind != "over")
        {
            var answer = step.Waiting is null ? null : Autoplayer.Choose(step);
            if (step.Waiting is { Kind: "block", Several.Count: > 0 }) twice = answer;
            step = answer is null ? await _game.NextAsync() : await _game.ActAsync(answer);
        }
        Assert.That(twice, Is.Not.Null, "The Giant never got the chance.");
        var attackers = twice!.Blocks!.Values.Single(b => b.Length > 1);
        Assert.That(step.Events.Single(e => e.Type == "block").Blocks.Values, Has.Some.EqualTo(attackers));
        Assert.That(step.View.Battlefield.Single(c => c.Id == giant).Blocking, Is.EqualTo(attackers));
        Assert.That(step.Log.Select(l => l.Text), Has.Some.Match("Two-Headed Giant of Foriys blocks .+ and .+"));
    }

    [Test]
    public async Task Caverns_of_Despair_allows_two_attackers_and_two_blockers()
    {
        var step = await _game.BeginAsync(new()
        {
            Seed = 5, PlayerArchetype = "RED_BURN", Opponent = "GREEN_STOMPY", Hand = ["caverns_of_despair", "mountain", "mountain", "mountain", "mountain", "monss_goblin_raiders"],
        });
        var limits = new HashSet<int>();
        while (step.Waiting?.Kind != "over")
        {
            if (step.Waiting is { Kind: "attack" or "block" } ask && step.View.Battlefield.Any(c => c.Id == "caverns_of_despair")) limits.Add(ask.Most);
            // The duel refuses a third one, which would fail this test.
            step = step.Waiting is null ? await _game.NextAsync() : await _game.ActAsync(Autoplayer.Choose(step));
        }
        Assert.That(limits, Is.EqualTo(new[] { 2 }));
    }

    [TestCase("0 None|1 1 life|2 2 life", 0, 2)]
    [TestCase("1 1|2 2|3 3|cancel Cancel", 1, 3)]
    [TestCase("0 No|1 Pay 1", null, null, Description = "Two buttons are quicker than a slider")]
    [TestCase("0 0/2|1 1/1|2 2/0", null, null, Description = "Power and toughness")]
    [TestCase("1 B|2 BB|3 BBB", null, null, Description = "Mana")]
    public void A_question_for_an_amount_gets_a_slider(string options, int? least, int? most)
    {
        var ask = new Waiting { Kind = "choice", Options = [.. options.Split('|').Select(o => o.Split(' ', 2)).Select(o => new ChoiceOption(o[0], o[1], null))] };
        Assert.That(ask.Amounts, Is.EqualTo(least is null ? null : ((int, int)?)(least, most!)));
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

    [Test]
    public void Attackers_of_a_kind_band_if_one_of_them_can_lead()
    {
        var ask = new Waiting { Kind = "band", Attackers = ["able", "legend", "other", "giant"], Groups = [new(["able", "legend", "other"], ["able"])] };
        Assert.That(ask.CanJoin([], "giant"), Is.False);
        Assert.That(ask.CanJoin(["legend"], "other"), Is.True);
        Assert.That(ask.CanJoin(["legend", "other"], "giant"), Is.False);
        Assert.That(ask.IsBand(["legend", "other"]), Is.False);
        Assert.That(ask.IsBand(["legend", "other", "able"]), Is.True);
    }

    [Test]
    public void After_a_draw_the_stakes_go_back()
    {
        static CardView Card(string id) => new() { Iid = id, Id = id, Name = id };
        var ante = new AnteView([Card("yours")], [Card("theirs")], [Card("gained")], [Card("lost")]);
        Assert.That((ante.Won(null).Length, ante.Gone(null).Length), Is.EqualTo((1, 1)));
        Assert.That((ante.Won(true).Length, ante.Gone(false).Length), Is.EqualTo((2, 2)));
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
            case "coins": Assert.That(e.Coins.Select(c => c.Label), Is.Not.Empty.And.All.Not.Empty); break;
        }
    }

    [Test]
    public async Task An_action_nobody_asked_for_is_refused()
    {
        await _game.BeginAsync(Setup(1));
        Assert.That(async () => await _game.ActAsync(new("endTurn")), Throws.Exception.With.Message.Contains("Nothing is asking"));
    }
}
