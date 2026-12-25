using System;
using System.Collections.Generic;
using System.Linq;
using Godot;

namespace ShandalarModern;

/// <summary>
/// The view behind the title screen: the player's wizard on a cliff in the evening, looking over the sea at the five
/// castles. Everything in it is a model from the map. It turns to the castle of a color with <see cref="Look"/>.
/// </summary>
public partial class Vista : Node3D
{
    /// <summary>One castle on its island. The angle is in degrees to the right of straight ahead.</summary>
    private sealed record Isle(string Color, string Castle, float Angle, float Away, Color Grass, Color Rock, Color Light, string[] Plants);

    private static readonly Isle[] Isles =
    [
        new("W", "white", -17.5f, 47, new("8f9a5c"), new("b3a68c"), new("ffe9b8"), ["oak_1", "oak_2", "bush_1"]),
        new("U", "azure", -8, 58, new("5d8a78"), new("6f7f92"), new("66b8ff"), ["palm_1", "palm_2", "rock_1"]),
        new("B", "shadow", 1.5f, 66, new("3b3a40"), new("2f2b36"), new("a86cf0"), ["dead_1", "dead_2", "rock_2"]),
        new("R", "fire", 10.5f, 57, new("5e4436"), new("4a3530"), new("ff7030"), ["dead_2", "rock_1", "rock_2"]),
        new("G", "root", 19.5f, 48, new("3f6e34"), new("5c5140"), new("8cf070"), ["fir_1", "fir_2", "bush_2"]),
    ];

    private static readonly StandardMaterial3D Ground = new() { VertexColorUseAsAlbedo = true, VertexColorIsSrgb = true, Roughness = 0.95f, MetallicSpecular = 0.2f };
    private static readonly Vector3 Eye = new(0, 4.4f, 0), Near = new(0, 6.2f, -13);
    private const float Ahead = -5.5f; // Where it looks by itself, in degrees. The menu covers the left side.

    private readonly Camera3D _camera = new() { Fov = 38, Near = 0.3f, Far = 600 };
    private readonly Dictionary<string, OmniLight3D> _lights = [];
    private readonly List<(Node3D Part, Vector3 Axis, float Speed, float Reach, Vector3 Start)> _sways = [];
    private string? _color;
    private float _close;
    private float _angle = Ahead;
    private float _time;

    /// <summary>The colors of the mages the saved campaign has defeated. Their castles are in ruins.</summary>
    public string[] Fallen { get; init; } = [];

    /// <summary>Turns to the castle of this color, or back to all of them.</summary>
    public void Look(string? color) => _color = color;

    public override void _Ready()
    {
        // The environment belongs to the camera, so it never meets the one of the map or of a duel.
        _camera.Environment = new Godot.Environment
        {
            BackgroundMode = Godot.Environment.BGMode.Sky,
            Sky = new Sky { SkyMaterial = new ShaderMaterial { Shader = Held.Load<Shader>("res://Shaders/dusk_sky.gdshader") }.Kept(), RadianceSize = Sky.RadianceSizeEnum.Size64, ProcessMode = Sky.ProcessModeEnum.Quality }.Kept(),
            AmbientLightSource = Godot.Environment.AmbientSource.Color, AmbientLightColor = new("8f86c8"), AmbientLightEnergy = 0.55f,
            // Mirroring a moving sky in every surface costs a lot and shows nothing on painted models.
            ReflectedLightSource = Godot.Environment.ReflectionSource.Disabled,
            TonemapMode = Godot.Environment.ToneMapper.Aces, TonemapExposure = 1.15f,
            GlowEnabled = true, GlowIntensity = 0.55f, GlowBloom = 0.04f, GlowHdrThreshold = 1,
            FogEnabled = true, FogLightColor = new("8a4f5c"), FogDensity = 0.0065f, FogSkyAffect = 0,
        }.Kept();
        _camera.Position = Eye;
        AddChild(_camera);
        _camera.MakeCurrent();

        // The sun is low behind the castles. A pale light from behind the viewer keeps their colors.
        AddChild(new DirectionalLight3D { RotationDegrees = new(-9, 172, 0), LightColor = new("ff9a58"), LightEnergy = 1.9f });
        AddChild(new DirectionalLight3D { RotationDegrees = new(-32, -34, 0), LightColor = new("b9b4e8"), LightEnergy = 0.75f, ShadowEnabled = true, DirectionalShadowMaxDistance = 90 });

        AddChild(new MeshInstance3D
        {
            Mesh = new PlaneMesh { Size = new(900, 900), Material = new ShaderMaterial { Shader = Held.Load<Shader>("res://Shaders/dusk_sea.gdshader") }.Kept() }.Kept(),
            Position = new(0, 0, -300), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
        });
        for (var i = 0; i < Isles.Length; i++) Raise(Isles[i], i + 1);
        Cliff();
    }

    private static Vector3 At(float angle, float away) => new(Mathf.Sin(Mathf.DegToRad(angle)) * away, 0, -Mathf.Cos(Mathf.DegToRad(angle)) * away);

    /// <summary>The angle that shows a castle from up close, to the right of the menu.</summary>
    private static float Beside(Isle isle)
    {
        var way = At(isle.Angle, isle.Away) - Near;
        return Mathf.RadToDeg(Mathf.Atan2(way.X, -way.Z)) - 9.5f;
    }

    private static Node3D Model(string file) => Held.Load<PackedScene>($"res://Models/{file}.glb").Instantiate<Node3D>();

    private void Raise(Isle isle, int seed)
    {
        const float Size = 1.55f; // The castles are four units wide.
        var spot = new Node3D { Position = At(isle.Angle, isle.Away), RotationDegrees = new(0, -isle.Angle, 0) };
        AddChild(spot);
        var land = new Rise { Wide = 8.4f, Top = 4.4f, High = 2.6f, Grass = isle.Grass, Rock = isle.Rock, Seed = seed };
        spot.AddChild(new MeshInstance3D { Mesh = land.Build(Ground) });
        var castle = Model($"Places/castle_{isle.Castle}{(Fallen.Contains(isle.Color) ? "_fallen" : "")}");
        (castle.Position, castle.Scale) = (new(0, land.HeightAt(Vector2.Zero) + 0.25f, 1.15f * Size), Vector3.One * Size);
        spot.AddChild(castle);

        var random = new RandomNumberGenerator { Seed = (ulong)(seed * 77) };
        for (var i = 0; i < 26; i++)
        {
            var way = Vector2.Right.Rotated(random.Randf() * Mathf.Tau);
            var place = way * random.RandfRange(3.7f, 5.6f);
            // Not in front of the gate.
            if (place.Y > 0 && Mathf.Abs(place.X) < 1.6f) continue;
            var plant = Model($"Plants/plant_{isle.Plants[i % isle.Plants.Length]}");
            (plant.Position, plant.Rotation, plant.Scale) = (new(place.X, land.HeightAt(place) - 0.05f, place.Y), new(0, random.Randf() * Mathf.Tau, 0), Vector3.One * random.RandfRange(2.2f, 3.6f));
            spot.AddChild(plant);
        }

        for (var i = 0; i < 2; i++) Mist(spot, new(i * 4 - 2, 1.1f, 8.6f + i), new(30, 4.6f), new(isle.Light.Lerp(new("b07a88"), 0.72f), 0.34f), seed * 3 + i);
        // Nobody is left to light a fallen castle, just like on the map.
        if (Fallen.Contains(isle.Color)) return;
        var light = new OmniLight3D { LightColor = isle.Light, OmniRange = 15, OmniAttenuation = 1.2f, LightEnergy = 1, Position = new(0, 5.5f, 6.5f) };
        spot.AddChild(light);
        _lights[isle.Color] = light;
    }

    private static void Mist(Node3D parent, Vector3 at, Vector2 size, Color tint, float seed)
    {
        var material = new ShaderMaterial { Shader = Held.Load<Shader>("res://Shaders/dusk_mist.gdshader") }.Kept();
        material.SetShaderParameter("tint", tint);
        material.SetShaderParameter("seed", seed * 11.3f);
        parent.AddChild(new MeshInstance3D { Mesh = new QuadMesh { Size = size, Material = material }.Kept(), Position = at, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });
    }

    /// <summary>The cliff in front, with the wizard on it.</summary>
    private void Cliff()
    {
        var cliff = new Node3D { Position = At(12.8f, 11.2f) };
        AddChild(cliff);
        var land = new Rise { Wide = 5.2f, Top = 3.1f, High = 1.55f, Grass = new("4f6138"), Rock = new("574c4a"), Seed = 9, Rough = 0.16f };
        cliff.AddChild(new MeshInstance3D { Mesh = land.Build(Ground) });
        var random = new RandomNumberGenerator { Seed = 5 };
        for (var i = 0; i < 60; i++)
        {
            var place = Vector2.Right.Rotated(random.Randf() * Mathf.Tau) * random.RandfRange(0.7f, 2.9f);
            var tuft = Model($"Plants/plant_{(i % 9 == 0 ? "rock_1" : i % 7 == 0 ? "bush_1" : i % 11 == 0 ? "pebble_1" : "grass_1")}");
            (tuft.Position, tuft.Rotation, tuft.Scale) = (new(place.X, land.HeightAt(place) - 0.03f, place.Y), new(0, random.Randf() * Mathf.Tau, 0), Vector3.One * random.RandfRange(1.7f, 3));
            cliff.AddChild(tuft);
        }
        var wizard = Model("wizard");
        // The model faces the viewer, so this turns it to the castles.
        (wizard.Position, wizard.RotationDegrees) = (new(0, land.HeightAt(Vector2.Zero), 0), new(0, 196, 0));
        cliff.AddChild(wizard);
        Sway(wizard, "Cloak", Vector3.Right, 1.1f, 0.045f);
        Sway(wizard, "Mantle", Vector3.Right, 1.1f, 0.012f);
        Sway(wizard, "Head", Vector3.Up, 0.23f, 0.16f);
        // The staff's orb lights the grass.
        if (wizard.FindChild("*_Orb", owned: false) is Node3D orb) orb.AddChild(new OmniLight3D { LightColor = new("8fd4ff"), LightEnergy = 1.3f, OmniRange = 3.2f });
    }

    private void Sway(Node3D model, string part, Vector3 axis, float speed, float reach)
    {
        if (model.FindChild($"*_{part}", owned: false) is Node3D node) _sways.Add((node, axis, speed, reach, node.Rotation));
    }

    public override void _Process(double delta)
    {
        _time += (float)delta;
        var soft = 1 - Mathf.Exp(-(float)delta * 2.4f);
        _close = Mathf.Lerp(_close, _color is null ? 0 : 1, soft);
        var target = Isles.FirstOrDefault(i => i.Color == _color);
        _angle = Mathf.Lerp(_angle, target is null ? Ahead : Beside(target), soft);
        _camera.Position = Eye.Lerp(Near, _close) + new Vector3(Mathf.Sin(_time * 0.13f) * 0.35f, Mathf.Sin(_time * 0.19f) * 0.12f, 0);
        _camera.RotationDegrees = new(Mathf.Lerp(1.5f, 0.2f, _close) + Mathf.Sin(_time * 0.17f) * 0.15f, -_angle + Mathf.Sin(_time * 0.11f) * 0.5f, 0);
        _camera.Fov = Mathf.Lerp(38, 27, _close);
        foreach (var (color, light) in _lights) light.LightEnergy = Mathf.Lerp(light.LightEnergy, color == _color ? 5 : 1.6f, soft);
        foreach (var (part, axis, speed, reach, rest) in _sways) part.Rotation = rest + axis * Mathf.Sin(_time * speed) * reach;
    }

    /// <summary>A piece of land that rises out of the sea: flat on top, with steep sides.</summary>
    private sealed class Rise
    {
        private const int Rings = 20, Sides = 64;
        public required float Wide { get; init; }
        public required float Top { get; init; }
        public required float High { get; init; }
        public required Color Grass { get; init; }
        public required Color Rock { get; init; }
        public required int Seed { get; init; }
        public float Rough { get; init; } = 0.3f;
        private readonly FastNoiseLite _noise = new FastNoiseLite { NoiseType = FastNoiseLite.NoiseTypeEnum.Perlin, Frequency = 0.24f }.Kept();

        private float Noise(Vector2 at) => _noise.GetNoise2D(at.X + Seed * 91, at.Y - Seed * 37);

        public float HeightAt(Vector2 at)
        {
            var out_ = at.Length() * (1 + Noise(at.Normalized() * 5) * 0.5f);
            var fall = Mathf.SmoothStep(Top, Wide * 0.86f, out_);
            return Mathf.Lerp(High, -1, Mathf.Pow(fall, 0.8f)) + Noise(at * 1.9f) * Rough * (1 + fall * 3) * Mathf.SmoothStep(0, Top * 0.6f, out_);
        }

        public ArrayMesh Build(Material material)
        {
            var tool = new SurfaceTool();
            tool.Begin(Mesh.PrimitiveType.Triangles);
            Vector3 Point(int ring, int side)
            {
                var flat = Vector2.Right.Rotated(Mathf.Tau * side / Sides) * Wide * 1.25f * Mathf.Pow(ring / (float)Rings, 0.8f);
                return new(flat.X, HeightAt(flat), flat.Y);
            }
            void Face(Vector3 a, Vector3 b, Vector3 c)
            {
                var normal = (c - a).Cross(b - a).Normalized();
                var middle = (a + b + c) / 3;
                var tone = Noise(new Vector2(middle.X, middle.Z) * 6 + Vector2.One * middle.Y * 3) * 0.35f;
                var color = Rock.Lerp(Grass, Mathf.SmoothStep(0.62f, 0.86f, normal.Y));
                if (middle.Y < 0.35f) color = color.Lerp(Rock.Darkened(0.35f), 0.7f);
                tool.SetColor(tone > 0 ? color.Lightened(tone) : color.Darkened(-tone));
                tool.SetNormal(normal);
                foreach (var corner in new[] { a, b, c }) tool.AddVertex(corner);
            }
            for (var ring = 0; ring < Rings; ring++)
                for (var side = 0; side < Sides; side++)
                {
                    var (a, b, c, d) = (Point(ring, side), Point(ring, side + 1), Point(ring + 1, side + 1), Point(ring + 1, side));
                    if (ring > 0) Face(a, c, b);
                    Face(a, d, c);
                }
            var mesh = tool.Commit();
            mesh.SurfaceSetMaterial(0, material);
            tool.Dispose();
            return mesh.Kept();
        }
    }
}
