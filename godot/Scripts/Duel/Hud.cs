using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>One thing in a list to pick from. With a face it is shown as that card.</summary>
/// <param name="ToSee">It is there to look at, and can't be picked.</param>
public sealed record Choice(string Id, string Label, Texture2D? Face = null, int Copies = 1, string? Color = null, bool ToSee = false);

/// <summary>Everything flat on the screen: buttons, prompts, the turn banner and the card preview.</summary>
public partial class Hud : CanvasLayer
{
    private readonly Label _prompt = Text(24, HorizontalAlignment.Right);
    private readonly Label _phase = Text(17, HorizontalAlignment.Right);
    private readonly Label _spell = Text(22, HorizontalAlignment.Right);
    private readonly Label _banner = Text(62, HorizontalAlignment.Center);
    private readonly Label _status = Text(24, HorizontalAlignment.Center);
    private readonly Button _main = Action(26, new("a4481f"));
    private readonly Button _second = Action(19, new("3a3440"));
    /// <summary>Untaps what the player tapped by hand.</summary>
    private readonly Button _undo = Action(17, new("3f5a6b"));
    private Action? _onUndo;
    private readonly TextureRect _preview = new() { ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize, MouseFilter = Control.MouseFilterEnum.Ignore };
    /// <summary>The other side of a two-sided card, next to the preview and fading with it.</summary>
    private readonly TextureRect _otherSide = new() { ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize, MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly ColorRect _curtain = new() { Color = new("0b090d") };
    private readonly ColorRect _hurt = new() { MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly PanelContainer _picker = new();
    private readonly Label _x = Text(46, HorizontalAlignment.Center);
    private readonly Button _castX = Action(22, new("a4481f"));
    private readonly PanelContainer _trigger = new() { Visible = false, MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly TextureRect _triggerFace = new()
    {
        ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize, StretchMode = TextureRect.StretchModeEnum.KeepAspectCentered,
        CustomMinimumSize = new(103, 144), MouseFilter = Control.MouseFilterEnum.Ignore,
    };
    private readonly Label _triggerWho = Text(17, HorizontalAlignment.Left);
    private readonly Label _triggerName = Text(27, HorizontalAlignment.Left);
    private readonly Label _triggerText = Text(20, HorizontalAlignment.Left);
    private ShaderMaterial _vignette = null!;
    private readonly ColorRect _ribbon = new() { MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly ColorRect _finale = new() { MouseFilter = Control.MouseFilterEnum.Ignore, Visible = false };
    private CpuParticles2D? _falling;
    private Action? _onMain;
    private Action? _onSecond;
    private readonly PanelContainer _choices = new() { Visible = false };
    private readonly Label _question = Text(30, HorizontalAlignment.Center);
    private readonly ScrollContainer _scroll = new() { HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled, FollowFocus = true, SizeFlagsVertical = Control.SizeFlags.ExpandFill };
    private readonly HFlowContainer _options = new() { Alignment = FlowContainer.AlignmentMode.Center, SizeFlagsHorizontal = Control.SizeFlags.ExpandFill };
    private readonly ColorTabs _tabs = new();
    /// <summary>The field, the names and the letters of a search, while there is one.</summary>
    private readonly VBoxContainer _search = new() { Visible = false, SizeFlagsHorizontal = Control.SizeFlags.ShrinkCenter };
    private VBoxContainer? _matches;
    private readonly Button _never = Action(19, new("3a3440"));
    /// <summary>Goes over to another list for the same question, such as the other graveyard.</summary>
    private readonly Button _flip = Action(19, new("3f5a6b"));
    private Action? _onFlip;
    private readonly Button _settings = Action(16, new("241d29"));
    private readonly Button _log = Action(16, new("241d29"));
    private readonly Label _rule = Text(19, HorizontalAlignment.Left);
    private readonly Label _ruleText = Text(17, HorizontalAlignment.Left);
    private readonly HBoxContainer _spoils = new() { Alignment = BoxContainer.AlignmentMode.Center, MouseFilter = Control.MouseFilterEnum.Ignore };
    private Action? _onNever;
    private Tween? _reveal;
    private Control _mana = null!;
    private string _pool = "";
    private bool _locked;
    private bool _looking;
    private int _turn;
    private readonly PadHints _hints = new();
    private Action<int>? _onX;
    private int _value;
    private int _least = 1;
    private int _most;
    private Func<int, string> _sayX = n => $"Cast for {n}";
    /// <summary>What the number is for, if it isn't the X of a spell that the player has just picked up.</summary>
    private readonly Label _xQuestion = Text(24, HorizontalAlignment.Center);
    private readonly HSlider _slider = new() { Step = 1, FocusMode = Control.FocusModeEnum.None, CustomMinimumSize = new(300, 34), Scrollable = false };
    private readonly Button _noX = Action(19, new("3a3440"));
    private Action? _onNoX;

    /// <summary>What the gamepad points at.</summary>
    public PadCursor Cursor { get; } = new();
    /// <summary>Where the player divides damage.</summary>
    public DamagePanel Damage { get; } = new();
    /// <summary>The player wants the settings.</summary>
    public event Action? Settings;
    /// <summary>The player wants to read what has happened.</summary>
    public event Action? Log;
    /// <summary>Something lies over the duel, so the gamepad and the keys must stay out of it.</summary>
    public bool Locked
    {
        get => _locked;
        set
        {
            _locked = Damage.Locked = value;
            _choices.FocusBehaviorRecursive = value ? Control.FocusBehaviorRecursiveEnum.Disabled : Control.FocusBehaviorRecursiveEnum.Inherited;
        }
    }
    public bool PickingX => _picker.Visible;
    public int X => _value;
    /// <summary>The buttons in the corner that answer what the duel asks.</summary>
    public IEnumerable<Button> Actions => [_main, _second, _undo];
    /// <summary>How much of the right side of the screen those buttons take. The hand stays out of it.</summary>
    public const float ActionsWide = 268;
    /// <summary>How wide a button of a choice can get before its text wraps.</summary>
    private const float LongestLine = 700;
    /// <summary>How far the rule of a dungeon reaches from the left edge.</summary>
    public const float RuleWide = 300;
    public bool Choosing => _choices.Visible;
    /// <summary>The card under the mouse in a list of cards.</summary>
    public Texture2D? Pointed { get; private set; }
    /// <summary>The visible button with this text, or none.</summary>
    public Button? Find(string text) => FindChildren("*", nameof(Button), true, false).Cast<Button>().FirstOrDefault(b => b.IsVisibleInTree() && b.Text.StartsWith(text));

    public override void _Ready()
    {
        var root = new Control { MouseFilter = Control.MouseFilterEnum.Ignore };
        root.SetAnchorsPreset(Control.LayoutPreset.FullRect);
        AddChild(root);

        _vignette = new() { Shader = new() { Code = """
            shader_type canvas_item;
            uniform float amount = 0.0;
            void fragment() { float d = length((UV - 0.5) * vec2(1.05, 1.0)); COLOR = vec4(0.85, 0.05, 0.0, smoothstep(0.42, 0.78, d) * amount); }
            """ } };
        _vignette.SetShaderParameter("amount", 0f);
        _hurt.Material = _vignette.Kept();
        _vignette.Shader.Kept();
        Pin(root, _hurt, 0, 0, 1, 1, 0, 0, 0, 0);
        // Under everything that follows. A loss is dark enough to hide a button below it.
        Pin(root, _finale, 0, 0, 1, 1, 0, 0, 0, 0);
        Pin(root, _preview, 0, 0.5f, 0, 0.5f, 18, -236, 398, 296);
        Pin(_preview, _otherSide, 0, 0, 0, 1, 392, 0, 772, 0);
        _mods.AddThemeStyleboxOverride("panel", Box(new("17121af0"), new("c39447"), 10, 12));
        _modsText.AddThemeFontOverride("font", CardFaces.Body);
        _modsText.AutowrapMode = TextServer.AutowrapMode.WordSmart;
        _modsText.CustomMinimumSize = new(ModsWide - 24, 0);
        _mods.AddChild(_modsText);
        Pin(root, _mods, 0, 0.5f, 0, 0.5f, 326, -236, 606, -236);
        Pin(root, Cursor, 0, 0, 1, 1, 0, 0, 0, 0);
        Pin(root, Damage, 0, 0, 1, 1, 0, 0, 0, 0);
        Pin(root, _settings, 0, 0, 0, 0, 24, 18, 128, 54);
        _settings.Text = "Settings";
        _settings.Pressed += () => Settings?.Invoke();
        PadBadge.On(_settings, JoyButton.Start);
        Pin(root, _log, 0, 0, 0, 0, 150, 18, 216, 54);
        _log.Text = "Log";
        _log.Hide();
        _log.Pressed += () => Log?.Invoke();
        PadBadge.On(_log, JoyButton.Back);
        Pin(root, _hints, 0, 0, 0, 0, 240, 22, 700, 48);
        Pin(root, _rule, 0, 0, 0, 0, 28, 62, 400, 86);
        Pin(root, _ruleText, 0, 0, 0, 0, 28, 86, RuleWide, 86);
        _rule.Modulate = new("ffd98a");
        _ruleText.AddThemeFontOverride("font", CardFaces.Body);
        _ruleText.AutowrapMode = TextServer.AutowrapMode.WordSmart;
        Pin(root, _phase, 1, 1, 1, 1, -420, -40, -28, -12);
        Pin(root, _prompt, 1, 1, 1, 1, -560, -254, -28, -180);
        Pin(root, _spell, 1, 0, 1, 0, -620, 22, -28, 60);
        Pin(root, _second, 1, 1, 1, 1, -228, -176, -28, -130);
        Pin(root, _main, 1, 1, 1, 1, -ActionsWide, -118, -28, -44);
        Pin(root, _undo, 1, 1, 1, 1, -228, -230, -28, -188);
        _undo.Text = "Untap";
        _undo.Visible = false;
        _undo.Pressed += () => _onUndo?.Invoke();
        _finale.Material = new ShaderMaterial { Shader = Held.Load<Shader>("res://Shaders/finale.gdshader") }.Kept();
        _ribbon.Material = new ShaderMaterial { Shader = Held.Load<Shader>("res://Shaders/ribbon.gdshader") }.Kept();
        _finale.Material.Set("shader_parameter/amount", 0f);
        _ribbon.Material.Set("shader_parameter/open", 0f);
        Pin(root, _ribbon, 0, 0.5f, 1, 0.5f, 0, -100, 0, 20);
        Pin(root, _banner, 0, 0.5f, 1, 0.5f, 0, -100, 0, 20);
        Pin(root, _spoils, 0, 0.5f, 1, 0.5f, 0, 28, 0, 300);
        _spoils.AddThemeConstantOverride("separation", 60);
        _banner.Modulate = Colors.Transparent;
        _banner.AddThemeConstantOverride("outline_size", 22);
        _prompt.VerticalAlignment = VerticalAlignment.Bottom;
        // Some questions are long.
        (_prompt.AutowrapMode, _prompt.GrowVertical) = (TextServer.AutowrapMode.WordSmart, Control.GrowDirection.Begin);
        _main.Pressed += () => _onMain?.Invoke();
        _second.Pressed += () => _onSecond?.Invoke();
        PadBadge.On(_main, JoyButton.X);
        BuildPicker(root);
        BuildTrigger(root);
        _mana = CardFaces.ManaRow(() => _pool, 15);
        Pin(root, _mana, 0, 1, 0, 1, 28, -64, 420, -20);
        Pin(root, _curtain, 0, 0, 1, 1, 0, 0, 0, 0);
        Pin(_curtain, _status, 0, 0.5f, 1, 0.5f, 0, -30, 0, 30);
        Pin(_curtain, Titled("Shandalar"), 0, 0.5f, 1, 0.5f, 0, -170, 0, -60);
        BuildChoices(root);
        Clear();
    }

    private void BuildPicker(Control root)
    {
        _picker.AddThemeStyleboxOverride("panel", Box(new("17121a"), new("c39447"), 14, 22));
        var column = new VBoxContainer();
        column.AddThemeConstantOverride("separation", 12);
        var row = new HBoxContainer { Alignment = BoxContainer.AlignmentMode.Center };
        row.AddThemeConstantOverride("separation", 18);
        var less = Action(30, new("3a3440"));
        var more = Action(30, new("3a3440"));
        (less.Text, more.Text) = ("-", "+");
        foreach (var b in new[] { less, more }) b.CustomMinimumSize = new(60, 56);
        _x.CustomMinimumSize = new(120, 56);
        less.Pressed += () => StepX(-1);
        more.Pressed += () => StepX(1);
        _castX.CustomMinimumSize = new(280, 54);
        PadBadge.On(_castX, JoyButton.A);
        _castX.Pressed += ConfirmX;
        _noX.CustomMinimumSize = new(280, 46);
        PadBadge.On(_noX, JoyButton.B);
        _noX.Pressed += CancelX;
        _xQuestion.AutowrapMode = TextServer.AutowrapMode.WordSmart;
        _xQuestion.CustomMinimumSize = new(460, 0);
        _slider.ValueChanged += value => StepX((int)value - _value);
        foreach (var (name, color) in new[] { ("slider", "3a3440"), ("grabber_area", "a4481f"), ("grabber_area_highlight", "c39447") })
        {
            var bar = Box(new(color), new("c39447"), 5, 0);
            (bar.ContentMarginTop, bar.ContentMarginBottom, bar.ShadowSize) = (5, 5, 0);
            _slider.AddThemeStyleboxOverride(name, bar);
        }
        foreach (var c in new Control[] { less, _x, more }) row.AddChild(c);
        foreach (var c in new Control[] { _xQuestion, row, _slider, _castX, _noX }) column.AddChild(c);
        _picker.AddChild(column);
        Pin(root, _picker, 0.5f, 0.5f, 0.5f, 0.5f, -165, -80, 165, 80);
        _picker.Hide();
    }

    private void BuildTrigger(Control root)
    {
        _trigger.AddThemeStyleboxOverride("panel", Box(new("17121a"), new("c39447"), 14, 16));
        var row = new HBoxContainer { MouseFilter = Control.MouseFilterEnum.Ignore };
        row.AddThemeConstantOverride("separation", 18);
        var column = new VBoxContainer { Alignment = BoxContainer.AlignmentMode.Center, SizeFlagsHorizontal = Control.SizeFlags.ExpandFill, MouseFilter = Control.MouseFilterEnum.Ignore };
        _triggerWho.Modulate = new("c8b48a");
        _triggerText.AddThemeFontOverride("font", CardFaces.Body);
        _triggerText.AutowrapMode = TextServer.AutowrapMode.WordSmart;
        _triggerText.CustomMinimumSize = new(420, 0);
        foreach (var c in new Control[] { _triggerWho, _triggerName, _triggerText }) column.AddChild(c);
        row.AddChild(_triggerFace);
        row.AddChild(column);
        _trigger.AddChild(row);
        Pin(root, _trigger, 0.5f, 0, 0.5f, 0, -300, 18, 300, 18);
        _trigger.GrowHorizontal = Control.GrowDirection.Both;
    }

    private void BuildChoices(Control root)
    {
        _choices.AddThemeStyleboxOverride("panel", Box(new("17121a"), new("c39447"), 14, 22));
        var column = new VBoxContainer();
        column.AddThemeConstantOverride("separation", 16);
        foreach (var gap in new[] { "h_separation", "v_separation" }) _options.AddThemeConstantOverride(gap, 14);
        _scroll.AddChild(_options);
        _never.SizeFlagsHorizontal = Control.SizeFlags.ShrinkCenter;
        _never.CustomMinimumSize = new(200, 46);
        _never.FocusMode = Control.FocusModeEnum.All;
        _never.Pressed += () => { var no = _onNever; EndChoice(); no?.Invoke(); };
        (_flip.FocusMode, _flip.CustomMinimumSize) = (Control.FocusModeEnum.All, new(200, 46));
        _flip.Pressed += () => { var flip = _onFlip; EndChoice(); flip?.Invoke(); };
        PadBadge.On(_flip, JoyButton.Y);
        var ways = new HBoxContainer { Alignment = BoxContainer.AlignmentMode.Center };
        ways.AddThemeConstantOverride("separation", 24);
        ways.AddChild(_flip);
        ways.AddChild(_never);
        foreach (var c in new Control[] { _question, _tabs, _search, _scroll, ways }) column.AddChild(c);
        _choices.AddChild(column);
        _tabs.Changed += () => { Sort(); if (Pad.InUse) _options.GetChildren().Cast<Control>().FirstOrDefault(c => c.Visible)?.GrabFocus(); };
        Pin(root, _choices, 0.5f, 0.5f, 0.5f, 0.5f, 0, 0, 0, 0);
    }

    // -- What the duel asks for ------------------------------------------------------------------------------

    public void Ask(string prompt, (string Text, Action Do)? main, (string Text, Action Do)? second = null)
    {
        _prompt.Text = prompt;
        (_main.Visible, _main.Text, _onMain) = (main is not null, main?.Text ?? "", main?.Do);
        (_second.Visible, _second.Text, _onSecond) = (second is not null, second?.Text ?? "", second?.Do);
        PadBadge.On(_second, _second.Text == "Cancel" ? JoyButton.B : JoyButton.Y);
    }

    /// <summary>Changes only the words above the buttons.</summary>
    public void Prompt(string text) => _prompt.Text = text;

    public void Undo(Action? undo)
    {
        (_onUndo, _undo.Visible) = (undo, undo is not null);
        _prompt.OffsetBottom = undo is null ? -180 : -236;
        _prompt.OffsetTop = _prompt.OffsetBottom - 74;
    }

    /// <summary>Once a duel is over, the way on stands large in the middle, under what was won and lost.</summary>
    public void Ending()
    {
        var both = _second.Visible;
        (_main.AnchorLeft, _main.AnchorRight, _main.OffsetTop, _main.OffsetBottom) = (0.5f, 0.5f, -106, -36);
        (_main.OffsetLeft, _main.OffsetRight) = both ? (-290, -10) : (-160, 160);
        (_second.AnchorLeft, _second.AnchorRight, _second.OffsetTop, _second.OffsetBottom) = (0.5f, 0.5f, -106, -36);
        (_second.OffsetLeft, _second.OffsetRight) = (10, 290);
    }

    /// <summary>Says what the gamepad's buttons do that no button on the screen stands for.</summary>
    public void Hint(params (JoyButton Key, string Text)[] hints) => _hints.Show(hints);

    public override void _Process(double delta)
    {
        // Without this the gamepad would have nowhere to start from.
        if (Visible && Choosing && !_locked && Pad.InUse && GetViewport().GuiGetFocusOwner() is null)
            (_matches ?? (Node)_options).GetChildren().Cast<Control>().FirstOrDefault(c => c.Visible)?.GrabFocus();
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        if (!Visible || _locked) return;
        if (Pad.Pressed(@event, JoyButton.Start))
        {
            GetViewport().SetInputAsHandled();
            Settings?.Invoke();
            return;
        }
        if (Pad.Pressed(@event, JoyButton.Back) && _log.Visible)
        {
            GetViewport().SetInputAsHandled();
            Log?.Invoke();
            return;
        }
        if (Choosing && _tabs.Press(@event))
        {
            GetViewport().SetInputAsHandled();
            return;
        }
        // Nobody should quit the game by going back once too often.
        var press = Choosing && _flip.Visible && Pad.Pressed(@event, JoyButton.Y) ? _flip
            : Choosing ? (@event.IsActionPressed("ui_cancel") && _never.Visible && _never.Text != "Quit" ? _never : null)
            : PickingX ? null
            : new[] { _main, _second }.FirstOrDefault(b => b.Visible && Pad.Pressed(@event, PadBadge.Of(b)!.Key));
        if (press is null) return;
        // First, because the press can take this off the screen.
        GetViewport().SetInputAsHandled();
        press.EmitSignal(BaseButton.SignalName.Pressed);
    }

    public void Clear() => Ask("", null);
    public void PressMain() => _onMain?.Invoke();

    public void PickX(int most, Action<int> done) => PickNumber("", (1, most), most, n => $"Cast for {n}", done, () => { });

    /// <summary>Asks for a number, with a slider. The gamepad goes up and down five at a time where the way is long.</summary>
    /// <param name="say">What the button says for each number.</param>
    /// <param name="cancel">What happens when the player takes it back, or null if they have to choose. A question gets a button for it.</param>
    public void PickNumber(string question, (int Least, int Most) range, int start, Func<int, string> say, Action<int> done, Action? cancel)
    {
        (_least, _most, _sayX, _onX, _onNoX, _value) = (range.Least, range.Most, say, done, cancel, start);
        (_xQuestion.Text, _xQuestion.Visible) = (question, question != "");
        (_noX.Text, _noX.Visible) = ("Cancel", question != "" && cancel is not null);
        _slider.Visible = _most > _least;
        _slider.SetBlockSignals(true); // The ends of the last one would clamp the value.
        (_slider.MinValue, _slider.MaxValue) = (_least, _most);
        _slider.SetBlockSignals(false);
        StepX(0);
        _picker.Show();
        var size = _picker.GetCombinedMinimumSize() / 2;
        (_picker.OffsetLeft, _picker.OffsetTop, _picker.OffsetRight, _picker.OffsetBottom) = (-size.X, -size.Y, size.X, size.Y);
    }

    /// <summary>A direction on the gamepad.</summary>
    public void StepX(Vector2I step) => StepX(step.X - step.Y * (_most - _least > 10 ? 5 : 1));

    public void StepX(int by)
    {
        _value = Mathf.Clamp(_value + by, _least, _most);
        _x.Text = _value.ToString();
        _castX.Text = _sayX(_value);
        _slider.SetValueNoSignal(_value);
    }

    /// <summary>Asks the player to pick one thing from a list of cards or plain buttons.</summary>
    /// <param name="cancel">A way out, or null if they have to choose.</param>
    /// <param name="tab">The color to start with, if they pick from one color at a time.</param>
    /// <param name="flip">The way to another list, or null if there is only this one.</param>
    /// <summary>A label that is only mana symbols, such as "{W}{W}{W}".</summary>
    [GeneratedRegex(@"^(\{[WUBRGC]\})+$")]
    private static partial Regex Symbols();

    private static void ShowSymbols(Button button, string label)
    {
        const float radius = 15;
        var mana = new string([.. label.Where(char.IsLetter)]);
        var row = CardFaces.ManaRow(() => mana, radius);
        var half = new Vector2(radius * (2.4f + 2.3f * (mana.Length - 1)), radius * 2.4f) / 2;
        (row.AnchorLeft, row.AnchorTop, row.AnchorRight, row.AnchorBottom) = (0.5f, 0.5f, 0.5f, 0.5f);
        (row.OffsetLeft, row.OffsetTop, row.OffsetRight, row.OffsetBottom) = (-half.X, -half.Y, half.X, half.Y);
        button.Text = "";
        button.AddChild(row);
    }

    public void Choose(string question, IReadOnlyList<Choice> choices, Action<string> picked, (string Text, Action Do)? cancel = null, string? tab = null, (string Text, Action Do)? flip = null)
    {
        EndChoice();
        _question.Text = question;
        var cards = choices.Any(c => c.Face is not null);
        var buttonSize = new Vector2(300, 58);
        foreach (var choice in choices)
        {
            var button = Action(cards ? 19 : 21, choice.Color is { } color ? ColorTabs.Shade(color) : new("3a3440"));
            button.Text = choice.Label;
            if (Symbols().IsMatch(choice.Label)) ShowSymbols(button, choice.Label);
            button.SetMeta("id", choice.Id);
            if (choice.ToSee) button.SetMeta("seen", true);
            if (choice.Color is not null) button.SetMeta("color", choice.Color);
            button.CustomMinimumSize = cards ? new(168, 252) : new(300, 58);
            button.MouseFilter = Control.MouseFilterEnum.Pass; // So the wheel still scrolls the list.
            button.FocusMode = Control.FocusModeEnum.All;
            if (choice.Face is { } face)
            {
                (button.Icon, button.ExpandIcon, button.Text) = (face, true, choice.Copies > 1 ? $"x{choice.Copies}" : "");
                (button.IconAlignment, button.VerticalIconAlignment) = (HorizontalAlignment.Center, VerticalAlignment.Top);
                button.MouseEntered += () => Pointed = face;
                button.MouseExited += () => Pointed = Pointed == face ? null : Pointed;
                button.FocusEntered += () => Pointed = face;
                button.FocusExited += () => Pointed = Pointed == face ? null : Pointed;
            }
            // Dark enough to tell from the rest, and still readable. The large picture shows it as it is.
            if (choice.ToSee) foreach (var name in new[] { "icon_normal_color", "icon_hover_color", "icon_pressed_color", "icon_focus_color", "icon_hover_pressed_color" }) button.AddThemeColorOverride(name, new(0.42f, 0.42f, 0.46f));
            button.Pressed += () => { if (_looking || choice.ToSee) return; EndChoice(); picked(choice.Id); };
            _options.AddChild(button);
            if (cards) continue;
            if (button.GetCombinedMinimumSize().X > LongestLine)
            {
                // Several long names, as at a Raging River, take more than one line.
                button.AutowrapMode = TextServer.AutowrapMode.WordSmart;
                var lines = button.GetThemeFont("font").GetMultilineStringSize(choice.Label, HorizontalAlignment.Center, LongestLine - 40, button.GetThemeFontSize("font_size"));
                button.CustomMinimumSize = new(LongestLine, Math.Max(58, lines.Y + 24));
            }
            buttonSize = buttonSize.Max(button.GetCombinedMinimumSize());
        }
        (_never.Visible, _never.Text, _onNever) = (cancel is not null, cancel?.Text ?? "", cancel?.Do);
        PadBadge.On(_never, _never.Text == "Quit" ? null : JoyButton.B);
        (_flip.Visible, _flip.Text, _onFlip) = (flip is not null, flip?.Text ?? "", flip?.Do);

        // Wide enough for four cards or three short buttons, and clear of the big preview on the left.
        var (columns, wide, tall) = cards ? (4, 182, 266) : (Math.Clamp(choices.Count, 1, buttonSize.X > 450 ? 1 : buttonSize.X > 300 ? 2 : 3), buttonSize.X + 14, buttonSize.Y + 14);
        var count = tab is null ? choices.Count : ColorTabs.Most(choices.Select(c => c.Color));
        var rows = Math.Min((count + columns - 1) / columns, cards ? 2 : 6);
        _tabs.Open(tab);
        Sort();
        var size = new Vector2(Math.Max(560, Math.Min(choices.Count, columns) * wide + 80), rows * tall + (cancel is null && flip is null ? 130 : 200) + (tab is null ? 0 : 62));
        (_choices.OffsetLeft, _choices.OffsetRight, _choices.OffsetTop, _choices.OffsetBottom) =
            (-size.X / 2 + (cards ? 130 : 0), size.X / 2 + (cards ? 130 : 0), -size.Y / 2, size.Y / 2);
        _scroll.ScrollVertical = 0;
        _choices.Show();
    }

    private void Sort()
    {
        foreach (var button in _options.GetChildren().Cast<Button>()) button.Visible = _tabs.Shows(button.HasMeta("color") ? button.GetMeta("color").AsString() : null);
        _scroll.ScrollVertical = 0;
    }

    /// <summary>
    /// A name to find among very many, as for Booby Trap: a field to write in, the names that match it, and letters on
    /// the screen for the gamepad.
    /// </summary>
    public void Search(string question, IReadOnlyList<Choice> names, Action<string> picked)
    {
        Choose(question, [], picked);
        const int shown = 6;
        var field = new LineEdit { PlaceholderText = "Type a card name", MaxLength = 60, CustomMinimumSize = new(LongestLine, 48) };
        LetterPad.Style(field);
        var letters = new LetterPad { Field = field, Names = true, Wanted = true, Stays = true };
        var matches = new VBoxContainer { CustomMinimumSize = new(LongestLine, shown * 52) };
        foreach (var part in new Control[] { field, matches, letters }) _search.AddChild(part);
        (_matches, _search.Visible, _scroll.Visible) = (matches, true, false);

        void List(string text)
        {
            foreach (var old in matches.GetChildren()) { matches.RemoveChild(old); old.QueueFree(); }
            // Those that begin with what is written come first.
            foreach (var choice in names.Where(n => n.Label.Contains(text, StringComparison.OrdinalIgnoreCase))
                .OrderBy(n => !n.Label.StartsWith(text, StringComparison.OrdinalIgnoreCase)).Take(shown))
            {
                var button = Action(19, new("3a3440"));
                (button.Text, button.CustomMinimumSize, button.FocusMode) = (choice.Label, new(LongestLine, 46), Control.FocusModeEnum.All);
                button.SetMeta("id", choice.Id);
                button.Pressed += () => { EndChoice(); picked(choice.Id); };
                matches.AddChild(button);
            }
        }
        field.TextChanged += List;
        field.TextSubmitted += _ => (matches.GetChildCount() > 0 ? matches.GetChild<Button>(0) : null)?.GrabFocus();
        List("");
        var size = new Vector2(Math.Max(LongestLine + 80, 880), 700);
        (_choices.OffsetLeft, _choices.OffsetRight, _choices.OffsetTop, _choices.OffsetBottom) = (-size.X / 2, size.X / 2, -size.Y / 2, size.Y / 2);
        if (!Pad.InUse) field.GrabFocus();
    }

    /// <summary>Shows cards to look at, with nothing to choose.</summary>
    public void Look(string title, IReadOnlyList<Choice> cards, (string Text, Action Do)? flip = null)
    {
        Choose(title, cards, _ => { }, ("Close", () => { }), flip: flip);
        _looking = true;
    }

    /// <summary>Takes a list away unanswered.</summary>
    public void EndChoice()
    {
        _picker.Hide();
        _looking = false;
        _choices.Hide();
        Pointed = null;
        foreach (var old in _options.GetChildren()) { _options.RemoveChild(old); old.QueueFree(); }
        foreach (var old in _search.GetChildren()) { _search.RemoveChild(old); old.QueueFree(); }
        (_matches, _search.Visible, _scroll.Visible) = (null, false, true);
    }

    /// <summary>The button that goes over to another list, while there is one.</summary>
    public Button? Flip => Choosing && _flip.Visible ? _flip : null;

    public void CancelChoice() { if (Choosing && _never.Visible) _never.EmitSignal(BaseButton.SignalName.Pressed); }

    /// <summary>For the checks: a card in the list that can't be picked, or null.</summary>
    public string? Seen => _looking ? null : _options.GetChildren().Cast<Button>().FirstOrDefault(b => b.HasMeta("seen"))?.GetMeta("id").AsString();

    /// <summary>The button for one choice, scrolled into view.</summary>
    public Button? FindChoice(string id)
    {
        var button = (_matches ?? (Node)_options).GetChildren().Cast<Button>().FirstOrDefault(b => b.GetMeta("id").AsString() == id);
        if (button is not null && _matches is null) _scroll.EnsureControlVisible(button);
        return button;
    }

    public void ShowMana(string pool)
    {
        if (pool == _pool) return;
        _pool = pool;
        _mana.QueueRedraw();
    }

    public void ConfirmX() { _picker.Hide(); _onX?.Invoke(_value); }
    /// <summary>Takes the question for a number back, if it can be.</summary>
    public void CancelX()
    {
        if (!PickingX || _onNoX is null) return;
        _picker.Hide();
        _onNoX();
    }
    /// <summary>For the checks: what the button under the number says.</summary>
    public string SaysX => _castX.Text;

    // -- What the duel shows -----------------------------------------------------------------------------------

    public void Banner(string text, Color color, bool stay = false)
    {
        _banner.Text = text;
        _banner.PivotOffset = _banner.Size / 2;
        _banner.Scale = Vector2.One * 1.35f;
        var tween = _banner.CreateTween();
        tween.TweenProperty(_banner, "modulate", color, 0.16);
        tween.Parallel().TweenProperty(_banner, "scale", Vector2.One, 0.28).SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Expo);
        _ribbon.Material.Set("shader_parameter/tint", color);
        tween.Parallel().TweenProperty(_ribbon.Material, "shader_parameter/open", 1f, 0.3).From(0f).SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Cubic);
        if (stay) return;
        tween.TweenInterval(0.42);
        tween.TweenProperty(_banner, "modulate", new Color(color, 0), 0.25);
        tween.Parallel().TweenProperty(_ribbon.Material, "shader_parameter/open", 0f, 0.25);
    }

    /// <summary>Behind the last banner: golden rays and gold leaf for a win, or a cold dark with falling ash.</summary>
    public void Finale(bool won)
    {
        var light = _finale.Material;
        light.Set("shader_parameter/won", won ? 1f : 0f);
        _finale.Show();
        _finale.CreateTween().TweenProperty(light, "shader_parameter/amount", 1f, won ? 0.6 : 1.4).From(0f);
        var size = GetViewport().GetVisibleRect().Size;
        _falling = new()
        {
            Amount = won ? 90 : 60, Lifetime = won ? 4 : 7, Preprocess = won ? 0 : 1, Position = new(size.X / 2, -20),
            EmissionShape = CpuParticles2D.EmissionShapeEnum.Rectangle, EmissionRectExtents = new(size.X / 2, 10),
            Direction = Vector2.Down, Spread = 25, Gravity = new(0, won ? 60 : 12), InitialVelocityMin = 40, InitialVelocityMax = won ? 190 : 90,
            AngularVelocityMin = -220, AngularVelocityMax = 220, AngleMax = 360, ScaleAmountMin = won ? 4 : 2, ScaleAmountMax = won ? 9 : 5,
            ColorInitialRamp = (won
                ? new Gradient { Offsets = [0, 0.5f, 1], Colors = [new("fff0b0"), new("e0a83a"), new("a86e1c")] }
                : new Gradient { Offsets = [0, 1], Colors = [new(0.55f, 0.56f, 0.62f, 0.7f), new(0.25f, 0.25f, 0.3f, 0.6f)] }).Kept(),
        };
        _finale.AddChild(_falling);
    }

    /// <summary>Below the last banner: the cards that changed hands for good.</summary>
    public void ShowSpoils(Texture2D[] won, Texture2D[] gone)
    {
        // As big as fits beside each other, clear of the buttons on the right.
        var wide = Math.Min(150, 700f / Math.Max(1, won.Length + gone.Length));
        foreach (var (text, color, cards) in new[] { ("Yours to keep", new Color("ffd98a"), won), ("Lost permanently", new("ff9a80"), gone) })
        {
            if (cards.Length == 0) continue;
            var group = new VBoxContainer { MouseFilter = Control.MouseFilterEnum.Ignore };
            var heading = Text(24, HorizontalAlignment.Center);
            (heading.Text, heading.Modulate) = (text, color);
            var row = new HBoxContainer { Alignment = BoxContainer.AlignmentMode.Center, MouseFilter = Control.MouseFilterEnum.Ignore };
            foreach (var card in cards)
                row.AddChild(new TextureRect
                {
                    Texture = card, ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize, StretchMode = TextureRect.StretchModeEnum.KeepAspectCentered,
                    CustomMinimumSize = new(wide, wide * 1.4f), MouseFilter = Control.MouseFilterEnum.Ignore,
                });
            group.AddChild(heading);
            group.AddChild(row);
            _spoils.AddChild(group);
        }
        _spoils.Modulate = Colors.Transparent;
        _spoils.CreateTween().TweenProperty(_spoils, "modulate", Colors.White, 0.35);
    }

    public void HideBanner()
    {
        _banner.Modulate = Colors.Transparent;
        _ribbon.Material.Set("shader_parameter/open", 0f);
        _finale.Hide();
        // The buttons go back to their corner.
        (_main.AnchorLeft, _main.AnchorRight, _main.OffsetLeft, _main.OffsetTop, _main.OffsetRight, _main.OffsetBottom) = (1, 1, -ActionsWide, -118, -28, -44);
        (_second.AnchorLeft, _second.AnchorRight, _second.OffsetLeft, _second.OffsetTop, _second.OffsetRight, _second.OffsetBottom) = (1, 1, -228, -176, -28, -130);
        _falling?.QueueFree();
        _falling = null;
    }

    public void Say(string text) => _spell.Text = text;

    /// <summary>Says which ability triggered and what it does. Stays until <see cref="HideTrigger"/>.</summary>
    public void ShowTrigger(string who, string name, string text, Texture2D face)
    {
        _triggerWho.Text = who == "p" ? "Your ability triggers" : "Your opponent's ability triggers";
        (_triggerName.Text, _triggerText.Text, _triggerFace.Texture) = (name, text, face);
        _trigger.ResetSize();
        _trigger.Show();
        _trigger.PivotOffset = new(_trigger.Size.X / 2, 0);
        (_trigger.Modulate, _trigger.Scale) = (Colors.Transparent, Vector2.One * 0.92f);
        var tween = _trigger.CreateTween().SetParallel();
        tween.TweenProperty(_trigger, "modulate", Colors.White, 0.14);
        tween.TweenProperty(_trigger, "scale", Vector2.One, 0.22).SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Back);
    }

    public void HideTrigger() => _trigger.Hide();

    /// <summary>What there is to say about a duel that is being played. Null when it is over and gone.</summary>
    public void ShowDuel(DuelView? view)
    {
        _log.Visible = view is not null;
        (_rule.Text, _ruleText.Text) = (view?.Rule?.Name ?? "", view?.Rule?.Text ?? "");
        _turn = view?.Turn ?? 0;
        if (view is null) _phase.Text = "";
        else ShowPhase(view.Active, view.Phase);
    }

    public void ShowTurn(int turn, string who)
    {
        _turn = turn;
        ShowPhase(who, "UNTAP");
    }

    public void ShowPhase(string who, string phase) => _phase.Text = $"Turn {_turn}, {(who == "p" ? "player" : "opponent")}: " + phase switch
    {
        "UNTAP" or "UPKEEP" or "DRAW" => "beginning",
        "MAIN_1" => "first main phase",
        "MAIN_2" => "second main phase",
        "COMBAT_ATTACKERS" => "attackers",
        "COMBAT_BLOCKERS" or "COMBAT_AFTER_ATTACKERS" => "blockers",
        "END" or "CLEANUP" => "end",
        _ => "combat",
    };

    /// <param name="right">On the right side of the screen, for a card that it would cover on the left.</param>
    /// <param name="other">The other side of the card, if it has one.</param>
    /// <param name="mods">What changes the card from what is printed on it.</param>
    /// <param name="small">Smaller, while the player needs to see most of the table.</param>
    public void Preview(Texture2D? face, bool right = false, Texture2D? other = null, string[]? mods = null, bool small = false)
    {
        if (face is not null)
        {
            _preview.Texture = face;
            _otherSide.Texture = other;
            _preview.AnchorLeft = _preview.AnchorRight = right ? 1 : 0;
            // Two sides are smaller, or they would reach the middle of the table.
            var (width, height) = other is null && !small ? (380, 532) : (280, 392);
            var both = other is null ? width : width * 2 + 8;
            _preview.OffsetLeft = right ? -18 - both : 18;
            _preview.OffsetRight = _preview.OffsetLeft + width;
            // Higher up there, to stay clear of the buttons.
            _preview.OffsetTop = right ? -326 : -236;
            _preview.OffsetBottom = _preview.OffsetTop + height;
            (_otherSide.OffsetLeft, _otherSide.OffsetRight) = (width + 8, width * 2 + 8);

            var lines = string.Join("\n", mods ?? []);
            _mods.Visible = lines.Length > 0;
            if (_modsText.Text != lines)
            {
                _modsText.Text = lines;
                _mods.ResetSize();
            }
            // Beside the card, on the side toward the middle. Under it where the other side is in the way.
            var (x, y) = other is null ? (right ? _preview.OffsetLeft - ModsWide - 8 : _preview.OffsetRight + 8, _preview.OffsetTop) : (_preview.OffsetLeft, _preview.OffsetBottom + 8);
            _mods.AnchorLeft = _mods.AnchorRight = _preview.AnchorLeft;
            (_mods.OffsetLeft, _mods.OffsetRight, _mods.OffsetTop) = (x, x + ModsWide, y);
        }
        _preview.Modulate = _preview.Modulate with { A = Mathf.MoveToward(_preview.Modulate.A, face is null ? 0 : 1, (float)GetProcessDeltaTime() * 9) };
        _mods.Modulate = _preview.Modulate;
    }

    private const float ModsWide = 280;
    private readonly PanelContainer _mods = new() { Visible = false, MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly Label _modsText = Text(18, HorizontalAlignment.Left);

    public void Hurt(int amount)
    {
        var tween = CreateTween();
        tween.TweenProperty(_vignette, "shader_parameter/amount", Mathf.Min(0.9f, 0.3f + amount * 0.09f), 0.06);
        tween.TweenProperty(_vignette, "shader_parameter/amount", 0f, 0.55);
    }

    public void Loading(string text)
    {
        _reveal?.Kill();
        _curtain.Modulate = Colors.White;
        _curtain.Show();
        _status.Text = text;
    }

    public void Reveal()
    {
        _reveal = CreateTween();
        _reveal.TweenProperty(_curtain, "modulate", Colors.Transparent, 0.6);
        _reveal.TweenCallback(Callable.From(_curtain.Hide));
    }

    // -- Look --------------------------------------------------------------------------------------------------

    internal static void Pin(Control parent, Control child, float left, float top, float right, float bottom, float l, float t, float r, float b)
    {
        parent.AddChild(child);
        (child.AnchorLeft, child.AnchorTop, child.AnchorRight, child.AnchorBottom) = (left, top, right, bottom);
        (child.OffsetLeft, child.OffsetTop, child.OffsetRight, child.OffsetBottom) = (l, t, r, b);
    }

    internal static Label Titled(string text)
    {
        var label = Text(76, HorizontalAlignment.Center);
        label.Text = text;
        label.Modulate = new("e2b765");
        return label;
    }

    internal static Label Text(int size, HorizontalAlignment align)
    {
        var label = new Label { HorizontalAlignment = align, VerticalAlignment = VerticalAlignment.Center, MouseFilter = Control.MouseFilterEnum.Ignore };
        label.AddThemeFontOverride("font", CardFaces.Title);
        label.AddThemeFontSizeOverride("font_size", size);
        label.AddThemeColorOverride("font_color", new("f4e6c6"));
        label.AddThemeColorOverride("font_outline_color", new(0, 0, 0, 0.85f));
        label.AddThemeConstantOverride("outline_size", 8);
        return label;
    }

    internal static Button Action(int size, Color color)
    {
        var button = new Button { FocusMode = Control.FocusModeEnum.None };
        button.AddThemeFontOverride("font", CardFaces.Title);
        button.AddThemeFontSizeOverride("font_size", size);
        foreach (var name in new[] { "font_color", "font_hover_color", "font_pressed_color" }) button.AddThemeColorOverride(name, new("fff0d0"));
        button.AddThemeStyleboxOverride("normal", Box(color, new("c39447"), 12, 10));
        button.AddThemeStyleboxOverride("hover", Box(color.Lightened(0.18f), new("ffd98a"), 12, 10));
        button.AddThemeStyleboxOverride("pressed", Box(color.Darkened(0.2f), new("ffd98a"), 12, 10));
        button.AddThemeStyleboxOverride("disabled", Box(color.Darkened(0.45f), new("5d4a2c"), 12, 10));
        var focus = Box(Colors.Transparent, new("fff0c0"), 12, 10);
        (focus.DrawCenter, focus.ShadowSize) = (false, 0);
        // Wide enough to be found at once on the small screen of a Steam Deck.
        focus.SetBorderWidthAll(4);
        button.AddThemeStyleboxOverride("focus", focus);
        button.AddThemeColorOverride("font_disabled_color", new("9a8c74"));
        return button;
    }

    internal static StyleBoxFlat Box(Color fill, Color border, int radius, int margin)
    {
        var box = new StyleBoxFlat { BgColor = fill, BorderColor = border, ShadowColor = new(0, 0, 0, 0.5f), ShadowSize = 8 }.Kept();
        box.SetCornerRadiusAll(radius);
        box.SetBorderWidthAll(2);
        box.SetContentMarginAll(margin);
        return box;
    }
}
