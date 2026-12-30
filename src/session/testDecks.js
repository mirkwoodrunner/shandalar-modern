// src/session/testDecks.js
// Sets of cards for the owner to try by hand, offered in the sandbox. Whoever changes how cards work writes one here,
// and takes it out again once the cards have been checked.
//
// Each has: id, name, `check` (what to look for, one line each), `deck` and `opponent` (deck ids), `hand` (what the
// player starts with), and `foeHand` if the opponent gets cards too. Moxes are in the hands so that nobody waits for land.

export const TEST_DECKS = [
  {
    id: 'scripts-red', name: 'Card scripts: red and artifacts', deck: 'RED_BURN', opponent: 'BLUE_TEMPO',
    hand: ['mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'lightning_blast', 'mogg_fanatic', 'flowstone_giant', 'bottle_gnomes', 'energizer'],
    check: [
      'Lightning Blast: 4 damage to a creature or a player.',
      'Mogg Fanatic: sacrifice it for 1 damage.',
      'Flowstone Giant: {R} gives +2/-2. A second use leaves it 7/-1, so it dies.',
      'Bottle Gnomes: sacrifice them for 3 life.',
      'Energizer: {2} and tap for a +1/+1 counter.',
    ],
  },
  {
    id: 'scripts-green-white', name: 'Card scripts: green and white', deck: 'GREEN_STOMPY', opponent: 'BLUE_TEMPO',
    hand: ['mox_emerald', 'mox_emerald', 'mox_pearl', 'mox_pearl', 'winters_grasp', 'needle_storm', 'advance_scout', 'venerable_monk'],
    check: [
      "Winter's Grasp: destroys a land, and nothing but a land.",
      'Needle Storm: keep it until they have a flyer. 4 damage to every flyer, yours too.',
      'Venerable Monk: 2 life as it enters.',
      'Advance Scout: {W} gives a creature first strike. Try it after blocks.',
    ],
  },
  {
    id: 'scripts-blue-black', name: 'Card scripts: blue and black', deck: 'BLACK_CONTROL', opponent: 'WHITE_WEENIE',
    hand: ['mox_jet', 'mox_jet', 'mox_sapphire', 'mox_sapphire', 'mox_ruby', 'mox_ruby', 'pit_imp', 'kingfisher', 'lightning_blast'],
    check: [
      'Pit Imp: {B} gives +1/+0, at most twice a turn.',
      'Kingfisher: kill it with your own Lightning Blast. You draw a card.',
    ],
  },
  {
    id: 'scripts-ai', name: 'Card scripts: the opponent has them', deck: 'GREEN_STOMPY', opponent: 'RED_BURN',
    hand: ['mox_emerald', 'mox_emerald', 'mox_pearl', 'mox_pearl', 'venerable_monk', 'advance_scout', 'serra_angel'],
    foeHand: ['mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_jet', 'lightning_blast', 'mogg_fanatic', 'flowstone_giant', 'pit_imp', 'energizer'],
    check: [
      'Watch what they do with their cards. Note anything that looks foolish.',
      'Do they pump Flowstone Giant and Pit Imp in combat, and not to their deaths?',
      'Do they use Mogg Fanatic on a creature worth more than it?',
    ],
  },
];
