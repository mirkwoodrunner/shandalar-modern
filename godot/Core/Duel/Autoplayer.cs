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
    public static PlayerAction Choose(DuelStep step)
    {
        var ask = step.Waiting ?? throw new InvalidOperationException("The duel isn't waiting for anything.");
        var view = step.View;
        switch (ask.Kind)
        {
            case "mulligan": return new("keep");
            case "discard": return new("discard") { Iids = view.You.Hand.TakeLast(ask.Count).Select(c => c.Iid).ToArray() };
            case "block": return new("block") { Blocks = Blocks(ask, view) };
            case "attack":
                var biggestBlocker = view.Battlefield.Where(c => c.Controller == "o" && c.Creature && !c.Tapped)
                    .Select(c => c.Power).DefaultIfEmpty(0).Max();
                return new("attack")
                {
                    Iids = ask.Attackers.Where(iid => Find(view, iid) is { } c && (c.Flying || c.Toughness > biggestBlocker || c.Power >= 3)).ToArray(),
                };
        }

        var play = ask.Playable.FirstOrDefault(o => o.Kind == "land")
            ?? ask.Playable.Where(o => o.Kind == "spell" && Worthwhile(o, view)).MaxBy(o => view.You.Hand.First(c => c.Iid == o.Iid).Cost.Length)
            // Pump a dragon that is getting through.
            ?? ask.Playable.FirstOrDefault(o => o.Kind == "ability" && view.Phase == "COMBAT_AFTER_BLOCKERS"
                && Find(view, o.Iid) is { Attacking: true, Flying: true });
        if (play is not null)
        {
            return new("play")
            {
                Iid = play.Iid,
                Target = play.Targets is null ? null : BestTarget(play, view),
                X = play.MaxX,
            };
        }
        return new(ask.Kind == "reply" ? "pass" : ask.CanAttack ? "toCombat" : "endTurn");
    }

    private static bool Worthwhile(PlayOption option, DuelView view) =>
        view.You.Hand.First(c => c.Iid == option.Iid).Id != "earthquake" || view.You.Life > view.Opponent.Life;

    private static string BestTarget(PlayOption option, DuelView view) =>
        view.Battlefield
            .Where(c => c.Controller == "o" && option.Targets!.Contains(c.Iid) && c.Toughness - c.Damage <= 3 && c.Power >= 2)
            .OrderByDescending(c => c.Power).FirstOrDefault()?.Iid ?? "o";

    private static Dictionary<string, string> Blocks(Waiting ask, DuelView view)
    {
        var chosen = new Dictionary<string, string>();
        foreach (var (blocker, attackers) in ask.Blocks)
        {
            var mine = Find(view, blocker)!;
            var good = attackers.Select(a => Find(view, a)!).FirstOrDefault(a => !chosen.ContainsValue(a.Iid)
                && (mine.Power >= a.Toughness - a.Damage || mine.Toughness > a.Power || view.You.Life <= 8));
            if (good is not null) chosen[blocker] = good.Iid;
        }
        return chosen;
    }

    private static CardView? Find(DuelView view, string iid) => view.Battlefield.FirstOrDefault(c => c.Iid == iid);
}
