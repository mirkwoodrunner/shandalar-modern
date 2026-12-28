using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// The inside of a town, as long as the player is in it: a building for each service with its keeper at the door. Built in
/// the style of the land it lies in. It only shows what the windows in campaignPlaces.js offer. <see cref="WindowPanel"/>
/// puts the choices on the buildings, and this finds the building under the mouse.
/// </summary>
public partial class TownSquare : Node3D
{
    private const float Big = 1.5f; // The models of places next to figures as tall as on the map.
    private const float Tall = 1.32f; // People, against how tall they are on the map.
    private static readonly string[] Lands = ["PLAINS", "FOREST", "SWAMP", "MOUNTAIN", "ISLAND"];

    /// <param name="File">The end of the name of the building's model.</param>
    /// <param name="Turn">Where its front looks to, in degrees.</param>
    /// <param name="Door">Where the keeper stands, seen from the building.</param>
    /// <param name="Top">Where its sign hangs.</param>
    private sealed record Plot(string File, float X, float Z, float Turn, Vector2 Door, float Top, Vector3 Size);

    private static readonly Dictionary<string, Plot> Plots = new()
    {
        ["shop"] = new("shop", -2.15f, -3.7f, 8, new(-0.42f, 0.86f), 1.62f, new(1.5f, 1.5f, 1.3f)),
        ["inn"] = new("inn", 2.15f, -3.8f, -8, new(0.36f, 0.90f), 2.15f, new(1.4f, 2.0f, 1.3f)),
        ["guild"] = new("guild", -5.4f, -2.3f, 36, new(0.42f, 1.16f), 1.95f, new(1.6f, 1.8f, 1.6f)),
        ["sage"] = new("sage", 5.15f, -2.9f, -30, new(-0.50f, 0.74f), 2.45f, new(1.0f, 2.9f, 1.0f)),
        ["gems"] = new("", -5.7f, 0.95f, 58, new(0.66f, 0.50f), 1.25f, new(1.2f, 1.1f, 0.8f)),
        ["market"] = new("market", 5.95f, 0.45f, -58, new(-0.16f, 0.86f), 1.30f, new(1.3f, 1.1f, 1.2f)),
    };

    /// <summary>Who holds the town for a mage.</summary>
    private static readonly Dictionary<string, string> Guards = new()
    {
        ["W"] = "Delenia's Guard", ["U"] = "Xylos's Guard", ["B"] = "Mortis's Guard", ["R"] = "Karag's Guard", ["G"] = "Sylvara's Guard",
    };

    private readonly Dictionary<string, Figure> _keepers = [];
    private readonly HashSet<string> _built = [];
    private readonly List<Node3D> _sails = [];
    private readonly OmniLight3D _light = new() { LightColor = new("ffd490"), LightEnergy = 0, OmniRange = 4.2f, OmniAttenuation = 1.2f };
    private Figure _you = null!;
    private Figure? _guest;
    private Transform3D? _view;
    private string? _at;
    private string? _talking;

    public required TownView Town { get; init; }
    /// <summary>What the town offers, as far as a window has said so.</summary>
    public required string[] Services { get; init; }

    /// <summary>The services a window tells about.</summary>
    public static string[] ServicesOf(MapWindow window) => [.. window.Choices.Select(c => c.Keeper?.Service).Append(window.Town?.Keeper?.Service).OfType<string>().Distinct()];

    /// <summary>Whether this square can go on showing the town the way this window has it.</summary>
    public bool Fits(MapWindow window) => (window.Town?.Name, window.Town?.Held, window.Town?.Event) == (Town.Name, Town.Held, Town.Event) && ServicesOf(window).All(_built.Contains);

    private int Land => Math.Max(0, Array.IndexOf(Lands, Town.Land));

    /// <summary>What lies at the horizon.</summary>
    public Color Far => Town.Held is null ? Land switch { 1 => new("7f9a86"), 2 => new("78836c"), 3 => new("b4c4d8"), 4 => new("8fc4dc"), _ => new("a9c0cc") } : new("2c2838");

    /// <summary>A number from 0 to 1 that is always the same in the same town. For looks only.</summary>
    private float Chance(int i)
    {
        var h = unchecked((uint)(Town.Name.Aggregate(17, (sum, c) => sum * 31 + c) + i * 1274126177));
        h = unchecked((h ^ (h >> 13)) * 1274126177u);
        return ((h ^ (h >> 16)) & 0xffffff) / (float)0x1000000;
    }

    private static Transform3D Place(Plot plot) => new(Basis.FromEuler(new(0, Mathf.DegToRad(plot.Turn), 0)), new(plot.X, 0, plot.Z));
    private static Vector3 Out(Plot plot, Vector2 spot, float y = 0) => Place(plot) * new Vector3(spot.X * Big, y * Big, spot.Y * Big);

    public override void _Ready()
    {
        var land = Lands[Land].ToLowerInvariant();
        var ground = new ShaderMaterial { Shader = Held.Load<Shader>("res://Shaders/square.gdshader") }.Kept();
        ground.SetShaderParameter("clouds", ShandalarModern.Land.Clouds().Kept());
        ground.SetShaderParameter("land", Land);
        ground.SetShaderParameter("far", Far);
        AddChild(new MeshInstance3D { Mesh = new PlaneMesh { Size = new(160, 160) }.Kept(), MaterialOverride = ground, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });

        foreach (var (service, plot) in Plots)
        {
            // Every town has a shop and an inn. Where another one is missing, somebody lives there.
            var here = Services.Contains(service) || service is "shop" or "inn";
            if (here) _built.Add(service);
            if (!here && service is "gems" or "market" && Chance(plot.File.Length) < 0.5f) continue;
            var file = service == "gems" && here ? "wagon" : $"{land}_{(here ? plot.File : service is "guild" or "gems" ? "home_1" : "home_2")}";
            Stand(file, plot.X, plot.Z, plot.Turn);
            if (!Services.Contains(service)) continue;
            var keeper = new Figure
            {
                Who = service switch { "shop" => "Shopkeeper", "inn" => "Innkeeper", "sage" => "Sage", "guild" => "Guildmaster", "market" => "Smuggler", _ => "Gem Trader" },
                Color = new("6b4a30"), Alive = true, Position = Out(plot, Door(plot)), Facing = Facing(plot), RotationDegrees = new(0, plot.Turn, 0), Scale = Vector3.One * Tall,
            };
            AddChild(_keepers[service] = keeper);
        }
        foreach (var (x, z, turn, home) in new[] { (-4.7f, -7.0f, 14f, 2), (4.9f, -7.3f, -14f, 1), (-8.6f, -5.0f, 34f, 1), (8.7f, -5.4f, -34f, 2) }) Stand($"{land}_home_{home}", x, z, turn);
        Stand($"{land}_mark", 0, -7.9f, 0);
        Stand($"{land}_well", 0, -3.5f, 0);
        if (land == "island") { Stand("boat", -9.2f, 2.6f, 35); Stand("boat", 9.6f, 2.2f, -50); }
        Plant();
        Celebrate();

        if (Town.Held is { } mage)
        {
            foreach (var (x, z, turn) in new[] { (-3.7f, -1.9f, 180), (3.35f, -2.2f, 0), (-1.7f, -5.6f, 180), (1.7f, -5.6f, 0) })
            {
                if (Scenery.Banner(mage) is not { } banner) break;
                (banner.Position, banner.RotationDegrees, banner.Scale) = (new(x, 0, z), new(0, turn, 0), Vector3.One * 0.95f);
                AddChild(banner);
            }
            foreach (var x in new[] { -2.2f, 2.2f }) AddChild(new Figure { Who = Guards.GetValueOrDefault(mage, "Delenia's Guard"), Color = CardFaces.Tint(mage), Alive = true, Position = new(x, 0, 0.7f), Facing = new(-x * 0.2f, 1), Scale = Vector3.One * Tall });
        }
        AddChild(_light);
        AddChild(_you = new() { Stepped = () => Sounds.Play("step_stone"), Who = "You", Color = new("35508f"), Position = new(0, 0, 2.1f), Facing = new(0, -1), RotationDegrees = new(0, 180, 0), Scale = Vector3.One * Tall });
    }

    /// <summary>What the town has put up for today: more stalls, or garlands from house to house.</summary>
    private void Celebrate()
    {
        if (Town.Event == "market")
            foreach (var (x, z, turn) in new[] { (-3.3f, 2.0f, 22f), (3.3f, 1.9f, -24f) }) Stand("stall", x, z, turn);
        if (Town.Event != "feast") return;
        // Two poles in the square. The garlands go from one to the other, and to the roofs.
        Vector3 left = new(-3.9f, 2.75f, 0.4f), right = new(3.9f, 2.75f, 0.4f);
        foreach (var (model, from, to) in new[] { ("garland_long", left, right), ("garland", new(-2.3f, 2.5f, -2.9f), left), ("garland", right, new Vector3(2.4f, 2.9f, -3.0f)) })
        {
            if (Scenery.Load($"Towns/town_{model}") is not { } garland) return;
            // The models are one unit long, and hang from both ends.
            var way = to - from;
            garland.Transform = new(new Basis(way, Vector3.Up * 2, new Vector3(-way.Z, 0, way.X).Normalized()), from);
            AddChild(garland);
        }
        var pole = new Sculptor().Cone(0, 2.8f, 0.07f, 0.05f, new("6a4a30"), 8).Ball(new(0, 2.85f, 0), Vector3.One * 0.09f, new("d8ab45")).Finish(new StandardMaterial3D { VertexColorUseAsAlbedo = true, VertexColorIsSrgb = true }.Kept()).Kept();
        foreach (var at in new[] { left, right })
        {
            AddChild(new MeshInstance3D { Mesh = pole, Position = at with { Y = 0 } });
            AddChild(new OmniLight3D { Position = at with { Y = 2 }, LightColor = new("ffcf80"), LightEnergy = 1.1f, OmniRange = 4 });
        }
    }

    /// <summary>In the swamp the steps of the houses are in the way.</summary>
    private Vector2 Door(Plot plot) => Town.Land == "SWAMP" && plot.File.Length > 0 ? new(plot.Door.X * 0.4f + (plot.Door.X < -0.45f ? -0.34f : 0.34f), 1.12f) : plot.Door;
    private static Vector2 Facing(Plot plot) => new(Mathf.Sin(Mathf.DegToRad(plot.Turn)), Mathf.Cos(Mathf.DegToRad(plot.Turn)));

    private void Stand(string file, float x, float z, float turn)
    {
        if (Scenery.Load($"Towns/town_{file}") is not { } model) return;
        (model.Position, model.RotationDegrees, model.Scale) = (new(x, 0, z), new(0, turn, 0), Vector3.One * Big);
        AddChild(model);
        _sails.AddRange(model.FindChildren("*_Sails", owned: false).Cast<Node3D>());
    }

    /// <summary>What grows around the town. The way to the camera stays open.</summary>
    private void Plant()
    {
        (string Kind, int Count, float Size)[] plan = Town.Land switch
        {
            "FOREST" => [("fir", 120, 3.6f), ("oak", 60, 3.2f), ("bush", 26, 2.6f), ("mushroom", 10, 2.4f)],
            "SWAMP" => [("dead", 40, 3.4f), ("reed", 60, 2.8f), ("mushroom", 12, 2.6f), ("bush", 10, 2.2f)],
            "MOUNTAIN" => [("fir", 60, 3.3f), ("rock", 26, 3.6f), ("pebble", 14, 2.6f)],
            "ISLAND" => [("palm", 34, 3.2f), ("bush", 12, 2.4f), ("grass", 30, 2.4f)],
            _ => [("oak", 34, 3.3f), ("bush", 20, 2.4f), ("grass", 70, 2.4f), ("pebble", 10, 2.4f)],
        };
        var i = 100;
        foreach (var (kind, count, size) in plan)
        {
            var spots = new List<Transform3D>();
            for (var n = 0; n < count; n++, i += 5)
            {
                var small = kind is "grass" or "reed" or "mushroom" or "pebble" or "bush";
                // The trees stand behind the houses, where the camera sees them.
                var (way, far) = (small ? Chance(i) * Mathf.Tau : Mathf.Pi * (0.45f + Chance(i) * 1.1f), (small ? 5.6f : 8.2f) + Chance(i + 1) * (Town.Land == "ISLAND" ? 2.2f : 13));
                var (x, z) = (Mathf.Sin(way) * far * 1.12f, -1.3f + Mathf.Cos(way) * far);
                // Not between the camera and the town, on the road, or in a house.
                if (z > (small ? 5.5f : 1.5f) || Mathf.Abs(x) < 1.6f && z > 0) continue;
                if (Plots.Values.Select(p => (p.X, p.Z)).Concat([(0, -7.9f), (-4.7f, -7), (4.9f, -7.3f), (-8.6f, -5), (8.7f, -5.4f)]).Any(p => new Vector2(p.Item1 - x, p.Item2 - z).Length() < (small ? 1.5f : 2.1f))) continue;
                var tall = size * (0.75f + Chance(i + 2) * 0.5f);
                spots.Add(new(Basis.FromEuler(new(0, Chance(i + 3) * Mathf.Tau, 0)).Scaled(new(tall, tall, tall)), new(x, -0.02f, z)));
            }
            foreach (var form in new[] { 0, 1 })
            {
                var half = spots.Where((_, k) => k % 2 == form).ToList();
                if (half.Count > 0) AddChild(Scenery.Many(kind, form, half));
            }
        }
    }

    // -- What the player does here -----------------------------------------------------------------------------

    /// <summary>The player looks at a service, or at none. They walk over there.</summary>
    public void Look(string? choice) => _at = ServiceOf(choice);

    /// <summary>The player talks to the keeper of a service, or to nobody.</summary>
    /// <param name="guest">Whom they talk to instead, at the same place.</param>
    public void Talk(string? service, string? guest = null)
    {
        if (_guest?.Who != guest)
        {
            _guest?.QueueFree();
            _guest = null;
            if (service is not null && _keepers.TryGetValue(service, out var host))
            {
                host.Visible = guest is null;
                if (guest is not null) AddChild(_guest = new() { Who = guest, Color = new("5a4a78"), Alive = true, Position = host.Position, Facing = host.Facing, RotationDegrees = host.RotationDegrees, Scale = Vector3.One * Tall });
                _guest?.Act(Figure.Gesture.Greet);
            }
            else foreach (var keeper in _keepers.Values) keeper.Visible = true;
        }
        if (_talking == service) return;
        _talking = service;
        _you.Visible = service is null;
        if (service is null) return;
        _at = service;
        _keepers.GetValueOrDefault(service)?.Act(Figure.Gesture.Greet);
    }

    /// <summary>The shopkeeper buys, too.</summary>
    private static string? ServiceOf(string? choice) => choice == "sell" ? "shop" : choice is not null && Plots.ContainsKey(choice) ? choice : null;

    /// <summary>How far to the right the building of a choice stands, wherever the camera is.</summary>
    public static float Along(string choice) => ServiceOf(choice) is { } service ? Plots[service].X : 0;

    /// <summary>1 once the camera overlooks the square, and 0 on the way there.</summary>
    public float Overview { get; private set; }

    /// <summary>Where the sign of a choice belongs on the screen, or null if it has no building.</summary>
    public Vector2? Sign(string choice)
    {
        if (ServiceOf(choice) is not { } service || GetViewport().GetCamera3D() is not { } camera) return null;
        var plot = Plots[service];
        return camera.UnprojectPosition(Out(plot, Vector2.Zero, plot.Top));
    }

    /// <summary>The service whose building or keeper is at this spot on the screen, or null.</summary>
    public string? Under(Vector2 spot)
    {
        if (GetViewport().GetCamera3D() is not { } camera) return null;
        var (from, way) = (camera.ProjectRayOrigin(spot), camera.ProjectRayNormal(spot));
        (string? Service, float Far) best = (null, float.MaxValue);
        foreach (var service in _built.Intersect(Services))
        {
            var plot = Plots[service];
            var back = Place(plot).AffineInverse();
            var box = new Aabb(new Vector3(-plot.Size.X / 2, 0, -plot.Size.Z / 2) * Big, plot.Size * Big);
            if (box.IntersectsSegment(back * from, back * (from + way * 60)) && new Vector3(plot.X, 1, plot.Z).DistanceTo(from) is var far && far < best.Far) best = (service, far);
        }
        return best.Service;
    }

    /// <summary>Where the camera wants to be: over the square, or in front of a keeper, who then stands beside the window.</summary>
    private Transform3D Wanted(Camera3D camera)
    {
        if (_talking is { } service && Plots[service] is var plot)
        {
            var way = Facing(plot);
            var (front, right) = (new Vector3(way.X, 0, way.Y), new Vector3(way.Y, 0, -way.X));
            var size = camera.GetViewport().GetVisibleRect().Size;
            // The keeper's middle at 180 pixels from the left edge.
            var half = 2.3f * Mathf.Tan(Mathf.DegToRad(camera.Fov / 2)) * size.X / size.Y;
            var look = Out(plot, Door(plot)) + right * half * (1 - 360 / size.X) + new Vector3(0, 0.46f, 0);
            return new Transform3D(Basis.Identity, look + front * 2.3f + new Vector3(0, 0.2f, 0)).LookingAt(look);
        }
        var side = _at is { } at ? Plots[at].X * 0.09f : 0;
        return new Transform3D(Basis.Identity, new(side * 1.6f, 6.1f, 12.3f)).LookingAt(new(side, 1.2f, -2.3f));
    }

    /// <summary>Moves the camera. It jumps the first time.</summary>
    public void Aim(Camera3D camera, float delta)
    {
        var wanted = Wanted(camera);
        _view = _view is { } now ? now.InterpolateWith(wanted, 1 - Mathf.Exp(-6 * delta)) : wanted;
        Overview = _talking is null ? 1 - Mathf.Clamp(_view.Value.Origin.DistanceTo(wanted.Origin) - 0.6f, 0, 1) : 0;
        camera.GlobalTransform = _view.Value;
    }

    public override void _Process(double delta)
    {
        var dt = (float)delta;
        foreach (var sails in _sails) sails.RotateObjectLocal(Vector3.Back, dt * 0.45f);
        // The visitor walks to whatever the player looks at.
        var goal = _at is { } at ? Out(Plots[at], new(Door(Plots[at]).X + (Door(Plots[at]).X < -0.45f ? -0.42f : 0.42f), Door(Plots[at]).Y + 0.62f)) : new(0, 0, 2.1f);
        var way = goal - _you.Position;
        _you.Walking = way.Length() > 0.05f;
        if (_you.Walking)
        {
            _you.Position += way.LimitLength(dt * 4.2f);
            _you.Facing = new(way.X, way.Z);
        }
        else if (_at is not null && _keepers.TryGetValue(_at, out var keeper)) _you.Facing = new(keeper.Position.X - _you.Position.X, keeper.Position.Z - _you.Position.Z);
        _light.LightEnergy = Mathf.MoveToward(_light.LightEnergy, _at is null ? 0 : 2.2f, dt * 6);
        if (_at is not null) _light.Position = Out(Plots[_at], new(0, 1.3f), 0.95f);
    }
}
