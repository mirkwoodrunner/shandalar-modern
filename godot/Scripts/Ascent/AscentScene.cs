using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// The Ascent: the island of one act after the other, and the player on the way across. Which stops there are and
/// what happens there is decided in src/session/ascent.js. This draws it and asks where to go next.
/// <code>
/// -- --ascent          set out straight away
/// -- --ascent=check    go through it with the gamepad (see AscentCheck). Needs --save
/// -- --seed=7 --color=G   as for the map
/// -- --level=20       the ascension level
/// </code>
/// </summary>
public partial class AscentScene : Node3D, IJourney
{
    private const float Pace = 2.6f; // Tiles in a second.
    private const float Near = 80; // Pixels around a stop that count as pointing at it.

    private readonly MapHud _hud = new();
    private readonly CancellationTokenSource _closing = new();
    private ActLand? _land;
    private Figure _you = null!;
    private Camera3D _camera = null!;
    private OverworldGame? _game;
    private CardPainter _painter = null!;
    private MapView? _view;
    private Vector2 _spot;
    private bool _busy = true;
    private bool _unsaved;

    /// <summary>Who sets out. Null to go on with the saved run.</summary>
    public JourneySetup? Setup { get; set; }
    public CampaignFile? Store { get; set; }
    /// <summary>Where a completed level opens the next.</summary>
    public CampaignRecords? Records { get; set; }
    /// <summary>Called when the saved run can't be continued.</summary>
    public Action? Refused { get; set; }
    /// <summary>Called when the player leaves.</summary>
    public Action? Left { get; set; }
    /// <summary>Plays a duel somewhere else. This can be out of the tree while it runs.</summary>
    public Func<Duel.DuelSetup, Task<DuelResult>>? Fight { get; set; }
    public bool Away { get; set; }

    public WindowPanel Window => _hud.Window;
    /// <summary>What was shown last, once there is anything.</summary>
    public MapView? View => _view;
    /// <summary>The player can choose where to go.</summary>
    public bool Choosing => !_busy && !_hud.MenuOpen;
    /// <summary>The stop the player looks at.</summary>
    public int? Marked => _land?.Marked;
    public Button? Button(string text) => _hud.Find(text);
    public Vector2 OnScreen(int stop) => _camera.UnprojectPosition(_land!.On(_land.Place(_land.Stop(stop))));

    private IEnumerable<ActStop> Open => _view?.Act?.Stops.Where(s => s.Open).OrderBy(s => s.Y) ?? Enumerable.Empty<ActStop>();

    public override async void _Ready()
    {
        AddChild(_hud);
        _hud.Menu += OpenMenu;
        _hud.Page += id => { if (Choosing) Ask(() => _game!.OpenAsync(id)); };
        try
        {
            _camera = GetNode<Camera3D>("Camera");
            _game = new(EngineFiles.Read("engine.bundle.js"));
            _painter = new(GetParent(), cards => _game.FacesAsync(cards), _hud.Window, _closing.Token);
            _hud.Window.Searched += () => _painter.Window();
            Journey start;
            if (Setup is not null)
            {
                GD.Print($"Ascent seed {Setup.Seed}");
                start = await _game.StartAsync(Setup);
            }
            else
            {
                try { start = await _game.ResumeAsync(Store!.Read()); }
                catch (Exception e) when (e is not ObjectDisposedException)
                {
                    GD.PrintErr(e);
                    Refused?.Invoke();
                    return;
                }
            }
            AddChild(_you = new() { Who = "You", Color = new("35508f"), Stepped = () => Sounds.Play(TravelSounds.Step(Ground)) });
            Settle(start.View);
            await CardFaces.Shared.PrepareAsync(GetParent(), [], _closing.Token);
            _hud.Hint(Pad.InUse || OS.HasFeature("steamdeck") ? "Choose a path with the left stick, and set out with A" : "Click where you want to go");
            await Take(start.View);
            if (_hud.Window.Open is null) _painter.Paint(start.Deck);
        }
        catch (Exception e) when (e is not (ObjectDisposedException or OperationCanceledException))
        {
            GD.PrintErr(e);
            _hud.Trouble(e.Message);
        }
    }

    public override void _ExitTree() { if (!Away) End(); }

    public void End()
    {
        _closing.Cancel();
        _game?.Dispose();
    }

    /// <summary>Shows the island of this moment, with the player where they are.</summary>
    private void Settle(MapView view)
    {
        _land?.QueueFree();
        AddChild(_land = new() { Act = view.Act! });
        _spot = _land.Place(_land.Stop(view.Act!.At));
        (_you.Position, _you.Facing) = (_land.On(_spot), new(1, 0.2f));
        // The whole island, with a little more room below for the buttons.
        var middle = new Vector3(view.Act.Width / 2f, 0, view.Act.Height / 2f + 0.15f);
        _camera.Position = middle + new Vector3(0, 0.84f, 0.54f) * 18.4f * Math.Max(1, view.Act.Width / 17f);
        _camera.LookAt(middle);
    }

    /// <summary>Asks the game something and shows what it says.</summary>
    private async void Ask(Func<Task<MapView>> question)
    {
        if (_busy) return;
        _busy = true;
        try { await Take(await question()); }
        catch (Exception e) when (e is not (ObjectDisposedException or OperationCanceledException))
        {
            GD.PrintErr(e);
            _hud.Trouble(e.Message);
        }
        catch (Exception) { }
    }

    /// <summary>Takes in what comes next, and stays with it until the player can choose a path again.</summary>
    private async Task Take(MapView view)
    {
        while (!_closing.IsCancellationRequested)
        {
            var sails = _view is not null && _view.Act!.Number != view.Act!.Number;
            TravelSounds.Hear(_view, view);
            _view = view;
            if (sails) await _hud.Change(() => Settle(view));
            if (_closing.IsCancellationRequested) return;
            _land!.Show(view.Act!);
            // Whoever loses a duel wakes up where they came from.
            _you.Position = _land.On(_spot = _land.Place(_land.Stop(view.Act!.At)));
            _land.Marked = Open.FirstOrDefault()?.Id;
            _hud.Where(null, view.Ground);
            _hud.Show(view);
            foreach (var news in view.News) _hud.Tell(news);
            await Save();
            if (view.Duel is { } duel) view = await _game!.FinishDuelAsync(await Fight!(duel));
            else if (view.Window is { } window)
            {
                var answer = new TaskCompletionSource<string>();
                await _painter.ReadyAsync(window);
                if (_closing.IsCancellationRequested) return;
                _hud.Window.Show(window, answer.SetResult);
                _painter.Window();
                view = await _game!.ChooseAsync(await answer.Task);
            }
            else if (view.Over is not null) { Left?.Invoke(); return; }
            else { _busy = false; return; }
        }
    }

    /// <summary>Saves the run as it is now. Once it is over there is nothing to go back to, so the save goes.</summary>
    private async Task<bool> Save()
    {
        try
        {
            if (_view!.Over == "won") Records?.Climbed(_view.Cards, _view.You.Color, _view.Act!.Level);
            if (Store is null) return true;
            if (_view!.Over is not null) Store.Delete();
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
            if (!_unsaved) _hud.Tell(new($"Your progress could not be saved. {e.Message}", "bad"));
            _unsaved = true;
            return false;
        }
    }

    // -- Choosing a path ---------------------------------------------------------------------------------------

    /// <summary>Walks to a stop, and only then finds out what is there.</summary>
    private void Go(int stop) => Ask(async () =>
    {
        _land!.Marked = stop;
        var from = _spot;
        var to = _land.Place(_land.Stop(stop));
        _you.Facing = to - from;
        _you.Walking = true;
        for (var walked = 0f; walked < from.DistanceTo(to); walked += Pace * (float)GetProcessDeltaTime())
        {
            _you.Position = _land.On(_spot = from.MoveToward(to, walked));
            await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
            _closing.Token.ThrowIfCancellationRequested();
        }
        _you.Position = _land.On(_spot = to);
        _you.Walking = false;
        return await _game!.TravelAsync(stop);
    });

    /// <summary>Looks at the next stop in this direction. The stops lie above each other.</summary>
    private void Step(int by)
    {
        if (!Choosing || by == 0) return;
        var open = Open.Select(s => s.Id).ToList();
        if (open.Count > 0) _land!.Marked = open[Math.Clamp(open.IndexOf(_land.Marked ?? open[0]) + by, 0, open.Count - 1)];
    }

    private int? Under(Vector2 mouse) => Open.Select(s => (s.Id, Far: OnScreen(s.Id).DistanceTo(mouse))).Where(s => s.Far < Near).OrderBy(s => s.Far).Select(s => (int?)s.Id).FirstOrDefault();

    /// <summary>What kind of stop the player is at, while its window is open.</summary>
    private string? StopKind => Window.Open is null ? null : _view!.Act!.Stops.First(s => s.Id == _view.Act.At).Kind;
    private string Ground => TravelSounds.LandOf(_view!.Act!.Color);

    public override void _Process(double delta)
    {
        if (_view is not null)
        {
            Sounds.Surround(TravelSounds.Air(Ground));
            // The mage waits at the end of each land.
            Sounds.Score(StopKind is "castle" ? "castle" : "map");
        }
        Step(Pad.Step(delta).Y);
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        if (_view is null) return;
        if (@event.IsActionPressed("ui_cancel") || Pad.Pressed(@event, JoyButton.Start))
        {
            // B only goes back. Opening the menu has a button of its own.
            if (!_hud.CloseMenu() && !Pad.Pressed(@event, JoyButton.B)) OpenMenu();
        }
        else if (!Choosing) return;
        else if (@event is InputEventMouseMotion move) _land!.Marked = Under(move.Position) ?? _land.Marked;
        else if (@event is InputEventMouseButton { Pressed: true, ButtonIndex: MouseButton.Left } click) { if (Under(click.Position) is { } stop) Go(stop); }
        else if (@event is InputEventKey { Pressed: true } key) Step((key.IsAction("ui_down") || key.PhysicalKeycode == Key.S ? 1 : 0) - (key.IsAction("ui_up") || key.PhysicalKeycode == Key.W ? 1 : 0));
        if (Choosing && @event.IsActionPressed("ui_accept") && _land!.Marked is { } marked) Go(marked);
        else if (Choosing && _hud.PageFor(@event) is { } page) Ask(() => _game!.OpenAsync(page));
    }

    private void OpenMenu()
    {
        if (Choosing || Window.Open is not null && !_hud.MenuOpen) _hud.OpenMenu(() => { }, closed => SettingsPanel.Open(this, closed), Leave);
    }

    /// <summary>Saves and goes. If saving fails, only the second try leaves without it.</summary>
    private async void Leave()
    {
        Window.Locked = Window.Open is not null;
        var known = _unsaved;
        if (await Save() || known) Left?.Invoke();
        else Window.Locked = false;
    }
}
