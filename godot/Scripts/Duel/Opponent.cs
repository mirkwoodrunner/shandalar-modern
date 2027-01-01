using System.Collections.Generic;
using Godot;

namespace ShandalarModern;

/// <summary>
/// Whoever the player fights, standing on the far side of the table between their hand and their library. The same
/// figure as on the map. It only looks alive: nothing here knows or changes anything about the duel.
/// </summary>
public partial class Opponent : Node3D
{
    // Between the end of their row of artifacts and their library, with room up to the edge of the picture.
    private static readonly Vector3 Spot = new(5.0f, 0.02f, -2.72f);
    private const float Lean = -50, Widest = 2.3f;

    /// <summary>How tall each one is drawn. Everybody not listed is as tall as a grown human.</summary>
    private static readonly Dictionary<string, float> Heights = new()
    {
        ["Arzakon"] = 2.4f, ["Fire Giant"] = 2.4f, ["Mountain Ogre"] = 2.2f, ["Ancient Wurm"] = 2.2f, ["Sylvara"] = 2.35f, ["Mortis"] = 2.25f, ["Pegasus Cavalry"] = 1.7f,
        ["Forest Spider"] = 1.2f, ["Goblin Raider"] = 1.45f, ["Risen Zombie"] = 1.7f, ["Reef Dancer"] = 1.8f,
        ["Queltosh"] = 2.3f, ["Alt-A-Kesh"] = 2.2f, ["Saltrem Tor"] = 2.35f, ["Aga Galneer"] = 2.4f, ["Kiska-Ra"] = 2.5f, ["Whim"] = 2.4f, ["Mandurang"] = 2.3f, ["Dracur"] = 2.4f, ["Prismat"] = 2.3f,
    };

    /// <summary>A dragon's wings may reach further than others are wide.</summary>
    private static readonly HashSet<string> Winged = ["Kiska-Ra", "Whim", "Mandurang", "Dracur", "Prismat"];

    /// <summary>Who stands for a deck when nobody with a figure of their own plays it.</summary>
    private static readonly Dictionary<string, string> Players = new()
    {
        ["BOSS_WHITE"] = "Delenia", ["BOSS_BLUE"] = "Xylos", ["BOSS_BLACK"] = "Mortis", ["BOSS_RED"] = "Karag", ["BOSS_GREEN"] = "Sylvara", ["FIVE_COLOR_BOMB"] = "Arzakon",
        ["WHITE_WEENIE"] = "High Priest", ["BLUE_CONTROL"] = "Thought Invoker", ["BLUE_TEMPO"] = "Tidal Sorcerer", ["BLACK_REANIMATOR"] = "Necromancer", ["BLACK_CONTROL"] = "Shadow Specter",
        ["MACHINES"] = "Iron Sentinel", ["RED_BURN"] = "War Mage", ["RED_AGGRO"] = "Goblin Raider", ["GREEN_STOMPY"] = "Summoner", ["ARTIFACT_CONTROL"] = "Iron Sentinel",
        ["PEGASUS_CAVALRY"] = "Pegasus Cavalry", ["KNIGHT_OF_THE_KEEP"] = "Knight of the Keep", ["HOLY_CRUSADER"] = "Holy Crusader", ["HIGH_PRIEST"] = "High Priest",
        ["REEF_DANCER"] = "Reef Dancer", ["TIDAL_SORCERER"] = "Tidal Sorcerer", ["XYLOSS_AGENT"] = "Xylos's Agent", ["THOUGHT_INVOKER"] = "Thought Invoker",
        ["RISEN_ZOMBIE"] = "Risen Zombie", ["SHADOW_SPECTER"] = "Shadow Specter", ["MORTISS_SHADE"] = "Mortis's Shade", ["NECROMANCER"] = "Necromancer",
        ["GOBLIN_RAIDER"] = "Goblin Raider", ["MOUNTAIN_OGRE"] = "Mountain Ogre", ["FIRE_GIANT"] = "Fire Giant", ["WAR_MAGE"] = "War Mage",
        ["FOREST_SPIDER"] = "Forest Spider", ["ELDER_DRUID"] = "Elder Druid", ["ANCIENT_WURM"] = "Ancient Wurm", ["SUMMONER"] = "Summoner",
        ["QUELTOSH"] = "Queltosh", ["ALT_A_KESH"] = "Alt-A-Kesh", ["SALTREM_TOR"] = "Saltrem Tor", ["AGA_GALNEER"] = "Aga Galneer",
        ["KISKA_RA"] = "Kiska-Ra", ["WHIM"] = "Whim", ["MANDURANG"] = "Mandurang", ["DRACUR"] = "Dracur", ["PRISMAT"] = "Prismat",
    };

    /// <summary>Everybody with a model.</summary>
    private static readonly HashSet<string> Known =
    [
        "Delenia", "Xylos", "Mortis", "Karag", "Sylvara", "Arzakon", "High Priest", "Thought Invoker", "Necromancer", "War Mage", "Summoner", "Pegasus Cavalry", "Knight of the Keep",
        "Holy Crusader", "Forest Spider", "Elder Druid", "Ancient Wurm", "Risen Zombie", "Shadow Specter", "Mortis's Shade", "Goblin Raider", "Mountain Ogre", "Fire Giant", "Reef Dancer",
        "Tidal Sorcerer", "Xylos's Agent", "Iron Sentinel", "Clockwork Guardian",
        "Queltosh", "Alt-A-Kesh", "Saltrem Tor", "Aga Galneer", "Kiska-Ra", "Whim", "Mandurang", "Dracur", "Prismat",
        // In the towns
        "Night Watchman", "Huntress", "Sea Captain", "Gravedigger", "Minstrel", "Blacksmith", "Cutpurse",
        "Delenia's Guard", "Xylos's Guard", "Mortis's Guard", "Karag's Guard", "Sylvara's Guard",
    ];

    private Node3D _lean = null!;
    private Figure _figure = null!;

    public required string Who { get; init; }

    /// <summary>The figure for an opponent. One soldier stands for all who hold a town for a mage. The guardian of a ruin has no figure, so their deck decides.</summary>
    public static string NameOf(string? foe, string deck)
    {
        foe = foe?.Replace("'s Garrison", "'s Guard").Replace("'s minion", "'s Guard");
        if (foe is not null) foe = Figure.Alike(foe);
        return foe is not null && Known.Contains(foe) ? foe : Players.GetValueOrDefault(deck.Replace("SC_", "").Replace("PM_", ""), "High Priest");
    }

    public override void _Ready()
    {
        Position = Spot;
        // The camera looks down on the table, so they lean back to be seen from the front.
        AddChild(_lean = new() { RotationDegrees = new(Lean, 0, 0) });
        var figure = _figure = new Figure { Alive = true, Who = Who, Color = new("5a4a78"), Facing = new(-0.3f, 1) };
        var size = new Node3D();
        _lean.AddChild(size);
        size.AddChild(figure);
        var box = Room(figure);
        size.Scale = Vector3.One * Mathf.Min(Heights.GetValueOrDefault(Who, 2.1f) / box.End.Y, (Winged.Contains(Who) ? 3.4f : Widest) / box.Size.X);
    }

    /// <summary>The space a figure takes up, without what circles around it.</summary>
    private static Aabb Room(Node3D figure)
    {
        Aabb? all = null;
        foreach (var node in figure.FindChildren("*", "MeshInstance3D", owned: false))
        {
            var mesh = (MeshInstance3D)node;
            if (mesh.Name.ToString().EndsWith("Crystals")) continue;
            var at = mesh.Transform;
            for (var up = mesh.GetParent<Node3D>(); ; up = up.GetParent<Node3D>())
            {
                at = up.Transform * at;
                if (up == figure) break;
            }
            var part = at * mesh.GetAabb();
            all = all?.Merge(part) ?? part;
        }
        return all ?? new(Vector3.Zero, Vector3.One);
    }

    /// <summary>A grand spell, or a strong attack. The small plays pass without a gesture, or it would mean nothing.</summary>
    public void Cast() => _figure.Act(Figure.Gesture.Cast);
    public void Strike() => _figure.Act(Figure.Gesture.Strike);
    public void Triumph() => _figure.Act(Figure.Gesture.Triumph);

    /// <summary>A heavy blow makes them recoil.</summary>
    public void Flinch(int damage)
    {
        if (damage < Director.Big) return;
        _figure.Act(Figure.Gesture.Hurt);
        var back = Mathf.Min(4 + damage * 1.6f, 16);
        var tween = CreateTween();
        tween.TweenProperty(_lean, "rotation_degrees", new Vector3(Lean - back, 0, back * 0.35f), 0.09).SetEase(Tween.EaseType.Out);
        tween.TweenProperty(_lean, "rotation_degrees", new Vector3(Lean, 0, 0), 0.5).SetTrans(Tween.TransitionType.Back).SetEase(Tween.EaseType.Out);
    }

    /// <summary>They have lost: they hang their head, fall over and sink into the ground.</summary>
    public void Fall()
    {
        _figure.Act(Figure.Gesture.Despair);
        var tween = CreateTween();
        tween.TweenInterval(0.45);
        tween.TweenProperty(_lean, "rotation_degrees", new Vector3(-88, 0, 12), 0.7).SetEase(Tween.EaseType.In).SetTrans(Tween.TransitionType.Quad);
        tween.TweenProperty(_lean, "position", new Vector3(0, -1.1f, 0), 1.1).SetEase(Tween.EaseType.In).SetTrans(Tween.TransitionType.Sine).SetDelay(0.25);
        tween.TweenProperty(this, "visible", false, 0);
    }
}
