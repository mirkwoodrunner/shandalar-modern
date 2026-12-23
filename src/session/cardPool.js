// src/session/cardPool.js
// The cards the campaign deals in.

import { isLand } from '../engine/DuelCore.js';
import { CARD_DB } from '../data/cards.js';
import { unsupportedCards } from './cardSupport.js';

export const CARDS = new Map(CARD_DB.map(c => [c.id, c]));
/** Every card this campaign can hand out. */
export const POOL = CARD_DB.filter(c => !isLand(c) && !c.anteOnly && !unsupportedCards([c]).length);
export const ofRarity = rarity => POOL.filter(c => c.rarity === rarity);
