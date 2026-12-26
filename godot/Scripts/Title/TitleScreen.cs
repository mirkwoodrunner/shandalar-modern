using System;
using System.Collections.Generic;
using System.Linq;
using Godot;

namespace ShandalarModern;

/// <summary>One line of the menu. The note says more about it in small letters. A color turns the view to its castle.</summary>
public sealed record TitleChoice(string Id, string Label, string Note = "", string? Magic = null);

/// <summary>The title screen: the name of the game and a menu, in front of a view over Shandalar.</summary>
public partial class TitleScreen : CanvasLayer
{
    private const float Left = 84, Wide = 440;
    private const int NoteSize = 18;

    private readonly Label _note = Hud.Text(17, HorizontalAlignment.Right);
    private readonly Label _heading = Hud.Text(27, HorizontalAlignment.Left);
    private readonly Label _story = Hud.Text(20, HorizontalAlignment.Left);
    private readonly VBoxContainer _column = new() { MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly VBoxContainer _entry = new() { MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly VBoxContainer _choices = new() { MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly ColorRect _dark = new() { Color = new("0b090d"), MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly Control _logo = new() { MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly ColorRect _scrim = new() { MouseFilter = Control.MouseFilterEnum.Ignore };
    private Control _root = null!;
    private Vista? _vista;
    private Button? _back;
    private string? _look;
    private bool _locked;

    /// <summary>Something lies over the menu, so the gamepad and the arrow keys must stay out of it.</summary>
    public bool Locked
    {
        set
        {
            _locked = value;
            _entry.FocusBehaviorRecursive = _choices.FocusBehaviorRecursive = value ? Control.FocusBehaviorRecursiveEnum.Disabled : Control.FocusBehaviorRecursiveEnum.Inherited;
            if (!value) First()?.GrabFocus();
        }
    }
    /// <summary>A line about what goes on in the background, over the version.</summary>
    public string Note { set { if (_note.Text != value) _note.Text = value; } }
    public bool Choosing => Visible && _choices.GetChildCount() > 0;
    public Button? FindChoice(string id) => Visible ? _choices.GetChildren().Cast<Button>().FirstOrDefault(b => b.GetMeta("id").AsString() == id) : null;
    /// <summary>What the player writes in, if this page asks for that.</summary>
    public LineEdit? Field => _entry.GetChildren().OfType<LineEdit>().FirstOrDefault();
    /// <summary>The letter to write with, if this page has them.</summary>
    public Button? Letter(char letter) => _entry.GetChildren().OfType<LetterPad>().FirstOrDefault(p => p.Visible)?.GetChildren().Cast<Button>().FirstOrDefault(b => b.Text == letter.ToString());
    private Button? First() => _choices.GetChildren().Cast<Button>().FirstOrDefault();

    public override void _Ready()
    {
        _root = new Control { MouseFilter = Control.MouseFilterEnum.Ignore };
        _root.SetAnchorsPreset(Control.LayoutPreset.FullRect);
        AddChild(_root);
        _scrim.Material = new ShaderMaterial { Shader = Held.Load<Shader>("res://Shaders/scrim.gdshader") }.Kept();
        _scrim.Material.Set("shader_parameter/dark", 0.72f);
        Hud.Pin(_root, _scrim, 0, 0, 1, 1, 0, 0, 0, 0);
        Hud.Pin(_root, _logo, 0, 0, 0, 0, Left, 54, Left + 900, 230);

        var name = Hud.Text(122, HorizontalAlignment.Left);
        name.Text = "Shandalar";
        name.AddThemeColorOverride("font_color", Colors.White);
        name.AddThemeColorOverride("font_outline_color", new(0, 0, 0, 0.75f));
        name.AddThemeConstantOverride("outline_size", 14);
        name.Material = new ShaderMaterial { Shader = Held.Load<Shader>("res://Shaders/logo.gdshader") }.Kept();
        name.Material.Set("shader_parameter/tall", 150f);
        Hud.Pin(_logo, name, 0, 0, 0, 0, -6, 0, 900, 150);
        var line = new Flourish { Text = "Modern Edition" };
        Hud.Pin(_logo, line, 0, 0, 0, 0, 0, 146, 712, 176);

        _story.AddThemeFontOverride("font", CardFaces.Body);
        _story.AutowrapMode = TextServer.AutowrapMode.WordSmart;
        _story.Modulate = new(1, 1, 1, 0.85f);
        _column.AddThemeConstantOverride("separation", 14);
        _choices.AddThemeConstantOverride("separation", 4);
        _entry.AddThemeConstantOverride("separation", 14);
        foreach (var part in new Control[] { _heading, _story, _entry, _choices }) _column.AddChild(part);
        Hud.Pin(_root, _column, 0, 0, 0, 0, Left, 276, Left + Wide, 276);

        var legal = Hud.Text(14, HorizontalAlignment.Left);
        legal.AddThemeFontOverride("font", CardFaces.Body);
        legal.Text = "An unofficial fan game. Magic: The Gathering, its cards and their art belong to Wizards of the Coast.";
        legal.Modulate = new(1, 1, 1, 0.6f);
        Hud.Pin(_root, legal, 0, 1, 0, 1, Left, -46, Left + 800, -22);
        _note.AddThemeFontOverride("font", CardFaces.Body);
        _note.Modulate = new(1, 1, 1, 0.8f);
        Hud.Pin(_root, _note, 1, 1, 1, 1, -724, -104, -26, -78);
        Hud.Pin(_root, _dark, 0, 0, 1, 1, 0, 0, 0, 0);
        Hide();
    }

    /// <summary>Comes up out of the dark, with the castles of these mages in ruins.</summary>
    public void Open(string[] fallen)
    {
        if (Visible) return;
        AddChild(_vista = new() { Fallen = fallen });
        Show();
        _dark.Color = _dark.Color with { A = 1 };
        _dark.CreateTween().TweenProperty(_dark, "color:a", 0f, 0.9);
    }

    /// <summary>Makes room for the map or a duel.</summary>
    public void Close()
    {
        Hide();
        Clear();
        // At once, so that only one camera is left.
        if (_vista is null) return;
        RemoveChild(_vista);
        _vista.QueueFree();
        _vista = null;
    }

    /// <param name="look">The color whose castle the view stays at.</param>
    /// <param name="back">The way back, or null on the first page.</param>
    public void Ask(string heading, string story, IReadOnlyList<TitleChoice> choices, Action<string> picked, Action? back = null, string? look = null)
    {
        Clear();
        (_heading.Text, _heading.Visible, _story.Text, _story.Visible) = (heading, heading.Length > 0, story, story.Length > 0);
        _story.CustomMinimumSize = new(story.Length > 0 ? 580 : 0, 0);
        _look = look;
        // All as wide as the longest note.
        var wide = Math.Max(Wide, choices.Max(c => CardFaces.Body.GetStringSize(c.Note, HorizontalAlignment.Left, -1, NoteSize).X) + 48);
        foreach (var choice in choices) _choices.AddChild(Line(choice, wide, () => picked(choice.Id)));
        if (back is not null)
        {
            _choices.AddChild(_back = Line(new("back", "Back"), wide, back));
            PadBadge.On(_back, JoyButton.B);
            PadBadge.Of(_back)!.Position = new(114, 14);
        }
        _vista?.Look(look);
        Arrange(first: back is null);
        First()?.GrabFocus();
        _column.Modulate = Colors.Transparent;
        _column.CreateTween().TweenProperty(_column, "modulate", Colors.White, 0.25);
    }

    /// <summary>Asks for a few words instead. Written with the keyboard, or with the letters on the screen.</summary>
    /// <param name="usual">What it is if the player writes nothing.</param>
    public void AskWords(string heading, string story, string text, string usual, int most, Action<string> written, Action back, string? look = null)
    {
        var field = new LineEdit { Text = text, PlaceholderText = usual, MaxLength = most, ClearButtonEnabled = true, CustomMinimumSize = new(0, 54), SelectAllOnFocus = true };
        void Done() => written(field.Text.Trim() is { Length: > 0 } words ? words : usual);
        Ask(heading, story, [new("go", "Carry on")], _ => Done(), back, look);
        LetterPad.Style(field, 27);
        field.TextSubmitted += _ => Done();
        var letters = new LetterPad { Field = field, Names = true, Wanted = true, Stays = true };
        _entry.AddChild(field);
        _entry.AddChild(letters);
        _entry.Show();
        // What was written last time is most likely right again.
        if (text.Length == 0 || !Pad.InUse) field.GrabFocus();
    }

    /// <summary>The first page has the name of the game in full size. The others are longer, and need the room and a darker ground.</summary>
    private void Arrange(bool first)
    {
        _choices.AddThemeConstantOverride("separation", first ? 8 : 3);
        var move = CreateTween().SetParallel().SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Cubic);
        move.TweenProperty(_logo, "scale", Vector2.One * (first ? 1 : 0.6f), 0.4);
        move.TweenProperty(_logo, "position:y", first ? 54f : 34, 0.4);
        move.TweenProperty(_scrim.Material, "shader_parameter/dark", first ? 0.72f : 0.95f, 0.4);
        // Smaller again after a page with longer lines.
        _column.Size = Vector2.Zero;
        _column.Position = new(Left, first ? 276 : 168);
    }

    private void Clear()
    {
        _back = null;
        _entry.Hide();
        foreach (var part in new[] { _choices, _entry })
            foreach (var old in part.GetChildren()) { part.RemoveChild(old); old.QueueFree(); }
    }

    private Button Line(TitleChoice choice, float wide, Action pressed)
    {
        var noted = choice.Note.Length > 0;
        var button = new Button { Text = choice.Label, Alignment = HorizontalAlignment.Left, FocusMode = Control.FocusModeEnum.All, CustomMinimumSize = new(wide, noted ? 74 : 54) };
        button.SetMeta("id", choice.Id);
        button.AddThemeFontOverride("font", CardFaces.Title);
        button.AddThemeFontSizeOverride("font_size", 30);
        button.AddThemeConstantOverride("outline_size", 8);
        button.AddThemeColorOverride("font_outline_color", new(0, 0, 0, 0.7f));
        foreach (var name in new[] { "font_color", "font_hover_color" }) button.AddThemeColorOverride(name, new("e6dac0"));
        foreach (var name in new[] { "font_focus_color", "font_pressed_color", "font_hover_pressed_color" }) button.AddThemeColorOverride(name, new("ffd98a"));
        var accent = choice.Magic is null ? new Color("e2b765") : CardFaces.Tint(choice.Magic).Lightened(0.15f);
        StyleBoxFlat Bar(bool lit)
        {
            var bar = new StyleBoxFlat { BgColor = lit ? new(0.07f, 0.05f, 0.09f, 0.62f) : Colors.Transparent, BorderColor = accent, BorderWidthLeft = lit ? 5 : 0, CornerRadiusBottomRight = 10, CornerRadiusTopRight = 10 }.Kept();
            (bar.ContentMarginLeft, bar.ContentMarginRight, bar.ContentMarginBottom) = (22, 14, noted ? 27 : 2);
            return bar;
        }
        foreach (var state in new[] { "normal", "hover", "pressed", "hover_pressed" }) button.AddThemeStyleboxOverride(state, Bar(false));
        button.AddThemeStyleboxOverride("focus", Bar(true));
        if (noted)
        {
            var note = Hud.Text(NoteSize, HorizontalAlignment.Left);
            note.AddThemeFontOverride("font", CardFaces.Body);
            (note.Text, note.Modulate) = (choice.Note, new(1, 1, 1, 0.92f));
            Hud.Pin(button, note, 0, 1, 1, 1, 23, -33, 0, -7);
        }
        // There is only one mark in the menu, whether the mouse or the gamepad moves it.
        button.MouseEntered += () => { if (!_locked) button.GrabFocus(); };
        button.FocusEntered += () => _vista?.Look(choice.Magic ?? _look);
        button.Pressed += pressed;
        return button;
    }

    public override void _Process(double delta)
    {
        // A click beside the menu takes the focus away, and the gamepad would have nowhere to start from.
        if (Choosing && !_locked && GetViewport().GuiGetFocusOwner() is null) First()?.GrabFocus();
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        // Nobody should quit the game by going back once too often, so the first page has no way back.
        if (!Visible || _locked || _back is not { } back || !@event.IsActionPressed("ui_cancel")) return;
        // First, because the press can take this off the screen.
        GetViewport().SetInputAsHandled();
        back.EmitSignal(BaseButton.SignalName.Pressed);
    }

    /// <summary>A golden line with a diamond in it, and words set wide after it.</summary>
    private sealed partial class Flourish : Control
    {
        public required string Text { get; init; }

        public override void _Ready() => MouseFilter = MouseFilterEnum.Ignore;

        public override void _Draw()
        {
            var gold = new Color("d9ad5c");
            var middle = Size.Y / 2;
            var x = 0f;
            foreach (var letter in Text.ToUpperInvariant())
            {
                var sign = letter.ToString();
                DrawStringOutline(CardFaces.Title, new(x, middle + 6), sign, HorizontalAlignment.Left, -1, 17, 6, new(0, 0, 0, 0.7f));
                DrawString(CardFaces.Title, new(x, middle + 6), sign, HorizontalAlignment.Left, -1, 17, gold);
                x += CardFaces.Title.GetStringSize(sign, HorizontalAlignment.Left, -1, 17).X + 6;
            }
            var from = x + 18;
            DrawColoredPolygon([new(from, middle), new(from + 6, middle - 6), new(from + 12, middle), new(from + 6, middle + 6)], gold);
            DrawPolygon([new(from + 18, middle - 1), new(Size.X, middle), new(Size.X, middle), new(from + 18, middle + 1)], [gold, new(gold, 0), new(gold, 0), gold]);
        }
    }
}
