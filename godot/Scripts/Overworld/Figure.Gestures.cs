using System;
using System.Collections.Generic;
using System.Linq;
using Godot;

namespace ShandalarModern;

/// <summary>
/// What a figure does with its body while it stands in a duel. The models are made of stiff parts that turn at the
/// shoulder, the neck and so on, so a gesture is a list of parts and how far each one turns at which moment. It comes
/// on top of walking and swaying, and ends where it began.
/// </summary>
public partial class Figure
{
    public enum Gesture { Cast, Strike, Hurt, Triumph, Despair, Greet }

    /// <summary>A part, and its turn at moments from 0 to 1.</summary>
    private sealed record Turn(string Part, params (float When, Vector3 Angle)[] Keys);

    private readonly Dictionary<string, (Node3D Node, bool Driven)> _joints = [];
    private Turn[] _gesture = [];
    private float _since;
    private float _length = 1;
    private bool _stays;
    private float _spin = 0.25f;
    private float _spun;

    /// <summary>Stands in a duel: it breathes and looks around. On the map it only sways.</summary>
    public bool Alive { get; init; }

    /// <summary>The hand that casts, and the one that holds the weapon or the staff.</summary>
    private string _free = "Arm_L", _armed = "Arm_R";
    private bool _weapon, _shield;

    private Node3D? Joint(string part)
    {
        if (_joints.TryGetValue(part, out var known)) return known.Node;
        if (_body.FindChild($"*_{part}", owned: false) is not Node3D node) return null;
        _joints[part] = (node, _limbs.Any(l => l.Limb == node) || _sways.Any(s => s.Part == node) || node == _spins);
        return node;
    }

    private void FindHands()
    {
        bool Holds(string arm, params string[] things) => Joint(arm) is { } node && node.GetChildren().Any(c => things.Length == 0 || things.Any(t => c.Name.ToString().EndsWith("_" + t)));
        foreach (var arm in new[] { "Arm_R", "Arm_L" })
            if (Holds(arm, "Sword", "Spear", "Axe", "Club", "Hammer", "Trident")) (_armed, _weapon) = (arm, true);
        if (!_weapon && Holds("Arm_L") && !Holds("Arm_R")) _armed = "Arm_L";
        _free = _armed == "Arm_R" ? "Arm_L" : "Arm_R";
        _shield = Holds(_free, "Shield");
        // These two do magic with what they hold: a rune over the hand, and an orb.
        if (Who == "Summoner") (_free, _armed) = ("Arm_R", "Arm_L");
        if (Who is "Thought Invoker" or "Alt-A-Kesh") (_free, _armed) = ("Arm_L", "Arm_R");
    }

    /// <summary>Starts a gesture, in the place of any other. The last two are kept, because the duel is over.</summary>
    public void Act(Gesture gesture)
    {
        if (_stays) return;
        (_since, _stays) = (0, gesture is Gesture.Triumph or Gesture.Despair);
        (_gesture, _length) = Moves(gesture);
    }

    /// <summary>Forward and up is a negative turn around X. Outward is positive around Z for the left arm.</summary>
    private (Turn[], float) Moves(Gesture gesture)
    {
        static Vector3 V(float x, float y = 0, float z = 0) => new(x, y, z);
        float side = _free == "Arm_L" ? 1 : -1;
        switch (Who, gesture)
        {
            case ("Forest Spider", Gesture.Cast or Gesture.Strike or Gesture.Triumph):
                // Rears up on its hind legs. The front ones paw the air.
                return ([new("Head", (0.25f, V(-0.32f)), (0.6f, V(-0.28f)), (0.75f, V(0.08f))),
                    new("Leg_R1", (0.25f, V(-0.55f)), (0.4f, V(-0.35f)), (0.55f, V(-0.6f)), (0.75f, V(0))), new("Leg_L1", (0.25f, V(-0.4f)), (0.4f, V(-0.6f)), (0.55f, V(-0.35f)), (0.75f, V(0))),
                    new("Fang_R", (0.3f, V(0, 0, -0.2f)), (0.7f, V(0))), new("Fang_L", (0.3f, V(0, 0, 0.2f)), (0.7f, V(0)))], 1.3f);
            case ("Ancient Wurm", Gesture.Cast or Gesture.Strike or Gesture.Triumph):
                // Draws back, then lunges with its mouth open.
                return ([new("Neck", (0.35f, V(-0.18f)), (0.55f, V(0.26f)), (0.7f, V(0.2f))), new("Head", (0.35f, V(-0.12f)), (0.55f, V(-0.1f)), (0.7f, V(-0.1f))),
                    new("Jaw", (0.35f, V(0.1f)), (0.55f, V(0.3f)), (0.7f, V(0.25f)))], 1.4f);
            case ("Pegasus Cavalry", Gesture.Cast or Gesture.Strike or Gesture.Triumph):
                // Rears and beats its wings.
                return ([new("Whole", (0.3f, V(-0.3f)), (0.6f, V(-0.26f))), new("Leg_FR", (0.3f, V(-0.8f)), (0.6f, V(-0.5f))), new("Leg_FL", (0.3f, V(-0.5f)), (0.6f, V(-0.8f))),
                    new("Wing_R", (0.2f, V(0, 0, -0.35f)), (0.4f, V(0, 0, 0.25f)), (0.6f, V(0, 0, -0.35f))), new("Wing_L", (0.2f, V(0, 0, 0.35f)), (0.4f, V(0, 0, -0.25f)), (0.6f, V(0, 0, 0.35f))),
                    new("Head", (0.3f, V(0.2f)), (0.6f, V(0.12f)))], 1.4f);
            case ("Kiska-Ra" or "Whim" or "Mandurang" or "Dracur" or "Prismat", Gesture.Cast or Gesture.Strike or Gesture.Triumph):
                // Rears, throws its wings wide and snaps forward.
                return ([new("Whole", (0.3f, V(-0.16f)), (0.55f, V(0.07f))), new("Head", (0.3f, V(-0.3f)), (0.55f, V(0.28f)), (0.75f, V(0.18f))),
                    new("Wing_R", (0.3f, V(0, 0, -0.4f)), (0.55f, V(0, 0, 0.25f))), new("Wing_L", (0.3f, V(0, 0, 0.4f)), (0.55f, V(0, 0, -0.25f))), new("Tail", (0.3f, V(0, 0.3f)), (0.6f, V(0, -0.3f)))], 1.4f);
            case ("Arzakon", Gesture.Cast or Gesture.Triumph):
                // Both hands rise, and the crystals race.
                return ([new("Arm_R", (0.35f, V(-0.75f, 0, -0.35f)), (0.75f, V(-0.7f, 0, -0.35f))), new("Arm_L", (0.35f, V(-0.55f, 0, 0.4f)), (0.75f, V(-0.5f, 0, 0.4f))),
                    new("Head", (0.35f, V(-0.12f)), (0.75f, V(-0.12f)))], 1.7f);
            case ("Summoner", Gesture.Cast or Gesture.Triumph):
                // Her hand is up already. A little further, or the rune over it gets into her hair.
                return ([new(_free, (0.45f, V(-0.3f, 0, side * 0.3f)), (0.75f, V(-0.28f, 0, side * 0.3f))),
                    new(_armed, (0.45f, V(-0.2f)), (0.75f, V(-0.18f))), new("Head", (0.45f, V(-0.1f)), (0.75f, V(-0.08f)))], 1.3f);
            case ("Minstrel", Gesture.Cast or Gesture.Strike or Gesture.Triumph):
                // Lifts the lute and sings to the ceiling.
                return ([new("Arm_R", (0.3f, V(-0.3f)), (0.5f, V(-0.2f)), (0.75f, V(-0.3f))), new("Head", (0.3f, V(-0.2f)), (0.75f, V(-0.22f))), new("Whole", (0.3f, V(0, 0, 0.05f)), (0.6f, V(0, 0, -0.05f)), (1, V(0)))], 1.4f);
            case (_, Gesture.Cast) when _shield:
                // The shield stays in front, and the weapon points to the sky.
                return ([new(_armed, (0.45f, V(-0.9f)), (0.75f, V(-0.85f))), new(_free, (0.45f, V(-0.12f)), (0.75f, V(-0.1f))),
                    new("Head", (0.45f, V(-0.1f)), (0.75f, V(-0.08f))), new("Whole", (0.2f, V(-0.03f)), (0.45f, V(0.05f)), (0.75f, V(0.04f)))], 1.3f);
            case (_, Gesture.Cast):
                // The free hand gathers, then rises toward the table. The staff lifts a little.
                return ([new(_free, (0.2f, V(0.18f)), (0.45f, V(-0.95f, 0, side * 0.5f)), (0.75f, V(-0.88f, 0, side * 0.5f))), new(_armed, (0.45f, V(-0.16f)), (0.75f, V(-0.14f))),
                    new("Head", (0.2f, V(0.12f)), (0.45f, V(-0.1f)), (0.75f, V(-0.08f))), new("Whole", (0.2f, V(-0.03f)), (0.45f, V(0.06f)), (0.75f, V(0.05f)))], 1.3f);
            case (_, Gesture.Strike) when _weapon:
                // Raised, and down.
                return ([new(_armed, (0.4f, V(-1.15f)), (0.5f, V(-1.2f)), (0.65f, V(-0.2f)), (0.8f, V(-0.25f))), new(_free, (0.45f, V(0.2f)), (0.65f, V(-0.15f))),
                    new("Head", (0.4f, V(-0.08f)), (0.65f, V(0.1f))), new("Whole", (0.4f, V(-0.07f)), (0.65f, V(0.12f)), (0.8f, V(0.1f)))], 1.1f);
            case (_, Gesture.Strike):
                // Points the way.
                return ([new(_free, (0.3f, V(0.15f)), (0.5f, V(-0.6f, side * -0.15f)), (0.8f, V(-0.58f, side * -0.15f))), new("Head", (0.3f, V(0.05f)), (0.5f, V(0.06f))), new("Whole", (0.5f, V(0.08f)), (0.8f, V(0.07f)))], 1.1f);
            case (_, Gesture.Greet):
                // A nod. Hands can be full.
                return ([new("Head", (0.35f, V(0.22f)), (0.6f, V(0.05f))), new("Whole", (0.35f, V(0.05f)))], 0.9f);
            case (_, Gesture.Hurt):
                return ([new("Arm_R", (0.12f, V(-0.3f, 0, -0.16f)), (0.45f, V(-0.12f))), new("Arm_L", (0.12f, V(-0.3f, 0, 0.16f)), (0.45f, V(-0.12f))), new("Head", (0.12f, V(0.26f, 0.12f)), (0.5f, V(0.1f)))], 0.9f);
            case (_, Gesture.Triumph):
                return ([new(_armed, (0.6f, V(_weapon ? -1.2f : -0.35f)), (1, V(_weapon ? -1.15f : -0.32f))), new(_free, (0.6f, V(_weapon ? -0.3f : -1.05f, 0, side * 0.55f)), (1, V(_weapon ? -0.28f : -1, 0, side * 0.55f))),
                    new("Head", (0.6f, V(-0.16f)), (1, V(-0.14f)))], 1.1f);
            default:
                return ([new("Arm_R", (0.6f, V(0.14f)), (1, V(0.16f))), new("Arm_L", (0.6f, V(0.14f)), (1, V(0.16f))), new("Head", (0.5f, V(0.38f)), (1, V(0.4f)))], 0.8f);
        }
    }

    /// <summary>Where a turn stands at a moment. It begins at rest, and also ends there unless the gesture stays.</summary>
    private Vector3 At(Turn turn, float now)
    {
        var (before, from) = (0f, Vector3.Zero);
        foreach (var (when, angle) in turn.Keys)
        {
            if (now < when) return from.Lerp(angle, Mathf.SmoothStep(before, when, now));
            (before, from) = (when, angle);
        }
        return _stays || before >= 1 ? from : from.Lerp(Vector3.Zero, Mathf.SmoothStep(before, 1, now));
    }

    /// <summary>Adds the gesture and the signs of life to what <see cref="_Process"/> has set.</summary>
    private void Live(float dt)
    {
        _since += dt;
        var now = Mathf.Min(_since / _length, 1);
        foreach (var (node, driven) in _joints.Values) if (!driven) node.Rotation = Vector3.Zero;
        // Breath in the shoulders, and now and then a look to the side. Different for everybody, so nobody is in step.
        var own = Who.Length * 1.7f;
        var look = Mathf.SmoothStep(0.55f, 0.95f, Mathf.Sin(_time * 0.37f + own)) - Mathf.SmoothStep(0.55f, 0.95f, Mathf.Sin(_time * 0.29f + own * 2));
        var breath = Mathf.Sin(_time * 1.5f + own);
        Add("Head", new(breath * 0.018f, look * 0.3f, 0));
        if (!Who.StartsWith("Forest")) { Add("Arm_R", new(breath * 0.022f, 0, breath * -0.012f)); Add("Arm_L", new(breath * -0.022f, 0, breath * 0.012f)); }
        foreach (var turn in _gesture) Add(turn.Part, At(turn, now));
        if (Who is "Reef Dancer" or "Minstrel" && Joint("Arm_R") is { } right && Joint("Arm_L") is { } left)
        {
            // Both hands hold the trident, or the lute. As long as the arms turn as one, neither lets go.
            var (a, b) = (right.Rotation.X, left.Rotation.X);
            right.Rotation = left.Rotation = new(Mathf.Abs(a) > Mathf.Abs(b) ? a : b, 0, 0);
        }
        var racing = _gesture.Length > 0 && now < 1 && Who == "Arzakon" ? 2.2f : 0.25f;
        _spin = Mathf.MoveToward(_spin, racing, dt * 5);
        if (now >= 1 && !_stays) _gesture = [];

        void Add(string part, Vector3 turn)
        {
            if (part == "Whole") _body.Rotation += turn;
            else if (Joint(part) is { } node) node.Rotation += turn;
        }
    }
}
