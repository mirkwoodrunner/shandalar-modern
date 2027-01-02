using System;
using System.Collections.Generic;
using System.Linq;
using Godot;

namespace ShandalarModern;

/// <summary>The settings, as a page over whatever is on the screen. It goes away by itself when the player is done.</summary>
public partial class SettingsPanel : CanvasLayer
{
    private readonly VBoxContainer _rows = new();
    private readonly Dictionary<string, (Button Button, Label Value, Func<string> Now)> _all = [];
    private Action _closed = null!;
    private (string Text, string Warning, Action Do)? _way;
    private PanelContainer _box = null!;
    private Button _first = null!;

    /// <param name="over">What it lies over. That must take no input until the page has closed.</param>
    /// <param name="way">A way out of what lies below, such as giving up a duel. It asks first, with this warning.</param>
    public static SettingsPanel Open(Node over, Action closed, (string Text, string Warning, Action Do)? way = null)
    {
        var panel = new SettingsPanel { Layer = 6, _closed = closed, _way = way };
        over.AddChild(panel);
        return panel;
    }

    /// <summary>The row of one setting: screen, speed, mana, pass, sound, music or art.</summary>
    public Button Find(string id) => _all[id].Button;
    /// <summary>The button with this text, or none.</summary>
    public Button? Labelled(string text) => FindChildren("*", nameof(Button), true, false).Cast<Button>().FirstOrDefault(b => b.IsVisibleInTree() && b.Text == text);

    public override void _Ready()
    {
        var shade = new ColorRect { Color = new(0.03f, 0.02f, 0.04f, 0.55f), MouseFilter = Control.MouseFilterEnum.Stop };
        var box = _box = new PanelContainer();
        box.AddThemeStyleboxOverride("panel", Hud.Box(new("17121af4"), new("c39447"), 14, 24));
        _rows.AddThemeConstantOverride("separation", 12);
        var title = Hud.Text(34, HorizontalAlignment.Center);
        title.Text = "Settings";
        _rows.AddChild(title);
        _rows.AddChild(new ColorRect { Color = new("c39447"), CustomMinimumSize = new(0, 3) });

        Row("screen", "Full screen", () => GameSettings.FullScreen ? "On" : "Off", () => GameSettings.FullScreen = !GameSettings.FullScreen);
        Row("speed", "Duel speed", () => GameSettings.DuelSpeeds[GameSettings.DuelSpeed].Name,
            () => GameSettings.DuelSpeed = (GameSettings.DuelSpeed + 1) % GameSettings.DuelSpeeds.Length);
        Row("mana", "Tapping for mana", () => GameSettings.ManualMana ? "By hand" : "Automatic", () => GameSettings.ManualMana = !GameSettings.ManualMana);
        Row("pass", "Auto-pass priority", () => GameSettings.AutoPass ? "On" : "Off", () => GameSettings.AutoPass = !GameSettings.AutoPass);
        Row("sound", "Sound", () => Sounds.Volumes[GameSettings.SoundVolume].Name, () =>
        {
            GameSettings.SoundVolume = (GameSettings.SoundVolume + 1) % Sounds.Volumes.Length;
            Sounds.Play("hit"); // To hear how loud that is
        });
        Row("music", "Music", () => Sounds.Volumes[GameSettings.MusicVolume].Name, () => GameSettings.MusicVolume = (GameSettings.MusicVolume + 1) % Sounds.Volumes.Length);
        Row("art", "Card art", () => GameSettings.CardArt ? "On" : "Off, large text", () => GameSettings.CardArt = !GameSettings.CardArt);

        if (_way is { } way)
        {
            var leave = Hud.Action(22, new("4a1f1c"));
            (leave.Text, leave.Alignment, leave.FocusMode, leave.CustomMinimumSize) = (way.Text, HorizontalAlignment.Left, Control.FocusModeEnum.All, new(0, 58));
            leave.Pressed += Warn;
            _rows.AddChild(leave);
        }
        var back = Small("Back", new("3a3440"), Close);
        PadBadge.On(back, JoyButton.B);
        _rows.AddChild(back);
        box.AddChild(_rows);
        // Both are pinned to a layer, whose anchors follow the window.
        var root = new Control { MouseFilter = Control.MouseFilterEnum.Ignore };
        root.SetAnchorsPreset(Control.LayoutPreset.FullRect);
        AddChild(root);
        Hud.Pin(root, shade, 0, 0, 1, 1, 0, 0, 0, 0);
        Hud.Pin(root, box, 0.5f, 0.5f, 0.5f, 0.5f, -270, 0, 270, 0);
        box.GrowVertical = Control.GrowDirection.Both;
        _first = _all["screen"].Button;
        _first.GrabFocus();
    }

    private static Button Small(string text, Color color, Action pressed)
    {
        var button = Hud.Action(20, color);
        (button.Text, button.FocusMode, button.SizeFlagsHorizontal, button.CustomMinimumSize) = (text, Control.FocusModeEnum.All, Control.SizeFlags.ShrinkCenter, new(210, 54));
        button.Pressed += pressed;
        return button;
    }

    /// <summary>The same page asks whether the player means it. It starts on the button that changes nothing.</summary>
    private void Warn()
    {
        var (text, warning, act) = _way!.Value;
        _rows.Hide();
        var column = new VBoxContainer();
        column.AddThemeConstantOverride("separation", 18);
        var title = Hud.Text(30, HorizontalAlignment.Center);
        title.Text = text;
        var why = Hud.Text(21, HorizontalAlignment.Center);
        why.AddThemeFontOverride("font", CardFaces.Body);
        (why.Text, why.AutowrapMode, why.CustomMinimumSize) = (warning, TextServer.AutowrapMode.WordSmart, new(480, 0));
        var buttons = new HBoxContainer { Alignment = BoxContainer.AlignmentMode.Center };
        buttons.AddThemeConstantOverride("separation", 20);
        var no = Small("Keep playing", new("3a3440"), Close);
        PadBadge.On(no, JoyButton.B);
        buttons.AddChild(no);
        buttons.AddChild(Small("Concede", new("8c2f22"), () => { Close(); act(); }));
        foreach (var part in new Control[] { title, why, buttons }) column.AddChild(part);
        _box.AddChild(column);
        _box.ResetSize();
        _first = no;
        no.GrabFocus();
    }

    /// <summary>One setting: its name on the left and what it is now on the right. Pressing it goes on to the next value.</summary>
    private void Row(string id, string name, Func<string> now, Action next)
    {
        var button = Hud.Action(22, new("241d29"));
        (button.Text, button.Alignment, button.FocusMode, button.CustomMinimumSize) = (name, HorizontalAlignment.Left, Control.FocusModeEnum.All, new(0, 54));
        var value = Hud.Text(22, HorizontalAlignment.Right);
        value.Modulate = new("ffd98a");
        Hud.Pin(button, value, 0, 0, 1, 1, 0, 0, -14, 0);
        button.Pressed += next;
        _all[id] = (button, value, now);
        _rows.AddChild(button);
    }

    // Full screen can change without this page, with F11.
    public override void _Process(double delta)
    {
        foreach (var (_, value, now) in _all.Values) value.Text = now();
        // A click beside the rows takes the focus away, and the gamepad would have nowhere to start from.
        if (GetViewport().GuiGetFocusOwner() is null) _first.GrabFocus();
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        if (!@event.IsActionPressed("ui_cancel")) return;
        GetViewport().SetInputAsHandled();
        Close();
    }

    private void Close()
    {
        if (IsQueuedForDeletion()) return;
        QueueFree();
        _closed();
    }
}
