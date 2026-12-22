using System;
using System.Linq;
using Godot;

namespace ShandalarModern;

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
    private readonly TextureRect _preview = new() { ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize, MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly ColorRect _curtain = new() { Color = new("0b090d") };
    private readonly ColorRect _hurt = new() { MouseFilter = Control.MouseFilterEnum.Ignore };
    private readonly PanelContainer _picker = new();
    private readonly Label _x = Text(46, HorizontalAlignment.Center);
    private readonly Button _castX = Action(22, new("a4481f"));
    private ShaderMaterial _vignette = null!;
    private Action? _onMain;
    private Action? _onSecond;
    private Action<int>? _onX;
    private int _value;
    private int _most;

    public bool PickingX => _picker.Visible;
    public int X => _value;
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
        _hurt.Material = _vignette;
        Pin(root, _hurt, 0, 0, 1, 1, 0, 0, 0, 0);
        Pin(root, _preview, 0, 0.5f, 0, 0.5f, 18, -236, 318, 184);
        Pin(root, _phase, 1, 1, 1, 1, -420, -40, -28, -12);
        Pin(root, _prompt, 1, 1, 1, 1, -560, -254, -28, -180);
        Pin(root, _spell, 1, 0, 1, 0, -620, 22, -28, 60);
        Pin(root, _second, 1, 1, 1, 1, -228, -176, -28, -130);
        Pin(root, _main, 1, 1, 1, 1, -268, -118, -28, -44);
        Pin(root, _banner, 0, 0.5f, 1, 0.5f, 0, -100, 0, 20);
        _banner.Modulate = Colors.Transparent;
        _banner.AddThemeConstantOverride("outline_size", 22);
        _prompt.VerticalAlignment = VerticalAlignment.Bottom;
        _main.Pressed += () => _onMain?.Invoke();
        _second.Pressed += () => _onSecond?.Invoke();
        BuildPicker(root);
        Pin(root, _curtain, 0, 0, 1, 1, 0, 0, 0, 0);
        Pin(_curtain, _status, 0, 0.5f, 1, 0.5f, 0, -30, 0, 30);
        Pin(_curtain, Titled("Shandalar"), 0, 0.5f, 1, 0.5f, 0, -170, 0, -60);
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
        _castX.Pressed += () => { _picker.Hide(); _onX?.Invoke(_value); };
        foreach (var c in new Control[] { less, _x, more }) row.AddChild(c);
        column.AddChild(row);
        column.AddChild(_castX);
        _picker.AddChild(column);
        Pin(root, _picker, 0.5f, 0.5f, 0.5f, 0.5f, -165, -80, 165, 80);
        _picker.Hide();
    }

    // -- What the duel asks for ------------------------------------------------------------------------------

    public void Ask(string prompt, (string Text, Action Do)? main, (string Text, Action Do)? second = null)
    {
        _prompt.Text = prompt;
        (_main.Visible, _main.Text, _onMain) = (main is not null, main?.Text ?? "", main?.Do);
        (_second.Visible, _second.Text, _onSecond) = (second is not null, second?.Text ?? "", second?.Do);
    }

    public void Clear() => Ask("", null);
    public void PressMain() => _onMain?.Invoke();

    public void PickX(int most, Action<int> done)
    {
        (_most, _onX) = (most, done);
        _value = most;
        StepX(0);
        _picker.Show();
    }

    public void StepX(int by)
    {
        _value = Mathf.Clamp(_value + by, 1, _most);
        _x.Text = _value.ToString();
        _castX.Text = $"Cast for {_value}";
    }

    public void ConfirmX() { _picker.Hide(); _onX?.Invoke(_value); }
    public void CancelX() => _picker.Hide();

    // -- What the duel shows -----------------------------------------------------------------------------------

    public void Banner(string text, Color color, bool stay = false)
    {
        _banner.Text = text;
        _banner.PivotOffset = _banner.Size / 2;
        _banner.Scale = Vector2.One * 1.35f;
        var tween = _banner.CreateTween();
        tween.TweenProperty(_banner, "modulate", color, 0.16);
        tween.Parallel().TweenProperty(_banner, "scale", Vector2.One, 0.28).SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Expo);
        if (stay) return;
        tween.TweenInterval(0.42);
        tween.TweenProperty(_banner, "modulate", new Color(color, 0), 0.25);
    }

    public void HideBanner() => _banner.Modulate = Colors.Transparent;
    public void Say(string text) => _spell.Text = text;

    public void ShowPhase(string who, string phase) => _phase.Text = $"{(who == "p" ? "Your turn" : "Opponent's turn")}, " + phase switch
    {
        "UNTAP" or "UPKEEP" or "DRAW" => "beginning",
        "MAIN_1" => "first main phase",
        "MAIN_2" => "second main phase",
        "COMBAT_ATTACKERS" => "attackers",
        "COMBAT_BLOCKERS" or "COMBAT_AFTER_ATTACKERS" => "blockers",
        "END" or "CLEANUP" => "end",
        _ => "combat",
    };

    public void Preview(Texture2D? face)
    {
        if (face is not null) _preview.Texture = face;
        _preview.Modulate = _preview.Modulate with { A = Mathf.MoveToward(_preview.Modulate.A, face is null ? 0 : 1, (float)GetProcessDeltaTime() * 9) };
    }

    public void Hurt(int amount)
    {
        var tween = CreateTween();
        tween.TweenProperty(_vignette, "shader_parameter/amount", Mathf.Min(0.9f, 0.3f + amount * 0.09f), 0.06);
        tween.TweenProperty(_vignette, "shader_parameter/amount", 0f, 0.55);
    }

    public void Loading(string text) { _curtain.Modulate = Colors.White; _curtain.Show(); _status.Text = text; }

    public void Reveal()
    {
        var tween = CreateTween();
        tween.TweenProperty(_curtain, "modulate", Colors.Transparent, 0.6);
        tween.TweenCallback(Callable.From(_curtain.Hide));
    }

    // -- Look --------------------------------------------------------------------------------------------------

    private static void Pin(Control parent, Control child, float left, float top, float right, float bottom, float l, float t, float r, float b)
    {
        parent.AddChild(child);
        (child.AnchorLeft, child.AnchorTop, child.AnchorRight, child.AnchorBottom) = (left, top, right, bottom);
        (child.OffsetLeft, child.OffsetTop, child.OffsetRight, child.OffsetBottom) = (l, t, r, b);
    }

    private static Label Titled(string text)
    {
        var label = Text(76, HorizontalAlignment.Center);
        label.Text = text;
        label.Modulate = new("e2b765");
        return label;
    }

    private static Label Text(int size, HorizontalAlignment align)
    {
        var label = new Label { HorizontalAlignment = align, VerticalAlignment = VerticalAlignment.Center, MouseFilter = Control.MouseFilterEnum.Ignore };
        label.AddThemeFontOverride("font", CardFaces.Title);
        label.AddThemeFontSizeOverride("font_size", size);
        label.AddThemeColorOverride("font_color", new("f4e6c6"));
        label.AddThemeColorOverride("font_outline_color", new(0, 0, 0, 0.85f));
        label.AddThemeConstantOverride("outline_size", 8);
        return label;
    }

    private static Button Action(int size, Color color)
    {
        var button = new Button { FocusMode = Control.FocusModeEnum.None };
        button.AddThemeFontOverride("font", CardFaces.Title);
        button.AddThemeFontSizeOverride("font_size", size);
        foreach (var name in new[] { "font_color", "font_hover_color", "font_pressed_color" }) button.AddThemeColorOverride(name, new("fff0d0"));
        button.AddThemeStyleboxOverride("normal", Box(color, new("c39447"), 12, 10));
        button.AddThemeStyleboxOverride("hover", Box(color.Lightened(0.18f), new("ffd98a"), 12, 10));
        button.AddThemeStyleboxOverride("pressed", Box(color.Darkened(0.2f), new("ffd98a"), 12, 10));
        return button;
    }

    private static StyleBoxFlat Box(Color fill, Color border, int radius, int margin)
    {
        var box = new StyleBoxFlat { BgColor = fill, BorderColor = border, ShadowColor = new(0, 0, 0, 0.5f), ShadowSize = 8 };
        box.SetCornerRadiusAll(radius);
        box.SetBorderWidthAll(2);
        box.SetContentMarginAll(margin);
        return box;
    }
}
