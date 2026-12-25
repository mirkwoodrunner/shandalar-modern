using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// The row above a window's cards: search, colors, order, and which pile. A gamepad gets letters to search with.
/// </summary>
public partial class CardBar : VBoxContainer
{
    private static readonly string[] Orders = ["By cost", "By name", "By type"];
    private static readonly (string? Pile, string Text)[] Piles = [(null, "All cards"), ("deck", "Deck"), ("collection", "Collection")];

    private readonly LineEdit _text = new() { PlaceholderText = "Search", ClearButtonEnabled = true, SizeFlagsHorizontal = SizeFlags.ExpandFill, CustomMinimumSize = new(0, 46), MaxLength = 30 };
    private readonly Dictionary<char, Button> _colors = [];
    private readonly Button _order = Small(136);
    private readonly Button _pile = Small(136);
    private LetterPad _letters = null!;
    private int _shown;

    public CardSearch Search { get; private set; } = new();
    /// <summary>The player wants to see other cards, or the same in another order.</summary>
    public event Action? Changed;
    /// <summary>The letters were just closed.</summary>
    public event Action? Typed;
    /// <summary>The letters are open.</summary>
    public bool Typing => _letters.Wanted && Pad.InUse;
    /// <summary>One of its buttons, by what it says, or a color by its letter.</summary>
    public Button? Find(string text) => _letters.GetChildren().Concat([_order, _pile]).Cast<Button>().FirstOrDefault(b => b.IsVisibleInTree() && b.Text == text)
        ?? (text.Length == 1 ? _colors.GetValueOrDefault(text[0]) : null);
    public LineEdit Field => _text;
    /// <summary>There is a deck and a collection to choose between.</summary>
    public bool Piled { set => _pile.Visible = value; }

    public override void _Ready()
    {
        AddThemeConstantOverride("separation", 12);
        var row = new HBoxContainer();
        row.AddThemeConstantOverride("separation", 8);
        LetterPad.Style(_text);
        _text.TextChanged += text => Take(Search with { Text = text });
        _text.GuiInput += Touched;
        _text.AddChild(new PadBadge { Key = JoyButton.Y, Position = new(-14, -14) });
        row.AddChild(_text);
        foreach (var color in "WUBRGC")
        {
            var button = Small(46);
            button.ToggleMode = true;
            var sign = CardFaces.ManaRow(() => color.ToString(), 14);
            sign.Position = new(6.2f, 6.2f);
            button.AddChild(sign);
            button.Toggled += _ => Take(Search with { Colors = string.Concat(_colors.Where(c => c.Value.ButtonPressed).Select(c => c.Key)) });
            _colors[color] = button;
            row.AddChild(button);
        }
        _order.Pressed += NextOrder;
        PadBadge.On(_order, JoyButton.X);
        row.AddChild(_order);
        _pile.Pressed += () => NextPile(1);
        PadBadge.On(_pile, JoyButton.RightShoulder);
        row.AddChild(_pile);
        AddChild(row);

        _letters = new() { Field = _text, SizeFlagsHorizontal = SizeFlags.ShrinkCenter, Last = ("Done", StopTyping) };
        AddChild(_letters);
        Tell();
    }

    /// <summary>Shows every card again. The order stays as the player likes it.</summary>
    public void Reset()
    {
        _letters.Wanted = false;
        _text.Text = "";
        foreach (var button in _colors.Values) button.SetPressedNoSignal(false);
        _shown = 0;
        Search = new() { Order = Search.Order };
        Tell();
    }

    /// <summary>Handles the buttons that are named on the bar. True if this was one.</summary>
    public bool Press(InputEvent @event)
    {
        if (Typing && @event.IsActionPressed("ui_cancel")) StopTyping();
        else if (Pad.Pressed(@event, JoyButton.Y)) { if (Typing) StopTyping(); else Type(); }
        else if (Pad.Pressed(@event, JoyButton.X)) NextOrder();
        else if (_pile.Visible && Pad.Pressed(@event, JoyButton.RightShoulder)) NextPile(1);
        else if (_pile.Visible && Pad.Pressed(@event, JoyButton.LeftShoulder)) NextPile(-1);
        else return false;
        return true;
    }

    private void Touched(InputEvent @event)
    {
        // A gamepad can't type.
        if (!Pad.Pressed(@event, JoyButton.A)) return;
        _text.AcceptEvent();
        Type();
    }

    private void Type()
    {
        _letters.Wanted = true;
        _text.GrabFocus();
    }

    private void StopTyping()
    {
        _letters.Wanted = false;
        Typed?.Invoke();
    }

    private void NextOrder() => Take(Search with { Order = (CardOrder)(((int)Search.Order + 1) % Orders.Length) });

    private void NextPile(int by)
    {
        _shown = (_shown + by + Piles.Length) % Piles.Length;
        Take(Search with { Pile = Piles[_shown].Pile });
    }

    private void Take(CardSearch search)
    {
        Search = search;
        Tell();
        Changed?.Invoke();
    }

    private void Tell()
    {
        (_order.Text, _pile.Text) = (Orders[(int)Search.Order], Piles[_shown].Text);
        foreach (var (color, button) in _colors)
            button.Modulate = Search.Colors.Length == 0 || Search.Colors.Contains(color) ? Colors.White : new(1, 1, 1, 0.45f);
    }

    private static Button Small(int wide)
    {
        var button = Hud.Action(16, new("241d29"));
        (button.FocusMode, button.CustomMinimumSize) = (FocusModeEnum.All, new(wide, 46));
        return button;
    }
}
