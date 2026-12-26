using System;
using System.Collections.Generic;
using System.Linq;
using Godot;

namespace ShandalarModern;

/// <summary>
/// A row of colors above a list of decks. One is always chosen, and the list shows only its decks. The last one is for decks without a color or with several.
/// </summary>
public partial class ColorTabs : HBoxContainer
{
    private const string Signs = "WUBRGC";
    private readonly Dictionary<char, Button> _tabs = [];
    private char _shown = 'W';

    public event Action? Changed;

    public static char TabOf(string color) => color.Length == 1 ? color[0] : 'C';
    /// <summary>What a deck's button looks like. The names on it are light, so the color is dark.</summary>
    public static Color Shade(string color) => color.Length > 1 ? new("7d6426") : CardFaces.Tint(color).Darkened(0.35f);

    public Button Tab(char sign) => _tabs[sign];
    /// <summary>Whether something of this color is on show. What has none always is.</summary>
    public bool Shows(string? color) => !Visible || color is null || TabOf(color) == _shown;

    /// <summary>Shows this color, or hides the row for null.</summary>
    public void Open(string? color)
    {
        Visible = color is not null;
        if (color is not null) Mark(TabOf(color));
    }

    /// <summary>How many buttons the fullest color has.</summary>
    public static int Most(IEnumerable<string?> colors) => colors.OfType<string>().GroupBy(TabOf).Select(g => g.Count()).DefaultIfEmpty(0).Max();

    public override void _Ready()
    {
        Alignment = AlignmentMode.Center;
        AddThemeConstantOverride("separation", 10);
        foreach (var tab in Signs)
        {
            var button = Hud.Action(16, new("241d29"));
            (button.FocusMode, button.CustomMinimumSize, button.ToggleMode) = (FocusModeEnum.All, new(64, 46), true);
            var sign = CardFaces.ManaRow(() => tab.ToString(), 14);
            sign.Position = new(15.2f, 6.2f);
            button.AddChild(sign);
            button.Pressed += () => Take(tab);
            _tabs[tab] = button;
            AddChild(button);
        }
        PadBadge.On(_tabs[Signs[0]], JoyButton.LeftShoulder);
        PadBadge.On(_tabs[Signs[^1]], JoyButton.RightShoulder);
        Hide();
    }

    /// <summary>Handles the shoulder buttons of the gamepad. True if this was one.</summary>
    public bool Press(InputEvent @event)
    {
        var by = Pad.Pressed(@event, JoyButton.RightShoulder) ? 1 : Pad.Pressed(@event, JoyButton.LeftShoulder) ? -1 : 0;
        if (!Visible || by == 0) return false;
        Take(Signs[(Signs.IndexOf(_shown) + by + Signs.Length) % Signs.Length]);
        return true;
    }

    private void Take(char tab)
    {
        Mark(tab);
        Changed?.Invoke();
    }

    private void Mark(char tab)
    {
        _shown = tab;
        foreach (var (sign, button) in _tabs) button.SetPressedNoSignal(sign == tab);
    }
}
