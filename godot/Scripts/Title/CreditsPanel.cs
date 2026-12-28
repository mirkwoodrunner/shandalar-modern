using System;
using Godot;

namespace ShandalarModern;

/// <summary>
/// Who made the sounds and the music, as a page over the title screen. The export stops if somebody from the lists in
/// godot/Sounds/SOURCES.md and godot/Music/SOURCES.md is missing here.
/// </summary>
public partial class CreditsPanel : CanvasLayer
{
    private static readonly (string Heading, (string Name, string Work)[] People)[] Credits =
    [
        ("Music",
        [
            ("RandomMind", "Medieval: Battle, Victory Theme and Defeat Theme"),
            ("Emma_MA", "Determined Pursuit, QaziJamJam"),
            ("Eldritch Grim", "Epic March Loop"),
            ("cynicmusic", "Battle Theme A"),
            ("Umplix", "A Knight's Challenge"),
        ]),
        ("Sound effects",
        [
            ("Kenney", "54 Casino sound effects, 50 RPG sound effects"),
            ("rubberduck", "100 CC0 SFX, 80 CC0 RPG SFX, 25 CC0 mud sfx"),
            ("artisticdude", "RPG Sound Pack"),
            ("Fantozzi", "Fantozzi's Footsteps"),
        ]),
        ("Surroundings",
        [
            ("isaiah658", "Ambient Bird Sounds"),
            ("jasinski", "Beach Ocean Waves"),
            ("Luke.RUSTLTD", "wind1"),
            ("Wolfgang_", "Crickets Ambient Noise"),
            ("LokiF", "Swamp Environment Audio"),
            ("JaggedStone", "Loopable Dungeon Ambience"),
        ]),
    ];

    private readonly PanelContainer _box = new();
    private Action _closed = null!;

    /// <summary>The whole page is on the screen.</summary>
    public bool Fits => GetViewport().GetVisibleRect().Encloses(_box.GetGlobalRect());

    /// <summary>The way back, for the check that plays with a gamepad.</summary>
    public Button Back { get; private set; } = null!;

    /// <param name="over">What it lies over. That must take no input until the page has closed.</param>
    public static CreditsPanel Open(Node over, Action closed)
    {
        var panel = new CreditsPanel { Layer = 6, _closed = closed };
        over.AddChild(panel);
        return panel;
    }

    public override void _Ready()
    {
        var shade = new ColorRect { Color = new(0.03f, 0.02f, 0.04f, 0.55f), MouseFilter = Control.MouseFilterEnum.Stop };
        _box.AddThemeStyleboxOverride("panel", Hud.Box(new("17121af4"), new("c39447"), 14, 24));
        var column = new VBoxContainer();
        column.AddThemeConstantOverride("separation", 14);
        column.AddChild(Text("Credits", 34));
        column.AddChild(new ColorRect { Color = new("c39447"), CustomMinimumSize = new(0, 3) });
        // Two pages side by side, or they would not fit on the screen. With any more names, it has to scroll instead (the owner's wish).
        var (pages, page) = (new HBoxContainer { Alignment = BoxContainer.AlignmentMode.Center }, (VBoxContainer?)null);
        pages.AddThemeConstantOverride("separation", 34);
        column.AddChild(pages);
        foreach (var (heading, people) in Credits)
        {
            if (page is null || heading == "Surroundings")
            {
                pages.AddChild(page = new());
                page.AddThemeConstantOverride("separation", 12);
            }
            var title = Text(heading, 24);
            title.Modulate = new("ffd98a");
            page.AddChild(title);
            var rows = new GridContainer { Columns = 2 };
            rows.AddThemeConstantOverride("h_separation", 18);
            rows.AddThemeConstantOverride("v_separation", 6);
            foreach (var (name, work) in people)
            {
                var who = Text(name, 22, HorizontalAlignment.Right);
                who.CustomMinimumSize = new(170, 0);
                var what = Text(work, 21, HorizontalAlignment.Left);
                what.AddThemeFontOverride("font", CardFaces.Body);
                rows.AddChild(who);
                rows.AddChild(what);
            }
            page.AddChild(rows);
        }
        var thanks = Text("They gave their work to the public domain on OpenGameArt.org. Thank you!", 20);
        thanks.AddThemeFontOverride("font", CardFaces.Body);
        column.AddChild(thanks);
        Back = Hud.Action(20, new("3a3440"));
        (Back.Text, Back.FocusMode, Back.SizeFlagsHorizontal, Back.CustomMinimumSize) = ("Back", Control.FocusModeEnum.All, Control.SizeFlags.ShrinkCenter, new(210, 54));
        Back.Pressed += Close;
        PadBadge.On(Back, JoyButton.B);
        column.AddChild(Back);
        _box.AddChild(column);
        var root = new Control { MouseFilter = Control.MouseFilterEnum.Ignore };
        root.SetAnchorsPreset(Control.LayoutPreset.FullRect);
        AddChild(root);
        Hud.Pin(root, shade, 0, 0, 1, 1, 0, 0, 0, 0);
        Hud.Pin(root, _box, 0.5f, 0.5f, 0.5f, 0.5f, -390, 0, 390, 0);
        _box.GrowHorizontal = _box.GrowVertical = Control.GrowDirection.Both;
        Back.GrabFocus();
    }

    private static Label Text(string text, int size, HorizontalAlignment side = HorizontalAlignment.Center)
    {
        var label = Hud.Text(size, side);
        label.Text = text;
        return label;
    }

    // A click beside the button takes the focus away, and the gamepad would have nowhere to start from.
    public override void _Process(double delta)
    {
        if (GetViewport().GuiGetFocusOwner() is null) Back.GrabFocus();
    }

    public override void _UnhandledInput(InputEvent @event)
    {
        if (!@event.IsActionPressed("ui_cancel")) return;
        GetViewport().SetInputAsHandled();
        Close();
    }

    private void Close()
    {
        if (IsQueuedForDeletion()) return;
        QueueFree();
        _closed();
    }
}
