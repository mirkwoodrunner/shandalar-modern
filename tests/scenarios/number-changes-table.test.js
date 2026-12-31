/**
 * Negate, Numerical Hack and Some Enchanted Evening, stage 2: numbers listed in
 * src/data/cardNumbers.js (SYSTEMS Section 37).
 *
 * @module-tag engine
 */

import { describe, it, expect } from 'vitest';
import { buildTapActions } from '../../src/engine/AI.js';
import { CARD_NUMBERS } from '../../src/data/cardNumbers.js';
import { getCardById } from '../../src/data/cards.js';
import { duelReducer, getPow, getTou } from '../../src/engine/DuelCore.js';
import { changeNumber, doubledNumbers, numberPlaces } from '../../src/engine/core/numbers.js';
import { makeState, makeCreature } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller = 'p') => ({ ...getCardById(id), iid: id, controller, tapped: false, counters: {}, enchantments: [], eotBuffs: [] });
const withBoard = (p, o = []) => {
  const s = makeState();
  return { ...s, p: { ...s.p, bf: p }, o: { ...s.o, bf: o } };
};
// Any action lets the Evening take hold.
const settle = state => duelReducer(state, { type: 'OPEN_PRIORITY_WINDOW' });

describe('stage 2 of the number changes', () => {
  it('lists only numbers that match the card text', () => {
    for (const [id, listed] of Object.entries(CARD_NUMBERS)) {
      // A number in the wrong place of its list, or of the wrong value, would stay as it was.
      const twice = doubledNumbers(getCardById(id));
      if (listed.nums) expect(twice?.nums, id).toEqual(listed.nums.map(v => (v === false ? false : v * 2)));
      if (listed.pairs) expect(twice?.pairs, id).toEqual(listed.pairs.map(p => ({ power: p.power * 2, toughness: p.toughness * 2 })));
    }
  });

  it('doubles a static bonus in play', () => {
    const bear = makeCreature('bear', { controller: 'p' });
    const s = settle(withBoard([bear, real('castle'), real('some_enchanted_evening')]));
    expect(getTou(s.p.bf[0], s)).toBe(6);
  });

  it('lets Negate flip a bonus that has a sign, and offers no sign on a plain number', () => {
    const bear = makeCreature('bear', { controller: 'p' });
    const castle = changeNumber(real('castle'), numberPlaces(real('castle'), 'sign')[0].id);
    const s = withBoard([bear, castle]);
    expect([getPow(s.p.bf[0], s), getTou(s.p.bf[0], s), castle.text]).toEqual([2, 0, 'Untapped creatures you control get +0/-2.']);
    expect(numberPlaces(real('manabarbs'), 'sign')).toEqual([]);
  });

  it('makes a triggered ability use the changed number', () => {
    const forest = { ...real('forest'), tapped: false };
    const barbs = changeNumber(real('manabarbs', 'o'), 'raise:1');
    let s = withBoard([forest], [barbs]);
    s = duelReducer(s, { type: 'TAP_LAND', who: 'p', iid: 'forest', mana: 'G' });
    for (let i = 0; i < 5 && (s.stack.length || s.triggerQueue.length); i++) s = duelReducer(s, { type: 'RESOLVE_STACK' });
    expect(s.p.life).toBe(18);
  });

  it('lets two creatures untap under a doubled Smoke, one choice at a time', () => {
    const bears = ['a', 'b', 'c'].map(iid => makeCreature(iid, { controller: 'p', tapped: true, name: iid }));
    let s = settle(withBoard([...bears, real('smoke'), real('some_enchanted_evening')]));
    s = { ...s, phase: 'CLEANUP', active: 'o', priorityWindow: false };
    for (let i = 0; i < 4 && !s.pendingUpkeepChoice; i++) s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    for (const iid of ['a', 'b']) s = duelReducer(s, { type: 'UPKEEP_CHOICE_RESOLVE', choice: iid });
    expect(s.p.bf.filter(c => !c.tapped && ['a', 'b', 'c'].includes(c.iid)).map(c => c.iid)).toEqual(['a', 'b']);
  });

  it('keeps the AI from tapping itself to death under Manabarbs', () => {
    const lands = [{ ...real('forest', 'o'), iid: 'f1' }, { ...real('forest', 'o'), iid: 'f2' }];
    const s = withBoard([changeNumber(real('manabarbs'), 'raise:1')], lands);
    s.o.life = 4;
    expect([buildTapActions(s, 'G').affordable, buildTapActions(s, '1G').affordable]).toEqual([true, false]);
  });
});
