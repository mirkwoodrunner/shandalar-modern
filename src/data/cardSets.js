// src/data/cardSets.js
// What a player chooses at the start of a journey: which cards there are, and the
// rules they are played by (rulesets.js). docs/CARD_SETS_PLAN.md has what is to come.

/** In CARD_DB, but newer than the original game and its expansions. The web game and old campaigns still have them. */
const LATER = new Set(['phantom_warrior', 'glacial_wall', 'stromgald_cabal', 'fyndhorn_elves', 'dark_banishing', 'consume_spirit', 'lava_axe']);

/** has: whether a card of CARD_DB belongs to the set. */
export const CARD_SETS = {
  CLASSIC: {
    id: 'CLASSIC', name: 'Classic', about: 'The cards of the original game and its expansions.', ruleset: 'CLASSIC',
    has: card => !LATER.has(card.id),
  },
};
