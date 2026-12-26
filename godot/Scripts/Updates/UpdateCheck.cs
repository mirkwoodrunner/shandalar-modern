using System;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Updates;

namespace ShandalarModern;

/// <summary>
/// Updates the game with nothing but a gamepad, as a player would, and exits 0, or 1 if it didn't work. With
/// --previous it goes back to the version before instead. With --shots=folder it saves a picture of each step.
/// </summary>
public partial class UpdateCheck : Node
{
    public required UpdatePanel Panel { get; init; }
    public required TitleScreen Start { get; init; }
    private int _picture;

    public override async void _Ready()
    {
        try
        {
            var updater = Panel.Updater ?? throw new InvalidOperationException("This copy doesn't update itself");
            var back = Main.Argument("previous") is not null;
            await Until(() => !updater.Busy && updater.State != UpdateState.Idle, "looking");
            await Picture();
            GD.Print($"Version {updater.Running}, {updater.State}, {updater.Problem}. The corner says: {Panel.Corner.Text}");
            await PadCheck.FocusOn(this, Start.FindChoice("updates")!);
            await PadCheck.Press(this, JoyButton.A);
            await Until(() => Panel.Page.Open is not null, "the page");
            await Picture();
            await Press(back ? "previous" : "update");
            if (!back)
            {
                await Until(() => updater.Downloaded > updater.DownloadSize / 2 || !updater.Busy, "half the files");
                await Picture();
            }
            await Until(() => !updater.Busy, "the files");
            await Picture();
            foreach (var line in UpdateText.Status(updater)) GD.Print(line);
            if (updater.State != (back ? UpdateState.WentBack : UpdateState.Installed)) throw new InvalidOperationException($"Ended {updater.State}, {updater.Problem}");
            await Press("quit");
        }
        catch (Exception e)
        {
            GD.PrintErr($"Update check failed: {e.Message}");
            GetTree().Quit(1);
        }
    }

    private async Task Press(string id)
    {
        var button = Panel.Page.Find(id) ?? throw new InvalidOperationException($"No {id} button");
        GD.Print($"{id}: the focus is on {(GetViewport().GuiGetFocusOwner() as Button)?.Text ?? "nothing"}");
        await PadCheck.FocusOn(this, button);
        await PadCheck.Press(this, JoyButton.A);
        if (Panel.Page.Find(id) == button) throw new InvalidOperationException($"A did not press {id}");
    }

    private async Task Until(Func<bool> done, string what)
    {
        for (var clock = Time.GetTicksMsec(); !done(); await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame))
            if (Time.GetTicksMsec() - clock > 120_000) throw new TimeoutException($"Waited too long for {what}");
        // The page notices a frame later.
        for (var i = 0; i < 3; i++) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
    }

    private async Task Picture()
    {
        if (Main.Argument("shots") is not { Length: > 0 } folder) return;
        for (var i = 0; i < 5; i++) await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        GetViewport().GetTexture().GetImage().SavePng($"{folder}/update-{++_picture}.png");
    }
}
