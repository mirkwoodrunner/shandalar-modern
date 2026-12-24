using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>
/// Checks the controls by using them. Given a decision, it moves, clicks and drags the mouse as a
/// player would, then fails if the duel understood anything else.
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
        await Click(OnChoice(id));
    }

    public async Task<PlayerAction> Give(PlayerAction wanted, Waiting ask, Task<PlayerAction> answer)
    {
        await Frames(3);
        switch (wanted.Type)
        {
            case "play": await Play(wanted, ask.Playable.First(o => o.Iid == wanted.Iid)); break;
            case "attack":
                if (wanted.Iids!.Length == ask.Attackers.Length && ask.Attackers.Length > 1) await Click(On("Attack with all"));
                else foreach (var iid in wanted.Iids) await Click(On(Card(iid)));
                await Click(On(wanted.Iids.Length == 0 ? "No attack" : $"Attack with {wanted.Iids.Length}"));
                break;
            case "band":
                foreach (var iid in wanted.Iids!) await Click(On(Card(iid)));
                await Click(On(wanted.Iids.Length == 0 ? "No band" : "Band together"));
                break;
            case "block":
                foreach (var (blocker, attacker) in wanted.Blocks!)
                {
                    if (_plays++ % 2 == 0) { await Click(On(Card(blocker))); await Click(On(Card(attacker))); }
                    else await Drag(On(Card(blocker)), On(Card(attacker)));
                }
                await Click(On(wanted.Blocks.Count == 0 ? "No blocks" : "Confirm blocks"));
                break;
            case "choose": await Click(OnChoice(wanted.Id!)); break;
            case "discard":
                foreach (var iid in wanted.Iids!) await Click(On(Card(iid)));
                await Click(On("Discard"));
                break;
            default:
                await Click(On(wanted.Type switch { "keep" => "Keep", "mulligan" => "Mulligan", "pass" => PlayerInput.PassLabel(ask), "toCombat" => "Attack", _ => "End turn" }));
                break;
        }
        await Frames(2);
        if (!answer.IsCompleted) throw new InvalidOperationException($"The mouse could not give this answer: {Describe(wanted)} ({Where(wanted.Iid)} on {Where(wanted.Target)})");
        var given = await answer;
        if (Describe(given) != Describe(wanted)) throw new InvalidOperationException($"Wanted {Describe(wanted)} but the duel understood {Describe(given)}");
        return given;
    }

    private async Task Play(PlayerAction wanted, PlayOption option)
    {
        var card = Card(wanted.Iid!);
        var drag = card.Zone == Zone.Hand && _plays++ % 2 == 0;
        var aims = option.NeedsAim(Board.View!);
        if (drag && aims) await Drag(On(card), On(wanted.Target!, true));
        else if (drag) await Drag(On(card), GetViewport().GetVisibleRect().Size * new Vector2(0.45f, 0.45f));
        else
        {
            await Click(On(card));
            if (aims) await Click(On(wanted.Target!, true));
        }
        if (option.TargetsGraveyard(Board.View!)) await Click(OnChoice(wanted.Target!));
        if (option.MaxX is null) return;
        while (Hud.X > wanted.X) await Click(On("-"));
        await Click(On("Cast for"));
    }

    private string Where(string? iid) => Board.Find(iid) is { } card ? $"{card.Data?.Name} in {card.Zone} at {On(card)}, topmost there: {Topmost(On(card))}" : iid ?? "nothing";
    private string Topmost(Vector2 at)
    {
        var (from, along) = (Board.Camera.ProjectRayOrigin(at), Board.Camera.ProjectRayNormal(at));
        return Board.Cards.Where(c => c.Hit(from, along) is not null).MinBy(c => c.Hit(from, along)) is { } top ? $"{top.Data?.Name} in {top.Zone}" : "nothing";
    }

    private static string Describe(PlayerAction a) =>
        $"{a.Type} {a.Iid} {a.Id} {a.Target} {a.X} [{string.Join(",", (a.Iids ?? []).Order())}] [{string.Join(",", (a.Blocks ?? []).OrderBy(b => b.Key).Select(b => $"{b.Key}>{b.Value}"))}]";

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

    private async Task Frames(int count)
    {
        for (var i = 0; i < count; i++) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
    }
}
