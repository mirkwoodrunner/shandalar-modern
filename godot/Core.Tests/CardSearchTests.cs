using System.Linq;
using NUnit.Framework;
using ShandalarModern.Overworld;

namespace ShandalarModern.Tests;

public class CardSearchTests
{
    private static WindowCard Card(string name, string colors, string kind, int cost, string text = "", string pile = "deck") =>
        new($"{pile}:{name}", name, Group: pile, About: new(name, colors, kind, cost, text, pile));

    private static readonly WindowCard[] Cards =
    [
        Card("Shivan Dragon", "R", "creature", 6, "Creature Dragon Flying"),
        Card("Mountain", "R", "land", 0, "Land Basic Mountain"),
        Card("Fireball", "R", "sorcery", 1, "Sorcery Deals X damage"),
        Card("Sol Ring", "C", "artifact", 1, "Artifact Add {C}{C}"),
        Card("Stangg", "RG", "creature", 6, "Legendary Creature Human Warrior"),
        Card("Air Elemental", "U", "creature", 5, "Creature Elemental Flying", "collection"),
        Card("Counterspell", "U", "instant", 2, "Instant Counter target spell", "collection"),
    ];

    private static string Names(CardSearch search) => string.Join(", ", search.Of(Cards).Select(c => c.Card));

    [Test]
    public void The_piles_stay_apart_in_every_order()
    {
        Assert.That(Names(new()), Is.EqualTo("Fireball, Sol Ring, Shivan Dragon, Stangg, Mountain, Counterspell, Air Elemental"));
        Assert.That(Names(new() { Order = CardOrder.Name }), Is.EqualTo("Fireball, Mountain, Shivan Dragon, Sol Ring, Stangg, Air Elemental, Counterspell"));
        Assert.That(Names(new() { Order = CardOrder.Type }), Is.EqualTo("Shivan Dragon, Stangg, Sol Ring, Fireball, Mountain, Air Elemental, Counterspell"));
        Assert.That(Names(new() { Pile = "collection" }), Is.EqualTo("Counterspell, Air Elemental"));
    }

    [Test]
    public void A_search_looks_at_name_type_and_text_for_every_word()
    {
        Assert.That(Names(new() { Text = "  flying " }), Is.EqualTo("Shivan Dragon, Air Elemental"));
        Assert.That(Names(new() { Text = "DRAGON fly" }), Is.EqualTo("Shivan Dragon"));
        Assert.That(Names(new() { Text = "dragon counter" }), Is.Empty);
    }

    [Test]
    public void A_card_of_two_colors_is_found_under_both()
    {
        Assert.That(Names(new() { Colors = "G" }), Is.EqualTo("Stangg"));
        Assert.That(Names(new() { Colors = "CU" }), Is.EqualTo("Sol Ring, Counterspell, Air Elemental"));
        Assert.That(Names(new() { Colors = "R", Text = "creature" }), Is.EqualTo("Shivan Dragon, Stangg"));
    }

    [Test]
    public void Only_words_and_colors_leave_cards_out_of_a_pile()
    {
        Assert.That(new[] { new CardSearch { Text = " " }, new() { Pile = "deck", Order = CardOrder.Name }, new() { Text = "x" }, new() { Colors = "W" } }.Select(s => s.Narrows),
            Is.EqualTo(new[] { false, false, true, true }));
    }
}
