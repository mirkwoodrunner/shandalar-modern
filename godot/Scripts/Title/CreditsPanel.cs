using System;
using Godot;

namespace ShandalarModern;

/// <summary>
/// Who made the sounds, the music and Spectral Chaos, as a page over the title screen that rolls by. The export stops if somebody from the lists in
/// godot/Sounds/SOURCES.md and godot/Music/SOURCES.md is missing here.
/// </summary>
public partial class CreditsPanel : CanvasLayer
{
    private static readonly (string Heading, (string Name, string Work)[] People)[] Credits =
    [
        ("Music",
        [
            ("RandomMind", "Medieval: Battle, Victory Theme, Defeat Theme, Exploration, Harvest Season, The Bard's Tale, The Old Tower Inn, Minstrel Dance, Market Day, King's Feast and Rejoicing. Fantasy: Rising Moon and Lament for a Warrior's Soul"),
            ("Emma_MA", "Determined Pursuit and QaziJamJam"),
            ("Eldritch Grim", "Epic March Loop"),
            ("cynicmusic", "Battle Theme A, Town Theme RPG and A New Town"),
            ("Umplix", "A Knight's Challenge and Dark Castle, Part I"),
            ("Joth", "Fantasy Orchestral Theme"),
            ("pauliuw", "The Field Of Dreams"),
            ("SubspaceAudio", "Grasslands, Prairie Nights, Where Time Stands Still, Bazaar, Catacombs, Ancient Evil Awakens and Whispers From Beyond"),
            ("Brandon Morris", "Orchestra Loop and Town in ruins loop"),
            ("Tsorthan Grove", "Forest Exploration"),
            ("Some Weirdo", "The Woodsman"),
            ("neonarkade", "Quaint Town"),
            ("Cethiel", "Lament of the War"),
            ("yd", "Dungeon Ambience"),
            ("Brandon75689", "Cave Theme"),
            ("MintoDog", "Great Labyrinth"),
            ("kindland", "Forgoten tombs 1"),
            ("Zane Little Music", "Sinister Abode"),
            ("KarateStudios", "Inside the Overlords Domain"),
            ("Bobjt", "Cursed Tower Veranda"),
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

    private const double ReadFirst = 2.5, Rolls = 34, Pushed = 900; // Seconds, and then pixels in a second.

    private readonly PanelContainer _box = new();
    private readonly ScrollContainer _scroll = new() { HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled, SizeFlagsVertical = Control.SizeFlags.ExpandFill };
    private readonly VBoxContainer _names = new() { SizeFlagsHorizontal = Control.SizeFlags.ExpandFill };
    private double _at, _open;
    private bool _taken;
    private Action _closed = null!;

    /// <summary>The page is on the screen, and nobody's work reaches beyond its sides.</summary>
    public bool Fits => GetViewport().GetVisibleRect().Encloses(_box.GetGlobalRect()) && _names.GetCombinedMinimumSize().X <= _scroll.Size.X;
    /// <summary>How far down it is, and how far it can go.</summary>
    public int Down => _scroll.ScrollVertical;
    public int Most => (int)Math.Max(0, _scroll.GetVScrollBar().MaxValue - _scroll.GetVScrollBar().Page);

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
        _names.AddThemeConstantOverride("separation", 12);
        _scroll.AddChild(_names);
        column.AddChild(_scroll);
        foreach (var (heading, people) in Credits)
        {
            var title = Text(heading, 24);
            title.Modulate = new("ffd98a");
            _names.AddChild(title);
            var rows = new GridContainer { Columns = 2, SizeFlagsHorizontal = Control.SizeFlags.ExpandFill };
            rows.AddThemeConstantOverride("h_separation", 18);
            rows.AddThemeConstantOverride("v_separation", 6);
            foreach (var (name, work) in people)
            {
                var who = Text(name, 22, HorizontalAlignment.Right);
                (who.CustomMinimumSize, who.SizeFlagsVertical) = (new(230, 0), Control.SizeFlags.ShrinkBegin);
                var what = Text(work, 21, HorizontalAlignment.Left);
                what.AddThemeFontOverride("font", CardFaces.Body);
                (what.AutowrapMode, what.SizeFlagsHorizontal) = (TextServer.AutowrapMode.WordSmart, Control.SizeFlags.ExpandFill);
                rows.AddChild(who);
                rows.AddChild(what);
            }
            _names.AddChild(rows);
        }
        var thanks = Text("They gave their work to the public domain on OpenGameArt.org. Thank you!", 20);
        thanks.AddThemeFontOverride("font", CardFaces.Body);
        _names.AddChild(thanks);
        var set = Text("Spectral Chaos", 24);
        set.Modulate = new("ffd98a");
        _names.AddChild(set);
        var by = Text("Designed by Barry Reich. Reconstructed, and the look of its cards made, by RagingRiver, with whose permission its pictures are here.", 20);
        by.AddThemeFontOverride("font", CardFaces.Body);
        by.AutowrapMode = TextServer.AutowrapMode.WordSmart;
        _names.AddChild(by);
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
        Hud.Pin(root, _box, 0.5f, 0, 0.5f, 1, -430, 40, 430, -40);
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
        // It rolls by itself until the player takes over. There is nothing to choose between, so the directions scroll.
        _open += delta;
        var push = Pad.Push.Y != 0 ? Pad.Push.Y : (Input.IsActionPressed("ui_down") ? 1 : 0) - (Input.IsActionPressed("ui_up") ? 1 : 0);
        // The wheel and the bar move it too.
        if (push != 0 || _scroll.ScrollVertical != (int)_at) _taken = true;
        if (_taken && push == 0) { _at = _scroll.ScrollVertical; return; }
        if (!_taken && _open < ReadFirst) return;
        _at = Math.Clamp(_at + (_taken ? push * Pushed : Rolls) * delta, 0, Most);
        _scroll.ScrollVertical = (int)_at;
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
