/**
 * @module-tag engine
 */
// Negate, Numerical Hack and Some Enchanted Evening (docs/SYSTEMS.md S37).

import { describe, expect, it } from 'vitest';
import { makeCreature, makeState } from '../../src/engine/__tests__/_factory.js';
import { duelReducer, getPow, getTou } from '../../src/engine/DuelCore.js';
import { aiDecide } from '../../src/engine/AI.js';
import { getCardById } from '../../src/data/cards.js';

const real = (id, controller = 'p') => ({
  ...getCardById(id), iid: `${id}_${controller}`, controller, owner: controller, tapped: false, summoningSick: false,
  damage: 0, counters: {}, enchantments: [], eotBuffs: [],
});
const bear = controller => makeCreature(`bear_${controller}`, { controller, owner: controller });
const rich = s => ({ ...s, p: { ...s.p, mana: { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 } } });

function cast(s, id, tgt, more = {}) {
  s = duelReducer(rich({ ...s, p: { ...s.p, hand: [real(id)] } }), { type: 'CAST_SPELL', who: 'p', iid: `${id}_p`, tgt, ...more });
  while (s.stack.length) s = duelReducer(s, { type: 'RESOLVE_STACK' });
  return s;
}
const size = (s, iid) => { const c = [...s.p.bf, ...s.o.bf].find(x => x.iid === iid); return [getPow(c, s), getTou(c, s)]; };
const text = (s, iid) => [...s.p.bf, ...s.o.bf].find(x => x.iid === iid).text;
/** A bear with Holy Strength, and a Crusade it gets nothing from. */
const board = () => cast(cast(makeState({ pBf: [bear('p')] }), 'holy_strength', 'bear_p'), 'crusade');

describe('numbers in texts', () => {
  it('has Negate swap one sign, also the one that an Aura gives', () => {
    const s = cast(board(), 'negate', 'holy_strength_p', { hack: { place: 'sign:0:0', to: '-1' } });
    expect(size(s, 'bear_p')).toEqual([1, 4]);
    expect(text(s, 'holy_strength_p')).toContain('gets -1/+2.');
  });

  it('has Numerical Hack raise every copy of one number', () => {
    const s = cast(board(), 'numerical_hack', 'crusade_p', { hack: { place: 'raise:1', to: '2' } });
    expect(text(s, 'crusade_p')).toBe('White creatures get +2/+2.');
  });

  it('doubles enchantments while Some Enchanted Evening is out, once, and then lets them be', () => {
    let s = cast(board(), 'some_enchanted_evening');
    expect([size(s, 'bear_p'), text(s, 'crusade_p')]).toEqual([[4, 6], 'White creatures get +2/+2.']);
    s = duelReducer({ ...s, p: { ...s.p, bf: s.p.bf.filter(c => c.id !== 'some_enchanted_evening') } }, { type: 'DEBUG_SET_ACTIVE', patch: {} });
    expect([size(s, 'bear_p'), text(s, 'crusade_p')]).toEqual([[3, 4], 'White creatures get +1/+1.']);
  });

  it('gives an enchantment back its printed numbers when it leaves', () => {
    const s = cast(cast(board(), 'some_enchanted_evening'), 'disenchant', 'crusade_p');
    expect(s.p.gy.find(c => c.id === 'crusade').mod).toEqual({ power: 1, toughness: 1 });
  });

  it('has the AI use Negate on what helps the player', () => {
    let s = cast(makeState({ pBf: [bear('p')] }), 'holy_strength', 'bear_p');
    s = { ...s, active: 'o', o: { ...s.o, hand: [real('negate', 'o')], bf: [real('island', 'o')] } };
    expect(aiDecide(s).find(a => a.type === 'CAST_SPELL')).toMatchObject({ tgt: 'holy_strength_p', hack: { place: 'sign:0:1' } });
  });
});
