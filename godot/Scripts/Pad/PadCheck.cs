using System;
using System.Linq;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>Plays the duel with a gamepad. It only presses the buttons that the screen names.</summary>
public partial class PadCheck : MouseCheck
{
    private readonly System.Collections.Generic.HashSet<string> _seen = [];
    private int _taps;
    private int _wandered;

    public PlayerInput Input { get; set; } = null!;

    protected override bool Drags => false;
    private bool _set;

    /// <summary>The first button of all only shows where the gamepad points.</summary>
    private async Task Wake()
    {
        if (Input.Spot is not null) return;
        await Press(this, JoyButton.DpadDown);
        await Frames(2);
    }

    /// <summary>Opens the settings during the duel, changes one, and goes back to it.</summary>
    private async Task TrySettings()
    {
        SettingsPanel? Open() => GetParent().GetChildren().OfType<SettingsPanel>().FirstOrDefault(s => !s.IsQueuedForDeletion());
        void Check(bool right, string trouble) { if (!right) throw new InvalidOperationException(trouble); }
        await Wake();
        var spot = Input.Spot;
        await Press(this, JoyButton.Start);
        await Frames(3);
        Check(Open() is not null, "Start did not open the settings");
        await Picture("settings page");
        await FocusOn(this, Open()!.Find("speed"));
        await Press(this, JoyButton.A);
        await Frames(3);
        Check(GameSettings.DuelSpeed == 1, "A did not change the duel speed");
        var (sound, music) = (AudioServer.GetBusIndex("Sound"), AudioServer.GetBusIndex("Music"));
        await FocusOn(this, Open()!.Find("sound"));
        await Press(this, JoyButton.A);
        await FocusOn(this, Open()!.Find("music"));
        await Press(this, JoyButton.A);
        await Press(this, JoyButton.A);
        await Frames(3);
        Check(GameSettings.SoundVolume == 3 && AudioServer.GetBusVolumeDb(sound) == 0 && !AudioServer.IsBusMute(sound), "A did not turn the sound up");
        Check(GameSettings.MusicVolume == 0 && AudioServer.IsBusMute(music), "A did not turn the music off");
        await Press(this, JoyButton.DpadLeft);
        await Press(this, JoyButton.B);
        await Frames(3);
        Check(Open() is null, "B did not close the settings");
        Check(Input.Spot == spot, $"The gamepad played on behind the settings, from {spot} to {Input.Spot}");
        (GameSettings.DuelSpeed, GameSettings.SoundVolume, GameSettings.MusicVolume) = (0, 2, 2);
    }

    private int _asked;
    private bool _read;

    private T? Page<T>() where T : CanvasLayer => GetParent().GetChildren().OfType<T>().FirstOrDefault(s => !s.IsQueuedForDeletion());
    private static void Must(bool right, string trouble) { if (!right) throw new InvalidOperationException(trouble); }

    /// <summary>Reads the log once there is something to scroll, and with --give-up=main gives up when asked for that.</summary>
    protected override async Task<bool> Other(Waiting ask)
    {
        await Frames(2);
        MustConnect();
        if (ask.Kind == "reply" && Board.View?.Stack.LastOrDefault()?.Targets.Any(t => Board.Find(t) is not null) == true) await Picture("targeted permanent");
        if (++_asked >= 25 && !_read && !GameSettings.ManualMana) // By hand, the log is still short by now.
        {
            _read = true;
            await Press(this, JoyButton.Back);
            await Frames(6);
            Must(Page<LogPanel>() is { Down: > 0 }, "The View button did not open the end of the log");
            var end = Page<LogPanel>()!.Down;
            await Picture("log page");
            Godot.Input.ParseInputEvent(new InputEventJoypadButton { ButtonIndex = JoyButton.DpadUp, Pressed = true });
            await Frames(15);
            Godot.Input.ParseInputEvent(new InputEventJoypadButton { ButtonIndex = JoyButton.DpadUp, Pressed = false });
            await Frames(2);
            Must(Page<LogPanel>()!.Down < end, "Up did not scroll the log");
            await Press(this, JoyButton.B);
            await Frames(3);
            Must(Page<LogPanel>() is null, "B did not close the log");
        }
        // Once by hand with nothing to pay for, as a player who likes to have the mana ready.
        if (GameSettings.ManualMana && !_tapped && ask.Kind == "main" && ask.Taps.Length > 0)
        {
            _tapped = true;
            await Tap(ask.Taps[0]);
            GD.Print("Tapped a land ahead of time");
            return true;
        }
        var when = Main.Argument("give-up");
        if (_asked < 6 || when is null) return false;
        if (when == "busy" && ask.Kind == "main") { _ = GiveUp(); return false; }
        if (ask.Kind != when) return false;
        await GiveUp();
        return true;
    }

    private bool _gone;
    private bool _tapped;

    private async Task GiveUp()
    {
        if (_gone) return;
        _gone = true;
        // While nobody asks anything, if it is to be then.
        while (Main.Argument("give-up") == "busy" && Input.Spots().Count > 0) await Frames(1);
        GD.Print($"Gives up, {(Hud.Choosing ? "with a list open" : Input.Spots().Count > 0 ? "while asked" : "while nobody asks")}");
        for (var sure = 0; sure < 2; sure++)
        {
            await Press(this, JoyButton.Start);
            await Frames(3);
            await FocusOn(this, Page<SettingsPanel>()!.Labelled("Concede the duel")!);
            await Press(this, JoyButton.A);
            await Frames(3);
            await Picture("giveup page");
            Must(GetViewport().GuiGetFocusOwner() == Page<SettingsPanel>()!.Labelled("Keep playing"), "The warning does not start on the safe button");
            if (sure == 0) await Press(this, JoyButton.B);
            else
            {
                await FocusOn(this, Page<SettingsPanel>()!.Labelled("Concede")!);
                await Press(this, JoyButton.A);
            }
            await Frames(3);
            Must(Page<SettingsPanel>() is null, "The warning did not close");
        }
    }

    private static readonly (Vector2I Way, JoyButton Button)[] Ways =
        [(Vector2I.Left, JoyButton.DpadLeft), (Vector2I.Right, JoyButton.DpadRight), (Vector2I.Up, JoyButton.DpadUp), (Vector2I.Down, JoyButton.DpadDown)];

    private int _ways;

    /// <summary>What a player would press to get closer.</summary>
    private (Vector2I Way, JoyButton Button) Closer(string from, string to)
    {
        var way = Input.WhereIs(to) - Input.WhereIs(from);
        return Mathf.Abs(way.Y) > Mathf.Min(Input.RowHeight, Mathf.Abs(way.X)) ? Ways[way.Y > 0 ? 3 : 2] : Ways[way.X > 0 ? 1 : 0];
    }

    /// <summary>The spots on the way if the player always presses toward the goal. It ends elsewhere if that never gets there.</summary>
    private System.Collections.Generic.List<string> Obvious(string from, string to, System.Collections.Generic.List<string> spots)
    {
        var way = new System.Collections.Generic.List<string> { from };
        while (way[^1] != to && Input.Toward(way[^1], Closer(way[^1], to).Way, spots) is { } next && !way.Contains(next)) way.Add(next);
        return way;
    }

    /// <summary>Pressing toward something has to lead there, from everywhere to everywhere.</summary>
    private void MustConnect()
    {
        var spots = Input.Spots();
        foreach (var from in spots)
            foreach (var to in spots.Where(s => s != from))
            {
                _ways++;
                var way = Obvious(from, to, spots);
                Must(way[^1] == to, $"Pressing toward {Where(to)} ends elsewhere: {string.Join(" > ", way.Select(Where))}. There are {string.Join(", ", spots.Select(Where))}");
            }
    }

    /// <summary>The way there with the D-pad alone.</summary>
    protected override async Task Reach(string iid)
    {
        await Frames(2);
        var way = new System.Collections.Generic.List<string>();
        for (var i = 0; i < 40 && Input.Spot != iid; i++)
        {
            way.Add(Where(Input.Spot!));
            await Press(this, Closer(Input.Spot!, iid).Button);
        }
        Must(Input.Spot == iid, $"The gamepad can't reach {Where(iid)}. It is at {Where(Input.Spot!)}, after {string.Join(" > ", way)}");
        await Picture(iid);
        await Press(this, JoyButton.A);
        await Frames(6);
        await Picture("graveyard page");
    }

    protected override async Task Tap(string target)
    {
        await Frames(2);
        await Wake();
        MustConnect();
        // Half of the time by direction. The shoulder buttons reach everything.
        var way = new System.Collections.Generic.List<string> { Input.Spot ?? "" };
        if (_taps++ % 2 == 0)
            for (var i = 0; i < 12 && Input.Spot != target; i++)
            {
                var before = Input.Spot;
                await Press(this, Closer(before!, target).Button);
                way.Add(Input.Spot!);
                if (Input.Spot == before) break;
            }
        if (_taps % 2 == 1 && Input.Spot != target)
        {
            _wandered++;
            GD.Print($"Missed {Where(target)}: {string.Join(" > ", way.Select(Where))}");
        }
        for (var i = 0; i < 60 && Input.Spot != target; i++) await Press(this, JoyButton.RightShoulder);
        if (Input.Spot != target) throw new InvalidOperationException($"The gamepad can't reach {Where(target)}. It is at {Where(Input.Spot!)}, of {string.Join(", ", Input.Spots().Select(Where))}");
        await Picture(Input.Aiming && Board.Find(target) is not null ? "aimed at it" : target);
        await Press(this, JoyButton.A);
        await Frames(6);
    }

    private string Where(string spot) => $"{Board.Find(spot)?.Data?.Name ?? spot} {Board.Find(spot)?.Zone} {(Vector2I)Input.WhereIs(spot)}";

    protected override async Task Press(string name)
    {
        await Frames(2);
        if (!_set)
        {
            _set = true;
            await TrySettings();
        }
        await Picture(name);
        var button = Hud.Find(name) ?? throw new InvalidOperationException($"There is no \"{name}\" button");
        await Press(this, name == "-" ? JoyButton.DpadLeft : name == "+" ? JoyButton.DpadRight : PadBadge.Of(button)!.Key);
        await Frames(6);
    }

    protected override async Task Choose(string id)
    {
        await Frames(4);
        await Picture(Hud.Flip is not null ? "graves of both" : "choice");
        await FocusOn(this, Hud.FindChoice(id) ?? throw new InvalidOperationException($"{id} is not among the choices"));
        await Press(this, JoyButton.A);
        await Frames(6);
    }

    protected override async Task GiveRest(string iid)
    {
        await FocusOn(this, Hud.Damage.Buttons(iid).Card);
        await Press(this, JoyButton.A);
        await Picture("damage panel");
    }

    protected override async Task Change(string iid, int by)
    {
        await FocusOn(this, Hud.Damage.Buttons(iid).Card);
        await Press(this, by > 0 ? JoyButton.DpadUp : JoyButton.DpadDown);
        await Picture("dividing panel");
    }

    /// <summary>One picture for each different screen.</summary>
    private async Task Picture(string of)
    {
        var hint = $"{(Board is null ? "decks" : of.Contains(' ') ? of.Split(' ')[0] : Hud.Choosing ? "choice" : Hud.PickingX ? "x" : $"spot-{(of is "p" or "o" ? "player" : Board.Find(of)?.Zone.ToString() ?? of)}{(Input.WhereIs(of).X < GetViewport().GetVisibleRect().Size.X / 4 ? "-left" : "")}")}";
        if (!_seen.Add(hint) || Main.Argument("shots") is not { Length: > 0 } folder) return;
        await Frames(12);
        await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        GetViewport().GetTexture().GetImage().SavePng($"{folder}/pad-{_seen.Count:00}-{hint}.png");
    }

    public override void _ExitTree()
    {
        GD.Print($"Tried {_ways} ways from one card to another, on a screen of {(Vector2I)GetViewport().GetVisibleRect().Size}.");
        if (_taps > 0) GD.Print($"The gamepad used {_taps} cards. Directions alone missed {_wandered} of {(_taps + 1) / 2} times. Seen: {string.Join(", ", _seen)}");
    }

    // -- The gamepad ---------------------------------------------------------------------------------------------

    /// <summary>Presses a button on the gamepad and lets it go.</summary>
    public static async Task Press(Node node, JoyButton button)
    {
        foreach (var down in new[] { true, false })
        {
            Godot.Input.ParseInputEvent(new InputEventJoypadButton { ButtonIndex = button, Pressed = down });
            for (var i = 0; i < 2; i++) await node.ToSignal(node.GetTree(), SceneTree.SignalName.ProcessFrame);
        }
    }

    /// <summary>Clicks somewhere with the mouse, as a tap on a touchscreen does too.</summary>
    public static async Task Click(Node node, Vector2 at)
    {
        foreach (var down in new[] { true, false })
        {
            Godot.Input.ParseInputEvent(new InputEventMouseButton { ButtonIndex = MouseButton.Left, Pressed = down, Position = at, GlobalPosition = at });
            for (var i = 0; i < 2; i++) await node.ToSignal(node.GetTree(), SceneTree.SignalName.ProcessFrame);
        }
    }

    /// <summary>Moves the focus to a button with the D-pad.</summary>
    public static async Task FocusOn(Node node, Button button)
    {
        Control? Focus() => node.GetViewport().GuiGetFocusOwner();
        for (var i = 0; i < 60 && Focus() != button; i++)
        {
            if (Focus() is not { } at) { await Press(node, JoyButton.DpadDown); continue; }
            var way = button.GetGlobalRect().GetCenter() - at.GetGlobalRect().GetCenter();
            var down = way.Y > 0 ? JoyButton.DpadDown : JoyButton.DpadUp;
            var side = way.X > 0 ? JoyButton.DpadRight : JoyButton.DpadLeft;
            var before = at;
            await Press(node, Mathf.Abs(way.Y) > 12 ? down : side);
            if (Focus() == before) await Press(node, Mathf.Abs(way.Y) > 12 ? side : down);
        }
        if (Focus() != button) throw new InvalidOperationException($"The gamepad can't reach the \"{button.Text}\" button");
    }
}
