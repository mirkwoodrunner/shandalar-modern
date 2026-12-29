/**
 * @module-tag engine
 */
// tests/scenarios/ai-priority-passthrough.test.js
// A priority window closes once both players have passed, and stays open after one. The repro had Pestilence on the
// battlefield and the AI with nothing to do.

import { describe, it, expect } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

function makePestilence(iid, overrides = {}) {
  return {
    iid,
    id: 'pestilence',
    name: 'Pestilence',
    type: 'Enchantment',
    color: 'B',
    cmc: 4,
    cost: '2BB',
    keywords: [],
    tapped: false,
    summoningSick: false,
    attacking: false,
    blocking: null,
    damage: 0,
    counters: {},
    eotBuffs: [],
    enchantments: [],
    activated: { cost: 'B', effect: 'pestilence' },
    controller: 'p',
    ...overrides,
  };
}

describe('@engine-ai-2 AI priority window effect -- window actually closes on PASS_PRIORITY (DuelCore.js, real production code)', () => {
  it('AI-PRIORITY-05: with Pestilence on the battlefield and "p" already passed, dispatching PASS_PRIORITY for "o" closes the window', () => {
    const pestilence = makePestilence('pest-1', { controller: 'p' });
    const state = {
      ...makeState({ phase: PHASE.MAIN_1, active: 'p', pBf: [pestilence] }),
      priorityWindow: true,
      priorityPasser: 'p', // End Turn skip-loop already passed for 'p'
    };

    const s1 = duelReducer(state, { type: 'PASS_PRIORITY', who: 'o' });

    expect(s1.priorityWindow).toBe(false);
    expect(s1.priorityPasser).toBeNull();
  });

  it('AI-PRIORITY-06: before "p" has passed, "o" passing alone leaves the window open (only records the pass)', () => {
    const pestilence = makePestilence('pest-1', { controller: 'p' });
    const state = {
      ...makeState({ phase: PHASE.MAIN_1, active: 'p', pBf: [pestilence] }),
      priorityWindow: true,
      priorityPasser: null,
    };

    const s1 = duelReducer(state, { type: 'PASS_PRIORITY', who: 'o' });

    expect(s1.priorityWindow).toBe(true);
    expect(s1.priorityPasser).toBe('o');
  });
});
