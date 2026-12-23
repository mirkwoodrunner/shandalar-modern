using Godot;

namespace ShandalarModern;

/// <summary>Somebody on the map. Walks, sways and turns by itself. Only its spot comes from the journey.</summary>
public partial class Figure : Node3D
{
    private static readonly StandardMaterial3D Painted = new() { VertexColorUseAsAlbedo = true, VertexColorIsSrgb = true, Roughness = 0.75f };
    private static readonly StandardMaterial3D Burning = new() { VertexColorUseAsAlbedo = true, VertexColorIsSrgb = true, EmissionEnabled = true, Emission = new("ff6a1c"), EmissionEnergyMultiplier = 0.7f };

    private readonly Node3D _body = new();
    private readonly System.Collections.Generic.List<(Node3D Limb, float Phase, float Reach)> _limbs = [];
    private bool _floats;
    private float _stride;
    private float _pace;
    private float _time;

    public required string Who { get; init; }
    /// <summary>The figure's own color, for robes and shields.</summary>
    public required Color Color { get; init; }
    public bool Walking { get; set; }
    public Vector2 Facing { get; set; } = new(0, 1);

    private MeshInstance3D Part(Sculptor shape, Node3D? parent = null, Material? material = null)
    {
        var part = new MeshInstance3D { Mesh = shape.Finish(material ?? Painted).Kept() };
        (parent ?? _body).AddChild(part);
        return part;
    }

    /// <summary>An arm or a leg that swings from its top end.</summary>
    private void Limb(Vector3 top, float length, float width, Color color, float phase, float reach, Sculptor? holds = null)
    {
        var limb = new Node3D { Position = top };
        _body.AddChild(limb);
        Part(new Sculptor().Box(new(0, -length / 2, 0), new(width, length, width), color), limb);
        if (holds is not null) Part(holds, limb);
        _limbs.Add((limb, phase, reach));
    }

    public override void _Ready()
    {
        AddChild(_body);
        Color skin = new("d6a27c"), steel = new("b4bac4"), wood = new("5c4029");
        switch (Who)
        {
            case "You":
                Robe(Color, new("e8c9a0"), wood, new("7fd0ff"), hood: true);
                break;
            case "Pegasus Cavalry":
                var coat = new Color("efeade");
                Part(new Sculptor().Box(new(0, 0.3f, 0), new(0.15f, 0.16f, 0.36f), coat).At(new(0, 0.34f, 0.15f), 0, 0.6f).Box(new(0, 0.1f, 0), new(0.08f, 0.24f, 0.1f), coat)
                    .At(new(0, 0.55f, 0.29f), 0, 0.35f).Box(Vector3.Zero, new(0.075f, 0.075f, 0.18f), coat).At(new(0, 0.3f, -0.18f), 0, -2.5f).Cone(0, 0.22f, 0.02f, 0.04f, new("cfc4ac"), 4)
                    .At(new(0, 0.37f, -0.02f)).Cone(0, 0.18f, 0.07f, 0.05f, steel, 7).Ball(new(0, 0.23f, 0), new(0.045f, 0.055f, 0.045f), steel, 7).Box(new(0, 0.1f, -0.06f), new(0.13f, 0.2f, 0.02f), Color));
                foreach (var side in new[] { -1, 1 })
                {
                    foreach (var z in new[] { -0.14f, 0.14f }) Limb(new(side * 0.05f, 0.24f, z), 0.24f, 0.04f, coat.Darkened(0.1f), side * z > 0 ? 0 : Mathf.Pi, 0.7f);
                    var wing = new Node3D { Position = new(side * 0.07f, 0.37f, 0.02f), RotationDegrees = new(0, 0, side * 28) };
                    _body.AddChild(wing);
                    Part(new Sculptor().Box(new(side * 0.15f, 0, -0.03f), new(0.3f, 0.018f, 0.15f), coat).Box(new(side * 0.34f, 0, -0.06f), new(0.12f, 0.014f, 0.1f), coat.Darkened(0.08f)), wing);
                }
                break;
            case "Knight of the Keep": Fighter(1, steel, steel, Color, steel, shield: true); break;
            case "Holy Crusader": Fighter(1.15f, new("d9c27a"), new("d9c27a"), Color, steel, shield: true); break;
            case "Forest Spider":
                var fur = new Color("3d4a24");
                Part(new Sculptor().Ball(new(0, 0.17f, -0.13f), new(0.15f, 0.13f, 0.18f), fur, 8).Ball(new(0, 0.15f, 0.1f), new(0.09f, 0.075f, 0.1f), fur.Lightened(0.12f), 7)
                    .Ball(new(-0.03f, 0.18f, 0.18f), Vector3.One * 0.018f, new("e23b2b"), 5).Ball(new(0.03f, 0.18f, 0.18f), Vector3.One * 0.018f, new("e23b2b"), 5));
                for (var i = 0; i < 8; i++)
                {
                    var side = i < 4 ? -1 : 1;
                    var leg = new Node3D { Position = new(side * 0.06f, 0.16f, 0.12f - i % 4 * 0.06f), RotationDegrees = new(0, side * (52 - i % 4 * 34), 0) };
                    _body.AddChild(leg);
                    var swing = new Node3D();
                    leg.AddChild(swing);
                    Part(new Sculptor().At(Vector3.Zero, side * Mathf.Pi / 2, 0.85f).Cone(0, 0.2f, 0.018f, 0.014f, fur, 4).At(new(side * 0.15f, 0.13f, 0), side * Mathf.Pi / 2, 2.6f).Cone(0, 0.33f, 0.014f, 0.004f, fur.Lightened(0.1f), 4), swing);
                    _limbs.Add((swing, i * Mathf.Pi * 0.75f, 0.35f));
                }
                break;
            case "Elder Druid": Robe(new("4b5f33"), new("d9b48e"), wood, new("9be04e"), beard: new("d8d4c8")); break;
            case "Ancient Wurm":
                for (var i = 0; i < 7; i++)
                {
                    var size = 0.16f - i * 0.017f;
                    var ring = new Node3D { Position = new(0, 0, 0.2f - i * 0.13f) };
                    _body.AddChild(ring);
                    var shape = new Sculptor().Ball(new(0, size * 0.85f + (i == 0 ? 0.13f : i == 1 ? 0.06f : 0), 0), new(size, size * 0.95f, size), Color.Darkened(i % 2 * 0.18f), 8);
                    if (i == 0) shape.At(new(0, 0.27f, 0.13f), 0, 1.57f).Cone(-0.02f, 0.05f, 0.1f, 0.07f, new("7a2f2a"), 7).At(new(-0.08f, 0.37f, -0.03f), 0, -0.5f).Cone(0, 0.12f, 0.025f, 0, new("d8cfae"), 4).At(new(0.08f, 0.37f, -0.03f), 0, -0.5f).Cone(0, 0.12f, 0.025f, 0, new("d8cfae"), 4);
                    Part(shape, ring);
                    _limbs.Add((ring, i * 0.9f, -1));
                }
                break;
            case "Risen Zombie": Fighter(0.95f, new("5c6b4e"), new("8a9a72"), new("4a3d36"), null, reach: true); break;
            case "Shadow Specter": Robe(new("2b2733"), new("0a0810"), null, new("b05cff"), hood: true, floats: true); break;
            case "Mortis's Shade": Robe(new("17131f"), new("050407"), new("38303f"), new("ff3d55"), hood: true, floats: true); break;
            case "Goblin Raider": Fighter(0.75f, new("6b7d33"), new("7f9440"), new("7d3a22"), new("9a9a94"), ears: true); break;
            case "Mountain Ogre": Fighter(1.3f, new("a0714c"), new("b07e55"), new("5e4330"), wood, wide: 1.35f); break;
            case "Fire Giant": Fighter(1.5f, new("7a2a14"), new("c24a1d"), new("2f2523"), new("e8b04a"), wide: 1.2f, burning: true); break;
            case "Iron Sentinel": Fighter(1.3f, new("6a707c"), new("565c68"), new("454a55"), steel, wide: 1.25f); break;
            case "Clockwork Guardian": Fighter(1.2f, new("a8803c"), new("c79a4a"), new("6b5230"), new("d8c08a"), shield: true); break;
            case "Reef Dancer": Fighter(0.92f, new("3d8f95"), new("63b7ae"), new("2b5f86"), new("d7c98c"), fins: true); break;
            default: Robe(Color, skin, wood, new("7fe3ff"), hood: Who != "Tidal Sorcerer", beard: Who == "Tidal Sorcerer" ? new("c9d9e4") : null); break;
        }
        Scale = Vector3.One * 0.92f;
    }

    private void Robe(Color cloth, Color face, Color? staff, Color glow, bool hood = false, Color? beard = null, bool floats = false)
    {
        _floats = floats;
        var lift = floats ? 0.1f : 0;
        var body = new Sculptor().Cone(lift, 0.34f, 0.15f, 0.07f, cloth, 9).Cone(lift + 0.30f, 0.1f, 0.11f, 0.05f, cloth.Lightened(0.08f), 9);
        body.Ball(new(0, lift + 0.44f, 0.015f), new(0.055f, 0.065f, 0.055f), face, 8);
        if (hood) body.At(new(0, lift + 0.40f, -0.018f), 0, -0.22f).Cone(0, 0.17f, 0.088f, 0, cloth.Darkened(0.15f), 8);
        else body.At(Vector3.Zero).Cone(lift + 0.47f, 0.06f, 0.06f, 0.02f, beard ?? cloth, 8);
        if (beard is { } hair) body.At(new(0, lift + 0.41f, 0.06f), 0, 2.9f).Cone(0, 0.13f, 0.035f, 0, hair, 5);
        if (floats) body.At(Vector3.Zero).Ball(new(-0.022f, lift + 0.45f, 0.062f), Vector3.One * 0.011f, glow, 5).Ball(new(0.022f, lift + 0.45f, 0.062f), Vector3.One * 0.011f, glow, 5);
        Part(body);
        Limb(new(-0.09f, lift + 0.35f, 0.02f), 0.17f, 0.045f, cloth.Darkened(0.08f), 0, 0.5f);
        if (staff is not { } wood) return;
        Part(new Sculptor().Box(new(0.145f, lift + 0.29f, 0.07f), new(0.018f, 0.58f, 0.018f), wood).Box(new(0.11f, lift + 0.29f, 0.055f), new(0.09f, 0.045f, 0.045f), cloth.Darkened(0.08f)));
        Part(new Sculptor().Ball(new(0.145f, lift + 0.61f, 0.07f), Vector3.One * 0.034f, glow, 7), null,
            new StandardMaterial3D { AlbedoColor = glow, EmissionEnabled = true, Emission = glow, EmissionEnergyMultiplier = 2.2f }.Kept());
    }

    private void Fighter(float size, Color limbs, Color head, Color cloth, Color? weapon, bool shield = false, bool ears = false, bool fins = false, bool reach = false, bool burning = false, float wide = 1)
    {
        var skin = burning ? Burning : null;
        var body = new Sculptor().Box(new(0, 0.27f, 0), new(0.16f, 0.19f, 0.1f), cloth).Box(new(0, 0.17f, 0), new(0.15f, 0.03f, 0.11f), new("3a2a1e"));
        if (shield) body.Box(new(0, 0.23f, -0.065f), new(0.17f, 0.3f, 0.015f), Color).Box(new(0, 0.35f, 0), new(0.21f, 0.05f, 0.13f), limbs);
        Part(body);
        var top = new Sculptor().Ball(new(0, 0.44f, 0.015f), new(0.074f, 0.082f, 0.074f), head, 8);
        if (shield) top.Box(new(0, 0.45f, 0.084f), new(0.085f, 0.016f, 0.012f), new("121014")).Cone(0.51f, 0.08f, 0.025f, 0, new("a8262a"), 5);
        if (ears) top.At(new(0.06f, 0.45f, 0), Mathf.Pi / 2, 1.2f).Cone(0, 0.11f, 0.025f, 0, head, 4).At(new(-0.06f, 0.45f, 0), -Mathf.Pi / 2, 1.2f).Cone(0, 0.11f, 0.025f, 0, head, 4);
        if (fins) top.At(new(0, 0.49f, -0.03f), 0, -0.7f).Cone(0, 0.14f, 0.045f, 0, new("e08a4a"), 3);
        if (burning) top.At(Vector3.Zero).Cone(0.49f, 0.12f, 0.07f, 0, new("ffb03a"), 6);
        Part(top, null, skin);
        foreach (var side in new[] { -1, 1 })
        {
            Limb(new(side * 0.045f, 0.17f, 0), 0.17f, 0.055f, limbs.Darkened(0.12f), side > 0 ? 0 : Mathf.Pi, 0.75f);
            Sculptor? holds = null;
            if (side > 0 && weapon is { } metal) holds = new Sculptor().At(new(0, -0.17f, 0.02f), 0, 1.1f).Box(new(0, 0.14f, 0), wide > 1.3f ? new(0.07f, 0.3f, 0.07f) : new(0.028f, 0.3f, 0.012f), metal).Box(new(0, 0, 0), new(0.08f, 0.015f, 0.025f), new("6b5230"));
            if (side < 0 && shield) holds = new Sculptor().At(new(-0.035f, -0.11f, 0.03f)).Box(Vector3.Zero, new(0.02f, 0.2f, 0.16f), Color.Lightened(0.15f)).Box(new(-0.011f, 0, 0), new(0.006f, 0.16f, 0.03f), new("a8262a")).Box(new(-0.011f, 0.02f, 0), new(0.006f, 0.03f, 0.12f), new("a8262a"));
            Limb(new(side * 0.105f, 0.36f, 0), 0.18f, 0.045f, limbs, reach ? 0 : side > 0 ? Mathf.Pi : 0, reach ? -0.1f : 0.6f, holds);
            if (reach) _limbs.RemoveAt(_limbs.Count - 1);
            if (reach) _body.GetChild<Node3D>(_body.GetChildCount() - 1).RotationDegrees = new(-80, side * 6, 0);
        }
        _body.Scale = new(size * wide, size, size * wide);
    }

    public override void _Process(double delta)
    {
        var dt = (float)delta;
        _time += dt;
        _pace = Mathf.MoveToward(_pace, Walking ? 1 : 0, dt * 6);
        _stride += dt * 11 * _pace;
        Rotation = new(0, Mathf.LerpAngle(Rotation.Y, Mathf.Atan2(Facing.X, Facing.Y), 1 - Mathf.Exp(-12 * dt)), 0);
        var bob = _floats ? Mathf.Sin(_time * 2.2f) * 0.03f : Mathf.Abs(Mathf.Sin(_stride)) * 0.03f * _pace + Mathf.Sin(_time * 2) * 0.004f;
        _body.Position = new(0, bob, 0);
        _body.Rotation = new(_pace * 0.09f, 0, Mathf.Sin(_stride) * 0.045f * _pace);
        foreach (var (limb, phase, reach) in _limbs)
        {
            // A wurm's rings heave instead of swinging.
            if (reach < 0) limb.Position = limb.Position with { X = Mathf.Sin(_time * 3 - phase) * 0.035f, Y = Mathf.Max(0, Mathf.Sin(_time * 3.4f - phase)) * 0.05f };
            else limb.Rotation = new(Mathf.Sin(_stride + phase) * reach * _pace, 0, 0);
        }
    }
}
