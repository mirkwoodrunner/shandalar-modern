using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// The ground, the sea and the fog over what nobody has seen. One tile is one unit wide, tile (x, y)
/// reaches from (x, y) to (x + 1, y + 1) on the ground, and the sea lies at height 0.
/// </summary>
public partial class Land : Node3D
{
    private const int Fine = 5; // Ground points along one tile.
    private const float FogHeight = 1.7f;
    private static readonly string[] Kinds = ["PLAINS", "FOREST", "SWAMP", "MOUNTAIN", "ISLAND", "WATER"];

    private readonly FastNoiseLite _hills = new() { Seed = 5, Frequency = 0.55f, FractalOctaves = 3 };
    private readonly FastNoiseLite _ridges = new() { Seed = 9, Frequency = 0.42f, FractalType = FastNoiseLite.FractalTypeEnum.Ridged, FractalOctaves = 3 };
    private readonly HashSet<int> _known = [];
    private readonly HashSet<int> _clearing = [];
    private Journey _map = null!;
    private int[,] _kind = null!;
    private float[,] _heights = null!;
    private Image _fog = null!;
    private ImageTexture _fogTexture = null!;

    public int Width => _map.Width;
    public int Depth => _map.Height;
    public string TerrainAt(int x, int y) => x < 0 || y < 0 || x >= Width || y >= Depth ? "WATER" : _map.Terrain[y][x];
    public bool Knows(int x, int y) => _known.Contains(y * Width + x);

    public void Build(Journey map)
    {
        _map = map;
        _kind = new int[Width, Depth];
        for (var y = 0; y < Depth; y++) for (var x = 0; x < Width; x++) _kind[x, y] = Array.IndexOf(Kinds, map.Terrain[y][x]);
        _heights = new float[Width * Fine + 1, Depth * Fine + 1];
        for (var j = 0; j <= Depth * Fine; j++)
        {
            for (var i = 0; i <= Width * Fine; i++) _heights[i, j] = Shape((float)i / Fine, (float)j / Fine);
        }

        var first = Image.CreateEmpty(Width, Depth, false, Image.Format.Rgba8);
        var second = Image.CreateEmpty(Width, Depth, false, Image.Format.Rgba8);
        for (var y = 0; y < Depth; y++)
        {
            for (var x = 0; x < Width; x++)
            {
                float Is(int kind) => _kind[x, y] == kind ? 1 : 0;
                first.SetPixel(x, y, new(Is(0), Is(1), Is(2), Is(3)));
                second.SetPixel(x, y, new(Is(4), Is(5), 0));
            }
        }
        var bed = Image.CreateEmpty(Width * Fine + 1, Depth * Fine + 1, false, Image.Format.Rf);
        for (var j = 0; j <= Depth * Fine; j++) for (var i = 0; i <= Width * Fine; i++) bed.SetPixel(i, j, new(_heights[i, j], 0, 0));
        _fog = Image.CreateEmpty(Width, Depth, false, Image.Format.R8);
        _fogTexture = ImageTexture.CreateFromImage(_fog).Kept();

        var size = new Vector2(Width, Depth);
        var clouds = Clouds().Kept();
        AddChild(new MeshInstance3D { Mesh = Ground().Kept(), MaterialOverride = Shaded("land", ("clouds", clouds), ("first", ImageTexture.CreateFromImage(first).Kept()), ("second", ImageTexture.CreateFromImage(second).Kept()), ("size", size)) });
        if (map.Roads.Length > 0) AddChild(Roads());
        AddChild(Sheet(0, 60, Shaded("sea", ("clouds", clouds), ("bed", ImageTexture.CreateFromImage(bed).Kept()), ("size", size))));
        var fog = Sheet(FogHeight, 60, Shaded("mist", ("clouds", clouds), ("known", _fogTexture), ("size", size)));
        ((ShaderMaterial)fog.MaterialOverride).RenderPriority = 10;
        AddChild(fog);
    }

    /// <summary>Two kinds of noise that repeat without a seam, one rich in detail and one soft.</summary>
    public static ImageTexture Clouds()
    {
        const int Side = 512;
        var rich = new FastNoiseLite { Seed = 3, Frequency = 0.03f, FractalOctaves = 5 }.GetSeamlessImage(Side, Side);
        var soft = new FastNoiseLite { Seed = 4, Frequency = 0.06f, FractalType = FastNoiseLite.FractalTypeEnum.None }.GetSeamlessImage(Side, Side);
        var (a, b) = (rich.GetData(), soft.GetData());
        var both = new byte[Side * Side * 2];
        for (var i = 0; i < a.Length; i++) (both[i * 2], both[i * 2 + 1]) = (a[i], b[i]);
        var image = Image.CreateFromData(Side, Side, false, Image.Format.Rg8, both);
        image.GenerateMipmaps();
        return ImageTexture.CreateFromImage(image);
    }

    private static ShaderMaterial Shaded(string shader, params (string Name, Variant Value)[] values)
    {
        var material = new ShaderMaterial { Shader = Held.Load<Shader>($"res://Shaders/{shader}.gdshader") }.Kept();
        foreach (var (name, value) in values) material.SetShaderParameter(name, value);
        return material;
    }

    private MeshInstance3D Sheet(float height, float margin, Material material) => new()
    {
        Mesh = new PlaneMesh { Size = new(Width + margin * 2, Depth + margin * 2) }.Kept(),
        Position = new(Width / 2f, height, Depth / 2f),
        MaterialOverride = material,
        CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
    };

    // -- Shape of the ground -----------------------------------------------------------------------------------

    private float Shape(float x, float y)
    {
        // How much of each kind of land there is here, from the four nearest tile centres.
        Span<float> share = stackalloc float[6];
        var (cx, cy) = (x - 0.5f, y - 0.5f);
        var (x0, y0) = (Mathf.FloorToInt(cx), Mathf.FloorToInt(cy));
        var (fx, fy) = (Mathf.SmoothStep(0, 1, cx - x0), Mathf.SmoothStep(0, 1, cy - y0));
        for (var j = 0; j < 2; j++)
        {
            for (var i = 0; i < 2; i++)
            {
                var (tx, ty) = (x0 + i, y0 + j);
                var kind = tx < 0 || ty < 0 || tx >= Width || ty >= Depth ? 5 : _kind[tx, ty];
                share[kind] += (i == 0 ? 1 - fx : fx) * (j == 0 ? 1 - fy : fy);
            }
        }
        var bumps = _hills.GetNoise2D(x, y);
        var ridge = Math.Max(0, _ridges.GetNoise2D(x, y) + 0.35f);
        var flat = _map.Places.Length == 0 ? 0 : Mathf.SmoothStep(1.5f, 0.55f, Mathf.Sqrt(_map.Places.Min(p => (p.X + 0.5f - x) * (p.X + 0.5f - x) + (p.Y + 0.5f - y) * (p.Y + 0.5f - y))));
        var mountain = Mathf.Lerp(0.22f + ridge * 0.95f + bumps * 0.12f, 0.26f, flat);
        var dry = 1 - share[5];
        var land = dry <= 0.001f ? 0.05f : (share[0] * (0.13f + bumps * 0.09f) + share[1] * (0.17f + bumps * 0.12f)
            + share[2] * (0.055f + bumps * 0.03f) + share[3] * mountain + share[4] * (0.11f + bumps * 0.1f)) / dry;
        // A traveller can stand close to the water, so the shore keeps to the water's side of the line.
        return Mathf.Lerp(Math.Max(land, 0.045f), -0.75f, Mathf.SmoothStep(0.5f, 1.05f, share[5] + _hills.GetNoise2D(x * 2 + 90, y * 2) * 0.1f));
    }

    /// <summary>Height of the ground at a point.</summary>
    public float At(float x, float y)
    {
        var (gx, gy) = (Mathf.Clamp(x * Fine, 0, Width * Fine - 0.001f), Mathf.Clamp(y * Fine, 0, Depth * Fine - 0.001f));
        var (i, j) = ((int)gx, (int)gy);
        return Mathf.Lerp(Mathf.Lerp(_heights[i, j], _heights[i + 1, j], gx - i), Mathf.Lerp(_heights[i, j + 1], _heights[i + 1, j + 1], gx - i), gy - j);
    }

    public Vector3 On(double x, double y) => new((float)x, Math.Max(0, At((float)x, (float)y)), (float)y);

    private ArrayMesh Ground()
    {
        var (w, h) = (Width * Fine + 1, Depth * Fine + 1);
        var points = new Vector3[w * h];
        var normals = new Vector3[w * h];
        var order = new List<int>((w - 1) * (h - 1) * 6);
        for (var j = 0; j < h; j++)
        {
            for (var i = 0; i < w; i++)
            {
                points[j * w + i] = new((float)i / Fine, _heights[i, j], (float)j / Fine);
                float H(int a, int b) => _heights[Math.Clamp(a, 0, w - 1), Math.Clamp(b, 0, h - 1)];
                normals[j * w + i] = new Vector3(H(i - 1, j) - H(i + 1, j), 2f / Fine, H(i, j - 1) - H(i, j + 1)).Normalized();
                if (i == w - 1 || j == h - 1) continue;
                var at = j * w + i;
                order.AddRange([at, at + 1, at + w, at + 1, at + w + 1, at + w]);
            }
        }
        var arrays = new Godot.Collections.Array();
        arrays.Resize((int)Mesh.ArrayType.Max);
        arrays[(int)Mesh.ArrayType.Vertex] = points;
        arrays[(int)Mesh.ArrayType.Normal] = normals;
        arrays[(int)Mesh.ArrayType.Index] = order.ToArray();
        var mesh = new ArrayMesh();
        mesh.AddSurfaceFromArrays(Mesh.PrimitiveType.Triangles, arrays);
        return mesh;
    }

    /// <summary>Packed earth from the middle of each road tile to its neighbors, curving where the road only turns.</summary>
    private MeshInstance3D Roads()
    {
        const float Half = 0.13f, Lift = 0.022f;
        const int Parts = 16;
        // Feet wear a road unevenly: it wanders, swells and thins, its edges crumble into the grass, and the
        // earth is patchy. All of it follows from the place alone, so that the pieces of two tiles still meet.
        var wander = new FastNoiseLite { Seed = 21, Frequency = 0.6f, FractalOctaves = 1 };
        var fray = new FastNoiseLite { Seed = 22, Frequency = 2.6f, FractalOctaves = 3 };
        var patch = new FastNoiseLite { Seed = 23, Frequency = 3.5f, FractalOctaves = 2 };
        var (dark, light) = (new Color("a4824f"), new Color("c2a066"));
        var road = _map.Roads.ToHashSet();
        var mesh = new SurfaceTool();
        mesh.Begin(Mesh.PrimitiveType.Triangles);
        void Strip(Vector2 from, Vector2 bend, Vector2 to)
        {
            Vector2 At(float t) => from.Lerp(bend, t).Lerp(bend.Lerp(to, t), t);
            // Across the road: the faded rim, the worn earth on both sides of the middle, and the other rim.
            (Vector3 At, Color Color)[] Across(float t)
            {
                var (at, way) = (At(t), (At(Math.Min(1, t + 0.02f)) - At(Math.Max(0, t - 0.02f))).Normalized());
                var out_ = new Vector2(-way.Y, way.X) * Half;
                var middle = at + new Vector2(wander.GetNoise2D(at.X, at.Y), wander.GetNoise2D(at.X + 57, at.Y)) * 0.11f;
                (Vector3, Color) Point(float share, float alpha)
                {
                    var probe = at + out_ * Math.Sign(share);
                    var point = middle + out_ * share * (1 + fray.GetNoise2D(probe.X, probe.Y) * (alpha < 1 ? 0.9f : 0.5f));
                    var color = dark.Lerp(light, Mathf.Clamp(0.5f + patch.GetNoise2D(point.X, point.Y) * 1.4f, 0, 1));
                    return (On(point.X, point.Y) + Vector3.Up * Lift, color with { A = alpha });
                }
                return [Point(1.4f, 0), Point(0.7f, 0.95f), Point(-0.7f, 0.95f), Point(-1.4f, 0)];
            }
            for (var i = 0; i < Parts; i++)
            {
                var (a, b) = (Across((float)i / Parts), Across((float)(i + 1) / Parts));
                for (var lane = 0; lane < 3; lane++)
                {
                    foreach (var (point, color) in new[] { a[lane], a[lane + 1], b[lane], a[lane + 1], b[lane + 1], b[lane] })
                    {
                        mesh.SetNormal(Vector3.Up);
                        mesh.SetColor(color);
                        mesh.AddVertex(point);
                    }
                }
            }
        }
        foreach (var tile in road)
        {
            var (x, y) = (tile % Width, tile / Width);
            var middle = new Vector2(x + 0.5f, y + 0.5f);
            var ends = new (int X, int Y)[] { (0, -1), (-1, 0), (1, 0), (0, 1) }
                .Where(s => x + s.X >= 0 && x + s.X < Width && road.Contains((y + s.Y) * Width + x + s.X))
                .Select(s => middle + new Vector2(s.X, s.Y) * 0.5f).ToArray();
            if (ends.Length == 2) Strip(ends[0], middle, ends[1]);
            else foreach (var end in ends) Strip(middle, middle.Lerp(end, 0.5f), end);
        }
        var earth = new StandardMaterial3D { VertexColorUseAsAlbedo = true, VertexColorIsSrgb = true, Transparency = BaseMaterial3D.TransparencyEnum.Alpha, Roughness = 1, CullMode = BaseMaterial3D.CullModeEnum.Disabled }.Kept();
        return new MeshInstance3D { Mesh = mesh.Commit().Kept(), MaterialOverride = earth, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off };
    }

    // -- Fog ---------------------------------------------------------------------------------------------------

    public void Reveal(IEnumerable<int> tiles, bool atOnce = false)
    {
        foreach (var tile in tiles)
        {
            if (!_known.Add(tile)) continue;
            _clearing.Add(tile);
            if (atOnce) _fog.SetPixel(tile % Width, tile / Width, Colors.White);
        }
        if (atOnce) _fogTexture.Update(_fog);
    }

    public override void _Process(double delta)
    {
        if (_clearing.Count == 0) return;
        foreach (var tile in _clearing.ToList())
        {
            var (x, y) = (tile % Width, tile / Width);
            var clear = Math.Min(1, _fog.GetPixel(x, y).R + (float)delta * 2.2f);
            _fog.SetPixel(x, y, new(clear, 0, 0));
            if (clear >= 1) _clearing.Remove(tile);
        }
        _fogTexture.Update(_fog);
    }
}
