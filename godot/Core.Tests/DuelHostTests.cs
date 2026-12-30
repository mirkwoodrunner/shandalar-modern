using System;
using System.Collections.Generic;
using System.IO;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using NUnit.Framework;
using ShandalarModern.Duel;
using ShandalarModern.Scripting;

[assembly: Parallelizable(ParallelScope.All)]
[assembly: LevelOfParallelism(4)]

namespace ShandalarModern.Tests;

public static class Generated
{
    private static string Read(string file) => File.ReadAllText(Path.Combine(AppContext.BaseDirectory, file));
    public static readonly string Bundle = Read("engine.bundle.js");
    public static readonly string Parity = Read("parity.json");
}

public class ParityTests
{
    public static IReadOnlyList<ParityGame> Games => ParityCheck.Load(Generated.Parity);

    [TestCaseSource(nameof(Games))]
    public async Task Plays_to_the_same_final_state_as_Node(ParityGame game)
    {
        using var host = new DuelHost(Generated.Bundle);
        var result = await ParityCheck.PlayAsync(host, game, Generated.Parity);
        Assert.AreEqual((game.Steps, game.Over, game.Fingerprint), (result.Steps, result.Over, result.Fingerprint));
    }

    [Test]
    public void Covers_every_AI_deck() => Assert.AreEqual(66, Games.Count); // 64 of Classic, and two of Spectral Chaos
}

public class DuelHostTests
{
    private static readonly DuelSetup Setup = new() { Seed = 7, PlayerArchetype = "GREEN_STOMPY", Opponent = "WHITE_WEENIE" };

    [Test]
    public async Task Setup_reaches_the_engine()
    {
        using var host = new DuelHost(Generated.Bundle);
        using var state = JsonDocument.Parse(await host.StartAsync(Setup with { Life = 13, OpponentLife = 9, Ante = true }));
        Assert.AreEqual(13, state.RootElement.GetProperty("p").GetProperty("life").GetInt32());
        Assert.AreEqual(9, state.RootElement.GetProperty("o").GetProperty("life").GetInt32());
        Assert.AreEqual(JsonValueKind.Object, state.RootElement.GetProperty("anteP").ValueKind);
    }

    [Test]
    public async Task Dispatch_returns_the_new_state()
    {
        using var host = new DuelHost(Generated.Bundle);
        var opening = await host.StartAsync(Setup);
        var next = await host.DispatchAsync(new { type = "ADVANCE_PHASE" });
        Assert.AreNotEqual(opening, next);
        Assert.AreEqual(next, await host.StateAsync());
    }

    [Test]
    public async Task A_script_error_reaches_the_caller_and_the_host_keeps_working()
    {
        using var host = new DuelHost(Generated.Bundle);
        var error = Assert.ThrowsAsync<EngineScriptException>(() => host.StartAsync(Setup with { Opponent = "NOPE" }));
        StringAssert.Contains("Unknown opponent: NOPE", error!.Message);
        await host.StartAsync(Setup);
        Assert.IsFalse(await host.IsOverAsync());
    }

    [Test]
    public async Task Console_output_reaches_the_log()
    {
        var lines = new List<string>();
        using var host = new DuelHost(Generated.Bundle, (level, text) => { lock (lines) lines.Add($"{level}: {text}"); });
        await host.StartAsync(Setup);
        await host.DispatchAsync(new { type = "OPEN_PRIORITY_WINDOW" });
        await host.DispatchAsync(new { type = "ADVANCE_PHASE" });
        lock (lines) CollectionAssert.Contains(lines, "warn: [DuelCore] ADVANCE_PHASE blocked: priority window open");
    }

    [Test]
    public void A_broken_bundle_fails_instead_of_hanging()
    {
        using var host = new DuelHost("this is not javascript");
        Assert.CatchAsync(() => host.Ready.WaitAsync(TimeSpan.FromSeconds(10)));
        Assert.Catch(() => host.StartAsync(Setup).WaitAsync(TimeSpan.FromSeconds(10)).GetAwaiter().GetResult());
    }

    [Test]
    public async Task Script_runs_off_the_calling_thread_and_can_be_stopped_mid_thought()
    {
        const string endless = "globalThis.Shandalar = { planAi() { hostLog('info', 'started'); for (;;) {} } };";
        var started = new ManualResetEventSlim();
        var host = new DuelHost(endless, (_, _) => started.Set());
        var thinking = host.PlanAiAsync();
        Assert.IsTrue(started.Wait(TimeSpan.FromSeconds(10)));
        Assert.IsFalse(thinking.IsCompleted);

        await Task.Run(host.Dispose).WaitAsync(TimeSpan.FromSeconds(10));
        Assert.CatchAsync<OperationCanceledException>(() => thinking);
        Assert.Throws<ObjectDisposedException>(() => host.PlanAiAsync());
    }
}
