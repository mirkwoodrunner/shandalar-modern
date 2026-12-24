using Godot;

namespace ShandalarModern;

/// <summary>The line around what the gamepad points at.</summary>
public partial class PadCursor : Control
{
    private Vector2[] _around = [];

    public override void _Ready() => MouseFilter = MouseFilterEnum.Ignore;

    /// <param name="around">The corners on the screen. None hides the line.</param>
    public void Show(Vector2[] around)
    {
        if (around.Length == 0 && _around.Length == 0) return;
        _around = around;
        QueueRedraw();
    }

    public override void _Draw()
    {
        if (_around.Length == 0) return;
        Vector2[] line = [.. _around, _around[0], _around[1]]; // One more, so the last corner is closed too.
        DrawPolyline(line, new(0, 0, 0, 0.6f), 9, true);
        DrawPolyline(line, new("fff0c0"), 4, true);
    }
}
