using System.Linq;
using Godot;

namespace ShandalarModern;

/// <summary>
/// The start screen, and the way in and out of everything behind it.
/// <code>
/// -- --engine-check   open the engine check instead
/// -- --walk           go straight to the map (see MapScene)
/// -- --duel           go straight to the duel. Any argument of DuelScene does the same
/// </code>
/// </summary>
public partial class Main : Node
{
    private readonly Hud _hud = new();
    private Node? _open;

    /// <summary>The value of an argument, empty if it has none, or null if it was not given.</summary>
    public static string? Argument(string name)
    {
        var given = OS.GetCmdlineUserArgs().FirstOrDefault(a => a == $"--{name}" || a.StartsWith($"--{name}="));
        return given is null ? null : given.Contains('=') ? given.Split('=', 2)[1] : "";
    }

    public override void _Ready()
    {
        if (Argument("engine-check") is not null)
        {
            GetTree().CallDeferred(SceneTree.MethodName.ChangeSceneToFile, "res://Scenes/EngineCheck.tscn");
            return;
        }
        AddChild(_hud);
        if (Argument("walk") is not null) Walk();
        else if (new[] { "duel", "autoplay", "you", "opponent", "from-turn" }.Any(a => Argument(a) is not null)) Duel();
        else Menu();
    }

    public override void _UnhandledKeyInput(InputEvent @event)
    {
        if (@event is InputEventKey { Pressed: true, Echo: false, Keycode: Key.F11 })
        {
            var full = DisplayServer.WindowGetMode() == DisplayServer.WindowMode.Fullscreen;
            DisplayServer.WindowSetMode(full ? DisplayServer.WindowMode.Windowed : DisplayServer.WindowMode.Fullscreen);
        }
    }

    private void Menu()
    {
        _open?.QueueFree();
        _open = null;
        _hud.Show();
        _hud.Loading("");
        _hud.Choose("Where to?", [new("walk", "Explore the land", Color: new("3f6b2f")), new("duel", "Duel", Color: new("a4481f"))],
            id => { if (id == "walk") Walk(); else Duel(); }, ("Quit", () => GetTree().Quit()));
    }

    private void Open(Node scene)
    {
        _hud.Hide();
        AddChild(_open = scene);
    }

    private void Walk()
    {
        var map = GD.Load<PackedScene>("res://Scenes/Overworld.tscn").Instantiate<MapScene>();
        map.Left = Menu;
        Open(map);
    }

    private void Duel()
    {
        var duel = GD.Load<PackedScene>("res://Scenes/Duel.tscn").Instantiate<DuelScene>();
        duel.Left = Menu;
        Open(duel);
    }
}
