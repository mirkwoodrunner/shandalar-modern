// src/session/startingDeck.js
// The deck a player sets out with, in the campaign and in the Ascent.

import { ARTIFACT_RARITY_MAP, RARITY_WEIGHTS, deckRole, generateStartingDeck } from '../data/difficulties.js';
import { CARD_SETS } from '../data/cardSets.js';
import { CARDS, poolFor } from './cardPool.js';
import { unsupportedCards } from './cardSupport.js';
import { installSeededRandom } from './seededRandom.js';

/**
 * Cards of Spectral Chaos that do nothing alone: they need a second color or certain other cards, or only work against
 * one color. No deck to set out with has them.
 */
export const LONELY = new Set([
  'cleric_of_sameze', 'latonian_cleric', 'arizona_phoenix', 'floraticum', 'blue_damping_field', 'red_damping_field', 'white_damping_field', 'black_damping_field',
  'green_damping_field', 'faded_circle_of_protection', 'oasis_spectral', 'bad_karma', 'order', 'holy_water', 'medical_training', 'purification', 'animate_walls', 'pages_lace',
  'storm_cloud', 'sylvan_adder', 'sidewinder', 'dark_viper', 'king_snake', 'mage_of_the_white_lodge', 'mage_of_the_hidden_way', 'corrupt_sorcerer', 'magpie', 'daydream',
  'copy_enchantment', 'color_hack', 'negate', 'numerical_hack', 'magic_marker',
  'fire_shade', 'imp_of_the_iron_hooves', 'pastoral_faucoun', 'recurring_nightmare_spectral', 'cremation', 'elbis_meditation', 'waterfall', 'deadly_inflation', 'enrage_spectral', 'white_doom',
  'avatvian_warlord', 'avatvian_fakir', 'dwarven_ritual', 'horns_of_jericho', 'incessant_tomtoms', 'prismatic_blast', 'shock_wave', 'stream_of_destruction',
  'hestian_quickling', 'high_quickling', 'highland_eagle', 'koskite_mosquitos', 'tinkerer', 'pax_oliphant', 'resummon', 'el_timtors_charm', 'elvish_aura', 'drought_spectral',
  'supernatural_power', 'some_enchanted_evening',
  'sequential', 'crystal_sceptre', 'iron_rose', 'ivory_chalice', 'crown_of_bone', 'ivy_sphere', 'rainbow_orb', 'helm_of_disorder', 'helm_of_order',
]);

/**
 * The web game's starting deck, with cards the duel can't play yet, or the card set doesn't have, drawn again
 * from the same color and the same role (cheap creature, big creature or other). random: where those are drawn from.
 */
export function startingDeck({ color, difficulty, seed, ante, random, cards = 'CLASSIC' }) {
  const pool = poolFor(ante, cards).filter(c => !LONELY.has(c.id));
  const restore = installSeededRandom(seed ^ 0x2545f491);
  let deck;
  try { deck = generateStartingDeck(color, difficulty, seed, ante, CARD_SETS[cards].pairs); } finally { restore(); }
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
