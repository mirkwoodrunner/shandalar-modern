// src/data/cardSets.js
// What a player chooses at the start of a journey: which cards there are, and the
// rules they are played by (rulesets.js). docs/CARD_SETS_PLAN.md has what is to come.

import { POWERED_NINE_IDS } from './cards.js';
import { PREMODERN_LEGAL } from './premodernLegal.js';

/** In CARD_DB, but newer than the original game and its expansions. The web game and old campaigns still have them. */
const LATER = new Set(['phantom_warrior', 'glacial_wall', 'stromgald_cabal', 'fyndhorn_elves', 'dark_banishing', 'consume_spirit', 'lava_axe']);

/** In both, word for word. The other cards that share a name with one in Classic do something else there. */
const SAME_IN_SPECTRAL_CHAOS = new Set(['plains', 'island', 'swamp', 'mountain', 'forest', 'power_sink', 'spell_blast', 'celestial_prism']);

/**
 * has: whether a card of ALL_CARDS belongs to the set. hidden: it isn't finished, so only single duels have it.
 * treasures: its most wanted cards, which count extra in the score. instead: what a prize of Classic is here.
 * pairs: it has so many cards of two colors that a second color should be a friend of the first, and that an Ascent offers one.
 */
export const CARD_SETS = {
  CLASSIC: {
    id: 'CLASSIC', name: 'Classic', about: 'The cards of the original game and its expansions.', ruleset: 'CLASSIC',
    has: card => !card.set && !LATER.has(card.id),
    treasures: { name: 'Power Nine', cards: POWERED_NINE_IDS },
  },
  SPECTRAL_CHAOS: {
    id: 'SPECTRAL_CHAOS', name: 'Spectral Chaos', about: 'The set that was never released.', ruleset: 'CLASSIC',
    has: card => card.set === 'SPECTRAL_CHAOS' || SAME_IN_SPECTRAL_CHAOS.has(card.id),
    treasures: { name: 'Nine Treasures', cards: ['thought_stone', 'earth_stone', 'pure_stone', 'death_stone', 'life_stone', 'mox_diamond_spectral', 'undiscovered_country', 'discovered_country', 'spectral_chaos'] },
    instead: { swords_to_plowshares: 'swords_to_plowshares_spectral', wrath_of_god: 'satans_reward' },
    pairs: true,
  },
  PREMODERN: {
    id: 'PREMODERN', name: 'Premodern', about: 'From Fourth Edition to Scourge. More cards are still being added.', ruleset: 'CLASSIC',
    has: card => card.set === 'PREMODERN' || (!card.set && PREMODERN_LEGAL.has(card.id)),
    treasures: { name: 'Treasures', cards: [] },
    hidden: true,
  },
};
