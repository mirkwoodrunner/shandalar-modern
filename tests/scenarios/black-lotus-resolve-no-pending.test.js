/**
 * @module-tag engine
 */
// tests/scenarios/black-lotus-resolve-no-pending.test.js
// Regression: casting Black Lotus used to run a stale 'Black Lotus' card
// handler on RESOLVE_STACK that set pendingLotus = true with no
// pendingLotusIid and no color picker open. The End Turn loop in
// useDuelController pauses on pendingLotus, so End Turn hung forever.
// See docs/MECHANICS_INDEX.md, Bug Fix: Black Lotus Resolve Stale pendingLotus.

import { describe, it, expect } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState, makeSpell, makeStackItem } from '../../src/engine/__tests__/_factory.js';

const lotus = (iid) => makeSpell(iid, {
  id: 'black_lotus',
  name: 'Black Lotus',
  type: 'Artifact',
  color: '',
  cmc: 0,
  cost: '0',
  activated: { cost: 'T,sac', effect: 'addMana3Any' },
});

describe('@engine Scenario: Black Lotus resolving from the stack', () => {

  it('does not leave pendingLotus set after the Lotus spell resolves', () => {
    const card = lotus('lotus1');
    const state = {
      ...makeState({ phase: PHASE.MAIN_1, active: 'p' }),
      stack: [makeStackItem(card, 'p')],
    };
    const s1 = duelReducer(state, { type: 'RESOLVE_STACK' });
    expect(s1.p.bf.some(c => c.iid === 'lotus1')).toBe(true);
    expect(s1.pendingLotus).toBe(false);
    expect(s1.pendingLotusIid).toBe(null);
  });

  it('still adds three mana of the chosen color when the Lotus is activated', () => {
    const state = makeState({ phase: PHASE.MAIN_1, active: 'p', pBf: [lotus('lotus1')] });
    const s1 = duelReducer(state, { type: 'ACTIVATE_ABILITY', iid: 'lotus1', tgt: null });
    expect(s1.pendingLotus).toBe(true);
    expect(s1.pendingLotusIid).toBe('lotus1');
    const s2 = duelReducer(s1, { type: 'CHOOSE_LOTUS_COLOR', color: 'R' });
    expect(s2.p.mana.R).toBe(3);
    expect(s2.pendingLotus).toBe(false);
    expect(s2.p.bf.some(c => c.iid === 'lotus1')).toBe(false);
    expect(s2.p.gy.some(c => c.iid === 'lotus1')).toBe(true);
  });

});
