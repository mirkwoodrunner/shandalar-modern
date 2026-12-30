using System;
using System.Text.Json;
using System.Threading.Tasks;
using ShandalarModern.Scripting;

namespace ShandalarModern.Duel;

/// <summary>What a duel starts from. Null values fall back to the engine's own defaults.</summary>
public sealed record DuelSetup
{
    public required int Seed { get; init; }
    public required string Opponent { get; init; }
    /// <summary>Who the opponent is, by name. Changes nothing but the look.</summary>
    public string? Foe { get; init; }
    public string[]? PlayerDeck { get; init; }
    public string? PlayerArchetype { get; init; }
    public string? Ruleset { get; init; }
    public int? Life { get; init; }
    public int? OpponentLife { get; init; }
    public string[]? BinderIds { get; init; }
    /// <summary>Extra cards in the player's opening hand.</summary>
    public int HandBonus { get; init; }
    /// <summary>Card ids the player starts with, on top of the deck. For the sandbox.</summary>
    public string[]? Hand { get; init; }
    /// <summary>The same for the opponent.</summary>
    public string[]? FoeHand { get; init; }
    /// <summary>The rule a castle adds, handed through from the campaign.</summary>
    public JsonElement? CastleMod { get; init; }
    /// <summary>The id of the rule that a dungeon adds, handed through from the campaign.</summary>
    public string? DungeonMod { get; init; }
    public bool Ante { get; init; }
    public int? AiIterations { get; init; }
    /// <summary>The land it is fought on, or CASTLE or DUNGEON. Changes nothing but the look.</summary>
    public string? Field { get; init; }
    /// <summary>Whose castle that is, by the color of the mage.</summary>
    public string? FieldColor { get; init; }
}

/// <summary>
/// One duel, run by the JavaScript engine. DuelCore stays the only thing that changes game state:
/// this class sends it actions and hands back the state it returns, as JSON.
/// </summary>
public sealed class DuelHost(string bundle, Action<string, string>? log = null) : IDisposable
{
    private readonly ScriptHost _script = new(bundle, log);

    public Task Ready => _script.Ready;

    public Task<string> StartAsync(DuelSetup setup) =>
        _script.CallAsync<string>("start", DuelJson.Write(setup));

    /// <param name="action">A DuelCore GameAction, for example <c>new { type = "ADVANCE_PHASE" }</c>.</param>
    public Task<string> DispatchAsync(object action) =>
        _script.CallAsync<string>("dispatch", DuelJson.Write(action));

    /// <summary>The AI's plan as a JSON array of actions. Dispatch them one at a time to animate each.</summary>
    public Task<string> PlanAiAsync() => _script.CallAsync<string>("planAi");

    public Task<string> StateAsync() => _script.CallAsync<string>("state");
    public Task<string> FingerprintAsync() => _script.CallAsync<string>("fingerprint");
    public Task<bool> IsOverAsync() => _script.CallAsync<bool>("isOver");

    internal Task<bool> ParityStepAsync() => _script.CallAsync<bool>("parityStep");

    public void Dispose() => _script.Dispose();
}
