using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using ShandalarModern.Overworld;
using ShandalarModern.Scripting;

namespace ShandalarModern.Duel;

/// <summary>
/// A duel being played. Call <see cref="NextAsync"/> until <see cref="DuelStep.Waiting"/> is set, then
/// answer it with <see cref="ActAsync"/>. The turn flow lives in src/session/duelFlow.js.
/// </summary>
public sealed class DuelGame(string bundle, Action<string, string>? log = null) : IDisposable
{
    private readonly ScriptHost _script = new(bundle, log);

    public Task<DuelStep> BeginAsync(DuelSetup setup) => Call("begin", DuelJson.Write(setup));
    public Task<DuelStep> NextAsync() => Call("next");
    public Task<DuelStep> ActAsync(PlayerAction action) => Call("act", DuelJson.Write(action));

    /// <summary>Every deck there is, to play as or against.</summary>
    public async Task<DeckInfo[]> DecksAsync() => DuelJson.Read<DeckInfo[]>(await _script.CallAsync<string>("deckList"));

    /// <summary>One entry for each different card in these decks. A deck is its name, or its cards one by one.</summary>
    public async Task<CardView[]> DeckFacesAsync(params string[] decks) =>
        DuelJson.Read<CardView[]>(await _script.CallAsync<string>("deckFaces", DuelJson.Write(decks)));

    /// <summary>The sandbox (src/session/sandbox.js), where the player picks a hand to start with.</summary>
    public Task<SandboxStep> OpenSandboxAsync(string cards = "CLASSIC") => Sandbox("openSandbox", cards);
    /// <summary>Answers the sandbox's window with the id of a choice or a card.</summary>
    public Task<SandboxStep> ChooseSandboxAsync(string id) => Sandbox("chooseSandbox", id);

    public void Dispose() => _script.Dispose();

    private async Task<SandboxStep> Sandbox(string function, params object[] args) =>
        DuelJson.Read<SandboxStep>(await _script.CallAsync<string>(function, args));

    private async Task<DuelStep> Call(string function, params object[] args) =>
        DuelJson.Read<DuelStep>(await _script.CallAsync<string>(function, args));
}

/// <summary>A window for the player to answer, or the duel they put together, or neither once they are done.</summary>
public sealed record SandboxStep(MapWindow? Window, SandboxDuel? Duel);

/// <param name="Hand">Card ids to start with, or null for a normal hand.</param>
public sealed record SandboxDuel(string PlayerArchetype, string Opponent, bool Ante, string[]? Hand = null, string[]? FoeHand = null);

/// <param name="Color">The deck's colors as letters from WUBRG. Empty for artifacts.</param>
public sealed record DeckInfo(string Id, string Name, string Color, string Set);

/// <param name="Log">What has happened since the last step, in words.</param>
public sealed record DuelStep(DuelEvent[] Events, DuelView View, Waiting? Waiting, LogLine[] Log, bool Passing = false);

/// <param name="Who">Whose doing it was, p or o.</param>
/// <param name="Heading">A new turn starts here.</param>
public sealed record LogLine(string Who, string Text, bool Heading = false);

/// <summary>What a castle does to the duel.</summary>
public sealed record DuelRule(string Name, string Text);

/// <summary>What the player is being asked. Which lists are set depends on <see cref="Kind"/>.</summary>
public sealed record Waiting
{
    /// <summary>mulligan, main, attack, band, block, damage, reply, pay, discard, choice or over.</summary>
    public required string Kind { get; init; }
    public PlayOption[] Playable { get; init; } = [];
    /// <summary>Lands the player can tap for mana by hand.</summary>
    public string[] Taps { get; init; } = [];
    /// <summary>What was tapped by hand can be untapped again.</summary>
    public bool CanUntap { get; init; }
    public bool CanAttack { get; init; }
    /// <summary>For a reply: the player picks blockers right after this.</summary>
    public bool BlocksNext { get; init; }
    /// <summary>For a reply: the player kept priority after what they played, and continuing hands it over.</summary>
    public bool Held { get; init; }

    /// <summary>For a reply: the player can pass priority until their next turn.</summary>
    public bool CanPassTurn { get; init; }

    /// <summary>For a reply: something has resolved, and more waits on the stack.</summary>
    public bool Round { get; init; }
    /// <summary>What can attack, or for a band: the declared attackers that are in none yet.</summary>
    public string[] Attackers { get; init; } = [];
    /// <summary>For a band: which of the attackers have banding.</summary>
    public string[] Banding { get; init; } = [];
    /// <summary>For a band: attackers of a kind that can band with each other.</summary>
    public BandGroup[] Groups { get; init; } = [];
    /// <summary>Each creature that can block, with the attackers it can block.</summary>
    public Dictionary<string, string[]> Blocks { get; init; } = [];
    /// <summary>How many attackers each of them can block, for those that can block more than one.</summary>
    public Dictionary<string, int> Several { get; init; } = [];
    /// <summary>For damage: the creature that deals it, how much, and who can take some.</summary>
    public string Source { get; init; } = "";
    public int Damage { get; init; }
    public DamageTarget[] Recipients { get; init; } = [];
    /// <summary>A division to start with. Null among the player's own creatures.</summary>
    public Dictionary<string, int>? Start { get; init; }
    public int Count { get; init; }
    /// <summary>For attackers and blockers: how many there can be. Caverns of Despair allows two.</summary>
    public int Most { get; init; } = int.MaxValue;
    /// <summary>For attackers and blockers: those that can't attack or block alone, such as Mogg Flunkies.</summary>
    public string[] NotAlone { get; init; } = [];
    /// <summary>The one creature that was picked, if it can't attack or block alone.</summary>
    public string? Lone(IReadOnlyCollection<string> picked) => picked.Count == 1 && NotAlone.Contains(picked.First()) ? picked.First() : null;
    /// <summary>For attackers: the mana to pay for each of them, such as with Propaganda.</summary>
    public string Price { get; init; } = "";
    /// <summary>For a choice: the question and what can be picked. For a discard: the card that causes it, if one does.</summary>
    public string Title { get; init; } = "";
    public ChoiceOption[] Options { get; init; } = [];
    /// <summary>For a choice of an amount, such as how much life to pay: the least and the most. Null if the options are anything else.</summary>
    public (int Least, int Most)? Amounts
    {
        get
        {
            var all = Options.Where(o => o.Id != "cancel").ToList();
            if (all.Count < 3 || all.Any(o => o.Card is not null) || !int.TryParse(all[0].Id, out var least)) return null;
            // The first one may say "None". The others name their number. "2/3" is a power and toughness.
            var counted = all.Select((o, i) => o.Id == $"{least + i}" && (i == 0 || o.Label.Contains(o.Id) && !o.Label.Contains('/')));
            return counted.All(ok => ok) ? (least, least + all.Count - 1) : null;
        }
    }

    /// <summary>For a choice: the other cards of the same place, such as the rest of a library. The player sees them, but can't pick them.</summary>
    public CardView[] Others { get; init; } = [];
    /// <summary>For a choice: every card among the options is on the battlefield, and the player points at one there. One option can be no card.</summary>
    public bool OnTable { get; init; }
    /// <summary>For a choice: there are so many options that the player writes a name to find one, as for Booby Trap.</summary>
    public bool Search { get; init; }

    /// <summary>May this creature join these in a band? Only one member may lack banding, unless all of them are of a kind.</summary>
    public bool CanJoin(IReadOnlyCollection<string> band, string iid) =>
        Attackers.Contains(iid) && (Partners(band, iid) || Groups.Any(g => band.Append(iid).All(g.All.Contains)));
    private bool Partners(IReadOnlyCollection<string> band, string iid) =>
        Banding.Contains(iid) ? band.Count(b => !Banding.Contains(b)) <= 1 : Banding.Length > 0 && band.All(b => Banding.Contains(b));
    public bool IsBand(IReadOnlyCollection<string> band) => band.Count > 1
        && (band.Count(b => !Banding.Contains(b)) <= 1 || Groups.Any(g => band.All(g.All.Contains) && band.Any(g.Able.Contains)));
}

/// <summary>Attackers that share a quality, such as being legendary.</summary>
/// <param name="Able">Those with "bands with other". A band needs one of them.</param>
public sealed record BandGroup(string[] All, string[] Able);

/// <param name="Lethal">How much it takes to kill it.</param>
/// <param name="Player">The opponent, who can take some once everybody else has lethal damage.</param>
public sealed record DamageTarget(string Iid, int Lethal, bool Player = false);

/// <param name="Card">Set when the option is a card, such as one found in a library.</param>
public sealed record ChoiceOption(string Id, string Label, CardView? Card);

/// <param name="Kind">land, spell, ability or mana.</param>
/// <param name="Targets">Legal targets: card iids, or p and o for the players. Null if it needs none.</param>
/// <param name="MaxX">The largest X the player can pay for, or null if the card has no X.</param>
public sealed record PlayOption(string Iid, string Kind, string[]? Targets, int? MaxX)
{
    /// <summary>For a spell: what is tapped to pay for it, one list for each X from 1 on. Empty if that depends on the target.</summary>
    public string[][] Pays { get; init; } = [];
    /// <summary>What to choose the target for, if the spell has two that do different things, such as Deadshot. Empty otherwise.</summary>
    public string Ask { get; init; } = "";

    /// <summary>The targets lie in a graveyard, a pile nobody could aim into.</summary>
    public bool TargetsGraveyard(DuelView view) => Targets is { Length: > 0 } && GraveyardTargets(view).Length == Targets.Length;
    public CardView[] GraveyardTargets(DuelView view) => [.. view.Opponent.Graveyard.Concat(view.You.Graveyard).Where(c => Targets!.Contains(c.Iid))];

    /// <summary>
    /// Must the player point at something? Not if the only target is the opponent or their spell. A lone
    /// creature still has to be pointed at, because it may well be the player's own.
    /// </summary>
    public bool NeedsAim(DuelView view) => Targets is { Length: > 0 } && !TargetsGraveyard(view)
        && !(Targets.Length == 1 && (Targets[0] == "o" || view.Stack.Any(i => i.Card.Iid == Targets[0])));
}

/// <param name="Type">What answers the question, or forfeit, which is possible at any time.</param>
public sealed record PlayerAction(string Type)
{
    public string? Iid { get; init; }
    public string? Id { get; init; }
    public string? Target { get; init; }
    public int? X { get; init; }
    /// <summary>For play: the player taps the mana for it themselves.</summary>
    public bool Manual { get; init; }
    /// <summary>For play: the player keeps priority afterwards, to add to it before the opponent can.</summary>
    public bool Hold { get; init; }
    /// <summary>For any: the duel stops in every step from now on, even where the player can do nothing.</summary>
    public bool EveryStep { get; init; }
    public string[]? Iids { get; init; }
    /// <summary>What each blocker blocks: one attacker, or more for those in <see cref="Waiting.Several"/>.</summary>
    public Dictionary<string, string[]>? Blocks { get; init; }
    /// <summary>How much damage each creature takes, and the opponent. All of it has to be divided.</summary>
    public Dictionary<string, int>? Shares { get; init; }
}

/// <param name="Winner">Null until the duel is over. Then p, o or draw.</param>
public sealed record DuelView(
    int Turn, string Active, string Phase, string? Winner,
    PlayerView You, OpponentView Opponent, CardView[] Battlefield, StackItem[] Stack)
{
    /// <summary>Who has won. Null while the duel goes on, and after a draw.</summary>
    public string? Victor => Winner is "p" or "o" ? Winner : null;
    /// <summary>Null if nothing is at stake.</summary>
    public AnteView? Ante { get; init; }
    /// <summary>Null unless a castle changes the duel, or Shahrazad has started a game within the game.</summary>
    public DuelRule? Rule { get; init; }

    /// <summary>The cards on view whose text has been changed, which need faces of their own.</summary>
    public IEnumerable<CardView> Reworded => Battlefield
        .Concat(You.Hand).Concat(You.Graveyard).Concat(Opponent.Graveyard).Concat(Stack.Select(i => i.Card))
        .Where(c => c.Reworded is not null);
}

/// <summary>
/// What a duel is played for: the cards each side has staked, which the winner gets, and those that already have
/// a new owner for good, whoever wins.
/// </summary>
public sealed record AnteView(CardView[] Yours, CardView[] Theirs, CardView[] Gained, CardView[] Lost)
{
    /// <param name="won">Null after a draw, when the stakes go back.</param>
    public CardView[] Won(bool? won) => won == true ? [.. Gained, .. Theirs] : Gained;
    public CardView[] Gone(bool? won) => won == false ? [.. Lost, .. Yours] : Lost;
}

/// <param name="Mana">Unspent mana, one letter each.</param>
/// <param name="Top">The top card of the library, while both players see it.</param>
public sealed record PlayerView(int Life, int Library, string Mana, CardView[] Hand, CardView[] Graveyard, CardView? Top = null);

/// <param name="Hand">Iids only. The host learns nothing more about the opponent's hand, except for the cards <paramref name="Shown"/> to both players.</param>
public sealed record OpponentView(string Name, int Life, int Library, string[] Hand, CardView[] Graveyard, CardView[]? Shown = null, CardView? Top = null);

/// <param name="Trigger">What it does, if this ability triggered by itself.</param>
public sealed record StackItem(string Id, CardView Card, string Who, string[] Targets, int? X, bool Ability, string? Trigger);

public sealed record CardView
{
    public required string Iid { get; init; }
    public required string Id { get; init; }
    public required string Name { get; init; }
    public string Type { get; init; } = "";
    public string Subtype { get; init; } = "";
    public string Color { get; init; } = "";
    public string Cost { get; init; } = "";
    public string Text { get; init; } = "";
    /// <summary>The text that a spell or an enchantment has changed, or null while it is as printed.</summary>
    public string? Reworded { get; init; }
    /// <summary>Which painted face is this card's.</summary>
    public string Key => Reworded is null ? Id : $"{Id}~{Reworded}";
    public bool Land { get; init; }
    public bool Creature { get; init; }
    public int Power { get; init; }
    public int Toughness { get; init; }
    public int BasePower { get; init; }
    public int BaseToughness { get; init; }
    /// <summary>As printed, such as 2/2 or */*.</summary>
    public string Strength { get; init; } = "";
    /// <summary>In the graveyard, but the player can still use it there, so it lies beside their hand.</summary>
    public bool BesideHand { get; init; }
    // Set only for cards on the battlefield.
    public string? Controller { get; init; }
    public bool Tapped { get; init; }
    public bool Sick { get; init; }
    public int Damage { get; init; }
    public bool Regenerating { get; init; }
    public bool Attacking { get; init; }
    public string[] Blocking { get; init; } = [];
    /// <summary>What a face-down creature of the player's really is.</summary>
    public CardView? Hidden { get; init; }
    /// <summary>The side of a two-sided card that doesn't show now.</summary>
    public CardView? Other { get; init; }
    /// <summary>Shared by the attackers of one band.</summary>
    public string? Band { get; init; }
    /// <summary>Its side of a Raging River, left or right, until the fight is over.</summary>
    public string? River { get; init; }
    /// <summary>What this Aura enchants.</summary>
    public string? AttachedTo { get; init; }
    public string[] Keywords { get; init; } = [];
    /// <summary>Abilities it has gained for good, in words. Nothing else on the table shows them.</summary>
    public string[] Gained { get; init; } = [];
    public string[] Auras { get; init; } = [];
    /// <summary>The counters on it, in a few words.</summary>
    public string Counters { get; init; } = "";
    /// <summary>What changes it from what is printed, one line each.</summary>
    public string[] Mods { get; init; } = [];

    public bool Flying => Array.IndexOf(Keywords, "FLYING") >= 0;
}

/// <summary>One thing to animate. <see cref="Type"/> says which of the other members are set.</summary>
public sealed record DuelEvent
{
    public required string Type { get; init; }
    public string? Who { get; init; }
    public int Turn { get; init; }
    public string? Phase { get; init; }
    public string? Iid { get; init; }
    public string[] Iids { get; init; } = [];
    public CardView? Card { get; init; }
    public CardView[] Cards { get; init; } = [];
    public string? From { get; init; }
    public StackItem? Item { get; init; }
    /// <summary>Where a resolved card went: bf, gy, exile, hand, lib or gone. Null for an ability.</summary>
    public string? To { get; init; }
    public LeftCard[] Left { get; init; } = [];
    /// <summary>The coins that are flipped together.</summary>
    public Coin[] Coins { get; init; } = [];
    public Dictionary<string, string[]> Blocks { get; init; } = [];
    public string? Source { get; init; }
    public string? Target { get; init; }
    public int Amount { get; init; }
    public bool Combat { get; init; }
    public bool First { get; init; }
    public int Was { get; init; }
    public int Now { get; init; }
    public int Power { get; init; }
    public int Toughness { get; init; }
    public bool Flying { get; init; }
    public bool Up { get; init; }
    public string? Winner { get; init; }
}

public sealed record LeftCard(string Iid, string Who, string To);

/// <summary>A coin that a player flipped. The label says what came up.</summary>
public sealed record Coin(string Who, bool Won, string Label);
