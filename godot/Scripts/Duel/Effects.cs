using System;
using System.Threading.Tasks;
using Godot;

namespace ShandalarModern;

/// <summary>Light, sparks, dust and shaking. Purely visual: nothing here can affect the duel.</summary>
public partial class Effects : Node3D
{
    private static readonly Shader Spark = GD.Load<Shader>("res://Shaders/spark.gdshader");

    private readonly RandomNumberGenerator _random = new();
    private ShaderMaterial _table = null!;
    private float _shake;
    private float _heat;

    public required Camera3D Camera { get; init; }


    /// <summary>The material of the ground, whose gaps can glow.</summary>
    public void Use(ShaderMaterial table) => _table = table;

    public void Shake(float amount) => _shake = Mathf.Max(_shake, amount);
    public void Heat(float amount) => _heat = Mathf.Max(_heat, amount);

    public override void _Process(double delta)
    {
        _shake *= Mathf.Exp(-(float)delta * 9);
        _heat *= Mathf.Exp(-(float)delta * 1.8f);
        _table.SetShaderParameter("heat", _heat);
        MoveWaves((float)delta);
        var t = Time.GetTicksMsec() * 0.001f;
        Camera.HOffset = Mathf.Sin(t * 71) * _shake * 0.16f;
        Camera.VOffset = Mathf.Sin(t * 93 + 1) * _shake * 0.16f;
    }

    // -- Building blocks ------------------------------------------------------------------------------

    private static ShaderMaterial Light(Color color, bool ring = false, bool billboard = true)
    {
        var material = new ShaderMaterial { Shader = Spark }.Kept();
        material.SetShaderParameter("tint", color);
        material.SetShaderParameter("ring", ring ? 1f : 0f);
        material.SetShaderParameter("billboard", billboard);
        return material;
    }

    private void Remember(Node node, double seconds) =>
        GetTree().CreateTimer(seconds).Timeout += () => { if (IsInstanceValid(node)) node.QueueFree(); };

    /// <summary>A soft burst of light that swells and fades.</summary>
    public void Flash(Vector3 at, Color color, float size, float seconds = 0.35f)
    {
        var material = Light(color);
        var quad = new MeshInstance3D { Mesh = new QuadMesh { Size = Vector2.One, Material = material }.Kept(), Position = at, Scale = Vector3.One * size * 0.4f };
        var lamp = new OmniLight3D { LightColor = color, LightEnergy = Mathf.Min(5 * size, 9), OmniRange = size * 2.6f, OmniAttenuation = 1.6f, Position = at + Vector3.Up * 0.6f };
        AddChild(quad);
        AddChild(lamp);
        var tween = quad.CreateTween().SetParallel();
        tween.TweenProperty(quad, "scale", Vector3.One * size, seconds).SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Expo);
        tween.TweenProperty(material, "shader_parameter/tint", new Color(color, 0), seconds);
        tween.TweenProperty(lamp, "light_energy", 0, seconds);
        Remember(quad, seconds);
        Remember(lamp, seconds);
    }

    /// <summary>A ring spreading over the table.</summary>
    public void Ring(Vector3 at, Color color, float size, float seconds = 0.5f)
    {
        var material = Light(color, ring: true, billboard: false);
        var quad = new MeshInstance3D
        {
            Mesh = new QuadMesh { Size = Vector2.One, Material = material }.Kept(),
            Position = at with { Y = 0.05f }, RotationDegrees = new(-90, 0, 0), Scale = Vector3.One * 0.3f,
        };
        AddChild(quad);
        var tween = quad.CreateTween().SetParallel();
        tween.TweenProperty(quad, "scale", Vector3.One * size, seconds).SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Cubic);
        tween.TweenProperty(material, "shader_parameter/tint", new Color(color, 0), seconds);
        Remember(quad, seconds);
    }

    public void Burst(Vector3 at, Color color, int count, float speed, float size = 0.12f, float seconds = 0.6f, float gravity = -5, float flat = 0, Vector3? box = null)
    {
        var fade = new Gradient { Offsets = [0, 0.4f, 1], Colors = [new(1, 1, 1, 1), new(1, 1, 1, 0.8f), new(1, 1, 1, 0)] }.Kept();
        var shrink = new Curve().Kept();
        shrink.AddPoint(new(0, 1));
        shrink.AddPoint(new(1, 0.15f));
        var sparks = new CpuParticles3D
        {
            Amount = count, OneShot = true, Explosiveness = box is null ? 0.95f : 0.4f, Lifetime = seconds, LifetimeRandomness = 0.5f,
            Mesh = new QuadMesh { Size = Vector2.One * size, Material = Light(color) }.Kept(),
            Direction = Vector3.Up, Spread = 180, Flatness = flat, Gravity = new(0, gravity, 0),
            InitialVelocityMin = speed * 0.35f, InitialVelocityMax = speed, DampingMin = 1, DampingMax = 3,
            ScaleAmountMin = 0.5f, ScaleAmountMax = 1.3f, ScaleAmountCurve = shrink, ColorRamp = fade, Position = at,
        };
        if (box is { } extents)
        {
            sparks.EmissionShape = CpuParticles3D.EmissionShapeEnum.Box;
            sparks.EmissionBoxExtents = extents;
        }
        AddChild(sparks);
        sparks.Emitting = true;
        Remember(sparks, seconds * 1.6);
    }

    /// <summary>A number that jumps out of whatever was hit.</summary>
    public void Number(Vector3 at, string text, Color color, float size = 1)
    {
        var label = new Label3D
        {
            Text = text, Font = CardFaces.Title, FontSize = 128, PixelSize = 0.0052f * size, Modulate = color, OutlineSize = 30,
            OutlineModulate = new(0.08f, 0.02f, 0.02f), Billboard = BaseMaterial3D.BillboardModeEnum.Enabled, NoDepthTest = true,
            RenderPriority = 20, OutlineRenderPriority = 19, Position = at + new Vector3(0, 0.75f, 0.1f), Scale = Vector3.One * 0.3f,
        };
        AddChild(label);
        var tween = label.CreateTween();
        tween.TweenProperty(label, "scale", Vector3.One, 0.16).SetTrans(Tween.TransitionType.Back).SetEase(Tween.EaseType.Out);
        tween.TweenInterval(0.3);
        tween.TweenProperty(label, "position", label.Position + new Vector3(0, 0.35f, -0.35f), 0.35);
        tween.Parallel().TweenProperty(label, "modulate", new Color(color, 0), 0.35);
        tween.Parallel().TweenProperty(label, "outline_modulate", new Color(0, 0, 0, 0), 0.35);
        tween.TweenCallback(Callable.From(label.QueueFree));
    }

    // -- Named moments ----------------------------------------------------------------------------------

    /// <summary>A permanent hits the table. The weight grows with its power.</summary>
    public void Slam(Vector3 at, float weight, Color color)
    {
        if (weight >= 1) Ring(at, new Color("d8c3a0").Lerp(color, 0.35f), 1.9f + weight * 0.32f, 0.42f);
        Burst(at with { Y = 0.12f }, new("a8937a"), 10 + (int)(weight * 5), 1.6f + weight * 0.35f, 0.16f, 0.55f, 0.4f, 0.85f);
        if (weight < 4) return;
        Wave(at, color, 0.6f + Mathf.Min(weight, 8) * 0.16f);
        Shake(0.10f + weight * 0.07f);
    }

    public void Impact(Vector3 at, float amount, Color color)
    {
        Flash(at, color, 1.1f + amount * 0.22f, 0.24f);
        Burst(at, color, 12 + (int)(amount * 4), 3 + amount * 0.4f, 0.10f, 0.4f);
        if (amount < 3) return;
        Shake(0.12f + amount * 0.07f);
        if (amount >= 5) Wave(at, color, 0.35f + Mathf.Min(amount, 10) * 0.12f);
    }

    /// <summary>Mana leaves the lands and runs into the card being cast.</summary>
    public void Mana(Vector3 from, Func<Vector3> to, Color color, float delay)
    {
        var orb = new MeshInstance3D { Mesh = new QuadMesh { Size = Vector2.One * 0.42f, Material = Light(color) }.Kept(), Position = from };
        AddChild(orb);
        var bend = new Vector3(_random.RandfRange(-0.9f, 0.9f), _random.RandfRange(0.9f, 1.8f), 0);
        var tween = orb.CreateTween();
        tween.TweenInterval(delay);
        tween.TweenMethod(Callable.From((float t) =>
        {
            var target = to();
            orb.Position = from.Lerp(target, t) + bend * 4 * t * (1 - t);
        }), 0f, 1f, 0.34f).SetEase(Tween.EaseType.In).SetTrans(Tween.TransitionType.Quad);
        tween.TweenCallback(Callable.From(orb.QueueFree));
    }

    /// <summary>Forked lightning. Redrawn a few times so it crackles.</summary>
    public async Task Bolt(Vector3 from, Vector3 to, Color color)
    {
        Sounds.Play("bolt");
        var mesh = new ImmediateMesh().Kept();
        var glow = new StandardMaterial3D
        {
            ShadingMode = BaseMaterial3D.ShadingModeEnum.Unshaded, AlbedoColor = color.Lightened(0.6f) * 1.5f, NoDepthTest = true,
            CullMode = BaseMaterial3D.CullModeEnum.Disabled, BlendMode = BaseMaterial3D.BlendModeEnum.Add, Transparency = BaseMaterial3D.TransparencyEnum.Alpha,
        }.Kept();
        var line = new MeshInstance3D { Mesh = mesh, MaterialOverride = glow, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off };
        AddChild(line);
        for (var strike = 0; strike < 5; strike++)
        {
            mesh.ClearSurfaces();
            Fork(mesh, from, to, 0.045f, 0.5f);
            for (var i = 0; i < 2; i++)
            {
                var start = from.Lerp(to, _random.RandfRange(0.25f, 0.7f));
                Fork(mesh, start, start + (to - from).Normalized().Rotated(Vector3.Up, _random.RandfRange(-0.9f, 0.9f)) * 1.1f, 0.02f, 0.25f);
            }
            if (strike == 1) Impact(to, 3, color);
            if (strike == 0) Flash(from, color, 1.5f, 0.2f);
            await Pause(0.045f);
        }
        line.QueueFree();
    }

    private void Fork(ImmediateMesh mesh, Vector3 from, Vector3 to, float width, float jitter)
    {
        const int joints = 11;
        var side = (to - from).Cross(Camera.GlobalBasis.Z).Normalized();
        mesh.SurfaceBegin(Mesh.PrimitiveType.TriangleStrip);
        for (var i = 0; i <= joints; i++)
        {
            var t = i / (float)joints;
            var stray = i is 0 or joints ? 0 : _random.RandfRange(-jitter, jitter);
            var at = from.Lerp(to, t) + side * stray + Vector3.Up * Mathf.Sin(t * Mathf.Pi) * 0.3f;
            mesh.SurfaceAddVertex(at - side * width * (1 - t * 0.5f));
            mesh.SurfaceAddVertex(at + side * width * (1 - t * 0.5f));
        }
        mesh.SurfaceEnd();
    }

    /// <summary>A ball of fire that grows with X and bursts on the target.</summary>
    public async Task Fireball(Vector3 from, Vector3 to, int size)
    {
        var big = 0.55f + Mathf.Min(size, 10) * 0.09f;
        var ball = new Node3D { Position = from };
        ball.AddChild(new MeshInstance3D { Mesh = new QuadMesh { Size = Vector2.One * big * 2.6f, Material = Light(new("ff5a14")) }.Kept() });
        ball.AddChild(new MeshInstance3D { Mesh = new QuadMesh { Size = Vector2.One * big * 1.3f, Material = Light(new("ffe9a0")) }.Kept() });
        ball.AddChild(new OmniLight3D { LightColor = new("ff7a2a"), LightEnergy = 4, OmniRange = 4 });
        ball.AddChild(new CpuParticles3D
        {
            Amount = 46, Lifetime = 0.42, LocalCoords = false, Direction = Vector3.Up, Spread = 60, Gravity = new(0, 1.5f, 0),
            EmissionShape = CpuParticles3D.EmissionShapeEnum.Sphere, EmissionSphereRadius = big * 0.35f, InitialVelocityMin = 0.2f, InitialVelocityMax = 1,
            Mesh = new QuadMesh { Size = Vector2.One * big * 0.8f, Material = Light(new("ff6a1c")) }.Kept(),
            ColorRamp = new Gradient { Offsets = [0, 1], Colors = [Colors.White, new(1, 0.4f, 0.2f, 0)] }.Kept(),
        });
        AddChild(ball);
        ball.Scale = Vector3.One * 0.1f;
        Sounds.Play("fireball", size < Director.Big ? 7 : 0);
        var tween = ball.CreateTween();
        tween.TweenProperty(ball, "scale", Vector3.One, 0.22).SetEase(Tween.EaseType.Out);
        tween.TweenMethod(Callable.From((float t) => ball.Position = from.Lerp(to, t) + Vector3.Up * 1.3f * 4 * t * (1 - t)), 0f, 1f, 0.36f)
            .SetEase(Tween.EaseType.In).SetTrans(Tween.TransitionType.Quad);
        await ToSignal(tween, Tween.SignalName.Finished);
        ball.QueueFree();
        Flash(to, new("ffb45a"), 2.4f + big * 1.6f, 0.5f);
        Ring(to, new("ff7a2a"), 3 + big * 2.2f);
        Burst(to, new("ff7424"), 60, 5 + big * 2, 0.2f, 0.8f, -3);
        Shake(0.35f + big * 0.35f);
        if (size < 4) return;
        Bloom(to, "R", 1.2f + big);
        Wisp(to);
        Scorch(to, 2.4f + big * 1.2f, new("ff5a14"));
        Wave(to, new("ff6a24"), 1.6f);
        Heat(0.8f);
    }

    public async Task Quake(int size)
    {
        Heat(1.6f);
        Sounds.Play("quake", size < Director.Big ? 8 : 0);
        for (var i = 0; i < 4; i++)
        {
            Shake(0.35f + Mathf.Min(size, 8) * 0.07f);
            Wave(new(0, 0, 0.4f), new("ff6a24"), 1.4f);
            Ring(new(0, 0, 0.4f), new("ff6a24"), 7 + i * 4, 0.7f);
            Burst(new(0, 0.05f, 0), new("c98a55"), 34, 3.4f, 0.17f, 0.8f, -4, 0, new(6.5f, 0, 3));
            await Pause(0.13f);
        }
    }

    /// <summary>White light rolls over the whole table.</summary>
    public async Task Wrath()
    {
        var white = new Color("fff4d2");
        Sounds.Play("wrath");
        Flash(new(0, 4, -0.5f), white, 5, 1.2f);
        await Pause(0.35f);
        Wave(new(0, 0, -0.2f), white, 2.4f);
        for (var i = 0; i < 3; i++) Ring(new(0, 0, -0.2f), white, 9 + i * 5, 0.55f + i * 0.16f);
        Flash(new(0, 0.6f, -0.2f), white, 14, 0.8f);
        Burst(new(0, 0.2f, 0), white, 90, 2.6f, 0.14f, 1.2f, 2.4f, 0, new(6, 0, 2.6f));
        Shake(0.9f);
        await Pause(0.18f);
    }

    /// <summary>A shaft of light on one spot.</summary>
    public async Task Beam(Vector3 at, Color color)
    {
        var material = Light(color, billboard: false);
        var shaft = new MeshInstance3D
        {
            Mesh = new QuadMesh { Size = new(1.7f, 11), Material = material }.Kept(), Position = at + new Vector3(0, 2.6f, 0),
            Basis = Camera.GlobalBasis,
        };
        AddChild(shaft);
        Flash(at, color, 2.6f, 0.6f);
        Ring(at, color, 2.6f, 0.6f);
        Burst(at, color, 34, 1.8f, 0.10f, 0.9f, 3.2f);
        var tween = shaft.CreateTween();
        tween.TweenProperty(material, "shader_parameter/tint", new Color(color, 0), 0.6);
        tween.TweenCallback(Callable.From(shaft.QueueFree));
        await Pause(0.28f);
    }

    public async Task Pause(float seconds) => await ToSignal(GetTree().CreateTimer(seconds), SceneTreeTimer.SignalName.Timeout);

    /// <summary>Plays each effect once out of sight, so none of them stutters the first time it matters.</summary>
    public async Task Prewarm()
    {
        var away = new Vector3(0, -30, 0);
        Sounds.Hushed = true;
        _ = Bolt(away, away + Vector3.Right, Colors.White);
        _ = Fireball(away, away + Vector3.Right, 4);
        Sounds.Hushed = false;
        _ = Beam(away, Colors.White);
        Number(away, "0", Colors.White);
        foreach (var kind in new[] { "W", "U", "B", "R", "G", "" }) Bloom(away, kind, 1);
        Slash(away, Vector3.Right, Colors.White, 1);
        Shards(away, Colors.White, 2);
        Circle(away, "M", 1, 0.8f);
        foreach (var id in Summons.Keys) Summon(away, id);
        AddChild(MakeCoin(away));
        Scorch(away with { Y = 0 } + new Vector3(0, 0, 60), 1, Colors.White);
        await Pause(0.9f);
        _shake = _heat = 0;
        System.Array.Clear(_waves);
    }
}
