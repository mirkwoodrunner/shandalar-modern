// src/session/rules.js
// The rulesets a player can choose from, and what each one really changes in a
// duel. src/data/rulesets.js describes the eras, including much that no card here uses.

import { RULESETS } from '../data/rulesets.js';

/** For the flags DuelCore reads: manaBurn, londonMulligan and poisonCountersToWin. */
const effectOf = ({ manaBurn, londonMulligan, poisonCountersToWin: poison }) => [
  manaBurn ? 'Unspent mana burns you.' : 'Unspent mana is just lost.',
  londonMulligan ? 'Each mulligan costs a card.' : 'A mulligan costs nothing.',
  `${poison} poison counters lose the duel.`,
].join(' ');

/** { id, name, effect } for each of them, the campaign's usual one first. */
export const RULE_CHOICES = Object.values(RULESETS).map(({ id, name, ...rules }, i, all) => {
  const twin = all.slice(0, i).find(other => effectOf(other) === effectOf(rules));
  return { id, name, effect: twin ? `Plays like ${twin.name} for now.` : effectOf(rules) };
});
