using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// The whole land at once: the same world, seen by a second camera from far above, with the names written over it.
/// What nobody has seen lies under the same mist. It only shows: nothing on it is clicked.
/// </summary>
public partial class MapOverview : Control
{
    private const int NameSize = 17;
    private readonly List<Place> _places = [];
    private readonly SubViewport _picture = new() { RenderTargetUpdateMode = SubViewport.UpdateMode.Disabled, Msaa3D = Viewport.Msaa.Msaa4X };
    private readonly Camera3D _camera = new() { Projection = Camera3D.ProjectionType.Orthogonal, Near = 1, Far = 200 };
    private readonly Control _names = new() { MouseFilter = MouseFilterEnum.Ignore };
    private Land? _land;
    private MapView? _view;

    public MapOverview()
    {
        MouseFilter = MouseFilterEnum.Stop;
        Visible = false;
    }

    public override void _Ready()
    {
        AddChild(_picture);
        _picture.AddChild(_camera);
        var shown = new TextureRect { Texture = _picture.GetTexture(), ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize, MouseFilter = MouseFilterEnum.Ignore };
        shown.SetAnchorsPreset(LayoutPreset.FullRect);
        AddChild(shown);
        _names.SetAnchorsPreset(LayoutPreset.FullRect);
        _names.Draw += DrawNames;
        AddChild(_names);
    }

    /// <param name="air">The light and sky of the map, which stay. The haze with distance does not.</param>
    public void Open(Land land, Godot.Environment air, IEnumerable<Place> places, MapView view)
    {
        (_land, _view) = (land, view);
        _places.Clear();
        _places.AddRange(places);
        Show();

        _picture.World3D = GetViewport().FindWorld3D();
        _picture.Size = GetWindow().Size;
        var clear = ((Godot.Environment)air.Duplicate()).Kept();
        clear.FogEnabled = false;
        _camera.Environment = clear;
        // Tilted as on the road, so that it looks like the same place, only from further up.
        var from = new Vector3(0, 0.80f, 0.60f);
        var middle = new Vector3(land.Width / 2f, 0, land.Depth / 2f);
        var wide = (float)_picture.Size.X / _picture.Size.Y;
        _camera.Size = Mathf.Max(land.Depth * from.Y + 5, (land.Width + 4) / wide);
        _camera.Position = middle + from * 60;
        _camera.LookAt(middle);
        _camera.Current = true;
        _picture.RenderTargetUpdateMode = SubViewport.UpdateMode.Always;
    }

    public void Close()
    {
        Hide();
        _picture.RenderTargetUpdateMode = SubViewport.UpdateMode.Disabled;
    }

    public override void _Process(double delta) { if (Visible) _names.QueueRedraw(); }

    private void DrawNames()
    {
        if (_view is null || _land is null) return;
        var scale = Size / _picture.Size;
        Vector2 Where(double x, double y) => _camera.UnprojectPosition(_land.On(x, y)) * scale;
        var tile = Where(1, 0).X - Where(0, 0).X;
        var font = CardFaces.BodyBold;
        void Write(Vector2 at, string text, int size, Color color)
        {
            var wide = font.GetStringSize(text, HorizontalAlignment.Left, -1, size).X;
            var start = at - new Vector2(wide / 2, 0);
            _names.DrawStringOutline(font, start, text, HorizontalAlignment.Left, -1, size, 6, new("120e14"));
            _names.DrawString(font, start, text, HorizontalAlignment.Left, -1, size, color);
        }

        foreach (var attack in _view.Attacks) Arrows(attack);

        // Seven arrowheads from the mage's castle to the town, redder the nearer they are. A castle nobody has
        // found is not given away: then they only show from which side the attack comes.
        void Arrows(Attack attack)
        {
            if (_places.Find(p => p.Kind == "CASTLE" && p.Color == attack.Color) is not { } castle) return;
            var (from, to) = (Where(castle.X, castle.Y), Where(attack.X, attack.Y));
            var way = (to - from).Normalized();
            var far = from.DistanceTo(to);
            var (start, end) = (_land.Knows(castle.X, castle.Y) ? tile * 2 : far - tile * 11, far - tile * 1.8f);
            start = Mathf.Max(0, start);
            if (end <= start) return;
            const int Heads = 7;
            var size = Mathf.Clamp((end - start) / Heads * 0.8f, 7, 15);
            for (var i = 0; i < Heads; i++)
            {
                var tip = from + way * Mathf.Lerp(start, end, (i + 1f) / Heads);
                var side = way.Orthogonal() * size * 0.8f;
                Vector2[] head = [tip - way * size * 0.7f + side, tip, tip - way * size * 0.7f - side];
                _names.DrawPolyline(head, new("120e14"), size * 0.6f, true);
                _names.DrawPolyline(head, new Color("ffc2c2").Lerp(new("c00d0d"), i / (Heads - 1f)), size * 0.36f, true);
            }
        }

        // No name may lie where the player is marked.
        var you = Where(_view.Player.X, _view.Player.Y);
        var named = new List<Rect2> { new(you - new Vector2(30, 34), new(60, 44)) };
        // Castles and towns get their names first, where there is room for them.
        foreach (var place in _places.Where(p => _land.Knows(p.X, p.Y)).OrderBy(p => p.Kind switch { "CASTLE" => 0, "TOWN" => 1, _ => 2 }))
        {
            var tint = (place.Held ?? place.Color) is { Length: > 0 } color ? CardFaces.Tint(color).Lightened(0.35f) : new Color("f4ecd8");
            var box = new Rect2(Vector2.Zero, font.GetStringSize(place.Name, HorizontalAlignment.Left, -1, NameSize));
            box.Position = Where(place.X, place.Y) + new Vector2(-box.Size.X / 2, tile);
            // Where something is in the way below the place, above it.
            if (named.Any(other => other.Intersects(box))) box.Position -= new Vector2(0, tile * 2.2f + box.Size.Y);
            if (named.Any(other => other.Intersects(box))) continue;
            named.Add(box);
            Write(box.Position + new Vector2(box.Size.X / 2, font.GetAscent(NameSize)), place.Name, NameSize, place.Done ? tint.Darkened(0.4f) : tint);
        }
        foreach (var attack in _view.Attacks) _names.DrawArc(Where(attack.X, attack.Y), tile * 1.3f, 0, Mathf.Tau, 24, new("ff6a4a"), 3, true);
        if (_view.Target is { } target) _names.DrawArc(Where(target.X, target.Y), tile * 1.1f, 0, Mathf.Tau, 24, new("ffd98a"), 3, true);
        _names.DrawCircle(you, 9, new("120e14"), true, -1, true);
        _names.DrawCircle(you, 7, new("7fb4ff"), true, -1, true);
        Write(you + new Vector2(0, -15), "You", NameSize + 3, Colors.White);
        Write(new(Size.X / 2, Size.Y - 14), Pad.InUse ? "Press the right stick or B to close" : "Press M or Escape to close", 18, new("d8cfe0"));
    }
}
