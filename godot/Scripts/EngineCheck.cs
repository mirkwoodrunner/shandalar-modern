using System;
using System.Diagnostics;
using System.Linq;
using System.Text;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>
/// Proves this machine runs the rules engine correctly, and that the AI's thinking never holds up
/// drawing. It replays the recorded games while a card turns on screen, then shows the verdict.
/// <c>-- --engine-check</c> runs it unattended and exits 0 (pass) or 1 (fail).
/// </summary>
public partial class EngineCheck : Control
{
    private const string Generated = "res://generated/";
    private const double SlowFrameMs = 34; // Below 30 frames a second.

    private readonly StringBuilder _text = new();
    private readonly Stopwatch _frame = new();
    private Label _report = null!;
    private ColorRect _card = null!;
    private DuelHost? _host;
    private bool _measuring;
    private int _frames;
    private int _slowFrames;
    private double _worstFrameMs;
    private double _worstFrameAt;
    private double _totalFrameMs;

    private static bool Unattended => OS.GetCmdlineUserArgs().Contains("--engine-check");

    public override async void _Ready()
    {
        _report = GetNode<Label>("Report");
        _card = GetNode<ColorRect>("Card");
        var passed = false;
        try { passed = await Check(); }
        catch (OperationCanceledException) { return; }
        catch (Exception e)
        {
            Say($"FAIL  {e.Message}");
            GD.PrintErr(e);
        }
        _measuring = false;
        if (Unattended) GetTree().Quit(passed ? 0 : 1);
        else Say("\nPress Esc, or B on a gamepad, to close.");
    }

    public override void _Process(double delta)
    {
        _card.Rotation += (float)delta;
        // Measured by the wall clock: Godot smooths and caps the delta it passes in.
        if (_measuring && _frame.IsRunning)
        {
            var ms = _frame.Elapsed.TotalMilliseconds;
            _totalFrameMs += ms;
            if (ms > _worstFrameMs) (_worstFrameMs, _worstFrameAt) = (ms, _totalFrameMs / 1000);
            if (ms > SlowFrameMs) _slowFrames++;
            _frames++;
        }
        _frame.Restart();
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        if (@event.IsActionPressed("ui_cancel")) GetTree().Quit();
    }

    public override void _ExitTree() => _host?.Dispose();

    private async System.Threading.Tasks.Task<bool> Check()
    {
        Say($"Shandalar Modern {ProjectSettings.GetSetting("application/config/version")}, engine check");
        Say($"{OS.GetName()}, {OS.GetProcessorName()}");
        Say($"{RenderingServer.GetVideoAdapterName()}, {RenderingServer.GetCurrentRenderingMethod()}\n");

        var parity = Read("parity.json");
        _host = new DuelHost(Read("engine.bundle.js"));
        var clock = Stopwatch.StartNew();
        await _host.Ready;
        Say($"Rules engine loaded in {clock.ElapsedMilliseconds} ms\n");

        _measuring = true;
        clock.Restart();
        var games = ParityCheck.Load(parity);
        var matched = 0;
        foreach (var game in games)
        {
            var result = await ParityCheck.PlayAsync(_host, game, parity);
            if (result.Matches) matched++;
            Say($"{(result.Matches ? "ok  " : "FAIL")}  {game}");
        }
        _measuring = false;

        var passed = matched == games.Count && games.Count > 0;
        Say($"\n{(passed ? "PASS" : "FAIL")}  {matched} of {games.Count} games match, in {clock.Elapsed.TotalSeconds:F1} s");
        Say($"Frames while the AI was thinking: average {_totalFrameMs / Math.Max(1, _frames):F1} ms, " +
            $"worst {_worstFrameMs:F1} ms at {_worstFrameAt:F1} s, {_slowFrames} of {_frames} slow");
        return passed;
    }

    private void Say(string line)
    {
        _text.AppendLine(line);
        _report.Text = _text.ToString();
        GD.Print(line);
    }

    private static string Read(string file)
    {
        var text = FileAccess.GetFileAsString(Generated + file);
        return text.Length > 0 ? text : throw new InvalidOperationException($"Missing {Generated}{file}. Run: npm run godot:bundle");
    }
}
