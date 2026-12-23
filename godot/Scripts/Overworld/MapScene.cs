using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// The land, in real time. Time passes in the journey in fixed slices. This draws a moment slightly in
/// the past, between two slices, so everything moves smoothly at any frame rate.
/// <code>
/// -- --walk            open the map straight away
/// -- --walk=check      walk to the nearest places unattended, then exit 0, or 1 if anything failed
/// -- --seed=7          explore a particular land
/// -- --shots=folder    with --walk=check, save a picture now and then
/// </code>
/// </summary>
public partial class MapScene : Node3D
{
    private const double Lag = 2; // Slices the picture is behind the journey.

    private readonly Land _land = new();
    private readonly Scenery _scenery = new();
    private readonly MapHud _hud = new();
    private readonly Dictionary<int, Figure> _enemies = [];
    private readonly List<MapView> _views = [];
    private readonly MeshInstance3D _marker = new();
    private Figure _you = null!;
    private Camera3D _camera = null!;
    private OverworldGame? _game;
    private Journey? _map;
    private double _clock;
    private bool _asking;
    private bool _stopped = true;
    private float _zoom = 11;
    private float _zoomWanted = 11;
    private Vector3 _looking;
    private Spot? _click;

    /// <summary>Called when the player leaves the map.</summary>
    public Action? Left { get; set; }

    /// <summary>The newest moment of the journey.</summary>
    public MapView View => _views[^1];
    public Journey Map => _map!;

    public override async void _Ready()
    {
        AddChild(_hud);
        _hud.Menu += OpenMenu;
        var check = Main.Argument("walk") == "check";
        try
        {
            _camera = GetNode<Camera3D>("Camera");
            var seed = Main.Argument("seed") is { } wanted ? wanted.ToInt() : (int)(GD.Randi() % 1_000_000) + 1;
            GD.Print($"Land seed {seed}");
            _game = new(EngineFiles.Read("engine.bundle.js"));
            _map = await _game.StartAsync(seed);
            _land.Build(_map);
            AddChild(_land);
            _scenery.Build(_land, _map);
            AddChild(_scenery);
            _you = new() { Who = "You", Color = new("35508f") };
            AddChild(_you);
            _marker.Mesh = new TorusMesh { InnerRadius = 0.13f, OuterRadius = 0.17f, Material = new StandardMaterial3D { AlbedoColor = new("ffe3a0"), EmissionEnabled = true, Emission = new("ffcf6a"), EmissionEnergyMultiplier = 1.2f } };
            AddChild(_marker);

            _views.Add(_map.View);
            _clock = _map.View.Time;
            _land.Reveal(_map.View.Opened, atOnce: true);
            ShowPlaces(_map.View.Opened);
            Draw();
            _looking = _you.Position;
            PlaceCamera();
            _stopped = false;
            _hud.Hint(OS.HasFeature("steamdeck") ? "Walk with the left stick" : "Walk with WASD, the arrow keys, the left stick or a click");
            if (check) AddChild(new WalkCheck { Map = this });
        }
        catch (Exception e)
        {
            GD.PrintErr(e);
            if (check) GetTree().Quit(1);
            else _hud.Trouble(e.Message);
        }
    }

    public override void _ExitTree() => _game?.Dispose();

    // -- Time --------------------------------------------------------------------------------------------------

    public override void _Process(double delta)
    {
        if (_map is null || _views.Count == 0) return;
        if (!_stopped)
        {
            _clock = Math.Min(_clock + Math.Min(delta, 0.25), View.Time);
            var owed = (int)Math.Ceiling((_clock - View.Time) / _map.Slice + Lag);
            if (owed > 0 && !_asking) Pass(owed);
        }
        Draw();
        var ease = 1 - Mathf.Exp(-6 * (float)delta);
        _looking = _looking.Lerp(_you.Position, ease);
        _zoom = Mathf.Lerp(_zoom, _zoomWanted, ease);
        PlaceCamera();
    }

    private async void Pass(int slices)
    {
        _asking = true;
        try
        {
            var input = Steering();
            var view = await _game!.PassAsync(slices, input);
            if (!IsInsideTree()) return;
            _views.Add(view);
            _land.Reveal(view.Opened);
            ShowPlaces(view.Opened);
            if (view.Met is { } met) await Meet(met);
        }
        catch (ObjectDisposedException) { }
        catch (Exception e)
        {
            GD.PrintErr(e);
            _stopped = true;
            _hud.Trouble(e.Message);
        }
        _asking = false;
    }

    private WalkInput Steering()
    {
        if (_click is { } spot)
        {
            _click = null;
            return new() { X = spot.X, Y = spot.Y };
        }
        var way = Input.GetVector("ui_left", "ui_right", "ui_up", "ui_down");
        static int Held(Key key) => Input.IsPhysicalKeyPressed(key) ? 1 : 0;
        way += new Vector2(Held(Key.D) - Held(Key.A), Held(Key.S) - Held(Key.W));
        if (way.LengthSquared() > 1) way = way.Normalized();
        return way == Vector2.Zero ? new() : new() { Dx = way.X, Dy = way.Y };
    }

    private async Task Meet(Enemy met)
    {
        _stopped = true;
        _clock = View.Time;
        GD.Print($"Met {met.Name}");
        await _hud.Banner(met.Name, "caught up with you. Duels on the road come next, so this one lets you go.");
        _stopped = false;
    }

    // -- Picture -----------------------------------------------------------------------------------------------

    private void Draw()
    {
        while (_views.Count > 2 && _views[1].Time <= _clock) _views.RemoveAt(0);
        var (from, to) = (_views[0], _views.Count > 1 ? _views[1] : _views[0]);
        var part = to.Time > from.Time ? Mathf.Clamp((_clock - from.Time) / (to.Time - from.Time), 0, 1) : 1;
        Set(_you, from.Player, to.Player, part);
        var before = from.Enemies.ToDictionary(e => e.Id);
        foreach (var enemy in to.Enemies.Concat(to.Met is null ? [] : [to.Met]))
        {
            if (!_enemies.TryGetValue(enemy.Id, out var figure))
            {
                _enemies[enemy.Id] = figure = new() { Who = enemy.Name, Color = CardFaces.Tint(enemy.Color) };
                AddChild(figure);
            }
            Set(figure, before.GetValueOrDefault(enemy.Id, enemy), enemy, part);
        }
        foreach (var id in _enemies.Keys.Where(id => to.Met?.Id != id && to.Enemies.All(e => e.Id != id)).ToList())
        {
            _enemies[id].QueueFree();
            _enemies.Remove(id);
        }
        _marker.Visible = to.Goal is not null;
        if (to.Goal is { } goal) _marker.Position = _land.On(goal.X, goal.Y) + new Vector3(0, 0.03f, 0);
        _hud.Where(to.Place, to.Ground);
    }

    private void Set(Figure figure, Traveller from, Traveller to, double part)
    {
        figure.Position = _land.On(Mathf.Lerp(from.X, to.X, part), Mathf.Lerp(from.Y, to.Y, part));
        figure.Facing = new((float)to.Dx, (float)to.Dy);
        figure.Walking = to.Moving && !_stopped;
    }

    private void ShowPlaces(int[] opened)
    {
        foreach (var place in _map!.Places.Where(p => opened.Contains(p.Y * _map.Width + p.X))) _scenery.Show(place);
    }

    private void PlaceCamera()
    {
        var height = 0.4f + _looking.Y * 0.4f;
        var target = new Vector3(_looking.X, height, _looking.Z);
        _camera.Position = target + new Vector3(0, 0.80f, 0.60f) * _zoom;
        _camera.LookAt(target);
    }

    // -- Mouse and buttons -------------------------------------------------------------------------------------

    public override void _UnhandledInput(InputEvent @event)
    {
        if (_map is null) return;
        if (@event.IsActionPressed("ui_cancel") || @event is InputEventJoypadButton { Pressed: true, ButtonIndex: JoyButton.Start }) OpenMenu();
        else if (@event is InputEventMouseButton { Pressed: true } button)
        {
            if (button.ButtonIndex == MouseButton.Left) Click(button.Position);
            if (button.ButtonIndex == MouseButton.WheelUp) _zoomWanted = Math.Max(7, _zoomWanted * 0.9f);
            if (button.ButtonIndex == MouseButton.WheelDown) _zoomWanted = Math.Min(20, _zoomWanted / 0.9f);
        }
        else if (@event is InputEventMouseMotion { ButtonMask: MouseButtonMask.Left } drag) Click(drag.Position);
    }

    private void Click(Vector2 at)
    {
        if (_stopped) return;
        var (origin, way) = (_camera.ProjectRayOrigin(at), _camera.ProjectRayNormal(at));
        // The ground is hilly, so step down the line of sight until it goes under.
        for (var far = 0f; far < 60; far += 0.05f)
        {
            var spot = origin + way * far;
            if (spot.Y > 0 && spot.Y > _land.At(spot.X, spot.Z)) continue;
            _click = new(spot.X, spot.Z);
            return;
        }
    }

    /// <summary>Where a spot on the land is on the screen.</summary>
    public Vector2 OnScreen(double x, double y) => _camera.UnprojectPosition(_land.On(x, y));

    private void OpenMenu()
    {
        if (_stopped) return;
        _stopped = true;
        _hud.OpenMenu(() => _stopped = false, () => Left?.Invoke());
    }
}
