using System.Linq;
using Godot;

namespace ShandalarModern;

/// <summary>A player: a gem set in a metal ring with their life total. It can be targeted and attacked.</summary>
public partial class Medallion : Node3D
{
    public const float Radius = 0.62f;

    private readonly Label3D _life = new();
    private readonly MeshInstance3D _halo = new();
    private readonly ShaderMaterial _haloLight = new() { Shader = Held.Load<Shader>("res://Shaders/spark.gdshader") };
    private StandardMaterial3D _gem = null!;
    private MeshInstance3D _stone = null!;
    private Color _color;
    private float _shown;
    private float _strain;
    private float _glow;
    private float _glowWanted;

    public required string Who { get; init; }
    public required Color Color { get; init; }
    public int Life { get; private set; } = 20;
    /// <summary>Whoever stands behind this life total, if anybody is to be seen.</summary>
    public Opponent? Body { get; set; }

    public override void _Ready()
    {
        Position = Board.PlayerSpot(Who) with { Y = 0.1f };
        RotationDegrees = new(14, 0, 0);
        var metal = new StandardMaterial3D { AlbedoColor = new("c39447"), Metallic = 0.85f, Roughness = 0.3f }.Kept();
        _gem = new() { AlbedoColor = Color.Darkened(0.45f), Roughness = 0.12f, EmissionEnabled = true, Emission = Color, EmissionEnergyMultiplier = 0.35f };
        AddChild(new MeshInstance3D { Mesh = new TorusMesh { InnerRadius = Radius * 0.84f, OuterRadius = Radius, Material = metal }.Kept(), Position = new(0, 0.05f, 0) });
        AddChild(_stone = new() { Mesh = new SphereMesh { Radius = Radius * 0.88f, Height = 0.34f, Material = _gem }.Kept() });
        _haloLight.SetShaderParameter("billboard", false);
        _haloLight.SetShaderParameter("ring", 1f);
        _halo.Mesh = new QuadMesh { Size = Vector2.One * Radius * 3.1f, Material = _haloLight }.Kept();
        _gem.Kept();
        _haloLight.Kept();
        _halo.RotationDegrees = new(-90, 0, 0);
        _halo.Position = new(0, 0.06f, 0);
        AddChild(_halo);
        _life.Font = CardFaces.Title;
        _life.FontSize = 120;
        _life.PixelSize = 0.0052f;
        _life.OutlineSize = 26;
        _life.OutlineModulate = new(0, 0, 0, 0.85f);
        _life.RotationDegrees = new(-76, 0, 0);
        _life.Position = new(0, 0.3f, 0.02f);
        AddChild(_life);
        SetLife(Life, true);
    }

    public void SetLife(int life, bool instantly = false)
    {
        if (!instantly && life != Life)
        {
            if (life < Life) Body?.Flinch(Life - life);
            _life.Modulate = life < Life ? new("ff5a43") : new("8dff8a");
            var tween = CreateTween().SetParallel();
            tween.TweenProperty(_life, "scale", Vector3.One * 1.5f, 0.08);
            tween.TweenProperty(_gem, "emission_energy_multiplier", life < Life ? 2.4 : 1.4, 0.08);
            tween.Chain().TweenProperty(_life, "scale", Vector3.One, 0.45).SetTrans(Tween.TransitionType.Back).SetEase(Tween.EaseType.Out);
            tween.TweenProperty(_life, "modulate", new Color("fff3d6"), 0.6);
            tween.TweenProperty(_gem, "emission_energy_multiplier", 0.35, 0.6);
        }
        Life = life;
        if (instantly) (_shown, _strain, Visible) = (life, 0, true);
    }

    /// <summary>The gem swells, shakes and turns white-hot, until <see cref="Break"/>.</summary>
    public void Strain(float seconds) =>
        CreateTween().TweenMethod(Callable.From((float amount) => _strain = amount), 0f, 1f, seconds).SetEase(Tween.EaseType.In).SetTrans(Tween.TransitionType.Quad);

    /// <summary>Nothing is left of it. The next duel puts it back.</summary>
    public void Break()
    {
        Visible = false;
        Body?.Fall();
    }

    public void Glow(Color? color)
    {
        _glowWanted = color is null ? 0 : 1;
        if (color is { } c) _color = c;
    }

    public override void _Process(double delta)
    {
        // The number counts down instead of jumping.
        _shown = Mathf.MoveToward(_shown, Life, (float)delta * Mathf.Max(12, Mathf.Abs(_shown - Life) * 5));
        _life.Text = Mathf.RoundToInt(_shown).ToString();
        // With little life left the gem beats like a heart, faster and redder toward the end.
        var danger = Mathf.Clamp((6 - _shown) / 5, 0, 1);
        var beat = danger * Mathf.Pow(Mathf.Max(0, Mathf.Sin(Time.GetTicksMsec() * 0.001f * (4 + danger * 5))), 3);
        var shiver = _strain * 0.05f * new Vector3(Mathf.Sin(Time.GetTicksMsec() * 0.09f), 0, Mathf.Sin(Time.GetTicksMsec() * 0.113f));
        _stone.Position = shiver;
        _life.Position = new Vector3(0, 0.3f + _strain * 0.12f, 0.02f) - shiver;
        _stone.Scale = Vector3.One * (1 + beat * 0.07f + _strain * 0.22f);
        _gem.Emission = Color.Lerp(new("ff1a08"), danger * 0.55f + beat * 0.45f).Lerp(new("ff9a3c"), _strain) * (1 + beat * 2.2f + _strain * 2.2f);
        _glow = Mathf.MoveToward(_glow, _glowWanted, (float)delta * 6);
        _halo.Visible = _glow > 0;
        _halo.Scale = Vector3.One * (1 + Mathf.Sin(Time.GetTicksMsec() * 0.005f) * 0.03f);
        _haloLight.SetShaderParameter("tint", new Color(_color, _glow));
    }

    /// <summary>Points around its edge.</summary>
    public Vector3[] Rim => [.. Enumerable.Range(0, 28).Select(i => Position + new Vector3(Radius * 1.12f, 0, 0).Rotated(Vector3.Up, i * Mathf.Tau / 28))];

    public float? Hit(Vector3 origin, Vector3 direction)
    {
        var t = (Position.Y - origin.Y) / direction.Y;
        var at = origin + direction * t - Position;
        return t > 0 && new Vector2(at.X, at.Z).Length() <= Radius * 1.1f ? t : null;
    }
}
