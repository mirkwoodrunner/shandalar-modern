using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using ShandalarModern.Duel;
using ShandalarModern.Scripting;

namespace ShandalarModern.Overworld;

/// <summary>A traveller on the map. Positions are in tiles, and (Dx, Dy) is the way they face.</summary>
public record Traveller
{
    public double X { get; init; }
    public double Y { get; init; }
    public double Dx { get; init; }
    public double Dy { get; init; }
    public bool Moving { get; init; }
}

/// <param name="Color">W, U, B, R or G, the color of the deck it plays.</param>
public sealed record Enemy(int Id, string Name, string Color) : Traveller;

/// <param name="Kind">TOWN, CASTLE, RUIN or DUNGEON.</param>
/// <param name="Held">The color of the mage who controls this town.</param>
/// <param name="Done">Nothing is left to do here.</param>
public sealed record Place(int X, int Y, string Kind, string Name, string? Color, string? Held = null, bool Done = false);

public sealed record Spot(double X, double Y);

/// <summary>The journey at one moment.</summary>
public sealed record MapView
{
    public double Time { get; init; }
    public required Traveller Player { get; init; }
    public Enemy[] Enemies { get; init; } = [];
    /// <summary>Tiles that came into view since the last one, as y * width + x.</summary>
    public int[] Opened { get; init; } = [];
    public string Ground { get; init; } = "";
    public Place? Place { get; init; }
    public Spot? Goal { get; init; }
    /// <summary>The enemy that just caught the player.</summary>
    public Enemy? Met { get; init; }
    public required You You { get; init; }
    /// <summary>What happened since the last view, to tell the player.</summary>
    public News[] News { get; init; } = [];
    /// <summary>Places that just turned up on the map, or changed.</summary>
    public Place[] Found { get; init; } = [];
    /// <summary>A question for the player. Time stands still until it is answered.</summary>
    public MapWindow? Window { get; init; }
    /// <summary>A duel to be played now. Time stands still until its result is in.</summary>
    public DuelSetup? Duel { get; init; }
    /// <summary>What the player has promised to do, if anything.</summary>
    public string? Task { get; init; }
    /// <summary>The place that Task leads to, if it leads to one the player knows.</summary>
    public Place? Target { get; init; }
    public Mage[] Mages { get; init; } = [];
    /// <summary>A mage with this many towns wins.</summary>
    public int Threshold { get; init; }
    public Attack[] Attacks { get; init; } = [];
    /// <summary>Windows the player can open now.</summary>
    public MenuEntry[] Menu { get; init; } = [];
    /// <summary>The dungeon the player is in, if any. Everybody's position is in there then, not on the land.</summary>
    public DungeonView? Dungeon { get; init; }
    /// <summary>The land of this act and its paths, if this is an Ascent.</summary>
    public ActView? Act { get; init; }
    /// <summary>won or lost, once the campaign has ended.</summary>
    public string? Over { get; init; }
    /// <summary>The card set it is played with (src/data/cardSets.js).</summary>
    public string Cards { get; init; } = "CLASSIC";
    /// <summary>The ids of the relics the player carries.</summary>
    public string[] Relics { get; init; } = [];
    /// <summary>What the campaign was worth, once it has ended.</summary>
    public int? Score { get; init; }
}

/// <param name="Id">Different for each dungeon, and for the same one after leaving it.</param>
/// <param name="Rows">What the player has seen: a dot is floor, # is wall, and a space is unknown.</param>
/// <param name="Foes">How many enemies are left, seen or not.</param>
public sealed record DungeonView(int Id, string Name, string[] Rows, int Foes, DungeonThing[] Things);

/// <param name="Level">The ascension level, from 0.</param>
/// <param name="Number">Which act it is, from 0.</param>
/// <param name="Color">Whose land it is.</param>
/// <param name="At">The id of the stop the player is at.</param>
public sealed record ActView(int Level, int Number, string Color, int Width, int Height, string[][] Terrain, int At, ActStop[] Stops);

/// <param name="Kind">shore, fight, lair, shop, event, camp, treasure or castle.</param>
/// <param name="Next">The ids of the stops its paths lead to.</param>
/// <param name="Foe">Who waits there, or null.</param>
/// <param name="About">What is known about them: their deck and their life. Null once they are beaten.</param>
/// <param name="Open">The player can go there now.</param>
public sealed record ActStop(int Id, int X, int Y, string Kind, int[] Next, string Name, string? Foe, string? About, bool Done, bool Open);

/// <param name="Kind">ENTRANCE, EXIT or CHEST.</param>
/// <param name="Open">The chest is empty.</param>
public sealed record DungeonThing(int Id, int X, int Y, string Kind, bool Open);

/// <param name="Links">How many towns they control.</param>
public sealed record Mage(string Color, string Name, int Links, bool Defeated);

/// <summary>A mage's minion on its way to a town, there in Left seconds.</summary>
public sealed record Attack(int Id, string Color, string Minion, string Town, int X, int Y, double Left);

/// <param name="Tucked">Only in the menu, without a button on the map.</param>
public sealed record MenuEntry(string Id, string Label, bool Tucked = false);

/// <param name="Deck">How many cards are in the deck, and Binder in the collection beside it.</param>
/// <param name="Name">Empty if the player has given none.</param>
public sealed record You(string Color, int Life, int MaxLife, int Gold, int Gems, int RedAmulets, int Deck, int Binder, string Name = "", int? Rations = null, Dictionary<string, int>? Amulets = null);

/// <param name="Tone">info, good or bad.</param>
public sealed record News(string Text, string Tone);

/// <summary>A window over the map. The answer is the Id of a choice or a card.</summary>
public sealed record MapWindow
{
    public required string Kind { get; init; }
    public required string Title { get; init; }
    public string? Color { get; init; }
    public string[] Lines { get; init; } = [];
    public WindowCard[] Cards { get; init; } = [];
    /// <summary>How many different cards to show at once, if there can be too many. The player searches for the others.</summary>
    public int? Most { get; init; }
    /// <summary>A list to read, which can be long.</summary>
    public WindowRow[] Rows { get; init; } = [];
    public WindowChoice[] Choices { get; init; } = [];
    /// <summary>The town this happens in, for windows in towns.</summary>
    public TownView? Town { get; init; }
}

/// <param name="Land">PLAINS, FOREST, SWAMP, MOUNTAIN or ISLAND.</param>
/// <param name="Held">The color of the mage who controls it.</param>
/// <param name="Keeper">Who the player is talking to in this window, if anybody.</param>
/// <param name="Event">What is going on there: market, feast, or nothing.</param>
/// <param name="Guest">The name of a guest at the inn, if the player talks to them instead of the keeper.</param>
public sealed record TownView(string Name, string Land, string? Held = null, Keeper? Keeper = null, string? Event = null, string? Guest = null);

/// <param name="Service">Whose building it is: shop, inn, sage, market, gems or guild.</param>
/// <param name="Who">A name and a trade.</param>
public sealed record Keeper(string Service, string Who, string Says);

/// <param name="Card">The card's id in the card database.</param>
/// <param name="Off">Shown, but not to be had right now.</param>
/// <param name="Group">Cards of one group follow each other, under this heading.</param>
/// <param name="About">Set in a window whose cards can be searched and sorted.</param>
/// <param name="Fixed">Only there to be looked at. It is no answer.</param>
public sealed record WindowCard(string Id, string Card, string? Label = null, bool Off = false, int Copies = 1, string? Group = null, CardAbout? About = null, bool Fixed = false);

/// <param name="Note">A few words at the end of the line.</param>
/// <param name="Tone">good, bad, info, or null.</param>
public sealed record WindowRow(string Text, string Note = "", string? Tone = null);

/// <param name="Colors">Letters from WUBRG, or C for none.</param>
/// <param name="Kind">creature, artifact, enchantment, instant, sorcery or land.</param>
/// <param name="Text">Its type and what it does.</param>
/// <param name="Pile">deck or collection, or null in a window with only one of them.</param>
public sealed record CardAbout(string Name, string Colors, string Kind, int Cost, string Text, string? Pile = null);

/// <param name="Tone">fight, leave, or null.</param>
/// <param name="Keeper">Who does this for the player, in a town.</param>
/// <param name="Color">The color of a deck, empty for none. A window with these shows one color at a time.</param>
public sealed record WindowChoice(string Id, string Label, bool Off = false, string? Tone = null, Keeper? Keeper = null, string? Color = null);

/// <param name="Won">Null after a draw, or if the duel broke down. It then counts for nothing.</param>
public sealed record DuelResult(bool? Won, int? Life, AnteResult? Ante = null);

/// <summary>What was at stake, as card ids. What becomes of it is decided in src/session/campaign.js.</summary>
public sealed record AnteResult(string[] Yours, string[] Theirs, string[] Gained, string[] Lost)
{
    public static AnteResult? Of(AnteView? ante)
    {
        static string[] Ids(CardView[] cards) => [.. cards.Select(c => c.Id)];
        return ante is null ? null : new(Ids(ante.Yours), Ids(ante.Theirs), Ids(ante.Gained), Ids(ante.Lost));
    }
}

public sealed record Journey
{
    public int Width { get; init; }
    public int Height { get; init; }
    /// <summary>Seconds in one slice of time.</summary>
    public double Slice { get; init; }
    public string[][] Terrain { get; init; } = [];
    public Place[] Places { get; init; } = [];
    /// <summary>The tiles with a road, as y * Width + x.</summary>
    public int[] Roads { get; init; } = [];
    /// <summary>The cards in the player's first deck.</summary>
    public string[] Deck { get; init; } = [];
    public required MapView View { get; init; }
}

/// <summary>Steering (Dx, Dy), or a spot to walk to (X, Y). All null means carry on.</summary>
public sealed record WalkInput
{
    public double? Dx { get; init; }
    public double? Dy { get; init; }
    public double? X { get; init; }
    public double? Y { get; init; }
}

/// <param name="Color">The player's magic: W, U, B, R or G.</param>
/// <param name="Difficulty">APPRENTICE, MAGICIAN, SORCERER or WIZARD. An Ascent has levels instead.</param>
/// <param name="Ante">Duels are played for cards, until the player changes that.</param>
/// <param name="Relics">The ids of relics from earlier campaigns that come along.</param>
/// <param name="Best">The best score so far, for the end to compare with.</param>
/// <param name="Name">What the player is called.</param>
/// <param name="Mode">ascent for an Ascent, which knows no ante, relics or best score. Null for a campaign.</param>
/// <param name="Cards">The card set (src/data/cardSets.js), which brings its rules. Null for Classic.</param>
/// <param name="Level">The ascension level, from 0 to 20.</param>
/// <param name="Land">How large a campaign's land is: LARGE, or SMALL as the web game's.</param>
public sealed record JourneySetup(int Seed, string Color = "R", string Difficulty = "APPRENTICE", bool Ante = false, string[]? Relics = null, int Best = 0, string Name = "", string? Mode = null, string? Cards = null, int Level = 0, string Land = "LARGE");

/// <summary>One journey, run by <c>src/session/campaign.js</c> or <c>ascent.js</c>.</summary>
public sealed class OverworldGame(string bundle, Action<string, string>? log = null) : IDisposable
{
    private readonly ScriptHost _script = new(bundle, log);

    public async Task<Journey> StartAsync(JourneySetup setup) =>
        DuelJson.Read<Journey>(await _script.CallAsync<string>("startJourney", DuelJson.Write(setup)));

    /// <summary>Everything about the campaign at this moment, as text for a file.</summary>
    public Task<string> SaveAsync() => _script.CallAsync<string>("saveJourney");

    /// <summary>Goes on with a saved campaign. Fails if the text is damaged or from a version this one can't read.</summary>
    public async Task<Journey> ResumeAsync(string saved) =>
        DuelJson.Read<Journey>(await _script.CallAsync<string>("resumeJourney", saved));

    public Task<MapView> PassAsync(int slices, WalkInput input) => Call("passTime", slices, DuelJson.Write(input));
    /// <summary>Goes to a stop of an Ascent.</summary>
    public Task<MapView> TravelAsync(int stop) => Call("travel", stop);
    public Task<MapView> ChooseAsync(string id) => Call("choose", id);
    /// <summary>Opens one of the windows in the view's menu.</summary>
    public Task<MapView> OpenAsync(string id) => Call("openPage", id);
    public Task<MapView> FinishDuelAsync(DuelResult result) => Call("finishDuel", DuelJson.Write(result));

    /// <summary>One entry for each different card among these ids.</summary>
    public async Task<CardView[]> FacesAsync(params string[] cards) =>
        DuelJson.Read<CardView[]>(await _script.CallAsync<string>("deckFaces", DuelJson.Write(cards)));

    private async Task<MapView> Call(string function, params object[] args) =>
        DuelJson.Read<MapView>(await _script.CallAsync<string>(function, args));

    public void Dispose() => _script.Dispose();
}
