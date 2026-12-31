using System.Linq;
using ShandalarModern.Overworld;

namespace ShandalarModern;

/// <summary>What the journey sounds like, on the map and in an Ascent. It goes by what is different from the moment before.</summary>
public static class TravelSounds
{
    public static void Hear(MapView? before, MapView now)
    {
        if (before is not null && Sign(before, now) is { } sound) Sounds.Play(sound);
    }

    /// <summary>The sound of what has just happened. One thing often has several signs, so only the biggest is heard.</summary>
    public static string? Sign(MapView before, MapView now)
    {
        var (was, you, bad) = (before.You, now.You, now.News.Any(n => n.Tone == "bad"));
        bool Emptied(DungeonThing thing) => thing is { Kind: "CHEST", Open: true } && before.Dungeon?.Things.Any(b => b.Id == thing.Id && !b.Open) == true;
        // A town or a whole land is free again.
        bool Freed(Mage mage) => before.Mages.Any(b => b.Color == mage.Color && (mage.Defeated && !b.Defeated || mage.Links < b.Links));
        return now.Act?.Number != before.Act?.Number ? "sail"
            : now.Dungeon?.Things.Any(Emptied) == true ? "chest"
            : now.Mages.Any(Freed) ? "freed"
            : now.Attacks.Any(a => before.Attacks.All(b => b.Id != a.Id)) ? "siege"
            : you.Gold != was.Gold && !bad ? "coins"
            : you.Gems > was.Gems || you.RedAmulets > was.RedAmulets ? "gem"
            : before.Window?.Kind is "inn" or "camp" && you.Life > was.Life ? "rest"
            : bad ? "bad"
            : now.News.Any(n => n.Tone == "good") ? "good"
            : you.Deck > was.Deck ? "place" : you.Deck < was.Deck ? "draw" : null;
    }

    /// <summary>What a window sounds like that opens. Most are a page in a book.</summary>
    public static string? Opening(MapWindow window) => window.Kind switch
    {
        "encounter" or "fight" or "thief" or "arzakon" => "alarm",
        "castle" or "dungeon" => "gate",
        "ruin" or "stairs" => "stones",
        "shop" or "sell" or "trade" => "shop",
        "inn" or "guild" or "sage" => "door",
        "gems" or "market" => "stall",
        "reward" or "spoils" or "second" or "gift" => "cards",
        "town" or "conquered" => "town",
        // The music of the duel has just said it.
        "victory" or "defeat" or "over" => null,
        _ => "open",
    };

    /// <summary>What a step on this ground sounds like.</summary>
    /// <param name="land">PLAINS, FOREST, SWAMP, MOUNTAIN or ISLAND, in any case.</param>
    public static string Step(string land) => land.ToUpperInvariant() switch { "SWAMP" => "step_mud", "MOUNTAIN" => "step_stone", _ => "step_grass" };

    /// <summary>What is around the player in this land.</summary>
    public static string Air(string land) => land.ToUpperInvariant() switch
    {
        "FOREST" => "forest", "SWAMP" => "swamp", "MOUNTAIN" => "mountain", "ISLAND" or "WATER" => "sea", _ => "plains",
    };

    /// <summary>The land of a color.</summary>
    public static string LandOf(string color) => color switch { "U" => "ISLAND", "B" => "SWAMP", "R" => "MOUNTAIN", "G" => "FOREST", _ => "PLAINS" };
}
