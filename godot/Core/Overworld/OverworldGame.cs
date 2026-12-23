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
    /// <summary>The enemy that just caught the player. Time stops until the host lets it go on.</summary>
    public Enemy? Met { get; init; }
}

public sealed record Journey
{
    public int Width { get; init; }
    public int Height { get; init; }
    /// <summary>Seconds in one slice of time.</summary>
    public double Slice { get; init; }
    public string[][] Terrain { get; init; } = [];
    public Place[] Places { get; init; } = [];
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

/// <summary>One journey, run by <c>src/session/overworld.js</c>.</summary>
public sealed class OverworldGame(string bundle, Action<string, string>? log = null) : IDisposable
{
    private readonly ScriptHost _script = new(bundle, log);

    public async Task<Journey> StartAsync(int seed) =>
        DuelJson.Read<Journey>(await _script.CallAsync<string>("startJourney", DuelJson.Write(new { seed })));

    public async Task<MapView> PassAsync(int slices, WalkInput input) =>
        DuelJson.Read<MapView>(await _script.CallAsync<string>("passTime", slices, DuelJson.Write(input)));

    public void Dispose() => _script.Dispose();
}
