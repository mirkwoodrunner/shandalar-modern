using System.Linq;
using Godot;

namespace ShandalarModern;

/// <summary>The sign of a gamepad button, with the Steam Deck's names. It only shows while the gamepad is in use.</summary>
public partial class PadBadge : Control
{
    private const float Radius = 13;
    private JoyButton _key;

    public JoyButton Key { get => _key; set { if (_key == value) return; _key = value; QueueRedraw(); } }

    private static string Sign(JoyButton key) => key switch
    {
        JoyButton.LeftShoulder => "L1",
        JoyButton.RightShoulder => "R1",
        JoyButton.RightStick => "R3",
        _ => key.ToString(),
    };

    /// <summary>Puts a sign on the corner of a button, or changes the one it has. Null takes it away.</summary>
    public static void On(Button button, JoyButton? key)
    {
        var badge = Of(button);
        if (key is null) { badge?.Free(); return; }
        if (badge is null) button.AddChild(badge = new() { Position = new(-14, -14) });
        badge.Key = key.Value;
    }

    public static PadBadge? Of(Button button) => button.GetChildren().OfType<PadBadge>().FirstOrDefault();

    public override void _Ready()
    {
        CustomMinimumSize = Size = Vector2.One * Radius * 2;
        MouseFilter = MouseFilterEnum.Ignore;
        Visible = Pad.InUse;
    }

    public override void _Draw()
    {
        var centre = Vector2.One * Radius;
        DrawCircle(centre, Radius, new("0f0c12"));
        DrawArc(centre, Radius - 1, 0, Mathf.Tau, 28, new("ffd98a"), 1.8f, true);
        if (_key == JoyButton.Start)
        {
            for (var i = -1; i <= 1; i++) DrawRect(new(centre + new Vector2(-5.5f, i * 4 - 1), new(11, 2)), new("fff0d0"));
            return;
        }
        if (_key == JoyButton.Back)
        {
            // The View button of the Steam Deck: one window in front of another.
            DrawRect(new(centre + new Vector2(-6.5f, -5.5f), new(9, 7)), new("fff0d0"), false, 1.6f);
            DrawRect(new(centre + new Vector2(-2.5f, -1.5f), new(9, 7)), new("fff0d0"));
            return;
        }
        var (text, size) = (Sign(_key), Sign(_key).Length > 1 ? 12 : 16);
        var wide = CardFaces.BodyBold.GetStringSize(text, HorizontalAlignment.Left, -1, size).X;
        DrawString(CardFaces.BodyBold, centre + new Vector2(-wide / 2, size * 0.32f), text, HorizontalAlignment.Left, -1, size, new("fff0d0"));
    }

    // It has to run while hidden, to see when the pad is picked up.
    public override void _Process(double delta) => Visible = Pad.InUse;
}
