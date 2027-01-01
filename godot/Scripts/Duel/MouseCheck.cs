using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>
/// Checks the controls by using them. Given a decision, it moves, clicks and drags the mouse as a
/// player would, then fails if the duel understood anything else. <see cref="PadCheck"/> does the same with a gamepad.
/// </summary>
public partial class MouseCheck : Node
{
    private int _plays;

    /// <summary>The duel being played. None yet while decks are being chosen.</summary>
    public Board Board { get; set; } = null!;
    public required Hud Hud { get; init; }
    public required Dictionary<string, Medallion> Players { get; init; }

    /// <summary>Without a window the screen is square, and cards lie elsewhere. This makes it a Steam Deck's, or --shape=1422x800.</summary>
    public override void _Ready()
    {
        var shape = (Main.Argument("shape") ?? "1280x800").Split('x').Select(int.Parse).ToArray();
        (GetWindow().ContentScaleSize, GetWindow().ContentScaleAspect) = (new(shape[0], shape[1]), Window.ContentScaleAspectEnum.Keep);
    }

    /// <summary>Picks from a list that is already on screen.</summary>
    public async Task Pick(string id)
    {
        await Frames(3);
        await Choose(id);
    }

    private readonly HashSet<string> _piles = [];

    /// <summary>Looks through a graveyard and closes it again. That must not count as an answer.</summary>
    private async Task LookThrough(Waiting ask, Task<PlayerAction> answer)
    {
        if (ask.Kind is not ("main" or "attack" or "block") || Board.View is not { } view) return;
        foreach (var (who, pile) in new[] { ("p", view.You.Graveyard), ("o", view.Opponent.Graveyard) })
        {
            // A card on top that can be used is used instead.
            // Cards that arrive at the same moment can lie on the table in another order than in the view.
            if (pile.Length < 2 || Board.Cards.Where(c => c.Zone == Zone.Graveyard && c.Who == who).MaxBy(c => c.Order)?.Iid is not { } top) continue;
            if (ask.Playable.Any(o => o.Iid == top) || !_piles.Add(who)) continue;
            await Reach(top);
            if (!Hud.Choosing || pile.Any(c => Hud.FindChoice(c.Iid) is null)) throw new InvalidOperationException($"{GetType().Name} does not see the graveyard of {who}");
            await Choose(pile[0].Iid);
            if (!Hud.Choosing) throw new InvalidOperationException("A card in a graveyard could be chosen");
            await Press("Close");
            if (Hud.Choosing || answer.IsCompleted) throw new InvalidOperationException("Closing the graveyard did something else");
            GD.Print($"Looked through the graveyard of {who}, {pile.Length} cards");
        }
    }

    /// <summary>Picks a card, in the other graveyard if it isn't in this one. What is there only to look at can't be picked.</summary>
    private async Task ChooseFrom(string id, string label, Task<PlayerAction> answer)
    {
        if (Hud.PickingX)
        {
            if (id == "cancel") { await Press("Cancel"); return; }
            GD.Print($"Chose the number {id}: {label}");
            while (Hud.X > int.Parse(id)) await Press("-");
            while (Hud.X < int.Parse(id)) await Press("+");
            await Press(Hud.SaysX);
            return;
        }
        if (Hud.Seen is { } seen)
        {
            await Choose(seen);
            if (!Hud.Choosing || answer.IsCompleted) throw new InvalidOperationException("A card that is only shown could be picked");
        }
        if (label != "" && Hud.FindChoice(id) is null && Hud.Find(label) is { } button && button != Hud.Flip) { await Press(label); return; }
        if (Hud.FindChoice(id) is null && Hud.Flip is { } flip)
        {
            await Press(flip.Text);
            GD.Print("Went over to the other graveyard");
        }
        await Choose(id);
    }

    private bool _passed;
    private readonly HashSet<int> _swept = [];

    /// <summary>Moves along the hand from left to right and back, once for each size. Every card has to rise in its turn.</summary>
    private async Task Sweep()
    {
        var hand = Board.MyHand();
        if (hand.Count < 2 || !_swept.Add(hand.Count)) return;
        var screen = GetViewport().GetVisibleRect().Size;
        foreach (var back in new[] { false, true })
        {
            await LeaveHand();
            var risen = new List<CardNode>();
            for (var x = 4f; x < screen.X - Hud.ActionsWide - 4; x += 8)
            {
                await Move(new(back ? screen.X - Hud.ActionsWide - x : x, screen.Y * 0.97f));
                if (Board.Raised is { } card && risen.LastOrDefault() != card) risen.Add(card);
            }
            if (back) risen.Reverse();
            if (!risen.SequenceEqual(hand))
                throw new InvalidOperationException($"Moving along a hand of {hand.Count} to the {(back ? "left" : "right")} raised {string.Join(" ", risen.Select(c => hand.IndexOf(c) + 1))}");
        }
        await LeaveHand();
        GD.Print($"Moved along a hand of {hand.Count}");
    }

    /// <summary>Does what else can be done during a duel. True if that ended it.</summary>
    protected virtual Task<bool> Other(Waiting ask) => Task.FromResult(false);

    public async Task<PlayerAction> Give(PlayerAction wanted, Waiting ask, Task<PlayerAction> answer)
    {
        await Frames(3);
        foreach (var card in Board.Cards.Where(c => c is { Zone: Zone.Hand, Who: "p" })) StaysClear(card);
        if (ask.CanPassTurn && !_passed)
        {
            _passed = true;
            await Press(PlayerInput.PassTurn);
            return await answer;
        }
        if (await Other(ask)) return await answer;
        await LookThrough(ask, answer);
        if (Drags && ask.Kind == "main") await Sweep();
        switch (wanted.Type)
        {
            case "play": await Play(wanted, ask.Playable.First(o => o.Iid == wanted.Iid), answer); break;
            case "attack":
                if (wanted.Iids!.Length == ask.Attackers.Length && ask.Attackers.Length > 1) await Press("Attack with all");
                else foreach (var iid in wanted.Iids) await Tap(iid);
                await Press(wanted.Iids.Length == 0 ? "No attacks" : $"Attack with {wanted.Iids.Length}");
                break;
            case "band":
                foreach (var iid in wanted.Iids!) await Tap(iid);
                await Press(wanted.Iids.Length == 0 ? "No band" : "Form band");
                break;
            case "block":
                foreach (var (blocker, attackers) in wanted.Blocks!)
                {
                    if (!Drags || _plays++ % 2 == 0) { await Tap(blocker); await Tap(attackers[0]); }
                    else await Drag(On(Card(blocker)), On(Card(attackers[0])));
                    if (attackers.Length < 2) continue;
                    await Tap(attackers[1]);
                    GD.Print("One creature blocks two attackers");
                }
                await Press(wanted.Blocks.Count == 0 ? "No blocks" : "Confirm blocks");
                break;
            case "divide": await Divide(wanted.Shares!, ask); break;
            case "choose" when ask.OnTable:
                if (ask.Options.First(o => o.Id == wanted.Id) is { Card: null } none) await Press(none.Label);
                else await Tap(wanted.Id!);
                GD.Print($"Picked on the battlefield: {ask.Title}");
                break;
            case "choose": await ChooseFrom(wanted.Id!, ask.Options.First(o => o.Id == wanted.Id).Label, answer); break;
            case "tap": await Tap(wanted.Iid!); break;
            case "cancel": await Press("Cancel"); break;
            case "discard":
                foreach (var iid in wanted.Iids!) await Tap(iid);
                await Press("Discard");
                break;
            default:
                await Press(wanted.Type switch { "keep" => "Keep", "mulligan" => "Mulligan", "pass" => PlayerInput.PassLabel(ask), "toCombat" => "Attack", _ => "End turn" });
                break;
        }
        await Frames(2);
        if (!answer.IsCompleted) throw new InvalidOperationException($"{GetType().Name} could not give this answer: {Describe(wanted)} ({Where(wanted.Iid)} on {Where(wanted.Target)})");
        var given = await answer;
        if (given.Type != "forfeit" && Describe(given) != Describe(wanted)) throw new InvalidOperationException($"Wanted {Describe(wanted)} but the duel understood {Describe(given)} ({Where(wanted.Iid)} on {Where(wanted.Target)}, not on {Where(given.Target)})");
        return given;
    }

    /// <summary>Takes back what is given out already, tries to give all to one card, and then divides as wanted. The opponent comes last.</summary>
    private async Task Divide(Dictionary<string, int> shares, Waiting ask)
    {
        await Press("Look at the table");
        if (Hud.Damage.Covers) throw new InvalidOperationException("The damage still covers the table");
        await Press("Back to the damage");
        var first = ask.Recipients[0].Iid;
        if (ask.Start is not null && Hud.Damage.Left != 0) throw new InvalidOperationException("The usual division isn't given out");
        foreach (var target in ask.Recipients) while (Hud.Damage.Share(target.Iid) > 0) await Change(target.Iid, -1);
        if (ask.Recipients.FirstOrDefault(r => r.Player) is { } early && ask.Recipients.Any(r => r.Lethal > 0 && !r.Player))
        {
            await GiveRest(early.Iid);
            if (Hud.Damage.Share(early.Iid) > 0) throw new InvalidOperationException("The opponent took damage before the blockers");
        }
        await GiveRest(first);
        if (Hud.Damage.Left != 0) throw new InvalidOperationException("A card did not take all that was left");
        while (Hud.Damage.Share(first) > shares[first]) await Change(first, -1);
        foreach (var target in ask.Recipients.Where(r => !r.Player)) while (Hud.Damage.Share(target.Iid) < shares[target.Iid]) await Change(target.Iid, 1);
        if (ask.Recipients.FirstOrDefault(r => r.Player) is { } last && Hud.Damage.Left > 0) await GiveRest(last.Iid);
        await Press("Deal damage");
        GD.Print($"Divided {ask.Damage} damage: {string.Join(" and ", ask.Recipients.Select(r => shares[r.Iid] + (r.Player ? " to the opponent" : "")))}");
    }

    private async Task Play(PlayerAction wanted, PlayOption option, Task<PlayerAction> answer)
    {
        var card = Card(wanted.Iid!);
        var drag = Drags && card.Zone == Zone.Hand && _plays++ % 2 == 0;
        var aims = option.NeedsAim(Board.View!);
        if (drag && aims) await Drag(await PointAt(card), On(wanted.Target!, true));
        else if (drag) await Drag(await PointAt(card), GetViewport().GetVisibleRect().Size * new Vector2(0.45f, 0.45f));
        else
        {
            await Tap(card.Iid);
            if (aims) await Tap(wanted.Target!);
        }
        if (option.TargetsGraveyard(Board.View!)) await ChooseFrom(wanted.Target!, "", answer);
        if (option.MaxX is null) return;
        while (Hud.X > wanted.X) await Press("-");
        await Press("Cast for");
    }

    // -- What a gamepad does differently -------------------------------------------------------------------------

    protected virtual bool Drags => true;
    /// <summary>Uses a card, or a player as a target.</summary>
    protected virtual async Task Tap(string target) =>
        await Click(Board.Find(target) is { Zone: Zone.Hand, Who: "p" } card ? await PointAt(card) : On(target, true));
    /// <summary>Uses a card that is not needed for anything.</summary>
    protected virtual Task Reach(string iid) => Click(On(Card(iid)));
    /// <summary>Presses a button on the screen.</summary>
    protected virtual Task Press(string button) => Click(On(button));
    /// <summary>Gives a creature all of the damage that is left, or changes its share by one.</summary>
    protected virtual Task GiveRest(string iid) => Click(Hud.Damage.Buttons(iid).Card.GetGlobalRect().GetCenter());
    protected virtual Task Change(string iid, int by) => Click((by > 0 ? Hud.Damage.Buttons(iid).More : Hud.Damage.Buttons(iid).Less).GetGlobalRect().GetCenter());
    /// <summary>Picks from a list.</summary>
    protected virtual async Task Choose(string id)
    {
        OnChoice(id); // A long list scrolls to it, which takes a frame.
        await Frames(1);
        await Click(OnChoice(id));
    }

    private string Where(string? iid) => Board.Find(iid) is { } card ? $"{card.Data?.Name} in {card.Zone} at {On(card)}, topmost there: {Topmost(On(card))}" : iid ?? "nothing";
    private string Topmost(Vector2 at) => TopCard(at) is { } top ? $"{top.Data?.Name} in {top.Zone}" : "nothing";
    private CardNode? TopCard(Vector2 at)
    {
        var (from, along) = (Board.Camera.ProjectRayOrigin(at), Board.Camera.ProjectRayNormal(at));
        return Board.Cards.Where(c => c.Hit(from, along) is not null).MinBy(c => c.Hit(from, along));
    }

    private static string Describe(PlayerAction a) =>
        $"{a.Type} {a.Iid} {a.Id} {a.Target} {a.X} [{string.Join(",", (a.Iids ?? []).Order())}] [{string.Join(",", (a.Blocks ?? []).OrderBy(b => b.Key).Select(b => $"{b.Key}>{string.Join('+', b.Value)}"))}] [{string.Join(",", (a.Shares ?? []).OrderBy(s => s.Key).Select(s => $"{s.Key}={s.Value}"))}]";

    // -- Where things are ---------------------------------------------------------------------------------------

    private CardNode Card(string iid) => Board.Find(iid) ?? throw new InvalidOperationException($"{iid} is not on screen");
    /// <summary>The middle of a card. In a crowded row that can be under the next card, and then it is a spot that shows.</summary>
    private Vector2 On(CardNode card)
    {
        var middle = Board.Camera.UnprojectPosition(card.Grip);
        if (card.Zone != Zone.Battlefield || TopCard(middle) == card) return middle;
        return Spots(card).Where(at => TopCard(at) == card).DefaultIfEmpty(middle).First();
    }

    /// <summary>Points all over a card, those near its middle first.</summary>
    private IEnumerable<Vector2> Spots(CardNode card) =>
        from x in Enumerable.Range(-4, 9) from y in Enumerable.Range(-5, 11) orderby x * x + y * y
        select Board.Camera.UnprojectPosition(card.GlobalTransform * new Vector3(x * 0.11f * card.CardSize.X, y * 0.095f * card.CardSize.Y, 0));

    private Vector2 On(string target, bool _) => target is "p" or "o" ? Board.Camera.UnprojectPosition(Players[target].GlobalPosition) : On(Card(target));
    private Vector2 On(string button) => (Hud.Find(button) ?? throw new InvalidOperationException($"There is no \"{button}\" button")).GetGlobalRect().GetCenter();

    private Vector2 OnChoice(string id) => (Hud.FindChoice(id) ?? throw new InvalidOperationException($"{id} is not among the choices")).GetGlobalRect().GetCenter();

    // -- The mouse ----------------------------------------------------------------------------------------------

    /// <summary>
    /// Moves from the table onto a card in the hand and returns where that was. Its middle can be under the next card,
    /// behind a button or below the screen, so this looks for a spot that shows. Fails if the card rises for none.
    /// </summary>
    private async Task<Vector2> PointAt(CardNode card)
    {
        await LeaveHand();
        foreach (var at in Spots(card))
        {
            if (!GetViewport().GetVisibleRect().HasPoint(at) || TopCard(at) != card) continue;
            await Move(at);
            if (GetViewport().GuiGetHoveredControl() is null && Board.Raised == card)
            {
                foreach (var other in Board.Cards.Where(c => c is { Zone: Zone.Hand, Who: "p" })) StaysClear(other);
                return at;
            }
            await LeaveHand();
        }
        throw new InvalidOperationException($"The mouse can't reach {Where(card.Iid)}, one of {Board.Cards.Count(c => c is { Zone: Zone.Hand, Who: "p" })} cards in the hand");
    }

    /// <summary>Fails if a card of the hand belongs where a button takes the clicks, or partly beside the screen.</summary>
    private void StaysClear(CardNode card)
    {
        var corners = new Vector2[] { new(-1, 1), new(1, 1), new(1, -1), new(-1, -1) }
            .Select(c => Board.Camera.UnprojectPosition(card.Home * new Vector3(c.X * CardNode.FullSize.X / 2, c.Y * CardNode.FullSize.Y / 2, 0))).ToArray();
        if (corners.Any(c => c.X < 0 || c.X > GetViewport().GetVisibleRect().Size.X)) throw new InvalidOperationException($"{card.Data?.Name} sticks out beside the screen");
        foreach (var button in Hud.Actions.Where(b => b.IsVisibleInTree()))
        {
            var rect = button.GetGlobalRect();
            Vector2[] edge = [rect.Position, new(rect.End.X, rect.Position.Y), rect.End, new(rect.Position.X, rect.End.Y)];
            if (Geometry2D.IntersectPolygons(corners, edge).Count > 0)
                throw new InvalidOperationException($"{card.Data?.Name} lies behind \"{button.Text}\", in a hand of {Board.Cards.Count(c => c is { Zone: Zone.Hand, Who: "p" })}");
        }
    }

    /// <summary>Moves off the hand and waits until its cards lie still, because a raised one pushes the others aside.</summary>
    private async Task LeaveHand()
    {
        await Move(GetViewport().GetVisibleRect().Size * 0.45f);
        await Frames(12);
    }

    private async Task Click(Vector2 at)
    {
        await Move(at);
        Button(at, true);
        await Frames(2);
        Button(at, false);
        await Frames(12);
    }

    private async Task Drag(Vector2 from, Vector2 to)
    {
        await Move(from);
        Button(from, true);
        for (var i = 1; i <= 8; i++) await Move(from.Lerp(to, i / 8f));
        await Frames(4);
        Button(to, false);
        await Frames(12);
    }

    private async Task Move(Vector2 at)
    {
        Push(new InputEventMouseMotion(), at);
        await Frames(2);
    }

    private void Button(Vector2 at, bool down) =>
        Push(new InputEventMouseButton { ButtonIndex = MouseButton.Left, Pressed = down }, at);

    /// <summary>Sends real window pixels, so a wrong window scale shows up as a missed click.</summary>
    private void Push(InputEventMouse @event, Vector2 at)
    {
        @event.Position = @event.GlobalPosition = GetViewport().GetFinalTransform() * at;
        GetViewport().PushInput(@event);
    }

    protected async Task Frames(int count)
    {
        for (var i = 0; i < count; i++) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
    }
}
