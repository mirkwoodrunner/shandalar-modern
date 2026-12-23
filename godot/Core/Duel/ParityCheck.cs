using System;
using System.Collections.Generic;
using System.Text.Json;
using System.Threading.Tasks;

namespace ShandalarModern.Duel;

/// <summary>A seeded game and the result Node recorded for it (generated/parity.json).</summary>
public sealed record ParityGame(int Seed, string PlayerArchetype, string Opponent, int Steps, bool Over, string Fingerprint)
{
    public override string ToString() => $"{PlayerArchetype} vs {Opponent}";
}

public sealed record ParityResult(ParityGame Game, int Steps, bool Over, string Fingerprint)
{
    public bool Matches => (Steps, Over, Fingerprint) == (Game.Steps, Game.Over, Game.Fingerprint);
}

/// <summary>Replays the recorded games here and compares the final game states with Node's.</summary>
public static class ParityCheck
{
    private sealed record Recording(int MaxSteps, ParityGame[] Games);

    public static IReadOnlyList<ParityGame> Load(string json) => Parse(json).Games;

    public static async Task<ParityResult> PlayAsync(DuelHost host, ParityGame game, string json)
    {
        var maxSteps = Parse(json).MaxSteps;
        await host.StartAsync(new DuelSetup
        {
            Seed = game.Seed, PlayerArchetype = game.PlayerArchetype, Opponent = game.Opponent,
        }).ConfigureAwait(false);

        var steps = 0;
        var over = false;
        while (!over && steps < maxSteps)
        {
            over = await host.ParityStepAsync().ConfigureAwait(false);
            steps++;
        }
        return new ParityResult(game, steps, over, await host.FingerprintAsync().ConfigureAwait(false));
    }

    private static Recording Parse(string json) =>
        JsonSerializer.Deserialize<Recording>(json, JsonSerializerOptions.Web)
        ?? throw new FormatException("parity.json is empty.");
}
