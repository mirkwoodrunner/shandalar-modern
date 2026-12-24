/**
 * @module-tag engine
 */
// "At the beginning of your upkeep, <something bad> unless you pay <cost>."
// The mana pool is always empty when that is checked, so the player has to be
// asked and be able to tap lands before answering.

import { describe, expect, it } from 'vitest';
import { duelReducer, makeCardInstance } from '../../src/engine/DuelCore.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const EMPTY = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
const CARDS = [
  ['phantasmal_forces', { U: 1 }],
  ['stasis', { U: 1 }],
  ['conversion', { W: 2 }],
  ['junun_efreet', { B: 2 }],
  ['dance_of_many', { U: 2 }],
  ['forethought_amulet', { C: 3 }],
  ['palladia_mors', { R: 1, G: 1, W: 1 }],
  ['nicol_bolas', { U: 1, B: 1, R: 1 }],
  ['vaevictis_asmadi', { B: 1, R: 1, G: 1 }],
  ['chromium', { W: 1, U: 1, B: 1 }],
];

const card = (id, who) => ({ ...makeCardInstance(id, who), iid: id, summoningSick: false });
const land = (id, i, who) => ({ ...makeCardInstance(id, who), iid: `${id}${i}` });
const withMana = (s, mana) => ({ ...s, p: { ...s.p, mana: { ...EMPTY, ...mana } } });
const answer = (s, choice) => duelReducer(s, { type: 'UPKEEP_CHOICE_RESOLVE', choice });
const inPlay = (s, who, id) => s[who].bf.some(c => c.iid === id);

/** Goes from the untap step to the upkeep. */
const upkeep = (bf, { active = 'p', owner = 'p' } = {}) =>
  duelReducer(makeState({ phase: PHASE.UNTAP, active, [`${owner}Bf`]: bf }), { type: 'ADVANCE_PHASE' });

describe('@engine Upkeep costs', () => {
  describe.each(CARDS)('%s', (id, cost) => {
    it('waits for an answer', () => {
      const s = upkeep([card(id, 'p')]);
      expect(s.pendingUpkeepChoice).toMatchObject({ handlerKey: 'sacrificeUnlessPaid', iid: id });
      expect(inPlay(s, 'p', id)).toBe(true);
      expect(duelReducer(s, { type: 'ADVANCE_PHASE' }).phase).toBe(PHASE.UPKEEP);
    });

    it('stays for its cost', () => {
      const s = answer(withMana(upkeep([card(id, 'p')]), cost), 'PAY');
      expect(inPlay(s, 'p', id)).toBe(true);
      expect(s.p.mana).toEqual(EMPTY);
      expect(s.pendingUpkeepChoice).toBeNull();
    });

    it('is sacrificed if the player refuses, or is a mana short', () => {
      const [color] = Object.keys(cost);
      const short = { ...cost, [color]: cost[color] - 1 };
      for (const s of [
        answer(withMana(upkeep([card(id, 'p')]), cost), 'DECLINE'),
        answer(withMana(upkeep([card(id, 'p')]), short), 'PAY'),
      ]) {
        expect(inPlay(s, 'p', id)).toBe(false);
        expect(s.p.gy.map(c => c.iid)).toContain(id);
      }
    });

    it("asks nothing in the opponent's upkeep", () => {
      const s = upkeep([card(id, 'p')], { active: 'o' });
      expect(s.pendingUpkeepChoice).toBeNull();
      expect(inPlay(s, 'p', id)).toBe(true);
    });

    it("doesn't wait for the AI, which never pays", () => {
      const s = upkeep([card(id, 'o')], { active: 'o', owner: 'o' });
      expect(s.pendingUpkeepChoice).toBeNull();
      expect(inPlay(s, 'o', id)).toBe(false);
    });
  });

  it('can be paid with lands tapped after the question', () => {
    let s = upkeep([card('nicol_bolas', 'p'), land('island', 1, 'p'), land('swamp', 1, 'p'), land('mountain', 1, 'p')]);
    for (const iid of ['island1', 'swamp1', 'mountain1']) s = duelReducer(s, { type: 'TAP_LAND', who: 'p', iid });
    expect(inPlay(answer(s, 'PAY'), 'p', 'nicol_bolas')).toBe(true);
  });

  it('asks for one permanent after the other', () => {
    let s = withMana(upkeep([card('phantasmal_forces', 'p'), card('stasis', 'p')]), { U: 1 });
    s = answer(s, 'PAY');
    expect(s.pendingUpkeepChoice.iid).toBe('stasis');
    s = answer(s, 'PAY');
    expect([inPlay(s, 'p', 'phantasmal_forces'), inPlay(s, 'p', 'stasis')]).toEqual([true, false]);
  });

  it('lets a permanent go that has left before the answer', () => {
    const s = upkeep([card('stasis', 'p')]);
    const gone = answer({ ...s, p: { ...s.p, bf: [] } }, 'DECLINE');
    expect(gone.pendingUpkeepChoice).toBeNull();
    expect(gone.p.gy).toEqual([]);
  });
});
