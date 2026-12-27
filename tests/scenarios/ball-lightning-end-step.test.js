/**
 * @module-tag engine
 */
// Ball Lightning: "At the beginning of the end step, sacrifice this creature." It used to stay
// on the battlefield until later.
import { describe, it, expect } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const ball = controller => ({
  ...getCardById('ball_lightning'), iid: 'ball', controller, tapped: false, summoningSick: false, damage: 0, counters: {}, eotBuffs: [], enchantments: [], attacking: false, blocking: null,
});
const resolved = s => {
  let t = s;
  while (t.stack.length) t = duelReducer(t, { type: 'RESOLVE_STACK' });
  return t;
};
/** The state right after the end step of `active` has begun. The Godot game puts triggers on the stack. */
const endStep = (active, who, triggersOnStack = true) => {
  let s = makeState({ active, phase: PHASE.MAIN_2, turn: 5, [`${who}Bf`]: [ball(who)] });
  s = { ...s, ruleset: { ...s.ruleset, triggersOnStack } };
  for (let i = 0; i < 5 && s.phase !== PHASE.END; i++) s = duelReducer(s, { type: 'ADVANCE_PHASE' });
  expect(s.phase).toBe(PHASE.END);
  return s;
};

describe('@engine Scenario: Ball Lightning is sacrificed at the beginning of the end step', () => {
  it.each([true, false].flatMap(stack => [['p', 'p', stack], ['o', 'o', stack], ['p', 'o', stack], ['o', 'p', stack]]))('in the turn of %s under the control of %s (triggers on the stack: %s)', (active, who, stack) => {
    const begun = endStep(active, who, stack);
    expect(begun.stack).toHaveLength(stack ? 1 : 0);
    const s = resolved(begun);
    expect(s.phase).toBe(PHASE.END);
    expect(s.turn).toBe(5);
    expect(s[who].bf).toEqual([]);
    expect(s[who].gy.map(c => c.iid)).toEqual(['ball']);
    expect(s.turnState.sacrificedIids).toContain('ball');
  });

  it('is still there in the second main phase', () => {
    let s = makeState({ active: 'p', phase: PHASE.MAIN_1, turn: 5, pBf: [ball('p')] });
    for (let i = 0; i < 12 && s.phase !== PHASE.MAIN_2; i++) s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    expect(s.phase).toBe(PHASE.MAIN_2);
    expect(s.p.bf).toHaveLength(1);
  });

  it('stays if somebody else took it before the trigger resolves', () => {
    const s = endStep('p', 'p');
    expect(s.stack).toHaveLength(1);
    const taken = resolved({ ...s, p: { ...s.p, bf: [] }, o: { ...s.o, bf: [ball('o')] } });
    expect(taken.o.bf).toHaveLength(1);
    expect(taken.p.gy).toEqual([]);
  });
});
