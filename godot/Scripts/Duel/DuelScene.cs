using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// The playable duel, with any deck against any other.
/// <code>
/// -- --autoplay       play one duel unattended, then exit 0, or 1 if anything failed
/// -- --autoplay=mouse play it by really moving, clicking and dragging the mouse
/// -- --autoplay=pad   play it by really pressing the buttons of a gamepad
/// -- --shots=folder   with --autoplay=pad, save a picture of every kind of decision
/// -- --seed=7         play a particular duel
/// -- --give-up=main  with --autoplay=pad, give up at a decision of this kind, or busy for when there is none
/// -- --speed=4        run faster
/// -- --from-turn=9    start at a later turn
/// -- --ante           play for ante, as a campaign can
/// -- --you=RED_BURN --opponent=BOSS_BLUE   skip the deck screen
/// </code>
/// </summary>
public partial class DuelScene : Node3D
{
    private readonly CancellationTokenSource _closing = new();
    private readonly Hud _hud = new();
    private readonly Dictionary<string, Medallion> _players = [];
    private Camera3D _camera = null!;
    private Effects _effects = null!;
    private Ambience _ambience = null!;
    private TargetArrow _arrow = null!;
    private DuelGame? _game;
    private MouseCheck? _mouse;
    private bool _autoplay;
    private readonly List<LogLine> _log = [];
    private PlayerInput? _input;
    private DuelView? _view;
    private bool _gaveUp;

    /// <summary>Called when the player is done with duels.</summary>
    public Action? Left { get; set; }

    /// <summary>One given duel instead of a choice of decks. <see cref="Finished"/> gets how it ended.</summary>
    public DuelSetup? Setup { get; set; }
    public Action<DuelResult>? Finished { get; set; }

    /// <summary>Plays itself, for checks.</summary>
    public bool Unattended { get => _autoplay; set => _autoplay = value; }

    private static string? Argument(string name) => Main.Argument(name);

    public override async void _Ready()
    {
        _autoplay |= Argument("autoplay") is not null;
        Hurry();
        try
        {
            await Prepare();
            if (Argument("autoplay") == "mouse") AddChild(_mouse = new() { Hud = _hud, Players = _players });
            if (Argument("autoplay") == "pad") AddChild(_mouse = new PadCheck { Hud = _hud, Players = _players });
            if (Setup is not null)
            {
                // The one card that can bring in others the player owns.
                var extra = Setup.PlayerDeck!.Contains("ring_of_maruf") ? Setup.BinderIds ?? [] : [];
                await PrepareCards([.. Setup.PlayerDeck!, .. extra, Setup.Opponent]);
                await PlayDuel(Setup);
                return;
            }
            var seed = Argument("seed") is { } wanted ? wanted.ToInt() : (int)(GD.Randi() % 1_000_000) + 1;
            var decks = await _game!.DecksAsync();
            var (you, opponent) = (Argument("you"), Argument("opponent"));
            while (true)
            {
                you ??= await PickDeck("Choose your deck", decks, "RED_BURN");
                opponent ??= await PickDeck("Choose your opponent", decks, "WHITE_WEENIE");
                await PrepareCards(you, opponent);
                GD.Print($"Duel seed {seed}, {you} against {opponent}");
                var again = await PlayDuel(new() { Seed = seed++, PlayerArchetype = you, Opponent = opponent, Ante = Argument("ante") is not null });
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
            if (Finished is null) return;
            await ToSignal(GetTree().CreateTimer(4), SceneTreeTimer.SignalName.Timeout);
            Finished(new(null, null));
        }
    }

    /// <summary>Runs the duel as fast as the player wants it.</summary>
    private static void Hurry() => Engine.TimeScale = Argument("speed") is { } speed ? speed.ToFloat() : GameSettings.DuelSpeeds[GameSettings.DuelSpeed].Speed;

    private void OpenSettings()
    {
        if (_hud.Locked) return;
        _hud.Locked = true;
        SettingsPanel.Open(this, () => { _hud.Locked = false; Hurry(); },
            _view is not { Winner: null } view || _gaveUp ? null : ("Give up the duel", $"The duel counts as lost.{(view.Ante is null ? "" : " Your opponent gets your stake.")}", Forfeit));
    }

    private void Forfeit()
    {
        _gaveUp = true;
        _input?.Forfeit();
    }

    private void OpenLog()
    {
        if (_hud.Locked) return;
        _hud.Locked = true;
        LogPanel.Open(this, _log, () => _hud.Locked = false);
    }

    public override void _ExitTree()
    {
        if (Argument("speed") is null) Engine.TimeScale = 1;
        _closing.Cancel();
        _game?.Dispose();
    }

    // -- The table --------------------------------------------------------------------------------------------

    private async Task Prepare()
    {
        AddChild(_hud);
        _hud.Settings += OpenSettings;
        _hud.Log += OpenLog;
        _hud.Loading("Setting the table");
        _camera = GetNode<Camera3D>("Camera");
        _effects = new() { Camera = _camera };
        var table = (ShaderMaterial)GetNode<MeshInstance3D>("Table").GetActiveMaterial(0);
        _effects.Use(table);
        AddChild(_ambience = new() { Table = table, NearLamp = GetNode<OmniLight3D>("Ember"), FarLamp = GetNode<OmniLight3D>("Moon") });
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
        _hud.Choose(question, [.. choices], id => picked.TrySetResult(id), ("Back", () => Left?.Invoke()));
        if (_mouse is not null) await _mouse.Pick(unattended);
        return await picked.Task;
    }

    private async Task PrepareCards(params string[] decks)
    {
        await CardFaces.Shared.PrepareAsync(GetParent(), await _game!.DeckFacesAsync(decks), _closing.Token,
            (done, all) => _hud.Loading($"Loading card art, {done} of {all}"));
    }

    /// <summary>Returns true to play the same decks again.</summary>
    private async Task<bool> PlayDuel(DuelSetup setup)
    {
        var board = new Board { Faces = CardFaces.Shared, Camera = _camera };
        AddChild(board);
        var director = new Director { Board = board, Effects = _effects, Ambience = _ambience, Hud = _hud, Arrow = _arrow, Players = _players };
        var input = new PlayerInput { Board = board, Hud = _hud, Arrow = _arrow, Players = _players };
        AddChild(director);
        AddChild(input);
        if (_mouse is not null) _mouse.Board = board;
        if (_mouse is PadCheck pad) pad.Input = input;

        _log.Clear();
        (_input, _gaveUp) = (input, false);
        var step = await Told(_game!.BeginAsync(setup));
        _hud.ShowDuel(step.View);
        void ShowLife()
        {
            _players["p"].SetLife(step.View.You.Life, true);
            _players["o"].SetLife(step.View.Opponent.Life, true);
        }
        ShowLife();
        _hud.Reveal();
        if (Argument("from-turn") is { } turn)
        {
            step = await Task.Run(() => SkipTo(turn.ToInt(), step));
            board.Sync(step.View);
            ShowLife();
        }
        else await Deal(director, step);
        while (step.Waiting?.Kind != "over")
        {
            if (_gaveUp) step = await Told(_game.ActAsync(new("forfeit")));
            else if (step.Waiting is null) step = await Told(_game.NextAsync());
            else
            {
                var answer = _mouse is not null ? await _mouse.Give(Autoplayer.Choose(step), step.Waiting, input.Ask(step.Waiting))
                    : _autoplay ? Autoplayer.Choose(step) : await input.Ask(step.Waiting);
                step = await Told(_game.ActAsync(answer));
            }
            _closing.Token.ThrowIfCancellationRequested();
            await director.Play(step);
        }

        var won = step.View.Winner == "p";
        _hud.Finale(won);
        _hud.Banner(won ? "Victory" : "Defeat", won ? new("ffce6b") : new("c9cede"), stay: true);
        GD.Print($"{(won ? "Won" : "Lost")} on turn {step.View.Turn}");
        await _effects.Pause(1);
        if (step.View.Ante is { } ante)
        {
            Texture2D[] Faces(CardView[] cards) => [.. cards.Select(c => CardFaces.Shared.Has(c.Id) ? CardFaces.Shared[c.Id].Full : CardFaces.Shared.Back)];
            _hud.ShowSpoils(Faces(ante.Won(won)), Faces(ante.Gone(won)));
            // Seen before the button that takes it all away.
            await _effects.Pause(0.6f);
        }
        if (Finished is not null)
        {
            var result = new DuelResult(won, step.View.You.Life, AnteResult.Of(step.View.Ante));
            _hud.Ask("", ("Carry on", () => { _hud.Clear(); Finished(result); }));
            if (Unattended) _hud.PressMain();
            return false;
        }
        var again = new TaskCompletionSource<bool>();
        _hud.Ask("", ("Play again", () => again.TrySetResult(true)), ("Change decks", () => again.TrySetResult(false)));
        if (_autoplay) again.SetResult(false);
        await again.Task;
        _hud.Clear();
        _hud.ShowMana("");
        _hud.HideBanner();
        _hud.ShowDuel(_view = null);
        _input = null;
        foreach (var node in new Node[] { input, director, board }) node.QueueFree();
        return await again.Task;
    }

    /// <summary>Keeps what a step says for the log.</summary>
    private async Task<DuelStep> Told(Task<DuelStep> next)
    {
        var step = await next;
        _log.AddRange(step.Log);
        _view = step.View;
        return step;
    }

    /// <summary>Plays unattended and unseen up to a turn, so a late moment can be looked at quickly.</summary>
    private async Task<DuelStep> SkipTo(int turn, DuelStep step)
    {
        while (step.View.Turn < turn && step.Waiting?.Kind != "over")
        {
            step = await Told(step.Waiting is null ? _game!.NextAsync() : _game!.ActAsync(Autoplayer.Choose(step)));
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
        var stakes = view.Ante is not { } ante ? []
            : new[] { ("p", ante.Yours), ("o", ante.Theirs) }.SelectMany(side => side.Item2.Select(c => new DuelEvent { Type = "ante", Who = side.Item1, Card = c, From = "lib" }));
        await director.Play(opening with { Events = [.. stakes, .. draws] });
    }
}
