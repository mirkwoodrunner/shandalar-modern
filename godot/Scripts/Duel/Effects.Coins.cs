using System.Linq;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>Flipped coins. Which side comes up was decided by the rules engine before the coin is in the air.</summary>
public partial class Effects
{
    private const float CoinSize = 0.46f;
    private static readonly Color Won = new("ffd76a"), Lost = new("c3b3b0");

    /// <summary>Each player flips their coins from their own side of the table. Done once everybody can have read what came up.</summary>
    public async Task Toss(Coin[] coins, float pace)
    {
        const float air = 0.75f;
        Sounds.Play("flip");
        var both = coins.Select(c => c.Who).Distinct().Count() > 1;
        foreach (var side in coins.GroupBy(c => c.Who))
        {
            var mine = side.ToArray();
            var apart = Mathf.Min(1.5f, 8f / mine.Length);
            for (var i = 0; i < mine.Length; i++)
            {
                var z = !both ? -0.1f : side.Key == "p" ? 0.85f : -1.05f;
                Flip(mine[i], new((i - (mine.Length - 1) / 2f) * apart, 0.75f, z), air / pace, (1.1f + i * 0.04f) / pace);
            }
        }
        await Pause(air / pace);
        Sounds.Play("coin");
        await Pause(1.0f / pace);
    }

    private void Flip(Coin coin, Vector3 to, float air, float rest)
    {
        var from = to with { X = to.X * 0.4f, Z = coin.Who == "p" ? 2.3f : -3 };
        var node = MakeCoin(from);
        AddChild(node);
        // Whole turns end with the winning side up, and half a turn more with the other one.
        var turns = (coin.Won ? 5 : 5.5f) * Mathf.Tau;
        var tween = node.CreateTween();
        tween.TweenMethod(Callable.From((float t) =>
        {
            node.Position = from.Lerp(to, t) + Vector3.Up * 2.4f * 4 * t * (1 - t);
            node.Rotation = new(-turns * (1 - t) * (coin.Who == "p" ? 1 : -1) + (coin.Won ? 0 : Mathf.Pi), 0, Mathf.Sin(t * Mathf.Pi) * 0.35f);
        }), 0f, 1f, air);
        tween.TweenCallback(Callable.From(() => Say(coin, to, rest)));
        tween.TweenProperty(node, "position", to + Vector3.Up * 0.16f, 0.07);
        tween.TweenProperty(node, "position", to, 0.09);
        tween.TweenInterval(rest - 0.3f);
        tween.TweenProperty(node, "scale", Vector3.One * 0.01f, 0.14).SetEase(Tween.EaseType.In).SetTrans(Tween.TransitionType.Cubic);
        tween.TweenCallback(Callable.From(node.QueueFree));
    }

    private void Say(Coin coin, Vector3 at, float seconds)
    {
        var color = coin.Won ? Won : Lost;
        var label = new Label3D
        {
            Text = coin.Label, Font = CardFaces.Title, FontSize = 96, PixelSize = 0.0042f, Modulate = color, OutlineSize = 28,
            OutlineModulate = new(0.06f, 0.03f, 0.02f), Billboard = BaseMaterial3D.BillboardModeEnum.Enabled, NoDepthTest = true,
            RenderPriority = 20, OutlineRenderPriority = 19, Position = at + new Vector3(0, 0.1f, 0.8f), Scale = Vector3.One * 0.4f,
        };
        AddChild(label);
        var tween = label.CreateTween();
        tween.TweenProperty(label, "scale", Vector3.One, 0.14).SetTrans(Tween.TransitionType.Back).SetEase(Tween.EaseType.Out);
        tween.TweenInterval(Mathf.Max(0.05f, seconds - 0.3f));
        tween.TweenProperty(label, "modulate", new Color(color, 0), 0.15);
        tween.Parallel().TweenProperty(label, "outline_modulate", new Color(0, 0, 0, 0), 0.15);
        tween.TweenCallback(Callable.From(label.QueueFree));
    }

    /// <summary>A gold coin: a sun on the winning side, and a pale cross on the other one.</summary>
    private static Node3D MakeCoin(Vector3 at)
    {
        static StandardMaterial3D Metal(string color, float glow = 0) => new StandardMaterial3D
        {
            AlbedoColor = new(color), Metallic = 0.7f, Roughness = 0.35f, EmissionEnabled = glow > 0, Emission = new(color), EmissionEnergyMultiplier = glow,
        }.Kept();
        var coin = new Node3D { Position = at };
        void Part(Mesh mesh, Vector3 where, float turn = 0) => coin.AddChild(new MeshInstance3D { Mesh = mesh.Kept(), Position = where, Rotation = new(0, turn, 0) });
        static CylinderMesh Disc(float radius, float height, Material material) =>
            new() { TopRadius = radius, BottomRadius = radius, Height = height, RadialSegments = 40, Rings = 1, Material = material };

        var (rim, gold, bright, iron, silver) = (Metal("b98a35"), Metal("e0b04a", 0.15f), Metal("fff0b8", 0.5f), Metal("3a3338"), Metal("d8ced2", 0.25f));
        const float up = 0.045f;
        Part(Disc(CoinSize, 0.08f, rim), Vector3.Zero);
        Part(Disc(CoinSize * 0.86f, 0.01f, gold), new(0, up, 0));
        Part(Disc(CoinSize * 0.86f, 0.01f, iron), new(0, -up, 0));
        Part(Disc(CoinSize * 0.34f, 0.03f, bright), new(0, up, 0));
        for (var i = 0; i < 8; i++)
        {
            var way = Vector3.Forward.Rotated(Vector3.Up, i * Mathf.Tau / 8);
            Part(new BoxMesh { Size = new(CoinSize * 0.1f, 0.03f, CoinSize * 0.28f), Material = bright }, way * CoinSize * 0.58f + Vector3.Up * up, i * Mathf.Tau / 8);
        }
        foreach (var turn in new[] { Mathf.Pi / 4, -Mathf.Pi / 4 })
            Part(new BoxMesh { Size = new(CoinSize * 0.18f, 0.03f, CoinSize * 1.2f), Material = silver }, new(0, -up, 0), turn);
        return coin;
    }
}
