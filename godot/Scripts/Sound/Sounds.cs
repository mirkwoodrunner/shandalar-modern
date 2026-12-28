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
        // Soft
        ["ability"] = -15, ["cast_W"] = -11, ["cast_U"] = -11, ["cast_B"] = -10, ["cast_R"] = -11, ["cast_G"] = -11, ["cast_M"] = -11, ["cast_A"] = -12, ["spell"] = -12,
        ["enter"] = -10, ["attack"] = -11, ["block"] = -11, ["hit"] = -8, ["die"] = -11, ["counter"] = -8, ["heal"] = -11, ["steal"] = -9, ["bolt"] = -7,
        // In full
        ["hit_big"] = -2, ["arrive"] = -2, ["fireball"] = 0, ["quake"] = 0, ["wrath"] = 0, ["angel"] = -1, ["dragon"] = 0, ["break"] = 0,
    };

    private static readonly Dictionary<string, AudioStream[]> Files = [];
    private static readonly Dictionary<string, AudioStream> Music = [];
    private static Sounds? _only;

    private readonly AudioStreamPlayer[] _voices = new AudioStreamPlayer[Voices];
    private readonly Dictionary<string, (double At, int Which)> _last = [];
    private AudioStreamPlayer _music = null!;
    private Tween? _fading;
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
        AddChild(_music = new() { Bus = Tunes });
        _only = this;
        Tune();
    }

    // In seconds for the ear, also when the duel runs faster.
    public override void _Process(double delta) => _now += delta / Engine.TimeScale;

    public override void _ExitTree() => _only = null;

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
    public static string[] Prepare() => [.. Levels.Keys.Where(name => FilesOf(name).Length == 0)];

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
        // If all are busy, one more would not be heard anyway.
        if (here._voices.FirstOrDefault(v => !v.Playing) is not { } voice) return;
        // Only for the ear, so this doesn't need the seed of the duel.
        var which = files.Length == 1 ? 0 : before ? (last.Which + 1 + (int)(GD.Randi() % (files.Length - 1))) % files.Length : (int)(GD.Randi() % files.Length);
        here._last[name] = (here._now, which);
        Heard.Add(name);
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
        if (!Music.TryGetValue(name, out var music))
        {
            var file = Path.Combine(Folder, $"{name}.ogg");
            if (!File.Exists(file) || AudioStreamOggVorbis.LoadFromFile(file) is not { } loaded) { GD.PushWarning($"No music in {file}"); return; }
            loaded.Loop = loop;
            Music[name] = music = loaded;
        }
        Heard.Add($"music {name}");
        (here._music.Stream, here._music.VolumeDb) = (music, MusicLevel);
        here._music.Play();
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
