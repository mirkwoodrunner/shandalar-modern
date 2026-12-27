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

    /// <summary>Does what else can be done during a duel. True if that ended it.</summary>
    protected virtual Task<bool> Other(Waiting ask) => Task.FromResult(false);

    public async Task<PlayerAction> Give(PlayerAction wanted, Waiting ask, Task<PlayerAction> answer)
    {
        await Frames(3);
        if (await Other(ask)) return await answer;
        await LookThrough(ask, answer);
        switch (wanted.Type)
        {
            case "play": await Play(wanted, ask.Playable.First(o => o.Iid == wanted.Iid)); break;
            case "attack":
                if (wanted.Iids!.Length == ask.Attackers.Length && ask.Attackers.Length > 1) await Press("Attack with all");
                else foreach (var iid in wanted.Iids) await Tap(iid);
                await Press(wanted.Iids.Length == 0 ? "No attack" : $"Attack with {wanted.Iids.Length}");
                break;
            case "band":
                foreach (var iid in wanted.Iids!) await Tap(iid);
                await Press(wanted.Iids.Length == 0 ? "No band" : "Band together");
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
            case "choose": await Choose(wanted.Id!); break;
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
        if (given.Type != "forfeit" && Describe(given) != Describe(wanted)) throw new InvalidOperationException($"Wanted {Describe(wanted)} but the duel understood {Describe(given)}");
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

    private async Task Play(PlayerAction wanted, PlayOption option)
    {
        var card = Card(wanted.Iid!);
        var drag = Drags && card.Zone == Zone.Hand && _plays++ % 2 == 0;
        var aims = option.NeedsAim(Board.View!);
        if (drag && aims) await Drag(On(card), On(wanted.Target!, true));
        else if (drag) await Drag(On(card), GetViewport().GetVisibleRect().Size * new Vector2(0.45f, 0.45f));
        else
        {
            await Tap(card.Iid);
            if (aims) await Tap(wanted.Target!);
        }
        if (option.TargetsGraveyard(Board.View!)) await Choose(wanted.Target!);
        if (option.MaxX is null) return;
        while (Hud.X > wanted.X) await Press("-");
        await Press("Cast for");
    }

    // -- What a gamepad does differently -------------------------------------------------------------------------

    protected virtual bool Drags => true;
    /// <summary>Uses a card, or a player as a target.</summary>
    protected virtual Task Tap(string target) => Click(On(target, true));
    /// <summary>Uses a card that is not needed for anything.</summary>
    protected virtual Task Reach(string iid) => Click(On(Card(iid)));
    /// <summary>Presses a button on the screen.</summary>
    protected virtual Task Press(string button) => Click(On(button));
    /// <summary>Gives a creature all of the damage that is left, or changes its share by one.</summary>
    protected virtual Task GiveRest(string iid) => Click(Hud.Damage.Buttons(iid).Card.GetGlobalRect().GetCenter());
    protected virtual Task Change(string iid, int by) => Click((by > 0 ? Hud.Damage.Buttons(iid).More : Hud.Damage.Buttons(iid).Less).GetGlobalRect().GetCenter());
    /// <summary>Picks from a list.</summary>
    protected virtual Task Choose(string id) => Click(OnChoice(id));

    private string Where(string? iid) => Board.Find(iid) is { } card ? $"{card.Data?.Name} in {card.Zone} at {On(card)}, topmost there: {Topmost(On(card))}" : iid ?? "nothing";
    private string Topmost(Vector2 at)
    {
        var (from, along) = (Board.Camera.ProjectRayOrigin(at), Board.Camera.ProjectRayNormal(at));
        return Board.Cards.Where(c => c.Hit(from, along) is not null).MinBy(c => c.Hit(from, along)) is { } top ? $"{top.Data?.Name} in {top.Zone}" : "nothing";
    }

    private static string Describe(PlayerAction a) =>
        $"{a.Type} {a.Iid} {a.Id} {a.Target} {a.X} [{string.Join(",", (a.Iids ?? []).Order())}] [{string.Join(",", (a.Blocks ?? []).OrderBy(b => b.Key).Select(b => $"{b.Key}>{string.Join('+', b.Value)}"))}] [{string.Join(",", (a.Shares ?? []).OrderBy(s => s.Key).Select(s => $"{s.Key}={s.Value}"))}]";

    // -- Where things are ---------------------------------------------------------------------------------------

    private CardNode Card(string iid) => Board.Find(iid) ?? throw new InvalidOperationException($"{iid} is not on screen");
    private Vector2 On(CardNode card) => Board.Camera.UnprojectPosition(card.Grip);
    private Vector2 On(string target, bool _) => target is "p" or "o" ? Board.Camera.UnprojectPosition(Players[target].GlobalPosition) : On(Card(target));
    private Vector2 On(string button) => (Hud.Find(button) ?? throw new InvalidOperationException($"There is no \"{button}\" button")).GetGlobalRect().GetCenter();

    private Vector2 OnChoice(string id) => (Hud.FindChoice(id) ?? throw new InvalidOperationException($"{id} is not among the choices")).GetGlobalRect().GetCenter();

    // -- The mouse ----------------------------------------------------------------------------------------------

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
