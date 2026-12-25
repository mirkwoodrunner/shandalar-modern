using System;
using System.Globalization;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// The title screen, and the way in and out of everything behind it.
/// <code>
/// -- --engine-check   open the engine check instead
/// -- --walk           go straight to the map (see MapScene)
/// -- --continue       go on with the saved campaign
/// -- --duel           go straight to the duel. Any argument of DuelScene does the same
/// -- --tour           go through the menus and the map with a gamepad (see PadTour). Needs --save
/// -- --update=check   update the game unattended (see UpdatePanel)
/// </code>
/// </summary>
public partial class Main : Node
{
    private readonly TitleScreen _title = new();
    private UpdatePanel? _updates;
    private Node? _open;
    private MapScene? _map;
    private CampaignFile? _store;
    private CampaignRecords? _records;

    /// <summary>The value of an argument, empty if it has none, or null if it was not given.</summary>
    public static string? Argument(string name)
    {
        var given = OS.GetCmdlineUserArgs().FirstOrDefault(a => a == $"--{name}" || a.StartsWith($"--{name}="));
        return given is null ? null : given.Contains('=') ? given.Split('=', 2)[1] : "";
    }

    public override void _Process(double delta) => Held.Sweep();

    public override void _Ready()
    {
        if (Argument("engine-check") is not null)
        {
            GetTree().CallDeferred(SceneTree.MethodName.ChangeSceneToFile, "res://Scenes/EngineCheck.tscn");
            return;
        }
        GameSettings.Load();
        AddChild(new Pad());
        AddChild(_title);
        // The checks must never touch the player's own campaign.
        var walk = Argument("walk") is not null;
        var tour = Argument("tour") is not null;
        _store = Argument("save") is { Length: > 0 } file ? new(file) : walk || tour ? null : new(ProjectSettings.GlobalizePath("user://campaign.json"));
        _records = Argument("save") is { Length: > 0 } own ? new(own + ".records") : walk || tour ? null : new(ProjectSettings.GlobalizePath("user://records.json"));
        if (Argument("continue") is not null && _store is not null) Walk(null);
        else if (walk) Walk(new(Seed(), Argument("color") ?? "R", Argument("difficulty") ?? "APPRENTICE", Argument("ante") is not null));
        else if (new[] { "duel", "autoplay", "you", "opponent", "from-turn" }.Any(a => Argument(a) is not null)) Duel();
        else Menu();
        if (tour) AddChild(new PadTour { Start = _title, Updates = _updates! });
        if (Argument("update") == "check") AddChild(new UpdateCheck { Panel = _updates! });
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
        var exists = _store?.Exists == true;
        var saved = exists ? _store!.Look() : null;
        _title.Open(saved?.Defeated ?? []);
        TitleChoice[] first = exists && trouble.Length == 0 ? [new("continue", "Continue", saved is null ? "" : Describe(saved))] : [];
        _title.Ask(trouble, "", [.. first, new("walk", "New campaign", _records is { Best: > 0 and var best } ? $"Best score {best.ToString("N0", CultureInfo.InvariantCulture)}" : ""), new("duel", "Duel"), new("settings", "Settings"), new("quit", "Quit")], id =>
        {
            switch (id)
            {
                case "continue": Walk(null); break;
                case "duel": Duel(); break;
                case "settings": Settings(); break;
                case "quit": GetTree().Quit(); break;
                case "walk" when exists: _title.Ask("Start over?", "This ends the campaign you have saved.", [new("new", "Start over")], _ => NewJourney(), Menu); break;
                default: NewJourney(); break;
            }
        });
    }

    private void Settings()
    {
        _title.Locked = true;
        // Its button would open the updates over the settings.
        _updates!.Hide();
        SettingsPanel.Open(this, () => { _updates.Show(); _title.Locked = false; });
    }

    private static string Describe(SavedCampaign saved)
    {
        var level = Difficulties.FirstOrDefault(d => d.Id == saved.Difficulty)?.Name ?? saved.Difficulty;
        var mages = saved.Defeated.Length switch { 0 => "", 1 => ", 1 mage defeated", var n => $", {n} mages defeated" };
        return $"{Magics.FirstOrDefault(m => m.Color == saved.Color).Name} {level}, {saved.Life} of {saved.MaxLife} life{mages}{(saved.Ante ? ", for ante" : "")}";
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
    private sealed record StartData(Difficulty[] Difficulties, Relic[] Relics);
    private static readonly StartData Start = JsonSerializer.Deserialize<StartData>(EngineFiles.Read("start.json"), JsonSerializerOptions.Web)!;
    private static Difficulty[] Difficulties => Start.Difficulties;

    private void NewJourney() => _title.Ask("Choose your magic", "Five mages vie for dominion, and Arzakon waits beyond the barrier.",
        [.. Magics.Select(m => new TitleChoice(m.Color, m.Name, m.Motto, m.Color))],
        AskDifficulty, Menu);

    private void AskDifficulty(string color) => _title.Ask("How hard should it be?", "",
        [.. Difficulties.Select(d => new TitleChoice(d.Id, d.Name, $"{d.Description} {d.Life} life."))],
        difficulty => AskAnte(color, difficulty), NewJourney, color);

    private void AskAnte(string color, string difficulty) => _title.Ask("Play for ante?", "This holds for the whole campaign. Some rare cards only turn up when you do.",
        [
            new("safe", "No", "Your cards are yours, whoever wins."),
            new("ante", "Yes", "Each side stakes a card, and the winner keeps both."),
        ],
        id => AskRelics(color, difficulty, id == "ante"), () => AskDifficulty(color), color);

    /// <summary>Asks whether the relics of earlier campaigns come along, if there are any.</summary>
    private void AskRelics(string color, string difficulty, bool ante)
    {
        void Go(string[] relics) => Walk(new(Seed(), color, difficulty, ante, relics, _records?.Best ?? 0));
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
        Open(_map = map);
    }

    /// <summary>
    /// The way from the map into a duel and back. The map leaves the tree but lives on, and all that
    /// passes between the two is the setup and the result.
    /// </summary>
    private async Task<DuelResult> Fight(MapScene map, DuelSetup setup)
    {
        var result = new TaskCompletionSource<DuelResult>();
        var duel = Held.Load<PackedScene>("res://Scenes/Duel.tscn").Instantiate<DuelScene>();
        (duel.Setup, duel.Finished, duel.Unattended) = (setup, result.SetResult, Argument("walk") is { Length: > 0 } || Argument("tour") is not null);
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
        if (IsInstanceValid(_map) && !_map!.IsInsideTree())
        {
            _map.End();
            _map.Free();
        }
        Held.Close();
    }

    private void Duel()
    {
        var duel = Held.Load<PackedScene>("res://Scenes/Duel.tscn").Instantiate<DuelScene>();
        duel.Left = Menu;
        Open(duel);
    }
}
