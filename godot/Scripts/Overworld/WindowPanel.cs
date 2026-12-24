using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// A window the campaign opened: a title, some lines, cards and buttons. What it offers and what
/// each answer does is decided in src/session/campaign.js. This only draws it and reports the pick.
/// </summary>
public partial class WindowPanel : Control
{
    private static readonly Vector2 CardSize = new(150, 246);

    private readonly ColorRect _shade = new() { Color = new(0.03f, 0.02f, 0.04f, 0.55f), MouseFilter = MouseFilterEnum.Stop };
    private readonly PanelContainer _box = new();
    private readonly Label _title = Hud.Text(34, HorizontalAlignment.Center);
    private readonly ColorRect _rule = new() { CustomMinimumSize = new(0, 3) };
    private readonly VBoxContainer _lines = new();
    private readonly ScrollContainer _scroll = new() { HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled, SizeFlagsVertical = SizeFlags.ExpandFill, FollowFocus = true };
    private readonly VBoxContainer _cards = new() { SizeFlagsHorizontal = SizeFlags.ExpandFill };
    private readonly HFlowContainer _choices = new() { Alignment = FlowContainer.AlignmentMode.Center };
    private readonly TextureRect _preview = new() { ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize, MouseFilter = MouseFilterEnum.Ignore, Visible = false };
    private readonly Dictionary<string, Button> _buttons = [];
    private readonly List<(string Card, Button Button)> _faces = [];
    private Action<string>? _picked;
    private MapWindow? _last;
    private string? _answer;

    /// <summary>What is open, or null.</summary>
    public MapWindow? Open { get; private set; }
    public Button? Find(string id) => _buttons.GetValueOrDefault(id);
    /// <summary>The way out that costs nothing, if there is one.</summary>
    private Button? Out => new[] { "back", "leave", "stop" }.Select(Find).FirstOrDefault(b => b is { Disabled: false });

    public override void _Ready()
    {
        SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect);
        MouseFilter = MouseFilterEnum.Ignore;
        Hud.Pin(this, _shade, 0, 0, 1, 1, 0, 0, 0, 0);
        var column = new VBoxContainer();
        column.AddThemeConstantOverride("separation", 14);
        _lines.AddThemeConstantOverride("separation", 2);
        Space(_choices);
        _scroll.AddChild(_cards);
        foreach (var part in new Control[] { _title, _rule, _lines, _scroll, _choices }) column.AddChild(part);
        _box.AddChild(column);
        Hud.Pin(this, _box, 0.5f, 0.5f, 0.5f, 0.5f, 0, 0, 0, 0);
        Hud.Pin(this, _preview, 0, 0.5f, 0, 0.5f, 22, -238, 340, 206);
        Hide();
    }

    public void Show(MapWindow window, Action<string> picked)
    {
        // The same window again after an answer, so the player stays where they were in it.
        var again = _last?.Kind == window.Kind && _last.Title == window.Title;
        var (scrolled, at, spot) = (_scroll.ScrollVertical, _answer, _faces.FindIndex(f => f.Button == Find(_answer ?? "")));
        (Open, _last, _picked) = (window, window, picked);
        var accent = window.Color is null ? new Color("c39447") : CardFaces.Tint(window.Color).Lightened(0.1f);
        _box.AddThemeStyleboxOverride("panel", Hud.Box(new("17121af4"), accent, 14, 24));
        (_title.Text, _rule.Color) = (window.Title, accent);
        foreach (var part in new Node[] { _lines, _cards, _choices }) Empty(part);
        _buttons.Clear();
        _faces.Clear();
        _preview.Hide();

        foreach (var line in window.Lines) _lines.AddChild(Line(line));
        foreach (var group in window.Cards.GroupBy(c => c.Group))
        {
            if (group.Key is { } heading) _cards.AddChild(Line(heading));
            var flow = Space(new HFlowContainer { Alignment = FlowContainer.AlignmentMode.Center });
            foreach (var card in group) flow.AddChild(Card(card));
            _cards.AddChild(flow);
        }
        foreach (var choice in window.Choices)
        {
            var button = Pick(choice.Id, choice.Off, choice.Tone switch { "fight" => new("a4481f"), "leave" => new("3a3440"), _ => new("3f5a6b") });
            (button.Text, button.CustomMinimumSize) = (choice.Label, new(210, 54));
            _choices.AddChild(button);
            _buttons.TryAdd(choice.Id, button);
        }

        if (Out is { } way) PadBadge.On(way, JoyButton.B);

        _scroll.Visible = window.Cards.Length > 0;
        var columns = Math.Clamp(window.Cards.Length, 1, 5);
        var rows = window.Cards.Length == 0 ? 0 : Math.Min(2, (window.Cards.Length + columns - 1) / columns);
        var wide = Math.Max(740, columns * (CardSize.X + 12) + 90);
        // The cards leave room for the big one on the left.
        var shift = window.Cards.Length > 0 ? 150 : 0;
        var buttonRows = Mathf.CeilToInt(window.Choices.Length * 222f / (wide - 60));
        var tall = Math.Min(760, 140 + window.Lines.Length * 30 + rows * (CardSize.Y + 12) + buttonRows * 66);
        (_box.OffsetLeft, _box.OffsetRight, _box.OffsetTop, _box.OffsetBottom) = (-wide / 2 + shift, wide / 2 + shift, -tall / 2, tall / 2);
        Show();
        (again ? Next(at!, spot) : _choices.GetChildren().Cast<Button>().FirstOrDefault(b => !b.Disabled))?.GrabFocus();
        // The list only knows how long it is once it has been laid out.
        _scroll.SetDeferred(ScrollContainer.PropertyName.ScrollVertical, again ? scrolled : 0);
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        if (Open is null || !@event.IsActionPressed("ui_cancel") || Out is not { } way) return;
        GetViewport().SetInputAsHandled();
        way.EmitSignal(BaseButton.SignalName.Pressed);
    }

    /// <summary>
    /// Where the focus goes after an answer: the same button again, or whatever took its place if it
    /// is gone, or the way out. Never another offer, so a second press doesn't buy something else.
    /// </summary>
    private Button? Next(string answer, int spot)
    {
        if (Find(answer) is { Disabled: false } same) return same;
        if (Find(answer) is null && spot >= 0 && _faces.Count > 0 && _faces[Math.Min(spot, _faces.Count - 1)].Button is { Disabled: false } card) return card;
        return _choices.GetChildren().Cast<Button>().LastOrDefault(b => !b.Disabled);
    }

    /// <summary>Changes what the lines of the open window say and nothing else, so the buttons can still be pressed.</summary>
    public void Retell(string[] lines)
    {
        foreach (var (label, line) in _lines.GetChildren().Cast<Label>().Zip(lines)) label.Text = line;
    }

    /// <summary>Shows a card's face once it has been painted.</summary>
    public void Painted(string card)
    {
        foreach (var (_, button) in _faces.Where(f => f.Card == card)) Face(button, card);
    }

    private Button Card(WindowCard card)
    {
        var button = Pick(card.Id, card.Off, new("241d29"));
        button.CustomMinimumSize = CardSize;
        button.MouseFilter = MouseFilterEnum.Pass; // So the wheel still scrolls the list.
        button.AddThemeFontSizeOverride("font_size", 17);
        button.Text = card.Copies > 1 ? $"{card.Copies} x  {card.Label}".TrimEnd() : card.Label ?? "";
        (button.IconAlignment, button.VerticalIconAlignment, button.ExpandIcon) = (HorizontalAlignment.Center, VerticalAlignment.Top, true);
        if (card.Off) button.Modulate = new(1, 1, 1, 0.55f);
        void Look(bool at)
        {
            _preview.Visible = at && CardFaces.Shared.Has(card.Card);
            if (_preview.Visible) _preview.Texture = CardFaces.Shared[card.Card].Full;
        }
        button.MouseEntered += () => Look(true);
        button.FocusEntered += () => Look(true);
        button.MouseExited += () => Look(false);
        button.FocusExited += () => Look(false);
        _faces.Add((card.Card, button));
        _buttons.TryAdd(card.Id, button);
        Face(button, card.Card);
        return button;
    }

    private static void Face(Button button, string card) =>
        button.Icon = CardFaces.Shared.Has(card) ? CardFaces.Shared[card].Full : CardFaces.Shared.Back;

    private Button Pick(string id, bool off, Color color)
    {
        var button = Hud.Action(20, color);
        button.Disabled = off;
        button.FocusMode = off ? FocusModeEnum.None : FocusModeEnum.All;
        button.Pressed += () =>
        {
            // One answer for each window, however fast somebody clicks.
            (Open, _answer) = (null, id);
            Hide();
            _picked!(id);
        };
        return button;
    }

    private static Label Line(string text)
    {
        var line = Hud.Text(20, HorizontalAlignment.Center);
        line.AddThemeFontOverride("font", CardFaces.Body);
        line.AutowrapMode = TextServer.AutowrapMode.WordSmart;
        line.Text = text;
        return line;
    }

    private static HFlowContainer Space(HFlowContainer flow)
    {
        foreach (var gap in new[] { "h_separation", "v_separation" }) flow.AddThemeConstantOverride(gap, 12);
        return flow;
    }

    private static void Empty(Node parent)
    {
        foreach (var old in parent.GetChildren()) { parent.RemoveChild(old); old.QueueFree(); }
    }
}
