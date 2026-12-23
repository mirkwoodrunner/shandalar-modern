using System;
using System.Collections.Concurrent;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.ClearScript;
using Microsoft.ClearScript.V8;

namespace ShandalarModern.Scripting;

/// <summary>
/// Runs the engine bundle in V8 on a thread of its own. The AI can think for a large part of a
/// second, so no script code may ever run on the thread that draws the game.
/// Calls run one at a time, in the order they were made.
/// </summary>
public sealed class ScriptHost : IDisposable
{
    private readonly BlockingCollection<Action<V8ScriptEngine>> _calls = new();
    private readonly CancellationTokenSource _closing = new();
    private readonly TaskCompletionSource _ready = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly Thread _thread;
    private V8ScriptEngine? _engine;

    /// <param name="log">Receives the engine's console output as (level, text), on the script thread.</param>
    public ScriptHost(string bundle, Action<string, string>? log = null)
    {
        _thread = new Thread(() => Run(bundle, log)) { IsBackground = true, Name = "Rules engine" };
        _thread.Start();
    }

    /// <summary>Completes once the bundle has loaded, or fails with the reason it didn't.</summary>
    public Task Ready => _ready.Task;

    /// <summary>Calls a function on the bundle's global <c>Shandalar</c> object.</summary>
    public Task<T> CallAsync<T>(string function, params object[] args)
    {
        var result = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        void Call(V8ScriptEngine engine)
        {
            if (_closing.IsCancellationRequested) { result.TrySetCanceled(); return; }
            try
            {
                var api = (ScriptObject)engine.Global["Shandalar"];
                result.TrySetResult((T)api.InvokeMethod(function, args));
            }
            catch (ScriptInterruptedException) { result.TrySetCanceled(); }
            catch (ScriptEngineException e) { result.TrySetException(new EngineScriptException(function, e)); }
            catch (Exception e) { result.TrySetException(e); }
        }

        try { _calls.Add(Call); }
        catch (InvalidOperationException) { throw new ObjectDisposedException(nameof(ScriptHost)); }
        return result.Task;
    }

    /// <summary>Stops the engine, even in the middle of an AI turn. Unfinished calls are cancelled.</summary>
    public void Dispose()
    {
        if (_closing.IsCancellationRequested) return;
        _closing.Cancel();
        _calls.CompleteAdding();
        // An interrupt only stops script that is already running, so repeat it until the thread ends.
        while (!_thread.Join(TimeSpan.FromMilliseconds(20)))
        {
            try { _engine?.Interrupt(); }
            catch (ObjectDisposedException) { }
        }
    }

    private void Run(string bundle, Action<string, string>? log)
    {
        try
        {
            using var engine = new V8ScriptEngine();
            engine.AddHostObject("hostLog", new Action<string, string>((level, text) => log?.Invoke(level, text)));
            engine.Execute("console", """
                globalThis.console = Object.fromEntries(['log', 'info', 'warn', 'error'].map(
                  level => [level, (...parts) => hostLog(level, parts.map(String).join(' '))]));
                """);
            engine.Execute("engine.bundle.js", bundle);
            _engine = engine;
            _ready.TrySetResult();
            foreach (var call in _calls.GetConsumingEnumerable()) call(engine);
        }
        catch (Exception e)
        {
            _ready.TrySetException(e);
            // Never leave a caller waiting on an engine that didn't start.
            _calls.CompleteAdding();
            foreach (var call in _calls.GetConsumingEnumerable()) call(null!);
        }
        finally { _engine = null; }
    }
}

/// <summary>An error thrown inside the JavaScript engine, with the script's own stack trace.</summary>
public sealed class EngineScriptException(string function, ScriptEngineException inner)
    : Exception($"{function}: {inner.ErrorDetails ?? inner.Message}", inner);
