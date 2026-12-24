using System;
using System.Linq;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// The start screen, and the way in and out of everything behind it.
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
    private readonly Hud _hud = new();
    private UpdatePanel? _updates;
    private Node? _open;
    private MapScene? _map;
    private CampaignFile? _store;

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
        AddChild(new Pad());
        AddChild(_hud);
        // The checks must never touch the player's own campaign.
        var walk = Argument("walk") is not null;
        var tour = Argument("tour") is not null;
        _store = Argument("save") is { Length: > 0 } file ? new(file) : walk || tour ? null : new(ProjectSettings.GlobalizePath("user://campaign.json"));
        if (Argument("continue") is not null && _store is not null) Walk(null);
        else if (walk) Walk(new(Seed(), Argument("color") ?? "R", Argument("difficulty") ?? "APPRENTICE"));
        else if (new[] { "duel", "autoplay", "you", "opponent", "from-turn" }.Any(a => Argument(a) is not null)) Duel();
        else Menu();
        if (tour) AddChild(new PadTour { Start = _hud, Updates = _updates! });
        if (Argument("update") == "check") AddChild(new UpdateCheck { Panel = _updates! });
    }

    public override void _UnhandledKeyInput(InputEvent @event)
    {
        if (@event is InputEventKey { Pressed: true, Echo: false, Keycode: Key.F11 })
        {
            var full = DisplayServer.WindowGetMode() == DisplayServer.WindowMode.Fullscreen;
            DisplayServer.WindowSetMode(full ? DisplayServer.WindowMode.Windowed : DisplayServer.WindowMode.Fullscreen);
        }
    }

    private void Menu() => Menu("Where to?", _store?.Exists == true);

    private void Menu(string question, bool saved)
    {
        _open?.QueueFree();
        _open = null;
        if (_updates is null) AddChild(_updates = new() { Opened = open => _hud.Locked = open });
        _updates.Show();
        Choice[] first = saved ? [new("continue", "Continue", Color: new("3f6b2f"))] : [];
        Ask(question, [.. first, new("walk", "New campaign", Color: new("3f5a6b")), new("duel", "Duel", Color: new("a4481f"))],
            id =>
            {
                if (id == "continue") Walk(null);
                else if (id == "duel") Duel();
                else if (_store?.Exists == true) Ask("This ends the campaign you have saved.", [new("new", "Start over", Color: new("a4481f"))], _ => NewJourney(), ("Back", Menu));
                else NewJourney();
            }, ("Quit", () => GetTree().Quit()));
    }

    private void Ask(string question, Choice[] choices, Action<string> picked, (string, Action) back)
    {
        _hud.Show();
        _hud.Loading("");
        _hud.Choose(question, choices, picked, back);
    }

    private static int Seed() => Argument("seed") is { } wanted ? wanted.ToInt() : (int)(GD.Randi() % 1_000_000) + 1;

    private void NewJourney()
    {
        Choice Magic(string color, string name) => new(color, name, Color: CardFaces.Tint(color).Darkened(0.35f));
        Ask("Choose your magic", [Magic("W", "White"), Magic("U", "Blue"), Magic("B", "Black"), Magic("R", "Red"), Magic("G", "Green")],
            color => Ask("How hard should it be?",
                [new("APPRENTICE", "Apprentice"), new("MAGICIAN", "Magician"), new("SORCERER", "Sorcerer"), new("WIZARD", "Wizard")],
                difficulty => Walk(new(Seed(), color, difficulty)), ("Back", NewJourney)),
            ("Back", Menu));
    }

    private void Open(Node scene)
    {
        _hud.Hide();
        _updates?.Hide();
        AddChild(_open = scene);
    }

    /// <summary>Opens the map for a new campaign, or without a setup for the saved one.</summary>
    private void Walk(JourneySetup? setup)
    {
        var map = Held.Load<PackedScene>("res://Scenes/Overworld.tscn").Instantiate<MapScene>();
        (map.Setup, map.Store, map.Left, map.Fight) = (setup, _store, Menu, duel => Fight(map, duel));
        map.Refused = () => Menu("This version can't open your saved campaign", saved: false);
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
