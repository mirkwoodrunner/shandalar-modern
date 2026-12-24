// src/session/cardPool.js
// The cards the campaign deals in.

import { isLand } from '../engine/DuelCore.js';
import { CARD_DB } from '../data/cards.js';
import { unsupportedCards } from './cardSupport.js';

export const CARDS = new Map(CARD_DB.map(c => [c.id, c]));
const spells = CARD_DB.filter(c => !isLand(c) && !unsupportedCards([c], true).length);
/** Every card a campaign can hand out, by whether it is played for ante. */
const POOLS = { true: spells, false: spells.filter(c => !c.anteOnly) };
export const poolFor = ante => POOLS[Boolean(ante)];
