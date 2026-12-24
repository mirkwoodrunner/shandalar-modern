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

    protected override async Task Tap(string target)
    {
        await Frames(2);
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
