// src/session/ascentLevels.js
// The numbers of the Ascent, and what each ascension level adds to them. docs/SYSTEMS.md, Section 35.5.

/** All in one place to be tuned. */
export const NUMBERS = {
  extraLife: 10, startGold: 40, afterWin: 4, camp: 0.4, defeats: 3,
  strength: [0.425, 0.51, 0.595, 0.68, 0.765], // Of the life in difficulties.js, what enemies have in each act. It is 0.5 to 0.9 of what they have in a campaign.
  mageLife: { B: 0.65, R: 0.65 }, // Mortis and Karag have less: his castle heals the one, and the other's burns only the player.
  scrolls: 3, scrollChance: 0.4, scrollPrice: 35,
  creatures: 10, spells: 7, lands: 12,
  gold: { fight: [12, 10], lair: [25, 15], castle: [45, 15] }, // At least this much, and up to so much more.
  lairLife: 4, choice: 3, shopCards: 5, relicPrice: 75, shopRelics: 2, forgetPrice: 30, forgetMore: 15, landShare: 0.4,
  themed: 0.45, // How often a card on offer belongs to one of the color's themes (ascentThemes.js).
  // From here on, only the levels change them.
  lairs: 13, // How often a stop is a lair, next to the weights in ascentMap.js.
  enemyMore: 0, lairMore: 0, mageMore: 0, // Life on top of everything else.
  rest: 1, // How much of the wounds heals after a mage.
  hurt: 0, early: 0, rares: 1, found: 1, prices: 1, lairPower: 0, curse: 0, arzakon: 0,
};

/** Each level has everything of those below it, too. The numbers are added to the ones above. */
export const LEVELS = [
  ['Lairs are more common.', { lairs: 14 }],
  ['Enemies on the way start with 2 more life.', { enemyMore: 2 }],
  ['Guardians of lairs start with 3 more life.', { lairMore: 3 }],
  ['Mages start with 4 more life.', { mageMore: 4 }],
  ['A quarter of your wounds stays when a mage has fallen.', { rest: -0.25 }],
  ['You set out hurt, with 5 life missing.', { hurt: 5 }],
  ['You recover 2 life after a duel you win, not 4.', { afterWin: -2 }],
  ["The power of a mage's castle reaches the lairs of the land.", { lairPower: 1 }],
  ['Stronger enemies come earlier.', { early: 1 }],
  ["A land of another color lies in your deck, and you can't forget it.", { curse: 1 }],
  ['You can carry one scroll less.', { scrolls: -1 }],
  ['Rare cards turn up half as often.', { rares: -0.5 }],
  ['You find a quarter less gold.', { found: -0.25 }],
  ['You have 5 less life.', { extraLife: -5 }],
  ['A camp heals 30% of your life, not 40%.', { camp: -0.1 }],
  ['Everything in shops costs a quarter more.', { prices: 0.25 }],
  ['Enemies on the way start with another 2 more life.', { enemyMore: 2 }],
  ['Guardians of lairs start with another 3 more life.', { lairMore: 3 }],
  ['Mages start with another 4 more life.', { mageMore: 4 }],
  ['Arzakon waits behind the last mage.', { arzakon: 1 }],
];

/** The numbers of a level. 0 is the Ascent without any. */
export function numbersAt(level) {
  const numbers = { ...NUMBERS };
  for (const [, changes] of LEVELS.slice(0, level)) for (const [key, by] of Object.entries(changes)) numbers[key] += by;
  return numbers;
}
