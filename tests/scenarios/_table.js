// A table to play single cards on, with plenty of mana. For the tests of the cards that the game was missing.
import { expect } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

export const known = id => getCardById(id) ?? expect.fail(`There is no card called ${id}.`);
export const put = who => (id, over = {}) => ({
  ...known(id), iid: over.iid ?? `${who}-${id}`, controller: who, tapped: false, summoningSick: false, damage: 0, counters: {}, eotBuffs: [], enchantments: [], attacking: false, blocking: null, ...over,
});
export const mine = put('p');
export const theirs = put('o');
export const many = (card, n) => Array.from({ length: n }, (_, i) => ({ ...card, iid: `${card.iid}-${i}` }));

/** The player's first main phase, with plenty of every color. */
export function at({ hand = [], p = [], o = [], oHand = [], pGy = [], oGy = [], pLife = 20, oLife = 20, fights = null, mana = 9, ...over }) {
  const s = makeState({ active: 'p', phase: PHASE.MAIN_1, turn: 9, pHand: hand.map(id => mine(id)), oHand: oHand.map(id => theirs(id)), pBf: p, oBf: o, ...over });
  s.ruleset = { ...s.ruleset, triggersOnStack: true };
  for (const w of ['p', 'o']) {
    s[w].mana = { W: mana, U: mana, B: mana, R: mana, G: mana, C: mana };
    s[w].lib = many(put(w)('forest', { iid: `${w}-lib` }), 20);
  }
  Object.assign(s.p, { gy: pGy, life: pLife });
  Object.assign(s.o, { gy: oGy, life: oLife });
  for (const [attacker, blocker] of fights ?? []) {
    const [a, b] = s.active === 'p' ? [s.p, s.o] : [s.o, s.p];
    Object.assign(a.bf.find(c => c.iid === attacker), { attacking: true, tapped: true });
    s.attackers.push(attacker);
    if (blocker) {
      b.bf.find(c => c.iid === blocker).blocking = attacker;
      s.blockers[blocker] = attacker;
    }
  }
  return s;
}
export const go = (s, ...actions) => actions.reduce(duelReducer, s);
/** Both players let everything on the stack resolve, and the triggers that come of it, until somebody has to answer a question. */
export const resolve = s => {
  let t = s;
  for (let i = 0; i < 20 && !t.pendingChoice && !t.pendingConditionalCounter && !t.pendingUpkeepChoice; i++) {
    if (t.stack.length) t = go(t, { type: 'RESOLVE_STACK' });
    else if (t.triggerQueue.length) t = go(t, { type: 'OPEN_PRIORITY_WINDOW' });
    else break;
  }
  return t;
};
export const cast = (s, iid, tgt = null, more = {}, who = 'p') => go(s, { type: 'CAST_SPELL', who, iid, tgt, ...more });
export const casts = (...args) => resolve(cast(...args));
export const use = (s, iid, tgt = null, more = {}, who = 'p') => resolve(go(s, { type: 'ACTIVATE_ABILITY', who, iid, tgt, ...more }));
export const answer = (s, optionId) => resolve(go(s, { type: 'RESOLVE_CHOICE', optionId }));
export const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);
export const ids = list => list.map(c => c.iid);
export const advanceTo = (s, phase) => {
  let t = s;
  do t = resolve(go(t, { type: 'ADVANCE_PHASE' })); while (t.phase !== phase && !t.pendingUpkeepChoice && !t.over);
  return t;
};
