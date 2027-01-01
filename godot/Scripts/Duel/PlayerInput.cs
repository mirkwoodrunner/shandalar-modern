using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>
/// The player's hands. Asks what the engine wants to know and turns clicks and drags into the answer.
/// It only offers what the engine listed as possible, and never judges a play itself.
/// </summary>
public partial class PlayerInput : Node
{
    private static readonly Color CanPlay = new("4aa8ff");
    private static readonly Color CanTarget = new("ff5a36");
    private static readonly Color Chosen = new("ffc24a");
    private const float DragStarts = 14;

    private readonly HashSet<string> _picked = [];
    private TaskCompletionSource<PlayerAction>? _answer;
    private Waiting _ask = new() { Kind = "none" };
    private CardNode? _pressed;
    private Vector2 _pressedAt;
    private Vector2 _mouse;
    private PlayOption? _aiming;
    private CardNode? _blocker;
    private CardNode? _hovered;
    private float _hoveredFor;

    public required Board Board { get; init; }
    public required Hud Hud { get; init; }
    public required TargetArrow Arrow { get; init; }
    public required Dictionary<string, Medallion> Players { get; init; }

    public Task<PlayerAction> Ask(Waiting ask)
    {
        _answer = new(TaskCreationOptions.RunContinuationsAsynchronously);
        // What the gamepad pointed at may be of no use for a different question.
        if (ask.Kind != _asked) _spot = null;
        (_ask, _asked) = (ask, ask.Kind);
        // A spell that was cancelled while its cost or target was asked for goes back to the hand.
        if (ask.Kind is "main" or "reply" && Board.Held is not null) PutBack();
        _picked.Clear();
        Refresh();
        return _answer.Task;
    }

    private void Answer(PlayerAction action)
    {
        var answer = _answer;
        _answer = null;
        _ask = new() { Kind = "none" };
        Hud.Undo(null);
        (_pressed, _aiming, _blocker) = (null, null, null);
        Arrow.Visible = false;
        Hud.Clear();
        Glow();
        answer?.TrySetResult(action with { EveryStep = !GameSettings.AutoPass });
    }

    /// <summary>Gives the duel up, if it is asking something. If not, there is nothing here to take back.</summary>
    public void Forfeit()
    {
        if (_answer is null) return;
        Hud.EndChoice();
        Hud.Damage.Close();
        Board.Held = null;
        Answer(new("forfeit"));
    }

    // -- Prompts --------------------------------------------------------------------------------------------

    /// <summary>What the button says that plays nothing more.</summary>
    public static string PassLabel(Waiting ask) => ask.BlocksNext ? "Choose blockers" : "Continue";

    public const string PassTurn = "Pass until my turn";

    private void Refresh()
    {
        switch (_ask.Kind)
        {
            case "mulligan":
                Hud.Ask("Keep this hand or take a mulligan", ("Keep", () => Answer(new("keep"))), ("Mulligan", () => Answer(new("mulligan"))));
                break;
            case "main":
                if (_ask.CanAttack) Hud.Ask("", ("Attack", () => Answer(new("toCombat"))), ("End turn", () => Answer(new("endTurn"))));
                else Hud.Ask("", ("End turn", () => Answer(new("endTurn"))));
                break;
            case "reply":
                Hud.Ask(_ask.Held ? "You hold priority" : _ask.Round ? "You may add to the stack" : Board.View?.Stack.Length > 0 ? "You may respond" : "You have priority", (PassLabel(_ask), () => Answer(new("pass"))),
                    _ask.CanPassTurn ? (PassTurn, () => Answer(new("passTurn"))) : null);
                break;
            case "pay":
                Hud.Ask(_ask.Title, null, ("Cancel", () => Answer(new("cancel"))));
                break;
            case "attack":
                // The big button says to attack with all, and then to confirm, so a second press never calls the attack off.
                Hud.Ask(Lone is { } shy ? $"{Named(shy, true)} can't attack alone" : $"Choose {UpTo}{(_ask.Most == 1 ? "attacker" : "attackers")}{(_ask.Price == "" ? "" : $"\nEach costs {{{_ask.Price}}}")}",
                    Lone is not null ? null : _picked.Count > 0 ? ($"Attack with {_picked.Count}", () => Answer(new("attack") { Iids = [.. _picked] }))
                        : _ask.Attackers.Length > _ask.Most ? null : ("Attack with all", AttackWithAll),
                    ("No attacks", () => Answer(new("attack") { Iids = [] })));
                break;
            case "band":
                Hud.Ask(_picked.Count == 0 ? "Choose creatures to form a band" : "A creature that blocks one of them blocks the whole band",
                    _picked.Count == 0 ? ("No band", () => Answer(new("band") { Iids = [] }))
                        : _ask.IsBand(_picked) ? ("Form band", () => Answer(new("band") { Iids = [.. _picked] })) : null,
                    _picked.Count == 0 ? null : ("Cancel", () => { _picked.Clear(); Refresh(); }));
                break;
            case "block":
                Hud.Ask(_blocker is null && Lone is { } lone ? $"{Named(lone, true)} can't block alone" : _blocker is null ? $"Choose {UpTo}{(_ask.Most == 1 ? "blocker" : "blockers")}" : BlocksOne ? "You may choose another attacker to block" : "Choose an attacker to block",
                    Lone is not null ? null : (Board.Blocks.Count == 0 ? "No blocks" : "Confirm blocks", () => Answer(new("block") { Blocks = new(Board.Blocks) })));
                break;
            case "discard":
                Hud.Ask($"{(_ask.Title == "" ? "" : $"{_ask.Title}: ")}Discard {_ask.Count}, {_picked.Count} chosen", _picked.Count == _ask.Count
                    ? ("Discard", () => Answer(new("discard") { Iids = [.. _picked] })) : null);
                break;
        }
        if (_ask.Kind == "damage") Hud.Damage.Open(_ask, Board.View!, id => Board.Faces[id].Full, shares => Answer(new("divide") { Shares = shares }));
        if (_ask is { Kind: "choice", OnTable: true })
            Hud.Ask(_ask.Title, null, _ask.Options.FirstOrDefault(o => o.Card is null) is { } none ? (none.Label, () => Answer(new("choose") { Id = none.Id })) : null);
        else if (_ask.Kind == "choice") Offer();
        if (_aiming is not null) Hud.Ask(TargetPrompt, null, ("Cancel", Cancel));
        Hud.Undo(_ask.CanUntap && _aiming is null && _ask.Kind is "main" or "reply" ? () => Answer(new("untap")) : null);
        Glow();
    }

    private const string ChooseTarget = "Choose a target";
    private string TargetPrompt => _aiming is { Ask: not "" } option ? option.Ask : ChooseTarget;
    /// <summary>The one attacker or blocker picked so far, if it can't do that alone.</summary>
    private string? Lone => _ask.Lone(_ask.Kind == "block" ? Board.Blocks.Keys : _picked);

    /// <summary>Shows what there is to choose from: a graveyard if that is where the cards are, or else a list.</summary>
    private void Offer()
    {
        void Done(string id) => Answer(new("choose") { Id = id });
        if (_ask.Amounts is { } range)
        {
            string Say(int n) => _ask.Options.First(o => o.Id == $"{n}").Label is var label && label == $"{n}" ? $"Choose {n}" : label;
            _casting = null;
            Hud.PickNumber(_ask.Title, range, range.Least == 0 ? 0 : range.Most, Say, n => Done($"{n}"), _ask.Options.Any(o => o.Id == "cancel") ? () => Done("cancel") : null);
            return;
        }
        if (_ask.Search)
        {
            Hud.Search(_ask.Title, [.. _ask.Options.Select(o => new Choice(o.Id, o.Label, null, 1))], Done);
            return;
        }
        var cards = _ask.Options.Where(o => o.Card is not null).Select(o => o.Id).ToHashSet();
        var rest = _ask.Options.Where(o => o.Card is null).ToList();
        var graves = Board.View!.You.Graveyard.Concat(Board.View.Opponent.Graveyard).Select(c => c.Iid);
        if (cards.Count > 0 && rest.Count < 2 && cards.IsSubsetOf(graves))
            Graveyard(_ask.Title, cards, Done, rest.Count == 0 ? null : (rest[0].Label, () => Done(rest[0].Id)));
        else Pick(_ask.Title, _ask.Options, Done, others: _ask.Others);
    }

    /// <summary>Offers a list. Copies of the same card are shown once, with a count, unless their labels tell them apart.</summary>
    /// <param name="others">Cards to show after those, which can't be picked.</param>
    private void Pick(string question, IEnumerable<ChoiceOption> options, Action<string> picked, (string, Action)? cancel = null, IEnumerable<CardView>? others = null) =>
        Hud.Choose(question, [.. options.GroupBy(o => (o.Card?.Id ?? o.Id, o.Card is null ? "" : o.Label))
            .Select(g => new Choice(g.First().Id, g.First().Label, g.First().Card is { } card ? Board.Faces[card.Id].Full : null, g.Count())),
            .. (others ?? []).GroupBy(c => c.Id).Select(g => new Choice(g.First().Iid, g.First().Name, Board.Faces[g.Key].Full, g.Count(), ToSee: true))], picked, cancel);

    /// <summary>
    /// Offers the cards of a graveyard that can be chosen, the newest first, and then shows the rest of it. A button goes
    /// over to the other graveyard. It starts with the player's own if something there can be chosen.
    /// </summary>
    private void Graveyard(string question, IReadOnlySet<string> legal, Action<string> picked, (string, Action)? cancel, string? who = null)
    {
        var (yours, theirs) = (Board.View!.You.Graveyard, Board.View.Opponent.Graveyard);
        who ??= yours.Any(c => legal.Contains(c.Iid)) ? "p" : "o";
        var (pile, other) = who == "p" ? (yours, theirs) : (theirs, yours);
        Hud.Choose($"{question} ({(who == "p" ? "your" : "opponent's")} graveyard)",
            [.. pile.Reverse().OrderBy(c => !legal.Contains(c.Iid)).Select(c => new Choice(c.Iid, c.Name, Board.Faces[c.Id].Full, ToSee: !legal.Contains(c.Iid)))], picked, cancel,
            flip: other.Length == 0 ? null : (GraveLabel(who == "p" ? "o" : "p", other), () => Graveyard(question, legal, picked, cancel, who == "p" ? "o" : "p")));
    }

    private static string GraveLabel(string who, CardView[] pile) => $"{(who == "p" ? "Your" : "Opponent's")} graveyard ({pile.Length})";

    private void AttackWithAll()
    {
        _picked.UnionWith(_ask.Attackers);
        Board.Attacking.UnionWith(_picked);
        Board.Layout();
        Refresh();
    }

    private void Glow()
    {
        // Gold first, even on a legal target: the arrow turns red over those as well.
        _pays = PaysNow();
        foreach (var card in Board.Cards) card.Glow(_pays.Contains(card.Iid) ? Chosen : GlowOf(card));
        foreach (var (who, player) in Players) player.Glow(_aiming?.Targets?.Contains(who) == true ? CanTarget : null);
    }

    /// <summary>The spell that the player chooses X for.</summary>
    private PlayOption? _casting;
    private string[] _pays = [];

    /// <summary>
    /// What gets tapped for the spell the player holds or aims. A gamepad can't hold one, so there it is the one it
    /// points at. Whoever taps by hand decides that themselves.
    /// </summary>
    private string[] PaysNow()
    {
        if (_answer is null || GameSettings.ManualMana) return [];
        var option = Hud.PickingX ? _casting : _aiming ?? ((Board.Held ?? (Pad.InUse ? Board.Raised : null)) is { } card ? Option(card) : null);
        return option?.Pays.ElementAtOrDefault(Hud.PickingX ? Hud.X - 1 : 0) ?? [];
    }

    private Color? GlowOf(CardNode card)
    {
        if (_aiming is { } aim) return aim.Targets!.Contains(card.Iid) ? CanTarget : aim.Iid == card.Iid ? Chosen : null;
        return _ask.Kind switch
        {
            "main" or "reply" or "pay" when Option(card) is not null => CanPlay,
            // Lands only light up when something waits for them, or the table would glow all the time.
            "pay" when _ask.Taps.Contains(card.Iid) => Chosen,
            "attack" when _picked.Contains(card.Iid) => CanTarget,
            "attack" when _ask.Attackers.Contains(card.Iid) && Room => CanPlay,
            "band" when _picked.Contains(card.Iid) => Chosen,
            "band" when _ask.CanJoin(_picked, card.Iid) => CanPlay,
            "block" when CanBlock(card.Iid) => CanTarget,
            "block" when card == _blocker || Board.Blocks.ContainsKey(card.Iid) => Chosen,
            "block" when CanTake(card.Iid) => CanPlay,
            "choice" when OptionOf(card) == card.Iid => CanPlay,
            "discard" when _picked.Contains(card.Iid) => CanTarget,
            "discard" when card is { Zone: Zone.Hand, Who: "p", Data.BesideHand: false } => CanPlay,
            _ => null,
        };
    }

    /// <summary>What a click here picks for a choice on the battlefield. An Aura stands for what wears it.</summary>
    private string? OptionOf(CardNode card) => _ask is not { Kind: "choice", OnTable: true } ? null
        : new[] { card.Iid, card.AttachedTo }.FirstOrDefault(iid => _ask.Options.Any(o => o.Id == iid));

    private PlayOption? Option(CardNode card) => card.Zone == Zone.Stack ? null : _ask.Playable.FirstOrDefault(o => o.Iid == card.Iid);

    // -- Pointing ---------------------------------------------------------------------------------------------

    private (Vector3 From, Vector3 Along) Ray(Vector2 mouse) => (Board.Camera.ProjectRayOrigin(mouse), Board.Camera.ProjectRayNormal(mouse));

    private CardNode? CardAt(Vector2 mouse)
    {
        var (from, along) = Ray(mouse);
        // Each card of the hand keeps the strip it shows at rest, or a raised one would hide those beside it from the mouse.
        var mine = Board.Cards.Where(c => c is { Zone: Zone.Hand, Who: "p" } && c != Board.Held)
            .Select(c => (Card: c, At: CardNode.Hit(c.Rest, c.CardSize, from, along)))
            .Where(h => h.At is not null)
            .OrderBy(h => h.At).Select(h => h.Card).FirstOrDefault();
        if (mine is not null) return mine;
        // Above those, a raised card keeps the mouse, except over something in play that it only covers because it is raised.
        if (Board.Raised is { Zone: Zone.Hand } raised && raised.Hit(from, along) is not null && !Board.Cards.Any(c => c.OnTable && c.Hit(from, along) is not null)) return raised;
        return Board.Cards
            .Where(c => c.Zone != Zone.Hand || c.Shown)
            .Select(c => (Card: c, At: c.Hit(from, along)))
            .Where(h => h.At is not null)
            .OrderBy(h => h.At).Select(h => h.Card).FirstOrDefault();
    }

    /// <summary>
    /// The card a click means while choosing blockers. A creature that already blocks can cover its neighbour or
    /// the next attacker, so what the click can use beneath it goes first.
    /// </summary>
    private CardNode? BlockAt(Vector2 mouse)
    {
        var top = CardAt(mouse);
        if (_ask.Kind != "block" || top is null || !Board.Blocks.ContainsKey(top.Iid)) return top;
        var (from, along) = Ray(mouse);
        return Board.Cards
            .Where(c => c.OnTable && (_blocker is null ? CanTake(c.Iid) && !Board.Blocks.ContainsKey(c.Iid) : CanBlock(c.Iid)))
            .Where(c => c.Hit(from, along) is not null)
            .MinBy(c => c.Hit(from, along)) ?? top;
    }

    private string? TargetAt(Vector2 mouse)
    {
        var (from, along) = Ray(mouse);
        var legal = _aiming!.Targets!;
        return Board.Cards.Where(c => c.Zone is Zone.Battlefield or Zone.Stack && legal.Contains(c.Iid) && c.Hit(from, along) is not null)
                .OrderBy(c => c.Hit(from, along)).Select(c => c.Iid).FirstOrDefault()
            ?? Players.Where(p => legal.Contains(p.Key) && p.Value.Hit(from, along) is not null).Select(p => p.Key).FirstOrDefault();
    }

    private Vector3 OnTable(Vector2 mouse)
    {
        var (from, along) = Ray(mouse);
        return from + along * ((0.3f - from.Y) / along.Y);
    }

    public override void _Process(double delta)
    {
        if (Pad.InUse && !Hud.Locked) MoveSpot(delta);
        ShowSpot();
        var mouse = _mouse;
        var card = Hud.Damage.Covers ? null : Pad.InUse ? Board.Find(_spot) : GetViewport().GuiGetHoveredControl() is null ? CardAt(mouse) : null;
        _hoveredFor = card == _hovered ? _hoveredFor + (float)delta : 0;
        _hovered = card;

        var raised = _aiming is null && Board.Held is null && card is { Zone: Zone.Hand, Who: "p" } ? card : null;
        if (raised != Board.Raised)
        {
            Board.Raised = raised;
            if (raised is not null) Sounds.Play("point");
            Board.Layout();
        }
        // Only while the player is deciding, so it never hides what is happening.
        var aimed = _aiming is null ? null : Pad.InUse ? _spot : TargetAt(mouse);
        var show = _answer is not null && card is { Data: not null } && (card.Zone is Zone.Battlefield or Zone.Graveyard or Zone.Ante or Zone.Library || card is { Who: "o", Shown: true }) && _hoveredFor > 0.22f && _aiming is null;
        var seen = show ? card!.Data!.Hidden ?? card.Data : null;
        var other = seen?.Other is { } side ? Board.Faces[side.Id].Full : null;
        // While aiming, the card that would be the target, so that there is no doubt which of two neighbors it is.
        if (Board.Find(aimed)?.Data is { } target) Hud.Preview(Board.Faces[(target.Hidden ?? target).Key].Full, !UnderThePreview(Board.Find(aimed)!), small: true);
        // A card in the hand is large already, so only what is on its back.
        else if (raised is { Data.Other: { } back } && _answer is not null && _hoveredFor > 0.22f) Hud.Preview(Hud.Pointed ?? Board.Faces[back.Id].Full, Hud.Pointed is null && OnTheLeft(raised, false));
        else Hud.Preview(Hud.Pointed ?? (seen is null ? null : Board.Faces[seen.Key].Full), show && Hud.Pointed is null && (card!.Zone == Zone.Ante || OnTheLeft(card, other is not null)), Hud.Pointed is null ? other : null,
            show && Hud.Pointed is null ? card!.Data!.Mods : null);

        if (_pressed is { Zone: Zone.Hand } held && Option(held) is { } option && mouse.DistanceTo(_pressedAt) > DragStarts)
        {
            if (NeedsAim(option) && (InPlay(mouse) || DraggedOntoSelf(option, mouse))) StartAiming(option, held);
            else if (_aiming is null)
            {
                Board.Held = held;
                var (from, along) = Ray(mouse);
                held.Home = new(Board.Facing(Vector3.Zero, 0, 1.12f).Basis, from + along * 6.2f);
                Board.Layout();
            }
        }
        if (PaysNow() != _pays) Glow();
        if (_aiming is not null && Board.Find(_aiming.Iid) is { } source && !Hud.PickingX)
        {
            Arrow.Point(source.Centre, aimed is null ? OnTable(mouse) : SpotOf(aimed) ?? OnTable(mouse), aimed is null ? new("b06a4a") : CanTarget);
            Hud.Prompt(aimed is null ? TargetPrompt : $"Target: {Named(aimed, true)}");
            Board.Mark(aimed is null ? [] : [aimed]);
        }
        else if (_blocker is not null) Arrow.Point(_blocker.Centre, Pad.InUse && Board.Find(_spot) is { } attacker ? attacker.Centre : OnTable(mouse), CanPlay);
        else if (_answer is not null) ShowTargets(card);
    }

    /// <summary>While the player decides: what the top of the stack targets, or what the spell that they point at does.</summary>
    private void ShowTargets(CardNode? pointed)
    {
        var stack = Board.View?.Stack ?? [];
        var item = stack.FirstOrDefault(i => pointed is { Zone: Zone.Stack } && pointed.Iid == NodeId(i)) ?? stack.LastOrDefault();
        Board.Mark(item?.Targets ?? []);
        Arrow.Visible = false;
        if (item is { Targets.Length: > 0 } && Board.Find(NodeId(item)) is { } from && SpotOf(item.Targets[0]) is { } to) Arrow.Point(from.Centre, to, CanTarget);
    }

    private static string NodeId(StackItem item) => item.Ability ? item.Id : item.Card.Iid;
    private Vector3? SpotOf(string target) => Players.TryGetValue(target, out var player) ? player.GlobalPosition + Vector3.Up * 0.3f : Board.Find(target)?.Centre;
    private string Named(string target, bool heading) => Board.Named(target) is var name && heading ? char.ToUpperInvariant(name[0]) + name[1..] : name;
    /// <summary>Whether it lies where the large picture is on the right.</summary>
    private bool UnderThePreview(CardNode card) => card.Corners.Max(c => Board.Camera.UnprojectPosition(c).X) > GetViewport().GetVisibleRect().Size.X - 310;

    private bool InPlay(Vector2 mouse) => mouse.Y < GetViewport().GetVisibleRect().Size.Y * 0.74f;
    /// <summary>
    /// The player's own medallion sits below the line of play. A press that began on top of it doesn't count,
    /// or a slip of the hand would aim a spell at its own caster.
    /// </summary>
    private bool DraggedOntoSelf(PlayOption option, Vector2 mouse) => option.Targets!.Contains("p") && OverSelf(mouse) && !OverSelf(_pressedAt);
    private bool OverSelf(Vector2 mouse)
    {
        var (from, along) = Ray(mouse);
        return Players["p"].Hit(from, along) is not null;
    }
    private bool NeedsAim(PlayOption option) => option.NeedsAim(Board.View!);

    // -- Clicks and keys ----------------------------------------------------------------------------------------

    public override void _Input(InputEvent @event)
    {
        if (@event is InputEventMouse moved) _mouse = moved.Position;
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        if (_answer is null || Hud.Locked) return;
        if (Hud.Choosing)
        {
            if (@event is InputEventMouseButton { ButtonIndex: MouseButton.Right, Pressed: true }) Hud.CancelChoice();
            return;
        }
        if (Hud.Damage.Covers) return;
        if (@event is InputEventJoypadButton { Pressed: true } button)
        {
            Press(button.ButtonIndex);
            return;
        }
        switch (@event)
        {
            case InputEventMouseButton { ButtonIndex: MouseButton.Left } click when !Hud.PickingX:
                if (click.Pressed) Press(click.Position);
                else Release(click.Position);
                break;
            case InputEventMouseButton { ButtonIndex: MouseButton.Right, Pressed: true }: Cancel(); break;
            case InputEventMouseButton { ButtonIndex: MouseButton.WheelUp, Pressed: true } when Hud.PickingX: Hud.StepX(1); break;
            case InputEventMouseButton { ButtonIndex: MouseButton.WheelDown, Pressed: true } when Hud.PickingX: Hud.StepX(-1); break;
            case InputEventKey { Pressed: true, Echo: false, Keycode: Key.Escape }: Cancel(); break;
            case InputEventKey { Pressed: true, Echo: false, Keycode: Key.Space or Key.Enter }:
                if (Hud.PickingX) Hud.ConfirmX();
                else if (_aiming is null) Hud.PressMain();
                break;
        }
    }

    private void Press(Vector2 at)
    {
        if (_aiming is not null)
        {
            if (TargetAt(at) is { } target) Commit(_aiming, target);
            return;
        }
        (_pressed, _pressedAt) = (BlockAt(at), at);
        if (_ask.Kind == "block" && _pressed is not null && (_blocker is null || BlocksOne && _pressed != _blocker) && CanTake(_pressed.Iid)) PickUp(_pressed);
    }

    /// <summary>Caverns of Despair: whether one more creature can attack or block.</summary>
    private bool Room => (_ask.Kind == "block" ? Board.Blocks.Count : _picked.Count) < _ask.Most;
    private string UpTo => _ask.Most == int.MaxValue ? "" : $"up to {_ask.Most} ";
    /// <summary>Whether this creature can block, or be taken back from where it blocks.</summary>
    private bool CanTake(string iid) => _ask.Blocks.ContainsKey(iid) && (Room || Board.Blocks.ContainsKey(iid));

    /// <summary>The creature being placed blocks one attacker, and may block another.</summary>
    private bool BlocksOne => _blocker is not null && Board.Blocks.ContainsKey(_blocker.Iid);
    private bool CanBlock(string attacker) => _blocker is not null && _ask.Blocks[_blocker.Iid].Contains(attacker)
        && !(Board.Blocks.TryGetValue(_blocker.Iid, out var blocked) && blocked.Contains(attacker));

    /// <summary>Takes a creature to block with. One that already blocks is free again.</summary>
    private void PickUp(CardNode blocker)
    {
        Board.Blocks.Remove(blocker.Iid);
        Board.Layout();
        _blocker = blocker;
        Refresh();
    }

    private void Release(Vector2 at)
    {
        var (pressed, clicked) = (_pressed, at.DistanceTo(_pressedAt) <= DragStarts);
        _pressed = null;
        if (_aiming is not null)
        {
            // Let go over a target to cast. Let go anywhere else and keep aiming.
            if (!clicked && TargetAt(at) is { } target) Commit(_aiming, target);
            return;
        }
        switch (_ask.Kind)
        {
            case "main" or "reply" or "pay" when pressed is not null && Option(pressed) is { } option:
                if (clicked && _ask.Taps.Contains(pressed.Iid)) TapOrUse(option, pressed);
                else if (clicked || (pressed.Zone == Zone.Hand && InPlay(at))) Play(option, pressed);
                else PutBack();
                break;
            case "main" or "reply" or "pay" when clicked && pressed is not null && _ask.Taps.Contains(pressed.Iid):
                Answer(new("tap") { Iid = pressed.Iid });
                break;
            // The click that picked the blocker up doesn't choose an attacker too.
            case "block" when _blocker is not null && !(clicked && pressed == _blocker) && BlockAt(at) is { } attacker && attacker != _blocker: Block(attacker); break;
            case "block" when _blocker is not null && !clicked: StopBlocking(); break;
            case "choice" when clicked && pressed is not null && OptionOf(pressed) is { } id: Answer(new("choose") { Id = id }); break;
            case "attack" or "band" or "discard" when clicked && pressed is not null && CanToggle(pressed): Toggle(pressed); break;
            default: if (clicked && pressed is not null) LookThrough(pressed); break;
        }
    }

    /// <summary>Shows a whole graveyard, the newest card first.</summary>
    private void LookThrough(CardNode card)
    {
        if (card.Zone != Zone.Graveyard || _aiming is not null || _blocker is not null) return;
        LookThrough(card.Who);
    }

    private void LookThrough(string who)
    {
        var (yours, theirs) = (Board.View!.You.Graveyard, Board.View.Opponent.Graveyard);
        var (pile, other, whose) = who == "p" ? (yours, theirs, "o") : (theirs, yours, "p");
        Hud.Look($"{(who == "p" ? "Your" : "Your opponent's")} graveyard, {pile.Length} card{(pile.Length == 1 ? "" : "s")}",
            [.. pile.Reverse().Select(c => new Choice(c.Iid, c.Name, Board.Faces[c.Id].Full))], other.Length == 0 ? null : (GraveLabel(whose, other), () => LookThrough(whose)));
    }

    private bool CanToggle(CardNode card) => _ask.Kind switch
    {
        "attack" => _picked.Contains(card.Iid) || _ask.Attackers.Contains(card.Iid) && Room,
        "band" => _picked.Contains(card.Iid) || _ask.CanJoin(_picked, card.Iid),
        "discard" => card is { Zone: Zone.Hand, Who: "p", Data.BesideHand: false } && (_picked.Contains(card.Iid) || _picked.Count < _ask.Count),
        _ => false,
    };

    /// <summary>Picks a card for what is asked, or puts it back.</summary>
    private void Toggle(CardNode card)
    {
        if (!_picked.Remove(card.Iid)) _picked.Add(card.Iid);
        if (_ask.Kind == "attack")
        {
            if (!Board.Attacking.Remove(card.Iid)) Board.Attacking.Add(card.Iid);
            Board.Layout();
        }
        Refresh();
    }

    private void Block(CardNode attacker)
    {
        // Clicking anything else is how to stop before it blocks as many as it can.
        var more = CanBlock(attacker.Iid);
        if (more) Board.Blocks[_blocker!.Iid] = [.. Board.Blocks.GetValueOrDefault(_blocker.Iid, []), attacker.Iid];
        if (!(more && Board.Blocks[_blocker!.Iid].Length < _ask.Several.GetValueOrDefault(_blocker.Iid, 1))) { StopBlocking(); return; }
        Board.Layout();
        Refresh();
    }

    private void StopBlocking()
    {
        _blocker = null;
        Arrow.Visible = false;
        Board.Layout();
        Refresh();
    }

    /// <summary>For a land that does more than make mana.</summary>
    private void TapOrUse(PlayOption option, CardNode card) => Pick(card.Data!.Name,
        [new("tap", "Tap for mana", null), new("use", "Use its ability", null)],
        id => { if (id == "tap") Answer(new("tap") { Iid = card.Iid }); else Play(option, card); }, ("Cancel", Refresh));

    private void Play(PlayOption option, CardNode card)
    {
        if (option.TargetsGraveyard(Board.View!))
            Graveyard(ChooseTarget, option.Targets!.ToHashSet(), target => Commit(option, target), ("Cancel", Cancel));
        else if (NeedsAim(option)) StartAiming(option, card);
        else Commit(option, option.Targets?[0]);
    }

    private void StartAiming(PlayOption option, CardNode card)
    {
        if (_aiming == option) return;
        _aiming = option;
        Board.Held = card;
        card.Home = Board.Facing(new(-2.35f, -1.02f, -6.1f), 4, 1.12f);
        Board.Layout();
        Refresh();
    }

    private void Commit(PlayOption option, string? target)
    {
        // Held down while casting: Ctrl, or the right trigger. The player keeps priority.
        var hold = Input.IsKeyPressed(Key.Ctrl) || Pad.Holding;
        var play = new PlayerAction("play") { Iid = option.Iid, Target = target, Manual = GameSettings.ManualMana, Hold = hold };
        _casting = option;
        if (option.MaxX is { } most) Hud.PickX(most, x => Answer(play with { X = x }));
        else Answer(play);
    }

    private void Cancel()
    {
        // A question for a number, which may have no way back.
        if (Hud.PickingX && _ask.Kind == "choice") { Hud.CancelX(); return; }
        // With nothing in hand to put back, it takes back the taps, or the spell that waits for them.
        if (_aiming is null && _blocker is null && Board.Held is null && !Hud.PickingX)
        {
            if (_ask.Kind == "pay") { Answer(new("cancel")); return; }
            if (_ask.CanUntap) { Answer(new("untap")); return; }
        }
        // Back to the card it was about, unless that one is done.
        _spot = BlocksOne ? null : _aiming?.Iid ?? _blocker?.Iid ?? _spot;
        Hud.CancelX();
        _aiming = null;
        _pressed = null;
        if (_blocker is not null) StopBlocking();
        Arrow.Visible = false;
        PutBack();
        if (_answer is not null) Refresh();
    }

    private void PutBack()
    {
        Board.Held = null;
        Board.Layout();
    }
}
