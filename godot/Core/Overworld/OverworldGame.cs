using System;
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
public sealed record Place(int X, int Y, string Kind, string Name, string? Color);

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
}

/// <param name="Deck">How many cards are in the deck, and Binder in the collection beside it.</param>
public sealed record You(string Color, int Life, int MaxLife, int Gold, int Gems, int RedAmulets, int Deck, int Binder);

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
    public WindowChoice[] Choices { get; init; } = [];
}

/// <param name="Card">The card's id in the card database.</param>
/// <param name="Off">Shown, but not to be had right now.</param>
public sealed record WindowCard(string Id, string Card, string? Label = null, bool Off = false);

/// <param name="Tone">fight, leave, or null.</param>
public sealed record WindowChoice(string Id, string Label, bool Off = false, string? Tone = null);

/// <param name="Won">Null if the duel broke down, which then counts for nothing.</param>
public sealed record DuelResult(bool? Won, int? Life);

public sealed record Journey
{
    public int Width { get; init; }
    public int Height { get; init; }
    /// <summary>Seconds in one slice of time.</summary>
    public double Slice { get; init; }
    public string[][] Terrain { get; init; } = [];
    public Place[] Places { get; init; } = [];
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
/// <param name="Difficulty">APPRENTICE, MAGICIAN, SORCERER or WIZARD.</param>
public sealed record JourneySetup(int Seed, string Color = "R", string Difficulty = "APPRENTICE");

/// <summary>One journey, run by <c>src/session/campaign.js</c>.</summary>
public sealed class OverworldGame(string bundle, Action<string, string>? log = null) : IDisposable
{
    private readonly ScriptHost _script = new(bundle, log);

    public async Task<Journey> StartAsync(JourneySetup setup) =>
        DuelJson.Read<Journey>(await _script.CallAsync<string>("startJourney", DuelJson.Write(setup)));

    public Task<MapView> PassAsync(int slices, WalkInput input) => Call("passTime", slices, DuelJson.Write(input));
    public Task<MapView> ChooseAsync(string id) => Call("choose", id);
    public Task<MapView> FinishDuelAsync(DuelResult result) => Call("finishDuel", DuelJson.Write(result));

    /// <summary>One entry for each different card among these ids.</summary>
    public async Task<CardView[]> FacesAsync(params string[] cards) =>
        DuelJson.Read<CardView[]>(await _script.CallAsync<string>("deckFaces", DuelJson.Write(cards)));

    private async Task<MapView> Call(string function, params object[] args) =>
        DuelJson.Read<MapView>(await _script.CallAsync<string>(function, args));

    public void Dispose() => _script.Dispose();
}
