using System.Linq;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>
/// The air over the table. Each side has a lamp and drifting motes, which slowly take on the color of the
/// lands that its player has. The side of whoever has the turn is lit.
/// </summary>
public partial class Ambience : Node3D
{
    private sealed class Side
    {
        public required OmniLight3D Lamp;
        public required float Energy;
        public required CpuParticles3D Motes;
        public required ShaderMaterial Light;
        public required string Parameter;
        public Color Now, Wanted, Plain;
    }

    private Side _near = null!, _far = null!;
    private float _turn;
    private float _turnWanted;
    private float _time;

    /// <summary>The ground the duel is fought on.</summary>
    public required ShaderMaterial Table { get; set; }
    public required OmniLight3D NearLamp { get; init; }
    public required OmniLight3D FarLamp { get; init; }

    public override void _Ready()
    {
        _near = Make(NearLamp, 2.6f, 0.16f, "near_magic");
        _far = Make(FarLamp, -3, 0.07f, "far_magic");
    }

    private Side Make(OmniLight3D lamp, float z, float rise, string parameter)
    {
        var light = new ShaderMaterial { Shader = Held.Load<Shader>("res://Shaders/spark.gdshader") }.Kept();
        var motes = new CpuParticles3D
        {
            Amount = 12, Lifetime = 7, Preprocess = 7, LifetimeRandomness = 0.4f, Position = new(0, 0.5f, z),
            EmissionShape = CpuParticles3D.EmissionShapeEnum.Box, EmissionBoxExtents = new(8, 0.5f, 2.4f),
            Direction = new(0.6f, 0.5f, 0), Spread = 70, InitialVelocityMin = 0.05f, InitialVelocityMax = 0.28f, Gravity = new(0, rise, 0),
            Mesh = new QuadMesh { Size = Vector2.One * 0.085f, Material = light }.Kept(), ScaleAmountMin = 0.4f, ScaleAmountMax = 1.3f,
            ColorRamp = new Gradient { Offsets = [0, 0.2f, 0.7f, 1], Colors = [new(1, 1, 1, 0), new(1, 1, 1, 0.8f), new(1, 1, 1, 0.6f), new(1, 1, 1, 0)] }.Kept(),
        };
        AddChild(motes);
        return new() { Lamp = lamp, Energy = lamp.LightEnergy, Motes = motes, Light = light, Parameter = parameter, Now = lamp.LightColor, Wanted = lamp.LightColor, Plain = lamp.LightColor };
    }

    /// <summary>"p" or "o", or null for neither.</summary>
    public void Turn(string? who) => _turnWanted = who switch { "p" => 1, "o" => -1, _ => 0 };

    /// <summary>Takes on the color most of the lands of each player have.</summary>
    public void Lands(DuelView view)
    {
        foreach (var (who, side) in new[] { ("p", _near), ("o", _far) })
        {
            var most = view.Battlefield.Where(c => c.Land && c.Controller == who).Select(Effects.KindOf).Where(k => k is not ("" or "M"))
                .GroupBy(k => k).OrderByDescending(g => g.Count()).ThenBy(g => g.Key).FirstOrDefault()?.Key;
            side.Wanted = most is null ? side.Plain : Effects.LightOf(most);
        }
    }

    public override void _Process(double delta)
    {
        var dt = (float)delta;
        _time += dt;
        _turn = Mathf.MoveToward(_turn, _turnWanted, dt * 3);
        Table.SetShaderParameter("turn", _turn);
        foreach (var (side, sign) in new[] { (_near, 1f), (_far, -1f) })
        {
            side.Now = side.Now.Lerp(side.Wanted, 1 - Mathf.Exp(-dt * 1.2f));
            side.Lamp.LightColor = side.Now;
            // Like a flame in a draft.
            var flicker = 1 + 0.07f * Mathf.Sin(_time * 7.3f + sign) + 0.05f * Mathf.Sin(_time * 12.7f + sign * 3);
            side.Lamp.LightEnergy = side.Energy * flicker * (1 + 0.35f * Mathf.Max(0, _turn * sign));
            side.Light.SetShaderParameter("tint", side.Now);
            Table.SetShaderParameter(side.Parameter, side.Now);
        }
    }
}
