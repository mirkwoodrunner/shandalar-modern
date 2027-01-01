using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>The few creatures that rise out of their card themselves, as a model (the owner's wish).</summary>
public partial class Effects
{
    private static readonly Shader ApparitionShader = GD.Load<Shader>("res://Shaders/apparition.gdshader");

    // The model, its size, the color of its light, and how much longer than usual the duel waits: until it starts to fade.
    private static readonly Dictionary<string, (string File, float Size, string Light, float Wait)> Summons = new()
    {
        ["serra_angel"] = ("serra_angel", 1.12f, "ffeab0", 1.6f),
        ["shivan_dragon"] = ("shivan_dragon", 0.95f, "ff7a30", 1.9f),
        ["force_of_nature"] = ("force_of_nature", 1.15f, "a4d65a", 1.7f),
        ["lord_of_the_pit"] = ("lord_of_the_pit", 1.0f, "9a5cd6", 2.3f),
    };

    public static float Wait(CardView card) => Summons.TryGetValue(card.Id, out var summon) ? summon.Wait : 0;

    /// <summary>From 0 to 1 between two moments, with a soft start and end.</summary>
    private static float Between(float time, float from, float to) => Mathf.SmoothStep(from, to, time);

    /// <summary>Returns whether this card has a model.</summary>
    private bool Summon(Vector3 at, string id)
    {
        if (!Summons.TryGetValue(id, out var summon)) return false;
        var tint = new Color(summon.Light);
        // The priority puts it over the life totals, which are drawn over everything else.
        var material = new ShaderMaterial { Shader = ApparitionShader, RenderPriority = 30 }.Kept();
        material.SetShaderParameter("tint", tint);
        material.SetShaderParameter("gone", 0f);
        material.SetShaderParameter("birth", 1f);
        material.SetShaderParameter("ground", at.Y);
        // The camera looks down on the table, so it leans back to be seen from the front.
        var stand = new Node3D { Position = at, RotationDegrees = new(-48, 0, 0) };
        var body = Held.Load<PackedScene>($"res://Models/{summon.File}.glb").Instantiate<Node3D>();
        foreach (var mesh in body.FindChildren("*", "MeshInstance3D", owned: false).Cast<MeshInstance3D>()) mesh.MaterialOverride = material;
        stand.AddChild(body);
        AddChild(stand);

        Node3D Part(string name) => (Node3D)body.FindChild($"*_{name}", owned: false);
        var size = summon.Size * (at.Z < 0 ? 0.86f : 1); // On the far side there is less room, below the other hand.
        void Grow(float time, float height, float leave, float end)
        {
            var up = Between(time, 0, 0.75f);
            body.Scale = Vector3.One * size * Mathf.Lerp(0.4f, 1, up);
            var gone = Mathf.Clamp((time - leave) / (end - leave), 0, 1);
            body.Position = Vector3.Up * ((up - 1) * height + gone * 0.25f);
            material.SetShaderParameter("gone", gone);
            material.SetShaderParameter("birth", 1 - Between(time, 0.6f, 1.3f));
        }
        var (pose, length) = id switch
        {
            "serra_angel" => Angel(Part, Grow),
            "shivan_dragon" => Dragon(Part, Grow, stand),
            "lord_of_the_pit" => Demon(Part, Grow, at, material),
            _ => Giant(Part, Grow, at),
        };
        pose(0);
        stand.CreateTween().TweenMethod(Callable.From(pose), 0f, length, length);
        Remember(stand, length);
        return true;
    }

    /// <summary>Rises with folded wings, spreads them, lifts her sword to the sky and fades away.</summary>
    private (Action<float> Pose, float Length) Angel(Func<string, Node3D> part, Action<float, float, float, float> grow)
    {
        var (head, arm, sword, right, left) = (part("Head"), part("Arm_R"), part("Sword"), part("Wing_R"), part("Wing_L"));
        var hair = (MeshInstance3D)head;
        var hangs = hair.FindBlendShapeByName("HairHangs");
        var glint = false;
        return (time =>
        {
            grow(time, 1.9f, 2.05f, 3);
            var open = Between(time, 0.3f, 1) - 0.12f * Mathf.Sin(Mathf.Max(0, time - 1) * 3.5f);
            right.Rotation = new(0, -1.15f * (1 - open), 0);
            left.Rotation = new(0, 1.15f * (1 - open), 0);
            var raised = Between(time, 0.85f, 1.35f);
            arm.Rotation = new(2.1f * (1 - raised), 0, 0); // The model holds it up.
            head.Rotation = new(-0.3f * raised + 0.15f * (1 - raised), 0, 0);
            // Her long hair stays behind her back while she looks up.
            hair.SetBlendShapeValue(hangs, Mathf.Max(0, -head.Rotation.X / 0.3f));
            if (glint || time < 1.35f) return;
            glint = true;
            Flash(sword.GlobalPosition + arm.GlobalBasis.Y * 0.75f, new("fff2c8"), 1.5f, 0.45f);
        }, 3);
    }

    /// <summary>Climbs out, shakes its head left and right while it breathes fire, and fades away.</summary>
    private (Action<float> Pose, float Length) Dragon(Func<string, Node3D> part, Action<float, float, float, float> grow, Node3D stand)
    {
        var (neck, head, jaw, right, left) = (part("Neck"), part("Head"), part("Jaw"), part("Wing_R"), part("Wing_L"));
        var mouth = new Node3D { Position = new(0, -0.27f, 0.5f), Basis = Basis.LookingAt(new(0, -0.7f, 0.71f), Vector3.Up) };
        head.AddChild(mouth);
        var fire = Breath();
        var lamp = new OmniLight3D { LightColor = new("ff7a2a"), LightEnergy = 0, OmniRange = 4.5f, Position = new(0, 0, -0.9f) };
        mouth.AddChild(fire);
        mouth.AddChild(lamp);
        return (time =>
        {
            grow(time, 1.9f, 2.35f, 3.25f);
            var open = Between(time, 0.25f, 0.9f) - 0.14f * Mathf.Sin(Mathf.Max(0, time - 0.9f) * 5);
            right.Rotation = new(0, -1.1f * (1 - open), 0);
            left.Rotation = new(0, 1.1f * (1 - open), 0);
            var bite = Between(time, 0.75f, 0.95f) - Between(time, 2.2f, 2.45f);
            jaw.Rotation = new(-0.42f * (1 - bite), 0, 0); // The model has it wide open.
            var shake = Mathf.Sin((time - 0.85f) * Mathf.Tau / 0.95f) * Between(time, 0.85f, 1.05f) * (1 - Between(time, 2.1f, 2.4f));
            neck.Rotation = new(0.1f * bite, 0.32f * shake, -0.12f * shake);
            head.Rotation = new(0, 0.6f * shake, 0.1f * shake);
            var burning = time is > 0.9f and < 2.2f;
            fire.Emitting = burning;
            lamp.LightEnergy = burning ? 2 + Mathf.Sin(time * 47) * 0.5f : lamp.LightEnergy * 0.85f;
            if (burning) Heat(0.7f);
        }, 3.25f);
    }

    /// <summary>Heaves itself out, raises both fists and brings them down so hard that the table shakes, and fades away.</summary>
    private (Action<float> Pose, float Length) Giant(Func<string, Node3D> part, Action<float, float, float, float> grow, Vector3 at)
    {
        var (body, head, right, left) = (part("Body"), part("Head"), part("Arm_R"), part("Arm_L"));
        var struck = false;
        return (time =>
        {
            grow(time, 1.9f, 2.15f, 3.05f);
            var raised = Between(time, 0.6f, 1.15f) * (1 - Mathf.Pow(Mathf.Clamp((time - 1.33f) / 0.15f, 0, 1), 2));
            var down = Between(time, 1.4f, 1.48f) * (1 - 0.6f * Between(time, 1.6f, 2));
            foreach (var arm in new[] { right, left }) arm.Rotation = new(-2.3f * raised + 0.3f * down, 0, (arm == right ? -0.12f : 0.12f) * raised);
            body.Rotation = new(-0.16f * raised + 0.2f * down, 0, 0);
            head.Rotation = new(-0.3f * raised - 0.2f * down, 0, 0);
            if (struck || time < 1.48f) return;
            struck = true;
            Slam(at, Director.Big * 2, new("a4d65a"));
            Shake(0.9f);
            Sounds.Play("quake");
        }, 3.05f);
    }

    /// <summary>Rises out of smoke, spreads torn wings, throws its head back to roar, rakes its claws across and fades away.</summary>
    private (Action<float> Pose, float Length) Demon(Func<string, Node3D> part, Action<float, float, float, float> grow, Vector3 at, ShaderMaterial material)
    {
        material.SetShaderParameter("smoky", 0.85f);
        var (puffs, slashes) = (0, 0);
        var (body, head, jaw, right, left) = (part("Body"), part("Head"), part("Jaw"), part("Arm_R"), part("Arm_L"));
        var (wingRight, wingLeft) = (part("Wing_R"), part("Wing_L"));
        var roared = false;
        return (time =>
        {
            grow(time, 2.1f, 2.75f, 3.6f);
            // Smoke wells up where its lower body should be.
            for (; puffs < 30 && time > puffs * 0.1f; puffs++)
                foreach (var side in new[] { -1f, 1f })
                    Motes(at + new Vector3(side * _random.RandfRange(0.1f, 0.85f), _random.RandfRange(0.05f, 0.4f), _random.RandfRange(-0.25f, 0.3f)), Mote, Smoke,
                        new(0.17f, 0.13f, 0.21f, 0.55f), 2, 1.05f, 1.3f, 0.35f, 0.55f, 0.3f, 1.2f, 2.2f);
            var open = Between(time, 0.45f, 1.15f) - 0.08f * Mathf.Sin(Mathf.Max(0, time - 1.15f) * 3);
            wingRight.Rotation = new(0, -1.25f * (1 - open), 0);
            wingLeft.Rotation = new(0, 1.25f * (1 - open), 0);
            // The arms are crossed before the chest until it breaks them apart. Then each claw is drawn back and swept across.
            var spread = Between(time, 1.05f, 1.45f);
            foreach (var (arm, side, start) in new[] { (right, 1f, 1.95f), (left, -1f, 2.3f) })
            {
                var drawn = Between(time, start - 0.3f, start - 0.02f);
                var swept = Mathf.Pow(Mathf.Clamp((time - start) / 0.14f, 0, 1), 2);
                var back = Between(time, start + 0.35f, start + 0.65f);
                var yaw = Mathf.Lerp(Mathf.Lerp(Mathf.Lerp(0.75f - 0.95f * spread, -0.55f, drawn), 1.5f, swept), -0.2f, back);
                var pitch = Mathf.Lerp(Mathf.Lerp(Mathf.Lerp(-0.2f * spread, -0.75f, drawn), 0.5f, swept), -0.2f, back);
                arm.Rotation = new(pitch, side * yaw, 0);
            }
            if (slashes < 2 && time > (slashes == 0 ? 2.0f : 2.35f))
            {
                Slash(at + Vector3.Up * 0.75f, new(slashes == 0 ? 1 : -1, -0.6f, 0), new("b06cff"), 8);
                Sounds.Play("hit_big");
                Shake(0.3f);
                slashes++;
            }
            var roar = Between(time, 1.3f, 1.5f) - Between(time, 1.75f, 1.95f);
            var shudder = roar * Mathf.Sin(time * 38) * 0.04f;
            head.Rotation = new(0.25f * (1 - open) - 0.35f * roar, shudder, 0);
            jaw.Rotation = new(0.5f * roar, 0, 0);
            body.Rotation = new(-0.1f * roar, 0, shudder * 0.4f);
            if (roar > 0.5f) Heat(0.6f);
            if (roared || time < 1.4f) return;
            roared = true;
            Circle(at, "B", 3.6f, 1.4f);
            Flash(at + Vector3.Up * 0.9f, new("9a5cd6"), 3.8f, 0.6f);
            Shake(0.7f);
            Sounds.Play("quake");
        }, 3.6f);
    }

    /// <summary>A stream of flames along its own -Z. What has left the mouth goes on straight, so a turning head draws an arc.</summary>
    private static CpuParticles3D Breath()
    {
        var material = new ShaderMaterial { Shader = Flame, RenderPriority = 31 }.Kept(); // In front of the dragon.
        material.SetShaderParameter("tint", new Color("ff6a1c"));
        var fade = new Gradient { Offsets = [0, 0.6f, 1], Colors = [Colors.White, new(1, 1, 1, 0.8f), new(1, 1, 1, 0)] }.Kept();
        var change = new Curve { MaxValue = 4 }.Kept();
        change.AddPoint(new(0, 0.5f));
        change.AddPoint(new(1, 3.2f));
        return new()
        {
            Amount = 150, Lifetime = 0.6f, LifetimeRandomness = 0.3f, Emitting = false, LocalCoords = false,
            Mesh = new QuadMesh { Size = Vector2.One * 0.5f, Material = material }.Kept(),
            Direction = Vector3.Forward, Spread = 7, InitialVelocityMin = 5.5f, InitialVelocityMax = 7.5f, Gravity = new(0, 0.8f, 0),
            ScaleAmountMin = 0.7f, ScaleAmountMax = 1.2f, ScaleAmountCurve = change, ColorRamp = fade,
        };
    }
}
