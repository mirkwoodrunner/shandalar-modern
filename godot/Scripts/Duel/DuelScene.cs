using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>
/// The playable duel, with any deck against any other.
/// <code>
/// -- --engine-check   open the engine check instead
/// -- --autoplay       play one duel unattended, then exit 0, or 1 if anything failed
/// -- --autoplay=mouse play it by really moving, clicking and dragging the mouse
/// -- --seed=7         play a particular duel
/// -- --speed=4        run faster
/// -- --from-turn=9    start at a later turn
/// -- --you=RED_BURN --opponent=BOSS_BLUE   skip the deck screen
/// </code>
/// </summary>
public partial class DuelScene : Node3D
{

    private readonly CancellationTokenSource _closing = new();
    private readonly Hud _hud = new();
    private readonly CardFaces _faces = new();
    private readonly Dictionary<string, Medallion> _players = [];
    private Camera3D _camera = null!;
    private Effects _effects = null!;
    private TargetArrow _arrow = null!;
    private DuelGame? _game;
    private MouseCheck? _mouse;
    private bool _autoplay;

    private static string? Argument(string name) => OS.GetCmdlineUserArgs()
        .FirstOrDefault(a => a == $"--{name}" || a.StartsWith($"--{name}="))?.Split('=', 2).ElementAtOrDefault(1) ?? (OS.GetCmdlineUserArgs().Contains($"--{name}") ? "" : null);

    public override async void _Ready()
    {
        if (Argument("engine-check") is not null)
        {
            GetTree().CallDeferred(SceneTree.MethodName.ChangeSceneToFile, "res://Scenes/EngineCheck.tscn");
            return;
        }
        _autoplay = Argument("autoplay") is not null;
        if (Argument("speed") is { } speed) Engine.TimeScale = speed.ToFloat();
        try
        {
            await Prepare();
            if (Argument("autoplay") == "mouse") AddChild(_mouse = new() { Hud = _hud, Players = _players });
            var seed = Argument("seed") is { } wanted ? wanted.ToInt() : (int)(GD.Randi() % 1_000_000) + 1;
            var decks = await _game!.DecksAsync();
            var (you, opponent) = (Argument("you"), Argument("opponent"));
            while (true)
            {
                you ??= await PickDeck("Choose your deck", decks, "RED_BURN");
                opponent ??= await PickDeck("Choose your opponent", decks, "WHITE_WEENIE");
                await PrepareCards(you, opponent);
                GD.Print($"Duel seed {seed}, {you} against {opponent}");
                var again = await PlayDuel(seed++, you, opponent);
                if (_autoplay) { GetTree().Quit(0); return; }
                if (!again) (you, opponent) = (null, null);
            }
        }
        catch (OperationCanceledException) { }
        catch (Exception e)
        {
            GD.PrintErr(e);
            if (_autoplay) { GetTree().Quit(1); return; }
            _hud.Loading($"Something went wrong and the duel has to stop.\n{e.Message}");
        }
    }

    public override void _ExitTree()
    {
        _closing.Cancel();
        _game?.Dispose();
    }

    public override void _UnhandledKeyInput(InputEvent @event)
    {
        if (@event is InputEventKey { Pressed: true, Echo: false, Keycode: Key.F11 })
        {
            var full = DisplayServer.WindowGetMode() == DisplayServer.WindowMode.Fullscreen;
            DisplayServer.WindowSetMode(full ? DisplayServer.WindowMode.Windowed : DisplayServer.WindowMode.Fullscreen);
        }
    }

    // -- The table --------------------------------------------------------------------------------------------

    private async Task Prepare()
    {
        AddChild(_hud);
        _hud.Loading("Setting the table");
        _camera = GetNode<Camera3D>("Camera");
        _effects = new() { Camera = _camera };
        _effects.Use((ShaderMaterial)GetNode<MeshInstance3D>("Table").GetActiveMaterial(0));
        _arrow = new() { Camera = _camera };
        AddChild(_effects);
        AddChild(_arrow);
        foreach (var (who, color) in new[] { ("p", new Color("c8421e")), ("o", new Color("d8d2bd")) })
        {
            _players[who] = new() { Who = who, Color = color };
            AddChild(_players[who]);
        }

        _game = new(EngineFiles.Read("engine.bundle.js"));
        await _effects.Prewarm();
    }

    private async Task<string> PickDeck(string question, DeckInfo[] decks, string unattended)
    {
        if (_autoplay && _mouse is null) return unattended;
        _hud.Loading("");
        var picked = new TaskCompletionSource<string>();
        var choices = decks.Select(d => new Choice(d.Id, d.Name, Color: d.Color.Length > 1 ? new("7d6426") : CardFaces.Tint(d.Color).Darkened(0.35f)));
        _hud.Choose(question, [.. choices], id => picked.TrySetResult(id), ("Quit", () => GetTree().Quit()));
        if (_mouse is not null) await _mouse.Pick(unattended);
        return await picked.Task;
    }

    private async Task PrepareCards(params string[] decks)
    {
        var cards = await _game!.DeckFacesAsync(decks);
        var names = cards.Select(c => (c.Id, c.Name)).ToList();
        var art = await CardArt.LoadAsync(names, done => _hud.Loading($"Loading card art, {done} of {names.Count}"), _closing.Token);
        _hud.Loading("Painting cards");
        await _faces.PaintAsync(this, cards, art);
    }

    /// <summary>Returns true to play the same decks again.</summary>
    private async Task<bool> PlayDuel(int seed, string you, string opponent)
    {
        var board = new Board { Faces = _faces, Camera = _camera };
        AddChild(board);
        var director = new Director { Board = board, Effects = _effects, Hud = _hud, Arrow = _arrow, Players = _players };
        var input = new PlayerInput { Board = board, Hud = _hud, Arrow = _arrow, Players = _players };
        AddChild(director);
        AddChild(input);
        if (_mouse is not null) _mouse.Board = board;

        var step = await _game!.BeginAsync(new() { Seed = seed, PlayerArchetype = you, Opponent = opponent });
        foreach (var player in _players.Values) player.SetLife(20, true);
        _hud.Reveal();
        if (Argument("from-turn") is { } turn)
        {
            step = await Task.Run(() => SkipTo(turn.ToInt(), step));
            board.Sync(step.View);
            foreach (var (who, life) in new[] { ("p", step.View.You.Life), ("o", step.View.Opponent.Life) }) _players[who].SetLife(life, true);
        }
        else await Deal(director, step);
        while (step.Waiting?.Kind != "over")
        {
            if (step.Waiting is null) step = await _game.NextAsync();
            else
            {
                var answer = _mouse is not null ? await _mouse.Give(Autoplayer.Choose(step), step.Waiting, input.Ask(step.Waiting))
                    : _autoplay ? Autoplayer.Choose(step) : await input.Ask(step.Waiting);
                step = await _game.ActAsync(answer);
            }
            _closing.Token.ThrowIfCancellationRequested();
            await director.Play(step);
        }

        var won = step.View.Winner == "p";
        _hud.Banner(won ? "Victory" : "Defeat", won ? new("ffce6b") : new("c9cede"), stay: true);
        GD.Print($"{(won ? "Won" : "Lost")} on turn {step.View.Turn}");
        await _effects.Pause(1);
        var again = new TaskCompletionSource<bool>();
        _hud.Ask("", ("Play again", () => again.TrySetResult(true)), ("Change decks", () => again.TrySetResult(false)));
        if (_autoplay) again.SetResult(false);
        await again.Task;
        _hud.Clear();
        _hud.ShowMana("");
        _hud.HideBanner();
        foreach (var node in new Node[] { input, director, board }) node.QueueFree();
        return await again.Task;
    }

    /// <summary>Plays unattended and unseen up to a turn, so a late moment can be looked at quickly.</summary>
    private async Task<DuelStep> SkipTo(int turn, DuelStep step)
    {
        while (step.View.Turn < turn && step.Waiting?.Kind != "over")
        {
            step = step.Waiting is null ? await _game!.NextAsync() : await _game!.ActAsync(Autoplayer.Choose(step));
        }
        return step;
    }

    /// <summary>Shows the opening hands being dealt, by turning the first view into draws.</summary>
    private static async Task Deal(Director director, DuelStep opening)
    {
        var view = opening.View;
        var draws = view.You.Hand.Select(c => new DuelEvent { Type = "draw", Who = "p", Iid = c.Iid, Card = c, From = "lib" })
            .Zip(view.Opponent.Hand.Select(iid => new DuelEvent { Type = "draw", Who = "o", Iid = iid, From = "lib" }))
            .SelectMany(pair => new[] { pair.First, pair.Second });
        await director.Play(opening with { Events = [.. draws] });
    }
}
