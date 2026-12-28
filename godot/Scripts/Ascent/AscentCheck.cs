using System;
using System.Linq;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// Goes through an Ascent with the gamepad: takes a path, fights the first duel for real, looks at the deck, leaves
/// through the menu and continues. The second duel counts as lost and the others as won, so that it sees every kind of stop and the end.
/// With --shots=folder it saves a picture of everything it sees for the first time.
/// </summary>
public partial class AscentCheck : Node
{
    private readonly System.Collections.Generic.HashSet<string> _seen = [];
    private bool _fought, _lost;

    public required AscentScene Ascent { get; set; }

    private Task Press(JoyButton button) => PadCheck.Press(this, button);
    private static void Check(bool right, string trouble) { if (!right) throw new InvalidOperationException(trouble); }

    private async Task Seconds(double time) => await ToSignal(GetTree().CreateTimer(time), SceneTreeTimer.SignalName.Timeout);

    private async Task Until(Func<bool> done, string trouble, int seconds = 20)
    {
        // In real time. Without pictures the game's own time runs far ahead of the engine's answers.
        for (var since = Time.GetTicksMsec(); !done();)
        {
            Check(Time.GetTicksMsec() - since < (ulong)seconds * 1000, trouble);
            await Seconds(0.1);
        }
    }

    private async Task Picture(string name)
    {
        if (Main.Argument("shots") is not { Length: > 0 } folder || !_seen.Add(name)) return;
        await Seconds(1.2);
        await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        GetViewport().GetTexture().GetImage().SavePng($"{folder}/ascent-{_seen.Count:00}-{name}.png");
    }

    private void Watch()
    {
        var real = Ascent.Fight!;
        Ascent.Fight = async duel =>
        {
            GD.Print($"Duel against {duel.Opponent} with {duel.OpponentLife} life on {duel.Field}");
            if (!_fought)
            {
                _fought = true;
                await real(duel);
            }
            // The second one is lost, to see that the run goes on.
            else if (!_lost) { _lost = true; return new(false, 0); }
            return new(true, Math.Max(6, duel.Life!.Value - 6));
        };
    }

    public override async void _Ready()
    {
        try
        {
            Watch();
            await Until(() => Ascent.Window?.Open?.Kind == "gift", "The Ascent did not begin with a wish", 60);
            var act = -1;
            var left = false;
            for (var i = 0; Ascent.View!.Over is null; i++)
            {
                await Until(() => Ascent.Choosing || Ascent.Window.Open is not null, "Nothing happens any more", 300);
                if (Ascent.Window.Open is { } window) { await Answer(window); continue; }
                var now = Ascent.View.Act!;
                if (act != now.Number) { act = now.Number; GD.Print($"Act {act + 1}, {now.Color}, {Ascent.View.You.Life} life, {Ascent.View.You.Deck} cards"); await Picture($"act-{now.Color}"); }
                if (!left && _fought) { await LeaveAndContinue(); left = true; continue; }
                if (_lost && _seen.Add("defeat")) Check(_seen.Contains("beaten") && Ascent.View.You.Life == (Ascent.View.You.MaxLife + 1) / 2, "The defeat did not cost what it should");
                await Walk(now, i);
            }
            await Until(() => Ascent.Window.Open?.Kind == "over", "It did not end");
            await Picture("over");
            await PadCheck.FocusOn(this, Ascent.Window.Find("leave")!);
            await Press(JoyButton.A);
            await Until(() => !IsInstanceValid(Ascent) || !Ascent.IsInsideTree(), "It did not close at the end");
            await Seconds(0.5);
            GD.Print($"Heard {string.Join(", ", Sounds.Heard)}");
            GD.Print("The whole Ascent worked with the gamepad");
            GetTree().Quit(0);
        }
        catch (Exception e)
        {
            GD.PrintErr(e);
            GetTree().Quit(1);
        }
    }

    /// <summary>Takes a path, a different one each time, and waits until something happens at its end.</summary>
    private async Task Walk(ActView act, int turn)
    {
        var open = act.Stops.Where(s => s.Open).OrderBy(s => s.Y).ToArray();
        // Whatever kind of stop hasn't been seen yet, or the next in turn.
        var goal = open.FirstOrDefault(s => !_seen.Contains($"stop {s.Kind}")) ?? open[turn % open.Length];
        for (var i = 0; i < open.Length * 2 && Ascent.Marked != goal.Id; i++)
            await Press(Array.FindIndex(open, s => s.Id == Ascent.Marked) < Array.IndexOf(open, goal) ? JoyButton.DpadDown : JoyButton.DpadUp);
        Check(Ascent.Marked == goal.Id, $"The gamepad can't choose {goal.Name}");
        _seen.Add($"stop {goal.Kind}");
        await Press(JoyButton.A);
        await Until(() => Ascent.View!.Act!.At == goal.Id || Ascent.View.Act.Number != act.Number, $"The player did not get to {goal.Name}");
    }

    private async Task Answer(MapWindow window)
    {
        await Seconds(0.1);
        await Picture($"window-{window.Kind}");
        if (window.Kind == "over") return;
        if (window.Kind == "defeat") _seen.Add("beaten");
        var options = window.Choices.Where(c => !c.Off && c.Id is not ("back" or "leave")).Select(c => c.Id).ToList();
        // One look at what a card can be forgotten from, and otherwise the first thing on offer.
        var id = window.Kind == "encounter" ? options.FirstOrDefault(o => o.StartsWith("read:") && o != "read:mist" && _seen.Add(o)) ?? "fight" : window.Kind == "camp" && _seen.Add("forgot") ? "forget" : window.Kind is "reward" or "drop" or "copy" or "call" or "change" ? window.Cards[0].Id
            : window.Kind == "shop" ? "leave" : options.FirstOrDefault() ?? "leave";
        await PadCheck.FocusOn(this, Ascent.Window.Find(id)!);
        await Press(JoyButton.A);
        await Until(() => Ascent.Window.Open != window, $"A did not choose {id}");
    }

    private async Task LeaveAndContinue()
    {
        await Press(JoyButton.X);
        await Until(() => Ascent.Window.Open?.Kind == "deck", "X did not open the deck");
        await Picture("deck");
        await Press(JoyButton.B);
        await Until(() => Ascent.Choosing, "B did not close the deck");
        if (Ascent.View!.Menu.Any(m => m.Id == "scrolls"))
        {
            await Press(JoyButton.LeftShoulder);
            await Until(() => Ascent.Window.Open?.Kind == "scrolls", "L1 did not open the scrolls");
            await Picture("scrolls");
            await Press(JoyButton.B);
            await Until(() => Ascent.Choosing, "B did not close the scrolls");
        }
        await Press(JoyButton.Start);
        await Until(() => Ascent.Button("Save and leave")?.IsVisibleInTree() == true, "Start did not open the menu");
        await PadCheck.FocusOn(this, Ascent.Button("Save and leave")!);
        var before = Ascent.View!;
        await Press(JoyButton.A);
        var title = GetParent().GetChildren().OfType<TitleScreen>().First();
        foreach (var choice in new[] { "ascent", "continue" })
        {
            await Until(() => title.Visible && title.FindChoice(choice)?.IsVisibleInTree() == true, $"There is no way to {choice}");
            await Picture($"title-{choice}");
            await PadCheck.FocusOn(this, title.FindChoice(choice)!);
            await Press(JoyButton.A);
        }
        await Until(() => GetParent().GetChildren().OfType<AscentScene>().Any(s => !s.IsQueuedForDeletion() && s.Choosing), "It did not continue");
        Ascent = GetParent().GetChildren().OfType<AscentScene>().First(s => !s.IsQueuedForDeletion());
        Watch();
        Check(Ascent.View!.You == before.You && Ascent.View.Menu.SequenceEqual(before.Menu) && Ascent.View.Act!.At == before.Act!.At, "It did not continue where it was left");
    }
}
