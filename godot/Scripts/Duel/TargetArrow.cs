using Godot;

namespace ShandalarModern;

/// <summary>A glowing arrow that arcs over the table from a card to its target.</summary>
public partial class TargetArrow : MeshInstance3D
{
    private readonly ImmediateMesh _mesh = new();
    private readonly ShaderMaterial _material = new() { Shader = Held.Load<Shader>("res://Shaders/arrow.gdshader"), RenderPriority = 10 };

    public required Camera3D Camera { get; init; }

    public override void _Ready()
    {
        Mesh = _mesh.Kept();
        MaterialOverride = _material.Kept();
        CastShadow = GeometryInstance3D.ShadowCastingSetting.Off;
        Visible = false;
    }

    public void Point(Vector3 from, Vector3 to, Color color)
    {
        Visible = true;
        _material.SetShaderParameter("color", color);
        _mesh.ClearSurfaces();
        var length = from.DistanceTo(to);
        if (length < 0.2f) return;
        var middle = (from + to) / 2 + Vector3.Up * Mathf.Min(1.6f, length * 0.35f);
        Vector3 At(float t) => from.Lerp(middle, t).Lerp(middle.Lerp(to, t), t);

        const int steps = 26;
        var head = Mathf.Clamp(0.55f / length, 0.06f, 0.3f);
        _mesh.SurfaceBegin(Mesh.PrimitiveType.TriangleStrip);
        for (var i = 0; i <= steps; i++) Rib(At, i / (float)steps * (1 - head), 0.12f, length);
        Rib(At, 1 - head, 0.34f, length);
        Rib(At, 1, 0.005f, length);
        _mesh.SurfaceEnd();
    }

    private void Rib(System.Func<float, Vector3> at, float t, float width, float length)
    {
        var here = at(t);
        var along = at(Mathf.Min(1, t + 0.02f)) - at(Mathf.Max(0, t - 0.02f));
        var side = along.Cross(Camera.GlobalPosition - here).Normalized() * width;
        _mesh.SurfaceSetUV(new(0, t * length * 0.12f + 0.001f));
        _mesh.SurfaceAddVertex(here - side);
        _mesh.SurfaceSetUV(new(1, t * length * 0.12f + 0.001f));
        _mesh.SurfaceAddVertex(here + side);
    }
}
