/**
 * @module-tag engine
 */
// A permanent with custom code (Rock Hydra, see cardHandlers.js) that resolves without reaching the
// battlefield has nothing for that code to act on. It used to crash the duel.

import { describe, it, expect } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { at, mine } from './_table.js';

describe('@engine Scenario: a permanent that resolves without arriving', () => {

  it('Rock Hydra that is not put on the battlefield resolves quietly', () => {
    const hydra = mine('rock_hydra');
    const state = { ...at({}), skipEtbPush: true, stack: [{ id: 's1', card: hydra, caster: 'p', targets: [], xVal: 3 }] };
    const after = duelReducer(state, { type: 'RESOLVE_STACK' });
    expect(after.stack).toEqual([]);
    expect(after.p.bf).toEqual([]);
  });

});
