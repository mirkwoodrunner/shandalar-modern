using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Godot;
using ShandalarModern.Duel;

namespace ShandalarModern;

/// <summary>
/// Paints the cards of a window one by one in the background. The window shows each as it comes. A newer
/// window's cards go first.
/// </summary>
/// <param name="host">What stays in the tree meanwhile.</param>
/// <param name="faces">Looks cards up by their ids.</param>
public sealed class CardPainter(Node host, Func<string[], Task<CardView[]>> faces, WindowPanel window, CancellationToken stop)
{
    // Each face takes about 3 MB, so there is a limit to how many stay.
    private const int Most = 150;
    private int _turn;

    /// <summary>Cards that stay painted, whatever else has to go.</summary>
    public string[] Keep { get; set; } = [];

    /// <summary>Paints the open window's cards, those on show first.</summary>
    /// <param name="rest">Those not on show too.</param>
    public void Window(bool rest = true) => Paint([.. window.Shown, .. rest ? window.Open!.Cards.Select(c => c.Card) : []]);

    /// <summary>Stops after the card it is at.</summary>
    public void Rest() => _turn++;

    /// <summary>Paints these, in this order.</summary>
    public async void Paint(string[] cards)
    {
        if (cards.Length == 0) return;
        var turn = ++_turn;
        if (CardFaces.Shared.Count > Most) CardFaces.Shared.Keep([.. cards, .. Keep]);
        try
        {
            foreach (var card in (await faces(cards)).OrderBy(c => Array.IndexOf(cards, c.Id) is >= 0 and var at ? at : cards.Length))
            {
                if (turn != _turn) return;
                await CardFaces.Shared.PrepareAsync(host, [card], stop);
                window.Painted(card.Id);
            }
        }
        catch (Exception e) when (e is OperationCanceledException or ObjectDisposedException) { }
    }
}
