using System.Linq;
using System.Threading.Tasks;
using NUnit.Framework;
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
        var map = await _game.StartAsync(7);
        Assert.That(map.Terrain, Has.Length.EqualTo(map.Height));
        Assert.That(map.Terrain[0], Has.Length.EqualTo(map.Width));
        Assert.That(map.Places, Has.All.Matches<Place>(p => p.Name.Length > 0));
        Assert.That(map.Places.Count(p => p is { Kind: "CASTLE", Color: not null }), Is.EqualTo(5));
        Assert.That(map.View.Opened, Has.Length.EqualTo(25));
        Assert.That(map.View.Ground, Is.Not.Empty);
    }

    [Test]
    public async Task Walking_to_a_town_gets_there_and_meets_enemies_on_the_way()
    {
        var map = await _game.StartAsync(7);
        var (town, met) = (map.Places.Last(p => p.Kind == "TOWN"), 0);
        var walk = new WalkInput { X = town.X + 0.5, Y = town.Y + 0.5 };
        var view = await _game.PassAsync(1, walk);
        for (var i = 0; i < 4000 && view.Goal is not null; i++)
        {
            view = await _game.PassAsync(3, new());
            if (view.Met is null) continue;
            Assert.That(view.Met.Name, Is.Not.Empty);
            met++;
            view = await _game.PassAsync(1, walk);
        }
        Assert.That(view.Place, Is.EqualTo(town));
        Assert.That(met, Is.GreaterThan(0));
    }

    [Test]
    public async Task Steering_moves_the_player_that_way()
    {
        var map = await _game.StartAsync(7);
        var view = await _game.PassAsync(15, new() { Dx = 1, Dy = 0 });
        Assert.That(view.Player.X, Is.GreaterThan(map.View.Player.X));
        Assert.That(view.Player, Is.EqualTo(map.View.Player with { X = view.Player.X, Dx = 1, Dy = 0, Moving = true }));
        Assert.That(view.Time, Is.EqualTo(15 * map.Slice).Within(1e-9));
    }
}
