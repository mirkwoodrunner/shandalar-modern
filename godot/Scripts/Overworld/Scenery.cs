using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>What stands on the land: trees, rocks and reeds, and the places once they are known.</summary>
public partial class Scenery : Node3D
{
    private const int Block = 6; // Tiles along one side.
    private static readonly Color Bark = new("4a3322"), Stone = new("8d8577"), Slate = new("4c4a55");
    private static readonly StandardMaterial3D Painted = new() { VertexColorUseAsAlbedo = true, VertexColorIsSrgb = true, Roughness = 0.9f, MetallicSpecular = 0.25f };
    private static readonly ShaderMaterial Leafy = new() { Shader = Held.Load<Shader>("res://Shaders/leaves.gdshader") };

    private static readonly StandardMaterial3D Dark = new() { VertexColorUseAsAlbedo = true, VertexColorIsSrgb = true, Roughness = 0.9f, AlbedoColor = new("6d6474") };
    private const float Size = 0.25f; // The models of places are four units wide for one tile.

    private readonly Dictionary<int, (Place Place, Node3D Node)> _places = [];
    private readonly List<Node3D> _sails = [];
    private Land _land = null!;

    /// <summary>A number from 0 to 1 that is always the same for the same spot. For looks only.</summary>
    private static float Chance(int x, int y, int i)
    {
        var h = unchecked((uint)(x * 374761393 + y * 668265263 + i * 1274126177));
        h = unchecked((h ^ (h >> 13)) * 1274126177u);
        return ((h ^ (h >> 16)) & 0xffffff) / (float)0x1000000;
    }

    /// <param name="clear">Where nothing may grow, apart from the places.</param>
    public void Build(Land land, Journey map, Func<Vector2, bool>? clear = null)
    {
        _land = land;
        // Nothing grows on a road either.
        var taken = map.Places.Select(p => (p.X, p.Y)).Concat(map.Roads.Select(t => (t % map.Width, t / map.Width))).ToHashSet();
        var spots = new Dictionary<(string Kind, int, int), List<(Transform3D At, Color Tone)>>(); // In blocks, so only those in view are drawn.
        for (var y = 0; y < map.Height; y++)
        {
            for (var x = 0; x < map.Width; x++)
            {
                if (!taken.Contains((x, y))) Plant(spots, map.Terrain[y][x], x, y, clear);
            }
        }
        var models = spots.Keys.Select(s => s.Kind).Distinct().ToDictionary(kind => kind, Shape);
        foreach (var ((kind, _, _), list) in spots)
        {
            var many = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, UseColors = true, Mesh = models[kind], InstanceCount = list.Count }.Kept();
            for (var i = 0; i < list.Count; i++)
            {
                many.SetInstanceTransform(i, list[i].At);
                many.SetInstanceColor(i, list[i].Tone);
            }
            AddChild(new MultiMeshInstance3D
            {
                Multimesh = many,
                MaterialOverride = Stiff(kind) ? Painted : Leafy,
                CastShadow = kind.Split('_')[0] is "grass" or "reed" or "pebble" ? GeometryInstance3D.ShadowCastingSetting.Off : GeometryInstance3D.ShadowCastingSetting.On,
            });
        }
    }

    private void Plant(Dictionary<(string, int, int), List<(Transform3D, Color)>> spots, string terrain, int x, int y, Func<Vector2, bool>? clear)
    {
        (string Kind, int Count, float Size)[] plan = terrain switch
        {
            "FOREST" => [("fir", 5, 0.95f), ("oak", 3, 0.85f), ("bush", 2, 1)],
            "PLAINS" => [("oak", Chance(x, y, 90) < 0.16f ? 1 : 0, 0.8f), ("bush", Chance(x, y, 91) < 0.4f ? 1 : 0, 0.9f), ("grass", 7, 1), ("pebble", Chance(x, y, 96) < 0.25f ? 1 : 0, 1)],
            "SWAMP" => [("dead", Chance(x, y, 92) < 0.6f ? 2 : 1, 1), ("reed", 6, 1), ("bush", Chance(x, y, 93) < 0.3f ? 1 : 0, 0.8f), ("mushroom", Chance(x, y, 97) < 0.4f ? 1 : 0, 1)],
            "MOUNTAIN" => [("rock", 3, 1), ("fir", Chance(x, y, 94) < 0.4f ? 2 : 0, 0.7f), ("pebble", Chance(x, y, 98) < 0.5f ? 1 : 0, 1)],
            "ISLAND" => [("palm", Chance(x, y, 95) < 0.7f ? 2 : 1, 1), ("bush", 1, 1), ("grass", 3, 1), ("pebble", Chance(x, y, 99) < 0.25f ? 1 : 0, 1)],
            _ => [],
        };
        var i = 0;
        foreach (var (kind, count, size) in plan)
        {
            for (var n = 0; n < count; n++, i += 5)
            {
                var (px, py) = (x + 0.04f + Chance(x, y, i) * 0.92f, y + 0.04f + Chance(x, y, i + 1) * 0.92f);
                var height = _land.At(px, py);
                if (height < 0.03f || clear?.Invoke(new(px, py)) == true) continue; // No trees in the sea.
                var scale = size * (0.7f + Chance(x, y, i + 2) * 0.55f);
                var basis = Basis.FromEuler(new(0, Chance(x, y, i + 3) * Mathf.Tau, 0)).Scaled(new(scale, scale * (0.9f + Chance(x, y, i + 4) * 0.25f), scale));
                var tone = Colors.White.Lerp(Stiff(kind) ? Colors.LightGray : new(1.25f, 1.05f, 0.7f), Chance(x, y, i + 2)) * (0.8f + Chance(x, y, i + 3) * 0.4f);
                var form = Forms(kind) == 1 ? 1 : 1 + (int)(Chance(x, y, i + 50) * 2);
                var block = ($"{kind}_{form}", x / Block, y / Block);
                if (!spots.TryGetValue(block, out var list)) spots[block] = list = [];
                list.Add((new(basis, new(px, height - 0.015f, py)), tone));
            }
        }
    }

    /// <summary>How many different models there are of a plant or a rock.</summary>
    private static int Forms(string kind) => kind is "reed" or "grass" or "mushroom" or "pebble" ? 1 : 2;

    /// <summary>Whether the wind leaves it alone.</summary>
    private static bool Stiff(string kind) => kind.Split('_')[0] is "rock" or "dead" or "mushroom" or "pebble";

    /// <summary>The model of a plant or a rock from its file or, without one, out of simple shapes.</summary>
    private static Mesh Shape(string kind)
    {
        if (Load($"Plants/plant_{kind}") is { } node)
        {
            var mesh = Meshes(node).First().Mesh.Kept();
            node.Free();
            return mesh;
        }
        return Model(kind.Split('_')[0]).Kept();
    }

    /// <summary>Plants of one kind at these spots, for a town.</summary>
    public static MultiMeshInstance3D Many(string kind, int form, List<Transform3D> spots)
    {
        var many = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, Mesh = Shape($"{kind}_{(Forms(kind) == 1 ? 1 : form + 1)}"), InstanceCount = spots.Count }.Kept();
        for (var i = 0; i < spots.Count; i++) many.SetInstanceTransform(i, spots[i]);
        return new() { Multimesh = many, MaterialOverride = Stiff(kind) ? Painted : Leafy };
    }

    /// <summary>The model from a file, or null without one.</summary>
    public static Node3D? Load(string file) =>
        ResourceLoader.Exists($"res://Models/{file}.glb") ? Held.Load<PackedScene>($"res://Models/{file}.glb")?.Instantiate<Node3D>() : null;

    private static IEnumerable<MeshInstance3D> Meshes(Node node) => node.FindChildren("*", "MeshInstance3D", owned: false).Cast<MeshInstance3D>();

    private static Mesh Model(string kind)
    {
        var s = new Sculptor();
        switch (kind)
        {
            case "fir":
                s.Cone(0, 0.16f, 0.03f, 0.025f, Bark, 5);
                s.Cone(0.10f, 0.24f, 0.17f, 0.04f, new("25432a"), 7).Cone(0.24f, 0.22f, 0.135f, 0.03f, new("2c4f2f"), 7).Cone(0.38f, 0.22f, 0.095f, 0, new("36603a"), 7);
                break;
            case "oak":
                s.Cone(0, 0.22f, 0.032f, 0.022f, Bark, 5);
                s.Ball(new(0, 0.31f, 0), new(0.16f, 0.13f, 0.16f), new("4b6a2a")).Ball(new(0.09f, 0.27f, 0.05f), new(0.11f, 0.09f, 0.11f), new("3f5c25")).Ball(new(-0.08f, 0.28f, -0.04f), new(0.11f, 0.1f, 0.12f), new("587a33"));
                break;
            case "palm":
                for (var i = 0; i < 4; i++) s.At(new(i * i * 0.012f, i * 0.1f, 0)).Cone(0, 0.115f, 0.026f, 0.02f, new("7b5d3a"), 5);
                for (var i = 0; i < 7; i++)
                {
                    s.At(new(0.12f, 0.41f, 0), Mathf.Tau * i / 7, 1.75f + i % 2 * 0.25f).Cone(0, 0.24f, 0.035f, 0, new("4f8a3c"), 3);
                }
                break;
            case "dead":
                s.Cone(0, 0.34f, 0.035f, 0.008f, new("4b4036"), 5);
                s.At(new(0, 0.17f, 0), 0.4f, 0.9f).Cone(0, 0.18f, 0.014f, 0.003f, new("4b4036"), 4);
                s.At(new(0, 0.22f, 0), 2.6f, 0.8f).Cone(0, 0.15f, 0.012f, 0.003f, new("4b4036"), 4);
                s.At(new(0, 0.12f, 0), 4.4f, 1.0f).Cone(0, 0.13f, 0.012f, 0.003f, new("4b4036"), 4);
                break;
            case "rock":
                s.Ball(new(0, 0.03f, 0), new(0.11f, 0.09f, 0.09f), new("7a6f64"), 5).Ball(new(0.09f, 0.01f, 0.06f), new(0.06f, 0.05f, 0.06f), new("6c625a"), 5);
                break;
            case "bush":
                s.Ball(new(0, 0.035f, 0), new(0.075f, 0.06f, 0.075f), new("4a662c"), 6).Ball(new(0.06f, 0.025f, 0.02f), new(0.05f, 0.045f, 0.05f), new("59753a"), 6);
                break;
            case "reed":
                for (var i = 0; i < 5; i++) s.At(new(Mathf.Sin(i * 2.4f) * 0.04f, 0, Mathf.Cos(i * 2.4f) * 0.04f), i * 2.4f, 0.12f).Cone(0, 0.15f + i * 0.012f, 0.007f, 0.002f, new("6d7038"), 3);
                break;
            default:
                for (var i = 0; i < 5; i++) s.At(new(Mathf.Sin(i * 2.4f) * 0.03f, 0, Mathf.Cos(i * 2.4f) * 0.03f), i * 2.4f, 0.35f).Cone(0, 0.065f, 0.008f, 0, new("8d8a3c"), 3);
                break;
        }
        return s.Finish(Stiff(kind) ? Painted : Leafy);
    }

    // -- Places ------------------------------------------------------------------------------------------------

    /// <summary>For the view of the whole land: places are larger there, and their small names give way to large ones.</summary>
    public bool FromAfar
    {
        set
        {
            foreach (var (_, node) in _places.Values)
            {
                node.Scale = Vector3.One * (value ? 2.2f : 1);
                foreach (var name in node.GetChildren().OfType<Label3D>()) name.Visible = !value;
            }
        }
    }

    /// <summary>Shows a place the first time it is seen, and again when it has changed.</summary>
    public void Show(Place place)
    {
        var key = place.Y * _land.Width + place.X;
        if (_places.TryGetValue(key, out var old))
        {
            if (old.Place == place) return;
            old.Node.QueueFree();
        }
        var node = new Node3D { Position = _land.On(place.X + 0.5, place.Y + 0.5) };
        node.AddChild(Modeled(place) ?? new MeshInstance3D { Mesh = PlaceModel(place).Kept() });
        if (place is { Kind: "CASTLE", Done: false }) node.AddChild(new OmniLight3D { Position = new(0, 0.5f, 0.35f), LightColor = CardFaces.Tint(place.Color ?? "").Lightened(0.3f), LightEnergy = 0.7f, OmniRange = 1.4f });
        if (place.Kind == "TOWN") node.AddChild(new OmniLight3D { Position = new(0, 0.35f, 0.1f), LightColor = place.Held is { } mage ? CardFaces.Tint(mage).Lightened(0.2f) : new("ffb765"), LightEnergy = place.Held is null ? 0.5f : 1.1f, OmniRange = 1.0f });
        // The name lies at the front edge, clear of the buildings and of whoever stands in the middle.
        node.AddChild(new Label3D
        {
            Text = place.Name, Position = new(0, 0.04f, 0.5f), Billboard = BaseMaterial3D.BillboardModeEnum.Enabled, FixedSize = true, NoDepthTest = true,
            Font = CardFaces.BodyBold, FontSize = 32, PixelSize = 0.0005f, OutlineSize = 11, RenderPriority = 2, OutlineRenderPriority = 1,
            Modulate = place.Done ? new("b5ab9c") : place.Held is { } holder ? CardFaces.Tint(holder).Lightened(0.55f) : new("fff1d0"), OutlineModulate = new("120d14"),
        });
        AddChild(node);
        _places[key] = (place, node);
        node.Scale = Vector3.One * 0.01f;
        CreateTween().TweenProperty(node, "scale", Vector3.One, 0.5).SetTrans(Tween.TransitionType.Back).SetEase(Tween.EaseType.Out);
    }

    /// <summary>The model of a place from its file, or null without one. Every castle has its own, and its own way to fall apart.</summary>
    private Node3D? Modeled(Place place)
    {
        // Towns are built the way their land asks for.
        var land = _land.TerrainAt(place.X, place.Y) is "FOREST" or "ISLAND" or "SWAMP" or "MOUNTAIN" ? _land.TerrainAt(place.X, place.Y).ToLowerInvariant() : "plains";
        var model = Load(place.Kind == "TOWN" ? $"Towns/town_{land}_{(int)(Chance(place.X, place.Y, 60) * 2) + 1}" : "Places/" + place.Kind switch
        {
            "CASTLE" => "castle_" + place.Color switch { "W" => "white", "U" => "azure", "B" => "shadow", "R" => "fire", _ => "root" } + (place.Done ? "_fallen" : ""),
            "RUIN" => "ruin_" + Ruin(place),
            _ => "dungeon_gate",
        });
        if (model is null) return null;
        model.Scale = Vector3.One * Size;
        _sails.AddRange(model.FindChildren("*_Sails", owned: false).Cast<Node3D>());
        if (place is not { Kind: "TOWN", Held: { } mage }) return model;
        // Under a mage the town goes dark, and only their banners have color.
        foreach (var mesh in Meshes(model)) mesh.MaterialOverride = Dark;
        foreach (var x in new[] { -0.2f, 0.2f })
        {
            if (Banner(mage) is not { } banner) break;
            // On the outer side of its pole, so that the visitor in the middle stays in view.
            banner.Position = new Vector3(x, 0, 0.1f) / Size;
            banner.Scale = new(Mathf.Sign(x), 1, 1);
            model.AddChild(banner);
        }
        return model;
    }

    /// <summary>What a mage raises over a town they hold.</summary>
    public static Node3D? Banner(string mage)
    {
        if (Load("Places/mage_banner") is not { } banner) return null;
        foreach (var mesh in Meshes(banner).Where(m => m.Name.ToString().EndsWith("Cloth")))
            mesh.MaterialOverride = new StandardMaterial3D { VertexColorUseAsAlbedo = true, VertexColorIsSrgb = true, Roughness = 0.9f, AlbedoColor = CardFaces.Tint(mage), CullMode = BaseMaterial3D.CullModeEnum.Disabled }.Kept();
        return banner;
    }

    public override void _Process(double delta)
    {
        // The windmills turn. A town that changed hands was built anew, without the old sails.
        _sails.RemoveAll(sails => !IsInstanceValid(sails));
        foreach (var sails in _sails) sails.RotateObjectLocal(Vector3.Back, (float)delta * 0.45f);
    }

    /// <summary>What is left of a ruin goes by its name.</summary>
    private static string Ruin(Place place)
    {
        bool Says(params string[] words) => words.Any(w => place.Name.Contains(w, StringComparison.OrdinalIgnoreCase));
        if (Says("Obelisk", "Monolith")) return "obelisk";
        if (Says("Arch", "Gate", "Threshold", "Rampart", "Vault")) return "arch";
        if (Says("Tower", "Spire", "Keep", "Citadel", "Bastion", "Outpost", "Cistern")) return "tower";
        return "columns";
    }

    /// <summary>Each leaves the middle and the front of its tile open, where a visitor stands.</summary>
    private static ArrayMesh PlaceModel(Place place)
    {
        var s = new Sculptor();
        switch (place.Kind)
        {
            case "TOWN":
                Color[] roofs = [new("9c4a2f"), new("7d3b2c"), new("5b6b7c"), new("a8623a")];
                Color wall = new("d9c8a3");
                // Under a mage the town goes dark, and only their banners have color.
                if (place.Held is not null) (roofs, wall) = ([new("38323a"), new("2f2b33"), new("453c40"), new("332f3a")], new("8d8272"));
                (float X, float Z, float Turn, float W, float H, float D)[] houses =
                [
                    (-0.33f, -0.28f, 0.5f, 0.21f, 0.17f, 0.24f), (0.32f, -0.3f, -0.5f, 0.21f, 0.16f, 0.26f), (-0.37f, 0.08f, 1.4f, 0.18f, 0.14f, 0.2f),
                    (0.38f, 0.05f, -1.4f, 0.18f, 0.14f, 0.22f), (0.09f, -0.4f, 0.05f, 0.17f, 0.2f, 0.17f),
                ];
                var turn = Mathf.PosMod(place.X * 7 + place.Y * 3, 4);
                for (var i = 0; i < houses.Length; i++)
                {
                    var h = houses[i];
                    s.At(new(h.X, 0, h.Z), h.Turn).House(new(h.W, h.H, h.D), wall.Lerp(new("b9a27c"), i % 3 * 0.3f), roofs[(i + turn) % 4]);
                }
                s.At(new(-0.1f, 0, -0.42f)).Box(new(0, 0.18f, 0), new(0.12f, 0.36f, 0.12f), Stone.Lightened(0.15f)).Cone(0.36f, 0.24f, 0.105f, 0, new("4f5d72"), 4);
                s.At(new(0, 0, -0.12f)).Cone(0, 0.045f, 0.06f, 0.06f, Stone, 8, new("3b6d86"));
                // The mage's banners stand over a town they hold.
                if (place.Held is { } mage)
                    foreach (var x in new[] { -0.2f, 0.2f })
                        s.At(new(x, 0, 0.1f)).Box(new(0, 0.38f, 0), new(0.02f, 0.76f, 0.02f), Bark).Box(new(0.1f, 0.6f, 0), new(0.18f, 0.28f, 0.012f), CardFaces.Tint(mage).Lightened(0.15f));
                break;
            case "CASTLE":
                var flag = place.Done ? new("4b4744") : place.Color == "W" ? new("d3a63f") : CardFaces.Tint(place.Color ?? "").Lightened(0.1f);
                var stone = place.Color == "B" ? new("5c5763") : place.Color == "R" ? new("8a6a58") : place.Color == "W" ? new("aba391") : Stone;
                foreach (var (x, z) in new[] { (-0.4f, -0.42f), (0.4f, -0.42f), (-0.4f, -0.06f), (0.4f, -0.06f) }) s.At(new(x, 0, z)).Tower(0.5f, 0.085f, stone, flag);
                s.At(Vector3.Zero).Box(new(0, 0.17f, -0.42f), new(0.8f, 0.34f, 0.07f), stone).Box(new(-0.4f, 0.17f, -0.24f), new(0.07f, 0.34f, 0.36f), stone).Box(new(0.4f, 0.17f, -0.24f), new(0.07f, 0.34f, 0.36f), stone);
                s.Box(new(-0.25f, 0.17f, -0.06f), new(0.3f, 0.34f, 0.07f), stone).Box(new(0.25f, 0.17f, -0.06f), new(0.3f, 0.34f, 0.07f), stone);
                s.Box(new(0, 0.2f, -0.05f), new(0.24f, 0.44f, 0.11f), stone.Lightened(0.06f)).Box(new(0, 0.1f, 0.008f), new(0.12f, 0.2f, 0.01f), new("1c1412"));
                // Nobody has lived here since the mage fell, so the keep has lost its top.
                if (place.Done) { s.At(new(0, 0, -0.26f)).Tower(0.5f, 0.15f, stone.Darkened(0.25f)); break; }
                s.At(new(0, 0, -0.26f)).Tower(0.86f, 0.15f, stone.Lightened(0.05f), flag);
                s.Box(new(0, 1.55f, 0), new(0.012f, 0.3f, 0.012f), Bark).Box(new(0.09f, 1.64f, 0), new(0.17f, 0.1f, 0.01f), flag.Lightened(0.2f));
                break;
            case "RUIN":
                var old = new Color("8f8a74");
                (float X, float Z, float H)[] columns = [(-0.32f, -0.3f, 0.42f), (-0.11f, -0.36f, 0.5f), (0.12f, -0.36f, 0.2f), (0.33f, -0.3f, 0.46f), (-0.4f, -0.05f, 0.14f), (0.4f, -0.02f, 0.3f)];
                foreach (var c in columns) s.At(new(c.X, 0, c.Z)).Box(new(0, 0.02f, 0), new(0.13f, 0.04f, 0.13f), old.Darkened(0.15f)).Cone(0.03f, c.H, 0.045f, 0.038f, old, 8);
                s.At(new(-0.215f, 0.55f, -0.33f), 0.28f, 0).Box(Vector3.Zero, new(0.34f, 0.055f, 0.1f), old.Lightened(0.05f));
                s.At(new(0.2f, 0.04f, 0.02f), 0.9f, 1.57f).Cone(-0.15f, 0.3f, 0.042f, 0.038f, old.Darkened(0.08f), 8);
                s.At(new(0, 0.01f, -0.2f)).Box(Vector3.Zero, new(0.6f, 0.03f, 0.36f), old.Darkened(0.2f)).Ball(new(0.3f, 0.02f, 0.3f), new(0.05f, 0.04f, 0.05f), old, 5);
                break;
            default:
                s.Ball(new(0, 0.05f, -0.26f), new(0.38f, 0.34f, 0.24f), new("5f574e"), 7).Ball(new(-0.25f, 0.02f, -0.15f), new(0.16f, 0.18f, 0.16f), new("6b6157"), 6);
                s.Box(new(0, 0.12f, -0.05f), new(0.26f, 0.28f, 0.06f), Slate).Box(new(0, 0.1f, -0.015f), new(0.16f, 0.2f, 0.01f), new("060407"));
                break;
        }
        return s.Finish(Painted);
    }
}
