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

    private DuelScene? Duel => GetParent().GetChildren().OfType<DuelScene>().FirstOrDefault(d => !d.IsQueuedForDeletion());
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
            // A tap beside the window takes the focus away, and the gamepad has to get it back.
            await Pick("updates");
            await Until(() => Updates.Page.Open is not null, "The menu did not open the updates");
            await PadCheck.Click(this, new(40, 40));
            await PadCheck.FocusOn(this, Updates.Page.Find("back")!);
            await Press(JoyButton.A);
            await Until(() => Updates.Page.Open is null, "A did not close the updates after a click beside them");
            await Pick("settings");
            await Set("settings");
            await Until(() => Start.GetViewport().GuiGetFocusOwner() is not null && Updates.Visible, "The start screen did not come back after the settings");
            CreditsPanel? Credits() => GetTree().Root.FindChildren("*", nameof(CanvasLayer), true, false).OfType<CreditsPanel>().FirstOrDefault(c => !c.IsQueuedForDeletion());
            foreach (var button in new[] { JoyButton.A, JoyButton.B })
            {
                await Pick("credits");
                await Until(() => Credits()?.Back.HasFocus() == true, "The credits did not open");
                Check(Credits()!.Fits, "The credits do not fit on the screen");
                await Picture("credits");
                if (button == JoyButton.A)
                {
                    await Until(() => Credits()!.Down > 20, "The credits do not roll");
                    Stick(JoyAxis.LeftY, 1);
                    await Until(() => Credits()!.Most > 0 && Credits()!.Down == Credits()!.Most, "The left stick does not reach the end of the credits");
                    Stick(JoyAxis.LeftY, 0);
                    await Picture("credits-end");
                }
                await Press(button);
                await Until(() => Credits() is null && Updates.Visible, $"{button} did not close the credits");
            }
            await Sandbox();
            await Ascend();
            await Pick("walk");
            await Press(JoyButton.B);
            await Until(() => Start.FindChoice("walk") is not null, "B did not go back to the start");
            await Picture("start");
            await Pick("walk");
            await Until(() => Start.FindChoice("SPECTRAL_CHAOS") is not null, "A campaign does not ask which cards");
            await Picture("cards");
            await Pick("SPECTRAL_CHAOS");
            await Until(() => Start.FindChoice("G") is not null, "The colors did not open");
            foreach (var color in "WUBRG")
            {
                await PadCheck.FocusOn(this, Start.FindChoice(color.ToString())!);
                if (Main.Argument("shots") is not null) await Seconds(1.6);
                await Picture($"magic-{color}");
            }
            await Pick("G");
            await Until(() => Start.Field is not null, "It does not ask for a name");
            await Press(JoyButton.B);
            await Pick("G");
            await Until(() => Start.Field is not null, "It does not ask for a name again");
            foreach (var letter in "TALA")
            {
                await PadCheck.FocusOn(this, Start.Letter(letter)!);
                await Press(JoyButton.A);
            }
            foreach (var down in new[] { true, false }) Input.ParseInputEvent(new InputEventKey { Keycode = Key.Shift, PhysicalKeycode = Key.Shift, Pressed = down });
            await Until(() => Start.Letter('A') is null && Start.Field!.HasFocus(), "The letters stay without the gamepad");
            await Picture("name-keyboard");
            await Press(JoyButton.X);
            await Until(() => Start.Letter('A') is not null, "The letters do not come back with the gamepad");
            Check(Start.Field!.Text == "Tala", $"The letters wrote \"{Start.Field.Text}\"");
            await Picture("name");
            await Pick("go");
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
            // Some seeds start right beside a place, which opens on the way.
            if (Map.Window.Open is not null)
            {
                await Press(JoyButton.B);
                await Until(() => Map.Window.Open is null, "B did not leave the place beside the start");
            }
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
            await Until(() => Map.Choosing, "B did not close the deck");

            await Press(JoyButton.Back);
            await Until(() => Map.Window.Open?.Kind == "chronicle", "The View button did not open the chronicle");
            Check(Map.Window.Open!.Title.Contains("Tala"), "The chronicle does not know the name");
            await Picture("chronicle");
            await Press(JoyButton.Back);
            await Until(() => Map.Choosing, "The View button did not close the chronicle");

            await Press(JoyButton.B);
            Check(Map.Button("Save and leave") is not { } hidden || !hidden.IsVisibleInTree(), "B opened the menu");
            await Press(JoyButton.Start);
            await Until(() => Map.Button("Save and leave")?.IsVisibleInTree() == true, "Start did not open the menu");
            await Picture("menu");
            await PadCheck.FocusOn(this, Map.Button("Rules")!);
            await Press(JoyButton.A);
            await Until(() => Map.Window.Open?.Kind == "rules", "The rules did not open");
            await Picture("rules");
            foreach (var id in new[] { "food", "ante" })
            {
                var before = Map.Window.Open;
                await PadCheck.FocusOn(this, Map.Window.Find(id)!);
                await Press(JoyButton.A);
                await Until(() => Map.Window.Open is { } now && now != before && !now.Lines.SequenceEqual(before!.Lines), $"{id} changed nothing");
            }
            await Picture("rules-changed");
            await Press(JoyButton.B);
            await Until(() => Map.Choosing, "B did not close the rules");
            await Press(JoyButton.Start);
            await Until(() => Map.Button("Save and leave")?.IsVisibleInTree() == true, "Start did not open the menu again");
            await PadCheck.FocusOn(this, Map.Button("Settings")!);
            await Press(JoyButton.A);
            await Set("settings-map");
            Check(Map.Button("Settings")!.IsVisibleInTree(), "The settings closed the menu too");
            await Press(JoyButton.B);
            await Until(() => Map.Button("Save and leave")?.IsVisibleInTree() != true, "B did not close the menu");
            await Leave();
            await Picture("continue");
            await Pick("walk");
            // There are places for more, so nothing is in danger.
            await Until(() => Start.FindChoice("walk") is null, "A second campaign could not be started");
            await Picture("second");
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
            GD.Print($"Heard {string.Join(", ", Sounds.Heard)}");
            GD.Print("The whole tour worked with the gamepad");
            GetTree().Quit(0);
        }
        catch (Exception e)
        {
            GD.PrintErr(e);
            GetTree().Quit(1);
        }
    }

    /// <summary>Picks a card for the opening hand, watches the duel play itself, and comes back.</summary>
    private async Task Sandbox()
    {
        await Pick("duel");
        await Until(() => Start.FindChoice("sandbox") is not null || Start.FindChoice("SPECTRAL_CHAOS") is not null, "The duels did not open");
        // It only asks which cards if there is more than one set.
        if (Start.FindChoice("SPECTRAL_CHAOS") is not null)
        {
            await Picture("duel-cards");
            await Pick("SPECTRAL_CHAOS");
            await Pick("sandbox");
            await Until(() => Duel?.Table.Open is not null, "The sandbox of Spectral Chaos did not open");
            Check(Duel!.Table.Find("in:serra_angel") is null && Duel.Table.Open!.Cards.Any(c => c.Card == "ghost_rider"), "The sandbox has the cards of another set");
            await Picture("sandbox-chaos");
            await PadCheck.FocusOn(this, Duel.Table.Find("deck")!);
            await Press(JoyButton.A);
            await Until(() => Duel.Table.Open?.Kind == "decks", "The decks of Spectral Chaos did not open");
            Check(Duel.Table.Open!.Choices.Count(c => c.Id.StartsWith("SC_")) == 32, "Not every deck of Spectral Chaos is there");
            await Picture("sandbox-chaos-decks");
            await Press(JoyButton.B);
            await Until(() => Duel.Table.Open?.Kind == "sandbox", "B did not go back to the cards of Spectral Chaos");
            await Press(JoyButton.B);
            await Until(() => Start.FindChoice("walk") is not null, "B did not leave the sandbox of Spectral Chaos");
            await Pick("duel");
            await Pick("PREMODERN");
            await Pick("sandbox");
            await Until(() => Duel?.Table.Open is not null, "The sandbox of Premodern did not open");
            Check(Duel!.Table.Find("in:black_lotus") is null && Duel.Table.Open!.Cards.Any(c => c.Card == "soltari_monk"), "The sandbox has the cards of another set");
            await Picture("sandbox-premodern");
            await Press(JoyButton.B);
            await Until(() => Start.FindChoice("walk") is not null, "B did not leave the sandbox of Premodern");
            await Pick("duel");
            await Pick("CLASSIC");
            await Until(() => Start.FindChoice("sandbox") is not null, "It does not go on after the cards");
            await Press(JoyButton.B);
            await Until(() => Start.FindChoice("CLASSIC") is not null, "B did not go back to the card sets");
            await Pick("CLASSIC");
            await Until(() => Start.FindChoice("sandbox") is not null, "It does not go on after the cards");
        }
        await Picture("duel");
        await Pick("sandbox");
        await Until(() => Duel?.Table.Open is not null, "The sandbox did not open");
        var table = Duel!.Table;
        await Picture("sandbox");
        if (table.Find("tests") is { } tests)
        {
            await PadCheck.FocusOn(this, tests);
            await Press(JoyButton.A);
            await Until(() => table.Open?.Title == "Card tests", "The card tests did not open");
            await Seconds(0.3);
            Check(table.Fits, "The list of card tests goes past the edge of the screen");
            await Picture("sandbox-tests");
            await PadCheck.FocusOn(this, table.Find(table.Open!.Choices.Last(c => c.Id != "back").Id)!);
            await Seconds(0.3);
            Check(table.InSight, "The list does not follow the gamepad to the last card test");
            await Picture("sandbox-tests-end");
            await Press(JoyButton.B);
            await Until(() => table.Open?.Title == "Sandbox", "B did not leave the card tests");
        }
        await Press(JoyButton.Y);
        foreach (var letter in "SERRA")
        {
            await PadCheck.FocusOn(this, table.Bar.Find(letter.ToString())!);
            await Press(JoyButton.A);
        }
        await Press(JoyButton.B);
        await PadCheck.FocusOn(this, table.Find("in:serra_angel") ?? throw new InvalidOperationException("The search does not find Serra Angel"));
        await Press(JoyButton.A);
        await Until(() => table.Open?.Cards[0].Id == "out:serra_angel", "A did not take the card");
        await Until(() => CardFaces.Shared.Has("serra_angel"), "The card has no picture", 60);
        await Seconds(1);
        await Picture("sandbox-card");
        await PadCheck.FocusOn(this, table.Find("deck")!);
        await Press(JoyButton.A);
        await Until(() => table.Open?.Kind == "decks", "The decks did not open");
        await Picture("sandbox-decks");
        Check(table.Find("RED_BURN")!.Visible && !table.Find("GREEN_STOMPY")!.Visible, "The decks don't start with the color of the chosen one");
        await Press(JoyButton.RightShoulder);
        Check(!table.Find("RED_BURN")!.Visible && table.Find("GREEN_STOMPY")!.Visible, "R1 did not show the green decks");
        await Picture("sandbox-decks-green");
        await Press(JoyButton.B);
        await Until(() => table.Open?.Kind == "sandbox", "B did not go back to the cards");
        await PadCheck.FocusOn(this, table.Find("play")!);
        await Press(JoyButton.A);
        await Until(() => table.Open is null, "The duel did not start");
        await Until(() => table.Open is not null, "The duel did not end", 240);
        Check(table.Open!.Cards[0].Id == "out:serra_angel", "The hand is gone after the duel");
        await Press(JoyButton.B);
        await Until(() => Start.FindChoice("walk") is not null, "B did not leave the sandbox");
    }

    /// <summary>Sets out on an Ascent, goes to the first stop, and leaves again. AscentCheck goes all the way.</summary>
    private async Task Ascend()
    {
        await Pick("ascent");
        await Until(() => Start.FindChoice("new") is not null, "The Ascent did not open");
        await Picture("ascent");
        await Pick("new");
        await Until(() => Start.FindChoice("CLASSIC") is not null, "The Ascent does not ask which cards");
        await Pick("CLASSIC");
        await Until(() => Start.FindChoice("R") is not null, "The Ascent does not ask for a color");
        await Press(JoyButton.B);
        await Until(() => Start.FindChoice("CLASSIC") is not null, "B did not go back to the card sets");
        await Press(JoyButton.B);
        await Until(() => Start.FindChoice("new") is not null, "B did not go back to the Ascent");
        await Pick("new");
        await Pick("CLASSIC");
        await Pick("R");
        await Until(() => Start.Field is not null, "The Ascent does not ask for a name");
        await Pick("go");
        await Until(() => Start.FindChoice("higher") is not null, "The Ascent does not ask for a level");
        // Only if the records this tour starts with say so is more than the lowest open.
        var opened = Main.Argument("save") is { Length: > 0 } own && System.IO.File.Exists(own + ".records") && System.IO.File.ReadAllText(own + ".records").Contains("\"R\"");
        await Picture("ascent-level");
        await Pick("higher");
        Check(Start.FindChoice("higher")?.HasFocus() == true, "Another button has the focus after a level that is not open");
        for (var i = 0; i < 3; i++) await Pick("lower");
        Check(Start.FindChoice("lower")?.HasFocus() == true, "Another button has the focus after going down");
        await Picture("ascent-lowest");
        await Pick("higher");
        await Pick("go");
        AscentScene? Ascent() => GetParent().GetChildren().OfType<AscentScene>().FirstOrDefault(a => !a.IsQueuedForDeletion());
        await Until(() => Ascent()?.Window?.Open?.Kind == "gift", "The Ascent did not start with a wish");
        await Picture("ascent-gift");
        await Press(JoyButton.A);
        // Some wishes ask for cards first.
        for (var i = 0; i < 4 && !Ascent()!.Choosing; i++)
        {
            await Until(() => Ascent()!.Choosing || Ascent()!.Window.Open is not null, "Nothing came of the wish");
            // The page to forget a card starts on the way back.
            if (Ascent()!.Window.Open is { Cards: [var card, ..] }) await PadCheck.FocusOn(this, Ascent()!.Window.Find(card.Id)!);
            if (!Ascent()!.Choosing) await Press(JoyButton.A);
            await Seconds(0.3);
        }
        await Until(() => Ascent()!.Choosing, "The wish did not end");
        await Picture("ascent-act");
        Check(Ascent()!.View!.Act!.Level == (opened ? 1 : 0), $"It set out on level {Ascent()!.View!.Act!.Level}");
        await Press(JoyButton.A);
        await Until(() => Ascent()!.Window.Open?.Kind == "encounter", "A did not go to the first stop");
        await Picture("ascent-encounter");
        // The menu opens over a window, and leaves it as it was.
        var meeting = Ascent()!.Window.Open;
        await Press(JoyButton.Start);
        await Until(() => Ascent()!.Button("Save and leave")?.IsVisibleInTree() == true, "Start did not open the menu over a window of the Ascent");
        await Press(JoyButton.B);
        Check(Ascent()!.Button("Save and leave")?.IsVisibleInTree() != true && Ascent()!.Window.Open == meeting, "B did not just close the menu over a window of the Ascent");
        await PadCheck.FocusOn(this, Ascent()!.Window.Find("fight")!);
        await Press(JoyButton.A);
        await Until(() => Ascent() is { } back && back.IsInsideTree() && back.Window.Open?.Kind is "reward" or "defeat", "The first duel did not end", 240);
        await Seconds(1.5);
        await Picture("ascent-after");
        var won = Ascent()!.Window.Open!.Kind == "reward";
        await Press(JoyButton.B);
        Check(!won || Ascent()!.Window.Open is not null, "B turned the reward down");
        await PadCheck.FocusOn(this, Ascent()!.Window.Find(won ? Ascent()!.Window.Open!.Cards[0].Id : "up")!);
        await Press(JoyButton.A);
        await Until(() => Ascent()!.Choosing, "The Ascent did not go on");
        await Press(JoyButton.Start);
        await Until(() => Ascent()!.Button("Save and leave")?.IsVisibleInTree() == true, "Start did not open the menu of the Ascent");
        await PadCheck.FocusOn(this, Ascent()!.Button("Save and leave")!);
        await Press(JoyButton.A);
        await Until(() => Start.FindChoice("walk") is not null, "The Ascent did not close");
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
        foreach (var art in new[] { false, true })
        {
            await PadCheck.FocusOn(this, Open()!.Find("art"));
            await Press(JoyButton.A);
            Check(GameSettings.CardArt == art, "A did not turn the card art on or off");
        }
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
            await Until(() => Map!.Choosing || Map.Window.Open is not null, "The map stands still");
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
