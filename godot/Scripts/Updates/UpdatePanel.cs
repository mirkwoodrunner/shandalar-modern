using System;
using System.Collections.Generic;
using System.IO;
using Godot;
using ShandalarModern.Overworld;
using ShandalarModern.Updates;

namespace ShandalarModern;

/// <summary>
/// The version in the corner of the start screen, and the page behind it that updates the game. The corner
/// says so when there is a newer version. Only an exported build updates itself.
/// <code>
/// -- --releases=folder   read releases from a folder instead of GitHub, slowly enough to watch
/// -- --update=check      update from there unattended, then exit 0, or 1 if anything failed
/// </code>
/// <para>
/// From the moment the new files are in place, nothing can be loaded from the pack (see <see cref="GameUpdater"/>).
/// So the page can't be left during an update, and afterwards it only offers to quit.
/// </para>
/// </summary>
public partial class UpdatePanel : CanvasLayer
{
    private const string Settings = "user://settings.cfg";

    private readonly Button _corner = Hud.Action(18, new("241d29"));
    private readonly WindowPanel _page = new();
    private readonly ConfigFile _settings = new();
    private string _told = "";
    private UpdateState _drawn;

    /// <summary>Null if this copy doesn't update itself.</summary>
    public GameUpdater? Updater { get; private set; }
    public WindowPanel Page => _page;
    public Button Corner => _corner;
    /// <summary>Told when the page opens and when it closes.</summary>
    public required Action<bool> Opened { get; init; }

    private static GameVersion Running => GameVersion.Parse(ProjectSettings.GetSetting("application/config/version").AsString());

    private bool Automatic
    {
        get => _settings.GetValue("updates", "automatic", true).AsBool();
        set
        {
            _settings.SetValue("updates", "automatic", value);
            _settings.Save(Settings);
        }
    }

    public override void _Ready()
    {
        Layer = 5;
        var root = new Control { MouseFilter = Control.MouseFilterEnum.Ignore };
        root.SetAnchorsPreset(Control.LayoutPreset.FullRect);
        AddChild(root);
        Hud.Pin(root, _corner, 1, 1, 1, 1, -24, -66, -24, -20);
        _corner.GrowHorizontal = Control.GrowDirection.Begin;
        _corner.Pressed += OpenPage;
        PadBadge.On(_corner, JoyButton.Y);
        root.AddChild(_page);
        _settings.Load(Settings);

        var platform = OS.GetName() switch { "Windows" => UpdateManifest.Windows, "Linux" => UpdateManifest.Linux, _ => null };
        // The other checks come past the start screen too, and must not reach the network.
        if (OS.HasFeature("editor") || Main.Argument("walk") is not null || platform is null) return;
        IReleaseSource source = Main.Argument("releases") is { Length: > 0 } folder ? new FolderReleases(folder) { Pause = TimeSpan.FromMilliseconds(5) } : new GitHubReleases();
        Updater = new(Path.GetDirectoryName(OS.GetExecutablePath())!, platform, Running, ReleaseKey.Public, source);
        if (Automatic) _ = Updater.CheckAsync();
    }

    public override void _Process(double delta)
    {
        if (!Visible) return;
        var notice = Updater is null ? null : UpdateText.Notice(Updater);
        var corner = notice is null ? $"Version {Running}" : Pad.InUse ? notice : $"[U]  {notice}";
        if (_corner.Text != corner)
        {
            _corner.Text = corner;
            _corner.AddThemeStyleboxOverride("normal", Hud.Box(notice is null ? new("17121a") : new("3f6b2f"), new("c39447"), 12, 10));
        }
        if (_page.Open is null || Updater is null) return;
        if (Updater.State != _drawn) OpenPage();
        else if (string.Join('\n', Lines()) is var now && now != _told) _page.Retell((_told = now).Split('\n'));
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        if (!Visible) return;
        if (_page.Open is null && (@event is InputEventKey { Pressed: true, Echo: false, Keycode: Key.U } || Pad.Pressed(@event, JoyButton.Y))) OpenPage();
    }

    private string[] Lines()
    {
        if (Updater is null) return [$"This is version {Running}.", "It runs from the project, so it doesn't update itself."];
        List<string> lines = [.. UpdateText.Status(Updater)];
        if (!Updater.Restart) lines.Insert(0, $"This is version {Running}.");
        if (Updater.CanGoBack) lines.Add($"A campaign saved in {Running} might not open in {Updater.PreviousVersion}.");
        return [.. lines];
    }

    private void OpenPage()
    {
        Opened(true);
        var lines = Lines();
        (_told, _drawn) = (string.Join('\n', lines), Updater?.State ?? UpdateState.Idle);
        List<WindowChoice> choices = [];
        if (Updater is { CanUpdate: true }) choices.Add(new("update", _drawn == UpdateState.Failed ? "Try again" : "Update"));
        else if (Updater is { CanCheck: true }) choices.Add(new("look", "Check now"));
        if (Updater is { CanCheck: true })
        {
            choices.Add(new("automatic", $"Check at start: {(Automatic ? "on" : "off")}"));
            if (Updater.CanGoBack) choices.Add(new("previous", $"Go back to {Updater.PreviousVersion}"));
        }
        if (_drawn == UpdateState.Downloading) choices.Add(new("stop", "Stop", Tone: "leave"));
        else if (Updater is { Restart: true }) choices.Add(new("quit", "Quit"));
        else if (_drawn != UpdateState.GoingBack) choices.Add(new("back", "Back", Tone: "leave"));
        // A window that changes while it is shown ends up too tall.
        _page.Hide();
        // The state is in the kind, so that the first button gets the focus whenever the buttons change.
        _page.Show(new() { Kind = $"updates {_drawn}", Title = "Updates", Lines = lines, Choices = [.. choices] }, Answer);
    }

    private void Answer(string id)
    {
        switch (id)
        {
            case "update": _ = Updater!.UpdateAsync(); break;
            case "look": _ = Updater!.CheckAsync(); break;
            case "previous": _ = Updater!.GoBackAsync(); break;
            case "stop": Updater!.Cancel(); break;
            case "automatic": Automatic = !Automatic; break;
            case "quit": GetTree().Quit(); return;
            default: Opened(false); return;
        }
        OpenPage();
    }
}
