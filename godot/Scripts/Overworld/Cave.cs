using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// The dungeon the player is in, as far as they have seen it. One tile is one unit wide, like on the
/// land, and the floor lies at height 0. Rooms rise out of the dark when they come into view.
/// </summary>
public partial class Cave : Node3D
{
    private const float Tall = 0.5f; // Low enough to see a traveller behind it.
    private const int Kinds = 5; // Different floors, and different walls, when they are made of simple shapes.
    private static readonly Color Rock = new("5c6a70"), Paving = new("5f6d72"), Iron = new("33393e"), Wood = new("4e3a29"), Gold = new("e0b04a");
    private static readonly StandardMaterial3D Painted = new() { VertexColorUseAsAlbedo = true, VertexColorIsSrgb = true, Roughness = 0.88f, MetallicSpecular = 0.3f };
    private static ImageTexture? _clouds;
    private static readonly ShaderMaterial Damp = new(), Vapor = new();
    private static readonly Dictionary<string, Mesh?> Pieces = [];
    private static Mesh[] _floors = [], _walls = [];

    private readonly HashSet<(int X, int Y)> _built = [];
    private readonly HashSet<(int X, int Y, int Side, bool Corner)> _edged = [];
    private readonly Dictionary<int, Node3D> _lids = [];
    private readonly Dictionary<int, Node3D> _dice = [];
    private readonly HashSet<int> _things = [];
    private readonly List<(OmniLight3D Light, Node3D Flame, float Phase)> _fires = [];
    private readonly List<(MeshInstance3D Drop, MeshInstance3D Ring, float Phase, float Every)> _drips = [];
    private readonly OmniLight3D _lantern = new()
    {
        LightColor = new("b4d2e6"), LightEnergy = 2.4f, OmniRange = 6.5f, OmniAttenuation = 1.1f,
        ShadowEnabled = true, OmniShadowMode = OmniLight3D.ShadowMode.DualParaboloid, ShadowBlur = 1.5f,
    };
    private float _time;

    public required int Id { get; init; }

    /// <summary>A number from 0 to 1 that is always the same for the same spot. For looks only.</summary>
    private float Chance(int x, int y, int i)
    {
        var h = unchecked((uint)(x * 374761393 + y * 668265263 + i * 1274126177 + Id));
        h = unchecked((h ^ (h >> 13)) * 1274126177u);
        return ((h ^ (h >> 16)) & 0xffffff) / (float)0x1000000;
    }

    public override void _Ready()
    {
        AddChild(_lantern);
        _clouds ??= Land.Clouds();
        foreach (var (material, name) in new[] { (Damp, "damp"), (Vapor, "vapor") })
        {
            material.Shader ??= Held.Load<Shader>($"res://Shaders/{name}.gdshader");
            material.SetShaderParameter("clouds", _clouds);
        }
        Damp.SetShaderParameter("shift", new Vector2(Id % 97, Id % 89) * 0.37f);
        if (_floors.Length == 0) (_floors, _walls) = (Forms("floor", 8, Floor), Forms("wall", 4, Wall));
    }

    /// <summary>The model of a part of the dungeon from its file, or null without one.</summary>
    private static Mesh? Piece(string name)
    {
        if (Pieces.TryGetValue(name, out var mesh)) return mesh;
        var file = $"res://Models/Cave/cave_{name}.glb";
        if (ResourceLoader.Exists(file) && Held.Load<PackedScene>(file)?.Instantiate() is { } node)
        {
            mesh = node.FindChildren("*", "MeshInstance3D", owned: false).Cast<MeshInstance3D>().First().Mesh;
            node.Free();
        }
        return Pieces[name] = mesh;
    }

    private static Mesh[] Forms(string name, int count, Func<int, Mesh> plain)
    {
        var models = Enumerable.Range(1, count).Select(i => Piece($"{name}_{i}")).OfType<Mesh>().ToArray();
        return models.Length > 0 ? models : Enumerable.Range(0, Kinds).Select(plain).ToArray();
    }

    /// <summary>Which of the forms to take. The later ones, with holes in them, come up less often.</summary>
    private static int Form(float chance, int count) => (int)(Mathf.Pow(chance, 3) * count);

    /// <summary>Adds a model from its file. False without one.</summary>
    private static bool Model(Node3D to, string name, Material? material)
    {
        if (Piece(name) is not { } mesh) return false;
        to.AddChild(new MeshInstance3D { Mesh = mesh, MaterialOverride = material });
        return true;
    }

    /// <summary>Where the light in the player's hand is.</summary>
    public void Follow(Vector3 player) => _lantern.Position = player + new Vector3(0.12f, 0.95f, 0.25f);

    /// <summary>Adds whatever has come into view, nearest first, and opens chests.</summary>
    public void Show(DungeonView view, Vector3 from, bool atOnce)
    {
        for (var y = 0; y < view.Rows.Length; y++)
        {
            for (var x = 0; x < view.Rows[y].Length; x++)
            {
                var kind = view.Rows[y][x];
                if (kind == ' ' || !_built.Add((x, y))) continue;
                var forms = kind == '.' ? _floors : _walls;
                var turn = (int)(Chance(x, y, 1) * 4) * Mathf.Pi / 2;
                var piece = new MeshInstance3D { Mesh = forms[Form(Chance(x, y, 0), forms.Length)], MaterialOverride = Damp, Position = Middle(x, y), Rotation = new(0, turn, 0) };
                AddChild(piece);
                Rise(piece, from, atOnce);
                if (kind == '#' && y + 1 < view.Rows.Length && view.Rows[y + 1][x] == '.' && x % 2 == 0 && Chance(x, y, 2) < 0.22f) Torch(x, y, from, atOnce);
                if (kind != '.') continue;
                piece.AddChild(new MeshInstance3D { Mesh = Haze, MaterialOverride = Vapor, Position = new(0, 0.1f, 0), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });
                if (Chance(x, y, 4) < 0.07f) Drip(x, y, from, atOnce);
            }
        }
        Edges(view.Rows, from, atOnce);
        foreach (var thing in view.Things)
        {
            if (_things.Add(thing.Id))
            {
                var node = new Node3D { Position = Middle(thing.X, thing.Y) };
                AddChild(node);
                if (thing.Kind == "CHEST") Chest(node, thing);
                else if (thing.Kind == "SPOT") Die(node, thing);
                else Stairs(node, thing.Kind == "ENTRANCE" ? "stairs" : "ladder", thing.Kind == "ENTRANCE" ? new("bcd8ff") : new("d6e2da"));
                Rise(node, from, atOnce);
            }
            else if (thing.Open && _lids.Remove(thing.Id, out var lid)) Open(lid);
            else if (thing.Open && _dice.Remove(thing.Id, out var die)) Spend(die);
        }
    }

    /// <summary>Pale stones along every wall that looks on a floor, and one on each corner.</summary>
    private void Edges(string[] rows, Vector3 from, bool atOnce)
    {
        char At(int x, int y) => y >= 0 && y < rows.Length && x >= 0 && x < rows[y].Length ? rows[y][x] : ' ';
        // Side 0 is the front. The others follow to the right, and corner 0 is the one between sides 0 and 1.
        (int X, int Y)[] ways = [(0, 1), (1, 0), (0, -1), (-1, 0)];
        void Stone(int x, int y, int side, bool corner)
        {
            if (Piece(corner ? "corner" : $"coping_{1 + (int)(Chance(x, y, 10 + side) * 2)}") is not { } mesh || !_edged.Add((x, y, side, corner))) return;
            var stone = new MeshInstance3D { Mesh = mesh, MaterialOverride = Damp, Position = Middle(x, y), Rotation = new(0, side * Mathf.Pi / 2, 0) };
            AddChild(stone);
            Rise(stone, from, atOnce);
        }
        for (var y = 0; y < rows.Length; y++)
        {
            for (var x = 0; x < rows[y].Length; x++)
            {
                if (rows[y][x] != '#') continue;
                for (var side = 0; side < 4; side++)
                {
                    var (a, b) = (ways[side], ways[(side + 1) % 4]);
                    var (one, other, between) = (At(x + a.X, y + a.Y), At(x + b.X, y + b.Y), At(x + a.X + b.X, y + a.Y + b.Y));
                    if (one == '.') Stone(x, y, side, false);
                    if ((one, other) == ('.', '.') || (one, other, between) == ('#', '#', '.')) Stone(x, y, side, true);
                }
            }
        }
    }

    private static Vector3 Middle(int x, int y) => new(x + 0.5f, 0, y + 0.5f);

    private void Rise(Node3D piece, Vector3 from, bool atOnce)
    {
        if (atOnce) return;
        var (spot, size) = (piece.Position, piece.Scale);
        var wait = Mathf.Min(0.6f, new Vector2(spot.X - from.X, spot.Z - from.Z).Length() * 0.05f);
        (piece.Position, piece.Scale) = (spot + new Vector3(0, -0.9f, 0), size * 0.75f);
        piece.Hide();
        var tween = piece.CreateTween();
        tween.TweenInterval(wait);
        tween.TweenCallback(Callable.From(piece.Show));
        tween.TweenProperty(piece, "position", spot, 0.38).SetTrans(Tween.TransitionType.Back).SetEase(Tween.EaseType.Out);
        tween.Parallel().TweenProperty(piece, "scale", size, 0.3).SetTrans(Tween.TransitionType.Cubic).SetEase(Tween.EaseType.Out);
    }

    // -- Stone -------------------------------------------------------------------------------------------------

    /// <summary>Worn paving over dark ground. Some slabs are cracked in two or sunk a little.</summary>
    private static Mesh Floor(int kind)
    {
        var s = new Sculptor().Box(new(0, -0.12f, 0), new(1, 0.12f, 1), Paving.Darkened(0.62f));
        float Odd(int i) => Mathf.PosMod(Mathf.Sin(kind * 12.9f + i * 78.2f) * 43758.5f, 1);
        var split = 0.36f + Odd(0) * 0.28f;
        void Slab(float x0, float z0, float x1, float z1, int i)
        {
            const float Gap = 0.012f;
            var top = -0.012f * Odd(i);
            s.Box(new((x0 + x1) / 2 - 0.5f, top - 0.04f, (z0 + z1) / 2 - 0.5f), new(x1 - x0 - Gap * 2, 0.08f, z1 - z0 - Gap * 2), Paving.Darkened(Odd(i + 1) * 0.2f));
        }
        if (kind % 2 == 0) { Slab(0, 0, split, 1, 2); Slab(split, 0, 1, 1 - split, 4); Slab(split, 1 - split, 1, 1, 6); }
        else { Slab(0, 0, 0.5f, split, 2); Slab(0, split, 0.5f, 1, 4); Slab(0.5f, 0, 1, 1 - split, 6); Slab(0.5f, 1 - split, 1, 1, 8); }
        if (kind == 3) s.Ball(new(0.3f, 0, 0.32f), new(0.05f, 0.035f, 0.04f), Rock, 5).Ball(new(0.2f, 0, 0.38f), new(0.03f, 0.02f, 0.03f), Rock.Darkened(0.2f), 5);
        return s.Finish(Damp);
    }

    /// <summary>A block of three courses of bricks. Any side can face the room.</summary>
    private static Mesh Wall(int kind)
    {
        var s = new Sculptor().Box(new(0, Tall / 2 - 0.1f, 0), new(0.95f, Tall + 0.14f, 0.95f), Rock.Darkened(0.65f));
        float Odd(int i) => Mathf.PosMod(Mathf.Sin(kind * 31.7f + i * 57.3f) * 43758.5f, 1);
        const float Course = Tall / 3;
        for (var side = 0; side < 4; side++)
        {
            s.At(Vector3.Zero, side * Mathf.Pi / 2);
            for (var row = 0; row < 3; row++)
            {
                // Bricks overlap from course to course.
                float[] cuts = row % 2 == 0 ? [-0.5f, 0, 0.5f] : [-0.5f, -0.24f, 0.24f, 0.5f];
                for (var b = 0; b + 1 < cuts.Length; b++)
                {
                    var i = side * 20 + row * 5 + b;
                    var (wide, deep) = (cuts[b + 1] - cuts[b] - 0.022f, 0.05f + Odd(i) * 0.02f);
                    s.Box(new((cuts[b] + cuts[b + 1]) / 2, Course * (row + 0.5f), 0.5f - deep / 2 - 0.004f), new(wide, Course - 0.022f, deep), Rock.Darkened(0.05f + Odd(i + 100) * 0.25f));
                }
            }
        }
        // The top, lit least, so the rooms stand out.
        s.At(Vector3.Zero);
        for (var i = 0; i < 4; i++) s.Box(new((i % 2 - 0.5f) * 0.49f, Tall + 0.01f, (i / 2 - 0.5f) * 0.49f), new(0.475f, 0.05f + Odd(i) * 0.03f, 0.475f), Rock.Darkened(0.35f + Odd(i + 9) * 0.15f));
        return s.Finish(Damp);
    }

    // -- Fire, light and treasure ------------------------------------------------------------------------------

    private static readonly PlaneMesh Haze = new() { Size = Vector2.One };
    private static readonly SphereMesh Drop = new() { Radius = 0.011f, Height = 0.075f, RadialSegments = 6, Rings = 3 };
    private static readonly TorusMesh Ring = new() { InnerRadius = 0.95f, OuterRadius = 1, Rings = 28, RingSegments = 4 };
    private static readonly StandardMaterial3D Water = new() { AlbedoColor = new("5f8794"), EmissionEnabled = true, Emission = new("5f8794"), EmissionEnergyMultiplier = 0.12f, Transparency = BaseMaterial3D.TransparencyEnum.Alpha };

    private static StandardMaterial3D Glowing(Color color, float strength) => new StandardMaterial3D { AlbedoColor = color, EmissionEnabled = true, Emission = color, EmissionEnergyMultiplier = strength }.Kept();

    private void Torch(int x, int y, Vector3 from, bool atOnce)
    {
        var torch = new Node3D { Position = Middle(x, y) + new Vector3(0, 0.36f, 0.56f) };
        AddChild(torch);
        if (!Model(torch, "torch", Painted)) torch.AddChild(new MeshInstance3D { Mesh = new Sculptor().Box(new(0, -0.05f, -0.03f), new(0.09f, 0.05f, 0.06f), Iron).At(new(0, -0.12f, 0), 0, 0.3f).Cone(0, 0.2f, 0.018f, 0.03f, Wood, 6).Finish(Painted).Kept() });
        var flame = new Node3D { Position = new(0, 0.1f, 0.05f) };
        torch.AddChild(flame);
        if (Piece("flame") is { } fire) flame.AddChild(new MeshInstance3D { Mesh = fire, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });
        else
        {
            flame.AddChild(new MeshInstance3D { Mesh = new Sculptor().Cone(0, 0.17f, 0.045f, 0, Colors.White, 6).Finish(Glowing(new("ff8a2a"), 3f)).Kept(), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });
            flame.AddChild(new MeshInstance3D { Mesh = new Sculptor().Cone(0.01f, 0.1f, 0.025f, 0, Colors.White, 6).Finish(Glowing(new("ffe08a"), 4f)).Kept(), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, Position = new(0, 0, 0.025f) });
        }
        var light = new OmniLight3D { Position = new(0, 0.2f, 0.25f), LightColor = new("ff9550"), OmniRange = 2.6f, OmniAttenuation = 1.5f, LightEnergy = 0 };
        torch.AddChild(light);
        _fires.Add((light, flame, Chance(x, y, 3) * 20));
        Rise(torch, from, atOnce);
    }

    /// <summary>Water that falls from the ceiling now and then, and the ring it makes.</summary>
    private void Drip(int x, int y, Vector3 from, bool atOnce)
    {
        var at = new Node3D { Position = Middle(x, y) + new Vector3(Chance(x, y, 5) - 0.5f, 0, Chance(x, y, 6) - 0.5f) * 0.7f };
        AddChild(at);
        var drop = new MeshInstance3D { Mesh = Drop, MaterialOverride = Water, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off };
        var ring = new MeshInstance3D { Mesh = Ring, MaterialOverride = Water, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, Position = new(0, 0.012f, 0) };
        at.AddChild(drop);
        at.AddChild(ring);
        _drips.Add((drop, ring, Chance(x, y, 7) * 10, 1.6f + Chance(x, y, 8) * 2.4f));
        Rise(at, from, atOnce);
    }

    /// <summary>Steps or a ladder up to the world above, in the light that falls through.</summary>
    private static void Stairs(Node3D at, string kind, Color light)
    {
        // At the back of the tile, so whoever comes or goes stands in front.
        if (!Model(at, kind, kind == "stairs" ? Damp : Painted)) Steps(at);
        Shaft(at, light);
    }

    private static void Steps(Node3D at)
    {
        var s = new Sculptor();
        for (var i = 0; i < 5; i++) s.Box(new(0, 0.04f + i * 0.045f, -0.07f - i * 0.09f), new(0.72f, 0.08f + i * 0.09f, 0.09f), Paving.Lightened(0.12f).Darkened(i % 2 * 0.1f));
        foreach (var side in new[] { -1, 1 }) s.Box(new(side * 0.4f, 0.23f, -0.25f), new(0.08f, 0.46f, 0.46f), Rock.Darkened(0.1f)).Box(new(side * 0.4f, 0.48f, -0.05f), new(0.12f, 0.06f, 0.12f), Rock.Lightened(0.1f));
        at.AddChild(new MeshInstance3D { Mesh = s.Finish(Damp).Kept() });
    }

    private static void Shaft(Node3D at, Color light)
    {
        var shaft = new ShaderMaterial { Shader = Held.Load<Shader>("res://Shaders/shaft.gdshader") }.Kept();
        shaft.SetShaderParameter("color", light);
        at.AddChild(new MeshInstance3D
        {
            Mesh = new CylinderMesh { TopRadius = 0.5f, BottomRadius = 0.42f, Height = 2.6f, CapTop = false, CapBottom = false, RadialSegments = 32, Rings = 6 }.Kept(),
            MaterialOverride = shaft, Position = new(0, 1.35f, -0.2f), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
        });
        at.AddChild(new OmniLight3D { Position = new(0, 1.1f, 0.2f), LightColor = light, LightEnergy = 1.5f, OmniRange = 3f });
    }

    private void Chest(Node3D at, DungeonThing thing)
    {
        if (!Model(at, "chest", Painted)) at.AddChild(new MeshInstance3D
        {
            Mesh = new Sculptor().Box(new(0, 0.1f, 0), new(0.42f, 0.2f, 0.28f), Wood).Box(new(0, 0.196f, 0), new(0.36f, 0.012f, 0.22f), new("1a100a"))
                .Box(new(-0.15f, 0.1f, 0), new(0.04f, 0.205f, 0.292f), Iron).Box(new(0.15f, 0.1f, 0), new(0.04f, 0.205f, 0.292f), Iron).Finish(Painted).Kept(),
        });
        var lid = new Node3D { Position = new(0, 0.205f, -0.14f) };
        at.AddChild(lid);
        if (!Model(lid, "lid", Painted)) Arch(lid);
        if (thing.Open) lid.RotationDegrees = new(-105, 0, 0);
        else _lids[thing.Id] = lid;
    }

    /// <summary>A white die that turns above the floor: a fortune spot, gone once it has been used.</summary>
    private void Die(Node3D at, DungeonThing thing)
    {
        if (thing.Open) return;
        var shape = new Sculptor().Box(Vector3.Zero, new(0.2f, 0.2f, 0.2f), new("ece6d6"));
        foreach (var side in new Vector3[] { Vector3.Right, Vector3.Left, Vector3.Up, Vector3.Down, Vector3.Back, Vector3.Forward }) shape.Ball(side * 0.1f, Vector3.One * 0.028f, new("2a2030"), 6);
        var die = new Node3D { Position = new(0, 0.34f, 0) };
        at.AddChild(die);
        die.AddChild(new MeshInstance3D { Mesh = shape.Finish(Painted).Kept(), Rotation = new(0.55f, 0, 0.6f) });
        die.AddChild(new OmniLight3D { LightColor = new("cfd8ff"), LightEnergy = 0.9f, OmniRange = 1.4f });
        die.CreateTween().SetLoops().TweenProperty(die, "rotation:y", Mathf.Tau, 4.0).AsRelative();
        _dice[thing.Id] = die;
    }

    private static void Spend(Node3D die)
    {
        var tween = die.CreateTween();
        tween.TweenProperty(die, "scale", Vector3.One * 0.01f, 0.5).SetTrans(Tween.TransitionType.Back).SetEase(Tween.EaseType.In);
        tween.TweenCallback(Callable.From(die.QueueFree));
    }

    private static void Arch(Node3D lid)
    {
        var arch = new Sculptor().Box(new(0, 0.035f, 0.14f), new(0.43f, 0.07f, 0.29f), Wood.Lightened(0.06f)).Box(new(0, 0.085f, 0.14f), new(0.43f, 0.04f, 0.19f), Wood.Lightened(0.1f));
        foreach (var side in new[] { -1, 1 }) arch.Box(new(side * 0.15f, 0.045f, 0.14f), new(0.042f, 0.128f, 0.3f), Iron.Lightened(0.05f));
        lid.AddChild(new MeshInstance3D { Mesh = arch.Box(new(0, 0.01f, 0.292f), new(0.07f, 0.09f, 0.02f), Gold).Finish(Painted).Kept() });
    }

    /// <summary>The lid swings back, and light and gold come out.</summary>
    private static void Open(Node3D lid)
    {
        lid.CreateTween().TweenProperty(lid, "rotation_degrees:x", -105f, 0.55).SetTrans(Tween.TransitionType.Back).SetEase(Tween.EaseType.Out);
        var chest = lid.GetParent<Node3D>();
        var light = new OmniLight3D { Position = new(0, 0.5f, 0.1f), LightColor = new("ffd36a"), LightEnergy = 0, OmniRange = 2.6f };
        chest.AddChild(light);
        var shine = light.CreateTween();
        shine.TweenProperty(light, "light_energy", 5f, 0.3);
        shine.TweenProperty(light, "light_energy", 0f, 1.6);
        shine.TweenCallback(Callable.From(light.QueueFree));
        var coins = new CpuParticles3D
        {
            Position = new(0, 0.22f, 0), Amount = 26, OneShot = true, Explosiveness = 0.85f, Lifetime = 1.1, Direction = Vector3.Up, Spread = 28,
            InitialVelocityMin = 1.4f, InitialVelocityMax = 2.6f, Gravity = new(0, -5.5f, 0), AngularVelocityMin = -400, AngularVelocityMax = 400,
            Mesh = new BoxMesh { Size = new(0.035f, 0.035f, 0.01f), Material = Glowing(Gold, 0.9f) }.Kept(), Emitting = true,
        };
        chest.AddChild(coins);
        coins.Finished += coins.QueueFree;
    }

    public override void _Process(double delta)
    {
        _time += (float)delta;
        _lantern.LightEnergy = 2.4f + Mathf.Sin(_time * 7.3f) * 0.08f + Mathf.Sin(_time * 12.7f) * 0.05f;
        foreach (var (light, flame, phase) in _fires)
        {
            var flicker = Mathf.Sin(_time * 9 + phase) * 0.5f + Mathf.Sin(_time * 15.7f + phase * 2.3f) * 0.3f;
            light.LightEnergy = 1.0f + flicker * 0.4f;
            flame.Scale = new(1 - flicker * 0.08f, 1 + flicker * 0.2f, 1 - flicker * 0.08f);
            flame.Rotation = new(0, 0, Mathf.Sin(_time * 5 + phase) * 0.12f);
        }
        const float Fall = 0.5f, Spread = 0.8f;
        foreach (var (drop, ring, phase, every) in _drips)
        {
            var now = (_time + phase) % every;
            (drop.Visible, ring.Visible) = (now < Fall, now >= Fall && now < Fall + Spread);
            if (drop.Visible) drop.Position = new(0, 2.4f * (1 - now * now / (Fall * Fall)), 0);
            else if (ring.Visible)
            {
                var wide = (now - Fall) / Spread;
                ring.Scale = new(0.03f + wide * 0.17f, 0.05f, 0.03f + wide * 0.17f);
                ring.Transparency = 0.35f + wide * 0.65f;
            }
        }
    }
}
