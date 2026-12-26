using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// The window of a town, drawn over its square instead of in a box: the name and its story in a corner, a sign on every
/// building, and what the keeper there says at the bottom. The buttons are the same as in any other window.
/// </summary>
public partial class WindowPanel
{
    private readonly Control _town = new() { MouseFilter = MouseFilterEnum.Stop, Visible = false };
    private readonly VBoxContainer _head = new() { MouseFilter = MouseFilterEnum.Ignore };
    private readonly Label _name = Hud.Text(32, HorizontalAlignment.Left);
    private readonly VBoxContainer _story = new() { MouseFilter = MouseFilterEnum.Ignore };
    private readonly HBoxContainer _ways = new() { Alignment = BoxContainer.AlignmentMode.Center, MouseFilter = MouseFilterEnum.Ignore };
    private readonly PanelContainer _speech = new() { MouseFilter = MouseFilterEnum.Ignore, Visible = false };
    private readonly Label _said = Line("");
    private readonly List<(string Id, Button Button)> _signs = [];
    private WindowChoice? _heard;
    private TownSquare? _square;
    private string? _visited;

    /// <summary>The town the player is in, if it is on show.</summary>
    public TownSquare? Square { get => _square; set => (_square, _visited) = (value, null); }

    private void BuildTown()
    {
        Hud.Pin(this, _town, 0, 0, 1, 1, 0, 0, 0, 0);
        var back = new PanelContainer { MouseFilter = MouseFilterEnum.Ignore };
        back.AddThemeStyleboxOverride("panel", Hud.Box(new("17121ab8"), new("c3944780"), 12, 14));
        Hud.Pin(_town, back, 0, 0, 0, 0, 20, 16, 660, 60);
        back.AddChild(_head);
        _name.AddThemeColorOverride("font_color", new("ffe2a8"));
        _head.AddThemeConstantOverride("separation", 2);
        _story.AddThemeConstantOverride("separation", 2);
        _head.AddChild(_name);
        _head.AddChild(_story);
        Hud.Pin(_town, _speech, 0.5f, 1, 0.5f, 1, -300, -140, 300, -92);
        _speech.AddThemeStyleboxOverride("panel", Hud.Box(new("17121ae6"), new("c39447"), 10, 12));
        _speech.AddChild(_said);
        _speech.GrowVertical = GrowDirection.Begin;
        Hud.Pin(_town, _ways, 0.5f, 1, 0.5f, 1, -400, -78, 400, -24);
        _ways.AddThemeConstantOverride("separation", 14);
        // The buildings can be picked as well as their signs.
        _town.GuiInput += @event =>
        {
            if (Open is null || Square is null || @event is not InputEventMouse mouse) return;
            var choice = Square.Under(mouse.Position) is { } service ? Open.Choices.FirstOrDefault(c => c.Keeper?.Service == service) : null;
            _town.MouseDefaultCursorShape = choice is null ? CursorShape.Arrow : CursorShape.PointingHand;
            if (choice is null) return;
            if (Find(choice.Id) is { Disabled: false } button)
            {
                if (!button.HasFocus()) button.GrabFocus();
                if (@event is InputEventMouseButton { Pressed: true, ButtonIndex: MouseButton.Left }) button.EmitSignal(BaseButton.SignalName.Pressed);
            }
            else Hear(choice);
        };
    }

    /// <summary>Whether this window is drawn on the square.</summary>
    private bool Outside(MapWindow window) => Square is not null && window.Town is not null && window.Kind is "town" or "conquered";

    private void ShowTown(MapWindow window)
    {
        foreach (var part in new Node[] { _story, _ways }) Empty(part);
        foreach (var (_, button) in _signs) { _town.RemoveChild(button); button.QueueFree(); }
        _signs.Clear();
        _name.Text = window.Title;
        foreach (var text in window.Lines)
        {
            var line = Line(text);
            line.HorizontalAlignment = HorizontalAlignment.Left;
            line.AddThemeFontSizeOverride("font_size", 18);
            _story.AddChild(line);
        }
        foreach (var choice in window.Choices)
        {
            var button = Offer(choice);
            button.FocusEntered += () => Hear(choice);
            button.Pressed += () => _visited = choice.Id;
            button.MouseEntered += () => { if (button.Disabled) Hear(choice); else button.GrabFocus(); };
            if (choice.Keeper is null) { _ways.AddChild(button); continue; }
            // The inn's also says that somebody waits there.
            button.Text = choice.Label.Replace(", ", "\n");
            button.CustomMinimumSize = new(130, 0);
            button.AddThemeFontSizeOverride("font_size", 18);
            _town.AddChild(button);
            _signs.Add((choice.Id, button));
        }
        Hear(null);
        PlaceSigns();
        Connect();
        _town.Show();
        _box.Hide();
    }

    /// <summary>What the keeper of this building says.</summary>
    private void Hear(WindowChoice? choice)
    {
        if (_heard == choice && choice is not null) return;
        _heard = choice;
        Square?.Look(choice?.Id);
        _speech.Visible = choice?.Keeper is not null;
        if (choice?.Keeper is { } keeper) _said.Text = $"{keeper.Who}\n\"{keeper.Says}\"";
    }

    /// <summary>The signs hang over their buildings, wherever the camera is.</summary>
    private void PlaceSigns()
    {
        var room = GetViewportRect().Size;
        var below = new Dictionary<Vector2, float>();
        foreach (var (id, button) in _signs)
        {
            if (Square?.Sign(id) is not { } spot) continue;
            // On the way back from a keeper they would all crowd at the edge.
            button.Modulate = new(1, 1, 1, Square.Overview);
            button.ResetSize();
            // Two signs on one building hang under each other.
            var drop = below.GetValueOrDefault(spot);
            below[spot] = drop + button.Size.Y + 6;
            button.Position = new(Mathf.Clamp(spot.X - button.Size.X / 2, 16, room.X - button.Size.X - 16), Mathf.Clamp(spot.Y - button.Size.Y / 2 + drop, 112, room.Y - 220));
        }
    }

    /// <summary>How the D-pad gets from sign to sign: to the sides from building to building, and down to the way out.</summary>
    private void Connect()
    {
        var columns = _signs.Where(s => !s.Button.Disabled).GroupBy(s => TownSquare.Along(s.Id)).OrderBy(g => g.Key).Select(g => g.Select(s => s.Button).ToArray()).ToArray();
        var ways = _ways.GetChildren().Cast<Button>().Where(b => !b.Disabled).ToArray();
        for (var i = 0; i < columns.Length; i++)
        {
            for (var k = 0; k < columns[i].Length; k++)
            {
                var button = columns[i][k];
                button.FocusNeighborLeft = button.GetPathTo(columns[Math.Max(0, i - 1)][0]);
                button.FocusNeighborRight = button.GetPathTo(columns[Math.Min(columns.Length - 1, i + 1)][0]);
                button.FocusNeighborTop = button.GetPathTo(columns[i][Math.Max(0, k - 1)]);
                button.FocusNeighborBottom = button.GetPathTo(k + 1 < columns[i].Length ? columns[i][k + 1] : ways[^1]);
            }
        }
        if (columns.Length == 0) return;
        foreach (var way in ways) way.FocusNeighborTop = way.GetPathTo(columns[columns.Length / 2][0]);
    }
}
