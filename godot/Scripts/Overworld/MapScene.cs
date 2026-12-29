using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// The land, in real time. Time passes in the journey in fixed slices. This draws a moment slightly in
/// the past, between two slices, so everything moves smoothly at any frame rate.
/// <code>
/// -- --walk            open the map straight away
/// -- --walk=check      walk to the nearest places unattended, then exit 0, or 1 if anything failed
/// -- --seed=7          explore a particular land
/// -- --color=G --difficulty=WIZARD   who to be there
/// -- --save=file       save there. Without it, --walk saves nothing
/// -- --continue        go on with the saved campaign. Goes with --walk=check too
/// -- --shots=folder    with --walk=check, save a picture now and then
/// </code>
/// </summary>
public partial class MapScene : Node3D, IJourney
{
    private const double Lag = 2; // Slices the picture is behind the journey.
    private const double SaveEvery = 10; // Seconds of walking. Everything else is saved at once.

    private readonly Land _land = new();
    private readonly Scenery _scenery = new();
    private readonly MapHud _hud = new();
    private readonly Dictionary<int, Figure> _enemies = [];
    private readonly List<MapView> _views = [];
    private readonly MeshInstance3D _marker = new();
    private Figure _you = null!;
    private Camera3D _camera = null!;
    private Cave? _cave;
    private TownSquare? _square;
    private Godot.Environment _air = null!;
    private Godot.Environment _daylight = null!;
    private OverworldGame? _game;
    private Journey? _map;
    private double _clock;
    private bool _asking;
    private bool _stopped = true;
    private float _zoom = 11;
    private float _zoomWanted = 11;
    private Vector3 _looking;
    private Spot? _click;
    private string? _page;
    private CardPainter _painter = null!;
    private readonly List<Place> _places = [];
    private readonly CancellationTokenSource _closing = new();
    private Node _home = null!;
    private double _savedAt = double.NegativeInfinity;
    private bool _unsaved;

    /// <summary>Who sets out, and where. Null to go on with the saved campaign.</summary>
    public JourneySetup? Setup { get; set; }

    /// <summary>Where the campaign is kept, if it is.</summary>
    public CampaignFile? Store { get; set; }

    /// <summary>What outlives this campaign, if it is kept.</summary>
    public CampaignRecords? Records { get; set; }

    /// <summary>Called when the saved campaign can't be continued.</summary>
    public Action? Refused { get; set; }

    /// <summary>Called when the player leaves the map.</summary>
    public Action? Left { get; set; }

    /// <summary>Plays a duel somewhere else. The map can be out of the tree while it runs.</summary>
    public Func<DuelSetup, Task<DuelResult>>? Fight { get; set; }

    /// <summary>Set while the map is only out of the tree, not gone.</summary>
    public bool Away { get; set; }

    public WindowPanel Window => _hud.Window;
    /// <summary>The player can walk and open pages.</summary>
    public bool Choosing => !_stopped;

    /// <summary>The newest moment of the journey.</summary>
    public MapView View => _views[^1];
    public Journey Map => _map!;
    /// <summary>How far away the camera is.</summary>
    public float Zoom => _zoom;
    /// <summary>Every place on the map so far.</summary>
    public IReadOnlyList<Place> Places => _places;

    public override async void _Ready()
    {
        AddChild(_hud);
        _hud.Menu += OpenMenu;
        _hud.Page += id => _page = id;
        _hud.Defend += Defend;
        _hud.Map += ToggleOverview;
        _hud.Window.Searched += () => _painter.Window();
        var check = Main.Argument("walk") == "check";
        try
        {
            _camera = GetNode<Camera3D>("Camera");
            // A copy for this map, since the scene file stays loaded and dungeons change the light.
            var world = GetNode<WorldEnvironment>("Environment");
            _daylight = world.Environment;
            world.Environment = _air = ((Godot.Environment)_daylight.Duplicate()).Kept();
            _game = new(EngineFiles.Read("engine.bundle.js"));
            if (Setup is not null)
            {
                GD.Print($"Land seed {Setup.Seed}");
                _map = await _game.StartAsync(Setup);
            }
            else if (await Resumed() is { } saved)
            {
                _map = saved;
                _savedAt = saved.View.Time;
                GD.Print($"Continued after {saved.View.Time:0.0} seconds");
            }
            else
            {
                if (check) GetTree().Quit(1);
                else Refused?.Invoke();
                return;
            }
            Remember(_map.View);
            _land.Build(_map);
            AddChild(_land);
            _scenery.Build(_land, _map);
            AddChild(_scenery);
            _you = new() { Who = "You", Color = new("35508f"), Stepped = () => Sounds.Play(_cave is null ? TravelSounds.Step(View.Ground) : "step_cave") };
            AddChild(_you);
            _marker.Mesh = new TorusMesh { InnerRadius = 0.13f, OuterRadius = 0.17f, Material = new StandardMaterial3D { AlbedoColor = new("ffe3a0"), EmissionEnabled = true, Emission = new("ffcf6a"), EmissionEnergyMultiplier = 1.2f }.Kept() }.Kept();
            AddChild(_marker);

            _places.AddRange(_map.Places);
            _home = GetParent();
            _painter = new(_home, cards => _game.FacesAsync(cards), _hud.Window, _closing.Token) { Keep = _map.Deck };
            _views.Add(_map.View);
            _clock = _map.View.Time;
            _land.Reveal(_map.View.Opened, atOnce: true);
            ShowPlaces(_map.View.Opened);
            Settle(_map.View);
            // The back of the cards, which stands in for every face that isn't painted yet.
            await CardFaces.Shared.PrepareAsync(_home, [], _closing.Token);
            _stopped = false;
            _hud.Hint(Pad.InUse || OS.HasFeature("steamdeck") ? "Walk with the left stick, zoom with the right one" : "Walk with WASD, the arrow keys, the left stick or a click. Tab opens your deck, M the map");
            _hud.Show(_map.View);
            // It may have been saved with a window open, or a duel to fight.
            if (_map.View.Window is not null || _map.View.Duel is not null) Ask(() => Task.FromResult(_map.View));
            if (check) _home.AddChild(new WalkCheck { Map = this });
            // So the first duel doesn't keep anybody waiting.
            _painter.Paint(_map.Deck);
        }
        catch (Exception e)
        {
            GD.PrintErr(e);
            if (check) GetTree().Quit(1);
            else _hud.Trouble(e.Message);
        }
    }

    /// <summary>The saved campaign, or null if there is none that this version can read.</summary>
    private async Task<Journey?> Resumed()
    {
        try
        {
            return await _game!.ResumeAsync(Store!.Read());
        }
        catch (Exception e) when (e is not ObjectDisposedException)
        {
            GD.PrintErr(e);
            return null;
        }
    }

    public override void _ExitTree() { if (!Away) End(); }

    /// <summary>Ends the journey for good.</summary>
    public void End()
    {
        _closing.Cancel();
        _game?.Dispose();
    }

    // -- Time --------------------------------------------------------------------------------------------------

    public override void _Process(double delta)
    {
        if (_map is null || _views.Count == 0) return;
        if (!_stopped)
        {
            _clock = Math.Min(_clock + Math.Min(delta, 0.25), View.Time);
            var owed = (int)Math.Ceiling((_clock - View.Time) / _map.Slice + Lag);
            if (!_asking && _page is { } page)
            {
                _page = null;
                if (View.Menu.Any(m => m.Id == page)) Ask(() => _game!.OpenAsync(page));
            }
            else if (owed > 0 && !_asking) Ask(() => _game!.PassAsync(owed, Steering()));
        }
        Draw();
        Sounds.Surround(_square?.Town is { } town ? town.Held is null ? TravelSounds.Air(town.Land) : "night" : _cave is null ? TravelSounds.Air(View.Ground) : "cave");
        Sounds.Score(Window.Open?.Kind is "castle" or "arzakon" ? "castle" : _square is { } square ? square.Town.Held is null ? "town" : "held" : _cave is null ? "map" : "dungeon");
        var ease = 1 - Mathf.Exp(-6 * (float)delta);
        _looking = _looking.Lerp(_you.Position, ease);
        if (!_stopped && Pad.Zoom is not 0 and var push) _zoomWanted = Mathf.Clamp(_zoomWanted * Mathf.Exp(-push * 1.4f * (float)delta), 7, 20);
        _zoom = Mathf.Lerp(_zoom, _zoomWanted, ease);
        if (_square is not null) _square.Aim(_camera, (float)delta);
        else PlaceCamera();
    }

    private async void Ask(Func<Task<MapView>> question)
    {
        _asking = true;
        try
        {
            await Take(await question());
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

    /// <summary>
    /// Takes in what the journey says next, and stays with it until time may go on: every window
    /// is answered and every duel is fought.
    /// </summary>
    private async Task Take(MapView view)
    {
        for (var first = true; ; first = false)
        {
            if (_closing.IsCancellationRequested) return;
            TravelSounds.Hear(View, view);
            if (view.Dungeon?.Id != _cave?.Id)
            {
                await _hud.Change(() => Settle(view));
                if (_closing.IsCancellationRequested) return;
            }
            else _views.Add(view);
            // A duel is over the picture of the town, and leads back there or not.
            if (view.Duel is null && (view.Window?.Town is null ? _square is not null : _square?.Fits(view.Window) != true))
            {
                await _hud.Change(() => Visit(view.Window));
                if (_closing.IsCancellationRequested) return;
            }
            if (view.Dungeon is { } dungeon) _cave!.Show(dungeon, _you.Position, atOnce: false);
            _land.Reveal(view.Opened);
            foreach (var place in view.Found)
            {
                _places.RemoveAll(p => (p.X, p.Y) == (place.X, place.Y));
                _places.Add(place);
            }
            ShowPlaces(view.Opened);
            foreach (var place in view.Found) _scenery.Show(place);
            foreach (var news in view.News) _hud.Tell(news);
            _hud.Show(view);
            // The player can open the menu at any moment, also during the save. That stops time too, but asks nothing.
            var asks = view.Window is not null || view.Duel is not null || view.Over is not null;
            Remember(view);
            if (asks) _hud.CloseMenu();
            // Something that was already on its way can arrive with the map up.
            if (asks && _hud.Overview.Visible) ToggleOverview();
            _stopped = asks || _hud.MenuOpen || _hud.Overview.Visible;
            if (!first || asks || view.Time - _savedAt > SaveEvery) await Save();
            if (!asks) return;
            _clock = view.Time;
            if (view.Duel is { } duel)
            {
                view = await _game!.FinishDuelAsync(await Fight!(duel));
                continue;
            }
            if (view.Window is null) { Left?.Invoke(); return; }
            var answer = new TaskCompletionSource<string>();
            await _painter.ReadyAsync(view.Window);
            // The player may have been quicker with the menu.
            if (_closing.IsCancellationRequested) return;
            _hud.CloseMenu();
            _hud.Window.Show(view.Window, answer.SetResult);
            _painter.Window();
            view = await _game!.ChooseAsync(await answer.Task);
        }
    }

    /// <summary>Keeps the relics and the score for later campaigns.</summary>
    private void Remember(MapView view)
    {
        try { Records?.Note(view); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { GD.PrintErr(e); }
    }

    /// <summary>
    /// Saves the campaign as it is now. Once it is won or lost there is nothing to go back to, so the
    /// save goes. False if that failed, which the player hears about once.
    /// </summary>
    private async Task<bool> Save()
    {
        if (Store is null) return true;
        try
        {
            _savedAt = View.Time;
            if (View.Over is not null) Store.Delete();
            else
            {
                var text = await _game!.SaveAsync();
                await Task.Run(() => Store.Write(text));
            }
            _unsaved = false;
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            GD.PrintErr(e);
            if (!_unsaved) _hud.Tell(new($"The campaign could not be saved. {e.Message}", "bad"));
            _unsaved = true;
            return false;
        }
    }

    // -- Picture -----------------------------------------------------------------------------------------------

    /// <summary>Goes straight to this moment, on the land or in a dungeon, with nothing left of the one before.</summary>
    private void Settle(MapView view)
    {
        foreach (var figure in _enemies.Values) figure.QueueFree();
        _enemies.Clear();
        _views.Clear();
        _views.Add(view);
        _clock = view.Time;
        _cave?.QueueFree();
        _cave = null;
        if (view.Dungeon is { } dungeon)
        {
            AddChild(_cave = new() { Id = dungeon.Id });
            _cave.Show(dungeon, Vector3.Zero, atOnce: true);
        }
        var below = _cave is not null;
        (_land.Visible, _scenery.Visible, GetNode<Node3D>("Sun").Visible) = (!below, !below, !below);
        _air.BackgroundColor = below ? new("030506") : _daylight.BackgroundColor;
        (_air.AmbientLightColor, _air.AmbientLightEnergy) = below ? (new("5f8a9c"), 0.34f) : (_daylight.AmbientLightColor, _daylight.AmbientLightEnergy);
        _zoom = _zoomWanted = below ? 9 : 11;
        Draw();
        _looking = _you.Position;
        PlaceCamera();
    }

    /// <summary>Goes into the town of this window, or back out on the land.</summary>
    private void Visit(MapWindow? window)
    {
        _square?.QueueFree();
        _square = null;
        if (window?.Town is { } town) AddChild(_square = new() { Town = town, Services = TownSquare.ServicesOf(window) });
        _hud.Window.Square = _square;
        _hud.Inside = _square is not null;
        var (inside, dark) = (_square is not null, _square?.Town.Held is not null);
        (_land.Visible, _scenery.Visible, _you.Visible, _marker.Visible) = (!inside, !inside, !inside, false);
        foreach (var figure in _enemies.Values) figure.Visible = !inside;
        _air.BackgroundColor = _square?.Far ?? _daylight.BackgroundColor;
        // Under a mage it is always evening.
        (_air.AmbientLightColor, _air.AmbientLightEnergy) = dark ? (new("7c78b0"), 0.42f) : (_daylight.AmbientLightColor, _daylight.AmbientLightEnergy);
        (GetNode<DirectionalLight3D>("Sun").LightEnergy, GetNode<DirectionalLight3D>("Sun").LightColor) = dark ? (0.7f, new Color("c8a8d8")) : (1.3f, new Color(1, 0.9f, 0.74f));
        (_camera.Fov, _camera.Near) = inside ? (40, 0.1f) : (32, 1);
        if (inside) _square!.Aim(_camera, 1);
        else PlaceCamera();
    }

    private Vector3 On(double x, double y) => _cave is null ? _land.On(x, y) : new((float)x, 0, (float)y);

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
                figure.Visible = _square is null;
            }
            Set(figure, before.GetValueOrDefault(enemy.Id, enemy), enemy, part);
        }
        foreach (var id in _enemies.Keys.Where(id => to.Met?.Id != id && to.Enemies.All(e => e.Id != id)).ToList())
        {
            _enemies[id].QueueFree();
            _enemies.Remove(id);
        }
        _marker.Visible = to.Goal is not null && _square is null;
        if (to.Goal is { } goal) _marker.Position = On(goal.X, goal.Y) + new Vector3(0, 0.03f, 0);
        _hud.Where(to.Place, to.Ground);
        PointTo(to.Target);
        _cave?.Follow(_you.Position);
    }

    private void Set(Figure figure, Traveller from, Traveller to, double part)
    {
        figure.Position = On(Mathf.Lerp(from.X, to.X, part), Mathf.Lerp(from.Y, to.Y, part));
        figure.Facing = new((float)to.Dx, (float)to.Dy);
        figure.Walking = to.Moving && !_stopped;
    }

    /// <summary>Marks where the player has promised to go: over the place, or at the edge of the screen on the way there.</summary>
    private void PointTo(Place? target)
    {
        if (target is null || _cave is not null || _square is not null) { _hud.Point(null, 0, default, default); return; }
        var there = On(target.X + 0.5, target.Y + 0.5);
        var way = new Vector2(there.X - _you.Position.X, there.Z - _you.Position.Z);
        var top = there + new Vector3(0, target.Kind == "CASTLE" ? 1.75f : 0.75f, 0);
        _hud.Point(target.Name, Mathf.RoundToInt(way.Length()), _camera.IsPositionBehind(top) ? null : _camera.UnprojectPosition(top), way);
    }

    private void ShowPlaces(int[] opened)
    {
        foreach (var place in _places.Where(p => opened.Contains(p.Y * _map!.Width + p.X))) _scenery.Show(place);
    }

    private void PlaceCamera()
    {
        var height = 0.4f + _looking.Y * 0.4f;
        var target = new Vector3(_looking.X, height, _looking.Z);
        _camera.Position = target + new Vector3(0, 0.80f, 0.60f) * _zoom;
        _camera.LookAt(target);
    }

    // -- Mouse and buttons -------------------------------------------------------------------------------------

    /// <summary>Tab opens the deck and closes it again. Before the buttons, which would take it to move along.</summary>
    public override void _Input(InputEvent @event)
    {
        if (_map is null || @event is not InputEventKey { Pressed: true, Echo: false, Keycode: Key.Tab } || _hud.MenuOpen || _hud.Overview.Visible) return;
        GetViewport().SetInputAsHandled();
        // A town offers it itself, and leads back there.
        if (Window.Open is { } window)
        {
            if (!Window.Locked && Window.Find(window.Kind == "deck" ? "leave" : "deck") is { Disabled: false } button) button.EmitSignal(BaseButton.SignalName.Pressed);
        }
        else if (!_stopped && View.Menu.Any(m => m.Id == "deck")) _page = "deck";
    }

    /// <summary>Shows the whole land, or goes back from it. Time stands still while it is up.</summary>
    private void ToggleOverview()
    {
        if (_hud.Overview.Visible)
        {
            _hud.Overview.Close();
            _scenery.FromAfar = false;
            _stopped = false;
        }
        // Only out on the land: a dungeon and a town have no place on it.
        else if (!_stopped && !_hud.MenuOpen && _cave is null && View.Act is null)
        {
            _stopped = true;
            _click = null;
            _scenery.FromAfar = true;
            _hud.Overview.Open(_land, _air, _places, View);
        }
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        if (_map is null) return;
        var asks = @event is InputEventKey { Pressed: true, Echo: false, Keycode: Key.M } || Pad.Pressed(@event, JoyButton.RightStick);
        if (_hud.Overview.Visible)
        {
            if (asks || @event.IsActionPressed("ui_cancel") || Pad.Pressed(@event, JoyButton.Start)) ToggleOverview();
            return;
        }
        if (asks) { ToggleOverview(); return; }
        if (@event.IsActionPressed("ui_cancel") || Pad.Pressed(@event, JoyButton.Start))
        {
            // B only goes back. Opening the menu has a button of its own.
            if (!_hud.CloseMenu() && !Pad.Pressed(@event, JoyButton.B)) OpenMenu();
        }
        else if (!_stopped && _hud.PageFor(@event) is { } page) _page = page;
        else if (!_stopped && Pad.Pressed(@event, JoyButton.Y) && View.Attacks is [var nearest, ..]) Defend(nearest);
        else if (@event is not InputEventJoypadButton && @event.IsActionPressed("ui_accept") && View.Attacks is [var first, ..]) Defend(first);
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
            if (spot.Y > 0 && (_cave is not null || spot.Y > _land.At(spot.X, spot.Z))) continue;
            _click = new(spot.X, spot.Z);
            return;
        }
    }

    private void Defend(Attack attack) => _click = new(attack.X + 0.5, attack.Y + 0.5);

    /// <summary>The button on the map with this text, or none.</summary>
    public Button? Button(string text) => _hud.Find(text);

    /// <summary>Where a spot on the land is on the screen.</summary>
    public Vector2 OnScreen(double x, double y) => _camera.UnprojectPosition(On(x, y));

    private void OpenMenu()
    {
        // A town is a window too. Time stands still in there anyway.
        var over = Window.Open is not null;
        if (_hud.MenuOpen || _stopped && !over) return;
        _stopped = true;
        _hud.OpenMenu(() => _stopped = over, closed => SettingsPanel.Open(this, closed), Leave);
    }

    /// <summary>Saves and goes. If saving fails, only the second try leaves without it.</summary>
    private async void Leave()
    {
        // With a window open, the journey waits for its answer, which must not come any more.
        var over = Window.Locked = Window.Open is not null;
        while (_asking && !over) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        var known = _unsaved;
        if (await Save() || known) Left?.Invoke();
        else (_stopped, Window.Locked) = (over, false);
    }
}
