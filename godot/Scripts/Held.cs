using System;
using System.Collections.Generic;
using Godot;

namespace ShandalarModern;

/// <summary>
/// Lets go of textures, meshes, materials and the like on the main thread only. .NET would do it on a
/// thread of its own, at any moment, and the game crashes when that moment is the one in which Godot
/// frees a node that shows them, or loads the same file again.
/// </summary>
public static class Held
{
    private const int Pause = 20; // Frames between two looks.
    private static readonly HashSet<RefCounted> Things = [];
    private static readonly Dictionary<string, Resource> Files = [];
    private static int _frames;

    /// <summary>
    /// For anything made for a node, as soon as it is made. It is gone once Godot no longer uses it, even
    /// if a field still points to it, so not for things that wait to be shown later.
    /// </summary>
    public static T Kept<T>(this T thing) where T : RefCounted
    {
        Things.Add(thing);
        return thing;
    }

    /// <summary>A file of the game. It stays loaded, because everything loaded here is used again.</summary>
    public static T Load<T>(string path) where T : Resource
    {
        if (!Files.TryGetValue(path, out var file)) Files[path] = file = GD.Load<T>(path);
        return (T)file;
    }

    /// <summary>Call this every frame.</summary>
    public static void Sweep()
    {
        if (++_frames % Pause != 0) return;
        Things.RemoveWhere(thing =>
        {
            if (thing.GetReferenceCount() > 1) return false;
            thing.Dispose();
            return true;
        });
    }

    /// <summary>
    /// Call this when the game closes. Cleans up a last time and then never again, because .NET would go
    /// on doing it while Godot takes itself apart. The system gets all the memory back anyway.
    /// </summary>
    public static void Close()
    {
        GC.Collect();
        GC.WaitForPendingFinalizers();
        GC.TryStartNoGCRegion(64 * 1024 * 1024);
    }
}
