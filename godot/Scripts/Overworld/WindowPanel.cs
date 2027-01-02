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
    private const float ScrollSpeed = 1100;
    private const int Tallest = 760;

    private readonly ColorRect _shade = new() { Color = new(0.03f, 0.02f, 0.04f, 0.55f), MouseFilter = MouseFilterEnum.Stop };
    private readonly PanelContainer _box = new();
    private readonly Label _title = Hud.Text(34, HorizontalAlignment.Center);
    private readonly ColorRect _rule = new() { CustomMinimumSize = new(0, 3) };
    private readonly VBoxContainer _lines = new();
    private readonly CardBar _bar = new();
    private readonly ScrollContainer _scroll = new() { HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled, SizeFlagsVertical = SizeFlags.ExpandFill, FollowFocus = true };
    private readonly VBoxContainer _cards = new() { SizeFlagsHorizontal = SizeFlags.ExpandFill };
    private readonly ColorTabs _tabs = new();
    private readonly HFlowContainer _choices = new() { Alignment = FlowContainer.AlignmentMode.Center, SizeFlagsHorizontal = SizeFlags.ExpandFill };
    // Too many buttons for the window scroll, and the way out stays in sight under them.
    private readonly ScrollContainer _long = new() { HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled, FollowFocus = true };
    private readonly HFlowContainer _exit = new() { Alignment = FlowContainer.AlignmentMode.Center };
    private readonly TextureRect _preview = new() { ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize, MouseFilter = MouseFilterEnum.Ignore, Visible = false };
    private readonly Dictionary<string, Button> _buttons = [];
    private readonly List<Button> _offered = [];
    private readonly List<(WindowCard Card, Button Button)> _faces = [];
    private Action<string>? _picked;
    private MapWindow? _last;
    private string? _answer;
    private double _at;
    private int _settling, _place;
    private Control? _start, _resting;
    private bool _locked;

    /// <summary>What is open, or null.</summary>
    public MapWindow? Open { get; private set; }
    public Button? Find(string id) => _buttons.GetValueOrDefault(id);
    /// <summary>What the player searches the cards with, if this window lets them.</summary>
    public CardBar Bar => _bar;
    /// <summary>The colors above a list of decks.</summary>
    public ColorTabs Tabs => _tabs;
    /// <summary>The cards on show, in their order.</summary>
    public IEnumerable<string> Shown => _faces.Select(f => f.Card.Card);
    /// <summary>The player searched, so other cards are on show.</summary>
    public event Action? Searched;
    /// <summary>How far down the list is.</summary>
    public int Down => _scroll.ScrollVertical;
    /// <summary>The menu lies over the window, which takes no input meanwhile.</summary>
    public bool Locked
    {
        get => _locked;
        set
        {
            if (value == _locked) return;
            if (value) _resting = GetViewport().GuiGetFocusOwner() is { } at && IsAncestorOf(at) ? at : null;
            _locked = value;
            FocusBehaviorRecursive = value ? FocusBehaviorRecursiveEnum.Disabled : FocusBehaviorRecursiveEnum.Inherited;
            if (!value && Open is not null && IsInstanceValid(_resting)) _resting?.GrabFocus();
        }
    }
    /// <summary>Whether the open window lies over this part of the screen. A town only lies around it.</summary>
    public bool Covers(Rect2 place) => _box.IsVisibleInTree() && _box.GetGlobalRect().Intersects(place);
    /// <summary>Whether all of the window is on the screen, with its way out.</summary>
    public bool Fits => GetViewportRect().Encloses(_box.GetGlobalRect()) && (Out is null || _box.GetGlobalRect().Encloses(Out.GetGlobalRect()));
    /// <summary>Whether the choice with the focus can be seen, however long the list is.</summary>
    public bool InSight => GetViewport().GuiGetFocusOwner() is { } at && (!_long.IsAncestorOf(at) || _long.GetGlobalRect().Grow(1).Encloses(at.GetGlobalRect()));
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
        _long.AddChild(_choices);
        foreach (var part in new Control[] { _title, _rule, _lines, _bar, _tabs, _scroll, _long, _exit }) column.AddChild(part);
        _box.AddChild(column);
        Hud.Pin(this, _box, 0.5f, 0.5f, 0.5f, 0.5f, 0, 0, 0, 0);
        BuildTown();
        Hud.Pin(this, _preview, 0, 0.5f, 0, 0.5f, 22, -238, 340, 206);
        _bar.Changed += () =>
        {
            Fill();
            Searched?.Invoke();
            _scroll.ScrollVertical = 0;
            // The card the gamepad was on may be gone.
            if (GetViewport().GuiGetFocusOwner() is null) ToCards();
        };
        _bar.Typed += ToCards;
        _tabs.Changed += () => { Sort(); _offered.FirstOrDefault(b => b.Visible && !b.Disabled)?.GrabFocus(); };
        Hide();
    }

    public void Show(MapWindow window, Action<string> picked)
    {
        // The same window again after an answer, so the player stays where they were in it.
        var again = _last?.Kind == window.Kind && _last.Title == window.Title;
        var (scrolled, at, spot) = (_scroll.ScrollVertical, _answer, _faces.FindIndex(f => f.Button == Find(_answer ?? "")));
        (Open, _last, _picked) = (window, window, picked);
        // Back out of a building, its door closes.
        if (!again && (Outside(window) && _visited is not null ? "door" : TravelSounds.Opening(window)) is { } sound) Sounds.Play(sound);
        var accent = window.Color is null ? new Color("c39447") : CardFaces.Tint(window.Color).Lightened(0.1f);
        _box.AddThemeStyleboxOverride("panel", Hud.Box(new("17121af4"), accent, 14, 24));
        (_title.Text, _rule.Color) = (window.Title, accent);
        foreach (var part in new Node[] { _lines, _choices, _exit }) Empty(part);
        _buttons.Clear();
        _offered.Clear();
        var outside = Outside(window);
        Square?.Talk(outside ? null : window.Town?.Keeper?.Service, window.Town?.Guest);
        // The town stays in sight around its windows.
        (_shade.Visible, _shade.Color) = (!outside, new(0.03f, 0.02f, 0.04f, Square is null ? 0.55f : 0.2f));
        if (outside)
        {
            (_bar.Visible, _place, _settling) = (false, 0, 0);
            Fill();
            ShowTown(window);
            Show();
            Begin(again, at, spot);
            // Back from a building, the player stands in front of it.
            if (!again && Find(_visited ?? "") is { Disabled: false } visited) visited.GrabFocus();
            _start = GetViewport().GuiGetFocusOwner();
            return;
        }
        _town.Hide();
        _box.Show();

        foreach (var line in window.Lines) _lines.AddChild(Line(line));
        _bar.Visible = window.Cards.Any(c => c.About is not null);
        _bar.Piled = window.Cards.Any(c => c.About?.Pile is not null);
        if (!again) _bar.Reset();
        Fill();
        foreach (var choice in window.Choices) _choices.AddChild(Offer(choice));
        // It starts with the color of the deck that is chosen now.
        _tabs.Open((window.Choices.FirstOrDefault(c => c.Off && c.Color is not null) ?? window.Choices.FirstOrDefault(c => c.Color is not null))?.Color);
        Sort();

        _scroll.Visible = window.Cards.Length + window.Rows.Length > 0;
        var columns = Math.Clamp(window.Cards.Length, 1, 5);
        var rows = window.Cards.Length == 0 ? 0 : Math.Min(2, (window.Cards.Length + columns - 1) / columns);
        var wide = Math.Max(740, columns * (CardSize.X + 12) + 90);
        // The cards leave room for the big one on the left, and any window in a town for the keeper.
        var shift = window.Cards.Length > 0 || Square is not null && window.Town?.Keeper is not null ? 150 : 0;
        // Room for the color with the most decks, so the window keeps its size.
        var buttons = window.Choices.Count(c => c.Color is null) + ColorTabs.Most(window.Choices.Select(c => c.Color));
        var buttonRows = _tabs.Visible ? Mathf.CeilToInt(buttons * 222f / (wide - 60)) + 1 : RowsOf(_offered, wide - 60);
        var needed = 140 + window.Lines.Length * 30 + (_bar.Visible ? 60 : 0) + rows * (CardSize.Y + 12) + window.Rows.Length * 34 + buttonRows * 66;
        var tall = Math.Min(Tallest, needed);
        Lengthen(needed > Tallest && !_scroll.Visible && !_tabs.Visible);
        (_box.OffsetLeft, _box.OffsetRight, _box.OffsetTop, _box.OffsetBottom) = (-wide / 2 + shift, wide / 2 + shift, -tall / 2, tall / 2);
        Show();
        Begin(again, at, spot);
        // The list only knows how long it is once it has been laid out, which takes a few frames.
        (_place, _settling, _start) = (again ? scrolled : 0, 4, GetViewport().GuiGetFocusOwner());
    }

    /// <summary>How many rows these buttons take. A long label makes a wide button.</summary>
    private static int RowsOf(IEnumerable<Button> buttons, float room)
    {
        var (rows, left) = (0, 0f);
        foreach (var width in buttons.Select(b => b.GetCombinedMinimumSize().X))
        {
            if (rows == 0 || width > left) (rows, left) = (rows + 1, room);
            left -= width + 12;
        }
        return rows;
    }

    /// <summary>Lets the buttons scroll, or gives them all the room that they need.</summary>
    private void Lengthen(bool scrolls)
    {
        _long.VerticalScrollMode = scrolls ? ScrollContainer.ScrollMode.Auto : ScrollContainer.ScrollMode.Disabled;
        _long.SizeFlagsVertical = scrolls ? SizeFlags.ExpandFill : SizeFlags.Fill;
        _long.ScrollVertical = 0;
        _exit.Visible = scrolls && Out is not null;
        if (_exit.Visible) Out!.Reparent(_exit);
        // The wheel scrolls on top of a button too.
        foreach (var button in _offered) button.MouseFilter = scrolls ? MouseFilterEnum.Pass : MouseFilterEnum.Stop;
    }

    /// <summary>A button for a choice, not in its place yet.</summary>
    private Button Offer(WindowChoice choice)
    {
        var button = Pick(choice.Id, choice.Off, choice.Color is { } color ? ColorTabs.Shade(color) : choice.Tone switch { "fight" => new("a4481f"), "leave" => new("3a3440"), _ => new("3f5a6b") });
        (button.Text, button.CustomMinimumSize) = (choice.Label, new(210, 54));
        _offered.Add(button);
        _buttons.TryAdd(choice.Id, button);
        if (button == Out) PadBadge.On(button, JoyButton.B);
        return button;
    }

    /// <summary>Puts the focus where the player starts.</summary>
    private void Begin(bool again, string? at, int spot)
    {
        // Where a card can be taken, the first button turns them all down. One press too many must not do that.
        if (!again && Open!.Kind == "reward" && _faces.FirstOrDefault(f => !f.Card.Fixed && !f.Button.Disabled).Button is { } first) first.GrabFocus();
        // A deck is there to be looked through, from the top.
        else if (!again && Open!.Kind == "deck" && _faces.FirstOrDefault(f => !f.Button.Disabled).Button is { } top) top.GrabFocus();
        // The same goes for scrolls to read before a fight.
        else (again ? Next(at!, spot) : Find(Open!.Choices.FirstOrDefault(c => c.Tone == "fight" && !c.Off)?.Id ?? "") ?? _offered.FirstOrDefault(b => b.Visible && !b.Disabled))?.GrabFocus();
    }

    /// <summary>Shows only the decks of the chosen color.</summary>
    private void Sort()
    {
        foreach (var choice in Open!.Choices) if (Find(choice.Id) is { } button) button.Visible = _tabs.Shows(choice.Color);
    }

    /// <summary>The focus goes to the first card, or to the way out if there is none.</summary>
    private void ToCards() => (_faces.Select(f => f.Button).FirstOrDefault(b => !b.Disabled) ?? _offered.FirstOrDefault(b => !b.Disabled))?.GrabFocus();

    public override void _Process(double delta)
    {
        if (Open is not null && _town.Visible) PlaceSigns();
        if (_locked) return;
        // While the letters are open, B only closes those.
        if (Open is not null && Out is { } way && PadBadge.Of(way) is null != _bar.Typing) PadBadge.On(way, _bar.Typing ? null : JoyButton.B);
        // The player is quicker, so the list follows them from here on.
        if (_settling > 0 && GetViewport().GuiGetFocusOwner() != _start) _settling = 0;
        if (_settling > 0)
        {
            _scroll.ScrollVertical = _place;
            // What has the focus may have moved to another row.
            if (--_settling == 0 && _start is not null && _cards.IsAncestorOf(_start)) _scroll.EnsureControlVisible(_start);
        }
        // The gamepad would have nowhere to start from.
        if (Open is not null && !_bar.Typing && _settling == 0 && IsVisibleInTree() && GetViewport().GuiGetFocusOwner() is null) ToCards();
        if (Open is not { Rows.Length: > 0 }) return;
        // There is nothing to choose between beside a list, so the directions scroll it. The wheel and the bar do too.
        var keys = (Input.IsActionPressed("ui_down") ? 1 : 0) - (Input.IsActionPressed("ui_up") ? 1 : 0);
        var push = Pad.Push.Y != 0 ? Pad.Push.Y : keys;
        if (push == 0) { _at = _scroll.ScrollVertical; return; }
        var bar = _scroll.GetVScrollBar();
        _at = Math.Clamp(_at + push * ScrollSpeed * delta, 0, Math.Max(0, bar.MaxValue - bar.Page));
        _scroll.ScrollVertical = (int)_at;
    }

    /// <summary>Lays out the cards, those the player searches for if they do.</summary>
    private void Fill()
    {
        Empty(_cards);
        foreach (var id in _buttons.Where(b => _faces.Any(f => f.Button == b.Value)).Select(b => b.Key).ToList()) _buttons.Remove(id);
        _faces.Clear();
        _preview.Hide();
        var found = _bar.Visible ? _bar.Search.Of(Open!.Cards) : Open!.Cards;
        var cards = found.Take(Open.Most ?? int.MaxValue).ToArray();
        foreach (var group in cards.GroupBy(c => c.Group))
        {
            if (group.Key is { } heading) _cards.AddChild(Line(_bar.Visible && _bar.Search.Narrows ? $"{heading}, {group.Sum(c => c.Copies)} shown" : heading));
            var flow = Space(new HFlowContainer { Alignment = FlowContainer.AlignmentMode.Center });
            foreach (var card in group) flow.AddChild(Card(card));
            _cards.AddChild(flow);
        }
        if (cards.Length < found.Length) _cards.AddChild(Line($"{found.Length - cards.Length} more cards. Search to find them."));
        foreach (var row in Open!.Rows) _cards.AddChild(Row(row));
        if (cards.Length == 0 && _bar.Visible) _cards.AddChild(Line(_bar.Search.Narrows ? "No card fits." : "No cards here."));
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        if (_locked) return;
        if (Open is not null && (_bar.Visible && _bar.Press(@event) || _box.Visible && _tabs.Press(@event)))
        {
            GetViewport().SetInputAsHandled();
            return;
        }
        // The button that opens the chronicle closes it too.
        var away = @event.IsActionPressed("ui_cancel") || (Open?.Kind == "chronicle" && Pad.Pressed(@event, JoyButton.Back));
        if (Open is null || !away || Out is not { } way) return;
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
        // What was just sold out keeps the focus, where pressing again does nothing.
        if (Find(answer) is { } sold && _faces.Any(f => f.Button == sold))
        {
            sold.FocusMode = FocusModeEnum.All;
            return sold;
        }
        if (Find(answer) is null && spot >= 0 && _faces.Count > 0 && _faces[Math.Min(spot, _faces.Count - 1)].Button is { Disabled: false } card) return card;
        return _offered.LastOrDefault(b => !b.Disabled);
    }

    /// <summary>Changes what the lines of the open window say and nothing else, so the buttons can still be pressed.</summary>
    public void Retell(string[] lines)
    {
        foreach (var (label, line) in _lines.GetChildren().Cast<Label>().Zip(lines)) label.Text = line;
    }

    /// <summary>Shows a card's face once it has been painted.</summary>
    public void Painted(string card)
    {
        foreach (var (shown, button) in _faces.Where(f => f.Card.Card == card))
        {
            Face(button, shown);
            // The big picture of the one the player is on had nothing to show until now.
            if (button.HasFocus()) button.EmitSignal(Control.SignalName.FocusEntered);
        }
    }

    private Button Card(WindowCard card)
    {
        var button = Pick(card.Id, card.Off, new("241d29"), card.Fixed);
        button.CustomMinimumSize = CardSize;
        button.MouseFilter = MouseFilterEnum.Pass; // So the wheel still scrolls the list.
        button.AddThemeFontSizeOverride("font_size", 17);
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
        _faces.Add((card, button));
        _buttons.TryAdd(card.Id, button);
        Face(button, card);
        return button;
    }

    /// <summary>The card as it is painted so far. Its back can't say which one it is, so the line below does.</summary>
    private static void Face(Button button, WindowCard card)
    {
        var painted = CardFaces.Shared.Has(card.Card);
        button.Icon = painted ? CardFaces.Shared[card.Card].Full : CardFaces.Shared.Back;
        var label = painted || card.About is null ? card.Label : $"{card.About.Name}\n{card.Label}".TrimEnd();
        button.Text = card.Copies > 1 ? $"{card.Copies} x  {label}".TrimEnd() : label ?? "";
        button.TextOverrunBehavior = TextServer.OverrunBehavior.TrimEllipsis;
    }

    /// <param name="still">It can be looked at, but not picked.</param>
    private Button Pick(string id, bool off, Color color, bool still = false)
    {
        var button = Hud.Action(20, color);
        button.Disabled = off;
        button.FocusMode = off ? FocusModeEnum.None : FocusModeEnum.All;
        if (!still) button.Pressed += () =>
        {
            if (_locked) return;
            // One answer for each window, however fast somebody clicks.
            (Open, _answer) = (null, id);
            // Opened again later, it starts at the top.
            if (button == Out) _last = null;
            Hide();
            _picked!(id);
        };
        return button;
    }

    private static HBoxContainer Row(WindowRow row)
    {
        var line = new HBoxContainer { MouseFilter = MouseFilterEnum.Ignore };
        line.AddThemeConstantOverride("separation", 18);
        line.Modulate = row.Tone switch { "good" => new("ffd98a"), "bad" => new("ff9a80"), _ => Colors.White };
        var text = Line(row.Text);
        (text.HorizontalAlignment, text.SizeFlagsHorizontal) = (HorizontalAlignment.Left, SizeFlags.ExpandFill);
        var note = Line(row.Note);
        note.SizeFlagsVertical = SizeFlags.ShrinkBegin;
        (note.AutowrapMode, note.HorizontalAlignment, note.VerticalAlignment) = (TextServer.AutowrapMode.Off, HorizontalAlignment.Right, VerticalAlignment.Top);
        line.AddChild(text);
        line.AddChild(note);
        line.AddChild(new Control { CustomMinimumSize = new(6, 0), MouseFilter = MouseFilterEnum.Ignore });
        return line;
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
