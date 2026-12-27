using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>
/// The player divides a creature's combat damage: the creature on the left with what is left to deal, and everybody
/// who can take some beside it, each with less and more. A card itself takes all that is left. Damage to the opponent's
/// creatures starts as it is usually divided. With trample the opponent is there too, for what goes beyond lethal damage.
/// </summary>
public partial class DamagePanel : Control
{
    private sealed record Row(DamageTarget Target, string Strength, Button Card, Button Less, Button More, Label Amount, Label Fate);

    private static readonly Color Deadly = new("ff8a70"), Quiet = new("c8b48a");

    private readonly ColorRect _dim = new() { Color = new(0.03f, 0.02f, 0.04f, 0.91f) };
    private readonly Label _title = Hud.Text(44, HorizontalAlignment.Center);
    private readonly Label _how = Hud.Text(18, HorizontalAlignment.Center);
    private readonly HBoxContainer _cards = new() { Alignment = BoxContainer.AlignmentMode.Center };
    private readonly Label _left = Hud.Text(40, HorizontalAlignment.Center);
    private readonly Button _done = Hud.Action(26, new("a4481f"));
    private readonly Button _look = Hud.Action(19, new("3a3440"));
    private readonly List<Row> _rows = [];
    private readonly Dictionary<string, int> _shares = [];
    private Action<Dictionary<string, int>>? _divided;
    private int _damage;
    private bool _tramples;

    /// <summary>The panel lies over the table. False while the player looks at the table in between.</summary>
    public bool Covers => Visible && _dim.Visible;
    /// <summary>Something else lies over the duel.</summary>
    public bool Locked { get; set; }
    public int Left => _damage - _shares.Values.Sum();
    public int Share(string iid) => _shares[iid];

    public override void _Ready()
    {
        MouseFilter = MouseFilterEnum.Ignore;
        Hud.Pin(this, _dim, 0, 0, 1, 1, 0, 0, 0, 0);
        Hud.Pin(_dim, _title, 0, 0.5f, 1, 0.5f, 0, -292, 0, -232);
        Hud.Pin(_dim, _how, 0, 0.5f, 1, 0.5f, 0, -230, 0, -200);
        Hud.Pin(_dim, _cards, 0, 0.5f, 1, 0.5f, 0, -170, 0, 210);
        Hud.Pin(this, _done, 1, 1, 1, 1, -268, -118, -28, -44);
        Hud.Pin(this, _look, 1, 1, 1, 1, -268, -176, -28, -130);
        _title.Modulate = new("ffd98a");
        _how.AddThemeFontOverride("font", CardFaces.Body);
        _cards.AddThemeConstantOverride("separation", 26);
        _done.Text = "Deal damage";
        _done.Pressed += () => { if (Left > 0) return; var done = _divided; Close(); done?.Invoke(new(_shares)); };
        _look.Pressed += () => Look(_dim.Visible);
        PadBadge.On(_done, JoyButton.X);
        PadBadge.On(_look, JoyButton.Y);
        Hide();
    }

    public void Open(Waiting ask, DuelView view, Func<string, Texture2D> face, Action<Dictionary<string, int>> divided)
    {
        Close();
        CardView Find(string iid) => view.Battlefield.First(c => c.Iid == iid);
        (_damage, _divided) = (ask.Damage, divided);
        _shares.Clear();
        _tramples = ask.Recipients.Any(r => r.Player);
        var source = Find(ask.Source);
        _title.Text = $"Divide the damage of {source.Name}";

        // As large as fits beside each other.
        var wide = Math.Min(190, (GetViewportRect().Size.X - 120) / (ask.Recipients.Length + 1.3f) - 26);
        var tall = wide * 1.4f;
        var from = new VBoxContainer();
        from.AddThemeConstantOverride("separation", 10);
        // The others have a frame around them.
        var picture = new MarginContainer { CustomMinimumSize = new(wide, tall), MouseFilter = MouseFilterEnum.Ignore };
        foreach (var side in new[] { "margin_left", "margin_top", "margin_right", "margin_bottom" }) picture.AddThemeConstantOverride(side, 10);
        picture.AddChild(new TextureRect
        {
            Texture = face(source.Id), ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize, StretchMode = TextureRect.StretchModeEnum.KeepAspectCentered,
            MouseFilter = MouseFilterEnum.Ignore,
        });
        from.AddChild(picture);
        _left.CustomMinimumSize = new(0, 48);
        from.AddChild(_left);
        var leftWord = Hud.Text(17, HorizontalAlignment.Center);
        (leftWord.Text, leftWord.Modulate) = ("left to deal", Quiet);
        from.AddChild(leftWord);
        _cards.AddChild(from);
        _cards.AddChild(new Control { CustomMinimumSize = new(wide * 0.12f, 0), MouseFilter = MouseFilterEnum.Ignore });

        foreach (var target in ask.Recipients)
        {
            var card = target.Player ? null : Find(target.Iid);
            _shares[target.Iid] = ask.Start?[target.Iid] ?? 0;
            var button = Hud.Action(17, new("241d29"));
            if (card is null) Portray(button, view.Opponent, wide);
            else (button.Icon, button.ExpandIcon, button.IconAlignment, button.VerticalIconAlignment) = (face(card.Id), true, HorizontalAlignment.Center, VerticalAlignment.Center);
            (button.CustomMinimumSize, button.FocusMode) = (new(wide, tall), FocusModeEnum.All);
            button.Pressed += () => Add(target.Iid, Left);
            // Up and down would leave the card otherwise.
            button.GuiInput += e =>
            {
                var by = e.IsActionPressed("ui_up", true) ? 1 : e.IsActionPressed("ui_down", true) ? -1 : 0;
                if (by == 0) return;
                button.AcceptEvent();
                Add(target.Iid, by);
            };
            var (less, more, amount) = (Hud.Action(28, new("3a3440")), Hud.Action(28, new("3a3440")), Hud.Text(40, HorizontalAlignment.Center));
            (less.Text, more.Text) = ("-", "+");
            less.CustomMinimumSize = more.CustomMinimumSize = new(48, 48);
            amount.CustomMinimumSize = new(58, 48);
            less.Pressed += () => Add(target.Iid, -1);
            more.Pressed += () => Add(target.Iid, 1);
            var count = new HBoxContainer { Alignment = BoxContainer.AlignmentMode.Center };
            foreach (var c in new Control[] { less, amount, more }) count.AddChild(c);
            var fate = Hud.Text(17, HorizontalAlignment.Center);
            var column = new VBoxContainer();
            column.AddThemeConstantOverride("separation", 10);
            foreach (var c in new Control[] { button, count, fate }) column.AddChild(c);
            _cards.AddChild(column);
            var strength = card is null ? $"{view.Opponent.Life} life" : $"{card.Power}/{card.Toughness}{(card.Damage > 0 ? $", {card.Damage} damage" : "")}";
            _rows.Add(new(target, strength, button, less, more, amount, fate));
        }
        Show();
        Look(false);
        Tell();
    }

    /// <summary>The opponent in the place of a card: their name, and their life in a gem as on the table.</summary>
    private static void Portray(Button button, OpponentView opponent, float wide)
    {
        var name = Hud.Text(20, HorizontalAlignment.Center);
        (name.Text, name.AutowrapMode) = (opponent.Name, TextServer.AutowrapMode.WordSmart);
        Hud.Pin(button, name, 0, 0, 1, 0, 10, 14, -10, 76);
        var size = wide * 0.58f;
        var gem = new Panel { MouseFilter = MouseFilterEnum.Ignore };
        var box = Hud.Box(new("a3251c"), new("d9a94e"), (int)(size / 2), 0);
        box.SetBorderWidthAll(4);
        box.CornerDetail = 24;
        gem.AddThemeStyleboxOverride("panel", box);
        Hud.Pin(button, gem, 0.5f, 0.58f, 0.5f, 0.58f, -size / 2, -size / 2, size / 2, size / 2);
        var life = Hud.Text((int)(size * 0.48f), HorizontalAlignment.Center);
        life.Text = opponent.Life.ToString();
        Hud.Pin(gem, life, 0, 0, 1, 1, 0, 0, 0, 0);
    }

    /// <summary>Takes the panel away unanswered.</summary>
    public void Close()
    {
        Hide();
        _divided = null;
        _rows.Clear();
        _left.GetParent()?.RemoveChild(_left);
        foreach (var old in _cards.GetChildren()) { _cards.RemoveChild(old); old.QueueFree(); }
    }

    public override void _ExitTree() { if (_left.GetParent() is null) _left.QueueFree(); }

    /// <summary>The buttons for one creature.</summary>
    public (Button Card, Button Less, Button More) Buttons(string iid) => _rows.First(r => r.Target.Iid == iid) is var row ? (row.Card, row.Less, row.More) : default;

    private bool Takes(DamageTarget target) => Left > 0 && (!target.Player || Spare);
    /// <summary>Every blocker has lethal damage, so the rest may go to the opponent.</summary>
    private bool Spare => _rows.All(r => r.Target.Player || _shares[r.Target.Iid] >= r.Target.Lethal);

    private void Add(string iid, int by)
    {
        if (by > 0 && !Takes(_rows.First(r => r.Target.Iid == iid).Target)) return;
        _shares[iid] = Math.Clamp(_shares[iid] + by, 0, _shares[iid] + Left);
        // What the opponent has is no longer allowed then.
        if (!Spare) foreach (var row in _rows.Where(r => r.Target.Player)) _shares[row.Target.Iid] = 0;
        Tell();
    }

    /// <summary>Shows the table instead of the panel, or the panel again.</summary>
    private void Look(bool table)
    {
        _dim.Visible = _done.Visible = !table;
        _look.Text = table ? "Back to the damage" : "Look at the table";
    }

    private void Tell()
    {
        _left.Text = Left.ToString();
        _left.Modulate = Left > 0 ? new("ffd98a") : Quiet;
        _done.Disabled = Left > 0;
        foreach (var row in _rows)
        {
            var share = _shares[row.Target.Iid];
            var dies = share >= row.Target.Lethal;
            (row.Less.Disabled, row.More.Disabled) = (share == 0, !Takes(row.Target));
            (row.Amount.Text, row.Amount.Modulate) = (share.ToString(), dies ? Deadly : Colors.White);
            (row.Fate.Text, row.Fate.Modulate) = (row.Target.Player && !Spare ? "after the blockers" : $"{row.Strength}{(dies ? ", lethal" : "")}", dies ? Deadly : Quiet);
        }
    }

    public override void _Process(double delta)
    {
        if (!Covers) return;
        _how.Text = (Pad.InUse ? "Up and down: more or less.  A: all that is left." : "Click a card to give it all that is left.")
            + (_tramples ? "  The opponent only takes what goes beyond lethal damage." : "");
        _cards.FocusBehaviorRecursive = Locked ? FocusBehaviorRecursiveEnum.Disabled : FocusBehaviorRecursiveEnum.Inherited;
        if (!Locked && Pad.InUse && GetViewport().GuiGetFocusOwner() is null) _rows[0].Card.GrabFocus();
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        if (!Visible || Locked) return;
        var press = new[] { _done, _look }.FirstOrDefault(b => b.Visible && !b.Disabled && Pad.Pressed(@event, PadBadge.Of(b)!.Key));
        if (press is null) return;
        GetViewport().SetInputAsHandled();
        press.EmitSignal(BaseButton.SignalName.Pressed);
    }
}
