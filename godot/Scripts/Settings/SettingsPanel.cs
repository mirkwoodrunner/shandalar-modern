using System;
using System.Collections.Generic;
using Godot;

namespace ShandalarModern;

/// <summary>The settings, as a page over whatever is on the screen. It goes away by itself when the player is done.</summary>
public partial class SettingsPanel : CanvasLayer
{
    private readonly VBoxContainer _rows = new();
    private readonly Dictionary<string, (Button Button, Label Value, Func<string> Now)> _all = [];
    private Action _closed = null!;

    /// <param name="over">What it lies over. That must take no input until the page has closed.</param>
    public static SettingsPanel Open(Node over, Action closed)
    {
        var panel = new SettingsPanel { Layer = 6, _closed = closed };
        over.AddChild(panel);
        return panel;
    }

    /// <summary>The row of one setting: screen or speed.</summary>
    public Button Find(string id) => _all[id].Button;

    public override void _Ready()
    {
        var shade = new ColorRect { Color = new(0.03f, 0.02f, 0.04f, 0.55f), MouseFilter = Control.MouseFilterEnum.Stop };
        var box = new PanelContainer();
        box.AddThemeStyleboxOverride("panel", Hud.Box(new("17121af4"), new("c39447"), 14, 24));
        _rows.AddThemeConstantOverride("separation", 12);
        var title = Hud.Text(34, HorizontalAlignment.Center);
        title.Text = "Settings";
        _rows.AddChild(title);
        _rows.AddChild(new ColorRect { Color = new("c39447"), CustomMinimumSize = new(0, 3) });

        Row("screen", "Full screen", () => GameSettings.FullScreen ? "On" : "Off", () => GameSettings.FullScreen = !GameSettings.FullScreen);
        Row("speed", "Duel speed", () => GameSettings.DuelSpeeds[GameSettings.DuelSpeed].Name,
            () => GameSettings.DuelSpeed = (GameSettings.DuelSpeed + 1) % GameSettings.DuelSpeeds.Length);

        var back = Hud.Action(20, new("3a3440"));
        (back.Text, back.FocusMode, back.SizeFlagsHorizontal, back.CustomMinimumSize) = ("Back", Control.FocusModeEnum.All, Control.SizeFlags.ShrinkCenter, new(210, 54));
        back.Pressed += Close;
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
        _all["screen"].Button.GrabFocus();
    }

    /// <summary>One setting: its name on the left and what it is now on the right. Pressing it goes on to the next value.</summary>
    private void Row(string id, string name, Func<string> now, Action next)
    {
        var button = Hud.Action(22, new("241d29"));
        (button.Text, button.Alignment, button.FocusMode, button.CustomMinimumSize) = (name, HorizontalAlignment.Left, Control.FocusModeEnum.All, new(0, 58));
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
        if (GetViewport().GuiGetFocusOwner() is null) _all["screen"].Button.GrabFocus();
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
