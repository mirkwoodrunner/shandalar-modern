using System;
using System.Collections.Generic;
using System.Linq;

namespace ShandalarModern.Overworld;

public enum CardOrder { Cost, Name, Type }

/// <summary>Which cards of a window the player wants to see, and in which order.</summary>
public sealed record CardSearch
{
    private static readonly string[] Kinds = ["creature", "artifact", "enchantment", "instant", "sorcery", "land"];

    /// <summary>Every word of this has to be in a card's name, type or rules text.</summary>
    public string Text { get; init; } = "";
    /// <summary>Letters from WUBRGC. A card needs only one of them. None means every card.</summary>
    public string Colors { get; init; } = "";
    /// <summary>deck, collection, or null for both.</summary>
    public string? Pile { get; init; }
    public CardOrder Order { get; init; }

    public bool Narrows => Text.Trim().Length > 0 || Colors.Length > 0;

    /// <summary>The cards to show. Those of one group stay together, in the order the groups came in.</summary>
    public WindowCard[] Of(IReadOnlyCollection<WindowCard> cards)
    {
        var words = Text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        bool Fits(CardAbout about) => (Pile is null || about.Pile == Pile)
            && (Colors.Length == 0 || about.Colors.Any(Colors.Contains))
            && words.All(w => about.Name.Contains(w, StringComparison.OrdinalIgnoreCase) || about.Text.Contains(w, StringComparison.OrdinalIgnoreCase));
        var groups = cards.Select(c => c.Group).Distinct().ToList();
        var found = cards.Where(c => c.About is { } about && Fits(about)).OrderBy(c => groups.IndexOf(c.Group));
        found = Order switch
        {
            CardOrder.Name => found,
            CardOrder.Type => found.ThenBy(c => Array.IndexOf(Kinds, c.About!.Kind)).ThenBy(c => c.About!.Cost),
            // A land costs nothing, but nobody looks for it among the cheap spells.
            _ => found.ThenBy(c => c.About!.Kind == "land").ThenBy(c => c.About!.Cost),
        };
        return [.. found.ThenBy(c => c.About!.Name, StringComparer.OrdinalIgnoreCase)];
    }
}
