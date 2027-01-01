using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Godot;

namespace ShandalarModern;

/// <summary>
/// Everything the player hears. Like the effects, what happens all the time is quiet and only big moments are loud.
/// Nothing ever waits for a sound. Without this node, as in the engine check, all calls do nothing.
/// The files are made by tools/sounds/make.py, all equally loud, so the levels here are the only ones.
/// </summary>
public partial class Sounds : Node
{
    /// <summary>The steps of both volumes, quietest first, and how loud each is in dB.</summary>
    public static readonly (string Name, float Level)[] Volumes = [("Off", -80), ("Low", -15), ("Medium", -7), ("High", 0)];

    private const string Effects = "Sound", Tunes = "Music";
    private const int Voices = 16;
    private const float MusicLevel = -9;
    /// <summary>The same sound again within so many seconds is one with the first. Ten cards at once are not ten sounds.</summary>
    private const double Together = 0.12;

    /// <summary>How loud each effect is, in dB.</summary>
    private static readonly Dictionary<string, float> Levels = new()
    {
        // Barely there
        ["point"] = -24, ["tap"] = -20, ["untap"] = -20, ["draw"] = -17, ["place"] = -14,
        ["step_grass"] = -25, ["step_stone"] = -25, ["step_mud"] = -24, ["step_cave"] = -23,
        // Soft
        ["ability"] = -15, ["cast_W"] = -11, ["cast_U"] = -11, ["cast_B"] = -10, ["cast_R"] = -11, ["cast_G"] = -11, ["cast_M"] = -11, ["cast_A"] = -12, ["spell"] = -12,
        ["press"] = -19, ["open"] = -16, ["cards"] = -14, ["door"] = -14, ["stall"] = -15, ["shop"] = -14, ["town"] = -15, ["coins"] = -13, ["gem"] = -13, ["good"] = -14, ["bad"] = -12,
        ["rest"] = -13, ["chest"] = -10, ["stones"] = -12, ["sail"] = -10,
        ["enter"] = -10, ["attack"] = -11, ["block"] = -11, ["hit"] = -8, ["die"] = -11, ["counter"] = -8, ["heal"] = -11, ["steal"] = -9, ["bolt"] = -7, ["flip"] = -13, ["coin"] = -11,
        // The world wants something
        ["alarm"] = -7, ["gate"] = -7, ["siege"] = -7, ["freed"] = -5,
        // In full
        ["hit_big"] = -2, ["arrive"] = -2, ["fireball"] = 0, ["quake"] = 0, ["wrath"] = 0, ["angel"] = -1, ["dragon"] = 0, ["break"] = 0,
    };

    /// <summary>How loud the surroundings are, in dB. Whoever listens for them can hear them.</summary>
    private static readonly Dictionary<string, float> Airs = new()
    {
        ["plains"] = -14, ["forest"] = -15, ["swamp"] = -18, ["mountain"] = -13, ["sea"] = -14, ["night"] = -17, ["cave"] = -12,
    };

    private static readonly Dictionary<string, AudioStream[]> Files = [];
    private static readonly Dictionary<string, AudioStream> Music = [];
    private static Sounds? _only;

    private readonly AudioStreamPlayer[] _voices = new AudioStreamPlayer[Voices];
    private readonly Dictionary<string, (double At, int Which)> _last = [];
    private AudioStreamPlayer _music = null!;
    private Tween? _fading;
    private readonly AudioStreamPlayer[] _airs = new AudioStreamPlayer[2];
    private string? _air, _wanted;
    private double _since;
    private Tween? _turning;
    private double _now;

    /// <summary>Plays no effects, for when they are only tried out of sight.</summary>
    public static bool Hushed { get; set; }

    /// <summary>What was played so far, for the checks.</summary>
    public static SortedSet<string> Heard { get; } = [];

    public override void _Ready()
    {
        foreach (var bus in new[] { Effects, Tunes })
        {
            AudioServer.AddBus();
            AudioServer.SetBusName(AudioServer.BusCount - 1, bus);
        }
        for (var i = 0; i < Voices; i++) AddChild(_voices[i] = new() { Bus = Effects });
        for (var i = 0; i < 2; i++) AddChild(_airs[i] = new() { Bus = Effects });
        AddChild(_music = new() { Bus = Tunes });
        AddChild(_score);
        _only = this;
        Tune();
        // All at once: when an update is in place, no sound can be loaded any more, not even that of a button.
        Prepare();
        GetTree().NodeAdded += Listen;
        GetViewport().GuiFocusChanged += Move;
    }

    /// <summary>Every button in the game makes the same small sound.</summary>
    private static void Listen(Node node)
    {
        if (node is not BaseButton button || button.HasMeta("heard")) return;
        // It may be taken off the screen and put back.
        button.SetMeta("heard", true);
        button.Pressed += Press;
    }

    private static void Press() => Play("press");

    /// <summary>The player moves from button to button. Where the game itself puts them stays quiet.</summary>
    private static void Move(Control to)
    {
        if (new[] { "ui_left", "ui_right", "ui_up", "ui_down" }.Any(way => Input.IsActionPressed(way))) Play("point");
    }

    // In seconds for the ear, also when the duel runs faster.
    public override void _Process(double delta)
    {
        _now += delta / Engine.TimeScale;
        PlayScore(delta / Engine.TimeScale);
    }

    public override void _ExitTree()
    {
        GetTree().NodeAdded -= Listen;
        GetViewport().GuiFocusChanged -= Move;
        _only = null;
    }

    /// <summary>Silent while the player does something else.</summary>
    public override void _Notification(int what)
    {
        if (what == NotificationApplicationFocusOut) AudioServer.SetBusMute(0, true);
        if (what == NotificationApplicationFocusIn) AudioServer.SetBusMute(0, false);
    }

    /// <summary>Takes over the volumes from the settings.</summary>
    public static void Tune()
    {
        if (_only is null) return;
        foreach (var (name, volume) in new[] { (Effects, GameSettings.SoundVolume), (Tunes, GameSettings.MusicVolume) })
        {
            var bus = AudioServer.GetBusIndex(name);
            AudioServer.SetBusVolumeDb(bus, Volumes[volume].Level);
            AudioServer.SetBusMute(bus, volume == 0);
        }
    }

    /// <summary>Loads all effects, so that none is late the first time. Returns the names of those without a file.</summary>
    public static string[] Prepare() => [.. Levels.Keys.Where(name => FilesOf(name).Length == 0), .. Airs.Keys.Select(a => $"air_{a}").Where(a => !File.Exists(Path.Combine(Folder, $"{a}.ogg"))), .. Places.Where(p => PiecesOf(p).Length == 0)];

    public static bool Has(string name) => Levels.ContainsKey(name) && FilesOf(name).Length > 0;

    private static AudioStream[] FilesOf(string name)
    {
        if (Files.TryGetValue(name, out var files)) return files;
        string At(int i) => $"res://Sounds/{name}-{i}.ogg";
        return Files[name] = [.. Enumerable.Range(1, 9).TakeWhile(i => ResourceLoader.Exists(At(i))).Select(i => Held.Load<AudioStream>(At(i)))];
    }

    /// <summary>Plays an effect, never the same variant twice in a row.</summary>
    /// <param name="softer">So many dB below its usual level.</param>
    public static void Play(string name, float softer = 0)
    {
        if (Hushed || _only is not { } here || FilesOf(name) is not { Length: > 0 } files) return;
        var before = here._last.TryGetValue(name, out var last);
        if (before && here._now - last.At < Together) return;
        Heard.Add(name);
        // If all are busy, one more would not be heard anyway.
        if (here._voices.FirstOrDefault(v => !v.Playing) is not { } voice) return;
        // Only for the ear, so this doesn't need the seed of the duel.
        var which = files.Length == 1 ? 0 : before ? (last.Which + 1 + (int)(GD.Randi() % (files.Length - 1))) % files.Length : (int)(GD.Randi() % files.Length);
        here._last[name] = (here._now, which);
        (voice.Stream, voice.VolumeDb, voice.PitchScale) = (files[which], Levels[name] - softer, 1 + (GD.Randf() - 0.5f) * 0.06f);
        voice.Play();
    }

    // -- Music ------------------------------------------------------------------------------------------------

    /// <summary>
    /// The music lies beside the game and not in its pack. A new version replaces the whole pack, and the music would
    /// be downloaded again each time.
    /// </summary>
    private static string Folder => OS.HasFeature("editor") ? ProjectSettings.GlobalizePath("res://Music") : Path.Combine(Path.GetDirectoryName(OS.GetExecutablePath())!, "music");

    private static readonly string[] Battles = ["battle", "march", "theme", "pursuit", "challenge"];
    private static int _battle = -1;

    /// <summary>The music of a duel: the mages of the castles have their own, everybody else one of several, never the same twice in a row.</summary>
    public static string Battle(string foe, string? field) =>
        foe is "Delenia" or "Xylos" or "Mortis" or "Karag" or "Sylvara" or "Arzakon" || field?.StartsWith("CASTLE") == true ? "boss"
            : Battles[_battle = _battle < 0 ? (int)(GD.Randi() % Battles.Length) : (_battle + 1 + (int)(GD.Randi() % (Battles.Length - 1))) % Battles.Length];

    /// <summary>Plays a piece of music from its start. Without its file it stays quiet.</summary>
    public static void PlayMusic(string name, bool loop)
    {
        if (_only is not { } here) return;
        here._fading?.Kill();
        here._music.Stop();
        if (Long(name, loop) is not { } music) return;
        Heard.Add($"music {name}");
        (here._music.Stream, here._music.VolumeDb) = (music, MusicLevel);
        here._music.Play();
    }

    /// <summary>A long piece from the folder beside the game, or null without its file.</summary>
    private static AudioStream? Long(string name, bool loop)
    {
        if (Music.TryGetValue(name, out var piece)) return piece;
        var file = Path.Combine(Folder, $"{name}.ogg");
        if (!File.Exists(file) || AudioStreamOggVorbis.LoadFromFile(file) is not { } loaded)
        {
            GD.PushWarning($"No music in {file}");
            return null;
        }
        loaded.Loop = loop;
        return Music[name] = loaded;
    }

    /// <summary>
    /// What is around the player: birds, wind or waves. It turns into the new one slowly. To be called all the time,
    /// because it only changes after a moment. Somebody who walks along a border doesn't hear it change with each step.
    /// </summary>
    /// <param name="air">plains, forest, swamp, mountain, sea, night, cave, or null for nothing.</param>
    public static void Surround(string? air)
    {
        if (_only is not { } here) return;
        if (here._wanted != air) (here._wanted, here._since) = (air, here._now);
        if (here._air == air || air is not null && here._now - here._since < 1) return;
        here._air = air;
        here._turning?.Kill();
        // The one that is heard now becomes the second.
        (here._airs[0], here._airs[1]) = (here._airs[1], here._airs[0]);
        var (next, last) = (here._airs[0], here._airs[1]);
        here._turning = here.CreateTween().SetParallel().SetIgnoreTimeScale();
        if (last.Playing)
        {
            here._turning.TweenProperty(last, "volume_db", -60f, 2.5).SetEase(Tween.EaseType.In).SetTrans(Tween.TransitionType.Quad);
            here._turning.TweenCallback(Callable.From(last.Stop)).SetDelay(2.5);
        }
        else here._turning.TweenInterval(0.01);
        if (air is null || Long($"air_{air}", loop: true) is not { } stream) { next.Stop(); return; }
        Heard.Add($"air {air}");
        // It may still be fading from before.
        if (!next.Playing || next.Stream != stream)
        {
            (next.Stream, next.VolumeDb) = (stream, -60);
            next.Play(GD.Randf() * (float)stream.GetLength());
        }
        here._turning.TweenProperty(next, "volume_db", Airs[air], 2.5).SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Quad);
    }

    /// <summary>The music fades away.</summary>
    public static void StopMusic(float seconds)
    {
        if (_only is not { _music.Playing: true } here || !here.IsInsideTree()) return;
        here._fading?.Kill();
        here._fading = here.CreateTween();
        here._fading.TweenProperty(here._music, "volume_db", -60f, seconds).SetEase(Tween.EaseType.In).SetTrans(Tween.TransitionType.Quad);
        here._fading.TweenCallback(Callable.From(here._music.Stop));
    }
}
