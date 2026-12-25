using System;
using System.Linq;
using System.Threading.Tasks;
using Godot;

namespace ShandalarModern;

/// <summary>
/// Goes from the start screen into a new campaign, around the map and back, with nothing but a gamepad. It fails
/// if a button does not do what the screen says. It starts a campaign and breaks the save in the end, so it needs a file of its own, with --save.
/// </summary>
public partial class PadTour : Node
{
    public required TitleScreen Start { get; init; }
    public required UpdatePanel Updates { get; init; }
    private int _pictures;

    private MapScene? Map => GetParent().GetChildren().OfType<MapScene>().FirstOrDefault(m => m.IsInsideTree());

    public override async void _Ready()
    {
        try
        {
            await Until(() => Start.Choosing, "The start screen did not open");
            await Press(JoyButton.B);
            Check(Start.Choosing, "B quit the game");
            await Press(JoyButton.Y);
            await Until(() => Updates.Page.Open is not null, "Y did not open the updates");
            await Picture("updates");
            await Press(JoyButton.B);
            await Until(() => Updates.Page.Open is null, "B did not close the updates");
            await Pick("settings");
            await Set("settings");
            await Until(() => Start.GetViewport().GuiGetFocusOwner() is not null && Updates.Visible, "The start screen did not come back after the settings");
            await Pick("walk");
            await Press(JoyButton.B);
            await Until(() => Start.FindChoice("walk") is not null, "B did not go back to the start");
            await Picture("start");
            await Pick("walk");
            await Until(() => Start.FindChoice("G") is not null, "The colors did not open");
            foreach (var color in "WUBRG")
            {
                await PadCheck.FocusOn(this, Start.FindChoice(color.ToString())!);
                if (Main.Argument("shots") is not null) await Seconds(1.6);
                await Picture($"magic-{color}");
            }
            await Pick("G");
            await Picture("difficulty");
            await Pick("APPRENTICE");
            await Until(() => Start.FindChoice("ante") is not null, "It does not ask about the ante");
            await Picture("ante");
            await Press(JoyButton.B);
            await Pick("APPRENTICE");
            await Pick("ante");
            if (Main.Argument("save") is { Length: > 0 } own && System.IO.File.Exists(own + ".records"))
            {
                await Until(() => Start.FindChoice("bring") is not null, "It does not ask about the relics");
                await Picture("relics");
                await Press(JoyButton.B);
                await Pick("ante");
                await Pick("bring");
            }
            await Until(() => Map?.Button("Menu") is { } menu && menu.IsVisibleInTree() && Map.Places.Count > 0, "The map did not open");
            await Seconds(1);
            await Picture("map");

            var (from, zoom) = (Map!.View.Player, Map.Zoom);
            foreach (var way in new[] { Vector2.Right, Vector2.Down, Vector2.Left, Vector2.Up })
            {
                Stick(JoyAxis.LeftX, way.X);
                Stick(JoyAxis.LeftY, way.Y);
                // In the map's own time, because frames can come much faster than that.
                var until = Map.View.Time + 0.5;
                await Until(() => Map.View.Time >= until || Map.Window.Open is not null, "Time stands still on the map");
                if (Map.View.Player != from) break;
            }
            Stick(JoyAxis.LeftX, 0);
            Stick(JoyAxis.LeftY, 0);
            Check(Map.View.Player != from, "The left stick did not move the player");
            Stick(JoyAxis.TriggerRight, 1);
            await Seconds(0.6);
            Stick(JoyAxis.TriggerRight, 0);
            Check(Map.Zoom < zoom - 0.5f, "The right trigger did not zoom in");
            await CloseWindows();

            await Press(JoyButton.X);
            await Until(() => Map.Window.Open is not null, "X did not open the deck");
            await Picture("deck");
            await SearchDeck();
            await Press(JoyButton.B);
            await Until(() => Map.Window.Open is null, "B did not close the deck");

            await Press(JoyButton.Back);
            await Until(() => Map.Window.Open?.Kind == "chronicle", "The View button did not open the chronicle");
            await Picture("chronicle");
            await Press(JoyButton.Back);
            await Until(() => Map.Window.Open is null, "The View button did not close the chronicle");

            await Press(JoyButton.B);
            Check(Map.Button("Save and leave") is not { } hidden || !hidden.IsVisibleInTree(), "B opened the menu");
            await Press(JoyButton.Start);
            await Until(() => Map.Button("Save and leave")?.IsVisibleInTree() == true, "Start did not open the menu");
            await Picture("menu");
            await PadCheck.FocusOn(this, Map.Button("Settings")!);
            await Press(JoyButton.A);
            await Set("settings-map");
            Check(Map.Button("Settings")!.IsVisibleInTree(), "The settings closed the menu too");
            await Press(JoyButton.B);
            await Until(() => Map.Button("Save and leave")?.IsVisibleInTree() != true, "B did not close the menu");
            await Leave();
            await Picture("continue");
            await Pick("walk");
            await Until(() => Start.FindChoice("new") is not null, "It does not warn before it ends the saved campaign");
            await Picture("warning");
            await Press(JoyButton.B);
            await Pick("continue");
            await Until(() => Map?.Places.Count > 0, "The campaign did not continue");
            if (Main.Argument("save") is { Length: > 0 } file)
            {
                await Seconds(0.5);
                await CloseWindows();
                await Leave();
                System.IO.File.WriteAllText(file, "This is no campaign");
                await Pick("continue");
                await Until(() => Start.Choosing && Start.FindChoice("continue") is null, "A broken save did not lead back to the start");
                await Picture("broken");
            }
            GD.Print("The whole tour worked with the gamepad");
            GetTree().Quit(0);
        }
        catch (Exception e)
        {
            GD.PrintErr(e);
            GetTree().Quit(1);
        }
    }

    /// <summary>Spells part of a name, takes that card out, looks for it in the collection, and puts it back.</summary>
    private async Task SearchDeck()
    {
        var (panel, bar) = (Map!.Window, Map.Window.Bar);
        string[] Names() => [.. panel.Shown.Select(id => panel.Open!.Cards.First(c => c.Card == id).About!.Name)];
        var (all, deck) = (Names(), Map.View.You.Deck);
        var card = panel.Open!.Cards.First(c => c.About!.Kind != "land");
        var part = new string([.. card.About!.Name.ToUpperInvariant().TakeWhile(char.IsLetter).Take(4)]);
        await Press(JoyButton.Y);
        Check(bar.Typing, "Y did not open the letters");
        foreach (var letter in part)
        {
            await PadCheck.FocusOn(this, bar.Find(letter.ToString()) ?? throw new InvalidOperationException($"There is no {letter}"));
            await Press(JoyButton.A);
        }
        Check(bar.Search.Text.Equals(part, StringComparison.OrdinalIgnoreCase) && Names().Contains(card.About.Name) && Names().Length < all.Length, $"{part} shows {string.Join(", ", Names())}");
        await Picture("deck-letters");
        await Press(JoyButton.B);
        Check(!bar.Typing && panel.Open is not null, "B did not just close the letters");
        await PadCheck.FocusOn(this, panel.Find(card.Id)!);
        await Press(JoyButton.A);
        await Until(() => panel.Open is not null && Map.View.You.Deck == deck - 1, "A did not take the card out");
        Check(bar.Search.Text.Length > 0, "The search was lost with the card");
        await Press(JoyButton.LeftShoulder);
        Check(Names().Length > 0 && panel.Open!.Cards.Where(c => panel.Find(c.Id) is not null).All(c => c.About!.Pile == "collection"), "L1 did not go to the collection");
        await Picture("deck-collection");
        await PadCheck.FocusOn(this, panel.Find($"in:{card.Card}")!);
        await Press(JoyButton.A);
        await Until(() => panel.Open is not null && Map.View.You.Deck == deck, "A did not put the card back");
        await Press(JoyButton.B);
        await Until(() => panel.Open is null, "B did not close the deck");
        await Press(JoyButton.X);
        await Until(() => panel.Open is not null, "X did not open the deck again");
        Check(Names().SequenceEqual(all), "The deck did not open with every card");
        await Press(JoyButton.X);
        Check(Names().SequenceEqual(all.Order(StringComparer.OrdinalIgnoreCase)), "X did not sort by name");
        await Press(JoyButton.X);
        await Press(JoyButton.X);
        Check(Names().SequenceEqual(all), "X did not come back to the first order");
    }

    /// <summary>Changes the duel speed in the open settings, and closes them.</summary>
    private async Task Set(string picture)
    {
        SettingsPanel? Open() => GetTree().Root.FindChildren("*", nameof(CanvasLayer), true, false).OfType<SettingsPanel>().FirstOrDefault(s => !s.IsQueuedForDeletion());
        await Until(() => Open() is not null, "The settings did not open");
        await Picture(picture);
        var (speed, full) = (GameSettings.DuelSpeed, GameSettings.FullScreen);
        await PadCheck.FocusOn(this, Open()!.Find("speed"));
        await Press(JoyButton.A);
        Check(GameSettings.DuelSpeed != speed && GameSettings.FullScreen == full, "A did not change the duel speed, or something else too");
        await Press(JoyButton.B);
        await Until(() => Open() is null, "B did not close the settings");
    }

    private async Task Leave()
    {
        await Press(JoyButton.Start);
        await Until(() => Map!.Button("Save and leave")?.IsVisibleInTree() == true, "Start did not open the menu");
        await PadCheck.FocusOn(this, Map!.Button("Save and leave")!);
        await Press(JoyButton.A);
        await Until(() => Start.FindChoice("continue") is not null, "The start screen does not offer to continue");
    }

    /// <summary>Somebody may have caught the player on the way. If there is no way out of it, the duel plays itself.</summary>
    private async Task CloseWindows()
    {
        while (Map?.Window.Open is { } window)
        {
            await PadCheck.FocusOn(this, Map.Window.Find(window.Choices.Last(c => !c.Off).Id)!);
            await Press(JoyButton.A);
            await Until(() => Map is null || Map.Window.Open != window, $"A did nothing in {window.Title}");
            await Seconds(0.3);
            await Until(() => Map is not null, "The duel did not end", 60);
            await Seconds(0.3);
        }
    }

    private async Task Pick(string id)
    {
        await Until(() => Start.FindChoice(id) is not null, $"{id} is not among the choices");
        await Seconds(0.1);
        await PadCheck.FocusOn(this, Start.FindChoice(id)!);
        await Press(JoyButton.A);
    }

    private async Task Press(JoyButton button)
    {
        await PadCheck.Press(this, button);
        await Seconds(0.1);
    }

    private static void Stick(JoyAxis axis, float value) => Input.ParseInputEvent(new InputEventJoypadMotion { Axis = axis, AxisValue = value });

    private static void Check(bool right, string trouble)
    {
        if (!right) throw new InvalidOperationException(trouble);
    }

    private async Task Until(Func<bool> done, string trouble, int seconds = 15)
    {
        for (var since = Time.GetTicksMsec(); !done();)
        {
            Check(Time.GetTicksMsec() - since < (ulong)seconds * 1000, trouble);
            await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        }
    }

    private async Task Seconds(double wait) => await ToSignal(GetTree().CreateTimer(wait), SceneTreeTimer.SignalName.Timeout);

    private async Task Picture(string name)
    {
        if (Main.Argument("shots") is not { Length: > 0 } folder) return;
        await Seconds(0.4);
        await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        GetViewport().GetTexture().GetImage().SavePng($"{folder}/tour-{++_pictures:00}-{name}.png");
    }
}
