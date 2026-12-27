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

    /// <summary>Opens the settings during the duel, changes one, and goes back to it.</summary>
    private async Task TrySettings()
    {
        SettingsPanel? Open() => GetParent().GetChildren().OfType<SettingsPanel>().FirstOrDefault(s => !s.IsQueuedForDeletion());
        void Check(bool right, string trouble) { if (!right) throw new InvalidOperationException(trouble); }
        var spot = Input.Spot;
        await Press(this, JoyButton.Start);
        await Frames(3);
        Check(Open() is not null, "Start did not open the settings");
        await Picture("settings page");
        await FocusOn(this, Open()!.Find("speed"));
        await Press(this, JoyButton.A);
        await Frames(3);
        Check(GameSettings.DuelSpeed == 1, "A did not change the duel speed");
        await Press(this, JoyButton.DpadLeft);
        await Press(this, JoyButton.B);
        await Frames(3);
        Check(Open() is null, "B did not close the settings");
        Check(Input.Spot == spot, "The gamepad played on behind the settings");
        GameSettings.DuelSpeed = 0;
    }

    private int _asked;
    private bool _read;

    private T? Page<T>() where T : CanvasLayer => GetParent().GetChildren().OfType<T>().FirstOrDefault(s => !s.IsQueuedForDeletion());
    private static void Must(bool right, string trouble) { if (!right) throw new InvalidOperationException(trouble); }

    /// <summary>Reads the log once there is something to scroll, and with --give-up=main gives up when asked for that.</summary>
    protected override async Task<bool> Other(Waiting ask)
    {
        if (++_asked >= 25 && !_read)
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
        var when = Main.Argument("give-up");
        if (_asked < 6 || when is null) return false;
        if (when == "busy" && ask.Kind == "main") { _ = GiveUp(); return false; }
        if (ask.Kind != when) return false;
        await GiveUp();
        return true;
    }

    private bool _gone;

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
            await FocusOn(this, Page<SettingsPanel>()!.Labelled("Give up the duel")!);
            await Press(this, JoyButton.A);
            await Frames(3);
            await Picture("giveup page");
            Must(GetViewport().GuiGetFocusOwner() == Page<SettingsPanel>()!.Labelled("Keep playing"), "The warning does not start on the safe button");
            if (sure == 0) await Press(this, JoyButton.B);
            else
            {
                await FocusOn(this, Page<SettingsPanel>()!.Labelled("Give up")!);
                await Press(this, JoyButton.A);
            }
            await Frames(3);
            Must(Page<SettingsPanel>() is null, "The warning did not close");
        }
    }

    /// <summary>The way there with the D-pad alone.</summary>
    protected override async Task Reach(string iid)
    {
        await Frames(2);
        var tried = new System.Collections.Generic.HashSet<(string?, JoyButton)>();
        var way = new System.Collections.Generic.List<string>();
        for (var i = 0; i < 40 && Input.Spot != iid; i++)
        {
            way.Add(Where(Input.Spot!));
            var to = Input.WhereIs(iid) - Input.WhereIs(Input.Spot!);
            var across = to.X > 0 ? JoyButton.DpadRight : JoyButton.DpadLeft;
            var along = to.Y > 0 ? JoyButton.DpadDown : JoyButton.DpadUp;
            await Press(this, tried.Add((Input.Spot, across)) ? across : tried.Add((Input.Spot, along)) ? along
                : tried.Add((Input.Spot, JoyButton.DpadRight)) ? JoyButton.DpadRight : JoyButton.DpadUp);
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
        // The first button of all only shows where the gamepad points.
        if (Input.Spot is null) { await Press(this, JoyButton.DpadDown); await Frames(2); }
        // Half of the time by direction, which can get stuck between cards. The shoulder buttons reach everything.
        var way = new System.Collections.Generic.List<string> { Input.Spot ?? "" };
        if (_taps++ % 2 == 0)
            for (var i = 0; i < 12 && Input.Spot != target; i++)
            {
                var before = Input.Spot;
                // Creatures that fly or attack are a little higher up in the same row.
                var to = Input.WhereIs(target) - Input.WhereIs(before!);
                await Press(this, Mathf.Abs(to.Y) > GetViewport().GetVisibleRect().Size.Y * 0.11f ? to.Y > 0 ? JoyButton.DpadDown : JoyButton.DpadUp : to.X > 0 ? JoyButton.DpadRight : JoyButton.DpadLeft);
                way.Add(Input.Spot!);
                if (Input.Spot == before) break;
            }
        if (_taps % 2 == 1 && Input.Spot != target)
        {
            _wandered++;
            GD.Print($"Missed {Where(target)}: {string.Join(" > ", way.Select(Where))}");
        }
        for (var i = 0; i < 60 && Input.Spot != target; i++) await Press(this, JoyButton.RightShoulder);
        if (Input.Spot != target) throw new InvalidOperationException($"The gamepad can't reach {target}. It is at {Input.Spot}, of {string.Join(" ", Input.Spots())}");
        await Picture(target);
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
        await Press(this, name == "-" ? JoyButton.DpadLeft : PadBadge.Of(button)!.Key);
        await Frames(6);
    }

    protected override async Task Choose(string id)
    {
        await Frames(4);
        await Picture("choice");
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
        var hint = $"{(Board is null ? "decks" : Hud.Choosing ? "choice" : Hud.PickingX ? "x" : of.Contains(' ') ? of.Split(' ')[0] : $"spot-{(of is "p" or "o" ? "player" : Board.Find(of)?.Zone.ToString() ?? of)}{(Input.WhereIs(of).X < GetViewport().GetVisibleRect().Size.X / 4 ? "-left" : "")}")}";
        if (!_seen.Add(hint) || Main.Argument("shots") is not { Length: > 0 } folder) return;
        await Frames(12);
        await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        GetViewport().GetTexture().GetImage().SavePng($"{folder}/pad-{_seen.Count:00}-{hint}.png");
    }

    public override void _ExitTree()
    {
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
