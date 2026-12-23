using System;
using Godot;

namespace ShandalarModern;

/// <summary>Builds small colored models out of simple shapes, as one mesh with flat faces.</summary>
public sealed class Sculptor
{
    private readonly SurfaceTool _tool = new();
    private Transform3D _at = Transform3D.Identity;

    public Sculptor() => _tool.Begin(Mesh.PrimitiveType.Triangles);

    public ArrayMesh Finish(Material material)
    {
        var mesh = _tool.Commit();
        mesh.SurfaceSetMaterial(0, material);
        return mesh;
    }

    /// <summary>Places the next shapes relative to this.</summary>
    public Sculptor At(Vector3 position, float turn = 0, float tilt = 0)
    {
        _at = new(Basis.FromEuler(new(tilt, turn, 0)), position);
        return this;
    }

    private void Triangle(Vector3 a, Vector3 b, Vector3 c, Color color)
    {
        (a, b, c) = (_at * a, _at * b, _at * c);
        var normal = (c - a).Cross(b - a).Normalized();
        foreach (var v in new[] { a, b, c })
        {
            _tool.SetColor(color);
            _tool.SetNormal(normal);
            _tool.AddVertex(v);
        }
    }

    private void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Color color)
    {
        Triangle(a, b, c, color);
        Triangle(a, c, d, color);
    }

    /// <summary>A cone, cylinder or anything between, standing on (0, foot, 0).</summary>
    public Sculptor Cone(float foot, float height, float bottom, float top, Color color, int sides = 7, Color? tip = null)
    {
        for (var i = 0; i < sides; i++)
        {
            var (s0, c0) = Mathf.SinCos(Mathf.Tau * i / sides);
            var (s1, c1) = Mathf.SinCos(Mathf.Tau * (i + 1) / sides);
            Vector3 a = new(s0 * bottom, foot, c0 * bottom), b = new(s1 * bottom, foot, c1 * bottom);
            Vector3 c = new(s1 * top, foot + height, c1 * top), d = new(s0 * top, foot + height, c0 * top);
            Triangle(a, c, b, color);
            if (top <= 0) continue;
            Triangle(a, d, c, color);
            Triangle(d, new(0, foot + height, 0), c, tip ?? color);
        }
        return this;
    }

    public Sculptor Ball(Vector3 center, Vector3 size, Color color, int sides = 8)
    {
        var rings = sides / 2 + 1;
        Vector3 On(int ring, int side)
        {
            var (up, out_) = (Mathf.Cos(Mathf.Pi * ring / rings), Mathf.Sin(Mathf.Pi * ring / rings));
            var (s, c) = Mathf.SinCos(Mathf.Tau * side / sides);
            return center + new Vector3(s * out_, up, c * out_) * size;
        }
        for (var r = 0; r < rings; r++)
        {
            for (var i = 0; i < sides; i++) Quad(On(r, i), On(r, i + 1), On(r + 1, i + 1), On(r + 1, i), color);
        }
        return this;
    }

    public Sculptor Box(Vector3 center, Vector3 size, Color color)
    {
        var h = size / 2;
        Vector3 P(int x, int y, int z) => center + new Vector3(x * h.X, y * h.Y, z * h.Z);
        Quad(P(-1, 1, 1), P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), color);
        Quad(P(-1, -1, 1), P(-1, 1, 1), P(1, 1, 1), P(1, -1, 1), color);
        Quad(P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1), P(-1, -1, -1), color);
        Quad(P(1, -1, 1), P(1, 1, 1), P(1, 1, -1), P(1, -1, -1), color);
        Quad(P(-1, -1, -1), P(-1, 1, -1), P(-1, 1, 1), P(-1, -1, 1), color);
        return this;
    }

    /// <summary>Four walls and a pitched roof.</summary>
    public Sculptor House(Vector3 size, Color wall, Color roof, float pitch = 0.6f)
    {
        Box(new(0, size.Y / 2, 0), size, wall);
        var (x, y, z, top) = (size.X / 2 * 1.18f, size.Y * 0.97f, size.Z / 2 * 1.14f, size.Y + size.X * pitch);
        Quad(new(-x, y, -z), new(0, top, -z), new(0, top, z), new(-x, y, z), roof);
        Quad(new(x, y, z), new(0, top, z), new(0, top, -z), new(x, y, -z), roof.Darkened(0.12f));
        Triangle(new(-x, y, z), new(x, y, z), new(0, top, z), wall.Darkened(0.1f));
        Triangle(new(x, y, z), new(-x, y, z), new(0, top, z), wall.Darkened(0.1f));
        Triangle(new(-x, y, -z), new(x, y, -z), new(0, top, -z), wall.Darkened(0.1f));
        Triangle(new(x, y, -z), new(-x, y, -z), new(0, top, -z), wall.Darkened(0.1f));
        return Box(new(0, size.Y * 0.3f, size.Z / 2 + 0.002f), new(size.X * 0.24f, size.Y * 0.6f, 0.01f), new("2b1c14"));
    }

    /// <summary>A round tower with battlements or, given a roof color, a pointed roof.</summary>
    public Sculptor Tower(float height, float radius, Color stone, Color? roof = null)
    {
        Cone(0, height, radius * 1.1f, radius, stone, 9, stone.Darkened(0.5f));
        Cone(height * 0.94f, height * 0.1f, radius * 1.25f, radius * 1.25f, stone.Lightened(0.08f), 9, stone.Darkened(0.5f));
        if (roof is { } color) Cone(height * 1.04f, radius * 3.1f, radius * 1.35f, 0, color, 9);
        return this;
    }
}
