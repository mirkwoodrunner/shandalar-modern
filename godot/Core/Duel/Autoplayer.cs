using System;
using System.Collections.Generic;
using System.Linq;

namespace ShandalarModern.Duel;

/// <summary>
/// Answers every question the duel asks, for tests and unattended checks. It plays simply but uses
/// each kind of action. This is not the opponent: that is AI.js.
/// </summary>
public static class Autoplayer
{
    /// <summary>Cards to use on the player's own side. Everything else is aimed at the opponent.</summary>
    private static readonly HashSet<string> Helpful = ["holy_strength", "holy_armor", "blessing", "firebreathing", "giant_growth", "berserk", "ancestral_recall"];
    /// <summary>Abilities worth using on sight. Each taps its card, so none can go on forever.</summary>
    private static readonly HashSet<string> UseOnSight =
        ["prodigal_sorcerer", "rod_of_ruin", "royal_assassin", "icy_manipulator", "jayemdae_tome", "disrupting_scepter", "clockwork_beast", "illusionary_mask", "chaos_orb", "master_of_the_hunt", "tadpole", "giant_frog"];

    public static PlayerAction Choose(DuelStep step)
    {
        var ask = step.Waiting ?? throw new InvalidOperationException("The duel isn't waiting for anything.");
        var view = step.View;
        switch (ask.Kind)
        {
            case "mulligan": return new("keep");
            case "discard": return new("discard") { Iids = view.You.Hand.TakeLast(ask.Count).Select(c => c.Iid).ToArray() };
            case "block": return new("block") { Blocks = Blocks(ask, view) };
            case "band":
                // The first that can lead a band takes the strongest other along.
                var (leader, others) = ask.Banding.Length > 0 ? (ask.Banding[0], ask.Attackers) : (ask.Groups[0].Able[0], ask.Groups[0].All);
                var strongest = others.Where(iid => iid != leader).MaxBy(iid => Find(view, iid)?.Power ?? 0)!;
                return new("band") { Iids = [leader, strongest] };
            case "damage": return new("divide") { Shares = Shares(ask, view) };
            case "choice": return new("choose") { Id = Pick(ask, view) };
            // Only where the player taps by hand. Land by land until it is paid, or never mind.
            case "pay": return ask.Taps.Length > 0 ? new("tap") { Iid = ask.Taps[0] } : new("cancel");
            case "attack":
                var biggestBlocker = view.Battlefield.Where(c => c.Controller == "o" && c.Creature && !c.Tapped)
                    .Select(c => c.Power).DefaultIfEmpty(0).Max();
                string[] sent = [.. ask.Attackers.Where(iid => Find(view, iid) is { } c && c.Power > 0 && (c.Flying || c.Toughness > biggestBlocker || c.Power >= 3)).Take(ask.Most)];
                return new("attack") { Iids = ask.Lone(sent) is null ? sent : [] };
        }

        var play = ask.Playable.FirstOrDefault(o => o.Kind == "land")
            // A card with cycling asks which to do; the first answer casts it where that can be done.
            ?? ask.Playable.FirstOrDefault(o => o.Kind == "cycle")
            // Or no creature would be left for it.
            ?? ask.Playable.FirstOrDefault(o => o.Kind == "ability" && IdOf(o, view) == "illusionary_mask")
            ?? ask.Playable.Where(o => o.Kind == "spell" && Worthwhile(o, view)).MaxBy(o => InHand(o, view).Cost.Length)
            ?? ask.Playable.FirstOrDefault(o => o.Kind == "ability" && WorthUsing(o, view))
            // Only for something it can then cast, or the rest would burn.
            ?? ask.Playable.FirstOrDefault(o => o.Kind == "mana" && ask.Kind == "main" && view.You.Mana.Length == 0
                && view.You.Hand.Any(c => !c.Land && c.Cost.Length >= 3));
        if (play is not null)
        {
            return new("play") { Iid = play.Iid, Target = play.Targets is null ? null : BestTarget(play, view), X = play.MaxX };
        }
        return new(ask.Kind == "reply" ? "pass" : ask.CanAttack ? "toCombat" : "endTurn");
    }

    /// <summary>The usual division, or everything on its own weakest creature.</summary>
    private static Dictionary<string, int> Shares(Waiting ask, DuelView view)
    {
        if (ask.Start is not null) return ask.Start;
        var weakest = ask.Recipients.MinBy(r => Find(view, r.Iid)!.Power);
        return ask.Recipients.ToDictionary(r => r.Iid, r => r == weakest ? ask.Damage : 0);
    }

    // Some cards can be played from the graveyard, and Carrionette is used there.
    private static CardView InHand(PlayOption option, DuelView view) => view.You.Hand.Concat(view.You.Graveyard).First(c => c.Iid == option.Iid);
    private static string IdOf(PlayOption option, DuelView view) => view.You.Hand.Concat(view.Battlefield).Concat(view.You.Graveyard).First(c => c.Iid == option.Iid).Id;

    private static bool Worthwhile(PlayOption option, DuelView view)
    {
        if (option.Targets is not null && BestTarget(option, view) is null) return false;
        int Creatures(string who) => view.Battlefield.Count(c => c.Controller == who && c.Creature);
        return IdOf(option, view) switch
        {
            "earthquake" or "hurricane" => view.You.Life > view.Opponent.Life,
            "wrath_of_god" or "balance" => Creatures("o") > Creatures("p"),
            "armageddon" => Creatures("p") > Creatures("o"),
            "berserk" or "giant_growth" => view.Phase == "COMBAT_AFTER_BLOCKERS",
            // Three mana with nothing to spend it on would burn.
            "dark_ritual" => view.You.Hand.Any(c => c.Cost is "3BB" or "2BB" or "1BB"),
            _ => true,
        };
    }

    private static bool WorthUsing(PlayOption option, DuelView view)
    {
        if (option.Targets is not null && BestTarget(option, view) is null) return false;
        // Carrionette is used from the graveyard.
        if (Find(view, option.Iid) is not { } card) return true;
        if (UseOnSight.Contains(card.Id)) return true;
        if (card.Id == "nevinyrral_disk") return view.Battlefield.Count(c => c.Controller == "o" && c.Creature) >= 3;
        // Grow or shield a creature that is fighting, with its own ability or its Aura's.
        var fighter = card.AttachedTo is { } host ? Find(view, host) : card;
        return option.Targets is null && view.Phase == "COMBAT_AFTER_BLOCKERS" && fighter is { Controller: "p", Creature: true, Regenerating: false }
            && (fighter is { Attacking: true, Flying: true } || fighter.Blocking.Length > 0);
    }

    /// <summary>The target to use this on, or null if none is worth it.</summary>
    private static string? BestTarget(PlayOption option, DuelView view)
    {
        var targets = option.Targets!;
        var helpful = Helpful.Contains(IdOf(option, view));
        var side = helpful ? "p" : "o";
        var cards = view.Battlefield.Where(c => c.Controller == side && targets.Contains(c.Iid)).ToList();
        if (helpful) return cards.OrderByDescending(c => c.Attacking).ThenByDescending(c => c.Power).FirstOrDefault()?.Iid ?? targets.FirstOrDefault(t => t == "p");
        // Damage goes to a creature it can kill, or else to the player.
        if (targets.Contains("o")) return cards.Where(c => c.Toughness - c.Damage <= 3 && c.Power >= 2).MaxBy(c => c.Power)?.Iid ?? "o";
        return cards.OrderByDescending(c => c.Creature).ThenByDescending(c => c.Power).FirstOrDefault()?.Iid
            // A spell on the stack, or a card in a graveyard.
            ?? targets.FirstOrDefault(t => Find(view, t) is null && t != "p");
    }

    private static string Pick(Waiting ask, DuelView view)
    {
        if (ask.Amounts is var (least, most)) return $"{Math.Min(least + 3, most)}";
        // Black Lotus: whichever color the hand asks for most.
        if (ask.Options.All(o => o.Id.Length == 1)) return ask.Options.MaxBy(o => view.You.Hand.Sum(c => c.Cost.Count(p => p == o.Id[0])))!.Id;
        return (ask.Options.Where(o => o.Card is { Land: false }).MaxBy(o => o.Card!.Cost.Length) ?? ask.Options[0]).Id;
    }

    private static Dictionary<string, string[]> Blocks(Waiting ask, DuelView view)
    {
        var chosen = new Dictionary<string, string[]>();
        foreach (var (blocker, attackers) in ask.Blocks)
        {
            if (chosen.Count >= ask.Most) break;
            var mine = Find(view, blocker)!;
            var good = attackers.Where(a => !chosen.Values.Any(c => c.Contains(a))).Select(a => Find(view, a)!)
                .Where(a => mine.Power >= a.Toughness - a.Damage || mine.Toughness > a.Power || view.You.Life <= 8);
            string[] blocked = [.. good.Take(ask.Several.GetValueOrDefault(blocker, 1)).Select(a => a.Iid)];
            if (blocked.Length > 0) chosen[blocker] = blocked;
        }
        return ask.Lone(chosen.Keys) is null ? chosen : [];
    }

    private static CardView? Find(DuelView view, string iid) => view.Battlefield.FirstOrDefault(c => c.Iid == iid);
}
