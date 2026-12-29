// src/session/rules.js
// What a ruleset really changes in a duel. src/data/rulesets.js describes the
// eras, including much that no card here uses.

import { CARD_SETS } from '../data/cardSets.js';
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

/** { id, name, effect } for each card set a journey can start with, the usual one first. */
export const SET_CHOICES = Object.values(CARD_SETS).filter(s => !s.hidden).map(({ id, name, about, ruleset }) => ({ id, name, effect: `${about} ${effectOf(ruleset)}` }));
