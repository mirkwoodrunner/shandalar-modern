// src/session/rules.js
// What a ruleset really changes in a duel. src/data/rulesets.js describes the
// eras, including much that no card here uses.

import { CARD_SETS } from '../data/cardSets.js';
import { deckIn } from '../data/decksSpectralChaos.js';
import { RULESETS } from '../data/rulesets.js';

/** For the flags DuelCore reads: manaBurn, londonMulligan and poisonCountersToWin. */
export function effectOf(ruleset) {
  const { manaBurn, londonMulligan, poisonCountersToWin: poison } = RULESETS[ruleset];
  return [
    manaBurn ? 'Unspent mana burns you.' : 'Unspent mana is just lost.',
    londonMulligan ? 'Each mulligan costs a card.' : 'A mulligan costs nothing.',
    `${poison} poison counters lose the duel.`,
  ].join(' ');
}

const choiceOf = ({ id, name, about, ruleset }) => ({ id, name, effect: `${about} ${effectOf(ruleset)}` });
/** { id, name, effect } for each card set a journey can start with, the usual one first. */
export const SET_CHOICES = Object.values(CARD_SETS).filter(s => !s.hidden).map(choiceOf);

/** The two decks a single duel starts with until the player picks others: theirs, and their opponent's. */
export const usualDecks = cards => (cards === 'PREMODERN' ? ['PM_GOBLIN_RAIDER', 'PM_KNIGHT_OF_THE_KEEP'] : ['RED_BURN', 'WHITE_WEENIE'].map(key => deckIn(cards, key)));
/** The same for a single duel, with the usual decks. These have the unfinished sets too. */
export const DUEL_SETS = Object.values(CARD_SETS).map(s => ({ ...choiceOf(s), ruleset: s.ruleset, decks: usualDecks(s.id) }));
