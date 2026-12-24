using System;
using System.Linq;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>What makes each kind of magic look like itself, and what fights leave behind.</summary>
public partial class Effects
{
    private static readonly Shader Mote = GD.Load<Shader>("res://Shaders/mote.gdshader");
    private static readonly Shader Flame = GD.Load<Shader>("res://Shaders/flame.gdshader");
    private static readonly Shader RuneShader = GD.Load<Shader>("res://Shaders/rune.gdshader");
    private static readonly Shader SlashShader = GD.Load<Shader>("res://Shaders/slash.gdshader");
    private static readonly Shader ScorchShader = GD.Load<Shader>("res://Shaders/scorch.gdshader");
    private const int Leaf = 0, Smoke = 1, Splinter = 2, Feather = 3;

    private readonly Vector4[] _waves = new Vector4[4];
    private readonly Color[] _waveColors = new Color[4];
    private int _nextWave;

    /// <summary>The color of a card's magic: one of WUBRG, nothing for artifacts, or "M" for more than one.</summary>
    public static string KindOf(CardView card)
    {
        if (!card.Land) return card.Color.Length > 1 ? "M" : card.Color;
        var lands = new[] { ("Mountain", "R"), ("Plains", "W"), ("Island", "U"), ("Swamp", "B"), ("Forest", "G") }.Where(l => card.Subtype.Contains(l.Item1)).ToList();
        return lands.Count switch { 0 => "", 1 => lands[0].Item2, _ => "M" };
    }

    public static Color LightOf(string kind) => kind switch
    {
        "W" => new("ffeab0"),
        "U" => new("5ab4ff"),
        "B" => new("a45be0"),
        "R" => new("ff6a24"),
        "G" => new("74dc55"),
        "" => new("d9bd8c"),
        _ => new("ffcf5a"),
    };

    // -- Building blocks ------------------------------------------------------------------------------------------

    /// <summary>Particles with a shape of their own. They swirl around the spot and rise, or fall if lift is negative.</summary>
    private void Motes(Vector3 at, Shader shader, int shape, Color color, int count, float size, float seconds, float speed, float lift, float room, float swirl = 0, float grow = 0.5f)
    {
        var material = new ShaderMaterial { Shader = shader }.Kept();
        material.SetShaderParameter("tint", color);
        if (shader == Mote) material.SetShaderParameter("shape", shape);
        var fade = new Gradient { Offsets = [0, 0.55f, 1], Colors = [Colors.White, new(1, 1, 1, 0.85f), new(1, 1, 1, 0)] }.Kept();
        var change = new Curve { MaxValue = 3 }.Kept();
        change.AddPoint(new(0, 1));
        change.AddPoint(new(1, grow));
        var motes = new CpuParticles3D
        {
            Amount = count, OneShot = true, Explosiveness = 0.75f, Lifetime = seconds, LifetimeRandomness = 0.45f, Position = at,
            Mesh = new QuadMesh { Size = Vector2.One * size, Material = material }.Kept(),
            EmissionShape = CpuParticles3D.EmissionShapeEnum.Box, EmissionBoxExtents = new(room, 0.08f, room * 0.7f),
            Direction = Vector3.Up, Spread = 80, InitialVelocityMin = speed * 0.4f, InitialVelocityMax = speed, Gravity = new(0, lift, 0),
            TangentialAccelMin = swirl * 0.5f, TangentialAccelMax = swirl, DampingMin = 0.6f, DampingMax = 1.6f,
            ScaleAmountMin = 0.6f, ScaleAmountMax = 1.25f, ScaleAmountCurve = change, ColorRamp = fade,
        };
        AddChild(motes);
        motes.Emitting = true;
        Remember(motes, seconds * 1.6);
    }

    /// <summary>Light that runs outwards through the joints of the table.</summary>
    public void Wave(Vector3 at, Color color, float strength)
    {
        _waves[_nextWave] = new(at.X, at.Z, 0.2f, strength);
        _waveColors[_nextWave] = color;
        _nextWave = (_nextWave + 1) % _waves.Length;
    }

    private void MoveWaves(float dt)
    {
        for (var i = 0; i < _waves.Length; i++)
        {
            _waves[i].Z += dt * 11;
            _waves[i].W *= Mathf.Exp(-dt * 2.4f);
            if (_waves[i].W < 0.02f) _waves[i].W = 0;
        }
        _table.SetShaderParameter("waves", _waves);
        _table.SetShaderParameter("wave_colors", _waveColors);
    }

    private static MeshInstance3D Rune(string kind, float size, out ShaderMaterial material)
    {
        material = new ShaderMaterial { Shader = RuneShader }.Kept();
        material.SetShaderParameter("tint", new Color(LightOf(kind), 0.75f));
        material.SetShaderParameter("sides", kind switch { "W" => 8f, "U" => 4f, "B" => 5f, "R" => 3f, "G" => 6f, "" => 4f, _ => 7f });
        material.SetShaderParameter("drawn", 0f);
        return new() { Mesh = new QuadMesh { Size = Vector2.One * size, Material = material }.Kept(), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off };
    }

    /// <summary>A magic circle writes itself on the table and goes out again.</summary>
    public void Circle(Vector3 at, string kind, float size, float seconds)
    {
        var rune = Rune(kind, size, out var material);
        (rune.Position, rune.RotationDegrees) = (at with { Y = 0.045f }, new(-90, 0, 0));
        AddChild(rune);
        var tween = rune.CreateTween();
        tween.TweenProperty(material, "shader_parameter/drawn", 1f, 0.3);
        tween.TweenInterval(Mathf.Max(0, seconds - 0.7f));
        tween.TweenProperty(material, "shader_parameter/tint", new Color(LightOf(kind), 0), 0.4);
        tween.TweenCallback(Callable.From(rune.QueueFree));
    }

    /// <summary>A magic circle behind a spell for as long as it waits to resolve. <see cref="Unseal"/> ends it.</summary>
    public void Seal(CardNode card, string kind)
    {
        Unseal(card);
        var rune = Rune(kind, 2.15f, out var material);
        // Far enough behind that the card can lean without cutting through it.
        (rune.Name, rune.Position) = ("Seal", new(0, 0, -0.3f));
        card.AddChild(rune);
        rune.CreateTween().TweenProperty(material, "shader_parameter/drawn", 1f, 0.4);
        Motes(card.Centre, Spark, 0, LightOf(kind), 14, 0.09f, 0.6f, 1.2f, 1, 0.5f);
    }

    public void Unseal(CardNode card)
    {
        if (card.GetNodeOrNull<MeshInstance3D>("Seal") is not { } rune) return;
        rune.Name = "Gone";
        var tween = rune.CreateTween().SetParallel();
        tween.TweenProperty(rune, "scale", Vector3.One * 1.35f, 0.22).SetEase(Tween.EaseType.Out);
        tween.TweenProperty(((QuadMesh)rune.Mesh).Material, "shader_parameter/tint", new Color(0, 0, 0, 0), 0.22);
        tween.Chain().TweenCallback(Callable.From(rune.QueueFree));
    }

    // -- What each color does ----------------------------------------------------------------------------------------

    /// <summary>Fire for red, leaves for green, water for blue, smoke for black, feathers for white, metal for artifacts.</summary>
    /// <param name="size">1 is a creature of ordinary size.</param>
    public void Bloom(Vector3 at, string kind, float size)
    {
        var color = LightOf(kind);
        int Some(float count) => Mathf.Max(3, Mathf.RoundToInt(count * Mathf.Min(size, 2.2f)));
        var room = 0.45f * size;
        switch (kind)
        {
            case "R":
                Motes(at, Flame, 0, color, Some(11), 0.55f + size * 0.2f, 0.55f, 0.6f, 1.4f, room);
                Burst(at, new("ffa040"), Some(14), 2.4f, 0.07f, 0.9f, 1.6f);
                break;
            case "G":
                Motes(at, Mote, Leaf, new("5fae3c"), Some(15), 0.26f, 1.1f, 2.6f, -0.9f, room, 5);
                Burst(at, color, Some(9), 1.4f, 0.09f, 0.9f, 1.2f);
                break;
            case "U":
                for (var i = 0; i < 3; i++) Later(i * 0.09f, () => Ring(at, color, (1.8f + i * 0.5f) * (0.6f + size * 0.5f), 0.5f));
                Burst(at, new("a8dcff"), Some(20), 3.4f, 0.075f, 0.6f, -8);
                break;
            case "B":
                Motes(at, Mote, Smoke, new(0.045f, 0.025f, 0.07f, 0.85f), Some(9), 0.75f + size * 0.25f, 1, 0.9f, 0.5f, room, 1.5f, 1.8f);
                Burst(at, color, Some(12), 1.5f, 0.08f, 0.9f, 1.1f);
                break;
            case "W":
                Motes(at, Mote, Feather, new("fff6e0"), Some(8), 0.27f, 1.3f, 2.3f, -1.2f, room, 2);
                Rays(at, color, size);
                break;
            case "":
                Motes(at, Mote, Splinter, new("c9b08a"), Some(8), 0.17f, 0.6f, 3.4f, -7, room);
                Burst(at, new("ffd9a0"), Some(14), 3.6f, 0.06f, 0.35f, -4);
                break;
            default:
                Ring(at, color, 2.4f * size, 0.6f);
                Burst(at, color, Some(26), 2.4f, 0.09f, 1, 1.5f);
                break;
        }
    }

    private void Later(float seconds, Action act)
    {
        if (seconds <= 0) act();
        else GetTree().CreateTimer(seconds).Timeout += () => { if (IsInstanceValid(this) && IsInsideTree()) act(); };
    }

    /// <summary>A fan of thin beams that opens and fades.</summary>
    private void Rays(Vector3 at, Color color, float size)
    {
        for (var i = 0; i < 5; i++)
        {
            var material = Light(new(color, 0.55f), billboard: false);
            var tall = (1.8f + _random.Randf() * 1.2f) * (0.7f + size * 0.4f);
            var turn = (i - 2) * 0.3f + _random.RandfRange(-0.08f, 0.08f);
            var ray = new MeshInstance3D
            {
                Mesh = new QuadMesh { Size = new(0.32f, tall * 2), Material = material }.Kept(), Position = at,
                Basis = Camera.GlobalBasis * new Basis(Vector3.Back, turn), Scale = new(1, 0.3f, 1),
            };
            AddChild(ray);
            var tween = ray.CreateTween().SetParallel();
            tween.TweenProperty(ray, "scale", new Vector3(0.6f, 1, 1), 0.5).SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Cubic);
            tween.TweenProperty(material, "shader_parameter/tint", new Color(color, 0), 0.55);
            Remember(ray, 0.55);
        }
    }

    // -- Fights -------------------------------------------------------------------------------------------------------

    /// <summary>The stroke of a weapon across whatever is hit. The strongest creatures leave three.</summary>
    public void Slash(Vector3 at, Vector3 way, Color color, int amount)
    {
        var view = Camera.GlobalBasis;
        var across = Mathf.Atan2(way.Dot(view.Y), way.Dot(view.X)) + 0.9f + _random.RandfRange(-0.35f, 0.35f);
        var strokes = amount >= 6 ? 3 : 1;
        for (var i = 0; i < strokes; i++)
        {
            var beside = (view * new Basis(Vector3.Back, across)).Y * (i - (strokes - 1) / 2f) * 0.3f;
            Stroke(at + Vector3.Up * 0.25f + beside, across, color, 2.2f + Mathf.Min(amount, 8) * 0.12f, i * 0.035f);
        }
        Burst(at, new("ffe2b0"), 8 + Mathf.Min(amount, 8) * 2, 5, 0.055f, 0.3f, -6);
    }

    /// <summary>One stroke of a blade or a claw, across the view.</summary>
    private void Stroke(Vector3 at, float angle, Color color, float size, float delay)
    {
        var material = new ShaderMaterial { Shader = SlashShader, RenderPriority = 12 }.Kept();
        material.SetShaderParameter("tint", color);
        material.SetShaderParameter("time", 0f); // A tween only finds what has been set.
        var stroke = new MeshInstance3D
        {
            Mesh = new QuadMesh { Size = Vector2.One * size, Material = material }.Kept(), Basis = Camera.GlobalBasis * new Basis(Vector3.Back, angle),
            Position = at, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
        };
        AddChild(stroke);
        stroke.CreateTween().TweenProperty(material, "shader_parameter/time", 1f, 0.3).SetDelay(delay);
        Remember(stroke, 0.32 + delay);
    }

    /// <summary>A trail of light behind something fast.</summary>
    public void Streak(Vector3 from, Vector3 to, Color color)
    {
        var way = to - from;
        if (way.Length() < 0.5f) return;
        var x = way.Normalized();
        var y = Camera.GlobalBasis.Z.Cross(x).Normalized();
        var material = Light(new(color, 0.7f), billboard: false);
        var trail = new MeshInstance3D
        {
            Mesh = new QuadMesh { Size = new(way.Length() * 1.5f, 0.8f), Material = material }.Kept(), Position = (from + to) / 2,
            Basis = new(x, y, x.Cross(y)), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
        };
        AddChild(trail);
        trail.CreateTween().TweenProperty(material, "shader_parameter/tint", new Color(color, 0), 0.28);
        Remember(trail, 0.3);
    }

    /// <summary>Dust kicked up by something that starts to move.</summary>
    public void Dust(Vector3 at) => Motes(at with { Y = 0.1f }, Mote, Smoke, new(0.34f, 0.29f, 0.24f, 0.35f), 6, 0.6f, 0.6f, 0.7f, 0.2f, 0.5f, 0, 1.7f);

    /// <summary>A burned spot on the stone that glows, cools and fades.</summary>
    public void Scorch(Vector3 at, float size, Color color)
    {
        if (at.Y is > 1.2f or < 0) return; // It hit something in the air.
        var material = new ShaderMaterial { Shader = ScorchShader }.Kept();
        material.SetShaderParameter("seed", _random.Randf() * 50);
        material.SetShaderParameter("heat", 1f);
        material.SetShaderParameter("fade", 1f);
        material.SetShaderParameter("tint", color);
        var mark = new MeshInstance3D
        {
            Mesh = new QuadMesh { Size = Vector2.One * size, Material = material }.Kept(), Position = at with { Y = 0.02f + _random.Randf() * 0.01f },
            RotationDegrees = new(-90, 0, 0), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
        };
        AddChild(mark);
        var tween = mark.CreateTween();
        tween.TweenProperty(material, "shader_parameter/heat", 0f, 2.2);
        tween.TweenProperty(material, "shader_parameter/fade", 0f, 2.5);
        Remember(mark, 4.8);
    }

    /// <summary>Something breaks into pieces.</summary>
    public void Shatter(Vector3 at, Color color, int pieces, float force)
    {
        Motes(at, Mote, Splinter, color, pieces, 0.2f + force * 0.02f, 0.9f, force, -9, 0.25f);
        Burst(at, color.Lightened(0.4f), pieces, force * 1.1f, 0.07f, 0.45f, -4);
    }

    /// <summary>The end of a player. The biggest thing that ever happens on the table, and it happens once.</summary>
    public void Explode(Vector3 at, Color gem)
    {
        var fire = new Color("ff7a24");
        Flash(at, new("fff0d0"), 6, 0.35f);
        Flash(at, fire, 5, 0.9f);
        Ring(at, new(fire, 0.55f), 8, 0.6f);
        Wave(at, fire, 3);
        Motes(at, Flame, 0, new("ff6a1c"), 34, 2.1f, 0.8f, 4.5f, 0.6f, 1.1f, 0, 0.8f);
        Later(0.09f, () => Motes(at, Flame, 0, new("ff4a10"), 22, 1.5f, 1, 2.6f, 0.9f, 2, 0, 0.6f));
        Motes(at, Mote, Smoke, new(0.05f, 0.04f, 0.04f, 0.8f), 18, 1.3f, 2, 2.4f, 0.8f, 0.7f, 0.8f, 2.2f);
        Burst(at, new("ffb050"), 80, 9, 0.13f, 1.1f, -7);
        Burst(at, new("ff7a24"), 40, 3, 0.09f, 2, 0.8f, 0, new(1.4f, 0.2f, 1));
        Shards(at, gem, 26);
        Scorch(at, 4.6f, fire);
        Shake(1.7f);
        // It rumbles on.
        Later(0.16f, () => { Shake(0.8f); Flash(at, fire, 5.5f, 0.6f); });
    }

    /// <summary>Solid pieces of the gem and its ring that tumble through the air and shrink away.</summary>
    private void Shards(Vector3 at, Color gem, int count)
    {
        var glass = new StandardMaterial3D { AlbedoColor = gem, Roughness = 0.15f, EmissionEnabled = true, Emission = gem, EmissionEnergyMultiplier = 0.7f }.Kept();
        var metal = new StandardMaterial3D { AlbedoColor = new("c39447"), Metallic = 0.85f, Roughness = 0.3f }.Kept();
        var stone = new PrismMesh { Size = new(0.24f, 0.32f, 0.09f), Material = glass }.Kept();
        var band = new BoxMesh { Size = new(0.3f, 0.07f, 0.09f), Material = metal }.Kept();
        Fling(at, count, i => i % 3 == 0 ? band : stone, 0.35f, 2, 6.5f, 3, 7, 1.4f);
    }

    /// <summary>What is left of a permanent that dies.</summary>
    public void Wisp(Vector3 at) => Motes(at, Mote, Smoke, new(0.05f, 0.04f, 0.045f, 0.7f), 7, 0.7f, 1, 0.5f, 0.9f, 0.4f, 0.8f, 1.9f);
}
