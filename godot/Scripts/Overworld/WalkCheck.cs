using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// Checks the map by using it: steers with the keys, then clicks its way to the nearest places, and
/// fails if the figure does not get there. It fights the first two enemies it meets, with the duel
/// playing itself, and gets out of the way of the others if it can.
/// </summary>
public partial class WalkCheck : Node
{
    public required MapScene Map { get; init; }
    private int _picture;
    private int _fights;
    private readonly HashSet<string> _done = [];

    public override async void _Ready()
    {
        try
        {
            await Seconds(0.2);
            await Picture();
            await Keys();
            await Deck();
            var visited = new HashSet<string>();
            for (var i = 0; i < 4; i++)
            {
                var player = Map.View.Player;
                var next = Map.Map.Places.Where(p => !visited.Contains($"{p.X},{p.Y}")).MinBy(p => Math.Abs(p.X + 0.5 - player.X) + Math.Abs(p.Y + 0.5 - player.Y))!;
                visited.Add($"{next.X},{next.Y}");
                await WalkTo(next.X + 0.5, next.Y + 0.5);
                if (Map.View.Place?.Name != next.Name) throw new InvalidOperationException($"Stopped at {Map.View.Player.X:0.00}, {Map.View.Player.Y:0.00} instead of {next.Name}");
                GD.Print($"Reached {next.Kind} {next.Name} after {Map.View.Time:0.0} seconds");
                await Seconds(0.8);
                await Picture();
            }
            GetTree().Quit(0);
        }
        catch (Exception e)
        {
            GD.PrintErr(e);
            GetTree().Quit(1);
        }
    }

    /// <summary>Waits for time to pass on the map, since frames can come much faster than that.</summary>
    private async Task Seconds(double wait)
    {
        for (var until = Map.View.Time + wait; Map.View.Time < until;)
        {
            if (Map.IsInsideTree() && Map.Window.Open is { } window) await Answer(window);
            await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        }
    }

    /// <summary>Clicks one of the buttons of a window.</summary>
    private async Task Answer(MapWindow window)
    {
        // Two frames, because the buttons have no place on the screen before they are laid out.
        for (var i = 0; i < 2; i++) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        await Picture();
        var open = window.Choices.Concat(window.Cards.Select(c => new WindowChoice(c.Id, "", c.Off))).Where(c => !c.Off).Select(c => c.Id).ToList();
        var pick = Wanted(window, open).FirstOrDefault(open.Contains) ?? open[0];
        _done.Add($"{window.Title} {pick}");
        if (pick == "fight") _fights++;
        GD.Print($"{window.Title}, {pick}. {string.Join(" ", window.Lines)}");
        // A card can be further down the list.
        var button = Map.Window.Find(pick)!;
        button.GrabFocus();
        await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        Click(button.GetGlobalRect().GetCenter());
        await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        if (Map.Window.Open == window) throw new InvalidOperationException($"Clicking {pick} did nothing");
    }

    /// <summary>What to do in a window, best first. In each town that is one round through its card shop.</summary>
    private IEnumerable<string> Wanted(MapWindow window, List<string> open) => window.Kind switch
    {
        "encounter" => _fights >= 2 ? ["withdraw", "fight"] : ["fight"],
        "town" when !_done.Contains($"{window.Title} shop") => ["shop"],
        "town" when !_done.Contains($"{window.Title} sell") => ["sell"],
        "shop" when open[^1].StartsWith("buy") && !_done.Contains($"{window.Title} {open[^1]}") => [open[^1]],
        "sell" when !_done.Contains($"{window.Title} {open[^1]}") => [open[^1]],
        "ruin" => ["search", "leave"],
        "reward" => ["card"],
        _ => ["back", "leave"],
    };

    /// <summary>Opens the deck with its button, takes a card out, and puts it back in.</summary>
    private async Task Deck()
    {
        while (Map.Button("Deck") is null) await Seconds(0.1);
        Click(Map.Button("Deck")!.GetGlobalRect().GetCenter());
        for (var since = Time.GetTicksMsec(); Map.Window.Open is null;)
        {
            if (Time.GetTicksMsec() - since > 10_000) throw new InvalidOperationException("The deck did not open");
            await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        }
        var size = Map.View.You.Deck;
        var card = Map.Window.Open.Cards.Last(c => c.Id.StartsWith("out:")).Card;
        foreach (var (id, left) in new[] { ($"out:{card}", size - 1), ($"in:{card}", size) })
        {
            for (var i = 0; i < 3; i++) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
            await Picture();
            var button = Map.Window.Find(id)!;
            button.GrabFocus();
            for (var i = 0; i < 2; i++) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
            Click(button.GetGlobalRect().GetCenter());
            while (Map.Window.Open is null) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
            if (Map.View.You.Deck != left) throw new InvalidOperationException($"{id} left {Map.View.You.Deck} cards in the deck, not {left}");
        }
        GD.Print($"Deck of {size}, {card} out and back in");
    }

    private void Click(Vector2 at)
    {
        at = GetViewport().GetFinalTransform() * at;
        foreach (var down in new[] { true, false }) GetViewport().PushInput(new InputEventMouseButton { ButtonIndex = MouseButton.Left, Pressed = down, Position = at, GlobalPosition = at });
    }

    /// <summary>Each direction for a moment. At least one of them has to be open land.</summary>
    private async Task Keys()
    {
        var moved = 0.0;
        foreach (var key in new[] { Key.D, Key.S, Key.Left, Key.Up })
        {
            var before = Map.View.Player;
            Press(key, true);
            await Seconds(0.6);
            Press(key, false);
            await Seconds(0.2);
            moved += Math.Abs(Map.View.Player.X - before.X) + Math.Abs(Map.View.Player.Y - before.Y);
        }
        if (moved < 1) throw new InvalidOperationException($"Four keys only moved the player {moved:0.00} tiles");
    }

    private static void Press(Key key, bool down) => Input.ParseInputEvent(new InputEventKey { Keycode = key, PhysicalKeycode = key, Pressed = down });

    /// <summary>Clicks toward the spot, again and again, as far as the screen shows.</summary>
    private async Task WalkTo(double x, double y)
    {
        for (var tries = 0; tries < 160; tries++)
        {
            var player = Map.View.Player;
            var (dx, dy) = (x - player.X, y - player.Y);
            var far = Math.Sqrt(dx * dx + dy * dy);
            if (far < 0.1) return;
            // The detour around a lake can need a few clicks, so aim straight at the goal once it is on screen.
            var part = Math.Min(1, 3.2 / far);
            Click(Map.OnScreen(player.X + dx * part, player.Y + dy * part));
            await Seconds(0.7);
            if (tries % 8 == 2) await Picture();
        }
    }

    private async Task Picture()
    {
        if (Main.Argument("shots") is not { Length: > 0 } folder) return;
        await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        GetViewport().GetTexture().GetImage().SavePng($"{folder}/{_picture++:00}.png");
    }
}
