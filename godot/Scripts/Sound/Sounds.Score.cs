using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Godot;

namespace ShandalarModern;

/// <summary>
/// The music of the journey. Every place has its own pieces, which come up in a random order. Each plays to its end,
/// and then only the surroundings are heard for a while. Back from a duel or a town, the piece goes on where it was.
/// </summary>
public partial class Sounds
{
    /// <summary>Everywhere that has music. The files in the folder begin with these words.</summary>
    public static readonly string[] Places = ["map", "town", "held", "dungeon", "castle"];

    private const float ScoreLevel = -13;
    /// <summary>How long it is quiet after a piece, and how long the music takes to come or go, in seconds.</summary>
    private const double Rest = 25, Turn = 1.5;

    private readonly AudioStreamPlayer _score = new() { Bus = Tunes };
    /// <summary>Which pieces are still to come in each place, and where the last one was left.</summary>
    private readonly Dictionary<string, Queue<string>> _coming = [];
    private readonly Dictionary<string, (string Piece, float At)> _left = [];
    private string? _place, _asked, _piece;
    private Task<AudioStreamOggVorbis?>? _loading;
    private double _askedAt, _quiet;
    private float _here;
    private readonly Dictionary<string, string> _lastOf = [];

    /// <summary>Says where the player is. To be called all the time: the music only changes after a moment.</summary>
    /// <param name="place">One of <see cref="Places"/>, or null for no music.</param>
    public static void Score(string? place)
    {
        if (_only is not { } here || here._asked == place) return;
        (here._asked, here._askedAt) = (place, here._now);
    }

    /// <summary>The names of the pieces of a place.</summary>
    public static string[] PiecesOf(string place) => !Directory.Exists(Folder) ? [] : [.. Directory.GetFiles(Folder, $"{place}_*.ogg").Select(f => Path.GetFileNameWithoutExtension(f)!).Order(StringComparer.Ordinal)];

    private void PlayScore(double seconds)
    {
        var leaves = _place != _asked && (_asked is null || _now - _askedAt > 0.6);
        _here = Mathf.MoveToward(_here, leaves ? 0 : 1, (float)(seconds / Turn));
        if (_score.Playing) _score.VolumeDb = ScoreLevel + Mathf.LinearToDb(Mathf.Max(_here, 0.001f));
        if (leaves)
        {
            if (_score.Playing && _here > 0 || _loading is { IsCompleted: false }) return;
            if (_loading is { IsCompletedSuccessfully: true }) _loading.Result?.Kept();
            if (_place is not null && _piece is not null)
            {
                if (_score.Playing) _left[_place] = (_piece, _score.GetPlaybackPosition());
                // It was not even loaded yet.
                else if (_loading is not null) _left.TryAdd(_place, (_piece, 0));
            }
            _score.Stop();
            (_place, _piece, _loading, _quiet, _here) = (_asked, null, null, _now, 0);
            return;
        }
        // The music of a duel comes to its end first.
        if (_place is null || _score.Playing || _music.Playing) return;
        if (_loading is not null)
        {
            if (!_loading.IsCompleted) return;
            var loaded = _loading.IsCompletedSuccessfully ? _loading.Result : null;
            _loading = null;
            if (loaded is null) { GD.PushWarning($"No music in {_piece}"); (_piece, _quiet) = (null, _now + Rest); return; }
            _left.Remove(_place, out var left);
            (_score.Stream, _here) = (loaded.Kept(), left.At > 0 ? 0 : 1);
            _score.VolumeDb = _here > 0 ? ScoreLevel : -60;
            _score.Play(left.At);
            Heard.Add($"music {_piece}");
        }
        else if (_piece is not null) (_piece, _quiet) = (null, _now + Rest);
        else if (_now >= _quiet && Next(_place) is { } piece)
        {
            _piece = piece;
            var file = Path.Combine(Folder, $"{piece}.ogg");
            // Some are long, and nobody should stumble on the map because of that.
            _loading = Task.Run(() => File.Exists(file) ? AudioStreamOggVorbis.LoadFromFile(file) : null);
        }
    }

    /// <summary>The piece that was left here, or the next of a shuffled round through all of them.</summary>
    private string? Next(string place)
    {
        if (_left.TryGetValue(place, out var left)) return left.Piece;
        if (!_coming.TryGetValue(place, out var coming)) _coming[place] = coming = new();
        if (coming.Count == 0)
        {
            // Only for the ear, so this doesn't need the seed of the journey.
            var round = PiecesOf(place).OrderBy(_ => GD.Randi()).ToList();
            // Not the one that has just ended.
            if (round.Count > 1 && _lastOf.GetValueOrDefault(place) == round[0]) (round[0], round[^1]) = (round[^1], round[0]);
            foreach (var piece in round) coming.Enqueue(piece);
        }
        return coming.TryDequeue(out var next) ? _lastOf[place] = next : null;
    }
}
