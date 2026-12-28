/**
 * @module-tag engine
 */
// Whatever one spell or ability does is done before anyone loses. If neither player has any life then, it's a draw.

import { describe, it, expect } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

describe('Both players run out of life at once', () => {
  it.each(['earthquake', 'hurricane', 'psionic_blast'])('%s: a draw, whoever cast it', id => {
    const ends = (who, theirLife) => {
      const s = makeState();
      const foe = who === 'p' ? 'o' : 'p';
      const item = { id: 'x', card: { ...getCardById(id), iid: 'x', controller: who }, caster: who, targets: id === 'psionic_blast' ? [foe] : [], xVal: 3 };
      return duelReducer({ ...s, [who]: { ...s[who], life: 2 }, [foe]: { ...s[foe], life: theirLife }, stack: [item] }, { type: 'RESOLVE_STACK' }).over.winner;
    };
    expect([ends('p', 2), ends('o', 2), ends('p', 20), ends('o', 20)]).toEqual([null, null, 'o', 'p']);
  });
});
