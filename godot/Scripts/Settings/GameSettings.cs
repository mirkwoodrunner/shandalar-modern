using System;
using Godot;

namespace ShandalarModern;

/// <summary>
/// What the player has set, kept in one file. The checks start from the defaults and keep nothing, so they
/// neither depend on the player's settings nor change them.
/// <code>
/// -- --settings=file   use this file instead
/// </code>
/// </summary>
public static class GameSettings
{
    private const string Player = "user://settings.cfg";
    private static readonly string[] Checks = ["autoplay", "walk", "tour", "update", "engine-check"];

    /// <summary>The speeds a duel can have, slowest first.</summary>
    public static readonly (string Name, float Speed)[] DuelSpeeds = [("Normal", 1), ("Fast", 1.5f), ("Very fast", 2.2f)];

    private static string? _file;
    private static bool _fullScreen, _checkUpdates = true, _cardArt = true;
    private static bool _manualMana, _autoPass = true;
    private static int _duelSpeed, _soundVolume = 2, _musicVolume = 2;
    private static string _playerName = "";

    /// <summary>Reads the file and takes over what it says. Call it once, before anything else is shown.</summary>
    public static void Load()
    {
        _file = Main.Argument("settings") ?? (Array.Exists(Checks, name => Main.Argument(name) is not null) ? null : Player);
        using var file = new ConfigFile();
        if (_file is null || file.Load(_file) != Error.Ok) return;
        _fullScreen = file.GetValue("screen", "full", false).AsBool();
        _checkUpdates = file.GetValue("updates", "automatic", true).AsBool();
        _cardArt = file.GetValue("cards", "art", true).AsBool();
        _manualMana = file.GetValue("duel", "manual_mana", false).AsBool();
        _autoPass = file.GetValue("duel", "auto_pass", true).AsBool();
        // Somebody may have edited the file.
        _duelSpeed = Mathf.Clamp(file.GetValue("duel", "speed", 0).AsInt32(), 0, DuelSpeeds.Length - 1);
        _soundVolume = Mathf.Clamp(file.GetValue("volume", "sound", 2).AsInt32(), 0, Sounds.Volumes.Length - 1);
        _musicVolume = Mathf.Clamp(file.GetValue("volume", "music", 2).AsInt32(), 0, Sounds.Volumes.Length - 1);
        _playerName = file.GetValue("player", "name", "").AsString();
        if (_fullScreen) ShowFullScreen();
    }

    public static bool FullScreen
    {
        get => _fullScreen;
        set
        {
            _fullScreen = value;
            ShowFullScreen();
            Save("screen", "full", value);
        }
    }

    /// <summary>Which of the <see cref="DuelSpeeds"/>.</summary>
    public static int DuelSpeed
    {
        get => _duelSpeed;
        set => Save("duel", "speed", _duelSpeed = value);
    }

    /// <summary>The player taps the mana for what they play, and nothing is tapped for them.</summary>
    public static bool ManualMana
    {
        get => _manualMana;
        set => Save("duel", "manual_mana", _manualMana = value);
    }

    /// <summary>Priority is passed for the player where they can do nothing. Without it, the duel stops in every step.</summary>
    public static bool AutoPass
    {
        get => _autoPass;
        set => Save("duel", "auto_pass", _autoPass = value);
    }

    /// <summary>For a check. It isn't saved.</summary>
    public static void TapByHand() => _manualMana = true;

    /// <summary>Which of the <see cref="Sounds.Volumes"/> the effects have.</summary>
    public static int SoundVolume
    {
        get => _soundVolume;
        set
        {
            Save("volume", "sound", _soundVolume = value);
            Sounds.Tune();
        }
    }

    /// <summary>Which of the <see cref="Sounds.Volumes"/> the music has.</summary>
    public static int MusicVolume
    {
        get => _musicVolume;
        set
        {
            Save("volume", "music", _musicVolume = value);
            Sounds.Tune();
        }
    }

    /// <summary>What the player last called themselves, to start with in the next campaign.</summary>
    public static string PlayerName
    {
        get => _playerName;
        set => Save("player", "name", _playerName = value);
    }

    /// <summary>Look for a newer version whenever the game starts.</summary>
    public static bool CheckUpdates
    {
        get => _checkUpdates;
        set => Save("updates", "automatic", _checkUpdates = value);
    }

    /// <summary>Cards show their art. Without it they have large rules text in its place, and none is fetched.</summary>
    public static bool CardArt
    {
        get => _cardArt;
        set
        {
            Save("cards", "art", _cardArt = value);
            CardArtChanged?.Invoke();
        }
    }
    public static event Action? CardArtChanged;

    private static void ShowFullScreen() =>
        DisplayServer.WindowSetMode(_fullScreen ? DisplayServer.WindowMode.Fullscreen : DisplayServer.WindowMode.Windowed);

    private static void Save(string section, string key, Variant value)
    {
        if (_file is null) return;
        using var file = new ConfigFile();
        file.Load(_file);
        file.SetValue(section, key, value);
        if (file.Save(_file) is not Error.Ok and var error) GD.PrintErr($"The settings could not be saved: {error}");
    }
}
