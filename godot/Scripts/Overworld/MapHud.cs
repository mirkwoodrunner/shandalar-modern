using System;
using System.Collections.Generic;
using System.Linq;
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
    private readonly Label _you = Hud.Text(20, HorizontalAlignment.Right);
    private readonly ColorRect _dark = new() { Color = new(0.02f, 0.015f, 0.025f), Modulate = new(1, 1, 1, 0), MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly VBoxContainer _news = new() { Alignment = BoxContainer.AlignmentMode.End, MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly Button _menu = Hud.Action(18, new("3a3440"));
    private readonly PanelContainer _box = new() { Visible = false };
    /// <summary>Keeps clicks away from the window below the menu.</summary>
    private readonly ColorRect _veil = new() { Color = new(0.03f, 0.02f, 0.04f, 0.45f), MouseFilter = Control.MouseFilterEnum.Stop, Visible = false };
    private readonly VBoxContainer _buttons = new();
    private readonly Label _task = Hud.Text(18, HorizontalAlignment.Left);
    private readonly HBoxContainer _mages = new() { Alignment = BoxContainer.AlignmentMode.End, MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly HBoxContainer _pages = new() { Alignment = BoxContainer.AlignmentMode.End, MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly VBoxContainer _alerts = new() { MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly Dictionary<int, (Label Text, PanelContainer Box, Button Go)> _attacks = [];
    private readonly PanelContainer _pointer = new() { Visible = false, MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly Label _pointed = Hud.Text(18, HorizontalAlignment.Center);
    private readonly Polygon2D _tip = new() { Polygon = [new(20, 0), new(0, -11), new(0, 11)], Color = new("ffd98a"), Visible = false };
    private MenuEntry[] _entries = [];
    private Mage[] _shownMages = [];

    public event Action? Menu;
    /// <summary>The player wants to open one of the windows in the menu.</summary>
    public event Action<string>? Page;
    /// <summary>The player wants to walk to this attack.</summary>
    public event Action<Attack>? Defend;
    /// <summary>The player wants to see the whole land.</summary>
    public event Action? Map;
    public WindowPanel Window { get; } = new();
    public MapOverview Overview { get; } = new();
    private Button? _mapButton;

    public override void _Ready()
    {
        var root = new Control { MouseFilter = Control.MouseFilterEnum.Ignore };
        root.SetAnchorsPreset(Control.LayoutPreset.FullRect);
        AddChild(root);
        Hud.Pin(root, _dark, 0, 0, 1, 1, 0, 0, 0, 0);
        _pointer.AddThemeStyleboxOverride("panel", Hud.Box(new("17121ae0"), new("ffd98a"), 8, 8));
        _pointer.AddChild(_pointed);
        root.AddChild(_pointer);
        root.AddChild(_tip);
        Hud.Pin(root, _place, 0, 0, 0, 0, 28, 18, 640, 56);
        Hud.Pin(root, _ground, 0, 0, 0, 0, 28, 56, 640, 82);
        Hud.Pin(root, _hint, 0, 1, 1, 1, 0, -112, 0, -80); // Above the buttons.
        Hud.Pin(root, _you, 1, 0, 1, 0, -800, 24, -150, 62);
        Hud.Pin(root, _task, 0, 0, 0, 0, 28, 84, 640, 112);
        Hud.Pin(root, _mages, 1, 0, 1, 0, -640, 76, -28, 106);
        Hud.Pin(root, _pages, 1, 1, 1, 1, -800, -76, -28, -28);
        Hud.Pin(root, _alerts, 0.5f, 0, 0.5f, 0, -260, 118, 260, 400);
        _mages.AddThemeConstantOverride("separation", 8);
        _pages.AddThemeConstantOverride("separation", 10);
        _alerts.AddThemeConstantOverride("separation", 8);
        _menu.Text = "Menu";
        _menu.Pressed += () => Menu?.Invoke();
        PadBadge.On(_menu, JoyButton.Start);
        _box.AddThemeStyleboxOverride("panel", Hud.Box(new("17121a"), new("c39447"), 14, 26));
        _buttons.AddThemeConstantOverride("separation", 14);
        _box.AddChild(_buttons);
        root.AddChild(Window);
        // Over the windows too, because a town is one, and the player can stay there for a long time.
        Hud.Pin(root, _menu, 1, 0, 1, 0, -128, 22, -28, 64);
        // Over the windows, narrow enough to fit beside them.
        Hud.Pin(root, _news, 0, 1, 0, 1, 28, -400, 330, -40);
        Hud.Pin(root, _veil, 0, 0, 1, 1, 0, 0, 0, 0);
        Hud.Pin(root, _box, 0.5f, 0.5f, 0.5f, 0.5f, -170, -100, 170, 100);
        Hud.Pin(root, Overview, 0, 0, 1, 1, 0, 0, 0, 0);
    }

    // The widest windows reach into its corner.
    public override void _Process(double delta) => _menu.Visible = !Window.Covers(_menu.GetGlobalRect());

    /// <summary>A town says its name itself, and the mages and hints for the road are of no use in there.</summary>
    public bool Inside { set => (_place.Visible, _ground.Visible, _task.Visible, _mages.Visible, _hint.Visible) = (!value, !value, !value, !value, !value); }

    public void Where(Place? place, string ground)
    {
        _place.Text = place?.Name ?? ground;
        _ground.Text = place is null ? "" : place.Kind[0] + place.Kind[1..].ToLowerInvariant();
    }

    /// <summary>
    /// Shows the way to a place, or nothing without a name. It stands over the place while that is in sight.
    /// Otherwise it stays at the edge of the screen, in the direction of the place from the player.
    /// </summary>
    /// <param name="spot">Where the place is on the screen, on or off it. Null if it is behind the camera.</param>
    public void Point(string? name, int tiles, Vector2? spot, Vector2 way)
    {
        _pointer.Visible = _tip.Visible = name is not null && tiles > 0;
        if (!_pointer.Visible) return;
        _pointed.Text = $"{name}, {tiles} {(tiles == 1 ? "tile" : "tiles")}";
        _pointer.ResetSize();
        var half = _pointer.Size / 2;
        // Clear of what else is on the screen: the state at the top, news and windows at the bottom.
        var room = new Rect2(28, 128 + _attacks.Count * 72, 0, 0) { End = _pointer.GetViewportRect().Size - new Vector2(28, 96) }.GrowIndividual(-half.X - 26, -half.Y - 26, -half.X - 26, -half.Y - 26);
        Vector2 at, aim;
        if (spot is { } seen && room.HasPoint(seen - new Vector2(0, half.Y + 30))) (at, aim) = (seen - new Vector2(0, half.Y + 30), Vector2.Down);
        else
        {
            var middle = room.GetCenter();
            aim = way.Normalized();
            // The camera looks down at a slant, so north and south are shorter on the screen.
            var line = new Vector2(aim.X, aim.Y * 0.8f);
            var far = Mathf.Min(room.Size.X / 2 / Mathf.Max(Mathf.Abs(line.X), 0.001f), room.Size.Y / 2 / Mathf.Max(Mathf.Abs(line.Y), 0.001f));
            (at, aim) = (middle + line * far, line.Normalized());
        }
        _pointer.Position = at - half;
        var edge = Mathf.Min((half.X + 4) / Mathf.Max(Mathf.Abs(aim.X), 0.001f), (half.Y + 4) / Mathf.Max(Mathf.Abs(aim.Y), 0.001f));
        (_tip.Position, _tip.Rotation) = (at + aim * edge, aim.Angle());
    }

    /// <summary>The picture goes dark, changes, and comes back.</summary>
    public async Task Change(Action change)
    {
        await Shade(1, 0.3);
        change();
        _ = Shade(0, 0.5);
    }

    private async Task Shade(float to, double seconds)
    {
        var tween = CreateTween();
        tween.TweenProperty(_dark, "modulate:a", to, seconds);
        await ToSignal(tween, Tween.SignalName.Finished);
    }

    public void Hint(string text)
    {
        _hint.Text = text;
        CreateTween().TweenProperty(_hint, "modulate:a", 0f, 1.5).SetDelay(7);
    }

    public void Show(MapView view)
    {
        var you = view.You;
        var amulets = (view.You.Amulets ?? []).Append(new("R", you.RedAmulets)).Where(a => a.Value > 0)
            .Select(a => $"{a.Value} {(a.Key switch { "W" => "white", "U" => "blue", "B" => "black", "R" => "red", _ => "green" })}").ToArray();
        _you.Text = string.Join("     ", new[]
        {
            $"Life {you.Life} of {you.MaxLife}", $"Gold {you.Gold}", you.Rations is { } food ? $"Food {food}" : "",
            you.Gems > 0 ? $"Gems {you.Gems}" : "", amulets.Length > 0 ? $"Amulets: {string.Join(", ", amulets)}" : "",
        }.Where(part => part.Length > 0));
        _task.Text = view.Task ?? "";
        if (!view.Mages.SequenceEqual(_shownMages)) ShowMages(view);
        if (!view.Menu.SequenceEqual(_entries)) ShowPages(view.Menu);
        if (_mapButton is not null) _mapButton.Visible = view.Dungeon is null && view.Act is null;
        ShowAttacks(view.Attacks);
    }

    /// <summary>How many towns each mage holds. A beaten one is crossed out.</summary>
    private void ShowMages(MapView view)
    {
        _shownMages = view.Mages;
        foreach (var old in _mages.GetChildren()) old.QueueFree();
        foreach (var mage in view.Mages)
        {
            var tint = CardFaces.Tint(mage.Color);
            var box = new PanelContainer { MouseFilter = Control.MouseFilterEnum.Ignore };
            box.AddThemeStyleboxOverride("panel", Hud.Box(new("17121ad0"), mage.Defeated ? new("4a4450") : tint.Lightened(0.1f), 8, 7));
            var text = Hud.Text(15, HorizontalAlignment.Center);
            text.Text = mage.Defeated ? $"{mage.Name} fell" : view.Act is not null ? mage.Name : $"{mage.Name} {mage.Links} of {view.Threshold}";
            text.Modulate = mage.Defeated ? new(1, 1, 1, 0.45f) : view.Act is null && mage.Links >= view.Threshold - 1 ? new("ff9a80") : Colors.White;
            box.AddChild(text);
            _mages.AddChild(box);
        }
    }

    private void ShowPages(MenuEntry[] entries)
    {
        _entries = entries;
        foreach (var old in _pages.GetChildren()) old.QueueFree();
        foreach (var entry in entries.Where(e => !e.Tucked))
        {
            // Without focus, or the arrow keys would move between buttons and not the player.
            var button = Hud.Action(18, new("3f5a6b"));
            (button.Text, button.FocusMode, button.CustomMinimumSize) = (entry.Label, Control.FocusModeEnum.None, new(110, 46));
            button.Pressed += () => Page?.Invoke(entry.Id);
            PadBadge.On(button, KeyOf(entry.Id));
            _pages.AddChild(button);
        }
        _mapButton = Hud.Action(18, new("3f5a6b"));
        (_mapButton.Text, _mapButton.FocusMode, _mapButton.CustomMinimumSize) = ("Map", Control.FocusModeEnum.None, new(90, 46));
        _mapButton.Pressed += () => Map?.Invoke();
        PadBadge.On(_mapButton, JoyButton.RightStick);
        _pages.AddChild(_mapButton);
    }

    private static JoyButton? KeyOf(string page) => page switch { "place" => JoyButton.A, "deck" => JoyButton.X, "magic" or "relics" => JoyButton.RightShoulder, "scrolls" => JoyButton.LeftShoulder, "chronicle" => JoyButton.Back, _ => null };

    /// <summary>The page this press opens, or null.</summary>
    public string? PageFor(InputEvent @event) => _entries.FirstOrDefault(e => KeyOf(e.Id) is { } key && Pad.Pressed(@event, key))?.Id;

    private void ShowAttacks(Attack[] attacks)
    {
        foreach (var id in _attacks.Keys.Where(id => attacks.All(a => a.Id != id)).ToList())
        {
            _attacks[id].Box.QueueFree();
            _attacks.Remove(id);
        }
        foreach (var attack in attacks)
        {
            if (!_attacks.TryGetValue(attack.Id, out var alert)) _attacks[attack.Id] = alert = Alert(attack);
            alert.Text.Text = $"{attack.Minion} marches on {attack.Town}. {Math.Ceiling(attack.Left)} seconds.";
            PadBadge.On(alert.Go, attack == attacks[0] ? JoyButton.Y : null);
        }
    }

    private (Label, PanelContainer, Button) Alert(Attack attack)
    {
        var box = new PanelContainer { MouseFilter = Control.MouseFilterEnum.Ignore };
        box.AddThemeStyleboxOverride("panel", Hud.Box(new("2a1216e8"), CardFaces.Tint(attack.Color).Lightened(0.1f), 10, 12));
        var row = new HBoxContainer { MouseFilter = Control.MouseFilterEnum.Ignore };
        var text = Hud.Text(18, HorizontalAlignment.Left);
        (text.SizeFlagsHorizontal, text.AutowrapMode) = (Control.SizeFlags.ExpandFill, TextServer.AutowrapMode.WordSmart);
        var go = Hud.Action(18, new("a4481f"));
        (go.Text, go.FocusMode, go.CustomMinimumSize) = ("Go there", Control.FocusModeEnum.None, new(120, 44));
        go.Pressed += () => Defend?.Invoke(attack);
        row.AddChild(text);
        row.AddChild(go);
        box.AddChild(row);
        _alerts.AddChild(box);
        return (text, box, go);
    }

    /// <summary>A button in the row of windows, or the first alert's with "Go there".</summary>
    public Button? Find(string text) => FindChildren("*", nameof(Button), true, false).Cast<Button>().FirstOrDefault(b => b.IsVisibleInTree() && b.Text == text);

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

    /// <summary>Opens the menu. Over a window it has no other windows to offer, and that one waits.</summary>
    /// <param name="settings">Opens the settings over the menu. It gets what to do once they are closed.</param>
    public void OpenMenu(Action carryOn, Action<Action> settings, Action leave)
    {
        foreach (var old in _buttons.GetChildren()) { _buttons.RemoveChild(old); old.QueueFree(); }
        var over = Window.Open is not null;
        (_veil.Visible, Window.Locked) = (over, over);
        var pages = (over ? [] : _entries).Select(e => (e.Label, new Color("3f5a6b"), (Action)(() => { carryOn(); Page?.Invoke(e.Id); })));
        (string, Color, Action)[] all = [("Continue", new("3f6b2f"), carryOn), .. pages, ("Settings", new("3a3440"), () => { }), ("Save and leave", new("a4481f"), leave)];
        foreach (var (text, color, act) in all)
        {
            var button = Hud.Action(24, color);
            button.Text = text;
            button.FocusMode = Control.FocusModeEnum.All;
            button.CustomMinimumSize = new(280, 60);
            // The menu stays open under the settings, so that the map stands still.
            if (text == "Settings") button.Pressed += () =>
            {
                _box.FocusBehaviorRecursive = Control.FocusBehaviorRecursiveEnum.Disabled;
                settings(() => { _box.FocusBehaviorRecursive = Control.FocusBehaviorRecursiveEnum.Inherited; button.GrabFocus(); });
            };
            else button.Pressed += () =>
            {
                _box.Hide();
                _veil.Hide();
                Window.Locked = false;
                act();
            };
            if (text == "Continue") PadBadge.On(button, JoyButton.B);
            _buttons.AddChild(button);
        }
        // Centered, whatever it holds.
        var tall = 40 + _buttons.GetChildCount() * 74;
        (_box.OffsetTop, _box.OffsetBottom) = (-tall / 2f, tall / 2f);
        _box.Show();
        _buttons.GetChild<Button>(0).GrabFocus();
    }

    public bool MenuOpen => _box.Visible;

    /// <summary>Closes the menu and carries on. False if it wasn't open.</summary>
    public bool CloseMenu()
    {
        if (!_box.Visible) return false;
        _buttons.GetChild(0).EmitSignal(BaseButton.SignalName.Pressed);
        return true;
    }

    public void Trouble(string message)
    {
        (_hint.Visible, _hint.Modulate) = (true, Colors.White);
        _hint.Text = $"Something went wrong and the journey has to stop. {message}";
    }
}
