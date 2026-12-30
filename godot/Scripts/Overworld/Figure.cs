using Godot;

namespace ShandalarModern;

/// <summary>Somebody on the map. Walks, sways and turns by itself. Only its spot comes from the journey.</summary>
public partial class Figure : Node3D
{
    private static readonly StandardMaterial3D Painted = new() { VertexColorUseAsAlbedo = true, VertexColorIsSrgb = true, Roughness = 0.75f };
    private static readonly StandardMaterial3D Burning = new() { VertexColorUseAsAlbedo = true, VertexColorIsSrgb = true, EmissionEnabled = true, Emission = new("ff6a1c"), EmissionEnergyMultiplier = 0.7f };

    private readonly Node3D _body = new();
    private readonly System.Collections.Generic.List<(Node3D Limb, float Phase, float Reach, float Lean)> _limbs = [];
    private readonly System.Collections.Generic.List<(Node3D Part, Vector3 Axis, float Speed, float Phase, float Reach)> _sways = [];
    private readonly System.Collections.Generic.List<(Node3D Boot, Vector3 Home, float Phase)> _boots = [];
    private Node3D? _spins;
    private GeometryInstance3D? _coils;
    private bool _floats;
    private bool _glides;
    private bool _swims;
    private float _stride;
    private float _pace;
    private float _time;

    private readonly string _who = "";
    public required string Who { get => _who; init => _who = Alike(value); }

    /// <summary>Enemies without a model of their own look like somebody else of their color.</summary>
    private static readonly System.Collections.Generic.Dictionary<string, string> Likenesses = new()
    {
        ["Priestess"] = "Knight of the Keep", ["Tusk Guardian"] = "Holy Crusader", ["Lord of Fate"] = "Holy Crusader", ["Arch Angel"] = "Pegasus Cavalry",
        ["Merfolk Shaman"] = "Reef Dancer", ["Sea Dragon"] = "Ancient Wurm", ["Winged Stallion"] = "Pegasus Cavalry",
        ["Undead Knight"] = "Risen Zombie", ["Mind Stealer"] = "Shadow Specter", ["Sedge Beast"] = "Mortis's Shade", ["Centaur Shaman"] = "Elder Druid",
        ["Nether Fiend"] = "Mortis's Shade",
        ["Sorcerer"] = "Goblin Raider", ["Goblin Warlord"] = "Goblin Raider", ["Centaur Warchief"] = "Mountain Ogre", ["Crag Hydra"] = "Ancient Wurm",
        ["Enchantress"] = "Elder Druid", ["Fungus Master"] = "Elder Druid", ["Beast Master"] = "Forest Spider", ["Ape Lord"] = "Mountain Ogre",
    };

    public static string Alike(string who) => System.Collections.Generic.CollectionExtensions.GetValueOrDefault(Likenesses, who, who);
    /// <summary>The figure's own color, for robes and shields.</summary>
    public required Color Color { get; init; }
    public bool Walking { get; set; }
    /// <summary>A foot comes down.</summary>
    public System.Action? Stepped { get; set; }
    public Vector2 Facing { get; set; } = new(0, 1);

    private MeshInstance3D Part(Sculptor shape, Node3D? parent = null, Material? material = null)
    {
        var part = new MeshInstance3D { Mesh = shape.Finish(material ?? Painted).Kept() };
        (parent ?? _body).AddChild(part);
        return part;
    }

    /// <summary>An arm or a leg that swings from its top end.</summary>
    private void Limb(Vector3 top, float length, float width, Color color, float phase, float reach, Sculptor? holds = null)
    {
        var limb = new Node3D { Position = top };
        _body.AddChild(limb);
        Part(new Sculptor().Box(new(0, -length / 2, 0), new(width, length, width), color), limb);
        if (holds is not null) Part(holds, limb);
        _limbs.Add((limb, phase, reach, 0));
    }

    public override void _Ready()
    {
        AddChild(_body);
        Color skin = new("d6a27c"), steel = new("b4bac4"), wood = new("5c4029");
        switch (Who)
        {
            case "You":
                // The robe reaches the ground, so only the boots step.
                if (Model("wizard", Steps(0.05f, 0.08f)))
                {
                    Boots();
                    Sway("Cloak", Vector3.Right, 0, 0, 0.03f);
                    break;
                }
                Robe(Color, new("e8c9a0"), wood, new("7fd0ff"), hood: true);
                break;
            case "Pegasus Cavalry":
                if (Model("pegasus_cavalry", ("Leg_FR", 0, 0.35f, 0.12f), ("Leg_HL", 0, 0.35f, 0), ("Leg_FL", Mathf.Pi, 0.35f, 0), ("Leg_HR", Mathf.Pi, 0.35f, -0.12f)))
                {
                    Sway("Wing_R", Vector3.Back, 2.6f, 0, 0.1f);
                    Sway("Wing_L", Vector3.Back, 2.6f, Mathf.Pi, 0.1f);
                    Sway("Tail", Vector3.Up, 1.7f, 0, 0.14f);
                    Sway("Head", Vector3.Right, 1.3f, 0, 0.04f);
                    break;
                }
                var coat = new Color("efeade");
                Part(new Sculptor().Box(new(0, 0.3f, 0), new(0.15f, 0.16f, 0.36f), coat).At(new(0, 0.34f, 0.15f), 0, 0.6f).Box(new(0, 0.1f, 0), new(0.08f, 0.24f, 0.1f), coat)
                    .At(new(0, 0.55f, 0.29f), 0, 0.35f).Box(Vector3.Zero, new(0.075f, 0.075f, 0.18f), coat).At(new(0, 0.3f, -0.18f), 0, -2.5f).Cone(0, 0.22f, 0.02f, 0.04f, new("cfc4ac"), 4)
                    .At(new(0, 0.37f, -0.02f)).Cone(0, 0.18f, 0.07f, 0.05f, steel, 7).Ball(new(0, 0.23f, 0), new(0.045f, 0.055f, 0.045f), steel, 7).Box(new(0, 0.1f, -0.06f), new(0.13f, 0.2f, 0.02f), Color));
                foreach (var side in new[] { -1, 1 })
                {
                    foreach (var z in new[] { -0.14f, 0.14f }) Limb(new(side * 0.05f, 0.24f, z), 0.24f, 0.04f, coat.Darkened(0.1f), side * z > 0 ? 0 : Mathf.Pi, 0.7f);
                    var wing = new Node3D { Position = new(side * 0.07f, 0.37f, 0.02f), RotationDegrees = new(0, 0, side * 28) };
                    _body.AddChild(wing);
                    Part(new Sculptor().Box(new(side * 0.15f, 0, -0.03f), new(0.3f, 0.018f, 0.15f), coat).Box(new(side * 0.34f, 0, -0.06f), new(0.12f, 0.014f, 0.1f), coat.Darkened(0.08f)), wing);
                }
                break;
            case "Knight of the Keep":
                if (!Model("knight_of_the_keep", Steps(0.12f, 0.08f, 0.22f, 0.12f, -0.04f))) Fighter(1, steel, steel, Color, steel, shield: true);
                break;
            case "Holy Crusader":
                if (!Model("holy_crusader", Steps(0.12f, 0.08f, 0.2f, 0.14f, -0.02f))) Fighter(1.15f, new("d9c27a"), new("d9c27a"), Color, steel, shield: true);
                break;
            case "Forest Spider":
                if (Model("forest_spider"))
                {
                    // Four legs step while the other four stand. The two sides turn opposite ways to go forward.
                    for (var i = 1; i <= 4; i++)
                    {
                        Sway($"Leg_R{i}", Vector3.Up, 0, i * Mathf.Pi, 0.24f);
                        Sway($"Leg_L{i}", Vector3.Up, 0, i * Mathf.Pi, 0.24f);
                    }
                    Sway("Abdomen", Vector3.Right, 1.8f, 0, 0.04f);
                    break;
                }
                var fur = new Color("3d4a24");
                Part(new Sculptor().Ball(new(0, 0.17f, -0.13f), new(0.15f, 0.13f, 0.18f), fur, 8).Ball(new(0, 0.15f, 0.1f), new(0.09f, 0.075f, 0.1f), fur.Lightened(0.12f), 7)
                    .Ball(new(-0.03f, 0.18f, 0.18f), Vector3.One * 0.018f, new("e23b2b"), 5).Ball(new(0.03f, 0.18f, 0.18f), Vector3.One * 0.018f, new("e23b2b"), 5));
                for (var i = 0; i < 8; i++)
                {
                    var side = i < 4 ? -1 : 1;
                    var leg = new Node3D { Position = new(side * 0.06f, 0.16f, 0.12f - i % 4 * 0.06f), RotationDegrees = new(0, side * (52 - i % 4 * 34), 0) };
                    _body.AddChild(leg);
                    var swing = new Node3D();
                    leg.AddChild(swing);
                    Part(new Sculptor().At(Vector3.Zero, side * Mathf.Pi / 2, 0.85f).Cone(0, 0.2f, 0.018f, 0.014f, fur, 4).At(new(side * 0.15f, 0.13f, 0), side * Mathf.Pi / 2, 2.6f).Cone(0, 0.33f, 0.014f, 0.004f, fur.Lightened(0.1f), 4), swing);
                    _limbs.Add((swing, i * Mathf.Pi * 0.75f, 0.35f, 0));
                }
                break;
            case "Elder Druid":
                if (Model("elder_druid", Steps(0.08f, 0.12f))) Boots();
                else Robe(new("4b5f33"), new("d9b48e"), wood, new("9be04e"), beard: new("d8d4c8"));
                break;
            case "Ancient Wurm":
                if (Model("ancient_wurm"))
                {
                    _glides = true;
                    Sway("Neck", Vector3.Back, 1.1f, 0, 0.05f);
                    Sway("Head", Vector3.Up, 0.8f, 1, 0.16f);
                    Sway("Jaw", Vector3.Right, 1.5f, 0, 0.07f);
                    // On the way the neck pumps, and the head stays level against it.
                    Sway("Neck", Vector3.Right, 0, 0, 0.07f);
                    Sway("Head", Vector3.Right, 0, Mathf.Pi, 0.06f);
                    _coils = _body.FindChild("*_Body", owned: false) as GeometryInstance3D;
                    if (_coils is not null) _coils.MaterialOverride = Slither;
                    break;
                }
                for (var i = 0; i < 7; i++)
                {
                    var size = 0.16f - i * 0.017f;
                    var ring = new Node3D { Position = new(0, 0, 0.2f - i * 0.13f) };
                    _body.AddChild(ring);
                    var shape = new Sculptor().Ball(new(0, size * 0.85f + (i == 0 ? 0.13f : i == 1 ? 0.06f : 0), 0), new(size, size * 0.95f, size), Color.Darkened(i % 2 * 0.18f), 8);
                    if (i == 0) shape.At(new(0, 0.27f, 0.13f), 0, 1.57f).Cone(-0.02f, 0.05f, 0.1f, 0.07f, new("7a2f2a"), 7).At(new(-0.08f, 0.37f, -0.03f), 0, -0.5f).Cone(0, 0.12f, 0.025f, 0, new("d8cfae"), 4).At(new(0.08f, 0.37f, -0.03f), 0, -0.5f).Cone(0, 0.12f, 0.025f, 0, new("d8cfae"), 4);
                    Part(shape, ring);
                    _limbs.Add((ring, i * 0.9f, -1, 0));
                }
                break;
            case "Risen Zombie":
                if (!Model("risen_zombie", Steps(0.08f, 0.08f, 0.28f, 0.38f, -0.09f))) Fighter(0.95f, new("5c6b4e"), new("8a9a72"), new("4a3d36"), null, reach: true);
                break;
            case "Shadow Specter":
                if (!Model("shadow_specter", Steps(0.35f, 0.35f, 0.25f, 0.32f, -0.18f))) Robe(new("1a1b1f"), new("050506"), null, new("050506"), hood: true);
                break;
            case "Mortis's Shade":
                if (!Model("mortis_shade", Steps(0, 0, 0.2f, 0.06f))) Robe(new("17131f"), new("050407"), new("38303f"), new("ff3d55"), hood: true, floats: true);
                break;
            case "Goblin Raider":
                if (!Model("goblin_raider", Steps(0.12f, 0.12f, 0.38f, 0.31f, 0.08f))) Fighter(0.75f, new("6b7d33"), new("7f9440"), new("7d3a22"), new("9a9a94"), ears: true);
                break;
            case "Mountain Ogre":
                if (!Model("mountain_ogre", Steps(0.06f, 0.2f, 0.24f, 0.2f, 0.06f))) Fighter(1.3f, new("a0714c"), new("b07e55"), new("5e4330"), wood, wide: 1.35f);
                break;
            case "Fire Giant":
                if (!Model("fire_giant", Steps(0.03f, 0.2f, 0.22f, 0.14f, 0.06f))) Fighter(1.5f, new("7a2a14"), new("c24a1d"), new("2f2523"), new("e8b04a"), wide: 1.2f, burning: true);
                break;
            case "Iron Sentinel":
                if (!Model("iron_sentinel", Steps(0.05f, 0.2f, 0.24f, 0.1f, -0.02f))) Fighter(1.3f, new("6a707c"), new("565c68"), new("454a55"), steel, wide: 1.25f);
                break;
            case "Clockwork Guardian":
                if (Model("clockwork_guardian", Steps(0.08f, 0.06f, 0.24f, 0.1f, -0.02f)))
                {
                    // The wheels in the chest turn to and fro, like those of a watch.
                    Sway("Gear_A", Vector3.Back, 2.4f, 0, 0.5f);
                    Sway("Gear_B", Vector3.Back, 2.4f, Mathf.Pi, 0.7f);
                    Sway("Gear_C", Vector3.Back, 2.4f, Mathf.Pi, 0.95f);
                    break;
                }
                Fighter(1.2f, new("a8803c"), new("c79a4a"), new("6b5230"), new("d8c08a"), shield: true);
                break;
            case "Shopkeeper" or "Innkeeper" or "Sage" or "Guildmaster" or "Smuggler" or "Gem Trader"
                or "Night Watchman" or "Huntress" or "Sea Captain" or "Gravedigger" or "Minstrel" or "Blacksmith" or "Cutpurse"
                or "Delenia's Guard" or "Xylos's Guard" or "Mortis's Guard" or "Karag's Guard" or "Sylvara's Guard":
                // The people of the towns stay where they are, so nothing of them walks.
                if (!Model(Who.ToLowerInvariant().Replace("'s", "").Replace(' ', '_'))) goto default;
                break;
            case "High Priest":
                if (!Model("high_priest", Steps(0.05f, 0.05f))) goto default;
                Boots();
                break;
            case "Thought Invoker":
                if (!Model("thought_invoker", Steps(0, 0.05f))) goto default;
                Boots();
                break;
            case "Necromancer":
                if (!Model("necromancer", Steps(0.08f, 0.1f))) goto default;
                Boots();
                break;
            case "Summoner":
                if (!Model("summoner", Steps(0.06f, 0.04f))) goto default;
                Boots();
                Sway("Glow", Vector3.Up, 0.9f, 0, 0.35f);
                break;
            case "War Mage":
                if (!Model("war_mage", Steps(0.08f, 0.06f, 0.25f, 0.12f, -0.02f))) goto default;
                Sway("Fire", Vector3.Up, 6, 0, 0.3f);
                break;
            case "Queltosh" or "Alt-A-Kesh" or "Saltrem Tor" or "Aga Galneer":
                Genie();
                break;
            case "Kiska-Ra" or "Whim" or "Mandurang" or "Dracur" or "Prismat":
                Dragon();
                break;
            case "Delenia" or "Xylos" or "Mortis":
                if (!Model(Who.ToLowerInvariant(), Steps(0.04f, 0.04f))) goto default;
                Boots();
                Sway("Glow", Who == "Xylos" ? Vector3.Up : Vector3.Right, Who == "Xylos" ? 0.7f : 1.3f, 0, Who == "Xylos" ? 1.2f : 0.09f);
                break;
            case "Karag":
                if (!Model("karag", Steps(0.05f, 0.1f, 0.22f))) goto default;
                break;
            case "Sylvara":
                if (!Model("sylvara", Steps(0.03f, 0.04f))) goto default;
                break;
            case "Arzakon":
                if (!Model("fivefold", Steps(0.03f, 0.03f))) goto default;
                _spins = _body.FindChild("*_Crystals", owned: false) as Node3D;
                break;
            case "Reef Dancer":
                if (Model("reef_dancer"))
                {
                    _floats = true; // She swims just above the ground.
                    _body.GetChild<Node3D>(0).Position = new(0, 0.05f, 0);
                    Sway("Tail", Vector3.Up, 1.9f, 0, 0.26f);
                    // She never holds still in the water: she looks about and turns her shoulders.
                    Sway("Head", Vector3.Up, 0.9f, 1, 0.3f);
                    Sway("Head", Vector3.Right, 1.7f, 0, 0.07f);
                    Sway("Body", Vector3.Up, 1.3f, 0, 0.14f);
                    // On the way her whole body weaves, and the tail swings against it.
                    Sway("Body", Vector3.Up, 0, 0, 0.2f);
                    Sway("Tail", Vector3.Up, 0, Mathf.Pi, 0.35f);
                    // To get ahead she beats her tail. Both hands hold the trident, so the arms must turn as one.
                    _swims = true;
                    Sway("Tail", Vector3.Right, 0, 0, 0.34f);
                    Sway("Arm_L", Vector3.Right, 0, 0.6f, 0.3f);
                    Sway("Arm_R", Vector3.Right, 0, 0.6f, 0.3f);
                    // Treading water, the trident rises and dips.
                    Sway("Arm_L", Vector3.Right, 1.9f, 1.2f, 0.12f);
                    Sway("Arm_R", Vector3.Right, 1.9f, 1.2f, 0.12f);
                    break;
                }
                Fighter(0.92f, new("3d8f95"), new("63b7ae"), new("2b5f86"), new("d7c98c"), fins: true);
                break;
            case "Tidal Sorcerer":
                if (!Model("tidal_sorcerer", Steps(0.08f, 0.12f))) goto default;
                Boots();
                break;
            case "Xylos's Agent":
                if (!Model("xylos_agent", Steps(0.08f, 0.35f, 0.25f, 0.32f, -0.18f))) goto default;
                break;
            default: Robe(Color, skin, wood, new("7fe3ff"), hood: Who != "Tidal Sorcerer", beard: Who == "Tidal Sorcerer" ? new("c9d9e4") : null); break;
        }
        Scale = Vector3.One * 0.92f;
        if (Alive) FindHands();
    }

    /// <summary>
    /// A model made in Blender, from Models/. Its parts are nodes of their own that turn at the shoulder, the hip and so
    /// on. False if Godot has not imported the file.
    /// </summary>
    private bool Model(string file, params (string Part, float Phase, float Reach, float Lean)[] moves)
    {
        if (Held.Load<PackedScene>($"res://Models/{file}.glb") is not { } scene) return false;
        var model = scene.Instantiate<Node3D>();
        model.Scale = Vector3.One * 0.33f; // The models are in meters.
        _body.AddChild(model);
        foreach (var (part, phase, reach, lean) in moves)
        {
            if (model.FindChild($"*_{part}", owned: false) is Node3D limb) _limbs.Add((limb, phase, reach, lean));
        }
        return true;
    }

    /// <summary>Lets a part of a model turn to and fro by itself, or with the steps if the speed is 0.</summary>
    private void Sway(string part, Vector3 axis, float speed, float phase, float reach)
    {
        if (_body.FindChild($"*_{part}", owned: false) is Node3D node) _sways.Add((node, axis, speed, phase, reach));
    }

    /// <summary>A genie hangs in the air on a column of smoke that winds to and fro, and is never quite still.</summary>
    private void Genie()
    {
        // His fists are on his hips, so Saltrem Tor's arms hardly move.
        var arms = Who == "Saltrem Tor" ? 0.02f : 0.11f;
        if (!Model(Who.ToLowerInvariant().Replace('-', '_').Replace(' ', '_'), Steps(arms, arms))) { Robe(Color, Color, null, new("7fe3ff"), floats: true); return; }
        _floats = _swims = true;
        _body.GetChild<Node3D>(0).Position = new(0, 0.05f, 0);
        Sway("Tail", Vector3.Up, 1.6f, 0, 0.34f);
        Sway("Tail", Vector3.Back, 1.1f, 1, 0.07f);
        Sway("Tail", Vector3.Up, 0, 0, 0.3f);
        Sway("Head", Vector3.Up, 0.8f, 1, 0.24f);
        Sway("Arm_R", Vector3.Back, 1.3f, 0, arms);
        Sway("Arm_L", Vector3.Back, 1.3f, Mathf.Pi, arms);
        foreach (var fire in new[] { "Glow", "Fire" }) Sway(fire, Vector3.Up, Who == "Queltosh" ? 3 : 1.4f, fire == "Fire" ? 2 : 0, 0.35f);
    }

    /// <summary>A dragon walks on four legs, with wings that beat and a tail that swings.</summary>
    private void Dragon()
    {
        (string, float, float, float)[] legs = [("Leg_FR", 0, 0.28f, 0), ("Leg_HL", 0, 0.28f, 0), ("Leg_FL", Mathf.Pi, 0.28f, 0), ("Leg_HR", Mathf.Pi, 0.28f, 0)];
        if (!Model(Who.ToLowerInvariant().Replace('-', '_'), legs)) { Fighter(1.5f, Color, Color, Color.Darkened(0.3f), null, ears: true, wide: 1.3f); return; }
        // Slow beats at rest. The white one's feathers are long, so its beat is the smallest.
        var beat = Who == "Kiska-Ra" ? 0.13f : 0.2f;
        Sway("Wing_R", Vector3.Back, 2.1f, 0, beat);
        Sway("Wing_L", Vector3.Back, 2.1f, Mathf.Pi, beat);
        Sway("Head", Vector3.Up, 0.7f, 1, 0.2f);
        Sway("Head", Vector3.Right, 1.3f, 0, 0.05f);
        Sway("Tail", Vector3.Up, 1.4f, 0, 0.22f);
        Sway("Tail", Vector3.Up, 0, Mathf.Pi / 2, 0.2f);
    }

    /// <summary>The steps of somebody whose robe reaches the ground.</summary>
    private void Boots()
    {
        foreach (var (part, phase) in new[] { ("Boot_R", Mathf.Pi / 2), ("Boot_L", -Mathf.Pi / 2) })
        {
            if (_body.FindChild($"*_{part}", owned: false) is Node3D boot) _boots.Add((boot, boot.Position, phase));
        }
    }

    private static readonly ShaderMaterial Slither = new() { Shader = Held.Load<Shader>("res://Shaders/slither.gdshader") };

    /// <summary>
    /// How somebody on two legs walks: how far the arms and the legs swing. Many models stand in mid-stride. The lean
    /// brings each leg under the hip to swing, or it would come through the clothes.
    /// </summary>
    private static (string, float, float, float)[] Steps(float right, float left, float legs = 0, float leanRight = 0, float leanLeft = 0) =>
        [("Arm_R", 0, right, 0), ("Arm_L", Mathf.Pi, left, 0), ("Leg_R", Mathf.Pi, legs, leanRight), ("Leg_L", 0, legs, leanLeft)];

    private void Robe(Color cloth, Color face, Color? staff, Color glow, bool hood = false, Color? beard = null, bool floats = false)
    {
        _floats = floats;
        var lift = floats ? 0.1f : 0;
        var body = new Sculptor().Cone(lift, 0.34f, 0.15f, 0.07f, cloth, 9).Cone(lift + 0.30f, 0.1f, 0.11f, 0.05f, cloth.Lightened(0.08f), 9);
        body.Ball(new(0, lift + 0.44f, 0.015f), new(0.055f, 0.065f, 0.055f), face, 8);
        if (hood) body.At(new(0, lift + 0.40f, -0.018f), 0, -0.22f).Cone(0, 0.17f, 0.088f, 0, cloth.Darkened(0.15f), 8);
        else body.At(Vector3.Zero).Cone(lift + 0.47f, 0.06f, 0.06f, 0.02f, beard ?? cloth, 8);
        if (beard is { } hair) body.At(new(0, lift + 0.41f, 0.06f), 0, 2.9f).Cone(0, 0.13f, 0.035f, 0, hair, 5);
        if (floats) body.At(Vector3.Zero).Ball(new(-0.022f, lift + 0.45f, 0.062f), Vector3.One * 0.011f, glow, 5).Ball(new(0.022f, lift + 0.45f, 0.062f), Vector3.One * 0.011f, glow, 5);
        Part(body);
        Limb(new(-0.09f, lift + 0.35f, 0.02f), 0.17f, 0.045f, cloth.Darkened(0.08f), 0, 0.5f);
        if (staff is not { } wood) return;
        Part(new Sculptor().Box(new(0.145f, lift + 0.29f, 0.07f), new(0.018f, 0.58f, 0.018f), wood).Box(new(0.11f, lift + 0.29f, 0.055f), new(0.09f, 0.045f, 0.045f), cloth.Darkened(0.08f)));
        Part(new Sculptor().Ball(new(0.145f, lift + 0.61f, 0.07f), Vector3.One * 0.034f, glow, 7), null,
            new StandardMaterial3D { AlbedoColor = glow, EmissionEnabled = true, Emission = glow, EmissionEnergyMultiplier = 2.2f }.Kept());
    }

    private void Fighter(float size, Color limbs, Color head, Color cloth, Color? weapon, bool shield = false, bool ears = false, bool fins = false, bool reach = false, bool burning = false, float wide = 1)
    {
        var skin = burning ? Burning : null;
        var body = new Sculptor().Box(new(0, 0.27f, 0), new(0.16f, 0.19f, 0.1f), cloth).Box(new(0, 0.17f, 0), new(0.15f, 0.03f, 0.11f), new("3a2a1e"));
        if (shield) body.Box(new(0, 0.23f, -0.065f), new(0.17f, 0.3f, 0.015f), Color).Box(new(0, 0.35f, 0), new(0.21f, 0.05f, 0.13f), limbs);
        Part(body);
        var top = new Sculptor().Ball(new(0, 0.44f, 0.015f), new(0.074f, 0.082f, 0.074f), head, 8);
        if (shield) top.Box(new(0, 0.45f, 0.084f), new(0.085f, 0.016f, 0.012f), new("121014")).Cone(0.51f, 0.08f, 0.025f, 0, new("a8262a"), 5);
        if (ears) top.At(new(0.06f, 0.45f, 0), Mathf.Pi / 2, 1.2f).Cone(0, 0.11f, 0.025f, 0, head, 4).At(new(-0.06f, 0.45f, 0), -Mathf.Pi / 2, 1.2f).Cone(0, 0.11f, 0.025f, 0, head, 4);
        if (fins) top.At(new(0, 0.49f, -0.03f), 0, -0.7f).Cone(0, 0.14f, 0.045f, 0, new("e08a4a"), 3);
        if (burning) top.At(Vector3.Zero).Cone(0.49f, 0.12f, 0.07f, 0, new("ffb03a"), 6);
        Part(top, null, skin);
        foreach (var side in new[] { -1, 1 })
        {
            Limb(new(side * 0.045f, 0.17f, 0), 0.17f, 0.055f, limbs.Darkened(0.12f), side > 0 ? 0 : Mathf.Pi, 0.75f);
            Sculptor? holds = null;
            if (side > 0 && weapon is { } metal) holds = new Sculptor().At(new(0, -0.17f, 0.02f), 0, 1.1f).Box(new(0, 0.14f, 0), wide > 1.3f ? new(0.07f, 0.3f, 0.07f) : new(0.028f, 0.3f, 0.012f), metal).Box(new(0, 0, 0), new(0.08f, 0.015f, 0.025f), new("6b5230"));
            if (side < 0 && shield) holds = new Sculptor().At(new(-0.035f, -0.11f, 0.03f)).Box(Vector3.Zero, new(0.02f, 0.2f, 0.16f), Color.Lightened(0.15f)).Box(new(-0.011f, 0, 0), new(0.006f, 0.16f, 0.03f), new("a8262a")).Box(new(-0.011f, 0.02f, 0), new(0.006f, 0.03f, 0.12f), new("a8262a"));
            Limb(new(side * 0.105f, 0.36f, 0), 0.18f, 0.045f, limbs, reach ? 0 : side > 0 ? Mathf.Pi : 0, reach ? -0.1f : 0.6f, holds);
            if (reach) _limbs.RemoveAt(_limbs.Count - 1);
            if (reach) _body.GetChild<Node3D>(_body.GetChildCount() - 1).RotationDegrees = new(-80, side * 6, 0);
        }
        _body.Scale = new(size * wide, size, size * wide);
    }

    public override void _Process(double delta)
    {
        var dt = (float)delta;
        _time += dt;
        _pace = Mathf.MoveToward(_pace, Walking ? 1 : 0, dt * 6);
        var strides = Mathf.FloorToInt(_stride / Mathf.Pi);
        _stride += dt * 11 * _pace;
        if (_pace > 0.5f && Mathf.FloorToInt(_stride / Mathf.Pi) != strides) Stepped?.Invoke();
        Rotation = new(0, Mathf.LerpAngle(Rotation.Y, Mathf.Atan2(Facing.X, Facing.Y), 1 - Mathf.Exp(-12 * dt)), 0);
        var bob = _glides ? 0 : _floats ? Mathf.Sin(_time * 2.2f) * (_swims ? 0.055f : 0.03f) : Mathf.Abs(Mathf.Sin(_stride)) * 0.03f * _pace + Mathf.Sin(_time * 2) * 0.004f;
        _body.Position = new(0, bob, 0);
        _body.Rotation = _glides ? Vector3.Zero : new(_pace * (_swims ? 0.3f : 0.09f), 0, Mathf.Sin(_stride) * 0.045f * _pace + (_swims ? Mathf.Sin(_time * 1.3f) * 0.07f : 0));
        foreach (var (part, _, _, _, _) in _sways) part.Rotation = Vector3.Zero;
        foreach (var (part, axis, speed, phase, reach) in _sways)
        {
            part.Rotation += axis * reach * (speed == 0 ? Mathf.Sin(_stride + phase) * _pace : Mathf.Sin(_time * speed + phase));
        }
        foreach (var (boot, home, phase) in _boots)
        {
            // The foot swings forward in the air and goes back on the ground, heel first and off the toes.
            var (up, back) = Mathf.SinCos(_stride + phase);
            boot.Position = home + new Vector3(0, Mathf.Max(0, up) * 0.07f + Mathf.Abs(back) * 0.03f, -back * 0.1f) * _pace;
            boot.Rotation = new(back * 0.2f * _pace, 0, 0);
        }
        _coils?.SetInstanceShaderParameter("slide", _stride * 0.6f);
        _coils?.SetInstanceShaderParameter("pace", _pace);
        _spun += dt * _spin;
        if (_spins is not null) _spins.Rotation = new(0, 0, _spun);
        foreach (var (limb, phase, reach, lean) in _limbs)
        {
            // A wurm's rings heave instead of swinging.
            if (reach < 0) limb.Position = limb.Position with { X = Mathf.Sin(_time * 3 - phase) * 0.035f, Y = Mathf.Max(0, Mathf.Sin(_time * 3.4f - phase)) * 0.05f };
            else limb.Rotation = new((Mathf.Sin(_stride + phase) * reach + lean) * _pace, 0, 0);
        }
        if (Alive) Live(dt);
    }
}
