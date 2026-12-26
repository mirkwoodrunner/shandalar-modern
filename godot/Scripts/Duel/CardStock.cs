using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>
/// Gets every card ready ahead of time: fetches its art and paints it, once ever. After that no duel and no shop has
/// to wait for a picture, and the game needs no connection. It stays out of the way of duels and of open windows.
/// </summary>
public partial class CardStock : Node
{
    /// <summary>The cards that will be needed first.</summary>
    public required string[] First { get; init; }
    /// <summary>How many to paint at once, or none for now.</summary>
    public required Func<int> Pace { get; init; }
    private int _painted, _all;

    /// <summary>How far it is, or empty once everything is ready.</summary>
    public string Notice =>
        GameSettings.CardArt && CardArt.Here < CardArt.All
            ? CardArt.Offline ? $"Card art: {CardArt.Here} of {CardArt.All}. The rest comes when you are online."
                : $"Fetching card art, {CardArt.Here} of {CardArt.All}. After that, you can play offline."
            : _painted < _all ? $"Painting cards, {_painted} of {_all}" : "";

    public override async void _Ready()
    {
        // Nobody sees them there, and the checks must not reach the network.
        if (DisplayServer.GetName() == "headless") return;
        try
        {
            _ = CardArt.FetchAllAsync(First);
            var cards = await Task.Run(() => JsonSerializer.Deserialize<CardView[]>(EngineFiles.Read("cards.json"), JsonSerializerOptions.Web)!);
            var place = First.Select((id, at) => (id, at)).ToDictionary(p => p.id, p => p.at);
            cards = [.. cards.OrderBy(c => place.GetValueOrDefault(c.Id, int.MaxValue))];
            while (IsInsideTree())
            {
                // Art that is still on its way comes later, unless there is no connection.
                var left = new Queue<CardView>(await Task.Run(() => cards.Where(c => !FaceStore.Has(c)).ToArray()));
                (_all, _painted) = (cards.Length, cards.Length - left.Count);
                while (left.Count > 0 && IsInsideTree())
                {
                    if (Pace() is not (> 0 and var pace)) { await Wait(0.5); continue; }
                    var some = new List<CardView>();
                    while (some.Count < pace && left.TryDequeue(out var card))
                        if (!CardArt.Coming(card.Id)) some.Add(card);
                    if (some.Count == 0) break;
                    await CardFaces.Shared.StoreAsync(GetParent(), some);
                    _painted += some.Count;
                    await Wait(0.05);
                }
                await Wait(2);
            }
        }
        catch (Exception e) when (e is ObjectDisposedException or OperationCanceledException) { }
        catch (Exception e) { GD.PrintErr($"The cards could not be painted ahead: {e.Message}"); }
    }

    private async Task Wait(double seconds) => await ToSignal(GetTree().CreateTimer(seconds), SceneTreeTimer.SignalName.Timeout);
}
