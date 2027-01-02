using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>
/// Paints each card once into textures: the full card for the hand, and the cropped tile it becomes
/// on the table. <see cref="FaceStore"/> keeps them for the next time. Numbers that change during play are drawn by <see cref="CardNode"/> instead.
/// </summary>
public sealed partial class CardFaces
{
    public sealed record Face(Texture2D Full, Texture2D Tile);

    private static readonly Vector2I FullSize = new(512, 716);
    private static readonly Vector2I TileSize = new(512, 440);

    public static readonly Font Title = Fonts("Cinzel.ttf", 700);
    /// <summary>The nearest free match for Goudy Medieval, which the old cards used.</summary>
    public static readonly Font NameFont = GD.Load<FontFile>("res://Fonts/Almendra-Bold.ttf");
    public static readonly Font Body = GD.Load<FontFile>("res://Fonts/CrimsonText-Regular.ttf");
    public static readonly Font BodyBold = GD.Load<FontFile>("res://Fonts/CrimsonText-Bold.ttf");

    private readonly Dictionary<string, Face> _faces = [];
    public Texture2D Back { get; private set; } = new PlaceholderTexture2D();

    /// <summary>Painted cards outlive the duel or the map that needed them first.</summary>
    public static readonly CardFaces Shared = new();
    private readonly SemaphoreSlim _busy = new(1);
    private readonly Dictionary<string, CardView> _cards = [];
    /// <summary>Those that had to be painted without their art, though the player wants it.</summary>
    private readonly Dictionary<string, CardView> _bare = [];
    private const int Batch = 10;

    public int Count => _faces.Count;
    public bool Has(string cardId) => _faces.ContainsKey(cardId);

    /// <summary>
    /// Makes sure that each of these cards has a face. One caller at a time. A card painted before comes from this
    /// computer. One whose art is still on its way is painted without it, and again when it arrives.
    /// </summary>
    /// <param name="patience">For how many seconds this waits for art first.</param>
    public async Task PrepareAsync(Node host, IEnumerable<CardView> cards, CancellationToken stop, Action<int, int>? progress = null, double patience = 0)
    {
        // A changed text is painted in the place of the printed one.
        var wanted = cards.Select(c => c.Reworded is null ? c : c with { Text = c.Reworded })
            .DistinctBy(c => c.Key).Where(c => !Has(c.Key) || _bare.ContainsKey(c.Key)).ToList();
        var coming = wanted.Select(c => CardArt.FetchAsync(c.Id, c.Name)).ToList();
        await _busy.WaitAsync(stop);
        try
        {
            if (patience > 0 && !coming.All(c => c.IsCompleted))
            {
                var enough = Task.Delay(TimeSpan.FromSeconds(patience), stop);
                while (!enough.IsCompleted && coming.Where(c => !c.IsCompleted).ToList() is { Count: > 0 } left)
                {
                    progress?.Invoke(coming.Count - left.Count, coming.Count);
                    await Task.WhenAny([.. left, enough]);
                }
                stop.ThrowIfCancellationRequested();
            }
            var missing = wanted.Where(c => !Has(c.Key)).ToList();
            foreach (var card in missing) _cards[card.Key] = card;
            await MakeAsync(host, missing);
        }
        finally { _busy.Release(); }
        foreach (var (card, art) in wanted.Zip(coming)) if (_bare.ContainsKey(card.Key)) _ = Finish(host, art);
    }

    /// <summary>Paints the cards again whose art has arrived. Whoever shows them has the same textures, so they change at once.</summary>
    private async Task Finish(Node host, Task<bool> art)
    {
        if (!await art) return;
        await _busy.WaitAsync();
        try
        {
            if (GodotObject.IsInstanceValid(host) && host.IsInsideTree()) await MakeAsync(host, [.. _bare.Values.Where(c => CardArt.Saved(c.Id)).Take(Batch)]);
        }
        finally { _busy.Release(); }
    }

    /// <summary>Paints every card that is in use once more, after the player has turned the art on or off.</summary>
    public async Task RepaintAsync(Node host)
    {
        await _busy.WaitAsync();
        try { foreach (var some in _cards.Values.ToArray().Chunk(Batch)) await MakeAsync(host, [.. some]); }
        finally { _busy.Release(); }
        // Fetched again in case the art was off when they were first needed.
        foreach (var card in _bare.Values.ToArray()) _ = Finish(host, CardArt.FetchAsync(card.Id, card.Name));
    }

    /// <summary>Paints cards for later. They are only saved on this computer, and take no memory.</summary>
    public async Task StoreAsync(Node host, IReadOnlyList<CardView> cards)
    {
        await _busy.WaitAsync();
        try { await PaintAsync(host, [.. cards.Zip(await FaceStore.LoadAsync(cards)).Where(c => c.Second.Full is null)], keep: false); }
        finally { _busy.Release(); }
    }

    /// <summary>Lets go of every face but these. Each one takes a few megabytes.</summary>
    public void Keep(IEnumerable<string> cardIds)
    {
        foreach (var id in _faces.Keys.Except(cardIds).ToList())
        {
            _faces.Remove(id, out var face);
            _bare.Remove(id);
            _cards.Remove(id);
            face!.Full.Kept();
            face.Tile.Kept();
        }
    }

    public Face this[string cardId] => _faces.TryGetValue(cardId, out var face)
        ? face
        : throw new KeyNotFoundException($"No face was painted for {cardId}.");

    private static bool Seen => DisplayServer.GetName() != "headless";

    /// <summary>Loads the faces of these cards or paints them. Needs a few frames.</summary>
    private async Task MakeAsync(Node host, List<CardView> cards)
    {
        if (!Seen)
        {
            foreach (var card in cards) _faces[card.Key] = new(new PlaceholderTexture2D(), new PlaceholderTexture2D());
            return;
        }
        var found = await FaceStore.LoadAsync(cards);
        var clock = System.Diagnostics.Stopwatch.StartNew();
        foreach (var (card, painted) in cards.Zip(found))
        {
            if (painted is not { Full: { } full, Tile: { } tile }) continue;
            Set(card, full, tile, painted.Bare);
            full.Dispose();
            tile.Dispose();
            // A few at a time, or the game stands still for a moment.
            if (clock.ElapsedMilliseconds < 8) continue;
            await host.ToSignal(host.GetTree(), SceneTree.SignalName.ProcessFrame);
            clock.Restart();
        }
        var rest = cards.Zip(found).Where(c => c.Second.Full is null).ToList();
        if (rest.Count > 0 || Back is PlaceholderTexture2D) await PaintAsync(host, rest);
    }

    /// <summary>Gives a card its face, or changes the one it has, for everybody who shows it.</summary>
    private void Set(CardView card, Image full, Image tile, bool bare)
    {
        if (bare && GameSettings.CardArt) _bare[card.Key] = card;
        else _bare.Remove(card.Key);
        if (_faces.TryGetValue(card.Key, out var face))
        {
            ((ImageTexture)face.Full).Update(full);
            ((ImageTexture)face.Tile).Update(tile);
        }
        else _faces[card.Key] = new(ImageTexture.CreateFromImage(full), ImageTexture.CreateFromImage(tile));
    }

    private async Task PaintAsync(Node host, List<(CardView Card, FaceStore.Found Found)> cards, bool keep = true)
    {
        SubViewport Paint(Vector2I size, Action<Painter> draw)
        {
            var view = new SubViewport
            {
                Size = size, Disable3D = true, TransparentBg = false,
                RenderTargetUpdateMode = SubViewport.UpdateMode.Once, Msaa2D = Viewport.Msaa.Msaa4X,
            };
            var painter = new Painter { Size = size, Paint = draw };
            view.AddChild(painter);
            host.AddChild(view);
            return view;
        }
        static Image Take(SubViewport view)
        {
            // Copied out with mipmaps, or small cards shimmer when they move.
            var image = view.GetTexture().GetImage();
            image.GenerateMipmaps();
            view.QueueFree();
            return image;
        }

        var jobs = new List<(CardView Card, CardArt.Picture? Art, SubViewport Full, SubViewport Tile)>();
        foreach (var (card, found) in cards)
        {
            var picture = found.Art is null ? null : ImageTexture.CreateFromImage(found.Art.Image);
            jobs.Add((card, found.Art, Paint(FullSize, p => PaintFull(p, card, picture, found.Art?.Artist)), Paint(TileSize, p => PaintTile(p, card, picture))));
        }
        var back = Back is PlaceholderTexture2D ? Paint(FullSize, PaintBack) : null;
        await host.ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        await host.ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        if (back is not null)
        {
            using var image = Take(back);
            Back = ImageTexture.CreateFromImage(image);
        }
        var saving = new List<Task>();
        foreach (var (card, art, fullView, tileView) in jobs)
        {
            var (full, tile) = (Take(fullView), Take(tileView));
            if (keep) Set(card, full, tile, art is null);
            art?.Image.Dispose();
            saving.Add(FaceStore.SaveAsync(card, art is null, full, tile));
        }
        // Painting is quicker than saving, and those that wait take a lot of memory.
        if (!keep) await Task.WhenAll(saving);
    }

    public static Color Tint(string color) => color switch
    {
        "W" => new("d9cda3"),
        "U" => new("3f78b5"),
        "B" => new("4b4453"),
        "R" => new("b5452c"),
        "G" => new("3f7d47"),
        "" => new("8a7a63"),
        _ => new("b8963e"),
    };

    private static Color TintOf(CardView card) => Tint(!card.Land ? card.Color
        : card.Subtype.Contains("Mountain") ? "R" : card.Subtype.Contains("Plains") ? "W" : card.Subtype.Contains("Island") ? "U"
        : card.Subtype.Contains("Swamp") ? "B" : card.Subtype.Contains("Forest") ? "G" : "");

    private static Font Fonts(string file, int weight) => new FontVariation
    {
        BaseFont = GD.Load<FontFile>($"res://Fonts/{file}"),
        VariationOpentype = new() { [TextServerManager.GetPrimaryInterface().NameToTag("weight")] = weight },
    };

    // -- Painting -----------------------------------------------------------------------------------
    // The old border look, used from 1993 to 2003: name, cost, type and strength sit straight on a
    // mottled frame in light, shadowed letters.

    private static readonly Color Light = new("fbf3e2");
    private static readonly Color Ink = new("17100b");

    private sealed record FrameLook(Color Base, Color Fleck, Color Paper, float Cloudy = 1, float Emboss = 0, Color Trim = default);

    private static FrameLook LookOf(CardView card) => card.Land
        ? new(new("4b4747"), new("7d7775"), TintOf(card).Lerp(new("f6c9a0"), 0.5f), Trim: TintOf(card).Lerp(new("e0506a"), 0.3f))
        : card.Color switch
        {
            "W" => new(new("a99a85"), new("dccfba"), new("ebe8e3"), Emboss: 1),
            "U" => new(new("24598c"), new("4f8fc0"), new("bfd3e0")),
            "B" => new(new("25211f"), new("4a4340"), new("b5a58c")),
            "R" => new(new("8a1f33"), new("b83a4c"), new("cf9187"), Cloudy: 0),
            "G" => new(new("2c5230"), new("55804c"), new("c3cfae")),
            "" => new(new("65432a"), new("946a43"), new("c9b190")),
            _ => new(new("9a7a2c"), new("d0ae55"), new("e6d8ad")),
        };

    [GeneratedRegex(@"\s*\([^)]*\)")]
    private static partial Regex Reminder();

    private static readonly Rect2 Nowhere = new(-500, -500, 1, 1);

    /// <summary>Basic lands read "T: Add R." in the card data. The old cards spelled it out. The data has -- for a dash.</summary>
    private static string TextOf(CardView card) =>
        card.Subtype.StartsWith("Basic") ? $"Tap to add {{{card.Text.TrimEnd('.')[^1..]}}} to your mana pool." : card.Text.Replace("--", "\u2014");

    /// <summary>Stands where a card without art has no rules text either.</summary>
    private static string KindOf(CardView card) => card.Subtype.Length > 0 ? card.Subtype : card.Type;

    /// <summary>The rules text without reminders, unless there is nothing else, as on a Taiga.</summary>
    private static string Brief(CardView card)
    {
        var text = TextOf(card);
        return Reminder().Replace(text, "") is { Length: > 0 } brief ? brief : text.Length > 0 ? text.Trim('(', ')') : KindOf(card);
    }

    private static void PaintFull(Painter p, CardView card, Texture2D? art, string? artist)
    {
        if (card.Id == "face_down") { PaintBack(p); return; }
        // Without art, the rules text gets its room too, and the type goes above it.
        // A card with a lot to say gives up some of its art, so that the words stay large enough to read.
        var tall = card.Text.Length > 110 ? 90 : 0;
        var window = art is null ? Nowhere : new Rect2(58, 74, 396, 318 - tall);
        var box = art is null ? new Rect2(58, 118, 396, 514) : new(58, 432 - tall, 396, 200 + tall);
        p.OldFrame(LookOf(card), 24, window, box);
        if (art is not null) p.Art(window, art);

        var pips = Pips(card.Cost);
        p.Raised(NameFont, card.Name, new(44, 61), 418 - pips.Count * 31, 34);
        for (var i = 0; i < pips.Count; i++) p.Pip(new(459 - (pips.Count - 1 - i) * 31, 50), 14, pips[i]);

        var dash = card.Subtype.Length > 0 ? " - " : "";
        p.Raised(Body, card.Land ? $"{(card.Subtype.StartsWith("Basic") ? "Basic Land" : "Land")}{dash}{card.Subtype.Replace("Basic ", "")}" : $"{card.Type}{dash}{card.Subtype}", new(54, art is null ? 102 : 419 - tall), 400, 27);

        var text = art is null && card.Text.Length == 0 ? KindOf(card) : TextOf(card);
        // Reminder text only repeats the rules. A crowded card is easier to read without it.
        if (text.Length > 140) text = Reminder().Replace(text, "");
        p.Paragraph(Body, text, box.Grow(-10), Ink, art is null ? 56 : 48);
        if (artist is { Length: > 0 }) p.Raised(Body, $"Illus. {artist}", new(54, 666), 290, 24);
        if (card.Creature) p.Raised(BodyBold, card.Strength, new(350, 672), 118, 40, HorizontalAlignment.Right);
    }

    private static void PaintTile(Painter p, CardView card, Texture2D? art)
    {
        if (card.Id == "face_down")
        {
            // The middle of the back.
            p.DrawSetTransform(new(0, (TileSize.Y - FullSize.Y) / 2f));
            PaintBack(p);
            return;
        }
        // Creatures get a deeper lower edge, where CardNode writes their current strength.
        var window = new Rect2(30, 72, 452, card.Creature ? 292 : 334);
        p.OldFrame(LookOf(card), 12, art is null ? Nowhere : window, art is null ? window : new());
        if (art is not null) p.Art(window, art);
        // What the card does, so that nobody has to hold up each one to read it. Every word counts here.
        else p.Paragraph(BodyBold, Brief(card), window.Grow(-12), Ink, 58);
        p.Raised(NameFont, card.Name, new(32, 57), 448, 46);
    }

    private static void PaintBack(Painter p)
    {
        p.Box(new(0, 0, 512, 716), new("0d0a0b"), 0);
        p.Box(new(16, 16, 480, 684), new("5a3a1c"), 20);
        p.Box(new(30, 30, 452, 656), new("241a2b"), 14, new("b98a3c"), 3);
        var centre = new Vector2(256, 358);
        for (var i = 0; i < 3; i++) p.DrawArc(centre, 92 + i * 44, 0, Mathf.Tau, 96, new Color("b98a3c", 0.75f - i * 0.2f), 5 - i, true);
        for (var i = 0; i < 5; i++)
        {
            var angle = -Mathf.Pi / 2 + i * Mathf.Tau / 5;
            var at = centre + Vector2.FromAngle(angle) * 136;
            p.DrawLine(centre, at, new Color("b98a3c", 0.4f), 3, true);
            p.DrawCircle(at, 27, new("b98a3c"), true, -1, true);
            p.DrawCircle(at, 23, Tint("WUBRG"[i].ToString()), true, -1, true);
        }
        p.DrawCircle(centre, 44, new("b98a3c"), true, -1, true);
        p.DrawCircle(centre, 38, new("3a2a45"), true, -1, true);
    }

    /// <summary>A row of mana symbols, for the screen rather than a card.</summary>
    public static Control ManaRow(Func<string> mana, float radius) => new Painter
    {
        Paint = p => { for (var i = 0; i < mana().Length; i++) p.Pip(new(radius * (1.2f + i * 2.3f), radius * 1.2f), radius, mana()[i].ToString()); },
        MouseFilter = Control.MouseFilterEnum.Ignore,
    };

    private static List<string> Pips(string cost)
    {
        var pips = new List<string>();
        foreach (var c in cost)
        {
            if (char.IsDigit(c) && pips.Count > 0 && pips[^1].All(char.IsDigit)) pips[^1] += c;
            else pips.Add(c.ToString());
        }
        return pips;
    }

    private sealed partial class Painter : Control
    {
        public required Action<Painter> Paint { get; init; }
        public override void _Draw() => Paint(this);

        public void Box(Rect2 rect, Color color, int radius, Color? border = null, int width = 0)
        {
            var box = new StyleBoxFlat { BgColor = color, BorderColor = border ?? color };
            box.SetCornerRadiusAll(radius);
            box.SetBorderWidthAll(width);
            DrawStyleBox(box, rect);
        }

        public void Frame(Rect2 rect, Color color, float width) => DrawRect(rect, color, false, width);

        public void Line(Font font, string text, Vector2 at, float width, int size, Color color, HorizontalAlignment align = HorizontalAlignment.Left)
        {
            while (size > 12 && font.GetStringSize(text, HorizontalAlignment.Left, -1, size).X > width) size--;
            DrawString(font, at, text, align, width, size, color);
        }

        public void OldFrame(FrameLook look, float border, Rect2 window, Rect2 box)
        {
            var paint = new ShaderMaterial { Shader = Held.Load<Shader>("res://Shaders/old_frame.gdshader") }.Kept();
            paint.SetShaderParameter("card", Size);
            paint.SetShaderParameter("border", border);
            paint.SetShaderParameter("window", new Vector4(window.Position.X, window.Position.Y, window.Size.X, window.Size.Y));
            paint.SetShaderParameter("box", new Vector4(box.Position.X, box.Position.Y, box.Size.X, box.Size.Y));
            paint.SetShaderParameter("base", look.Base);
            paint.SetShaderParameter("fleck", look.Fleck);
            paint.SetShaderParameter("paper", look.Paper);
            paint.SetShaderParameter("cloudy", look.Cloudy);
            paint.SetShaderParameter("emboss", look.Emboss);
            paint.SetShaderParameter("trim", look.Trim);
            AddChild(new ColorRect { Size = Size, Material = paint, ShowBehindParent = true });
        }

        /// <summary>Light letters with a hard dark shadow, as printed straight onto the old frame.</summary>
        public void Raised(Font font, string text, Vector2 at, float width, int size, HorizontalAlignment align = HorizontalAlignment.Left)
        {
            var shadow = new Color(0.05f, 0.03f, 0.02f, 0.9f);
            foreach (var by in new[] { new Vector2(3, 3), new(1.5f, 1.5f), new(-1, 1), new(1, -1) }) Line(font, text, at + by, width, size, shadow, align);
            Line(font, text, at, width, size, Light, align);
        }

        /// <summary>Rules text, as large as fits, with mana symbols drawn in place of {R}.</summary>
        public void Paragraph(Font font, string text, Rect2 area, Color color, int largest)
        {
            // Short text is printed large and centred. Longer text fills the box from the left.
            var centred = text.Length < 80;
            var size = centred ? largest : largest * 3 / 4;
            List<(string Word, Vector2 At)> words;
            float height;
            while (true)
            {
                (words, height) = Wrap(font, text, area.Size.X, size, centred);
                if (height <= area.Size.Y || size <= 12) break;
                size--;
            }
            var top = area.Position + new Vector2(0, (area.Size.Y - height) / 2 + font.GetAscent(size));
            foreach (var (word, at) in words)
            {
                var x = 0f;
                foreach (var part in Parts(word))
                {
                    if (part[0] == '{') Pip(top + at + new Vector2(x + size * 0.42f, -size * 0.3f), size * 0.38f, part[1..^1]);
                    else DrawString(font, top + at + new Vector2(x, 0), part, HorizontalAlignment.Left, -1, size, color);
                    x += Width(font, part, size);
                }
            }
        }

        private static string[] Parts(string word) => Symbol().Split(word).Where(part => part.Length > 0).ToArray();
        private static float Width(Font font, string part, int size) =>
            part[0] == '{' ? size * 0.84f : font.GetStringSize(part, HorizontalAlignment.Left, -1, size).X;

        private static (List<(string, Vector2)>, float) Wrap(Font font, string text, float width, int size, bool centred)
        {
            var words = new List<(string, Vector2)>();
            var space = font.GetStringSize(" ", HorizontalAlignment.Left, -1, size).X;
            var line = font.GetHeight(size) * 0.92f;
            var pen = Vector2.Zero;
            var first = 0;
            void EndLine()
            {
                var spare = centred ? (width - pen.X + space) / 2 : 0;
                for (; first < words.Count; first++) words[first] = (words[first].Item1, words[first].Item2 + new Vector2(spare, 0));
            }
            foreach (var paragraph in text.Split('\n'))
            {
                foreach (var word in paragraph.Split(' '))
                {
                    var wide = Parts(word).Sum(part => Width(font, part, size));
                    if (pen.X > 0 && pen.X + wide > width)
                    {
                        EndLine();
                        pen = new(0, pen.Y + line);
                    }
                    words.Add((word, pen));
                    pen.X += wide + space;
                }
                EndLine();
                pen = new(0, pen.Y + line * 1.18f);
            }
            return (words, pen.Y - line * 0.18f);
        }

        [GeneratedRegex(@"(\{\w\})")]
        private static partial Regex Symbol();

        public void Pip(Vector2 at, float radius, string symbol)
        {
            DrawCircle(at + new Vector2(-1, 1.5f) * radius * 0.09f, radius * 1.04f, new(0, 0, 0, 0.75f), true, -1, true);
            DrawCircle(at, radius, symbol switch { "W" => new("f1ecdf"), "R" => new("e9b39a"), "U" => new("6aa6d8"), "B" => new("8d8580"), "G" => new("5f9a62"), _ => new("b9b2a6") }, true, -1, true);
            switch (symbol)
            {
                case "W": Sun(at, radius); break;
                case "R": Flame(at, radius); break;
                case "U": Drop(at, radius); break;
                case "B": Skull(at, radius); break;
                case "G": Tree(at, radius); break;
                case "C": Diamond(at, radius); break;
                default:
                    DrawString(NameFont, at + new Vector2(-radius, radius * 0.6f), symbol, HorizontalAlignment.Center, radius * 2, (int)(radius * 1.75f), Ink);
                    break;
            }
        }

        private void Sun(Vector2 at, float radius)
        {
            var gold = new Color("1d1814");
            for (var i = 0; i < 8; i++)
            {
                var ray = Vector2.FromAngle(i * Mathf.Tau / 8);
                var side = ray.Orthogonal() * radius * 0.17f;
                DrawColoredPolygon([at + ray * radius * 0.42f + side, at + ray * radius * 0.88f, at + ray * radius * 0.42f - side], gold);
            }
            DrawCircle(at, radius * 0.43f, gold, true, -1, true);
            DrawCircle(at, radius * 0.30f, new("f1ecdf"), true, -1, true);
        }

        private void Flame(Vector2 at, float radius)
        {
            Vector2[] flame = [new(0.05f, -0.86f), new(0.16f, -0.42f), new(0.46f, -0.58f), new(0.42f, -0.18f), new(0.66f, 0.16f), new(0.5f, 0.56f),
                new(0.1f, 0.78f), new(-0.32f, 0.7f), new(-0.58f, 0.34f), new(-0.5f, -0.08f), new(-0.3f, -0.3f), new(-0.2f, 0.02f), new(-0.12f, -0.44f)];
            Vector2[] heart = [new(0.08f, -0.16f), new(0.3f, 0.2f), new(0.16f, 0.52f), new(-0.14f, 0.54f), new(-0.26f, 0.26f)];
            DrawColoredPolygon([.. flame.Select(v => at + v * radius)], new("1d120f"));
            DrawColoredPolygon([.. heart.Select(v => at + v * radius)], new("c4502f"));
        }

        private void Drop(Vector2 at, float radius)
        {
            // Round below, and drawn out to a point above.
            Vector2[] Shape(float size, Vector2 middle) => [at + (middle + new Vector2(0, -1.95f * size)) * radius,
                .. Enumerable.Range(0, 25).Select(i => at + (middle + Vector2.FromAngle(Mathf.DegToRad(-32 + i * 244 / 24f)) * size) * radius)];
            DrawColoredPolygon(Shape(0.5f, new(0, 0.24f)), new("0e1a2a"));
            DrawArc(at + new Vector2(0, 0.24f) * radius, radius * 0.31f, Mathf.DegToRad(75), Mathf.DegToRad(165), 12, new("9cc8ec"), radius * 0.11f, true);
        }

        private void Skull(Vector2 at, float radius)
        {
            var (bone, hole) = (new Color("120e10"), new Color("a59c96"));
            DrawCircle(at + new Vector2(0, -0.17f) * radius, radius * 0.58f, bone, true, -1, true);
            DrawRect(new(at + new Vector2(-0.32f, 0.2f) * radius, new Vector2(0.64f, 0.52f) * radius), bone);
            foreach (var side in new[] { -1, 1 })
            {
                DrawCircle(at + new Vector2(side * 0.24f, -0.1f) * radius, radius * 0.17f, hole, true, -1, true);
                DrawLine(at + new Vector2(side * 0.11f, 0.46f) * radius, at + new Vector2(side * 0.11f, 0.72f) * radius, hole, radius * 0.07f, true);
            }
            DrawColoredPolygon([at + new Vector2(0, 0.08f) * radius, at + new Vector2(0.09f, 0.27f) * radius, at + new Vector2(-0.09f, 0.27f) * radius], hole);
        }

        private void Tree(Vector2 at, float radius)
        {
            var dark = new Color("0d1f10");
            foreach (var (x, y, size) in new[] { (0f, -0.42f, 0.36f), (-0.36f, -0.12f, 0.31f), (0.36f, -0.12f, 0.31f), (0f, 0f, 0.34f) })
                DrawCircle(at + new Vector2(x, y) * radius, radius * size, dark, true, -1, true);
            Vector2[] trunk = [new(-0.1f, 0.2f), new(0.1f, 0.2f), new(0.13f, 0.56f), new(0.4f, 0.78f), new(-0.4f, 0.78f), new(-0.13f, 0.56f)];
            DrawColoredPolygon([.. trunk.Select(v => at + v * radius)], dark);
        }

        private void Diamond(Vector2 at, float radius)
        {
            Vector2[] Shape(float size) => [.. new Vector2[] { new(0, -0.8f), new(0.58f, 0), new(0, 0.8f), new(-0.58f, 0) }.Select(v => at + v * size * radius)];
            DrawColoredPolygon(Shape(1), new("1d1814"));
            DrawColoredPolygon(Shape(0.55f), new("b9b2a6"));
        }

        /// <summary>The card's art, cropped to fill.</summary>
        public void Art(Rect2 rect, Texture2D art)
        {
            var source = art.GetSize();
            var scale = Math.Max(rect.Size.X / source.X, rect.Size.Y / source.Y);
            var part = rect.Size / scale;
            DrawTextureRectRegion(art, rect, new((source - part) / 2, part));
        }
    }
}
