using System.Linq;
using Godot;

namespace ShandalarModern;

/// <summary>A row of gamepad buttons and what they do right now. Nothing while the gamepad isn't in use.</summary>
public partial class PadHints : HBoxContainer
{
    private (JoyButton Key, string Text)[] _shown = [];

    public override void _Ready()
    {
        MouseFilter = MouseFilterEnum.Ignore;
        AddThemeConstantOverride("separation", 7);
    }

    public void Show(params (JoyButton Key, string Text)[] hints)
    {
        if (hints.SequenceEqual(_shown)) return;
        _shown = hints;
        foreach (var old in GetChildren()) { RemoveChild(old); old.QueueFree(); }
        foreach (var (key, text) in hints)
        {
            AddChild(new PadBadge { Key = key, SizeFlagsVertical = SizeFlags.ShrinkCenter });
            if (text.Length == 0) continue;
            var label = Hud.Text(18, HorizontalAlignment.Left);
            (label.Text, label.CustomMinimumSize) = (text, new(0, 26));
            AddChild(label);
            AddChild(new Control { CustomMinimumSize = new(8, 0), MouseFilter = MouseFilterEnum.Ignore });
        }
    }

    public override void _Process(double delta) => Visible = Pad.InUse;
}
