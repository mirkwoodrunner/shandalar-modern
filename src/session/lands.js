// src/session/lands.js
// Lands for the colors of a deck, in the campaign and in the Ascent. docs/SYSTEMS.md, Sections 34.6 and 35.3.

import { isBasicLand, isLand } from '../engine/DuelCore.js';
import { ALL_CARDS } from '../data/cards.js';
import { CARD_SETS } from '../data/cardSets.js';
import { COLOR_LAND } from '../data/difficulties.js';
import { CARDS } from './cardPool.js';
import { unsupportedCards } from './cardSupport.js';

const COLORS = Object.keys(COLOR_LAND);
export const COLOR_NAMES = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };

const BASICS = Object.values(COLOR_LAND);
export const isBasic = id => BASICS.includes(id);
export const basicOf = color => CARDS.get(COLOR_LAND[color]);

/** How much of a deck should be lands. */
const SHARE = 0.4;
/** How likely a shop has a land for two colors when the player comes, and a duel on the map pays one. */
export const LAND_CHANCE = { shop: 1 / 3, reward: 0.1 };

const makes = (land, color) => Boolean(land.produces?.includes(color));
const MIXED = Object.fromEntries(Object.values(CARD_SETS).map(({ id, has }) => [id, ALL_CARDS.filter(c => isLand(c) && !isBasicLand(c) && has(c)
  && (c.produces?.length === 2 || c.id === 'city_of_brass') && !unsupportedCards([c], true).length)]));
/** The lands of a card set that make this color or another one. */
export const mixedLands = (cards, color) => MIXED[cards].filter(c => makes(c, color));

const sourcesIn = cards => cards.filter(c => isLand(c) && c.produces?.length);
/** Which color some cards need another land for: the one that is shortest of them, a color without any first. */
function landCount(cards, main) {
  const need = Object.fromEntries(COLORS.map(color => [color, cards.filter(c => !isLand(c)).reduce((sum, c) => sum + String(c.cost ?? '').split(color).length - 1, 0)]));
  if (!COLORS.some(color => need[color])) need[main] = 1;
  const have = Object.fromEntries(COLORS.map(color => [color, sourcesIn(cards).filter(c => makes(c, color)).length]));
  return {
    next() {
      const short = color => (need[color] && !have[color] ? Infinity : need[color] / (have[color] || 1));
      const color = COLORS.reduce((a, b) => (short(b) > short(a) || (short(b) === short(a) && need[b] > need[a]) ? b : a));
      have[color]++;
      return COLOR_LAND[color];
    },
  };
}
/** The basic land this deck needs most. main: the color for a deck that needs none. */
export const landFor = (deck, main) => CARDS.get(landCount(deck.map(id => CARDS.get(id)), main).next());

/**
 * The deck with as many basic lands as fit its other cards: 40% lands in all, split by the colored mana in the costs.
 * main: the color for a deck that needs none. kept: a basic land that has to stay in the deck, if there is one.
 */
export function balanced(deck, main, kept = null) {
  const stays = kept ? deck.indexOf(kept) : -1;
  const rest = deck.filter((id, i) => i === stays || !isBasic(id));
  const cards = rest.map(id => CARDS.get(id));
  const spells = cards.filter(c => !isLand(c));
  const sources = sourcesIn(cards);
  const count = landCount(cards, main);
  const lands = [];
  // Rounded, so that 0.4 / 0.6 doesn't ask for a land too many.
  const wanted = Math.ceil(Number((spells.length * SHARE / (1 - SHARE)).toFixed(6)));
  while (sources.length + lands.length < wanted) lands.push(count.next());
  return [...rest, ...lands];
}

/** The button for it, on the page with the deck. Only the Ascent has it, as lands are cards to collect in the campaign. */
export function balanceChoice(deck, main, take, kept = null) {
  const better = balanced(deck, main, kept);
  const same = [...better].sort().join() === [...deck].sort().join();
  return { id: 'balance', label: 'Balance lands', off: same || !deck.some(id => !isLand(CARDS.get(id))), do: () => take(better) };
}

/** The cards and lands of each color in the deck, as a line. */
export function colorLine(deck) {
  const cards = deck.map(id => CARDS.get(id));
  const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
  return COLORS.map(color => [color, cards.filter(c => !isLand(c) && c.color?.includes(color)).length, cards.filter(c => isLand(c) && makes(c, color)).length])
    .filter(([, spells, lands]) => spells || lands)
    .map(([color, spells, lands]) => `${COLOR_NAMES[color]}: ${count(spells, 'card')}, ${count(lands, 'land')}`).join('    ');
}
