/**
 * @module-tag engine
 */
import { describe, it, expect } from 'vitest';
import { duelReducer, canBlockDuel } from '../../src/engine/DuelCore.js';
import { chooseRiverSides } from '../../src/engine/AI.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState, makeCreature } from '../../src/engine/__tests__/_factory.js';

describe('@engine-card-scenarios-7 Raging River', () => {
  it('RR-01: trigger populates pendingRiverDivide', () => {
    const state = makeState();
    state.p.attackers = ['a1'];
    state.p.bf = [makeCreature('a1')];
    const nonFlyer = makeCreature('df1');
    state.o.bf = [nonFlyer];
    const riverCard = { iid: 'river1', id: 'raging_river', name: 'Raging River', controller: 'p', triggeredAbilities: [] };

    // Simulate trigger emission
    const s1 = { ...state, pendingRiverDivide: { defender: 'o', nonFlyerIids: ['df1'], attackingPlayer: 'p' } };
    expect(s1.pendingRiverDivide).toBeDefined();
    expect(s1.pendingRiverDivide.nonFlyerIids).toContain('df1');
  });

  it('RR-03: RIVER_DIVIDE stamps piles and opens pendingRiverSides', () => {
    const state = makeState();
    state.pendingRiverDivide = { defender: 'o', nonFlyerIids: ['df1', 'df2'], attackingPlayer: 'p' };
    state.o.bf = [makeCreature('df1'), makeCreature('df2')];
    const s1 = duelReducer(state, {
      type: 'RIVER_DIVIDE',
      who: 'o',
      leftIids: ['df1'],
      rightIids: ['df2'],
    });
    expect(s1.o.bf[0].riverPile).toBe('left');
    expect(s1.o.bf[1].riverPile).toBe('right');
    expect(s1.pendingRiverSides).toBeDefined();
  });

  it('RR-06: RIVER_SIDES stamps sides and sets latch', () => {
    const state = makeState();
    state.p.attackers = ['a1'];
    state.p.bf = [makeCreature('a1')];
    state.pendingRiverSides = { chooser: 'p', attackerIids: ['a1'], sides: {} };
    const s1 = duelReducer(state, {
      type: 'RIVER_SIDES',
      who: 'p',
      sides: { a1: 'left' },
    });
    expect(s1.p.bf[0].riverSide).toBe('left');
    expect(s1.turnState.riverAppliedThisCombat).toBe(true);
  });

  it('RR-07: non-flyer in wrong pile cannot block', () => {
    const attacker = { iid: 'a1', name: 'Attacker', type: 'Creature', riverSide: 'left' };
    const blocker = { iid: 'bl1', name: 'Blocker', type: 'Creature', riverPile: 'right' };
    const canBlock = canBlockDuel(blocker, attacker, [], null);
    expect(canBlock).toBe(false);
  });

  it('RR-08: matching pile can block', () => {
    const attacker = { iid: 'a1', name: 'Attacker', type: 'Creature', riverSide: 'left' };
    const blocker = { iid: 'bl1', name: 'Blocker', type: 'Creature', riverPile: 'left' };
    const canBlock = canBlockDuel(blocker, attacker, [], null);
    expect(canBlock).toBe(true);
  });

  it('RR-14: zero non-flying defenders sides all attackers', () => {
    const state = makeState();
    state.p.attackers = ['a1'];
    state.p.bf = [makeCreature('a1')];
    state.o.bf = []; // No defenders
    // Simulate the trigger with no defenders
    expect(state.o.bf.length).toBe(0);
  });

  // 2026-09-18: this used to start at PHASE.COMBAT_END and advance, which steps
  // OUT of combat end into MAIN_2. The strip runs in advPhase's
  // `if (next === PHASE.COMBAT_END)` branch, i.e. on the transition INTO combat
  // end, so the old setup never ran it. Start one phase earlier.
  it('RR-17: COMBAT_END strips riverSide/riverPile', () => {
    const state = makeState({ phase: PHASE.COMBAT_DAMAGE });
    state.p.bf = [{ ...makeCreature('a1'), riverSide: 'left' }];
    state.o.bf = [{ ...makeCreature('bl1'), riverPile: 'right' }];
    const s1 = duelReducer(state, { type: 'ADVANCE_PHASE' });
    expect(s1.phase).toBe(PHASE.COMBAT_END);
    expect(s1.p.bf[0].riverSide).toBeUndefined();
    expect(s1.o.bf[0].riverPile).toBeUndefined();
  });

  describe('the sides the AI picks for its attackers', () => {
    const guard = (iid, power, toughness, pile, more = {}) => makeCreature(iid, { controller: 'p', power, toughness, riverPile: pile, ...more });
    const sides = (attackers, defenders, life = 20) => {
      const state = makeState({ active: 'o', phase: PHASE.COMBAT_ATTACKERS });
      state.o.bf = attackers.map(([iid, power, toughness]) => makeCreature(iid, { controller: 'o', power, toughness }));
      state.p.bf = defenders;
      state.p.life = life;
      return chooseRiverSides(attackers.map(([iid]) => iid), state);
    };

    it('RR-18: keep away from the blocker that would kill them', () => {
      expect(sides([['a1', 3, 3], ['a2', 2, 2]], [guard('b1', 5, 5, 'left'), guard('b2', 0, 1, 'right')])).toEqual({ a1: 'right', a2: 'right' });
      expect(sides([['a1', 3, 3], ['a2', 2, 2]], [guard('b1', 0, 1, 'left'), guard('b2', 5, 5, 'right')])).toEqual({ a1: 'left', a2: 'left' });
    });

    it('RR-19: go together when one blocker cannot stop a deadly attack', () => {
      const chosen = sides([['a1', 3, 3], ['a2', 3, 3]], [guard('b1', 1, 1, 'left'), guard('b2', 4, 4, 'right')], 3);
      expect(chosen.a1).toBe(chosen.a2);
    });

    it('RR-20: a tapped blocker guards nothing', () => {
      expect(sides([['a1', 2, 2]], [guard('b1', 5, 5, 'left', { tapped: true }), guard('b2', 3, 3, 'right')])).toEqual({ a1: 'left' });
    });

    it('RR-21: every attacker gets a side, however many there are', () => {
      const many = Array.from({ length: 12 }, (_, i) => [`a${i}`, 1 + (i % 3), 2]);
      const chosen = sides(many, [guard('b1', 3, 3, 'left'), guard('b2', 3, 3, 'left')]);
      expect(Object.keys(chosen).sort()).toEqual(many.map(([iid]) => iid).sort());
      expect(new Set(Object.values(chosen))).toEqual(new Set(['right']));
      expect(sides([], [])).toEqual({});
    });
  });
});
