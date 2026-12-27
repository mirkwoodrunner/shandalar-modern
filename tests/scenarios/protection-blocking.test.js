/**
 * @module-tag engine
 */
// A creature may block an attacker that it has protection from, and takes no
// damage from it. docs/SYSTEMS.md 17.6.
import { describe, it, expect } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { aiDecide } from '../../src/engine/AI.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState, makeCreature, usualDamage } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller) => ({
  ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, damage: 0, counters: {}, eotBuffs: [], enchantments: [],
});
const ward = { name: 'Black Ward', mod: { protection: ['B'] }, enterTs: 0 };

/** The AI attacks with `att`, you block with `bl`, and damage is dealt. */
function fight(att, bl) {
  const attacking = { ...makeState({ active: 'o', phase: PHASE.COMBAT_BLOCKERS, oBf: [{ ...att, attacking: true }], pBf: [bl] }), attackers: [att.iid] };
  let s = duelReducer(attacking, { type: 'DECLARE_BLOCKER', blId: bl.iid, attId: att.iid });
  expect(s.blockers).toEqual({ [bl.iid]: att.iid });
  while (s.phase !== PHASE.COMBAT_DAMAGE) s = duelReducer(s, { type: 'ADVANCE_PHASE' });
  return usualDamage(s);
}

describe('@engine Scenario: blocking a creature you have protection from', () => {
  it('White Knight blocks Juzam Djinn and lives', () => {
    const s = fight(real('juzam_djinn', 'o'), real('white_knight', 'p'));
    expect(s.p.bf.map(c => c.id)).toEqual(['white_knight']);
    expect(s.p.life).toBe(20);
    expect(s.o.bf[0].damage).toBe(2);
  });

  it('so does a creature that got the protection from an aura', () => {
    const s = fight(real('juzam_djinn', 'o'), makeCreature('bear', { controller: 'p', enchantments: [ward] }));
    expect(s.p.bf.map(c => c.iid)).toEqual(['bear']);
  });

  it('trample only deals what is left after lethal damage to the blocker', () => {
    const trampler = over => makeCreature('beast', { controller: 'o', color: 'B', power: 5, toughness: 5, keywords: ['TRAMPLE', ...over] });
    for (const extra of [[], ['FIRST_STRIKE']]) {
      const s = fight(trampler(extra), makeCreature('bear', { controller: 'p', protection: ['black'] }));
      expect(s.p.life).toBe(17);
      expect(s.p.bf).toHaveLength(1);
    }
  });

  it('the AI blocks that way too', () => {
    const s = { ...makeState({ active: 'p', phase: PHASE.COMBAT_BLOCKERS, pBf: [{ ...real('juzam_djinn', 'p'), attacking: true }], oBf: [real('white_knight', 'o')] }),
      attackers: ['juzam_djinn'] };
    expect(aiDecide(s)).toContainEqual({ type: 'DECLARE_BLOCKER', blId: 'white_knight', attId: 'juzam_djinn' });
  });
});
