using System;
using System.Linq;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>Everything flat on the screen while on the map.</summary>
public partial class MapHud : CanvasLayer
{
    private readonly Label _place = Hud.Text(30, HorizontalAlignment.Left);
    private readonly Label _ground = Hud.Text(18, HorizontalAlignment.Left);
    private readonly Label _hint = Hud.Text(18, HorizontalAlignment.Center);
    private readonly Label _you = Hud.Text(20, HorizontalAlignment.Right);
    private readonly VBoxContainer _news = new() { Alignment = BoxContainer.AlignmentMode.End, MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly Button _menu = Hud.Action(18, new("3a3440"));
    private readonly PanelContainer _box = new() { Visible = false };
    private readonly VBoxContainer _buttons = new();

    public event Action? Menu;
    public WindowPanel Window { get; } = new();

    public override void _Ready()
    {
        var root = new Control { MouseFilter = Control.MouseFilterEnum.Ignore };
        root.SetAnchorsPreset(Control.LayoutPreset.FullRect);
        AddChild(root);
        Hud.Pin(root, _place, 0, 0, 0, 0, 28, 18, 640, 56);
        Hud.Pin(root, _ground, 0, 0, 0, 0, 28, 56, 640, 82);
        Hud.Pin(root, _hint, 0, 1, 1, 1, 0, -54, 0, -22);
        Hud.Pin(root, _you, 1, 0, 1, 0, -800, 24, -150, 62);
        Hud.Pin(root, _news, 0, 1, 0, 1, 28, -300, 620, -66);
        Hud.Pin(root, _menu, 1, 0, 1, 0, -128, 22, -28, 64);
        _menu.Text = "Menu";
        _menu.Pressed += () => Menu?.Invoke();
        _box.AddThemeStyleboxOverride("panel", Hud.Box(new("17121a"), new("c39447"), 14, 26));
        _buttons.AddThemeConstantOverride("separation", 14);
        _box.AddChild(_buttons);
        root.AddChild(Window);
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

    public void Show(You you) => _you.Text = string.Join("     ", new[]
    {
        $"Life {you.Life} of {you.MaxLife}", $"Gold {you.Gold}",
        you.Gems > 0 ? $"Gems {you.Gems}" : "", you.RedAmulets > 0 ? $"Red amulets {you.RedAmulets}" : "",
    }.Where(part => part.Length > 0));

    /// <summary>A line at the lower left that fades after a while.</summary>
    public void Tell(News news)
    {
        var line = Hud.Text(20, HorizontalAlignment.Left);
        line.Text = news.Text;
        line.AutowrapMode = TextServer.AutowrapMode.WordSmart;
        line.AddThemeFontOverride("font", CardFaces.BodyBold);
        line.Modulate = news.Tone switch { "good" => new("ffd98a"), "bad" => new("ff9a80"), _ => Colors.White };
        _news.AddChild(line);
        if (_news.GetChildCount() > 5) _news.GetChild(0).Free();
        var tween = line.CreateTween();
        tween.TweenProperty(line, "modulate:a", 0f, 1.2).SetDelay(7);
        tween.TweenCallback(Callable.From(line.QueueFree));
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
