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
/// playing itself, and gets out of the way of the others if it can. With --save it then leaves through the
/// menu, continues from the start screen, finds everything as it was, and does it all again. If a sage or a
/// won card told it of a dungeon, it also goes there and sees it through. When it starts in a dungeon, with
/// --continue, it does only that.
/// </summary>
public partial class WalkCheck : Node
{
    public required MapScene Map { get; init; }
    private int _picture;
    private int _fights;
    private int _guests;
    private bool _beenBelow;
    private readonly HashSet<string> _done = [];
    /// <summary>The campaign as it was left, for the check that goes on with it.</summary>
    private static MapView? _left;

    public override async void _Ready()
    {
        try
        {
            if (_left is { } left) Same(left, Map.View);
            await Seconds(0.2);
            await Picture();
            if (Map.View.Dungeon is not null)
            {
                await Dungeon();
                GetTree().Quit(0);
                return;
            }
            await Keys();
            if (Map.View.Dungeon is not null) await Dungeon(); // The keys can lead into one next door.
            await Deck();
            await Chronicle();
            var visited = new HashSet<string>();
            for (var i = 0; i < 4; i++)
            {
                var player = Map.View.Player;
                var next = Map.Map.Places.Where(p => !visited.Contains($"{p.X},{p.Y}")).MinBy(p => Math.Abs(p.X + 0.5 - player.X) + Math.Abs(p.Y + 0.5 - player.Y))!;
                visited.Add($"{next.X},{next.Y}");
                await WalkTo(next.X + 0.5, next.Y + 0.5);
                if (Map.View.Dungeon is not null) { await Dungeon(); continue; }
                if (Map.View.Place?.Name != next.Name) throw new InvalidOperationException($"Stopped at {Map.View.Player.X:0.00}, {Map.View.Player.Y:0.00} instead of {next.Name}");
                GD.Print($"Reached {next.Kind} {next.Name} after {Map.View.Time:0.0} seconds");
                await Seconds(0.8);
                await Picture();
            }
            if (!_beenBelow && Map.Places.FirstOrDefault(p => p.Kind == "DUNGEON") is { } dungeon)
            {
                await WalkTo(dungeon.X + 0.5, dungeon.Y + 0.5);
                if (Map.View.Dungeon is null) throw new InvalidOperationException($"{dungeon.Name} did not open");
                await Dungeon();
            }
            Listen(Map.View);
            if (Sounds.Prepare() is { Length: > 0 } silent) throw new InvalidOperationException($"No sound for {string.Join(", ", silent)}");
            if (!Sounds.Heard.Any(s => s.StartsWith("music map_"))) throw new InvalidOperationException("There is no music on the map");
            GD.Print($"Heard {string.Join(", ", Sounds.Heard)}");
            if (Map.Store is not null && Map.Setup is not null) await LeaveAndContinue();
            else GetTree().Quit(0);
        }
        catch (Exception e)
        {
            GD.PrintErr(e);
            GetTree().Quit(1);
        }
    }

    /// <summary>What rarely happens on a short walk has its sound too. Two moments that differ in it are enough to tell.</summary>
    private static void Listen(MapView now)
    {
        now = now with { News = [], Attacks = [], Window = null, Mages = [new("R", "Karag", 1, false)] };
        var chest = new DungeonThing(1, 0, 0, "CHEST", false);
        MapWindow Window(string kind) => new() { Kind = kind, Title = "" };
        (string Sound, MapView Before, MapView After)[] moments =
        [
            ("chest", now with { Dungeon = new(1, "", [], 0, [chest]) }, now with { Dungeon = new(1, "", [], 0, [chest with { Open = true }]) }),
            ("freed", now, now with { Mages = [new("R", "Karag", 0, false)] }),
            ("freed", now, now with { Mages = [new("R", "Karag", 1, true)] }),
            ("siege", now, now with { Attacks = [new(1, "R", "", "", 0, 0, 60)] }),
            ("coins", now, now with { You = now.You with { Gold = now.You.Gold + 1 }, News = [new("", "good")] }),
            ("bad", now, now with { You = now.You with { Gold = now.You.Gold - 1 }, News = [new("", "bad")] }),
            ("gem", now, now with { You = now.You with { Gems = now.You.Gems + 1 } }),
            ("rest", now with { Window = Window("inn") }, now with { You = now.You with { Life = now.You.Life + 1 }, News = [new("", "good")] }),
            ("good", now, now with { News = [new("", "good")] }),
        ];
        foreach (var (sound, before, after) in moments)
            if (TravelSounds.Sign(before, after) != sound) throw new InvalidOperationException($"{TravelSounds.Sign(before, after) ?? "Nothing"} is heard instead of {sound}");
        if (TravelSounds.Sign(now, now) is { } odd) throw new InvalidOperationException($"{odd} is heard when nothing happens");
        foreach (var kind in new[] { "encounter", "castle", "ruin", "shop", "inn", "market", "reward", "town", "deck" }) if (TravelSounds.Opening(Window(kind)) is not { } name || !Sounds.Has(name)) throw new InvalidOperationException($"A window of the kind {kind} is silent");
    }

    private async Task LeaveAndContinue()
    {
        while (Map.Window.Open is { } window) await Answer(window);
        await Seconds(0.1);
        // Out of a town, if one is near.
        if (Map.Places.Where(p => p.Kind == "TOWN").MinBy(p => Math.Abs(p.X + 0.5 - Map.View.Player.X) + Math.Abs(p.Y + 0.5 - Map.View.Player.Y)) is { } town)
        {
            await WalkTo(town.X + 0.5, town.Y + 0.5);
            while (Map.Window.Open is { } window) await Answer(window);
            await Seconds(0.1);
        }
        if (Map.View.Place?.Kind == "TOWN" && Map.Button(Map.View.Menu.FirstOrDefault(m => m.Id == "place")?.Label ?? "") is { } door)
        {
            Click(door.GetGlobalRect().GetCenter());
            await Until(() => Map.Window.Open is { Kind: "town" } ? Map.Button("Menu") : null, "The town did not open");
            Click(Map.Button("Menu")!.GetGlobalRect().GetCenter());
        }
        else
        {
            Press(Key.Escape, true);
            Press(Key.Escape, false);
        }
        await Until(() => Map.Button("Save and leave"), "The menu did not open");
        await Picture();
        _left = Map.View;
        Click(Map.Button("Save and leave")!.GetGlobalRect().GetCenter());
        var start = GetParent().GetChildren().OfType<TitleScreen>().First();
        await Until(() => start.FindChoice("continue"), "The start screen does not offer to continue");
        for (var i = 0; i < 3; i++) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        await Picture();
        GD.Print($"Left {(_left.Window is null ? "" : $"{_left.Window.Title} ")}after {_left.Time:0.0} seconds");
        Click(start.FindChoice("continue")!.GetGlobalRect().GetCenter());
    }

    /// <summary>Waits until a button is there and laid out.</summary>
    private async Task Until(Func<Button?> button, string trouble)
    {
        for (var since = Time.GetTicksMsec(); button()?.IsVisibleInTree() != true;)
        {
            if (Time.GetTicksMsec() - since > 10_000) throw new InvalidOperationException(trouble);
            await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        }
        await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
    }

    private static void Same(MapView left, MapView now)
    {
        // A record compares the amulets as one object, so they are compared apart.
        var amulets = (You you) => (you.Amulets ?? []).Where(a => a.Value > 0).OrderBy(a => a.Key);
        if (now.You with { Amulets = null } != left.You with { Amulets = null } || !amulets(now.You).SequenceEqual(amulets(left.You)) || now.Task != left.Task || !now.Mages.SequenceEqual(left.Mages)) throw new InvalidOperationException($"{left.You} came back as {now.You}");
        if ((now.Time, now.Player.X, now.Player.Y) != (left.Time, left.Player.X, left.Player.Y)) throw new InvalidOperationException("Time or place changed while away");
        if (now.Window?.Title != left.Window?.Title) throw new InvalidOperationException($"{left.Window?.Title ?? "The map"} came back as {now.Window?.Title ?? "the map"}");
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
        var open = window.Choices.Concat(window.Cards.Select(c => new WindowChoice(c.Id, "", c.Off || c.Fixed))).Where(c => !c.Off).Select(c => c.Id).ToList();
        var pick = Wanted(window, open).FirstOrDefault(open.Contains) ?? open[0];
        if (window.Kind == "town" && _done.Add($"{window.Title} signs")) await Signs(window);
        _done.Add($"{window.Title} {pick}");
        if (pick is "fight" or "chase") _fights++;
        GD.Print($"{window.Title}, {pick}. {string.Join(" ", window.Lines)}");
        // A card can be further down the list.
        var button = Map.Window.Find(pick)!;
        for (var i = 0; i < 4; i++) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        button.GrabFocus();
        await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        Click(button.GetGlobalRect().GetCenter());
        await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        if (Map.Window.Open == window) throw new InvalidOperationException($"Clicking {pick} did nothing");
    }

    /// <summary>The signs of a town are all in sight, and the D-pad finds each one that is open.</summary>
    private async Task Signs(MapWindow window)
    {
        // The town comes out of the dark first, and the camera may still move.
        for (var until = Time.GetTicksMsec() + 1200; Time.GetTicksMsec() < until;) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        await Picture();
        var buttons = window.Choices.Select(c => (c.Label, Button: Map.Window.Find(c.Id)!)).ToArray();
        var screen = GetViewport().GetVisibleRect();
        foreach (var (label, button) in buttons)
        {
            var place = button.GetGlobalRect();
            if (!screen.Encloses(place)) throw new InvalidOperationException($"{label} is off the screen in {window.Title}");
            if (buttons.Any(b => b.Button != button && b.Button.GetGlobalRect().Intersects(place))) throw new InvalidOperationException($"Something covers {label} in {window.Title}");
        }
        var found = new HashSet<Control>();
        var next = new Queue<Control>([GetViewport().GuiGetFocusOwner()]);
        while (next.TryDequeue(out var at))
        {
            if (!found.Add(at)) continue;
            foreach (var side in Enum.GetValues<Side>()) if (at.FindValidFocusNeighbor(side) is { } beside) next.Enqueue(beside);
        }
        if (buttons.FirstOrDefault(b => !b.Button.Disabled && !found.Contains(b.Button)) is { Label: { } lost }) throw new InvalidOperationException($"The D-pad does not reach {lost} in {window.Title}");
        await Menu(window);
    }

    /// <summary>The menu opens in a town too, with the mouse and the gamepad, and the town waits below it.</summary>
    private async Task Menu(MapWindow window)
    {
        async Task Frames() { for (var i = 0; i < 4; i++) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame); }
        void Must(bool right, string trouble) { if (!right) throw new InvalidOperationException($"{trouble} in {window.Title}"); }
        bool Up() => Map.Button("Save and leave")?.IsVisibleInTree() == true;
        var (focus, inn) = (GetViewport().GuiGetFocusOwner(), Map.Window.Find("inn") ?? Map.Window.Find("leave"));
        Click(Map.Button("Menu")!.GetGlobalRect().GetCenter());
        await Frames();
        Must(Up(), "A click did not open the menu");
        Must(Map.Button("Deck")?.IsVisibleInTree() != true || Map.Button("Deck")!.FocusMode == Control.FocusModeEnum.None, "The menu offers the deck");
        await Picture();
        Click(inn!.GetGlobalRect().GetCenter());
        await Frames();
        Must(Up() && Map.Window.Open == window, "A click went through the menu");
        Click(Map.Button("Settings")!.GetGlobalRect().GetCenter());
        await Frames();
        await PadCheck.Press(this, JoyButton.B);
        await Frames();
        Must(Up() && Map.Window.Open == window, "Closing the settings closed more than that");
        await PadCheck.Press(this, JoyButton.B);
        await Frames();
        Must(!Up() && Map.Window.Open == window && !Map.Choosing, "B did not just close the menu");
        Must(GetViewport().GuiGetFocusOwner() == focus, "The menu lost the player's place");
        await PadCheck.Press(this, JoyButton.Start);
        await Frames();
        Must(Up(), "Start did not open the menu");
        Click(Map.Button("Carry on")!.GetGlobalRect().GetCenter());
        await Frames();
        Must(!Up() && Map.Window.Open == window, "Carry on did not just close the menu");
        GD.Print($"The menu works in {window.Title}");
    }

    /// <summary>What to do in a window, best first. In each town that is one round through its card shop.</summary>
    private IEnumerable<string> Wanted(MapWindow window, List<string> open) => window.Kind switch
    {
        "encounter" => _fights >= 2 ? ["withdraw", "fight"] : ["fight"],
        "dungeon" => ["enter"],
        "stairs" => ["hoard", "stay"],
        "sage" when Map.Places.All(p => p.Kind != "DUNGEON") => ["clue", "back"],
        "town" when !_done.Contains($"{window.Title} sage") && open.Contains("sage") => ["sage"],
        "town" when !_done.Contains($"{window.Title} shop") => ["shop"],
        "town" when !_done.Contains($"{window.Title} sell") => ["sell"],
        "shop" when open[^1].StartsWith("buy") && !_done.Contains($"{window.Title} {open[^1]}") => [open[^1]],
        "sell" when !_done.Contains($"{window.Title} {open[^1]}") => [open[^1]],
        "town" when !_done.Contains($"{window.Title} inn") => ["inn"],
        "inn" when !_done.Contains($"{window.Title} rest") && open.Contains("rest") => ["rest"],
        // One game with a guest is enough.
        "inn" when open.Contains("guest") && _guests == 0 => ["guest"],
        "guest" => _guests++ == 0 ? ["bet10", "back"] : ["back"],
        "thief" => _fights >= 2 ? ["forget"] : ["chase"],
        "ruin" => ["search", "leave"],
        "reward" => ["card"],
        _ => ["back", "leave"],
    };

    /// <summary>Opens the chronicle with its button and closes it.</summary>
    private async Task Chronicle()
    {
        while (Map.Button("Chronicle") is null) await Seconds(0.1);
        Click(Map.Button("Chronicle")!.GetGlobalRect().GetCenter());
        for (var since = Time.GetTicksMsec(); Map.Window.Open is null;)
        {
            if (Time.GetTicksMsec() - since > 10_000) throw new InvalidOperationException("The chronicle did not open");
            await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        }
        if (Map.Window.Open is not { Kind: "chronicle", Rows: [.., { Text: "You enter Shandalar." }] }) throw new InvalidOperationException("The chronicle does not start at the beginning");
        await Answer(Map.Window.Open);
    }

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
        await Search(Map.Window.Open);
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
        // Or the next click on the map would land on a card.
        while (Map.Window.Open is { } window) await Answer(window);
    }

    /// <summary>Types a card's name with the keyboard, and clicks on a color.</summary>
    private async Task Search(MapWindow window)
    {
        async Task Frames() { for (var i = 0; i < 4; i++) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame); }
        void Must(bool right, string trouble) { if (!right) throw new InvalidOperationException(trouble); }
        void Type(Key key, long letter = 0) { foreach (var down in new[] { true, false }) Input.ParseInputEvent(new InputEventKey { Keycode = key, PhysicalKeycode = key, Unicode = down ? letter : 0, Pressed = down }); }
        var bar = Map.Window.Bar;
        var all = Map.Window.Shown.ToList();
        var wanted = window.Cards.First(c => c.About!.Kind == "land").About!.Name;
        await Frames();
        Click(bar.Field.GetGlobalRect().GetCenter());
        await Frames();
        foreach (var letter in wanted) Type((Key)char.ToUpperInvariant(letter), letter);
        await Frames();
        var found = Map.Window.Shown.ToList();
        Must(bar.Field.Text == wanted && found.Count > 0 && found.Count < all.Count, $"Typing {wanted} into \"{bar.Field.Text}\" shows {found.Count} of {all.Count} cards");
        await Picture();
        Type(Key.Escape);
        await Frames();
        Must(Map.Window.Open is not null, "Escape in the search closed the deck");
        bar.Field.Clear();
        bar.Field.EmitSignal(LineEdit.SignalName.TextChanged, "");
        var color = window.Cards.First(c => c.About!.Kind == "land").About!.Colors[0];
        Click(bar.Find(color.ToString())!.GetGlobalRect().GetCenter());
        await Frames();
        Must(Map.Window.Shown.All(id => window.Cards.First(c => c.Card == id).About!.Colors.Contains(color)), $"There is more than {color} on show");
        Click(bar.Find(color.ToString())!.GetGlobalRect().GetCenter());
        await Frames();
        Must(Map.Window.Shown.SequenceEqual(all), "Without a search, not every card came back");
        GD.Print($"Searched {all.Count} cards for {wanted}: {found.Count}");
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
            if (Map.View.Dungeon is not null) return;
            var player = Map.View.Player;
            var (dx, dy) = (x - player.X, y - player.Y);
            var far = Math.Sqrt(dx * dx + dy * dy);
            if (far < 0.1) return;
            // The detour around a lake can need a few clicks, so aim straight at the goal once it is on screen.
            var part = Math.Min(1, 3.2 / far);
            // Near the edge of the land, a button can lie over the goal.
            while (part > 0.05 && Covered(Map.OnScreen(player.X + dx * part, player.Y + dy * part))) part *= 0.8;
            Click(Map.OnScreen(player.X + dx * part, player.Y + dy * part));
            await Seconds(0.7);
            if (tries % 8 == 2) await Picture();
        }
    }

    private bool Covered(Vector2 at) => Map.FindChildren("*", nameof(Button), true, false).Cast<Button>().Any(b => b.IsVisibleInTree() && b.GetGlobalRect().Grow(6).HasPoint(at));

    /// <summary>Explores the dungeon by clicking, fights everybody in it, and takes the hoard, unless it loses.</summary>
    private async Task Dungeon()
    {
        _beenBelow = true;
        var (name, id) = (Map.View.Dungeon!.Name, Map.View.Dungeon.Id);
        for (var tries = 0; Map.View.Dungeon is { } dungeon && dungeon.Id == id; tries++)
        {
            if (tries == 400) throw new InvalidOperationException($"Got lost in {name} with {dungeon.Foes} enemies left");
            var rows = dungeon.Rows;
            char At(int x, int y) => y < 0 || y >= rows.Length || x < 0 || x >= rows[y].Length ? '#' : rows[y][x];
            (int X, int Y)[] sides = [(0, 1), (0, -1), (1, 0), (-1, 0)];
            var foes = Map.View.Enemies.Select(e => ((int)e.X, (int)e.Y)).ToHashSet();
            bool Wanted((int X, int Y) at) => foes.Contains(at) || sides.Any(s => At(at.X + s.X, at.Y + s.Y) == ' ')
                || (dungeon.Foes == 0 && dungeon.Things.Any(t => (t.X, t.Y) == at && !t.Open && t.Kind != "ENTRANCE"));
            // The nearest thing to do, tile by tile.
            var start = ((int)Map.View.Player.X, (int)Map.View.Player.Y);
            var from = new Dictionary<(int X, int Y), (int, int)> { [start] = start };
            var line = new Queue<(int X, int Y)>([start]);
            (int X, int Y)? found = null;
            while (found is null && line.TryDequeue(out var at))
            {
                if (at != start && Wanted(at)) found = at;
                foreach (var (dx, dy) in sides)
                {
                    var next = (at.X + dx, at.Y + dy);
                    if (At(next.Item1, next.Item2) == '.' && from.TryAdd(next, at)) line.Enqueue(next);
                }
            }
            if (found is not { } goal) throw new InvalidOperationException($"Nowhere to go in {name} with {dungeon.Foes} enemies left");
            var way = new List<(int X, int Y)>();
            for (var at = goal; at != start; at = from[at]) way.Insert(0, at);
            var spot = way[Math.Min(way.Count, 4) - 1];
            Click(Map.OnScreen(spot.X + 0.5, spot.Y + 0.5));
            await Seconds(0.7);
            if (tries % 5 == 1) await Picture();
        }
        GD.Print($"Out of {name} with {Map.View.You.Life} life after {Map.View.Time:0.0} seconds");
        await Seconds(0.3);
        await Picture();
    }

    private async Task Picture()
    {
        if (Main.Argument("shots") is not { Length: > 0 } folder) return;
        await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        GetViewport().GetTexture().GetImage().SavePng($"{folder}/{_picture++:00}.png");
    }
}
