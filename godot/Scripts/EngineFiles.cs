using System;
using Godot;

namespace ShandalarModern;

/// <summary>Files that scripts/godot-bundle.mjs generates from src/.</summary>
public static class EngineFiles
{
    private const string Folder = "res://generated/";

    public static string Read(string file)
    {
        var text = FileAccess.GetFileAsString(Folder + file);
        return text.Length > 0 ? text : throw new InvalidOperationException($"Missing {Folder}{file}. Run: npm run godot:bundle");
    }
}
