using System.Collections.Generic;
using System.Linq;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// The island of one act: the land, the paths across it, and what waits at each stop. The land and the places are
/// the ones of the big map, only smaller.
/// </summary>
public partial class ActLand : Node3D
{
    private const float Wide = 0.42f; // How far plants keep away from the paths.
    private const float Gap = 0.19f; // Between two marks on a path.
    private static readonly StandardMaterial3D Painted = new() { VertexColorUseAsAlbedo = true, VertexColorIsSrgb = true, Roughness = 0.85f, MetallicSpecular = 0.3f };

    private readonly Land _land = new();
    private readonly Scenery _scenery = new();
    private readonly Dictionary<int, Figure> _foes = [];
    private readonly Dictionary<int, Node3D> _lids = [];
    private readonly Dictionary<int, Label3D> _names = [];
    private readonly Dictionary<int, Label3D> _abouts = [];
    private readonly Dictionary<int, MeshInstance3D> _rings = [];
    private readonly List<(OmniLight3D Light, Node3D Flame, float Phase)> _fires = [];
    private readonly StandardMaterial3D _ring = Glowing("ffcf6a", 1.1f), _marked = Glowing("fff0c0", 2.6f);
    private MultiMeshInstance3D? _dim, _bright;
    private float _time;

    public required ActView Act { get; init; }
    /// <summary>The stop the player looks at, or none.</summary>
    public int? Marked { get; set; }

    private static StandardMaterial3D Glowing(string color, float energy) => new() { AlbedoColor = new(color), EmissionEnabled = true, Emission = new(color), EmissionEnergyMultiplier = energy };

    public ActStop Stop(int id) => Act.Stops.First(s => s.Id == id);
    private static Vector2 At(ActStop stop) => new(stop.X + 0.5f, stop.Y + 0.5f);
    public Vector3 On(Vector2 spot) => _land.On(spot.X, spot.Y);

    /// <summary>Where the player stands at a stop. Whoever waits there needs the middle.</summary>
    public Vector2 Place(ActStop stop) => At(stop) - new Vector2(stop.Foe is not null ? 0.62f : stop.Kind is "camp" or "treasure" ? 0.4f : 0, 0);

    public override void _Ready()
    {
        var places = Act.Stops.Select(s => new Place(s.X, s.Y, KindOf(s), "", Act.Color)).ToArray();
        var map = new Journey { Width = Act.Width, Height = Act.Height, Terrain = Act.Terrain, Places = places, View = null! };
        _land.Build(map);
        AddChild(_land);
        var paths = Act.Stops.SelectMany(s => s.Next.Select(n => (From: At(s), To: At(Stop(n))))).ToArray();
        _scenery.Build(_land, map, spot => paths.Any(p => Geometry2D.GetClosestPointToSegment(spot, p.From, p.To).DistanceTo(spot) < Wide));
        AddChild(_scenery);
        _land.Reveal(Enumerable.Range(0, Act.Width * Act.Height), atOnce: true);
        foreach (var stop in Act.Stops) Build(stop);
        Show(Act);
    }

    /// <summary>What a stop looks like, in the words of the big map.</summary>
    private static string KindOf(ActStop stop) => stop.Kind switch { "shop" => "TOWN", "event" => "RUIN", "lair" => "DUNGEON", "castle" => "CASTLE", _ => "" };

    private void Build(ActStop stop)
    {
        var spot = On(At(stop));
        if (KindOf(stop) is { Length: > 0 } kind) _scenery.Show(new(stop.X, stop.Y, kind, "", Act.Color));
        if (stop.Kind == "camp") Camp(spot);
        if (stop.Kind == "treasure") Chest(stop.Id, spot);
        if (stop.Kind is "fight" or "lair" && !stop.Done)
        {
            // In front of its lair, not inside.
            var foe = new Figure { Who = stop.Foe!, Color = CardFaces.Tint(Act.Color), Position = spot + new Vector3(0, 0, stop.Kind == "lair" ? 0.18f : 0), Facing = new(-1, 0.55f) };
            AddChild(_foes[stop.Id] = foe);
        }
        if (stop.Kind == "shore") return;
        AddChild(_names[stop.Id] = Words(stop.Name, 30, spot));
        // Below the name, so that the way can be chosen by who stands on it.
        if (stop.About is not null) AddChild(_abouts[stop.Id] = Words(stop.About, 23, spot));
        var ring = new MeshInstance3D { Mesh = new TorusMesh { InnerRadius = 0.44f, OuterRadius = 0.50f, Rings = 40 }.Kept(), Position = spot + new Vector3(0, 0.05f, 0), Visible = false, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off };
        AddChild(_rings[stop.Id] = ring);
    }

    private static Label3D Words(string text, int size, Vector3 spot) => new()
    {
        Text = text, Position = spot + new Vector3(0, 0.04f, 0.52f), Billboard = BaseMaterial3D.BillboardModeEnum.Enabled, FixedSize = true, NoDepthTest = true,
        Font = CardFaces.BodyBold, FontSize = size, PixelSize = 0.0005f, OutlineSize = 11, RenderPriority = 2, OutlineRenderPriority = 1, OutlineModulate = new("120d14"),
        Offset = new(0, size < 30 ? -27 : 0),
    };

    private void Camp(Vector3 spot)
    {
        var camp = new Node3D { Position = spot };
        AddChild(camp);
        var wood = new Sculptor();
        Color bark = new("4a3322"), stone = new("6f6a64"), cloth = CardFaces.Tint(Act.Color).Darkened(0.25f);
        for (var i = 0; i < 4; i++) wood.At(new(0, 0.05f, 0), i * Mathf.Pi / 4 + 0.2f).Box(Vector3.Zero, new(0.26f, 0.045f, 0.045f), bark);
        for (var i = 0; i < 8; i++) wood.At(new(Mathf.Sin(i * Mathf.Pi / 4) * 0.19f, 0, Mathf.Cos(i * Mathf.Pi / 4) * 0.19f)).Ball(new(0, 0.02f, 0), new(0.05f, 0.045f, 0.05f), stone, 5);
        wood.At(new(0.3f, 0, -0.3f), 0.5f).Cone(0, 0.42f, 0.3f, 0, cloth, 4);
        camp.AddChild(new MeshInstance3D { Mesh = wood.Finish(Painted).Kept() });
        var flame = new Node3D { Position = new(0, 0.07f, 0) };
        camp.AddChild(flame);
        if (Battlefield.Mesh("Cave/cave_flame") is { } fire) flame.AddChild(new MeshInstance3D { Mesh = fire, Scale = Vector3.One * 1.5f, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });
        var light = new OmniLight3D { Position = new(0, 0.4f, 0.1f), LightColor = new("ff9550"), OmniRange = 1.9f, LightEnergy = 1.6f };
        camp.AddChild(light);
        _fires.Add((light, flame, spot.X * 3 + spot.Z));
    }

    private void Chest(int id, Vector3 spot)
    {
        if (Battlefield.Mesh("Cave/cave_chest") is not { } box || Battlefield.Mesh("Cave/cave_lid") is not { } top) return;
        var chest = new Node3D { Position = spot, Scale = Vector3.One * 1.2f, Rotation = new(0, -0.35f, 0) };
        AddChild(chest);
        chest.AddChild(new MeshInstance3D { Mesh = box, MaterialOverride = Painted });
        var lid = new Node3D { Position = new(0, 0.205f, -0.14f) };
        chest.AddChild(lid);
        lid.AddChild(new MeshInstance3D { Mesh = top, MaterialOverride = Painted });
        _lids[id] = lid;
    }

    /// <summary>Takes in where the player is now: what is behind them, and where they can go.</summary>
    public void Show(ActView act)
    {
        foreach (var stop in act.Stops)
        {
            if (_names.TryGetValue(stop.Id, out var name))
            {
                name.Visible = !stop.Done;
                name.Modulate = stop.Open || stop.Kind == "castle" ? new("fff1d0") : new(0.72f, 0.68f, 0.63f, 0.85f);
            }
            if (_rings.TryGetValue(stop.Id, out var ring)) ring.Visible = stop.Open;
            if (!stop.Done) continue;
            if (_foes.Remove(stop.Id, out var foe)) foe.QueueFree();
            if (_lids.TryGetValue(stop.Id, out var lid)) lid.RotationDegrees = new(-105, 0, 0);
        }
        Mark(act);
    }

    /// <summary>Marks the paths. Those the player can take next are lit.</summary>
    private void Mark(ActView act)
    {
        _dim?.QueueFree();
        _bright?.QueueFree();
        var open = act.Stops.Where(s => s.Open).Select(s => s.Id).ToHashSet();
        List<Vector3> far = [], next = [];
        foreach (var from in act.Stops)
        {
            foreach (var id in from.Next)
            {
                var (a, b) = (At(from), At(Stop(id)));
                var (long_, way) = (a.DistanceTo(b), (b - a).Normalized());
                for (var d = 0.55f; d < long_ - 0.5f; d += Gap) (from.Id == act.At && open.Contains(id) ? next : far).Add(On(a + way * d) + new Vector3(0, 0.035f, 0));
            }
        }
        AddChild(_dim = Dots(far, 0.036f, new StandardMaterial3D { AlbedoColor = new("cdbf9f"), Roughness = 1 }.Kept()));
        AddChild(_bright = Dots(next, 0.052f, _ring));
    }

    private static MultiMeshInstance3D Dots(List<Vector3> spots, float size, Material material)
    {
        var many = new MultiMesh
        {
            TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, InstanceCount = spots.Count,
            Mesh = new CylinderMesh { TopRadius = size, BottomRadius = size, Height = 0.02f, RadialSegments = 8, Rings = 1 }.Kept(),
        }.Kept();
        for (var i = 0; i < spots.Count; i++) many.SetInstanceTransform(i, new(Basis.Identity, spots[i]));
        return new() { Multimesh = many, MaterialOverride = material, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off };
    }

    public override void _Process(double delta)
    {
        _time += (float)delta;
        foreach (var (id, ring) in _rings)
        {
            if (!ring.Visible) continue;
            var marked = id == Marked;
            ring.MaterialOverride = marked ? _marked : _ring;
            ring.Scale = Vector3.One * (marked ? 1.12f + 0.05f * Mathf.Sin(_time * 5) : 1);
            _names[id].FontSize = marked ? 38 : 30;
        }
        foreach (var (light, flame, phase) in _fires)
        {
            var flicker = 1 + 0.12f * Mathf.Sin(_time * 8.1f + phase) + 0.08f * Mathf.Sin(_time * 13.3f + phase * 2);
            light.LightEnergy = 1.6f * flicker;
            flame.Scale = new(1, flicker, 1);
        }
    }
}
