using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>How creatures arrive. Each kind has one short signature of its own, which grows with its power.</summary>
public partial class Effects
{
    private enum Kin { None, Dragon, Angel, Demon, Wall, Djinn, Zombie, Skeleton, Ghost, Water, Wing, Faerie, Giant, Goblin, Machine, Nature, Venom, Beast, Elemental, Wind, Storm }

    // The first line with one of the creature's types counts, so what stands out most comes first. Knights and other
    // people have nothing, and neither does any Human (the owner's decision).
    private static readonly (Kin Kin, string[] Types)[] Kinds =
    [
        (Kin.Dragon, ["Dragon", "Drake", "Hydra"]),
        (Kin.Angel, ["Angel", "Avatar", "Incarnation"]),
        (Kin.Demon, ["Demon", "Imp", "Minion", "Devil", "Phyrexian", "Spawn"]),
        (Kin.Wall, ["Wall"]),
        (Kin.Djinn, ["Djinn", "Efreet"]),
        (Kin.Skeleton, ["Skeleton"]),
        (Kin.Zombie, ["Zombie", "Vampire"]),
        (Kin.Ghost, ["Spirit", "Shade", "Specter", "Wraith", "Illusion", "Horror", "Shapeshifter"]),
        (Kin.Water, ["Merfolk", "Fish", "Serpent", "Leviathan", "Turtle", "Pirate"]),
        (Kin.Faerie, ["Faerie"]),
        (Kin.Wing, ["Bird", "Pegasus", "Bat", "Cockatrice"]),
        (Kin.Machine, ["Golem", "Construct", "Juggernaut", "Thopter", "Gargoyle", "Assembly-Worker", "Scarecrow"]),
        (Kin.Giant, ["Giant", "Ogre", "Troll", "Elephant", "Minotaur", "Wurm", "Yeti", "Ox", "Boar"]),
        (Kin.Goblin, ["Goblin", "Kobold", "Orc", "Dwarf", "Gremlin", "Atog"]),
        (Kin.Venom, ["Snake", "Insect", "Spider", "Scorpion", "Basilisk", "Gorgon", "Leech", "Slug", "Ooze", "Rat"]),
        (Kin.Nature, ["Elf", "Treefolk", "Druid", "Plant", "Dryad", "Nymph", "Fungus", "Centaur", "Unicorn"]),
        (Kin.Beast, ["Beast", "Cat", "Wolf", "Bear", "Ape", "Lizard", "Jackal", "Jaguar", "Badger", "Wombat", "Manticore", "Horse", "Camel"]),
        (Kin.Elemental, ["Elemental"]),
    ];

    private static Kin KinOf(CardView card)
    {
        var types = card.Subtype.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (types.Contains("Human")) return Kin.None;
        // The color doesn't tell which element it is: Earth Elemental is red, and Air Elemental blue.
        if (types.Contains("Elemental"))
        {
            foreach (var (word, element) in new[] { ("Air", Kin.Wind), ("Earth", Kin.Giant), ("Water", Kin.Water), ("Lightning", Kin.Storm), ("Thunder", Kin.Storm) })
                if (card.Name.Contains(word)) return element;
        }
        var kin = Kinds.FirstOrDefault(k => k.Types.Any(types.Contains)).Kin;
        return kin == Kin.None && card.Type.Contains("Artifact") ? Kin.Machine : kin;
    }

    /// <summary>The creature lands. Returns whether it has a signature.</summary>
    public bool Arrive(Vector3 at, CardView card)
    {
        if (Summon(at, card.Id)) return true;
        var kin = KinOf(card);
        if (kin == Kin.None) return false;
        Arrive(at, kin, KindOf(card), 0.7f + Mathf.Min(card.BasePower, 8) * 0.13f);
        return true;
    }

    /// <param name="size">0.8 for something small, 1.2 for power 4, up to 1.8.</param>
    private void Arrive(Vector3 at, Kin kin, string kind, float size)
    {
        var color = LightOf(kind);
        // Toward the other side of the table.
        var ahead = new Vector3(0, 0, at.Z > 0 ? -1 : 1);
        int Some(float count) => Mathf.RoundToInt(count * size);
        switch (kin)
        {
            case Kin.Dragon: // Breathes over the table in front of it, from one side to the other.
                for (var i = 0; i < 7; i++)
                {
                    var spot = at + ahead * (0.95f + 0.25f * Mathf.Sin(i * Mathf.Pi / 6)) * size + Vector3.Right * (i - 3) * 0.42f * size;
                    Later(i * 0.05f, () => Motes(spot, Flame, 0, kind is "R" or "M" ? new("ff6a1c") : color, 6, 1.25f * size, 0.6f, 1.1f, 1.4f, 0.22f));
                }
                break;
            case Kin.Angel:
                Rays(at, color, size * 1.3f);
                Motes(at, Mote, Feather, new("fff6e0"), Some(9), 0.3f, 1.4f, 2.6f, -1.2f, 0.6f, 2);
                break;
            case Kin.Demon: // Called up by a circle that burns out.
                Circle(at, "R", 2.3f * size, 0.75f);
                Motes(at, Mote, Smoke, new(0.05f, 0.015f, 0.02f, 0.85f), Some(8), 0.9f * size, 0.9f, 0.9f, 0.9f, 0.6f, 1.5f, 1.8f);
                break;
            case Kin.Wall:
                Raise(at + ahead * 0.85f);
                break;
            case Kin.Djinn or Kin.Wind: // A whirlwind.
                Motes(at, Mote, Smoke, kin == Kin.Wind ? new(0.8f, 0.88f, 0.95f, 0.25f) : new(color.Darkened(0.25f), 0.35f), Some(6), 0.6f * size, 0.8f, 0.6f, 2, 0.5f, 8, 1.6f);
                Whirl(at, kin == Kin.Wind ? new("dcebff") : color, size);
                break;
            case Kin.Zombie: // Claws its way out of the ground.
                var clod = new BoxMesh { Size = new(0.15f, 0.1f, 0.13f), Material = new StandardMaterial3D { AlbedoColor = new("4b3522"), Roughness = 1 }.Kept() }.Kept();
                Fling(at with { Y = 0.02f }, Some(18), _ => clod, 0.6f, 0.3f, 1.3f, 2, 4.2f, 0.85f);
                Motes(at with { Y = 0.1f }, Mote, Smoke, new(0.25f, 0.42f, 0.16f, 0.6f), Some(11), 0.85f * size, 1.1f, 0.6f, 0.2f, 0.8f, 0.6f, 2);
                break;
            case Kin.Skeleton: // Its bones come together with a rattle.
                var ivory = new StandardMaterial3D { AlbedoColor = new("e4dcc4"), Roughness = 0.7f }.Kept();
                var bone = new CapsuleMesh { Radius = 0.035f, Height = 0.32f, RadialSegments = 8, Rings = 2, Material = ivory }.Kept();
                var skull = new SphereMesh { Radius = 0.09f, Height = 0.17f, RadialSegments = 12, Rings = 6, Material = ivory }.Kept();
                Fling(at with { Y = 0.05f }, 11, i => i % 5 == 0 ? skull : bone, 0.55f, 0.6f, 1.8f, 2.2f, 4, 0.9f);
                Dust(at);
                break;
            case Kin.Storm:
                _ = Bolt(at + new Vector3(_random.RandfRange(-1, 1), 5, -1.5f), at, new("bcd4ff"));
                break;
            case Kin.Ghost:
                Motes(at, Mote, Smoke, new(color.Lerp(Colors.White, 0.55f), 0.4f), Some(9), 0.6f * size, 1.2f, 0.7f, 1.6f, 0.6f, 4, 1.6f);
                break;
            case Kin.Water:
                Ring(at, new(0.5f, 0.78f, 1, 0.4f), 2.6f * size, 0.5f);
                Motes(at, Mote, Leaf, new("8fd0ff"), Some(26), 0.17f, 0.75f, 5, -9, 0.45f);
                Burst(at, new("cdeaff"), Some(22), 4, 0.08f, 0.6f, -9);
                break;
            case Kin.Faerie:
                Burst(at, new("ffd0f4"), Some(30), 1.4f, 0.17f, 1.3f, 0.6f, 0, new(0.7f, 0.1f, 0.5f));
                break;
            case Kin.Wing:
                Motes(at, Mote, Feather, new Color("fff6e0").Lerp(color, 0.25f), Some(9), 0.27f, 1.2f, 2.8f, -1.1f, 0.5f, 3);
                break;
            case Kin.Machine:
                for (var i = 0; i < 2; i++)
                {
                    var side = at + Vector3.Right * (i == 0 ? -0.55f : 0.55f);
                    Later(i * 0.1f, () => { Flash(side, new("ffd9a0"), 0.8f, 0.18f); Burst(side, new("ffc060"), Some(12), 4.2f, 0.055f, 0.4f, -8); });
                }
                break;
            case Kin.Giant: // The ground gives way.
                Shake(0.18f + size * 0.22f);
                Rubble(at, Some(9), size);
                break;
            case Kin.Goblin: // Never without something that goes bang.
                for (var i = 0; i < 3; i++)
                {
                    var spot = at + new Vector3(_random.RandfRange(-0.75f, 0.75f), 0.1f, _random.RandfRange(-0.55f, 0.55f));
                    Later(i * 0.09f, () => { Flash(spot, new("ffb050"), 0.7f, 0.16f); Burst(spot, new("ff9040"), 7, 3, 0.06f, 0.35f, -5); });
                }
                break;
            case Kin.Venom:
                Burst(at, new("9be22d"), Some(16), 2.6f, 0.13f, 0.7f, -7);
                Motes(at with { Y = 0.1f }, Mote, Smoke, new(0.3f, 0.5f, 0.08f, 0.4f), Some(6), 0.7f * size, 0.9f, 0.5f, 0.3f, 0.7f, 0, 1.8f);
                break;
            case Kin.Nature:
                Motes(at, Mote, Leaf, new("5fae3c"), Some(14), 0.27f, 1.1f, 2.6f, -0.7f, 0.55f, 6);
                break;
            case Kin.Beast: // Claw marks.
                for (var i = 0; i < 3; i++) Stroke(at + new Vector3((i - 1) * 0.3f, 0.25f, 0), 1.15f, new("ffb46a"), 1.7f * size, i * 0.03f);
                break;
            case Kin.Elemental:
                Bloom(at, kind, size);
                break;
        }
    }

    /// <summary>Arcs of wind race around it, wider the higher they are.</summary>
    private void Whirl(Vector3 at, Color color, float size)
    {
        for (var i = 0; i < 6; i++)
        {
            var material = new ShaderMaterial { Shader = SlashShader }.Kept();
            material.SetShaderParameter("tint", new Color(color, 0));
            material.SetShaderParameter("time", 0.55f); // The whole arc, with its tail fading.
            var middle = new Node3D { Position = at + Vector3.Up * (0.1f + i * 0.2f), Rotation = new(0, i * 2.2f, 0), Scale = Vector3.One * (0.7f + i * 0.09f) * size };
            middle.AddChild(new MeshInstance3D
            {
                Mesh = new QuadMesh { Size = Vector2.One * 1.7f, Material = material }.Kept(), RotationDegrees = new(-90, 0, 0),
                Position = new(0, 0, -0.55f), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
            });
            AddChild(middle);
            middle.CreateTween().TweenProperty(middle, "rotation:y", middle.Rotation.Y - 9 - i * 0.6f, 0.85);
            var light = middle.CreateTween();
            light.TweenProperty(material, "shader_parameter/tint", new Color(color, 0.55f), 0.12);
            light.TweenInterval(0.35);
            light.TweenProperty(material, "shader_parameter/tint", new Color(color, 0), 0.36);
            Remember(middle, 0.85);
        }
    }

    // -- Solid things ------------------------------------------------------------------------------------------------

    private static StandardMaterial3D Rock() => new StandardMaterial3D { AlbedoColor = new("6d6a72"), Roughness = 0.95f }.Kept();

    /// <summary>A piece of wall comes up out of the table, stands for a moment and sinks again.</summary>
    private void Raise(Vector3 at)
    {
        var mesh = new BoxMesh { Size = new(0.36f, 0.2f, 0.24f), Material = Rock() }.Kept();
        for (var i = 0; i < 9; i++)
        {
            // Four stones on five, laid like a real wall.
            var (row, place) = i < 5 ? (0, i - 2f) : (1, i - 6.5f);
            var low = at with { Y = -0.15f - row * 0.05f } + Vector3.Right * place * 0.38f;
            var stone = new MeshInstance3D { Mesh = mesh, Position = low };
            AddChild(stone);
            var tween = stone.CreateTween();
            tween.TweenInterval(Mathf.Abs(place) * 0.03f + row * 0.05f);
            tween.TweenProperty(stone, "position:y", 0.1f + row * 0.22f, 0.16).SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Back);
            tween.TweenInterval(0.4);
            tween.TweenProperty(stone, "position:y", -0.25f, 0.22).SetEase(Tween.EaseType.In).SetTrans(Tween.TransitionType.Quad);
            tween.TweenCallback(Callable.From(stone.QueueFree));
        }
        Dust(at);
    }

    /// <summary>Stones thrown up by something heavy.</summary>
    private void Rubble(Vector3 at, int count, float size)
    {
        var mesh = new BoxMesh { Size = new(0.17f, 0.13f, 0.15f), Material = Rock() }.Kept();
        Fling(at with { Y = 0.05f }, count, _ => mesh, 0.75f, 0.8f * size, 2.4f * size, 2, 4 * Mathf.Sqrt(size), 0.85f);
        Dust(at);
    }

    /// <summary>Solid pieces that tumble through the air, land and shrink away.</summary>
    private void Fling(Vector3 at, int count, Func<int, Mesh> mesh, float room, float slow, float fast, float low, float high, float seconds)
    {
        for (var i = 0; i < count; i++)
        {
            var way = Vector3.Right.Rotated(Vector3.Up, (i + _random.Randf()) * Mathf.Tau / count);
            var speed = way * _random.RandfRange(slow, fast) + Vector3.Up * _random.RandfRange(low, high);
            var axis = new Vector3(_random.Randfn(), _random.Randfn(), _random.Randfn() + 0.01f).Normalized();
            var (spin, big, start) = (_random.RandfRange(6, 18), _random.RandfRange(0.6f, 1.4f), at + way * room);
            var piece = new MeshInstance3D { Mesh = mesh(i), Position = start };
            AddChild(piece);
            piece.CreateTween().TweenMethod(Callable.From((float t) =>
            {
                var place = start + speed * t + Vector3.Down * 7 * t * t;
                piece.Transform = new(new Basis(axis, spin * t).Scaled(Vector3.One * big * Mathf.Min(1, (seconds - t) * 2.5f + 0.01f)), place with { Y = Mathf.Max(0.06f, place.Y) });
            }), 0f, seconds, seconds);
            Remember(piece, seconds);
        }
    }
}
