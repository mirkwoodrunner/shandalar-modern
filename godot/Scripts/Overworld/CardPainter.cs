using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>
/// Paints the cards of a window in the background, some at a time. The window shows them as they come. A newer
/// window's cards go first.
/// </summary>
/// <param name="host">What stays in the tree meanwhile.</param>
/// <param name="faces">Looks cards up by their ids.</param>
public sealed class CardPainter(Node host, Func<string[], Task<CardView[]>> faces, WindowPanel window, CancellationToken stop)
{
    // Each face takes about 3 MB, so there is a limit to how many stay.
    private const int Most = 150;
    private const int AtOnce = 10;
    private const double Patience = 0.4;
    private int _turn;

    /// <summary>Cards that stay painted, whatever else has to go.</summary>
    public string[] Keep { get; set; } = [];

    /// <summary>
    /// Gets the first cards of a window ready, so that it doesn't open on their backs. Call it before the window
    /// opens. It never takes long, whether they are ready or not.
    /// </summary>
    public async Task ReadyAsync(MapWindow next)
    {
        var first = next.Cards.Select(c => c.Card).Distinct().Take(AtOnce).Where(c => !CardFaces.Shared.Has(c)).ToArray();
        if (first.Length == 0) return;
        Rest();
        await Task.WhenAny(Load(), Task.Delay(TimeSpan.FromSeconds(Patience)));

        async Task Load()
        {
            try { await CardFaces.Shared.PrepareAsync(host, await faces(first), stop, patience: Patience); }
            catch (Exception e) when (e is OperationCanceledException or ObjectDisposedException) { }
        }
    }

    /// <summary>Paints the open window's cards, those on show first.</summary>
    /// <param name="rest">Those not on show too.</param>
    public void Window(bool rest = true) => Paint([.. window.Shown, .. rest ? window.Open!.Cards.Select(c => c.Card) : []]);

    /// <summary>Stops after the cards it is at.</summary>
    public void Rest() => _turn++;

    /// <summary>Paints these, in this order.</summary>
    public async void Paint(string[] cards)
    {
        if (cards.Length == 0) return;
        var turn = ++_turn;
        if (CardFaces.Shared.Count > Most) CardFaces.Shared.Keep([.. cards, .. Keep]);
        try
        {
            foreach (var some in (await faces(cards)).OrderBy(c => Array.IndexOf(cards, c.Id) is >= 0 and var at ? at : cards.Length).Chunk(AtOnce))
            {
                if (turn != _turn) return;
                await CardFaces.Shared.PrepareAsync(host, some, stop, patience: Patience);
                foreach (var card in some) window.Painted(card.Id);
            }
        }
        catch (Exception e) when (e is OperationCanceledException or ObjectDisposedException) { }
    }
}
