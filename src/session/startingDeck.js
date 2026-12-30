// src/session/startingDeck.js
// The deck a player sets out with, in the campaign and in the Ascent.

import { ARTIFACT_RARITY_MAP, RARITY_WEIGHTS, deckRole, generateStartingDeck } from '../data/difficulties.js';
import { CARD_SETS } from '../data/cardSets.js';
import { CARDS, poolFor } from './cardPool.js';
import { unsupportedCards } from './cardSupport.js';
import { installSeededRandom } from './seededRandom.js';

/**
 * The web game's starting deck, with cards the duel can't play yet, or the card set doesn't have, drawn again
 * from the same color and the same role (cheap creature, big creature or other). random: where those are drawn from.
 */
export function startingDeck({ color, difficulty, seed, ante, random, cards = 'CLASSIC' }) {
  const pool = poolFor(ante, cards);
  const restore = installSeededRandom(seed ^ 0x2545f491);
  let deck;
  try { deck = generateStartingDeck(color, difficulty, seed, ante); } finally { restore(); }
  const count = {};
  return deck.map(id => {
    const card = CARDS.get(id);
    let chosen = id;
    if (!CARD_SETS[cards].has(card) || unsupportedCards([card], ante).length) {
      const weight = c => RARITY_WEIGHTS[c.color ? c.rarity : ARTIFACT_RARITY_MAP[c.rarity]] ?? 0;
      const color = pool.filter(c => c.color === card.color && c.type.includes('Land') === card.type.includes('Land') && weight(c) && (count[c.id] ?? 0) < 4);
      const role = color.filter(c => deckRole(c) === deckRole(card));
      const same = role.length ? role : color;
      let left = random() * same.reduce((sum, c) => sum + weight(c), 0);
      chosen = (same.find(c => (left -= weight(c)) < 0) ?? same[0]).id;
    }
    count[chosen] = (count[chosen] ?? 0) + 1;
    return chosen;
  });
}
