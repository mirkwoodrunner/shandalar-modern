using System.Collections.Generic;
using System.Linq;
using Godot;

namespace ShandalarModern;

/// <summary>
/// Where a duel is fought: the ground under the cards, what stands around it, and the light. The cards lie in the
/// middle, so everything that has a height keeps to the edges of the picture.
/// </summary>
public partial class Battlefield : Node3D
{
    /// <summary>The ground, in the order of ground.gdshader. Anything else is the plain stone table.</summary>
    public static readonly string[] Kinds = ["PLAINS", "FOREST", "SWAMP", "MOUNTAIN", "ISLAND", "CASTLE", "DUNGEON", "INN"];

    /// <param name="Sun">Its color and strength.</param>
    /// <param name="Air">The light from everywhere, and its strength.</param>
    private sealed record Look(string Sun, float Bright, string Air, float Soft, (string Model, int Count, float Size)[] Things);

    /// <summary>The stone table, as it is lit in Duel.tscn.</summary>
    private static readonly Look Plain = new("ffedd1", 1.15f, "9e99b8", 0.55f, []);

    private static readonly Dictionary<string, Look> Looks = new()
    {
        ["PLAINS"] = new("ffe6b4", 1.45f, "9fb0cc", 0.62f, [("Plants/plant_oak_1", 9, 3.4f), ("Plants/plant_oak_2", 7, 3.2f), ("Plants/plant_bush_1", 9, 3f), ("Plants/plant_grass_1", 46, 3.4f), ("Plants/plant_pebble_1", 6, 3f)]),
        ["FOREST"] = new("e9f0b4", 1.15f, "7f9c8c", 0.58f, [("Plants/plant_fir_1", 24, 4.2f), ("Plants/plant_fir_2", 20, 4f), ("Plants/plant_oak_1", 16, 3.8f), ("Plants/plant_bush_1", 9, 3f), ("Plants/plant_bush_2", 9, 3f), ("Plants/plant_mushroom_1", 7, 3f)]),
        ["SWAMP"] = new("b9cfae", 0.80f, "71897f", 0.62f, [("Plants/plant_dead_1", 18, 4.4f), ("Plants/plant_dead_2", 16, 4.2f), ("Plants/plant_reed_1", 44, 3.6f), ("Plants/plant_mushroom_1", 9, 3.2f), ("Plants/plant_bush_2", 5, 2.6f)]),
        ["MOUNTAIN"] = new("ffd9b0", 1.30f, "8b93b4", 0.52f, [("Plants/plant_rock_1", 17, 6f), ("Plants/plant_rock_2", 15, 5.4f), ("Plants/plant_fir_2", 4, 3f), ("Plants/plant_pebble_1", 18, 4f)]),
        ["ISLAND"] = new("fff0cf", 1.45f, "93bcd6", 0.66f, [("Plants/plant_palm_1", 6, 4f), ("Plants/plant_palm_2", 6, 3.8f), ("Plants/plant_bush_1", 5, 2.8f), ("Plants/plant_grass_1", 12, 3f), ("Plants/plant_rock_2", 4, 3.4f)]),
        ["CASTLE"] = new("ffe2c0", 0.95f, "8f88b0", 0.50f, []),
        ["DUNGEON"] = new("9fc0d2", 0.62f, "5f8a9c", 0.62f, [("Plants/plant_mushroom_1", 6, 3f), ("Plants/plant_pebble_1", 12, 3.4f)]),
        ["INN"] = new("ffdcb4", 0.72f, "9d93a0", 0.58f, []),
    };

    private static readonly StandardMaterial3D Painted = new() { VertexColorUseAsAlbedo = true, VertexColorIsSrgb = true, Roughness = 0.88f, MetallicSpecular = 0.3f };
    private static readonly ShaderMaterial Leafy = new() { Shader = Held.Load<Shader>("res://Shaders/leaves.gdshader") };
    private static ImageTexture? _clouds;

    private readonly List<(OmniLight3D Light, float Energy, Node3D? Flame, float Phase)> _fires = [];
    private float _time;

    /// <summary>One of <see cref="Kinds"/>, or null for the plain table.</summary>
    public required string? Kind { get; init; }
    /// <summary>Whose castle it is: W, U, B, R or G, or empty for nobody of one color.</summary>
    public string Color { get; init; } = "";
    /// <summary>The ground, once this is in the tree.</summary>
    public ShaderMaterial Ground { get; private set; } = null!;

    public required MeshInstance3D Table { get; init; }
    public required DirectionalLight3D Sun { get; init; }
    public required Environment Air { get; init; }

    /// <summary>The land where this color is at home, or a castle for the deck of a mage.</summary>
    public static (string? Kind, string Color) HomeOf(string deck, string color) => color switch
    {
        _ when deck.StartsWith("BOSS_") => ("CASTLE", color),
        "W" => ("PLAINS", ""), "U" => ("ISLAND", ""), "B" => ("SWAMP", ""), "R" => ("MOUNTAIN", ""), "G" => ("FOREST", ""),
        _ => (null, ""),
    };

    /// <summary>A number from 0 to 1 that is always the same for the same thing. For looks only.</summary>
    private static float Chance(int thing, int i)
    {
        var h = unchecked((uint)(thing * 374761393 + i * 668265263));
        h = unchecked((h ^ (h >> 13)) * 1274126177u);
        return ((h ^ (h >> 16)) & 0xffffff) / (float)0x1000000;
    }

    /// <summary>How far to the side the picture reaches at this depth, on a screen like the Steam Deck's.</summary>
    private static float Edge(float z) => (11.42f + 0.423f * (5.9f - z)) * 0.535f;

    public override void _Ready()
    {
        var look = Looks.GetValueOrDefault(Kind ?? "") ?? Plain;
        (Sun.LightColor, Sun.LightEnergy) = (new(look.Sun), look.Bright);
        (Air.AmbientLightColor, Air.AmbientLightEnergy) = (new(look.Air), look.Soft);
        if (look == Plain)
        {
            Ground = (ShaderMaterial)Table.Mesh.SurfaceGetMaterial(0);
            Table.MaterialOverride = null;
            return;
        }
        _clouds ??= Land.Clouds();
        Ground = new ShaderMaterial { Shader = Held.Load<Shader>("res://Shaders/ground.gdshader") }.Kept();
        Ground.SetShaderParameter("kind", System.Array.IndexOf(Kinds, Kind) + 1);
        Ground.SetShaderParameter("clouds", _clouds);
        Ground.SetShaderParameter("livery", Livery);
        Table.MaterialOverride = Ground;
        var i = 0;
        foreach (var (model, count, size) in look.Things) Scatter(model, count, size, ref i);
        if (Kind == "CASTLE") Hall();
        if (Kind == "DUNGEON") Vault();
        if (Kind == "INN") Taproom();
    }

    private Color Livery => Color switch
    {
        "W" => new("cfa84a"), "U" => new("2f62b8"), "B" => new("5d3a80"), "R" => new("b3271c"), "G" => new("2f7a3a"), _ => new("7a2a55"),
    };

    // -- What stands around ------------------------------------------------------------------------------------

    /// <summary>Spreads copies of a model around the cards. The small ones come closer.</summary>
    private void Scatter(string model, int count, float size, ref int seed)
    {
        if (Mesh(model) is not { } mesh) return;
        var low = model.Contains("grass") || model.Contains("pebble") || model.Contains("reed") || model.Contains("mushroom");
        var stiff = low && !model.Contains("grass") && !model.Contains("reed") || model.Contains("rock") || model.Contains("dead");
        var many = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, UseColors = true, Mesh = mesh, InstanceCount = count }.Kept();
        for (var n = 0; n < count; n++, seed++)
        {
            var thing = seed;
            float C(int i) => Chance(thing, i);
            // Along the far edge, or along one of the sides. Some stand outside the picture, for wider screens.
            var far = C(0) < 0.5f;
            var out_ = Mathf.Pow(C(2), 1.6f);
            float x, z;
            if (far && Kind != "ISLAND") (x, z) = (Mathf.Lerp(-12, 12, C(1)), (low ? -4.95f : -5.25f) - out_ * 2.6f);
            else
            {
                z = Mathf.Lerp(Kind == "ISLAND" ? -3.6f : -6, 4.6f, C(1));
                x = Mathf.Max(Edge(z) + (low ? -0.55f : -0.4f) + out_ * 3.2f, 7.05f) * (C(3) < 0.5f ? -1 : 1);
            }
            var scale = size * (0.7f + C(4) * 0.55f);
            var basis = Basis.FromEuler(new(0, C(5) * Mathf.Tau, 0)).Scaled(Vector3.One * scale);
            many.SetInstanceTransform(n, new(basis, new(x, -0.02f, z)));
            many.SetInstanceColor(n, Colors.White * (0.42f + C(6) * 0.26f));
        }
        AddChild(new MultiMeshInstance3D { Multimesh = many, MaterialOverride = stiff ? Painted : Leafy });
    }

    /// <summary>The mage's hall: pillars, and their colors between them.</summary>
    private void Hall()
    {
        Color stone = new("5f5a68"), trim = new("7a6034");
        var pillar = new Sculptor().Box(new(0, 0.14f, 0), new(1.15f, 0.28f, 1.15f), stone.Darkened(0.2f)).Cone(0.28f, 0.16f, 0.5f, 0.42f, trim, 12)
            .Cone(0.44f, 3.4f, 0.4f, 0.36f, stone, 12).Finish(Painted).Kept();
        foreach (var side in new[] { -1, 1 })
        {
            foreach (var z in new[] { -5.3f, -1.5f, 2.3f }) Stand(pillar, new(side * Mathf.Max(Edge(z) - 0.15f, 7.35f), 0, z));
            Stand(pillar, new(side * 4.6f, 0, -5.75f));
            Banner(new(side * 6.5f, 0, -5.5f), side);
            Fire(new(side * 3.15f, 0, -5.55f), new("ffb060"), 1.5f, brazier: true);
        }
    }

    /// <summary>The walls of a dungeon, as rough as those the player has walked past.</summary>
    private void Vault()
    {
        const float Size = 2.4f;
        for (var i = -5; i <= 5; i++)
            if (Mesh($"Cave/cave_wall_{1 + (int)(Chance(i + 50, 0) * 4)}") is { } wall)
                Stand(wall, new(i * Size, 0, -6.55f), Size, (int)(Chance(i + 50, 1) * 4) * Mathf.Pi / 2);
        foreach (var side in new[] { -1, 1 })
        {
            foreach (var z in new[] { -4.4f, -2f, 0.4f, 2.8f, 5.2f })
                if (Mesh($"Cave/cave_wall_{1 + (int)(Chance((int)(z * 10), side + 5) * 4)}") is { } wall)
                    Stand(wall, new(side * Mathf.Max(Edge(z) + 0.85f, 8.3f), 0, z), Size, (int)(Chance((int)(z * 10), side + 9) * 4) * Mathf.Pi / 2);
            Fire(new(side * 4.9f, 0.55f, -5.2f), new("ff9550"), 2.2f, brazier: false);
        }
    }

    /// <summary>
    /// The taproom of an inn: the fire behind whoever plays against the player, the bar across from it, and the tables
    /// pushed aside to make room. The camera looks down, so there are no walls to see.
    /// </summary>
    private void Taproom()
    {
        void Put(string model, float x, float z, float turn, float size = 1)
        {
            if (Mesh($"Inn/inn_{model}") is { } mesh) Stand(mesh, new(x, 0, z), size, Mathf.DegToRad(turn));
        }
        Put("counter", -5.2f, -5.2f, 0);
        Put("hearth", 6.1f, -4.95f, 0, 0.9f);
        foreach (var (x, z, size, light) in new[] { (6.1f, -5.12f, 1.15f, 2.2f), (5.74f, -5.22f, 0.8f, 0), (6.48f, -5.2f, 0.9f, 0) }) Fire(new(x, 0.12f, z), new("ff9a48"), light, brazier: null, size);
        Put("cat", 3.35f, -4.45f, 25);
        // At the sides, but clear of every place where the Board puts cards.
        Put("table_long", -Edge(-2) + 0.1f, -2, 90);
        Put("table_round", -Edge(2.4f) - 0.85f, 2.4f, 55);
        Put("casks", Edge(2.7f) + 0.35f, 2.7f, -90);
        foreach (var (x, z) in new[] { (-Edge(-2), -2), (-Edge(2.4f) - 0.4f, 2.4f), (-4.5f, -4.6f) }) Glow(new(x, 1.7f, z), new("ffbe70"), 0.9f, 4);
    }

    /// <summary>The light of a candle, without the candle.</summary>
    private void Glow(Vector3 at, Color color, float energy, float range)
    {
        var light = new OmniLight3D { Position = at, LightColor = color, OmniRange = range, OmniAttenuation = 1.3f, LightEnergy = energy };
        AddChild(light);
        _fires.Add((light, energy, null, at.X * 3 + at.Z));
    }

    private MeshInstance3D Stand(Mesh mesh, Vector3 at, float size = 1, float turn = 0)
    {
        var node = new MeshInstance3D { Mesh = mesh, MaterialOverride = Painted, Position = at, Scale = Vector3.One * size, Rotation = new(0, turn, 0) };
        AddChild(node);
        return node;
    }

    private void Banner(Vector3 at, int side)
    {
        if (!ResourceLoader.Exists("res://Models/Places/mage_banner.glb")) return;
        var banner = Held.Load<PackedScene>("res://Models/Places/mage_banner.glb").Instantiate<Node3D>();
        (banner.Position, banner.Scale) = (at, new(-side * 0.75f, 0.75f, 0.75f));
        foreach (var cloth in banner.FindChildren("*", "MeshInstance3D", owned: false).Cast<MeshInstance3D>().Where(m => m.Name.ToString().EndsWith("Cloth")))
            cloth.MaterialOverride = new StandardMaterial3D { VertexColorUseAsAlbedo = true, VertexColorIsSrgb = true, Roughness = 0.9f, AlbedoColor = Livery, CullMode = BaseMaterial3D.CullModeEnum.Disabled }.Kept();
        AddChild(banner);
    }

    /// <param name="brazier">False for a torch, and null for a fire that has its own place.</param>
    private void Fire(Vector3 at, Color color, float energy, bool? brazier, float size = 1)
    {
        var node = new Node3D { Position = at };
        AddChild(node);
        var flame = new Node3D { Position = new(0, brazier switch { true => 0.62f, false => 0.35f, _ => 0.2f }, 0) };
        if (brazier is true) node.AddChild(new MeshInstance3D { Mesh = new Sculptor().Cone(0, 0.5f, 0.1f, 0.07f, new("33393e"), 8).Cone(0.45f, 0.2f, 0.16f, 0.36f, new("4a4038"), 10, new("ff8a3a")).Finish(Painted).Kept() });
        else if (brazier is false && Mesh("Cave/cave_torch") is { } torch) node.AddChild(new MeshInstance3D { Mesh = torch, MaterialOverride = Painted, Scale = Vector3.One * 3 });
        node.AddChild(flame);
        if (Mesh("Cave/cave_flame") is { } fire) flame.AddChild(new MeshInstance3D { Mesh = fire, Scale = Vector3.One * 3.2f * size, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });
        var light = new OmniLight3D { Position = new(0, 1.3f, 0.7f), LightColor = color, OmniRange = 6.5f, OmniAttenuation = 1.3f, LightEnergy = energy };
        light.Visible = energy > 0;
        node.AddChild(light);
        _fires.Add((light, energy, flame, at.X * 3));
    }

    /// <summary>The first mesh of a model from its file, or null without one.</summary>
    public static Mesh? Mesh(string model)
    {
        var file = $"res://Models/{model}.glb";
        if (!ResourceLoader.Exists(file) || Held.Load<PackedScene>(file)?.Instantiate() is not { } node) return null;
        var mesh = node.FindChildren("*", "MeshInstance3D", owned: false).Cast<MeshInstance3D>().First().Mesh;
        node.Free();
        return mesh;
    }

    public override void _Process(double delta)
    {
        _time += (float)delta;
        foreach (var (light, energy, flame, phase) in _fires)
        {
            var flicker = 1 + 0.10f * Mathf.Sin(_time * 8.1f + phase) + 0.07f * Mathf.Sin(_time * 13.3f + phase * 2);
            light.LightEnergy = energy * flicker;
            if (flame is not null) flame.Scale = new(1, flicker, 1);
        }
    }
}
