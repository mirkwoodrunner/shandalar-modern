using System.Collections.Generic;
using System.Linq;
using Godot;

namespace ShandalarModern;

/// <summary>
/// The duel with a gamepad. One spot is chosen at a time, a card or a player, and the D-pad or the left stick
/// moves on to the next one in that direction on the screen. A does there what a click would.
/// </summary>
public partial class PlayerInput
{
    private string? _asked;
    /// <summary>What the gamepad points at: a card, or "p" or "o" for a player.</summary>
    private string? _spot;
    private Vector2? _spotAt;

    /// <summary>For the check that plays with a gamepad.</summary>
    public string? Spot => _spot;
    public bool Aiming => _aiming is not null;
    public Vector2 WhereIs(string spot) => Players.TryGetValue(spot, out var player) ? Board.Camera.UnprojectPosition(player.GlobalPosition)
        : Board.Find(spot) is not { } card ? Vector2.Zero
        // A graveyard belongs to the row of the creatures beside it.
        : card.Zone == Zone.Graveyard ? Board.Camera.UnprojectPosition(card.Grip with { Z = Board.CreatureRow(card.Who) })
        // A raised card is still one of the row it came from.
        : Board.Camera.UnprojectPosition(card.Grip) is var at && card is { Zone: Zone.Hand, Who: "p" } ? at with { Y = GetViewport().GetVisibleRect().Size.Y } : at;

    /// <summary>Everything the gamepad can point at now. Only targets while there is something to target.</summary>
    public List<string> Spots()
    {
        if (_answer is null || Hud.Choosing || Hud.PickingX || Hud.Damage.Covers) return [];
        if (_aiming is { } aim) return [.. aim.Targets!.Where(t => Players.ContainsKey(t) || Board.Find(t) is not null)];
        if (_blocker is not null) return [.. _ask.Blocks[_blocker.Iid].Where(a => CanBlock(a) && Board.Find(a) is not null)];
        var graves = Board.Cards.Where(c => c.Zone == Zone.Graveyard).GroupBy(c => c.Who).Select(g => g.MaxBy(c => c.Order)!);
        return [.. Board.Cards.Where(c => c.Zone is Zone.Battlefield or Zone.Stack or Zone.Ante or Zone.Library || c is { Zone: Zone.Hand, Who: "p" } or { Zone: Zone.Hand, Shown: true }).Concat(graves).Select(c => c.Iid)];
    }

    /// <summary>Whether A does something there.</summary>
    private bool Useful(string spot) => _aiming is not null || _blocker is not null
        // A land doesn't glow, but whoever taps by hand has to get from one to the next.
        || (Board.Find(spot) is { } card && (GlowOf(card) is not null || GameSettings.ManualMana && Taps(card)));

    private bool Taps(CardNode card) => _ask.Kind is "main" or "reply" or "pay" && _ask.Taps.Contains(card.Iid);

    /// <summary>Lower comes first when the gamepad needs somewhere to start.</summary>
    private int Rank(string spot)
    {
        var card = Board.Find(spot);
        // What gets a target is more often meant for the other side. The player comes last, so a second press by mistake can't hit them.
        if (_aiming is not null) return spot == "p" ? 3 : card?.Who == "p" ? 2 : spot == "o" ? 1 : 0;
        return !Useful(spot) ? card is { Zone: Zone.Hand } ? 2 : 3 : card!.Zone == Zone.Hand || !Board.Blocks.ContainsKey(spot) && _ask.Kind == "block" ? 0 : 1;
    }

    private void MoveSpot(double delta)
    {
        var step = Pad.Step(delta);
        if (Hud.PickingX)
        {
            if (step != Vector2I.Zero) Hud.StepX(step.X - step.Y);
            return;
        }
        var spots = Spots();
        if (spots.Count == 0) return;
        if (_spot is null || !spots.Contains(_spot))
        {
            var near = _spotAt ?? GetViewport().GetVisibleRect().Size * new Vector2(0.5f, 1);
            _spot = spots.OrderBy(Rank).ThenBy(s => WhereIs(s).DistanceSquaredTo(near)).First();
        }
        else if (step != Vector2I.Zero) _spot = Toward(_spot, step, spots) ?? _spot;
        _spotAt = WhereIs(_spot);
    }

    /// <summary>
    /// How far up or down still counts as the same row. Creatures that fly or attack are a little higher up in theirs.
    /// In a fight those who have no part in it make a row of their own, close behind.
    /// </summary>
    public float RowHeight => GetViewport().GetVisibleRect().Size.Y * (Board.InCombat ? 0.045f : 0.11f);

    /// <summary>
    /// The next spot in a direction, or null. Left and right stay in the row as long as it goes on. Up and down lead to
    /// the next row, to whatever is the least to the side there, or to a card that this one overlaps, such as an Aura.
    /// </summary>
    public string? Toward(string from, Vector2I way, List<string> spots)
    {
        var here = WhereIs(from);
        var row = RowHeight;
        var ahead = spots.Where(s => s != from).Select(s => (Spot: s, To: WhereIs(s) - here))
            .Select(s => (s.Spot, Along: s.To.Dot(way), Aside: Mathf.Abs(s.To.Cross(way)))).Where(s => s.Along > 6).ToList();
        if (ahead.Count == 0) return null;
        if (way.Y == 0)
        {
            var same = ahead.Where(s => s.Aside <= row).ToList();
            if (same.Count > 0) return same.MinBy(s => s.Along + s.Aside).Spot;
            var straight = ahead.Where(s => s.Aside <= s.Along * 1.6f).ToList();
            return straight.Count == 0 ? null : straight.MinBy(s => s.Along + s.Aside * 1.8f).Spot;
        }
        if (ahead.Where(s => s.Along > row || s.Aside < s.Along).ToList() is { Count: > 0 } beyond) ahead = beyond;
        var next = ahead.Min(s => s.Along);
        return ahead.Where(s => s.Along <= next + row).MinBy(s => s.Aside).Spot;
    }

    /// <summary>Where this spot is while nobody points at it. A card rises under the cursor, which would change its place in the order.</summary>
    private Vector2 AtRest(string spot) => Board.Find(spot) is { Zone: Zone.Battlefield } card ? Board.Camera.UnprojectPosition(card.GetParentNode3D().ToGlobal(card.Home.Origin)) : WhereIs(spot);

    /// <summary>On to the next card that can be used, the hand first and then the table from left to right.</summary>
    private void NextUseful(int by)
    {
        var useful = Spots().Where(Useful).OrderBy(s => Board.Find(s) is { Zone: Zone.Hand } ? 0 : 1)
            .ThenByDescending(s => Mathf.Round(AtRest(s).Y / 60)).ThenBy(s => AtRest(s).X).ToList();
        if (useful.Count == 0) return;
        var at = _spot is null ? -1 : useful.IndexOf(_spot);
        _spot = useful[at < 0 ? (by > 0 ? 0 : useful.Count - 1) : (at + by + useful.Count) % useful.Count];
    }

    private void Press(JoyButton button)
    {
        switch (button)
        {
            case JoyButton.A when Hud.PickingX: Hud.ConfirmX(); break;
            case JoyButton.B when _aiming is not null || _blocker is not null || Hud.PickingX: Cancel(); break;
            case JoyButton.LeftShoulder: NextUseful(-1); break;
            case JoyButton.RightShoulder: NextUseful(1); break;
            case JoyButton.A when _spot is { } spot && Spots().Contains(spot): Use(spot); break;
        }
    }

    private void Use(string spot)
    {
        if (_aiming is not null) Commit(_aiming, spot);
        else if (Board.Find(spot) is not { } card) return;
        else if (_blocker is not null)
        {
            Block(card);
            _spot = null; // On to the next blocker.
        }
        else if (_ask.Kind == "block" && _ask.Blocks.ContainsKey(spot)) PickUp(card);
        // The same as a click: a land that also does something else asks which of the two.
        else if (Taps(card))
        {
            if (Option(card) is { } ability) TapOrUse(ability, card);
            else Answer(new("tap") { Iid = card.Iid });
        }
        else if (_ask.Kind is "main" or "reply" or "pay" && Option(card) is { } option) Play(option, card);
        else if (OptionOf(card) is { } id) Answer(new("choose") { Id = id });
        else if (CanToggle(card)) Toggle(card);
        else LookThrough(card);
    }

    /// <summary>Whether the large picture of a card would cover the card itself. A mouse can just move on, but the gamepad always points at something.</summary>
    private bool OnTheLeft(CardNode card, bool pair) => (Pad.InUse || card.Zone == Zone.Hand) && card.Corners.Min(c => Board.Camera.UnprojectPosition(c).X) < GetViewport().GetVisibleRect().Size.X * (pair ? 0.45f : 0.27f);

    private void ShowSpot()
    {
        var here = Pad.InUse && _spot is not null && Spots().Contains(_spot) ? _spot : null;
        var corners = here is null ? [] : Board.Find(here)?.Corners ?? Players[here].Rim;
        Hud.Cursor.Show([.. corners.Select(Board.Camera.UnprojectPosition)]);
        if (here is null) { Hud.Hint(); return; }
        var use = _aiming is null && _blocker is null && Board.Find(here) is { } land && Taps(land) ? "Tap for mana"
            : !Useful(here) ? _aiming is null && _blocker is null && Board.Find(here) is { Zone: Zone.Graveyard } ? "Look through" : "" : _aiming is not null ? "Target" : _ask.Kind switch
        {
            "main" or "reply" or "pay" => Board.Find(here) is { Zone: Zone.Hand, Data.BesideHand: false } ? "Play" : "Use",
            "block" when _blocker is null => "Block with this",
            "block" => "Block this",
            _ => _picked.Contains(here) ? "Put back" : "Pick",
        };
        (JoyButton, string)[] keys = Spots().Any(Useful) ? [(JoyButton.LeftShoulder, ""), (JoyButton.RightShoulder, _aiming is null && _blocker is null ? "Next usable" : "Next target")] : [];
        // Cancelling a block has no button of its own on the screen.
        Hud.Hint([.. use == "" ? [] : new[] { (JoyButton.A, use) }, .. _blocker is null ? [] : new[] { (JoyButton.B, BlocksOne ? "Only this one" : "Cancel") }, .. keys]);
    }
}
