// src/session/cardPool.js
// The cards a journey deals in.

import { isLand } from '../engine/DuelCore.js';
import { ALL_CARDS } from '../data/cards.js';
import { CARD_SETS } from '../data/cardSets.js';
import { unsupportedCards } from './cardSupport.js';

/** Every card there is, whichever set it is from. */
export const CARDS = new Map(ALL_CARDS.map(c => [c.id, c]));
const spells = ALL_CARDS.filter(c => !isLand(c) && !unsupportedCards([c], true).length);
const POOLS = Object.fromEntries(Object.values(CARD_SETS).map(({ id, has }) => {
  const own = spells.filter(has);
  return [id, { true: own, false: own.filter(c => !c.anteOnly) }];
}));
/** Every card a journey with this card set can hand out, by whether it is played for ante. */
export const poolFor = (ante, cards = 'CLASSIC') => POOLS[cards][Boolean(ante)];

const TREASURE_LANDS = Object.fromEntries(Object.values(CARD_SETS).map(({ id, treasures }) => [id, treasures.cards.map(card => CARDS.get(card)).filter(isLand)]));
/** The lands among a set's treasures. They aren't in its pool, but turn up as rare cards do. */
export const treasureLands = cards => TREASURE_LANDS[cards];

/** The list to pick from, so that a very rare card comes up half as often as another. */
export const byChance = list => (list.some(c => c.veryRare) ? list.flatMap(c => (c.veryRare ? [c] : [c, c])) : list);
