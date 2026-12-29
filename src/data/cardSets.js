// src/data/cardSets.js
// What a player chooses at the start of a journey: which cards there are, and the
// rules they are played by (rulesets.js). docs/CARD_SETS_PLAN.md has what is to come.

/** In CARD_DB, but newer than the original game and its expansions. The web game and old campaigns still have them. */
const LATER = new Set(['phantom_warrior', 'glacial_wall', 'stromgald_cabal', 'fyndhorn_elves', 'dark_banishing', 'consume_spirit', 'lava_axe']);

/** In both, word for word. The other cards that share a name with one in Classic do something else there. */
const SAME_IN_SPECTRAL_CHAOS = new Set(['plains', 'island', 'swamp', 'mountain', 'forest', 'power_sink', 'spell_blast', 'celestial_prism']);

/** has: whether a card of ALL_CARDS belongs to the set. hidden: it isn't finished, and no player gets to choose it. */
export const CARD_SETS = {
  CLASSIC: {
    id: 'CLASSIC', name: 'Classic', about: 'The cards of the original game and its expansions.', ruleset: 'CLASSIC',
    has: card => !card.set && !LATER.has(card.id),
  },
  SPECTRAL_CHAOS: {
    id: 'SPECTRAL_CHAOS', name: 'Spectral Chaos', about: 'The set that was never released.', ruleset: 'CLASSIC', hidden: true,
    has: card => card.set === 'SPECTRAL_CHAOS' || SAME_IN_SPECTRAL_CHAOS.has(card.id),
  },
};
