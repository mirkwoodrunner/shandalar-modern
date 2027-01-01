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
/// -- --by-hand        with --autoplay, tap for mana by hand
/// -- --shape=1422x800 with --autoplay=mouse or pad, a screen of this shape, or else a Steam Deck's
/// -- --seed=7         play a particular duel
/// -- --give-up=main  with --autoplay=pad, give up at a decision of this kind, or busy for when there is none
/// -- --speed=4        run faster
/// -- --from-turn=9    start at a later turn
/// -- --ante           play for ante, as a campaign can
/// -- --rules=MODERN   play by another ruleset
/// -- --field=SWAMP    fight there (see Battlefield). CASTLE:U is the blue mage's
/// -- --dungeon=SILENCE   fight by the rule of a dungeon (DUNGEON_MODIFIERS in MapGenerator.js)
/// -- --foe=Mortis     fight against this one, by the name on the map (see Opponent)
/// -- --you=RED_BURN --opponent=BOSS_BLUE   skip the deck screen
/// -- --hand=mountain,shivan_dragon   start with these cards, on top of the deck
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
    private Battlefield? _field;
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

    /// <summary>The player puts their opening hand together first.</summary>
    public bool Sandbox { get; set; }
    /// <summary>The id of the ruleset for duels the player sets up here. Null for the classic one.</summary>
    public string? Ruleset { get; set; }
    /// <summary>The card set for those duels, and the decks they start with: the player's, and their opponent's.</summary>
    public string Cards { get; set; } = "CLASSIC";
    public string[] Usual { get; set; } = ["RED_BURN", "WHITE_WEENIE"];
    /// <summary>The window of the sandbox.</summary>
    public WindowPanel Table { get; } = new();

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
            if (_autoplay && Argument("by-hand") is not null) GameSettings.TapByHand();
            if (Sounds.Prepare() is { Length: > 0 } silent && _autoplay) throw new InvalidOperationException($"No sound for {string.Join(", ", silent)}");
            if (Argument("autoplay") == "mouse") AddChild(_mouse = new() { Hud = _hud, Players = _players });
            if (Argument("autoplay") == "pad") AddChild(_mouse = new PadCheck { Hud = _hud, Players = _players });
            if (Setup is not null)
            {
                // The one card that can bring in others the player owns.
                var extra = Setup.PlayerDeck!.Contains("ring_of_maruf") ? Setup.BinderIds ?? [] : [];
                await PrepareCards([.. Setup.PlayerDeck!, .. extra, Setup.Opponent, .. CardsOf(Setup.DungeonMod)]);
                await PlayDuel(Setup);
                return;
            }
            var seed = Argument("seed") is { } wanted ? wanted.ToInt() : (int)(GD.Randi() % 1_000_000) + 1;
            if (Sandbox)
            {
                await PlaySandbox(seed);
                return;
            }
            DeckInfo[] decks = [.. (await _game!.DecksAsync()).Where(d => d.Set == Cards)];
            var (you, opponent) = (Argument("you"), Argument("opponent"));
            while (true)
            {
                you ??= await PickDeck("Choose your deck", decks, Usual[0]);
                opponent ??= await PickDeck("Choose your opponent", decks, Usual[1]);
                var hand = Argument("hand")?.Split(',') ?? [];
                await PrepareCards([you, opponent, .. hand, .. CardsOf(Argument("dungeon"))]);
                GD.Print($"Duel seed {seed}, {you} against {opponent}");
                var again = await PlayDuel(new() { Seed = seed++, PlayerArchetype = you, Opponent = opponent, Ante = Argument("ante") is not null, Ruleset = Ruleset, Hand = hand, DungeonMod = Argument("dungeon") });
                if (_autoplay)
                {
                    GD.Print($"Heard {string.Join(", ", Sounds.Heard)}");
                    GetTree().Quit(0);
                    return;
                }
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

    private bool _stopPassing;

    private void OpenSettings()
    {
        if (_hud.Locked) return;
        _hud.Locked = true;
        SettingsPanel.Open(this, () => { _hud.Locked = false; Hurry(); },
            _view is not { Winner: null } view || _gaveUp ? null : ("Concede the duel", $"The duel counts as lost.{(view.Ante is null ? "" : " Your opponent gets your stake.")}", Forfeit));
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
        Sounds.StopMusic(1);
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
        // A copy, since the scene file stays loaded and every battlefield has its own light.
        var world = GetNode<WorldEnvironment>("Environment");
        world.Environment = ((Godot.Environment)world.Environment.Duplicate()).Kept();
        AddChild(_ambience = new() { Table = Lay(null, ""), NearLamp = GetNode<OmniLight3D>("Ember"), FarLamp = GetNode<OmniLight3D>("Moon") });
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

    /// <summary>Goes to a battlefield, and returns its ground.</summary>
    private ShaderMaterial Lay(string? kind, string color)
    {
        _field?.QueueFree();
        AddChild(_field = new() { Kind = kind, Color = color, Table = GetNode<MeshInstance3D>("Table"), Sun = GetNode<DirectionalLight3D>("Sun"), Air = GetNode<WorldEnvironment>("Environment").Environment });
        _effects.Use(_field.Ground);
        return _field.Ground;
    }

    private async Task<string> PickDeck(string question, DeckInfo[] decks, string unattended)
    {
        if (_autoplay && _mouse is null) return unattended;
        _hud.Loading("");
        var picked = new TaskCompletionSource<string>();
        var choices = decks.Select(d => new Choice(d.Id, d.Name, Color: d.Color));
        _hud.Choose(question, [.. choices], id => picked.TrySetResult(id), ("Back", () => Left?.Invoke()), decks.First(d => d.Id == unattended).Color);
        if (_mouse is not null) await _mouse.Pick(unattended);
        return await picked.Task;
    }

    // -- The sandbox ------------------------------------------------------------------------------------------

    private CardPainter _painter = null!;
    private bool _tested;

    /// <summary>Lets the player put a duel together and plays it, again and again until they go back.</summary>
    private async Task PlaySandbox(int seed)
    {
        // Over the curtain of the duel, which stays closed until there is one.
        var layer = new CanvasLayer { Layer = 3 };
        AddChild(layer);
        layer.AddChild(Table);
        _painter = new(GetParent(), cards => _game!.DeckFacesAsync(cards), Table, _closing.Token);
        Table.Searched += () => _painter.Window(rest: false);
        await CardFaces.Shared.PrepareAsync(GetParent(), [], _closing.Token);
        while (await SetUp() is { } wanted)
        {
            _painter.Rest();
            await PrepareCards([wanted.PlayerArchetype, wanted.Opponent, .. wanted.Hand ?? [], .. wanted.FoeHand ?? []]);
            var setup = new DuelSetup
            {
                Seed = 0, PlayerArchetype = wanted.PlayerArchetype, Opponent = wanted.Opponent, Ante = wanted.Ante, Hand = wanted.Hand, FoeHand = wanted.FoeHand, Ruleset = Ruleset,
            };
            bool again;
            do
            {
                GD.Print($"Sandbox seed {seed}, {wanted.PlayerArchetype} against {wanted.Opponent}, with {string.Join(", ", wanted.Hand ?? [])}");
                again = await PlayDuel(setup with { Seed = seed++ });
                // The tour (PadTour) goes on after a duel that plays itself.
                if (Argument("autoplay") is not null)
                {
                    GetTree().Quit(0);
                    return;
                }
            }
            while (again);
        }
        Left?.Invoke();
    }

    /// <summary>What the player wants to play, or null if they leave.</summary>
    private async Task<SandboxDuel?> SetUp()
    {
        _hud.Loading("");
        _hud.Locked = true;
        var step = await _game!.OpenSandboxAsync(Cards);
        // --test=<id> goes straight to a card test, the first time.
        if (Argument("test") is { } test && !_tested)
        {
            _tested = true;
            step = await _game.ChooseSandboxAsync($"run:{test}");
        }
        while (step.Window is { } window)
        {
            var answer = new TaskCompletionSource<string>();
            await _painter.ReadyAsync(window);
            _closing.Token.ThrowIfCancellationRequested();
            Table.Show(window, answer.SetResult);
            // Only what is on show. There are hundreds of others.
            _painter.Window(rest: false);
            step = await _game.ChooseSandboxAsync(await answer.Task);
        }
        _hud.Locked = false;
        return step.Duel;
    }

    /// <summary>For so many seconds a duel waits for card art. What comes later shows up during the duel.</summary>
    private const double Patience = 4;

    /// <summary>The cards that the rule of a dungeon shows, though they are in nobody's deck.</summary>
    private static string[] CardsOf(string? rule) => rule == "POWER_STRUGGLE" ? ["power_struggle"] : [];

    private async Task PrepareCards(params string[] decks)
    {
        await CardFaces.Shared.PrepareAsync(GetParent(), await _game!.DeckFacesAsync(decks), _closing.Token,
            (done, all) => _hud.Loading($"Loading card art, {done} of {all}"), Patience);
    }

    /// <summary>Returns true to play the same decks again.</summary>
    private async Task<bool> PlayDuel(DuelSetup setup)
    {
        // Nobody walks to a free duel, so it is fought where the opponent's deck is at home.
        var (field, owner) = setup.Field is not null || Setup is not null ? (setup.Field, setup.FieldColor ?? "")
            : Battlefield.HomeOf(setup.Opponent, (await _game!.DecksAsync()).FirstOrDefault(d => d.Id == setup.Opponent)?.Color ?? "");
        if (Argument("field")?.Split(':') is { } wanted) (field, owner) = (wanted[0], wanted.ElementAtOrDefault(1) ?? "");
        _ambience.Table = Lay(field, owner);
        var board = new Board { Faces = CardFaces.Shared, Camera = _camera };
        AddChild(board);
        // Whoever the player fights stands behind their cards.
        var body = new Opponent { Who = Opponent.NameOf(Argument("foe") ?? setup.Foe, setup.Opponent) };
        AddChild(body);
        _players["o"].Body = body;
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
        Sounds.Surround(null);
        Sounds.Score(null);
        Sounds.PlayMusic(Sounds.Battle(body.Who, field), loop: true);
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
            else if (step.Waiting is null && _stopPassing)
            {
                _stopPassing = false;
                step = await Told(_game.ActAsync(new("keepPriority") { EveryStep = !GameSettings.AutoPass }));
            }
            else if (step.Waiting is null) step = await Told(_game.NextAsync());
            else
            {
                var answer = _mouse is not null ? await _mouse.Give(Autoplayer.Choose(step), step.Waiting, input.Ask(step.Waiting))
                    : _autoplay ? Autoplayer.Choose(step) : await input.Ask(step.Waiting);
                step = await Told(_game.ActAsync(answer));
            }
            _closing.Token.ThrowIfCancellationRequested();
            if (step.Waiting is not null) _stopPassing = false;
            // While the player's priority passes by itself, they can take that back.
            else if (!_stopPassing) _hud.Ask("", null, step.Passing ? ("Stop passing", () => { _stopPassing = true; _hud.Clear(); }) : null);
            await director.Play(step);
        }

        bool? won = step.View.Victor is { } victor ? victor == "p" : null;
        if (won is { } decided)
        {
            _hud.Finale(decided);
            Sounds.PlayMusic(decided ? "victory" : "defeat", loop: false);
        }
        var (ending, tint) = won switch { true => ("Victory", new Color("ffce6b")), false => ("Defeat", new("c9cede")), null => ("Draw", new("e6dcc4")) };
        _hud.Banner(ending, tint, stay: true);
        GD.Print($"{won switch { true => "Won", false => "Lost", null => "Drawn" }} on turn {step.View.Turn}");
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
            _hud.Ask("", ("Leave the duel", () => { _hud.Clear(); Finished(result); }));
            _hud.Ending();
            if (Unattended) _hud.PressMain();
            return false;
        }
        var again = new TaskCompletionSource<bool>();
        _hud.Ask("", ("Play again", () => again.TrySetResult(true)), (Sandbox ? "Change cards" : "Change decks", () => again.TrySetResult(false)));
        _hud.Ending();
        if (_autoplay) again.SetResult(false);
        await again.Task;
        _hud.Clear();
        _hud.ShowMana("");
        _hud.HideBanner();
        _hud.ShowDuel(_view = null);
        _input = null;
        _players["o"].Body = null;
        foreach (var node in new Node[] { input, director, board, body }) node.QueueFree();
        return await again.Task;
    }

    /// <summary>Keeps what a step says for the log.</summary>
    private async Task<DuelStep> Told(Task<DuelStep> next)
    {
        var step = await next;
        _log.AddRange(step.Log);
        _view = step.View;
        await CardFaces.Shared.PrepareAsync(GetParent(), step.View.Reworded, _closing.Token);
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
