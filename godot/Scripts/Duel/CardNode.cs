using System;
using System.Linq;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

public enum Zone { Library, Hand, Stack, Battlefield, Graveyard, Ante, Gone }

/// <summary>
/// One card on screen. It always knows where it belongs (<see cref="Home"/>) and moves there with
/// weight: it springs when its place changes, flies in an arc when it changes zone, and tilts as it goes.
/// </summary>
public partial class CardNode : Node3D
{
    public static readonly Vector2 FullSize = new(1f, 1.4f);
    public static readonly Vector2 TileSize = new(1.2f, 1.03f);

    private static readonly Shader CardShader = GD.Load<Shader>("res://Shaders/card.gdshader");
    private static readonly Shader GlowShader = GD.Load<Shader>("res://Shaders/glow.gdshader");

    private readonly ShaderMaterial _material = new() { Shader = CardShader };
    private readonly ShaderMaterial _glow = new() { Shader = GlowShader, RenderPriority = 1 };
    private static readonly Color TargetColor = new("fff0b4");
    private readonly Node3D _pivot = new();
    private readonly MeshInstance3D _front = new();
    private readonly QuadMesh _quad = new();
    private readonly QuadMesh _glowQuad = new();
    private readonly Node3D _badge = new();
    private readonly Label3D _strength = new();
    private readonly Label3D _note = new();
    private readonly Label3D _counters = new();

    private Flight? _flight;
    private Tween? _gleam;
    private Vector3 _velocity;
    private float _tile;
    private float _glowNow;
    private float _glowWanted;
    private float _dim;
    private float _time;
    private readonly float _phase = GD.Randf() * Mathf.Tau;

    private sealed class Flight
    {
        public Transform3D From;
        public float Duration, Elapsed, Arc, Spin;
        public Action? Landed;
    }

    public string Iid { get; set; } = "";
    public CardView? Data { get; private set; }
    public string Who { get; set; } = "p";
    public Zone Zone { get; set; }
    /// <summary>Position among the cards of the same zone. Set when the card enters it.</summary>
    public int Order { get; set; }
    public Transform3D Home { get; set; } = Transform3D.Identity;
    /// <summary>Where a card in the player's hand lies while none is raised. The mouse goes by this.</summary>
    public Transform3D Rest { get; set; } = Transform3D.Identity;
    /// <summary>The permanent this Aura enchants. It is drawn tucked under that one.</summary>
    public string? AttachedTo { get; set; }
    /// <summary>A card of the opponent's hand that both players see.</summary>
    public bool Shown { get; set; }
    /// <summary>Something targets it: it rises from the table with a bright outline, whatever it glows in otherwise.</summary>
    public bool Marked { get; set; }
    private float _marked;
    private Color _glowColor;
    /// <summary>The card this one is tucked under, once the board has laid it out.</summary>
    public CardNode? Host { get; set; }

    /// <summary>A push away from home in world space, for lunges, recoils and shakes.</summary>
    [Export] public Vector3 Nudge { get; set; }
    [Export] public float Burn { get => _burn; set { _burn = value; _material.SetShaderParameter("burn", value); } }
    [Export] public Color Flash { get => _flash; set { _flash = value; _material.SetShaderParameter("flash", value); } }
    /// <summary>How far it is turned about its long axis, while it turns over.</summary>
    [Export] public float Turned { get; set; }
    private float _burn;
    private Color _flash = new(1, 1, 1, 0);

    public bool OnTable => Zone == Zone.Battlefield;
    public Vector2 CardSize => _quad.Size;
    public bool Flying => _flight is not null;
    /// <summary>Where effects should hit, which is where the card is drawn right now.</summary>
    public Vector3 Centre => _pivot.GlobalPosition;
    /// <summary>A spot on the card that can be seen and clicked. Only the right edge of a tucked Aura shows.</summary>
    public Vector3 Grip => Host is null ? Centre : _pivot.GlobalTransform * new Vector3(TileSize.X / 2 - Board.Peek / 2, 0, 0);

    /// <summary>The corners of the part that can be seen, which of a tucked Aura is only the right edge.</summary>
    public Vector3[] Corners
    {
        get
        {
            var half = CardSize / 2;
            var left = Host is null ? -half.X : half.X - Board.Peek;
            return [.. new Vector3[] { new(left, half.Y, 0), new(half.X, half.Y, 0), new(half.X, -half.Y, 0), new(left, -half.Y, 0) }.Select(c => _pivot.GlobalTransform * c)];
        }
    }

    public override void _Ready()
    {
        _pivot.Name = "Pivot";
        _material.SetShaderParameter("gleam", 0f);
        AddChild(_pivot);
        _quad.Material = _material.Kept();
        _front.Mesh = _quad.Kept();
        _pivot.AddChild(_front);
        _glowQuad.Material = _glow.Kept();
        _pivot.AddChild(new MeshInstance3D { Mesh = _glowQuad.Kept(), Position = new(0, 0, -0.004f), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });

        // Written straight on the frame, as on the old cards.
        Style(_strength, CardFaces.BodyBold, 96, 0.0033f, Vector3.Zero);
        _strength.OutlineSize = 22;
        _badge.AddChild(_strength);
        _badge.Position = new(0.36f, -0.415f, 0.012f);
        _badge.Visible = false;
        _pivot.AddChild(_badge);
        Style(_note, CardFaces.BodyBold, 44, 0.0030f, new(-0.16f, -0.44f, 0.014f));
        _note.Modulate = new("ffe9a8");
        _pivot.AddChild(_note);
        Style(_counters, CardFaces.BodyBold, 52, 0.0030f, new(0, 0.2f, 0.014f));
        _counters.Modulate = new("9fe4ff");
        _pivot.AddChild(_counters);
        Resize();
    }

    private static void Style(Label3D label, Font font, int size, float pixel, Vector3 at)
    {
        label.Font = font;
        label.FontSize = size;
        label.PixelSize = pixel;
        label.Position = at;
        label.OutlineSize = 14;
        label.OutlineModulate = new(0, 0, 0, 0.9f);
        label.RenderPriority = 3;
        label.OutlineRenderPriority = 2;
    }

    private string? _face;

    public void SetFace(CardFaces faces, CardView? data)
    {
        _material.SetShaderParameter("back", faces.Back);
        if (data is null) return;
        // A change that is painted only later keeps the old face for the moment.
        var key = faces.Has(data.Key) ? data.Key : data.Id;
        if (_face != key)
        {
            _face = key;
            _material.SetShaderParameter("face", faces[key].Full);
            _material.SetShaderParameter("tile", faces[key].Tile);
        }
        Data = data;
        AttachedTo = data.AttachedTo;
        ShowStrength(data.Power, data.Toughness, data.Damage);
        _counters.Text = data.Counters;
        // Each Aura shows beside the creature, so names that would not fit are left to those.
        var auras = data.Band is not null ? [] : data.Auras.Length > 1 ? [$"{data.Auras.Length} Auras"] : data.Auras;
        // The side of the river decides who can block whom, so it stands alone and is easy to compare.
        _note.Text = data.River is { } side ? $"{(side == "left" ? "Left" : "Right")} side" : string.Join(", ", auras.Concat(data.Gained)
            .Concat(data.Regenerating ? ["Regenerating"] : Array.Empty<string>())
            .Concat(data.Hidden is null ? [] : new[] { data.Hidden.Name })
            .Concat(data.Band is null ? [] : new[] { "Banded" }));
    }

    /// <summary>Power and what is left of toughness: green when raised, red when hurt.</summary>
    public void ShowStrength(int power, int toughness, int damage)
    {
        if (Data is null) return;
        Data = Data with { Power = power, Toughness = toughness, Damage = damage };
        _strength.Text = $"{power}/{toughness - damage}";
        _strength.Modulate = damage > 0 ? new("ff6b54")
            : power + toughness > Data.BasePower + Data.BaseToughness ? new("8dff8a")
            : power + toughness < Data.BasePower + Data.BaseToughness ? new("ff9d7a") : new("fff3d6");
    }

    public void SetBurnColor(Color color) => _material.SetShaderParameter("burn_color", color);

    public void Glow(Color? color)
    {
        _glowWanted = color is null ? 0 : 1;
        if (color is { } c) _glowColor = c;
    }

    /// <summary>Flies home in an arc instead of springing there.</summary>
    public void Fly(float seconds, float arc = 0.8f, float spin = 0, Action? landed = null)
    {
        _flight?.Landed?.Invoke();
        _flight = new() { From = Transform, Duration = seconds, Arc = arc, Spin = spin, Landed = landed };
    }

    /// <summary>Appears at a place without travelling there.</summary>
    public void Place(Transform3D at)
    {
        _flight = null;
        _velocity = Vector3.Zero;
        Transform = at;
        _tile = OnTable ? 1 : 0;
        Resize();
    }

    /// <summary>Light runs over the card once.</summary>
    public void Gleam()
    {
        _gleam?.Kill();
        _gleam = CreateTween();
        _gleam.TweenProperty(_material, "shader_parameter/gleam", 1f, 0.7).From(0f);
    }

    /// <summary>A card with two sides turns over where it lies. Its new side shows once it stands on edge.</summary>
    public void TurnOver(CardFaces faces, CardView data)
    {
        var tween = CreateTween();
        tween.TweenProperty(this, nameof(Turned), Mathf.Pi / 2, 0.2).From(0f).SetEase(Tween.EaseType.In).SetTrans(Tween.TransitionType.Sine);
        tween.TweenCallback(Callable.From(() => SetFace(faces, data)));
        tween.TweenProperty(this, nameof(Turned), 0f, 0.22).From(-Mathf.Pi / 2).SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Sine);
    }

    /// <summary>A short, sharp bounce for anything that changes a number.</summary>
    public void Pop()
    {
        var tween = CreateTween();
        tween.TweenProperty(_badge, "scale", Vector3.One * 1.7f, 0.09).SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Cubic);
        tween.TweenProperty(_badge, "scale", Vector3.One, 0.3).SetEase(Tween.EaseType.Out).SetTrans(Tween.TransitionType.Back);
    }

    public override void _Process(double delta)
    {
        var dt = (float)delta;
        _time += dt;
        var before = Position;
        if (_flight is { } flight)
        {
            flight.Elapsed += dt;
            var t = Mathf.Clamp(flight.Elapsed / flight.Duration, 0, 1);
            // Quick to leave, heavy to land.
            var eased = t * t * (3 - 2 * t);
            eased = Mathf.Lerp(eased, 1 - Mathf.Pow(1 - t, 3), 0.45f);
            var at = flight.From.InterpolateWith(Home, eased);
            at.Origin += Vector3.Up * flight.Arc * 4 * eased * (1 - eased);
            if (flight.Spin != 0) at.Basis *= new Basis(Vector3.Up, flight.Spin * (1 - eased));
            Transform = at;
            if (t >= 1)
            {
                _flight = null;
                flight.Landed?.Invoke();
            }
        }
        else Transform = Transform.InterpolateWith(Home, 1 - Mathf.Exp(-dt * 13));

        if (dt > 0) _velocity = _velocity.Lerp((Position - before) / dt, 1 - Mathf.Exp(-dt * 12));
        Resize();

        // Lean into the movement, in the card's own space.
        var lean = Basis.Orthonormalized().Inverse() * _velocity;
        var turn = Basis.FromEuler(new(Mathf.Clamp(-lean.Y * 0.045f, -0.5f, 0.5f), Mathf.Clamp(lean.X * 0.045f, -0.5f, 0.5f), 0));
        // An Aura floats along with whatever it is on.
        var floats = Host ?? this;
        var beat = floats._time;
        var hover = OnTable && floats.Data is { Creature: true, Flying: true } && _flight is null
            ? Vector3.Up * (0.24f + Mathf.Sin(beat * 1.7f + floats._phase) * 0.055f) : Vector3.Zero;
        if (hover != Vector3.Zero) turn *= Basis.FromEuler(new(Mathf.Sin(beat * 1.3f + floats._phase) * 0.025f, Mathf.Cos(beat * 1.1f + floats._phase) * 0.03f, 0));
        _marked = Mathf.MoveToward(_marked, Marked && OnTable ? 1 : 0, dt * 9);
        _pivot.Basis = _pivot.Basis.Orthonormalized().Slerp(turn, 1 - Mathf.Exp(-dt * 16)).Orthonormalized().Scaled(Vector3.One * (1 + 0.14f * _marked));
        var offset = Basis.Inverse() * (Nudge + hover + Vector3.Up * 0.3f * _marked);
        // Lunges must be exact. Only the hover is eased.
        _pivot.Position = Nudge == Vector3.Zero ? _pivot.Position.Lerp(offset, 1 - Mathf.Exp(-dt * 10)) : offset;
        if (Turned != 0)
        {
            // Up as far as its edge needs, or it would cut into the table.
            _pivot.Basis = new Basis(Vector3.Up, Turned);
            _pivot.Position = offset + Vector3.Back * Mathf.Abs(Mathf.Sin(Turned)) * _quad.Size.X / 2;
        }

        _glowNow = Mathf.MoveToward(_glowNow, Marked ? 1 : _glowWanted, dt * 6);
        _glow.SetShaderParameter("strength", _glowNow * (Marked ? 2.2f : 1));
        _glow.SetShaderParameter("color", Marked ? TargetColor : _glowColor);
        _dim = Mathf.MoveToward(_dim, OnTable && Data is { Tapped: true } ? 1 : 0, dt * 5);
        _material.SetShaderParameter("dim", _dim);
        // Cards held up to the camera would throw giant shadows.
        _front.CastShadow = Position.Y < 3 ? GeometryInstance3D.ShadowCastingSetting.DoubleSided : GeometryInstance3D.ShadowCastingSetting.Off;
        _badge.Visible = OnTable && Data is { Creature: true } && _tile > 0.8f && Burn == 0;
        _note.Visible = _badge.Visible;
        // Lands and artifacts have counters too.
        _counters.Visible = OnTable && _tile > 0.8f && Burn == 0;
    }

    private void Resize()
    {
        var target = OnTable ? 1f : 0f;
        // Change shape in the second half of a flight, so it lands as a tile.
        _tile = _flight is { } f ? Mathf.Lerp(_tile, target, Mathf.Clamp((f.Elapsed / f.Duration - 0.45f) * 1.1f, 0, 1))
            : Mathf.MoveToward(_tile, target, 0.12f);
        var size = FullSize.Lerp(TileSize, _tile);
        if (_quad.Size.IsEqualApprox(size) && _glowQuad.Size != Vector2.One) return;
        _quad.Size = size;
        _glowQuad.Size = size + Vector2.One * 0.6f;
        _material.SetShaderParameter("size", size);
        _material.SetShaderParameter("tile_mix", _tile);
        _glow.SetShaderParameter("card", size);
        _glow.SetShaderParameter("size", _glowQuad.Size);
    }

    /// <summary>Distance along the ray to this card, or null if the ray misses it.</summary>
    public float? Hit(Vector3 origin, Vector3 direction) => Hit(GlobalTransform, CardSize, origin, direction);

    /// <summary>The same for a card lying anywhere.</summary>
    public static float? Hit(Transform3D place, Vector2 size, Vector3 origin, Vector3 direction)
    {
        var space = place.AffineInverse();
        var o = space * origin;
        var d = space.Basis * direction;
        if (Mathf.Abs(d.Z) < 1e-5f) return null;
        var t = -o.Z / d.Z;
        var at = o + d * t;
        return t > 0 && Mathf.Abs(at.X) <= size.X / 2 && Mathf.Abs(at.Y) <= size.Y / 2 ? t : null;
    }
}
