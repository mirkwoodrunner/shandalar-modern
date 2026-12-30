using System;
using System.Linq;
using Godot;

namespace ShandalarModern;

/// <summary>
/// The gamepad: whether it is what the player is using right now, and the directions it is pushed in. The
/// mouse, the keyboard and the pad always all work. This only decides what is shown and what points.
/// </summary>
public partial class Pad : Node
{
    /// <summary>Input actions of the pad alone. The left stick and the D-pad do the same.</summary>
    private static readonly StringName Left = "pad_left", Right = "pad_right", Up = "pad_up", Down = "pad_down";
    private static readonly StringName Closer = "pad_closer", Further = "pad_further";
    // A resting stick is never quite still, and neither is a mouse on a shaking table.
    private const float StickNoise = 0.4f;
    private const float MouseNoise = 3;
    private const double FirstRepeat = 0.32, NextRepeat = 0.11;

    private static Vector2I _held;
    private static double _wait;

    /// <summary>The pad was used last, not the mouse or the keyboard.</summary>
    public static bool InUse { get; private set; } = OS.HasFeature("steamdeck");

    public override void _Ready()
    {
        Bind(Left, 0.5f, Button(JoyButton.DpadLeft), Axis(JoyAxis.LeftX, -1));
        Bind(Right, 0.5f, Button(JoyButton.DpadRight), Axis(JoyAxis.LeftX, 1));
        Bind(Up, 0.5f, Button(JoyButton.DpadUp), Axis(JoyAxis.LeftY, -1));
        Bind(Down, 0.5f, Button(JoyButton.DpadDown), Axis(JoyAxis.LeftY, 1));
        Bind(Closer, 0.25f, Axis(JoyAxis.TriggerRight, 1), Axis(JoyAxis.RightY, -1));
        Bind(Further, 0.25f, Axis(JoyAxis.TriggerLeft, 1), Axis(JoyAxis.RightY, 1));
        // Godot moves between buttons with the pad, but leaves it to the game to say what presses them.
        foreach (var (action, button) in new[] { ("ui_accept", JoyButton.A), ("ui_cancel", JoyButton.B) })
            if (Button(button) is var press && !InputMap.ActionHasEvent(action, press)) InputMap.ActionAddEvent(action, press);
        // The window hears everything, also what a node further down keeps to itself.
        GetWindow().WindowInput += Notice;
    }

    public override void _ExitTree()
    {
        GetWindow().WindowInput -= Notice;
        Input.MouseMode = Input.MouseModeEnum.Visible;
    }

    private static void Bind(StringName action, float deadzone, params InputEvent[] events)
    {
        if (InputMap.HasAction(action)) return;
        InputMap.AddAction(action, deadzone);
        foreach (var one in events) InputMap.ActionAddEvent(action, one);
    }

    private static InputEvent Button(JoyButton button) => new InputEventJoypadButton { ButtonIndex = button, Device = -1 }.Kept();
    private static InputEvent Axis(JoyAxis axis, float way) => new InputEventJoypadMotion { Axis = axis, AxisValue = way, Device = -1 }.Kept();

    private static void Notice(InputEvent @event)
    {
        var use = @event switch
        {
            InputEventJoypadButton => true,
            InputEventJoypadMotion stick => Mathf.Abs(stick.AxisValue) > StickNoise || InUse,
            InputEventMouseMotion mouse => InUse && mouse.Relative.Length() <= MouseNoise,
            InputEventMouseButton or InputEventKey => false,
            _ => InUse,
        };
        if (use == InUse) return;
        InUse = use;
        Input.MouseMode = use ? Input.MouseModeEnum.Hidden : Input.MouseModeEnum.Visible;
    }

    /// <summary>How hard the pad is pushed in which direction.</summary>
    public static Vector2 Push => Input.GetVector(Left, Right, Up, Down);

    /// <summary>One step in a direction, or none. Holding the direction repeats it. Call this every frame.</summary>
    public static Vector2I Step(double delta)
    {
        var push = Push;
        var way = push == Vector2.Zero ? Vector2I.Zero
            : Mathf.Abs(push.X) >= Mathf.Abs(push.Y) ? new(Math.Sign(push.X), 0) : new(0, Math.Sign(push.Y));
        if (way != _held) (_held, _wait) = (way, FirstRepeat);
        else if ((_wait -= delta) > 0) return Vector2I.Zero;
        else _wait = NextRepeat;
        return way;
    }

    /// <summary>How hard the player zooms in, below zero for out.</summary>
    public static float Zoom => Input.GetAxis(Further, Closer);

    /// <summary>The right trigger is down. In a duel, that keeps priority for what is played.</summary>
    public static bool Holding => Input.GetConnectedJoypads().Any(pad => Input.GetJoyAxis(pad, JoyAxis.TriggerRight) > 0.5f);

    /// <summary>Whether this is a press of a button on the pad.</summary>
    public static bool Pressed(InputEvent @event, JoyButton button) => @event is InputEventJoypadButton { Pressed: true } press && press.ButtonIndex == button;
}
