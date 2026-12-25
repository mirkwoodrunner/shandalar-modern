using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>What has happened in the duel, as a page over it. It opens at the end, where the news is.</summary>
public partial class LogPanel : CanvasLayer
{
    private const float ScrollSpeed = 1100;

    private readonly ScrollContainer _scroll = new() { HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled, SizeFlagsVertical = Control.SizeFlags.ExpandFill };
    private IReadOnlyList<LogLine> _lines = [];
    private Action _closed = null!;
    private Button _back = null!;
    private double _at;

    public static LogPanel Open(Node over, IReadOnlyList<LogLine> lines, Action closed)
    {
        // A copy, because the duel may go on below.
        var panel = new LogPanel { Layer = 6, _lines = [.. lines], _closed = closed };
        over.AddChild(panel);
        return panel;
    }

    /// <summary>How far down it is, for the check that plays with a gamepad.</summary>
    public int Down => _scroll.ScrollVertical;

    public override async void _Ready()
    {
        var shade = new ColorRect { Color = new(0.03f, 0.02f, 0.04f, 0.55f), MouseFilter = Control.MouseFilterEnum.Stop };
        var box = new PanelContainer();
        box.AddThemeStyleboxOverride("panel", Hud.Box(new("17121af4"), new("c39447"), 14, 24));
        var column = new VBoxContainer();
        column.AddThemeConstantOverride("separation", 14);
        var title = Hud.Text(34, HorizontalAlignment.Center);
        title.Text = "Duel log";
        var rows = new VBoxContainer { SizeFlagsHorizontal = Control.SizeFlags.ExpandFill };
        rows.AddThemeConstantOverride("separation", 4);
        foreach (var line in _lines) rows.AddChild(Line(line));
        _scroll.AddChild(rows);
        _back = Hud.Action(20, new("3a3440"));
        (_back.Text, _back.FocusMode, _back.SizeFlagsHorizontal, _back.CustomMinimumSize) = ("Back", Control.FocusModeEnum.All, Control.SizeFlags.ShrinkCenter, new(210, 54));
        _back.Pressed += Close;
        PadBadge.On(_back, JoyButton.B);
        foreach (var part in new Control[] { title, new ColorRect { Color = new("c39447"), CustomMinimumSize = new(0, 3) }, _scroll, _back }) column.AddChild(part);
        box.AddChild(column);
        var root = new Control { MouseFilter = Control.MouseFilterEnum.Ignore };
        root.SetAnchorsPreset(Control.LayoutPreset.FullRect);
        AddChild(root);
        Hud.Pin(root, shade, 0, 0, 1, 1, 0, 0, 0, 0);
        Hud.Pin(root, box, 0.5f, 0, 0.5f, 1, -390, 40, 390, -40);
        _back.GrabFocus();
        // The lines wrap once their width is known, and only then is it clear where the end is.
        for (var i = 0; i < 2; i++) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        if (IsInstanceValid(this)) ToEnd();
    }

    private void ToEnd() => _at = _scroll.ScrollVertical = (int)_scroll.GetVScrollBar().MaxValue;

    private static Control Line(LogLine line)
    {
        var label = Hud.Text(line.Heading ? 21 : 20, HorizontalAlignment.Left);
        (label.Text, label.AutowrapMode) = (line.Text, TextServer.AutowrapMode.WordSmart);
        var mine = line.Who == "p";
        if (line.Heading) label.Modulate = new("ffd98a");
        else
        {
            label.AddThemeFontOverride("font", CardFaces.Body);
            label.Modulate = mine ? new("ffd9c2") : new("cfd8ee");
        }
        var pad = new MarginContainer { MouseFilter = Control.MouseFilterEnum.Ignore };
        pad.AddThemeConstantOverride("margin_left", line.Heading ? 0 : 22);
        pad.AddThemeConstantOverride("margin_top", line.Heading ? 12 : 0);
        pad.AddThemeConstantOverride("margin_right", 14);
        pad.AddChild(label);
        return pad;
    }

    // There is nothing to choose between here, so the directions scroll.
    public override void _Process(double delta)
    {
        if (GetViewport().GuiGetFocusOwner() is null) _back.GrabFocus();
        var keys = (Input.IsActionPressed("ui_down") ? 1 : 0) - (Input.IsActionPressed("ui_up") ? 1 : 0);
        var push = Pad.Push.Y != 0 ? Pad.Push.Y : keys;
        // The wheel and the bar move it too.
        if (push == 0) { _at = _scroll.ScrollVertical; return; }
        var most = _scroll.GetVScrollBar().MaxValue - _scroll.GetVScrollBar().Page;
        // A fast duel doesn't make the reader faster.
        _at = Math.Clamp(_at + push * ScrollSpeed * delta / Engine.TimeScale, 0, Math.Max(0, most));
        _scroll.ScrollVertical = (int)_at;
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        if (!@event.IsActionPressed("ui_cancel") && !Pad.Pressed(@event, JoyButton.Back)) return;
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
