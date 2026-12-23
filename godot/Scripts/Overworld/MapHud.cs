using System;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>Everything flat on the screen while on the map.</summary>
public partial class MapHud : CanvasLayer
{
    private readonly Label _place = Hud.Text(30, HorizontalAlignment.Left);
    private readonly Label _ground = Hud.Text(18, HorizontalAlignment.Left);
    private readonly Label _hint = Hud.Text(18, HorizontalAlignment.Center);
    private readonly Label _banner = Hud.Text(52, HorizontalAlignment.Center);
    private readonly Label _below = Hud.Text(22, HorizontalAlignment.Center);
    private readonly Button _menu = Hud.Action(18, new("3a3440"));
    private readonly PanelContainer _box = new() { Visible = false };
    private readonly VBoxContainer _buttons = new();

    public event Action? Menu;

    public override void _Ready()
    {
        var root = new Control { MouseFilter = Control.MouseFilterEnum.Ignore };
        root.SetAnchorsPreset(Control.LayoutPreset.FullRect);
        AddChild(root);
        Hud.Pin(root, _place, 0, 0, 0, 0, 28, 18, 640, 56);
        Hud.Pin(root, _ground, 0, 0, 0, 0, 28, 56, 640, 82);
        Hud.Pin(root, _hint, 0, 1, 1, 1, 0, -54, 0, -22);
        Hud.Pin(root, _banner, 0, 0.5f, 1, 0.5f, 0, -170, 0, -90);
        Hud.Pin(root, _below, 0, 0.5f, 1, 0.5f, 0, -92, 0, -52);
        Hud.Pin(root, _menu, 1, 0, 1, 0, -128, 22, -28, 64);
        _menu.Text = "Menu";
        _menu.Pressed += () => Menu?.Invoke();
        (_banner.Modulate, _below.Modulate) = (Colors.Transparent, Colors.Transparent);
        _box.AddThemeStyleboxOverride("panel", Hud.Box(new("17121a"), new("c39447"), 14, 26));
        _buttons.AddThemeConstantOverride("separation", 14);
        _box.AddChild(_buttons);
        Hud.Pin(root, _box, 0.5f, 0.5f, 0.5f, 0.5f, -170, -100, 170, 100);
    }

    public void Where(Place? place, string ground)
    {
        _place.Text = place?.Name ?? ground;
        _ground.Text = place is null ? "" : place.Kind[0] + place.Kind[1..].ToLowerInvariant();
    }

    public void Hint(string text)
    {
        _hint.Text = text;
        CreateTween().TweenProperty(_hint, "modulate:a", 0f, 1.5).SetDelay(7);
    }

    public async Task Banner(string title, string below)
    {
        (_banner.Text, _below.Text) = (title, below);
        var tween = CreateTween();
        tween.TweenProperty(_banner, "modulate:a", 1f, 0.2);
        tween.Parallel().TweenProperty(_below, "modulate:a", 1f, 0.2);
        tween.TweenInterval(1.8);
        tween.TweenProperty(_banner, "modulate:a", 0f, 0.3);
        tween.Parallel().TweenProperty(_below, "modulate:a", 0f, 0.3);
        await ToSignal(tween, Tween.SignalName.Finished);
    }

    public void OpenMenu(Action carryOn, Action leave)
    {
        foreach (var old in _buttons.GetChildren()) { _buttons.RemoveChild(old); old.QueueFree(); }
        foreach (var (text, color, act) in new[] { ("Carry on", new Color("3f6b2f"), carryOn), ("Leave", new Color("a4481f"), leave) })
        {
            var button = Hud.Action(24, color);
            button.Text = text;
            button.FocusMode = Control.FocusModeEnum.All;
            button.CustomMinimumSize = new(280, 60);
            button.Pressed += () => { _box.Hide(); act(); };
            _buttons.AddChild(button);
        }
        _box.Show();
        _buttons.GetChild<Button>(0).GrabFocus();
    }

    public void Trouble(string message)
    {
        _hint.Modulate = Colors.White;
        _hint.Text = $"Something went wrong and the journey has to stop. {message}";
    }
}
