using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>
/// Turns what the engine says happened into what the player sees, one event after another. Timings
/// follow docs/GODOT_CONVERSION_PLAN.md section 5a: say what happened, then get out of the way.
/// </summary>
public partial class Director : Node
{
    private static readonly Color Fire = new("ff6a24");
    private static readonly Color Holy = new("ffeab0");

    private readonly List<string> _paying = [];
    /// <summary>The triggers the player has read in this duel, by card. Those go by faster.</summary>
    private readonly HashSet<string> _known = [];
    private string? _announced;

    public required Board Board { get; init; }
    public required Effects Effects { get; init; }
    public required Ambience Ambience { get; init; }
    public required Hud Hud { get; init; }
    public required TargetArrow Arrow { get; init; }
    public required Dictionary<string, Medallion> Players { get; init; }

    /// <summary>
    /// From this much power or damage on, something gets the full show. Everything below stays quiet, because an
    /// effect that comes with every play says nothing.
    /// </summary>
    public const int Big = 4;

    private static bool IsGrand(StackItem item) => item.X >= Big || item.Card is { Creature: true, BasePower: >= Big }
        || item.Card.Id is "wrath_of_god" or "armageddon" or "balance" or "time_walk";

    private Task Pause(float seconds) => Effects.Pause(seconds);
    private static string KindOf(CardView card) => Effects.KindOf(card);
    private static Color LightOf(CardView card) => Effects.LightOf(KindOf(card));
    private Vector3 Spot(string? target) => target is "p" or "o" ? Players[target].GlobalPosition + Vector3.Up * 0.3f
        : Board.Find(target)?.Centre ?? Vector3.Zero;

    public async Task Play(DuelStep step)
    {
        var events = step.Events;
        _paying.Clear();
        for (var i = 0; i < events.Length; i++)
        {
            var e = events[i];
            switch (e.Type)
            {
                case "turn":
                    Hud.Banner(e.Who == "p" ? "Player's Turn" : "Opponent's Turn", e.Who == "p" ? new("ffb36b") : new("cfd8ee"));
                    Hud.ShowTurn(e.Turn, e.Who!);
                    Ambience.Turn(e.Who);
                    await Pause(0.45f);
                    break;
                case "phase": Phase(e); break;
                case "tap": Tap(e.Iids, true); break;
                case "untap": Tap(e.Iids, false); await Pause(0.18f); break;
                case "draw": await Draw(e, i + 1 < events.Length && events[i + 1].Type == "draw"); break;
                case "ante": await Stake(e); break;
                case "land": await Land(e); break;
                case "enter": await Enter(e); break;
                case "cast": await Cast(e.Item!); break;
                case "resolve": await Resolve(e); break;
                case "countered": await Countered(e.Item!); break;
                case "transform":
                    if (Board.Find(e.Iid) is { } turning)
                    {
                        Sounds.Play("draw");
                        turning.TurnOver(Board.Faces, e.Card!);
                        await Pause(0.45f);
                    }
                    break;
                case "control": await ChangeSides(e, i > 0 && Exchanged(e, events[i - 1]), i + 1 < events.Length && Exchanged(e, events[i + 1])); break;
                case "attack":
                    Board.Attacking.UnionWith(e.Iids);
                    Board.InCombat = true;
                    Sounds.Play("attack");
                    foreach (var iid in e.Iids)
                    {
                        if (Board.Find(iid) is not { } attacker) continue;
                        attacker.Pop();
                        if (attacker.Data is { Power: >= Big, Flying: false }) Effects.Dust(attacker.Centre);
                    }
                    if (e.Iids.Any(iid => Board.Find(iid) is { Who: "o", Data.Power: >= Big })) Players["o"].Body?.Strike();
                    Board.Layout();
                    await Pause(0.34f);
                    break;
                case "block":
                    foreach (var (blocker, attackers) in e.Blocks) Board.Blocks[blocker] = attackers;
                    if (e.Blocks.Count > 0) Sounds.Play("block");
                    Board.Layout();
                    await Pause(0.4f);
                    break;
                case "coins":
                    // Mana Clash can take many flips. After the first two they go by faster.
                    var before = events.Take(i).Count(x => x.Type == "coins");
                    await Effects.Toss(e.Coins, before < 2 ? 1 : 2.2f);
                    break;
                case "hit":
                    var hits = events.Skip(i).TakeWhile(x => x.Type == "hit").ToList();
                    i += hits.Count - 1;
                    await Hits(hits);
                    break;
                case "life":
                    // Life paid as part of a cost (Hatred) goes before the spell resolves, and is seen to.
                    var paid = e.Now < Players[e.Who!].Life && events.Take(i).LastOrDefault(x => x.Type is "cast" or "resolve" or "hit")?.Type == "cast";
                    if (paid) Effects.Number(Spot(e.Who), $"-{Players[e.Who!].Life - e.Now}", new("ff6a5a"));
                    Life(e);
                    if (paid) await Pause(0.9f);
                    break;
                case "leave": await Leave(e.Left); break;
                case "discard": await Discard(e); break;
                case "mill": await Mill(e); break;
                case "stats": await Stats(e); break;
                case "subgame":
                    // Another table for a while, or this one again.
                    Hud.Banner(e.Winner is null ? "A Game Within" : "The Duel Goes On", new("d8b4ff"));
                    Arrow.Visible = false;
                    Board.Sync(step.View);
                    foreach (var (who, now) in new[] { ("p", step.View.You.Life), ("o", step.View.Opponent.Life) })
                        Players[who].SetLife(events.FirstOrDefault(x => x.Type == "life" && x.Who == who)?.Was ?? now);
                    Hud.ShowDuel(step.View);
                    await Pause(1);
                    break;
                case "over": await Over(step.View); break;
            }
        }
        Board.Sync(step.View);
        if (step.View.Stack.Length == 0)
        {
            Arrow.Visible = false;
            Board.Mark();
        }
        // While the player thinks about a reply, the card beside the table is enough. The panel would cover a life total.
        if (step.Waiting is not null || step.View.Stack.Length == 0) Hud.HideTrigger();
        foreach (var (who, life) in new[] { ("p", step.View.You.Life), ("o", step.View.Opponent.Life) }) Players[who].SetLife(life);
        Hud.ShowDuel(step.View);
        Ambience.Lands(step.View);
        Ambience.Turn(step.View.Winner is null ? step.View.Active : null);
        Hud.ShowMana(step.View.You.Mana);
    }

    /// <summary>The life total of whoever lost blows up.</summary>
    private async Task Over(DuelView end)
    {
        var winner = end.Victor;
        Sounds.StopMusic(0.7f);
        Ambience.Turn(null);
        if (winner is null) { await Pause(0.7f); return; }
        var loser = Players[winner == "p" ? "o" : "p"];
        var at = loser.GlobalPosition + Vector3.Up * 0.3f;
        if (winner == "o") Players["o"].Body?.Triumph();
        await Pause(0.2f);
        loser.Strain(0.5f);
        await Pause(0.5f);
        loser.Break();
        Sounds.Play("break");
        Effects.Explode(at, loser.Color);
        await Pause(1);
        var stake = Board.Cards.Where(c => c.Zone == Zone.Ante && c.Who != winner).ToList();
        if (stake.Count == 0) return;
        foreach (var card in stake) Board.Put(card, Zone.Ante, winner);
        Board.Layout();
        foreach (var card in stake) card.Fly(0.7f, 1.4f);
        await Pause(0.8f);
    }

    private void Phase(DuelEvent e)
    {
        Hud.ShowPhase(e.Who!, e.Phase!);
        if (e.Phase is not ("COMBAT_END" or "MAIN_2")) return;
        Board.InCombat = false;
        Board.Attacking.Clear();
        Board.Blocks.Clear();
        Board.Layout();
    }

    private void Tap(string[] iids, bool tapped)
    {
        foreach (var iid in iids)
        {
            if (Board.Find(iid) is not { Data: { } data } card) continue;
            card.SetFace(Board.Faces, data with { Tapped = tapped });
            if (tapped) _paying.Add(iid);
            Sounds.Play(tapped ? "tap" : "untap");
        }
        Board.Layout();
    }

    private async Task Draw(DuelEvent e, bool another)
    {
        var card = Board.Find(e.Iid) ?? Board.Add(e.Iid!, e.Who!, Zone.Hand, e.Card);
        Board.Put(card, Zone.Hand, e.Who);
        if (e.From is "lib" or null) card.Place(Board.LibraryTop(e.Who!));
        Board.Layout();
        card.Fly(0.5f, 0.5f);
        Sounds.Play("draw");
        await Pause(another ? 0.09f : 0.3f);
    }

    /// <summary>Somebody stakes a card, face up.</summary>
    private async Task Stake(DuelEvent e)
    {
        var card = Board.Find(e.Card!.Iid) ?? Board.Add(e.Card.Iid, e.Who!, Zone.Ante, e.Card);
        card.SetFace(Board.Faces, e.Card);
        if (e.From is "lib") card.Place(Board.LibraryTop(e.Who!));
        Board.Put(card, Zone.Ante, e.Who);
        Board.Layout();
        card.Fly(0.6f, 1.4f, landed: () => Sounds.Play("place"));
        await Pause(0.45f);
    }

    private async Task Land(DuelEvent e)
    {
        var card = Board.Find(e.Card!.Iid) ?? Board.Add(e.Card.Iid, e.Who!, Zone.Hand, e.Card);
        card.SetFace(Board.Faces, e.Card);
        Board.Put(card, Zone.Battlefield, e.Who);
        Board.Layout();
        card.Fly(0.38f, 1.1f, landed: () =>
        {
            Effects.Slam(card.Home.Origin, 0.5f, LightOf(e.Card));
            Sounds.Play("place");
        });
        await Pause(0.42f);
    }

    private async Task Enter(DuelEvent e)
    {
        var card = Board.Find(e.Card!.Iid) ?? Board.Add(e.Card.Iid, e.Who!, Zone.Battlefield, e.Card);
        card.SetFace(Board.Faces, e.Card);
        Board.Put(card, Zone.Battlefield, e.Who);
        Board.Layout();
        card.Fly(0.4f, landed: () => Sounds.Play("enter"));
        await Pause(0.4f);
    }

    // -- Spells -------------------------------------------------------------------------------------------

    private static string NodeId(StackItem item) => item.Ability ? item.Id : item.Card.Iid;

    private async Task Cast(StackItem item)
    {
        var card = Board.Find(NodeId(item));
        if (card is null)
        {
            var source = Board.Find(item.Card.Iid);
            card = Board.Add(NodeId(item), item.Who, Zone.Stack, item.Card);
            card.Place(source?.GlobalTransform ?? Board.LibraryTop(item.Who));
            source?.Pop();
        }
        card.SetFace(Board.Faces, item.Card);
        Board.Held = null;
        Board.Put(card, Zone.Stack, item.Who);
        Board.Layout();
        card.Fly(item.Ability ? 0.2f : 0.34f, 0.25f);
        Sounds.Play(item.Ability || item.Trigger is not null ? "ability" : $"cast_{(KindOf(item.Card) is { Length: > 0 } kind ? kind : "A")}");

        var delay = 0f;
        foreach (var iid in _paying)
        {
            // Whatever taps for its own ability isn't paying for it.
            if (iid == item.Card.Iid || Board.Find(iid) is not { Data: { } land } source) continue;
            Effects.Mana(source.Centre, () => IsInstanceValid(card) ? card.Centre : source.Centre, LightOf(land), delay);
            delay += 0.035f;
        }
        _paying.Clear();

        if (item.Trigger is not null)
        {
            await Announce(item, _known.Add(item.Card.Id) ? Math.Clamp(0.8f + item.Trigger.Length * 0.011f, 1.2f, 2.6f) : 0.9f);
            return;
        }
        // Who is targeted, clearly enough even where permanents lie close together.
        var (on, marked) = (item.Targets.Length == 0 ? "" : $", targeting {string.Join(" and ", item.Targets.Take(2).Select(Board.Named))}{(item.Targets.Length > 2 ? " and more" : "")}", item.Targets);
        void Point()
        {
            if (marked.Length == 0) return;
            Board.Mark(marked);
            Arrow.Point(card.Centre, Spot(marked[0]), LightOf(item.Card));
        }
        if (item.Ability)
        {
            await Pause(0.24f);
            Point();
            if (item.Who != "o" || on == "") return;
            Hud.Say($"Opponent activates {item.Card.Name}{on}");
            await Pause(0.5f);
            return;
        }
        if (IsGrand(item))
        {
            Effects.Seal(card, KindOf(item.Card));
            if (item.Who == "o") Players["o"].Body?.Cast();
        }
        Hud.Say(item.Who == "o" ? $"Opponent casts {item.Card.Name}{(item.X is { } x ? $" for {x}" : "")}{on}" : "");
        await Pause(0.36f);
        Point();
        // The opponent's card needs reading time. The player knows their own.
        await Pause(item.Who == "o" ? 0.75f : 0.16f);
    }

    private async Task Announce(StackItem trigger, float seconds)
    {
        _announced = trigger.Id;
        Hud.ShowTrigger(trigger.Who, trigger.Card.Name, trigger.Trigger!, Board.Faces.Has(trigger.Card.Id) ? Board.Faces[trigger.Card.Id].Full : Board.Faces.Back);
        await Pause(seconds);
    }

    private async Task Resolve(DuelEvent e)
    {
        var item = e.Item!;
        Arrow.Visible = false;
        Board.Mark();
        Hud.Say("");
        // With more than one on the stack, say which of them this is.
        if (item.Trigger is not null && _announced != item.Id) await Announce(item, 0.6f);
        Hud.HideTrigger();
        _announced = null;
        if (Board.Find(NodeId(item)) is not { } card) return;
        Effects.Unseal(card);
        if (item.Ability)
        {
            var user = Board.Find(item.Card.Iid)?.Centre ?? card.Centre;
            Board.Remove(card);
            await Used(item, user);
            return;
        }
        if (e.To == "bf")
        {
            var data = item.Card;
            // The biggest creatures get an entrance. Everyone else just lands hard.
            var grand = data is { Creature: true, BasePower: >= Big };
            if (grand)
            {
                Effects.Flash(card.Centre, LightOf(data), 3.4f, 0.5f);
                Effects.Burst(card.Centre, LightOf(data), 40, 4, 0.13f, 0.7f, 0);
                await Pause(0.28f);
            }
            Board.Put(card, Zone.Battlefield, item.Who);
            // An Aura goes straight to the permanent it was cast on.
            if (data.Subtype.Contains("Aura")) card.AttachedTo = item.Targets.FirstOrDefault();
            Board.Layout();
            if (grand) Effects.Circle(card.Home.Origin, KindOf(data), 4.2f, 1.5f);
            card.Fly(grand ? 0.46f : 0.38f, grand ? 2.4f : 1.2f, landed: () =>
            {
                Effects.Slam(card.Home.Origin, Mathf.Max(1, data.Creature ? data.BasePower : 1), LightOf(data));
                Sounds.Play(data.Id switch { "serra_angel" => "angel", "shivan_dragon" => "dragon", _ => grand ? "arrive" : "enter" });
                var known = data.Creature && Effects.Arrive(card.Home.Origin, data);
                if (!grand) return;
                if (!known) Effects.Bloom(card.Home.Origin, KindOf(data), 2);
                card.Gleam();
                Effects.Flash(card.Home.Origin + Vector3.Up * 0.5f, LightOf(data), 4.2f, 0.6f);
                Effects.Burst(card.Home.Origin, LightOf(data), 60, 5, 0.16f, 0.9f, -2);
                if (data.Color == "R") Effects.Heat(1.2f);
            });
            await Pause(grand ? 0.85f + Effects.Wait(data) : 0.46f);
            return;
        }

        var from = card.Centre;
        Vanish(card, item.Who, e.To, LightOf(item.Card));
        var target = item.Targets.Length > 0 ? Spot(item.Targets[0]) : Spot(item.Who == "p" ? "o" : "p");
        switch (item.Card.Id)
        {
            case "lightning_bolt" or "chain_lightning": await Effects.Bolt(from, target, new("ff8a4a")); break;
            case "psionic_blast": await Effects.Bolt(from, target, new("5aa8ff")); break;
            case "drain_life": await Effects.Bolt(from, target, new("9a5ac8")); break;
            case "counterspell" or "force_spike" or "remove_soul" or "power_sink": await Effects.Bolt(from, target, new("7fd0ff")); break;
            case "sinkhole": await Effects.Quake(2); break;
            case "armageddon": await Effects.Quake(7); break;
            case "hurricane" or "tranquility" or "time_walk":
                Effects.Ring(new(0, 0.3f, -0.3f), LightOf(item.Card), 9, 0.7f);
                Sounds.Play("spell");
                await Pause(0.4f);
                break;
            case "disintegrate": await Effects.Bolt(from, target, new("ff4a7a")); break;
            case "fireball" or "lava_axe": await Effects.Fireball(from, target, item.X ?? 5); break;
            case "earthquake": await Effects.Quake(item.X ?? 1); break;
            case "wrath_of_god": await Effects.Wrath(); break;
            case "balance": await Effects.Beam(new(0, 0.2f, -0.2f), Holy); break;
            default:
                Sounds.Play("spell");
                if (item.Targets.Length > 0) await Effects.Beam(target, LightOf(item.Card));
                break;
        }
    }

    /// <summary>An ability takes effect, from the permanent it belongs to.</summary>
    private async Task Used(StackItem item, Vector3 from)
    {
        switch (item.Card.Id)
        {
            case "nevinyrral_disk": await Effects.Wrath(); break;
            case "pestilence": await Effects.Quake(1); break;
            case "prodigal_sorcerer" or "rod_of_ruin" or "triskelion" or "orcish_artillery":
                await Effects.Bolt(from, Spot(item.Targets.FirstOrDefault() ?? (item.Who == "p" ? "o" : "p")), LightOf(item.Card));
                break;
            // One that only changes the permanent itself shows on the permanent.
            case var _ when item.Targets.Length > 0 && item.Targets[0] != item.Card.Iid: await Effects.Beam(Spot(item.Targets[0]), LightOf(item.Card)); break;
        }
    }

    private async Task Countered(StackItem item)
    {
        if (Board.Find(NodeId(item)) is not { } card) return;
        var blue = new Color("7fd0ff");
        Sounds.Play("counter");
        Hud.Say("");
        Arrow.Visible = false;
        Board.Mark();
        Effects.Unseal(card);
        Effects.Flash(card.Centre, blue, 1.5f, 0.35f);
        Effects.Shatter(card.Centre, new("bfe8ff"), 20, 2.6f);
        Effects.Number(card.Centre, "Countered", blue, 0.24f);
        card.SetBurnColor(blue);
        if (item.Ability) Board.Remove(card);
        else Vanish(card, item.Who, "gy", blue);
        await Pause(0.55f);
    }

    /// <summary>Whether these two permanents went opposite ways at the same time.</summary>
    private static bool Exchanged(DuelEvent one, DuelEvent other) => other.Type == "control" && other.Who != one.Who;

    /// <summary>A permanent is stolen: it is pulled across the table. Two that are exchanged pass each other, without a fuss.</summary>
    private async Task ChangeSides(DuelEvent e, bool second, bool first)
    {
        if (Board.Find(e.Iid) is not { } card) return;
        Board.Put(card, Zone.Battlefield, e.Who);
        Board.Layout();
        if (first || second)
        {
            card.Fly(0.6f, first ? 1.1f : 1.8f);
            Sounds.Play("draw");
            await Pause(first ? 0.1f : 0.65f);
            return;
        }
        Sounds.Play("steal");
        card.Fly(0.75f, 1.8f, landed: () => Effects.Slam(card.Home.Origin, card.Data?.BasePower ?? 1, new("5aa8ff")));
        await Pause(0.85f);
    }

    /// <summary>A spent spell burns up where it hangs, then turns up on its owner's graveyard.</summary>
    private void Vanish(CardNode card, string who, string? to, Color color)
    {
        Effects.Burst(card.Centre, color, 26, 2, 0.1f, 0.5f, 1.5f);
        card.SetBurnColor(color);
        var tween = card.CreateTween();
        tween.TweenProperty(card, "Burn", 1f, 0.32);
        tween.TweenCallback(Callable.From(() =>
        {
            if (to == "gy") ToGraveyard(card, who);
            else Board.Remove(card);
        }));
    }

    private void ToGraveyard(CardNode card, string who)
    {
        Board.Put(card, Zone.Graveyard, who);
        Board.Layout();
        card.Place(card.Home);
        card.Burn = 0;
        card.Nudge = Vector3.Zero;
    }

    // -- Combat and damage ----------------------------------------------------------------------------------

    private async Task Hits(List<DuelEvent> hits)
    {
        if (!hits[0].Combat)
        {
            foreach (var hit in hits) Strike(hit);
            await Pause(0.22f);
            return;
        }
        // Creatures with first strike go first. Then one clash for each attacker.
        foreach (var clash in hits.GroupBy(h => (h.First, Attacker: Board.Attacking.Contains(h.Source!) ? h.Source! : h.Target!)))
        {
            if (Board.Find(clash.Key.Attacker) is not { } attacker) { foreach (var hit in clash) Strike(hit); continue; }
            // What tramples over hits its blockers first, and then goes on to the player.
            var over = clash.Where(h => h.Source == attacker.Iid && h.Target is "p" or "o").ToList();
            var first = clash.Except(over).ToList();
            var weight = Mathf.Min(1, (attacker.Data?.Power ?? 1) / 6f);
            var start = attacker.Centre;
            var rest = start - attacker.Nudge;
            Vector3 Toward(List<DuelEvent> struck)
            {
                var others = struck.Select(h => h.Source == attacker.Iid ? h.Target : h.Source).Distinct().Select(Spot).ToList();
                var away = others.Aggregate(Vector3.Zero, (a, b) => a + b) / others.Count - start;
                return start + away * Mathf.Max(0.35f, 1 - 0.75f / Mathf.Max(0.1f, away.Length())) - rest;
            }
            var lunge = Toward(first.Count > 0 ? first : over);
            var tween = attacker.CreateTween();
            tween.TweenProperty(attacker, "Nudge", -lunge.Normalized() * 0.28f + Vector3.Up * 0.3f, 0.10 + weight * 0.05).SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Quad);
            tween.TweenProperty(attacker, "Nudge", lunge, 0.10).SetEase(Tween.EaseType.In).SetTrans(Tween.TransitionType.Cubic);
            await ToSignal(tween, Tween.SignalName.Finished);
            if (clash.Any(h => h.Source == attacker.Iid && h.Amount >= Big)) Effects.Streak(attacker.Home.Origin, attacker.Centre, LightOf(attacker.Data!));
            foreach (var hit in first.Count > 0 ? first : over) Strike(hit);
            if (first.Count > 0 && over.Count > 0)
            {
                var on = attacker.CreateTween();
                on.TweenInterval(0.12);
                on.TweenProperty(attacker, "Nudge", Toward(over), 0.14).SetEase(Tween.EaseType.In).SetTrans(Tween.TransitionType.Cubic);
                await ToSignal(on, Tween.SignalName.Finished);
                foreach (var hit in over) Strike(hit);
            }
            var back = attacker.CreateTween();
            back.TweenInterval(0.05);
            back.TweenProperty(attacker, "Nudge", Vector3.Zero, 0.26).SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Cubic);
            await Pause(0.24f);
        }
        await Pause(0.14f);
    }

    /// <summary>The moment something is hit: light, a number, and the loss itself.</summary>
    private void Strike(DuelEvent hit)
    {
        var at = Spot(hit.Target);
        var source = Board.Find(hit.Source)?.Data;
        var from = Board.Find(hit.Source)?.Centre;
        var kind = source is null ? "R" : KindOf(source);
        Effects.Impact(at, hit.Amount, Effects.LightOf(kind));
        Sounds.Play(hit.Amount >= Big ? "hit_big" : "hit");
        if (hit.Combat && hit.Amount >= Big) Effects.Slash(at, from is { } start ? at - start : Vector3.Forward, Effects.LightOf(kind), hit.Amount);
        Effects.Number(at, $"-{hit.Amount}", new("ff5b3e"), 0.85f + Mathf.Min(hit.Amount, 10) * 0.05f);
        if (hit.Target is "p" or "o")
        {
            Players[hit.Target].SetLife(Players[hit.Target].Life - hit.Amount);
            if (hit.Target == "p") Hud.Hurt(hit.Amount);
            return;
        }
        if (Board.Find(hit.Target) is not { Data: { } data } card) return;
        card.ShowStrength(data.Power, data.Toughness, data.Damage + hit.Amount);
        card.Pop();
        card.Flash = new(1, 0.55f, 0.35f, 0.9f);
        card.CreateTween().TweenProperty(card, "Flash", new Color(1, 0.4f, 0.2f, 0), 0.3);
        if (Board.Attacking.Contains(card.Iid)) return;
        var jolt = card.CreateTween();
        jolt.TweenProperty(card, "Nudge", new Vector3(0, 0, card.Who == "p" ? 0.3f : -0.3f), 0.05);
        jolt.TweenProperty(card, "Nudge", Vector3.Zero, 0.25).SetTrans(Tween.TransitionType.Back).SetEase(Tween.EaseType.Out);
    }

    private void Life(DuelEvent e)
    {
        var player = Players[e.Who!];
        if (e.Now > player.Life)
        {
            Effects.Flash(player.GlobalPosition, new("8dff8a"), 2.2f, 0.5f);
            Sounds.Play("heal");
            Effects.Number(Spot(e.Who), $"+{e.Now - player.Life}", new("8dff8a"));
        }
        player.SetLife(e.Now);
    }

    private async Task Leave(LeftCard[] left)
    {
        var dying = false;
        foreach (var gone in left)
        {
            if (Board.Find(gone.Iid) is not { } card) continue;
            if (gone.To is "hand" or "lib")
            {
                Board.Put(card, Zone.Hand, gone.Who);
                card.Fly(0.5f, 1.4f);
                Sounds.Play("draw");
                continue;
            }
            dying = true;
            Sounds.Play("die");
            var died = gone.To == "gy";
            Effects.Burst(card.Centre, died ? Fire : Holy, 26, 1.4f, 0.09f, 0.8f, 1.8f, 0, new(0.5f, 0.05f, 0.4f));
            if (died && card.Data is { Creature: true, BasePower: >= Big }) Effects.Wisp(card.Centre);
            card.SetBurnColor(died ? new(1, 0.42f, 0.1f) : new(1, 0.95f, 0.75f));
            var tween = card.CreateTween();
            tween.TweenProperty(card, "Burn", 1f, 0.46);
            tween.TweenCallback(Callable.From(() =>
            {
                if (died) ToGraveyard(card, gone.Who);
                else Board.Remove(card);
            }));
        }
        if (dying) await Pause(0.52f);
        Board.Layout();
        await Pause(0.12f);
    }

    private async Task Discard(DuelEvent e)
    {
        foreach (var data in e.Cards)
        {
            if (Board.Find(data.Iid) is not { } card) continue;
            card.SetFace(Board.Faces, data);
            Board.Put(card, Zone.Graveyard, e.Who);
            Board.Layout();
            card.Fly(0.45f, 1);
            Sounds.Play("draw");
            await Pause(0.14f);
        }
        await Pause(0.25f);
    }

    /// <summary>Cards go from a library to the graveyard, face up, one after the other. Many take no longer than a few.</summary>
    private async Task Mill(DuelEvent e)
    {
        var left = (e.Who == "p" ? Board.View?.You.Library : Board.View?.Opponent.Library) ?? e.Cards.Length;
        foreach (var data in e.Cards)
        {
            var card = Board.Find(data.Iid) ?? Board.Add(data.Iid, e.Who!, Zone.Graveyard, data);
            card.SetFace(Board.Faces, data);
            card.Place(Board.LibraryTop(e.Who!));
            Board.SetLibrary(e.Who!, Math.Max(0, --left));
            // What is exiled turns over on the library and burns away there.
            Board.Put(card, e.To == "gy" ? Zone.Graveyard : Zone.Library, e.Who);
            Board.Layout();
            card.Fly(0.5f, 1.1f, landed: e.To == "gy" ? null : () =>
            {
                card.SetBurnColor(Holy);
                var tween = card.CreateTween();
                tween.TweenProperty(card, "Burn", 1f, 0.4);
                tween.TweenCallback(Callable.From(() => { if (Board.Find(card.Iid) == card) Board.Remove(card); }));
            });
            Sounds.Play("draw");
            await Pause(Math.Min(0.22f, 1.6f / e.Cards.Length));
        }
        await Pause(e.To == "gy" ? 0.45f : 0.9f);
    }

    private async Task Stats(DuelEvent e)
    {
        if (Board.Find(e.Iid) is not { Data: { } data } card) return;
        var keywords = data.Keywords.Where(k => k != "FLYING");
        if (e.Flying) keywords = keywords.Append("FLYING");
        card.SetFace(Board.Faces, data with { Power = e.Power, Toughness = e.Toughness, Keywords = [.. keywords] });
        card.Pop();
        // Wearing off at end of turn is not worth stopping for.
        if (!e.Up) return;
        Effects.Flash(card.Centre, LightOf(data), 1.7f, 0.35f);
        Effects.Burst(card.Centre, LightOf(data), 18, 2.2f, 0.1f, 0.6f, 2.5f);
        await Pause(0.1f);
    }
}
