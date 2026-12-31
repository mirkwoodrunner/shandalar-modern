/**
 * Negate, Numerical Hack and Some Enchanted Evening: numbers listed in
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

describe('numbers listed in a table', () => {
  it('lists only numbers that match the card text', () => {
    for (const [id, listed] of Object.entries(CARD_NUMBERS)) {
      // A number in the wrong place of its list, or of the wrong value, would stay as it was.
      const twice = doubledNumbers(getCardById(id));
      if (listed.nums) expect(twice?.nums, id).toEqual(listed.nums.map(v => v && v * 2));
      if (listed.pairs) expect(twice?.pairs, id).toEqual(listed.pairs.map(p => ({ power: p.power * 2, toughness: p.toughness * 2 })));
    }
  });

  // Random, or not cast from the hand of a duel like this one.
  const LEFT_OUT = ['mana_clash', 'falling_star'];
  const spells = Object.keys(CARD_NUMBERS).filter(id => /Instant|Sorcery/.test(getCardById(id).type) && !LEFT_OUT.includes(id));
  it.each(spells)('%s does what its changed number says', id => {
    const body = (iid, controller, more) => makeCreature(iid, { controller, owner: controller, power: 20, toughness: 20, ...more });
    const cards = n => Array.from({ length: n }, (_, i) => ({ ...real('grizzly_bears'), iid: `card${i}` }));
    // `mode`: Healing Potion has a number in each of its two.
    const outcome = (card, mode) => {
      const flier = { attacking: true, keywords: ['FLYING'], color: 'B' };
      let s = withBoard([body('attacker', 'p', flier), body('wall', 'p', { type: 'Creature', subtype: 'Wall', blocking: 'raider' }), real('crusade')],
        [body('raider', 'o', flier), body('victim', 'o', { color: 'G' }), body('dies', 'o', { toughness: 1 })]);
      // Fire and Brimstone looks for a player who attacked.
      const turn = id === 'fire_and_brimstone' ? 'o' : 'p';
      s = { ...s, active: turn, attackers: ['attacker', 'raider'], turnState: { ...s.turnState, attackedThisCombat: ['raider'] },
        p: { ...s.p, life: 200, lib: cards(20), gy: [{ ...real('hill_giant'), iid: 'dead' }] }, o: { ...s.o, life: 200, lib: cards(20) } };
      const tgt = { glyph_of_destruction: 'wall', ancestral_recall: 'p', healing_salve: 'p', healing_potion: 'p' }[id] ?? 'o';
      const targets = { ashes_to_ashes: ['raider', 'victim'], winter_blast: ['victim', 'raider'] }[id] ?? [tgt];
      s = duelReducer({ ...s, stack: [{ id: 'spell', card: { ...card, iid: 'spell' }, caster: 'p', targets, xVal: 2 }] }, { type: 'RESOLVE_STACK' });
      for (let i = 0; i < 9 && (s.pendingChoice || s.stack.length || s.triggerQueue.length); i++) {
        s = duelReducer(s, s.pendingChoice ? { type: 'RESOLVE_CHOICE', optionId: (s.pendingChoice.options.find(o => o.id === mode) ?? s.pendingChoice.options[0]).id } : { type: 'RESOLVE_STACK' });
      }
      const bodies = [...s.p.bf, ...s.o.bf].filter(c => c.power != null).map(c => [c.iid, getPow(c, s), getTou(c, s), c.damage]);
      return [s.p.life, s.o.life, s.p.damageShield, s.p.hand.length, s.o.hand.length, bodies];
    };
    for (const { id: place } of [...numberPlaces(real(id), 'raise'), ...numberPlaces(real(id), 'sign')]) {
      const mode = id === 'healing_potion' && place === 'raise:3' ? 'prevent' : null;
      expect(outcome(changeNumber(real(id), place), mode), place).not.toEqual(outcome(real(id), mode));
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
