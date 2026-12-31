// src/session/testDecks.js
// Sets of cards for the owner to try by hand, offered in the sandbox. Whoever changes how cards work writes one here,
// and takes it out again once the cards have been checked.
//
// Each has: id, name, `check` (what to look for, one line each), `deck` and `opponent` (deck ids), `hand` (what the
// player starts with), and `foeHand` if the opponent gets cards too. Moxes are in the hands so that nobody waits for land.
// The opponent is the goblins, who have no counterspells and nothing that removes a creature or an enchantment.

export const TEST_DECKS = [
  {
    id: 'negate-hack', name: 'Negate and Numerical Hack', deck: 'BLUE_TEMPO', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_sapphire', 'mox_sapphire', 'mox_emerald', 'mox_pearl', 'mox_pearl', 'grizzly_bears', 'savannah_lions', 'holy_strength', 'crusade', 'giant_growth', 'negate', 'numerical_hack'],
    check: [
      'Put Holy Strength on your Bears, and play Crusade.',
      'Negate: swap one sign on Holy Strength or Crusade. Does the card text match the strength?',
      'Numerical Hack: every copy of one number on a card goes up by 1. Try it on Crusade.',
      'Both can aim at a spell: hold Ctrl (R2 on a gamepad) while you cast Giant Growth, then aim one at it.',
    ],
  },
  {
    id: 'evening', name: 'Some Enchanted Evening', deck: 'GREEN_STOMPY', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_pearl', 'mox_pearl', 'grizzly_bears', 'savannah_lions', 'holy_strength', 'crusade', 'some_enchanted_evening', 'disenchant'],
    check: [
      'With Holy Strength on your Bears and Crusade out, cast the Evening. Both double, in text and strength.',
      'An enchantment played after the Evening is doubled too.',
      'Disenchant the Evening: the numbers go back.',
    ],
  },
  {
    id: 'battle-swap', name: 'Battle Swap', deck: 'BLUE_TEMPO', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_sapphire', 'mox_ruby', 'mox_emerald', 'mox_emerald', 'grizzly_bears', 'hill_giant', 'battle_swap'],
    foeHand: ['mox_pearl', 'mox_pearl', 'savannah_lions', 'white_knight'],
    check: [
      'Attack with both creatures, and cast Battle Swap once they have blocked.',
      'It can be aimed at a creature that is in the fight, and at nothing else.',
    ],
  },
  {
    id: 'numbers-ai', name: 'Number changes: the opponent has them', deck: 'GREEN_STOMPY', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_emerald', 'mox_emerald', 'mox_pearl', 'mox_pearl', 'grizzly_bears', 'holy_strength', 'crusade'],
    foeHand: ['mox_sapphire', 'mox_sapphire', 'mox_emerald', 'mox_emerald', 'mox_pearl', 'mox_pearl', 'negate', 'numerical_hack', 'crusade', 'holy_strength', 'some_enchanted_evening'],
    check: [
      'Put Holy Strength on your Bears and see what they do about it.',
      'Do they use Negate and Numerical Hack to their own advantage?',
      'Do they cast the Evening only when it helps them more than you?',
    ],
  },
  {
    id: 'more-numbers', name: 'Numbers on more enchantments', deck: 'BLUE_TEMPO', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_sapphire', 'mox_sapphire', 'mox_emerald', 'mox_emerald', 'mox_pearl', 'mox_pearl', 'mox_ruby', 'mox_ruby', 'savannah_lions', 'castle', 'manabarbs', 'numerical_hack', 'negate', 'some_enchanted_evening'],
    check: [
      'Numerical Hack on Castle: Savannah Lions gets +0/+3 instead of +0/+2.',
      'Negate on Castle: the bonus turns into a penalty.',
      'Manabarbs under the Evening deals 2 damage for each land tapped. Moxes are not lands.',
    ],
  },
  {
    id: 'numbers-in-abilities', name: 'Numbers in abilities and limits', deck: 'BLUE_TEMPO', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_jet', 'mox_jet', 'mox_ruby', 'mox_ruby', 'mox_emerald', 'mox_emerald', 'mox_sapphire', 'mox_pearl', 'mox_pearl', 'savannah_lions', 'savannah_lions', 'savannah_lions', 'firebreathing', 'greed', 'smoke', 'numerical_hack', 'some_enchanted_evening'],
    check: [
      'Under the Evening, Firebreathing gives +2/+0 and Greed costs 4 life for a card.',
      'Attack with all three Lions. Smoke under the Evening lets two of them untap, and you choose them one at a time.',
      'Numerical Hack on Greed (cast without the Evening) makes it cost 3 life.',
    ],
  },
  {
    id: 'pick-on-table', name: 'Picking cards on the battlefield', deck: 'BLUE_TEMPO', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_jet', 'mox_jet', 'mox_jet', 'mox_pearl', 'mox_pearl', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'savannah_lions', 'savannah_lions', 'savannah_lions', 'holy_strength', 'the_abyss', 'lord_of_the_pit'],
    check: [
      'Put Holy Strength on one of the Lions, and cast The Abyss or Lord of the Pit.',
      'In your upkeep you click the creature that you lose. Can you tell which Lions is the enchanted one?',
      'Clicking Holy Strength picks the Lions that wears it.',
    ],
  },
  {
    id: 'numbers-on-spells', name: 'Numbers on spells', deck: 'BLUE_TEMPO', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_sapphire', 'mox_sapphire', 'mox_sapphire', 'mox_ruby', 'mox_emerald', 'mox_pearl', 'mox_pearl', 'grizzly_bears', 'lightning_bolt', 'ancestral_recall', 'giant_growth', 'healing_salve', 'numerical_hack', 'numerical_hack', 'negate'],
    check: [
      'Hold Ctrl (R2 on a gamepad) while you cast Lightning Bolt, then aim Numerical Hack at it: 4 damage.',
      'The same with Ancestral Recall draws 4 cards, and with Healing Salve gains 4 life.',
      'Negate on a Giant Growth can kill the creature it was cast on.',
      'In the graveyard each card reads as printed again.',
    ],
  },
  {
    id: 'ai-answers-numbers', name: 'The AI changes numbers of spells', deck: 'GREEN_STOMPY', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'grizzly_bears', 'grizzly_bears', 'grizzly_bears', 'giant_growth', 'giant_growth'],
    foeHand: ['mox_sapphire', 'mox_sapphire', 'mox_sapphire', 'mox_ruby', 'mox_ruby', 'negate', 'negate', 'numerical_hack', 'numerical_hack', 'lightning_bolt', 'lightning_bolt'],
    check: [
      'Cast Giant Growth on a Bears once the opponent has a Mox Sapphire untapped. They should Negate it, and the Bears dies.',
      'They only raise a Lightning Bolt with Numerical Hack if the extra damage kills something or wins the duel.',
    ],
  },
];
