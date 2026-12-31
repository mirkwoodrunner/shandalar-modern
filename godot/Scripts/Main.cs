using System;
using System.Globalization;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;
using ShandalarModern.Overworld;
using ShandalarModern.Updates;

namespace ShandalarModern;

/// <summary>
/// The title screen, and the way in and out of everything behind it.
/// <code>
/// -- --engine-check   open the engine check instead
/// -- --walk           go straight to the map (see MapScene)
/// -- --continue       go on with the saved campaign
/// -- --duel           go straight to the duel, or with --duel=sandbox to the sandbox. Any argument of DuelScene does the same
/// -- --cards=<id>     the card set for any of these, for example SPECTRAL_CHAOS
/// -- --test=<id>      go straight to a card test of the sandbox (src/session/testDecks.js)
/// -- --ascent         go straight to an Ascent (see AscentScene)
/// -- --tour           go through the menus and the map with a gamepad (see PadTour). Needs --save
/// -- --update=check   update the game unattended (see UpdatePanel)
/// </code>
/// </summary>
public partial class Main : Node
{
    private readonly TitleScreen _title = new();
    private UpdatePanel? _updates;
    private Node? _open;
    /// <summary>The map or the Ascent, which can be waiting for a duel to end.</summary>
    private Node? _journey;
    private bool _climbs;
    private string _cards = "";
    private string _name = "";
    private CardStock? _stock;
    /// <summary>The files a campaign can be kept in. _store is the one being played.</summary>
    private CampaignFile[] _slots = [];
    private CampaignFile? _store;
    private const int Saves = 5;
    private CampaignFile? _climb;
    private CampaignRecords? _records;

    /// <summary>The value of an argument, empty if it has none, or null if it was not given.</summary>
    public static string? Argument(string name)
    {
        var given = OS.GetCmdlineUserArgs().FirstOrDefault(a => a == $"--{name}" || a.StartsWith($"--{name}="));
        return given is null ? null : given.Contains('=') ? given.Split('=', 2)[1] : "";
    }

    public override void _Process(double delta)
    {
        Held.Sweep();
        if (_open is not null) return;
        // The title screen looks over the sea.
        if (_title.Visible)
        {
            Sounds.Surround("sea");
            Sounds.Score(null);
        }
        _title.Note = _stock?.Notice ?? "";
        if (_updates?.Offer is { } offer && _title.FindChoice("updates") is { } entry && entry.Text != offer) entry.Text = offer;
    }

    private void Repaint() => _ = CardFaces.Shared.RepaintAsync(this);

    public override void _Ready()
    {
        if (Argument("engine-check") is not null)
        {
            GetTree().CallDeferred(SceneTree.MethodName.ChangeSceneToFile, "res://Scenes/EngineCheck.tscn");
            return;
        }
        GameSettings.Load();
        AddChild(new Pad());
        AddChild(new Sounds());
        AddChild(_title);
        // The checks must never touch the player's own campaign.
        var walk = Argument("walk") is not null;
        var tour = Argument("tour") is not null;
        var ascent = Argument("ascent") is not null;
        // The first keeps the name of the one save there used to be.
        _slots = Argument("save") is { Length: > 0 } file ? [.. Enumerable.Range(1, Saves).Select(n => new CampaignFile(n == 1 ? file : $"{file}.{n}"))]
            : walk || tour || ascent ? [] : [.. Enumerable.Range(1, Saves).Select(n => new CampaignFile(ProjectSettings.GlobalizePath(n == 1 ? "user://campaign.json" : $"user://campaign{n}.json")))];
        _store = _slots.FirstOrDefault(s => s.Exists) ?? _slots.FirstOrDefault();
        _climb = Argument("save") is { Length: > 0 } beside ? new(beside + ".ascent") : walk || tour || ascent ? null : new(ProjectSettings.GlobalizePath("user://ascent.json"));
        _records = Argument("save") is { Length: > 0 } own ? new(own + ".records") : walk || tour || ascent ? null : new(ProjectSettings.GlobalizePath("user://records.json"));
        if (Argument("continue") is not null && _store is not null) Walk(null);
        else if (walk) Walk(new(Seed(), Argument("color") ?? "R", Argument("difficulty") ?? "APPRENTICE", Argument("ante") is not null, Cards: Argument("cards")));
        else if (ascent) Climb(new(Seed(), Argument("color") ?? "R", Mode: "ascent", Cards: Argument("cards"), Level: (Argument("level") ?? "0").ToInt()));
        else if (Argument("duel") == "sandbox" || Argument("test") is not null) Duel(sandbox: true);
        else if (new[] { "duel", "autoplay", "you", "opponent", "from-turn" }.Any(a => Argument(a) is not null)) Duel();
        else Menu();
        // Nothing may be loaded any more once an update is in place, and painting loads fonts and shaders.
        AddChild(_stock = new() { First = Start.Opponents, Pace = () => _open is DuelScene || _updates?.Updater is { State: UpdateState.Downloading or UpdateState.GoingBack } or { Restart: true } ? 0 : _open is null ? 2 : 1 });
        GameSettings.CardArtChanged += Repaint;
        if (tour) AddChild(new PadTour { Start = _title, Updates = _updates! });
        if (Argument("update") == "check") AddChild(new UpdateCheck { Panel = _updates!, Start = _title });
    }

    public override void _UnhandledKeyInput(InputEvent @event)
    {
        if (@event is InputEventKey { Pressed: true, Echo: false, Keycode: Key.F11 })
            GameSettings.FullScreen = !GameSettings.FullScreen;
    }

    private void Menu() => Menu("");

    /// <param name="trouble">Why the player is back here, if something went wrong. Then the save can't be continued.</param>
    private void Menu(string trouble)
    {
        _open?.QueueFree();
        _open = null;
        if (_updates is null) AddChild(_updates = new() { Opened = open => _title.Locked = open });
        _updates.Show();
        var kept = _slots.Where(s => s.Exists).ToArray();
        var exists = kept.Length > 0;
        // The one played last, or else the newest.
        if (_store?.Exists != true) _store = kept.MaxBy(s => s.Written) ?? _slots.FirstOrDefault();
        var saved = exists ? _store!.Look() : null;
        _title.Open(saved?.Defeated ?? []);
        TitleChoice[] first = exists && (trouble.Length == 0 || kept.Length > 1) ? [new("continue", "Continue", kept.Length > 1 ? $"{kept.Length} saved campaigns" : saved is null ? "" : Describe(saved))] : [];
        _title.Ask(trouble, "", [.. first, new("walk", "New campaign", _records is { Best: > 0 and var best } ? $"Best score {best.ToString("N0", CultureInfo.InvariantCulture)}" : ""), new("ascent", "Ascent"), new("duel", "Duel"), new("settings", "Settings"), new("updates", "Updates"), new("credits", "Credits"), new("quit", "Quit")], id =>
        {
            switch (id)
            {
                case "continue" when kept.Length > 1: AskSave("Which campaign?", "", kept, () => Walk(null)); break;
                case "continue": Walk(null); break;
                case "ascent": AskAscent(); break;
                case "duel": AskDuel(); break;
                case "settings": Settings(); break;
                case "credits": Over(closed => CreditsPanel.Open(this, closed)); break;
                case "updates": _updates!.OpenPage(); break;
                case "quit": GetTree().Quit(); break;
                case "walk" when exists && kept.Length == _slots.Length:
                    AskSave("Replace which?", "Every save is taken. The one you choose ends here.", kept, () => NewJourney(false)); break;
                default:
                    if (id == "walk") _store = _slots.FirstOrDefault(s => !s.Exists);
                    NewJourney(false);
                    break;
            }
        });
    }

    /// <summary>Lets the player pick one of their saved campaigns.</summary>
    private void AskSave(string heading, string story, CampaignFile[] kept, Action then) => _title.Ask(heading, story,
        [.. kept.Select((s, i) => new TitleChoice($"save{i}", s.Look() is { Name.Length: > 0 } named ? named.Name : $"Campaign {Array.IndexOf(_slots, s) + 1}",
            s.Look() is { } look ? Describe(look with { Name = "" }) : "This save can't be read."))],
        id => { _store = kept[int.Parse(id[4..])]; then(); }, Menu);

    private void Settings() => Over(closed => SettingsPanel.Open(this, closed));

    /// <summary>Opens a page over the menu.</summary>
    /// <param name="open">Gets what to do once the page has closed.</param>
    private void Over(Action<Action> open)
    {
        _title.Locked = true;
        // Its button would open the updates over the page.
        _updates!.Hide();
        open(() => { _updates.Show(); _title.Locked = false; });
    }

    private static string Describe(SavedCampaign saved, bool climbs = false)
    {
        var level = climbs ? saved.Level == 0 ? "" : $" level {saved.Level}" : " " + (Difficulties.FirstOrDefault(d => d.Id == saved.Difficulty)?.Name ?? saved.Difficulty);
        var mages = saved.Defeated.Length switch { 0 => "", 1 => ", 1 mage defeated", var n => $", {n} mages defeated" };
        return $"{(saved.Name.Length > 0 ? $"{saved.Name}. " : "")}{Magics.FirstOrDefault(m => m.Color == saved.Color).Name}{level}, {saved.Life} of {saved.MaxLife} life{mages}{(saved.Ante ? ", for ante" : "")}{(Start.DuelSets.FirstOrDefault(s => s.Id == saved.Cards) is { } set ? $", {set.Name} cards" : "")}";
    }

    private static int Seed() => Argument("seed") is { } wanted ? wanted.ToInt() : (int)(GD.Randi() % 1_000_000) + 1;

    private static readonly (string Color, string Name, string Motto)[] Magics =
    [
        ("W", "White", "The light of justice guides your blade."),
        ("U", "Blue", "Knowledge is the mightiest spell of all."),
        ("B", "Black", "Power demands sacrifice, others' or yours."),
        ("R", "Red", "Strike first. Strike hard. Ask questions never."),
        ("G", "Green", "The land itself rises to answer your call."),
    ];

    private sealed record Difficulty(string Id, string Name, string Description, int Life);
    private sealed record Relic(string Id, string Name);
    private sealed record CardSet(string Id, string Name, string Effect);
    private sealed record DuelSet(string Id, string Name, string Effect, string Ruleset, bool Hidden, string[] Decks);
    private sealed record StartData(Difficulty[] Difficulties, Relic[] Relics, CardSet[] CardSets, DuelSet[] DuelSets, string[] Levels, string[] Opponents);
    private static readonly StartData Start = JsonSerializer.Deserialize<StartData>(EngineFiles.Read("start.json"), JsonSerializerOptions.Web)!;
    private static Difficulty[] Difficulties => Start.Difficulties;

    /// <summary>A short campaign along paths, with the mages at the end of each act.</summary>
    private void AskAscent()
    {
        var saved = _climb?.Exists == true ? _climb.Look() : null;
        TitleChoice[] first = _climb?.Exists == true ? [new("continue", "Continue", saved is null ? "" : Describe(saved, climbs: true))] : [];
        _title.Ask("Ascent", "Five lands, and a mage at the end of each. Choose your path and take a card from everyone you beat. The third defeat is the last.",
            [.. first, new("new", "Set out", first.Length > 0 ? "This ends the Ascent you have saved." : "")],
            id => { if (id == "continue") Climb(null); else NewJourney(true); }, Menu);
    }

    /// <summary>Asks which cards there should be, if there is more than one set.</summary>
    /// <param name="climbs">For an Ascent, not a campaign.</param>
    private void NewJourney(bool climbs)
    {
        (_climbs, _cards) = (climbs, Start.CardSets[0].Id);
        if (Start.CardSets.Length == 1) AskMagic();
        else _title.Ask("Which cards?", "They stay the same for the whole journey, and so do the rules that come with them.",
            [.. Start.CardSets.Select(s => new TitleChoice(s.Id, s.Name, s.Effect))], id => { _cards = id; AskMagic(); }, Back);
    }

    private void Back() { if (_climbs) AskAscent(); else Menu(); }

    private void AskMagic()
    {
        var climbs = _climbs;
        _title.Ask("Choose your magic", climbs ? "Each color opens its own ascension levels." : "Five mages vie for dominion, and Arzakon waits beyond the barrier.",
            [.. Magics.Select(m => new TitleChoice(m.Color, m.Name, climbs && LevelOf(m.Color) is > 0 and var level ? $"Up to level {level}. {m.Motto}" : m.Motto, m.Color))], AskName, Start.CardSets.Length > 1 ? () => NewJourney(climbs) : Back);
    }

    private void AskName(string color) => _title.AskWords("What is your name?", "", GameSettings.PlayerName, $"The {Magics.First(m => m.Color == color).Name} Mage", 24, name =>
    {
        _name = name;
        // Not the one that goes with a color, or it would stay for the next.
        GameSettings.PlayerName = Magics.Any(m => name == $"The {m.Name} Mage") ? "" : name;
        if (_climbs) AskLevel(color, LevelOf(color));
        else AskDifficulty(color);
    }, AskMagic, color);

    private int LevelOf(string color) => Math.Min(Start.Levels.Length, _records?.LevelOf(_cards, color) ?? 0);

    /// <summary>How hard an Ascent is. The next level opens by completing the highest one so far.</summary>
    /// <param name="chosen">What the player pressed to get here.</param>
    private void AskLevel(string color, int level, string? chosen = null)
    {
        var (open, magic) = (LevelOf(color), Magics.First(m => m.Color == color).Name);
        var story = level == 0 ? "No handicap. This is where everybody starts." : Start.Levels[level - 1]
            + (level == 1 ? "" : level == 2 ? " On top of that comes level 1." : $" On top of that come levels 1 to {level - 1}.");
        var higher = level == Start.Levels.Length ? "There is none." : level < open ? $"Level {level + 1}" : $"Complete {(level == 0 ? "an Ascent" : $"level {level}")} with {magic} to open level {level + 1}.";
        _title.Ask(level == 0 ? "The Ascent" : $"Ascension level {level}", story,
            [new("go", "Set out"), new("higher", "Higher level", higher), new("lower", "Lower level", level == 0 ? "This is the lowest." : level == 1 ? "No handicap" : $"Level {level - 1}")],
            id =>
            {
                if (id == "go") Climb(new(Seed(), color, Name: _name, Mode: "ascent", Cards: _cards, Level: level));
                else if (id == "higher" && level < open) AskLevel(color, level + 1, id);
                else if (id == "lower" && level > 0) AskLevel(color, level - 1, id);
            }, () => AskName(color), color);
        // Several presses in a row should not end up on another button.
        if (chosen is not null) _title.FindChoice(chosen)?.GrabFocus();
    }

    private void AskDifficulty(string color) => _title.Ask("How hard should it be?", "",
        [.. Difficulties.Select(d => new TitleChoice(d.Id, d.Name, $"{d.Description} {d.Life} life."))],
        difficulty => AskAnte(color, difficulty), () => AskName(color), color);

    private void AskAnte(string color, string difficulty) => _title.Ask("Play for ante?", "Some rare cards only turn up when you do. You can change your mind on the way, under Rules in the menu.",
        [
            new("safe", "No", "Your cards are yours, whoever wins."),
            new("ante", "Yes", "Each side stakes a card, and the winner keeps both."),
        ],
        id => AskRelics(color, difficulty, id == "ante"), () => AskDifficulty(color), color);

    /// <summary>Asks whether the relics of earlier campaigns come along, if there are any.</summary>
    private void AskRelics(string color, string difficulty, bool ante)
    {
        void Go(string[] relics) => Walk(new(Seed(), color, difficulty, ante, relics, _records?.BestOf(_cards) ?? 0, _name, Cards: _cards));
        var known = Start.Relics.Where(r => _records?.Relics.Contains(r.Id) == true).ToArray();
        if (known.Length == 0) { Go([]); return; }
        _title.Ask("Bring your relics?", $"You took these from the mages you defeated: {string.Join(", ", known.Select(r => r.Name))}.",
            [
                new("bring", "Yes", "They work from the first step on."),
                new("leave", "No", "Start with nothing. You keep them for another time."),
            ],
            id => Go(id == "bring" ? [.. known.Select(r => r.Id)] : []), () => AskAnte(color, difficulty), color);
    }

    private void Open(Node scene)
    {
        _title.Close();
        _updates?.Hide();
        AddChild(_open = scene);
    }

    /// <summary>Opens the map for a new campaign, or without a setup for the saved one.</summary>
    private void Walk(JourneySetup? setup)
    {
        var map = Held.Load<PackedScene>("res://Scenes/Overworld.tscn").Instantiate<MapScene>();
        (map.Setup, map.Store, map.Records, map.Left, map.Fight) = (setup, _store, _records, Menu, duel => Fight(map, duel));
        map.Refused = () => Menu("This version can't open your saved campaign");
        Open(_journey = map);
    }

    /// <summary>Sets out on an Ascent, or without a setup goes on with the saved one.</summary>
    private void Climb(JourneySetup? setup)
    {
        var climb = Held.Load<PackedScene>("res://Scenes/Ascent.tscn").Instantiate<AscentScene>();
        (climb.Setup, climb.Store, climb.Records, climb.Left, climb.Fight) = (setup, _climb, _records, Menu, duel => Fight(climb, duel));
        climb.Refused = () => Menu("This version can't open your saved Ascent");
        Open(_journey = climb);
        if (Argument("ascent") == "check" && setup is not null) AddChild(new AscentCheck { Ascent = climb });
    }

    /// <summary>
    /// The way from the map or an Ascent into a duel and back. It leaves the tree but lives on, and all that
    /// passes between the two is the setup and the result.
    /// </summary>
    private async Task<DuelResult> Fight<T>(T map, DuelSetup setup) where T : Node, IJourney
    {
        var result = new TaskCompletionSource<DuelResult>();
        var duel = Held.Load<PackedScene>("res://Scenes/Duel.tscn").Instantiate<DuelScene>();
        (duel.Setup, duel.Finished, duel.Unattended) = (setup, result.SetResult, Argument("walk") is { Length: > 0 } || Argument("tour") is not null || Argument("ascent") == "check");
        map.Away = true;
        RemoveChild(map);
        AddChild(_open = duel);
        var ended = await result.Task;
        duel.QueueFree();
        CardFaces.Shared.Keep([.. setup.PlayerDeck!, .. setup.BinderIds!]);
        AddChild(_open = map);
        map.Away = false;
        return ended;
    }

    public override void _ExitTree()
    {
        if (IsInstanceValid(_journey) && !_journey!.IsInsideTree())
        {
            ((IJourney)_journey).End();
            _journey.Free();
        }
        GameSettings.CardArtChanged -= Repaint;
        FaceStore.Close();
        Held.Close();
    }

    /// <summary>The card sets for a single duel. A set that isn't finished is only there with its own art.</summary>
    private static DuelSet[] DuelSets => [.. Start.DuelSets.Where(s => !s.Hidden || CardArt.HasShipped)];

    /// <summary>A duel outside a campaign. Asks which cards there should be, if there is more than one set.</summary>
    private void AskDuel()
    {
        _cards = DuelSets[0].Id;
        if (DuelSets.Length == 1) AskTable();
        else _title.Ask("Which cards?", "Both of you play with them, by the rules that come with them.",
            [.. DuelSets.Select(s => new TitleChoice(s.Id, s.Name, s.Effect))], id => { _cards = id; AskTable(); }, Menu);
    }

    private void AskTable() => _title.Ask("Duel", "",
        [
            new("decks", "Two decks", "Pick a deck for you and one for your opponent."),
            new("sandbox", "Sandbox", "Start with the cards you want in your hand."),
        ],
        id => Duel(id == "sandbox"), DuelSets.Length > 1 ? AskDuel : Menu);

    private void Duel(bool sandbox = false)
    {
        var duel = Held.Load<PackedScene>("res://Scenes/Duel.tscn").Instantiate<DuelScene>();
        var set = Start.DuelSets.First(s => s.Id == (Argument("cards") ?? (_cards.Length > 0 ? _cards : "CLASSIC")));
        (duel.Cards, duel.Usual) = (set.Id, set.Decks);
        (duel.Left, duel.Sandbox, duel.Ruleset, duel.Unattended) = (Menu, sandbox, Argument("rules") ?? set.Ruleset, Argument("tour") is not null);
        Open(duel);
    }
}
