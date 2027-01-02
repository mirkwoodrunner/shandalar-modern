using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>
/// Every card on screen and where each one belongs. The director moves cards between zones as events
/// play. <see cref="Sync"/> then makes the board match the engine exactly, whatever was animated.
/// </summary>
public partial class Board : Node3D
{
    private static readonly Basis Flat = Basis.FromEuler(new(Mathf.DegToRad(-76), 0, 0));

    private readonly Dictionary<string, CardNode> _cards = [];
    private readonly Dictionary<string, MeshInstance3D> _libraries = [];
    private const float Creature = 1.28f;
    /// <summary>How much of a tucked Aura shows beside its host, in card widths.</summary>
    public const float Peek = 0.3f;

    private readonly Label3D _ante = new()
    {
        Text = "Ante", Font = CardFaces.Title, FontSize = 64, PixelSize = 0.0042f, Modulate = new("e2b765"), OutlineSize = 14, OutlineModulate = new(0, 0, 0, 0.7f),
        RotationDegrees = new(-90, 0, 0), Position = StakeSpot("o") + new Vector3(0, 0.02f, -0.72f), Visible = false,
    };
    private int _order;

    public required CardFaces Faces { get; init; }
    public required Camera3D Camera { get; init; }
    public DuelView? View { get; private set; }
    /// <summary>Blocks the player is choosing, before they are declared.</summary>
    public Dictionary<string, string[]> Blocks { get; } = [];
    public HashSet<string> Attacking { get; } = [];
    /// <summary>An attack is declared. Who has no part in it draws back.</summary>
    public bool InCombat { get; set; }
    public CardNode? Raised { get; set; }
    /// <summary>A hand card the player is dragging or aiming, which has left the fan.</summary>
    public CardNode? Held { get; set; }

    public IEnumerable<CardNode> Cards => _cards.Values;
    public CardNode? Find(string? iid) => iid is not null && _cards.TryGetValue(iid, out var card) ? card : null;

    public override void _Ready()
    {
        foreach (var who in new[] { "p", "o" })
        {
            var side = new StandardMaterial3D { AlbedoColor = new("2a1c12"), Roughness = 0.8f }.Kept();
            var pile = new MeshInstance3D { Mesh = new BoxMesh { Size = new(0.8f, 1, 1.12f), Material = side }.Kept() };
            pile.AddChild(new MeshInstance3D
            {
                Name = "Top",
                Mesh = new QuadMesh { Size = new(0.8f, 1.12f), Material = new StandardMaterial3D { AlbedoTexture = Faces.Back, Roughness = 0.6f }.Kept() }.Kept(),
                RotationDegrees = new(-90, 0, 0),
            });
            AddChild(pile);
            _libraries[who] = pile;
            SetLibrary(who, 40);
        }
        AddChild(_ante);
        GetViewport().SizeChanged += Layout;
    }

    public override void _ExitTree() => GetViewport().SizeChanged -= Layout;

    public static Vector3 PlayerSpot(string who) => who == "p" ? new(0, 0.45f, 2.5f) : new(0, 0.45f, -3.35f);
    /// <summary>How far down the table someone's creatures lie.</summary>
    public static float CreatureRow(string who) => who == "p" ? 0.98f : -1.55f;
    private static Vector3 LibrarySpot(string who) => who == "p" ? new(6.2f, 0, 0.1f) : new(6.3f, 0, -3.3f);
    /// <summary>The two stakes lie side by side, across the table from the libraries.</summary>
    private static Vector3 StakeSpot(string who) => new(-6.35f, 0.02f, who == "p" ? 0.62f : -0.62f);
    public Transform3D LibraryTop(string who) => new(new Basis(Vector3.Right, Mathf.Pi / 2).Scaled(Vector3.One * 0.8f), LibrarySpot(who) + Vector3.Up * 0.6f);

    /// <summary>What to call a target: "you", "your Grizzly Bears", "your opponent" or "opponent's Grizzly Bears".</summary>
    public string Named(string target) => target switch
    {
        "p" => "you",
        "o" => "your opponent",
        _ => $"{(Find(target)?.Who == "p" ? "your" : "opponent's")} {Find(target)?.Data?.Name ?? "card"}",
    };

    public CardNode Add(string iid, string who, Zone zone, CardView? data)
    {
        var card = new CardNode { Iid = iid, Name = iid, Who = who };
        _cards[iid] = card;
        AddChild(card);
        card.SetFace(Faces, data);
        Put(card, zone, who);
        return card;
    }

    public void Put(CardNode card, Zone zone, string? who = null)
    {
        // Lands never reach the stack, where a spell leaves the player's hand.
        if (card == Held) Held = null;
        card.Zone = zone;
        card.Who = who ?? card.Who;
        card.Order = _order++;
    }

    /// <summary>Makes these stand out from the cards beside them, as the targets of something, and no others.</summary>
    public void Mark(params string[] targets)
    {
        foreach (var card in _cards.Values) card.Marked = targets.Contains(card.Iid);
    }

    public void Remove(CardNode card)
    {
        _cards.Remove(card.Iid);
        // The mouse can still be on it.
        if (Raised == card) Raised = null;
        if (Held == card) Held = null;
        card.QueueFree();
    }

    /// <summary>Makes the board match the engine. Cards already in the right place don't notice.</summary>
    public void Sync(DuelView view)
    {
        View = view;
        var seen = new HashSet<string>();
        void Place(string iid, string who, Zone zone, CardView? data)
        {
            seen.Add(iid);
            var card = Find(iid);
            if (card is null)
            {
                card = Add(iid, who, zone, data);
                Layout();
                card.Place(card.Home);
                return;
            }
            if (card.Zone != zone || card.Who != who) Put(card, zone, who);
            card.SetFace(Faces, data);
        }

        foreach (var c in view.Battlefield) Place(c.Iid, c.Controller!, Zone.Battlefield, c);
        foreach (var c in view.You.Hand) Place(c.Iid, "p", Zone.Hand, c);
        foreach (var iid in view.Opponent.Hand)
        {
            var shown = view.Opponent.Shown?.FirstOrDefault(c => c.Iid == iid);
            Place(iid, "o", Zone.Hand, shown);
            Find(iid)!.Shown = shown is not null;
        }
        if (view.You.Top is { } yourTop) Place(yourTop.Iid, "p", Zone.Library, yourTop);
        if (view.Opponent.Top is { } theirTop) Place(theirTop.Iid, "o", Zone.Library, theirTop);
        foreach (var c in view.You.Graveyard) Place(c.Iid, "p", c.BesideHand ? Zone.Hand : Zone.Graveyard, c);
        foreach (var c in view.Opponent.Graveyard) Place(c.Iid, "o", Zone.Graveyard, c);
        // In the end the winner has both.
        foreach (var c in view.Ante?.Yours ?? []) Place(c.Iid, view.Victor ?? "p", Zone.Ante, c);
        foreach (var c in view.Ante?.Theirs ?? []) Place(c.Iid, view.Victor ?? "o", Zone.Ante, c);
        foreach (var item in view.Stack) Place(item.Ability ? item.Id : item.Card.Iid, item.Who, Zone.Stack, item.Card);
        foreach (var card in _cards.Values.Where(c => !seen.Contains(c.Iid)).ToList()) Remove(card);

        Attacking.Clear();
        Attacking.UnionWith(view.Battlefield.Where(c => c.Attacking).Select(c => c.Iid));
        InCombat = Attacking.Count > 0;
        Blocks.Clear();
        foreach (var c in view.Battlefield.Where(c => c.Blocking.Length > 0)) Blocks[c.Iid] = c.Blocking;
        SetLibrary("p", view.You.Library);
        SetLibrary("o", view.Opponent.Library);
        Layout();
    }

    public void SetLibrary(string who, int cards)
    {
        var height = Math.Max(0.02f, cards * 0.013f);
        var pile = _libraries[who];
        pile.Visible = cards > 0;
        ((BoxMesh)pile.Mesh).Size = new(0.8f, height, 1.12f);
        pile.Position = LibrarySpot(who) + Vector3.Up * height / 2;
        pile.GetNode<Node3D>("Top").Position = new(0, height / 2 + 0.002f, 0);
    }

    /// <summary>What this Aura is on, if that is on the table too.</summary>
    private CardNode? HostOf(CardNode card) => card.OnTable && Find(card.AttachedTo) is { OnTable: true } host && host != card ? host : null;
    private List<CardNode> AurasOn(CardNode host) => _cards.Values.Where(c => c.Host == host).OrderBy(c => c.Order).ToList();

    private List<CardNode> In(Zone zone, string who, Func<CardNode, bool>? where = null) =>
        _cards.Values.Where(c => c.Zone == zone && c.Who == who && (where?.Invoke(c) ?? true)).OrderBy(c => c.Order).ToList();

    /// <summary>Works out where every card belongs. Cards find their own way there.</summary>
    public void Layout()
    {
        foreach (var card in _cards.Values) card.Host = HostOf(card);
        foreach (var who in new[] { "p", "o" })
        {
            var front = who == "p" ? -1f : 1f;
            LayCreatures(who, front);
            LayLands(who);
            LayRow(In(Zone.Battlefield, who, c => c is { Host: null, Data: { Land: false, Creature: false } }), new(2.55f, 0.03f, who == "p" ? 2.42f : -3.2f), 1.1f, 2.7f, 0.84f);
            // With Field of Dreams in play, the top card lies face up.
            foreach (var top in In(Zone.Library, who))
                top.Home = new(new Basis(Vector3.Right, -Mathf.Pi / 2).Scaled(Vector3.One * 0.8f), LibrarySpot(who) + Vector3.Up * (((BoxMesh)_libraries[who].Mesh).Size.Y + 0.02f));
            var grave = In(Zone.Graveyard, who);
            for (var i = 0; i < grave.Count; i++)
            {
                var spot = new Vector3(who == "p" ? 6.2f : 6.3f, 0.02f + i * 0.012f, who == "p" ? 1.4f : -2);
                grave[i].Home = new(new Basis(Vector3.Right, -Mathf.Pi / 2).Rotated(Vector3.Up, Mathf.Sin(i * 2.4f) * 0.07f).Scaled(Vector3.One * 0.8f), spot);
            }
        }
        foreach (var who in new[] { "p", "o" })
        {
            var stake = In(Zone.Ante, who);
            _ante.Visible |= stake.Count > 0;
            for (var i = 0; i < stake.Count; i++)
                stake[i].Home = new(new Basis(Vector3.Right, -Mathf.Pi / 2).Scaled(Vector3.One * 0.78f), StakeSpot(who) + new Vector3(i * 0.3f, i * 0.012f, 0));
        }
        foreach (var host in _cards.Values.Where(c => c.OnTable && c.Host is null)) LayAuras(host);
        LayHand();
        var stack = _cards.Values.Where(c => c.Zone == Zone.Stack).OrderBy(c => c.Order).ToList();
        for (var i = 0; i < stack.Count; i++)
        {
            var back = stack.Count - 1 - i;
            stack[i].Home = Facing(new(2.3f - back * 0.32f, 0.42f + back * 0.18f, -6.1f - back * 0.1f), -3 + back * 3, stack[i].Iid == stack[i].Data?.Iid ? 1.32f : 0.86f);
        }
    }

    private void LayCreatures(string who, float front)
    {
        var row = In(Zone.Battlefield, who, c => c is { Host: null, Data.Creature: true });
        // A band stands together, where its first member would.
        row = row.OrderBy(c => c.Data!.Band is { } band ? row.FindIndex(o => o.Data!.Band == band) : row.IndexOf(c)).ToList();
        // So do two attackers with the same blocker.
        foreach (var two in Blocks.Values.Where(b => b.Length > 1))
        {
            if (row.Find(c => c.Iid == two[0]) is not { } first || row.Find(c => c.Iid == two[1]) is not { } second) continue;
            row.Remove(second);
            row.Insert(row.IndexOf(first) + 1, second);
        }
        var attacking = row.Any(c => Attacking.Contains(c.Iid));
        if (attacking && InCombat) LayAttackers(who, front, row.Where(c => Attacking.Contains(c.Iid)).ToList());
        // In a fight, those with no part in it are smaller and further back, so that nothing lies over the fighters.
        var idle = row.Where(c => !InCombat || (!Attacking.Contains(c.Iid) && !Blocks.ContainsKey(c.Iid))).ToList();
        var scale = InCombat ? Creature * 0.75f : Creature;
        var places = Spread(idle, InCombat ? 1.34f : 1.78f, 10.4f, scale);
        for (var i = 0; i < idle.Count; i++)
        {
            var card = idle[i];
            var at = new Vector3(places[i], 0.03f, CreatureRow(who) - (InCombat ? front * (who == "p" ? 0.45f : 0.75f) : 0));
            // While the player is still choosing attackers, they only step forward.
            if (!InCombat && Attacking.Contains(card.Iid)) at += new Vector3(0, 0.22f, front * 0.52f);
            card.Home = OnTable(card, at, scale);
        }
    }

    /// <summary>
    /// The attackers, each with room for all who block it, and the blockers in front of them. With too many for the
    /// table they all get smaller, rather than lie over each other.
    /// </summary>
    private void LayAttackers(string who, float front, List<CardNode> attackers)
    {
        const float apart = 0.08f;
        var wide = CardNode.TileSize.X * Creature + apart;
        var blockers = Blocks.Keys.Select(Find).OfType<CardNode>().Where(c => c.Who != who && c is { OnTable: true, Host: null }).OrderBy(c => c.Order).ToList();
        // Whoever blocks two stands in front of the first of them.
        var groups = attackers.Select(a => blockers.Where(b => attackers.Find(x => Blocks[b.Iid].Contains(x.Iid)) == a).ToList()).ToList();
        var rooms = attackers.Select((a, i) => Math.Max(wide + AurasOn(a).Count * Peek * Creature,
            groups[i].Sum(b => wide + AurasOn(b).Count * Peek * Creature))).ToList();
        var fit = Math.Min(1, 10.4f / rooms.Sum());
        var left = -rooms.Sum() * fit / 2;
        for (var i = 0; i < attackers.Count; i++)
        {
            var middle = left + rooms[i] * fit / 2;
            left += rooms[i] * fit;
            var card = attackers[i];
            card.Home = OnTable(card, new(middle - AurasOn(card).Count * Peek * Creature * fit / 2, 0.25f, CreatureRow(who) + front * 0.62f), Creature * fit);
            var x = middle - groups[i].Sum(b => wide + AurasOn(b).Count * Peek * Creature) * fit / 2;
            foreach (var blocker in groups[i])
            {
                blocker.Home = OnTable(blocker, new(x + wide * fit / 2, 0.25f, CreatureRow(blocker.Who) - front * 0.55f), Creature * fit);
                x += (wide + AurasOn(blocker).Count * Peek * Creature) * fit;
            }
        }
    }

    private void LayLands(string who)
    {
        var lands = In(Zone.Battlefield, who, c => c is { Host: null, Data: { Land: true, Creature: false } });
        var centre = new Vector3(-3.6f, 0.03f, who == "p" ? 2.42f : -3.2f);
        var (widest, half) = (4.9f, 0.6f);
        if (who == "o" && View?.Rule is not null)
        {
            // The rule of a dungeon stands in the corner above them. They keep to the right of it.
            var away = -(Camera.GlobalTransform.AffineInverse() * centre).Z;
            var (from, to) = (Across(Hud.RuleWide, away) + half, centre.X + widest / 2);
            widest = Math.Min(widest, to - from);
            var wide = Math.Min(widest, lands.Sum(c => 1.08f + AurasOn(c).Count * Peek * 0.84f));
            centre.X = Math.Max(centre.X, from + wide / 2);
        }
        LayRow(lands, centre, 1.08f, widest, 0.84f);
    }

    /// <summary>
    /// Tucks the Auras of a card under its right side, each reaching a little further out than the one above
    /// it. They follow their host's place and tilt exactly, whether it attacks, blocks or is tapped.
    /// </summary>
    private void LayAuras(CardNode host)
    {
        const float smaller = 0.88f;
        var auras = AurasOn(host);
        for (var i = 0; i < auras.Count; i++)
        {
            var aside = CardNode.TileSize.X / 2 * (1 - smaller) + Peek * (i + 1);
            auras[i].Home = new(host.Home.Basis * Basis.FromScale(Vector3.One * smaller), host.Home * new Vector3(aside, 0.05f, -0.035f * (i + 1)));
            LayAuras(auras[i]);
        }
    }

    /// <summary>Where each card of a row goes from left to right, with room beside it for its Auras.</summary>
    private float[] Spread(List<CardNode> row, float spacing, float widest, float scale)
    {
        // A crowded row overlaps, but never over an Aura: the card before the next one keeps its full width and the Aura's.
        var auras = row.Select(c => AurasOn(c).Count * Peek * scale).ToList();
        var whole = auras.Select((a, i) => a > 0 && i < row.Count - 1 ? CardNode.TileSize.X * scale + a : 0).ToList();
        var others = whole.Count(w => w == 0);
        var taken = whole.Sum() + auras.Where((_, i) => whole[i] == 0).Sum();
        var step = others == 0 ? spacing : Math.Min(spacing, Math.Max(spacing * 0.3f, (widest - taken) / others));
        var rooms = whole.Select((w, i) => w > 0 ? Math.Max(w, spacing + auras[i]) : step + auras[i]).ToList();
        var left = -rooms.Sum() / 2;
        var places = new float[row.Count];
        for (var i = 0; i < row.Count; i++)
        {
            places[i] = left + Math.Min(spacing, rooms[i] - auras[i]) / 2;
            left += rooms[i];
        }
        return places;
    }

    private void LayRow(List<CardNode> row, Vector3 centre, float spacing, float widest, float scale)
    {
        var places = Spread(row, spacing, widest, scale);
        for (var i = 0; i < row.Count; i++)
        {
            row[i].Home = OnTable(row[i], centre + new Vector3(places[i], i * 0.012f, 0), scale);
        }
    }

    private Transform3D OnTable(CardNode card, Vector3 at, float scale)
    {
        var turned = card.Data is { Tapped: true } ? Flat * new Basis(Vector3.Back, Mathf.DegToRad(-13)) : Flat;
        // Lifted off the table by as much as lies under it.
        var lift = 0.12f + AurasOn(card).Count * 0.035f;
        return new(turned.Scaled(Vector3.One * scale), at + Vector3.Up * lift * scale);
    }

    /// <summary>The player's hand from left to right, and then what they can use from their graveyard.</summary>
    public List<CardNode> MyHand() => [.. In(Zone.Hand, "p").OrderBy(c => c.Data is { BesideHand: true })];

    private void LayHand()
    {
        var mine = MyHand().Where(c => c != Held).ToList();
        // What lies in the graveyard and can be used there comes last, after a gap as wide as one card.
        var gap = mine.FindIndex(c => c.Data is { BesideHand: true }) is > 0 and var first ? first : mine.Count;
        var last = gap < mine.Count ? mine.Count : mine.Count - 1;
        const float roomy = 0.86f;
        // Each card lies a little nearer than the one before it.
        var (from, to) = Room(6.5f - (last + 1) * 0.012f, 0.61f);
        var spacing = Math.Min(roomy, Math.Min(5.4f / Math.Max(1, last + 1), Math.Max(0.1f, (to - from) / Math.Max(1, last))));
        // In the middle, or as far to the left of it as the buttons in the corner need.
        var middle = Math.Min(0, to - last / 2f * spacing);
        var raised = Raised is null ? -1 : mine.IndexOf(Raised);
        var large = Room(5.9f, 0.68f);
        for (var i = 0; i < mine.Count; i++)
        {
            var aside = (i + (i >= gap ? 1 : 0) - last / 2f) * spacing;
            var x = middle + aside;
            // The arc follows the distance, not the count, or the outer cards of a large hand sink below the screen.
            var arc = aside / roomy;
            Transform3D At(float across) => Facing(new(across, -2.08f - arc * arc * 0.022f, -6.5f + i * 0.012f), -arc * 2.6f, 1.02f);
            mine[i].Rest = At(x);
            // Neighbours make room for the raised card.
            if (raised >= 0 && i != raised) x = Math.Max(from, Math.Min(to, x + Math.Sign(i - raised) * 0.34f / Math.Abs(i - raised)));
            mine[i].Home = i == raised ? Facing(new(Math.Max(large.From, Math.Min(large.To, x)), -1.19f, -5.9f), 0, 1.36f) : At(x);
        }
        var theirs = In(Zone.Hand, "o");
        for (var i = 0; i < theirs.Count; i++)
        {
            var off = i - (theirs.Count - 1) / 2f;
            var at = Facing(new(off * 0.42f, 2.62f + off * off * 0.012f, -7.4f - i * 0.01f), 180 + off * 3, 0.72f);
            // The ones that both players see show the player their face, the right way up and smaller, so their names are on the screen.
            theirs[i].Home = theirs[i].Shown ? Facing(new(off * 0.36f, 2.11f, -7.4f + i * 0.01f), 0, 0.48f) : new(at.Basis * new Basis(Vector3.Up, Mathf.Pi), at.Origin);
        }
    }

    /// <summary>
    /// How far to the left and right the middle of a card can be this far from the camera, so that all of it, half as
    /// wide as given, is on the screen and beside the buttons in the corner. Those are as wide on every screen.
    /// </summary>
    private (float From, float To) Room(float away, float half)
    {
        const float gap = 10;
        return (Across(gap, away) + half, Across(GetViewport().GetVisibleRect().Size.X - Hud.ActionsWide - gap, away) - half);
    }

    /// <summary>How far to the side of the camera's middle a pixel of the screen is, this far away.</summary>
    private float Across(float pixel, float away)
    {
        var screen = GetViewport().GetVisibleRect().Size;
        return (pixel - screen.X / 2) / (screen.Y / 2) * Mathf.Tan(Mathf.DegToRad(Camera.Fov / 2)) * away;
    }

    /// <summary>A place in front of the camera, facing it.</summary>
    public Transform3D Facing(Vector3 at, float degrees, float scale) =>
        Camera.GlobalTransform * new Transform3D(new Basis(Vector3.Back, Mathf.DegToRad(degrees)).Scaled(Vector3.One * scale), at);
}
