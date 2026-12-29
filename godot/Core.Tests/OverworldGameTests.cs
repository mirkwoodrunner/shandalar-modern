using System.Linq;
using System.Threading.Tasks;
using NUnit.Framework;
using ShandalarModern.Duel;
using ShandalarModern.Overworld;

namespace ShandalarModern.Tests;

[FixtureLifeCycle(LifeCycle.InstancePerTestCase)]
public class OverworldGameTests
{
    private readonly OverworldGame _game = new(Generated.Bundle);

    [TearDown]
    public void Close() => _game.Dispose();

    [Test]
    public async Task A_journey_starts_with_the_whole_land_and_a_view_of_it()
    {
        var map = await _game.StartAsync(new(7));
        Assert.That(map.Terrain, Has.Length.EqualTo(map.Height));
        Assert.That(map.Terrain[0], Has.Length.EqualTo(map.Width));
        Assert.That(map.Places, Has.All.Matches<Place>(p => p.Name.Length > 0));
        Assert.That(map.Places.Count(p => p is { Kind: "CASTLE", Color: not null }), Is.EqualTo(5));
        Assert.That(map.View.Opened, Has.Length.EqualTo(25));
        Assert.That(map.View.Ground, Is.Not.Empty);
    }

    [Test]
    public async Task Walking_to_a_town_gets_there_past_any_enemies()
    {
        var map = await _game.StartAsync(new(7));
        var town = map.Places.Last(p => p.Kind == "TOWN");
        var walk = new WalkInput { X = town.X + 0.5, Y = town.Y + 0.5 };
        var view = await _game.PassAsync(1, walk);
        for (var i = 0; i < 4000 && view.Goal is not null; i++)
        {
            view = await _game.PassAsync(3, new());
            if (view.Met is null) continue;
            Assert.That(view.Window!.Title, Is.EqualTo(view.Met.Name));
            await _game.ChooseAsync(view.Window.Choices.Any(c => c.Id == "withdraw") ? "withdraw" : "fight");
            view = await _game.PassAsync(1, walk);
        }
        Assert.That((view.Place!.X, view.Place.Y), Is.EqualTo((town.X, town.Y)));
        Assert.That(view.Window!.Choices, Is.Not.Empty);
    }

    [Test]
    public async Task The_deck_opens_from_the_menu_and_can_be_changed()
    {
        var map = await _game.StartAsync(new(7));
        Assert.That(map.View.Menu, Does.Contain(new MenuEntry("deck", "Deck")));
        Assert.That(map.View.Mages, Has.Length.EqualTo(5));
        var deck = (await _game.OpenAsync("deck")).Window!;
        Assert.That(deck.Cards.Sum(c => c.Copies), Is.EqualTo(map.View.You.Deck));
        var view = await _game.ChooseAsync(deck.Cards[0].Id);
        Assert.That((view.You.Deck, view.You.Binder), Is.EqualTo((map.View.You.Deck - 1, 1)));
        Assert.That((await _game.ChooseAsync("leave")).Window, Is.Null);
    }

    [Test]
    public async Task A_saved_campaign_goes_on_in_another_game()
    {
        var folder = System.IO.Directory.CreateTempSubdirectory();
        var file = new CampaignFile(System.IO.Path.Combine(folder.FullName, "campaign.json"));
        Assert.That(file.Exists, Is.False);
        await _game.StartAsync(new(7, "G"));
        file.Write("an older save");
        var before = await _game.OpenAsync("deck");
        file.Write(await _game.SaveAsync());

        using var other = new OverworldGame(Generated.Bundle);
        var map = await other.ResumeAsync(file.Read());
        Assert.That(map.View.You, Is.EqualTo(before.You));
        Assert.That(map.View.Window!.Cards, Is.EqualTo(before.Window!.Cards));
        Assert.That(map.Terrain, Has.Length.EqualTo(map.Height));
        Assert.That((await other.ChooseAsync("leave")).Window, Is.Null);

        Assert.That(async () => await other.ResumeAsync("{}"), Throws.Exception);
        file.Delete();
        Assert.That(folder.GetFileSystemInfos(), Is.Empty);
        folder.Delete();
    }

    [Test]
    public async Task A_dungeon_takes_the_place_of_the_land()
    {
        await _game.StartAsync(new(7, "G"));
        // Put the player at the door of one they know of.
        var save = System.Text.Json.Nodes.JsonNode.Parse(await _game.SaveAsync())!;
        var rows = save["tiles"]!.AsArray();
        var (x, y) = Enumerable.Range(0, rows.Count).SelectMany(r => Enumerable.Range(0, rows[r]!.AsArray().Count).Select(c => (X: c, Y: r)))
            .First(t => (string?)rows[t.Y]![t.X]!["structure"] == "DUNGEON");
        rows[y]![x]!["dungeonData"]!["clued"] = true;
        var world = save["state"]!["world"]!;
        (world["player"]!["x"], world["player"]!["y"], world["visited"]) = (x + 0.5, y + 0.5, null);
        world["enemies"] = new System.Text.Json.Nodes.JsonArray();
        await _game.ResumeAsync(save.ToJsonString());
        Assert.That((await _game.PassAsync(1, new())).Window!.Kind, Is.EqualTo("dungeon"));

        var inside = await _game.ChooseAsync("enter");
        Assert.That(inside.Dungeon!.Rows, Has.Length.EqualTo(16).And.All.Length.EqualTo(24));
        Assert.That(inside.Dungeon.Foes, Is.Positive);
        Assert.That(inside.Dungeon.Rows[(int)inside.Player.Y][(int)inside.Player.X], Is.EqualTo('.'));
        Assert.That(inside.Dungeon.Things[0], Is.EqualTo(new DungeonThing(0, (int)inside.Player.X, (int)inside.Player.Y, "ENTRANCE", false)));

        var again = await _game.ResumeAsync(await _game.SaveAsync());
        Assert.That(again.View.Dungeon!.Id, Is.EqualTo(inside.Dungeon.Id));
        Assert.That(again.View.Dungeon.Rows, Is.EqualTo(inside.Dungeon.Rows));
    }

    [Test]
    public async Task A_card_without_fixed_strength_has_a_face()
    {
        Assert.That((await _game.FacesAsync("gaea_liege")).Single().Strength, Is.EqualTo("*/*"));
    }

    [Test]
    public async Task Steering_moves_the_player_that_way()
    {
        var map = await _game.StartAsync(new(7));
        var view = await _game.PassAsync(15, new() { Dx = 1, Dy = 0 });
        Assert.That(view.Player.X, Is.GreaterThan(map.View.Player.X));
        Assert.That(view.Player, Is.EqualTo(map.View.Player with { X = view.Player.X, Dx = 1, Dy = 0, Moving = true }));
        Assert.That(view.Time, Is.EqualTo(15 * map.Slice).Within(1e-9));
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task A_fight_on_the_road_is_played_and_changes_the_journey(bool ante)
    {
        var map = await _game.StartAsync(new(7, "G", "MAGICIAN", ante));
        var deck = map.View.You.Deck;
        if (!ante) Assert.That(map.View.You, Is.EqualTo(new You("G", 16, 16, 30, 0, 0, 35, 0, Rations: 10)));
        var view = map.View;
        // From town to town until somebody turns up.
        for (var i = 0; view.Met is null; i++)
        {
            Assert.That(i, Is.LessThan(5000));
            var town = map.Places.Where(p => p.Kind == "TOWN").ElementAt(i / 100 % 8);
            // The last choice closes any window: leaving a town, or withdrawing from an attack on one.
            if (view.Window is not null) await _game.ChooseAsync(view.Window.Choices[^1].Id);
            view = await _game.PassAsync(3, i % 100 == 0 ? new() { X = town.X + 0.5, Y = town.Y + 0.5 } : new());
        }
        view = await _game.ChooseAsync("fight");
        Assert.That((view.Duel!.PlayerDeck!.Length, view.Duel.Ante), Is.EqualTo((deck, ante)));

        using var duel = new DuelGame(Generated.Bundle);
        var step = await duel.BeginAsync(view.Duel with { AiIterations = 5 });
        Assert.That(step.View.You.Life, Is.EqualTo(16));
        while (step.Waiting?.Kind != "over") step = step.Waiting is null ? await duel.NextAsync() : await duel.ActAsync(Autoplayer.Choose(step));

        var won = step.View.Winner == "p";
        view = await _game.FinishDuelAsync(new(won, step.View.You.Life, AnteResult.Of(step.View.Ante)));
        Assert.That(view.You.Life, Is.EqualTo(won ? System.Math.Max(1, step.View.You.Life) : 8)); // Half of 16 after a defeat.
        Assert.That(view.Window?.Kind, Is.EqualTo(won ? "reward" : null));
        Assert.That(view.News, Is.Not.Empty);
        // The winner takes both stakes.
        Assert.That((view.You.Deck, view.You.Binder), Is.EqualTo((deck - (ante && !won ? 1 : 0), ante && won ? 1 : 0)));
    }
}
