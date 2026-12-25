using System;
using Godot;

namespace ShandalarModern;

/// <summary>
/// Letters on the screen to write in a field with, because Godot can't call up the Steam Deck's keyboard. They are only
/// there while the gamepad is in use, and make room as soon as the player reaches for the keyboard or the mouse.
/// </summary>
public partial class LetterPad : GridContainer
{
    public required LineEdit Field { get; init; }
    /// <summary>The letters write the first letter of each word large, as in a name.</summary>
    public bool Names { get; init; }
    /// <summary>What the last button says and does, if there is one. B stands for it.</summary>
    public (string Text, Action Do)? Last { get; init; }

    /// <summary>The player wants to write. The letters show if they do so with the gamepad.</summary>
    public bool Wanted { get; set; }
    /// <summary>They come back with the gamepad, without being asked for again.</summary>
    public bool Stays { get; init; }

    public override void _Process(double delta)
    {
        var show = Wanted && Pad.InUse;
        if (show == Visible) return;
        var focus = GetViewport().GuiGetFocusOwner();
        Visible = show;
        Wanted &= show || Stays;
        if (show && (focus is null || focus == Field)) GetChild<Button>(0).GrabFocus();
        else if (!show && focus is not null && IsAncestorOf(focus)) Field.GrabFocus();
    }

    public override void _Ready()
    {
        Hide();
        Columns = 10;
        foreach (var gap in new[] { "h_separation", "v_separation" }) AddThemeConstantOverride(gap, 6);
        foreach (var letter in "ABCDEFGHIJKLMNOPQRSTUVWXYZ")
            Add(letter.ToString(), () => Write(Field.Text + (Names && (Field.Text.Length == 0 || Field.Text[^1] == ' ') ? letter : char.ToLowerInvariant(letter))));
        Add("Space", () => Write(Field.Text + " "));
        Add("Delete", () => Write(Field.Text.Length > 0 ? Field.Text[..^1] : ""));
        Add("Clear", () => Write(""));
        if (Last is { } last) PadBadge.On(Add(last.Text, last.Do), JoyButton.B);
    }

    private void Write(string text)
    {
        if (text.Length > Field.MaxLength) return;
        Field.Text = text;
        // Godot only says so by itself for what is typed.
        Field.EmitSignal(LineEdit.SignalName.TextChanged, text);
    }

    private Button Add(string text, Action pressed)
    {
        var button = Hud.Action(text.Length > 1 ? 15 : 21, new("241d29"));
        (button.Text, button.FocusMode, button.CustomMinimumSize) = (text, FocusModeEnum.All, new(76, 42));
        button.Pressed += pressed;
        AddChild(button);
        return button;
    }

    /// <summary>A field to write in, in the look of the game.</summary>
    public static void Style(LineEdit field, int size = 21)
    {
        field.AddThemeFontOverride("font", CardFaces.Body);
        field.AddThemeFontSizeOverride("font_size", size);
        field.AddThemeColorOverride("font_color", new("fff0d0"));
        field.AddThemeColorOverride("font_placeholder_color", new("9a8c74"));
        field.AddThemeColorOverride("caret_color", new("ffd98a"));
        field.AddThemeStyleboxOverride("normal", Hud.Box(new("0f0c12"), new("c39447"), 12, 10));
        var focus = Hud.Box(Colors.Transparent, new("fff0c0"), 12, 10);
        (focus.DrawCenter, focus.ShadowSize) = (false, 0);
        focus.SetBorderWidthAll(4);
        field.AddThemeStyleboxOverride("focus", focus);
    }
}
