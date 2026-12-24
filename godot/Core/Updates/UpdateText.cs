using System;
using System.Globalization;

namespace ShandalarModern.Updates;

/// <summary>What the player is told about updates. Never an address, a path or a file's name.</summary>
public static class UpdateText
{
    /// <summary>A size such as "2.9 MB", never under 0.1.</summary>
    public static string Size(long bytes) => Math.Max(0.1, bytes / 1048576.0).ToString("0.0", CultureInfo.InvariantCulture) + " MB";

    private static string Reason(UpdateProblem problem) => problem switch
    {
        UpdateProblem.NoConnection => "GitHub couldn't be reached.",
        UpdateProblem.NoRelease => "There is no release yet.",
        UpdateProblem.NotSigned => "The release isn't signed with the game's key.",
        UpdateProblem.Damaged => "A file arrived damaged.",
        UpdateProblem.OtherPlatform => "The release is for another system.",
        UpdateProblem.CantWrite => "The game's folder couldn't be written.",
        UpdateProblem.Cancelled => "It was stopped.",
        _ => "",
    };

    /// <summary>The notice on the start screen, or null when there is nothing to act on.</summary>
    public static string? Notice(GameUpdater updater) => updater.State switch
    {
        UpdateState.Available => $"Version {updater.Offered} is ready ({Size(updater.DownloadSize)})",
        UpdateState.CantInstall => $"Version {updater.Offered} is out",
        UpdateState.Failed when updater.CanUpdate => $"The update to {updater.Offered} didn't finish",
        UpdateState.Failed when updater.Problem == UpdateProblem.NotSigned => "A release was refused",
        _ => null,
    };

    /// <summary>Where things are, in one or two lines.</summary>
    public static string[] Status(GameUpdater updater) => updater.State switch
    {
        UpdateState.Idle => ["The game hasn't checked for a newer version yet."],
        UpdateState.Checking => ["Checking for a newer version..."],
        UpdateState.Current => ["This is the newest version."],
        UpdateState.Available => [$"Version {updater.Offered} is ready: {Size(updater.DownloadSize)} to download."],
        UpdateState.Downloading => [$"Downloading version {updater.Offered}: {Size(updater.Downloaded)} of {Size(updater.DownloadSize)}."],
        UpdateState.Installed => [$"Version {updater.Offered} is installed.", "Quit, and start the game again to play it."],
        UpdateState.CantInstall => [$"Version {updater.Offered} is out, but the game can't write to its own folder.", "Get it from the game's Releases page on GitHub."],
        UpdateState.GoingBack => ["Putting the previous version back..."],
        UpdateState.WentBack => [$"Version {updater.Offered} is back.", "Quit, and start the game again to play it."],
        _ => [updater.CanUpdate ? $"The update to version {updater.Offered} didn't finish." : "That didn't work.", Reason(updater.Problem)],
    };
}
