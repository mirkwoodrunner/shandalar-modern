/**
 * @module-tag engine
 */
// src/engine/__tests__/AI.banding.test.js
// AI heuristics for banding (CR 702.22), phase 2 of 3. Phase 1 built the core
// subsystem (bandId, FORM_BAND, the 702.22j/k damage-division choices) with
// AI.js untouched -- the AI never formed a band and useDuelController.ts's
// generic options[0] fallback answered both choices. This file locks in the
// phase-2 heuristics: aggression/value-spread-gated band formation in
// planAttack, chooseBandingDamageOrder for both 702.22j/k choice kinds, and
// planBlock's band-power-aware risk evaluation.

import { describe, it, expect } from 'vitest';
import { duelReducer } from '../DuelCore.js';
import { getAIPlan, chooseBandingDamageOrder } from '../AI.js';
import { PHASE } from '../phases.js';
import { makeState, makeCreature } from './_factory.js';

// Advances from COMBAT_ATTACKERS through the COMBAT_BLOCKERS declaration
// point (does not declare blocks itself). Mirrors tests/scenarios/banding-core.test.js.
function toBlockersPhase(state) {
  const s1 = duelReducer(state, { type: 'ADVANCE_PHASE' }); // -> COMBAT_AFTER_ATTACKERS
  return duelReducer(s1, { type: 'ADVANCE_PHASE' });        // -> COMBAT_BLOCKERS
}

describe('@engine-ai-1 AI banding heuristics (CR 702.22, phase 2)', () => {

  // -- Band formation gating (planAttack) -------------------------------------

  it('does not form a band below the aggression threshold, even with a large value gap', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'], power: 1, toughness: 1 });
    const b = makeCreature('b', { controller: 'o', keywords: ['BANDING'], power: 8, toughness: 8 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, b] });
    s = { ...s, oppArch: { id: 'MORTIS', profileId: 'MORTIS' } }; // aggression 0.6, below the 0.8 gate

    const plan = getAIPlan(s, PHASE.COMBAT_ATTACKERS);

    expect(plan.actions.find(x => x.type === 'FORM_BAND')).toBeUndefined();
    const attack = plan.actions.find(x => x.type === 'ATTACK');
    expect(attack.attackerIds).toEqual(expect.arrayContaining(['a', 'b']));
  });

  it('forms a band at the aggression threshold when there is a meaningful value gap', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'], power: 1, toughness: 1 });
    const b = makeCreature('b', { controller: 'o', keywords: ['BANDING'], power: 8, toughness: 8 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, b] });
    s = { ...s, oppArch: { id: 'ARZAKON', profileId: 'ARZAKON' } }; // aggression 0.8, exactly the gate

    const plan = getAIPlan(s, PHASE.COMBAT_ATTACKERS);

    const band = plan.actions.find(x => x.type === 'FORM_BAND');
    expect(band).toBeTruthy();
    expect(band.iids.sort()).toEqual(['a', 'b']);
  });

  describe('any AI forms a band that protects its best attacker', () => {
    const plan = (power, toughness, over = {}) => {
      const hero = makeCreature('hero', { controller: 'o', keywords: ['BANDING'], power: 1, toughness: 1 });
      const giant = makeCreature('giant', { controller: 'o', keywords: [], power: 3, toughness: 3 });
      const foe = makeCreature('foe', { controller: 'p', keywords: [], power, toughness, ...over });
      const s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [hero, giant], pBf: [foe] });
      return getAIPlan({ ...s, oppArch: { id: 'DELENIA', profileId: 'DELENIA' } }, PHASE.COMBAT_ATTACKERS).actions; // aggression 0.3
    };

    it('if both together kill what could block them', () => {
      expect(plan(4, 4).find(a => a.type === 'ATTACK').attackerIds.sort()).toEqual(['giant', 'hero']);
      expect(plan(4, 4).find(a => a.type === 'FORM_BAND').iids).toEqual(['hero', 'giant']);
    });

    it('but not if the blocker survives, or nothing can block', () => {
      expect(plan(5, 5).find(a => a.type === 'FORM_BAND')).toBeUndefined();
      expect(plan(4, 4, { tapped: true }).find(a => a.type === 'FORM_BAND')).toBeUndefined();
    });
  });

  it('does not form a band when the eligible members are evenly matched in value', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'], power: 3, toughness: 3 });
    const b = makeCreature('b', { controller: 'o', keywords: ['BANDING'], power: 3, toughness: 3 });
    const s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, b] }); // KARAG, aggression 1.0

    const plan = getAIPlan(s, PHASE.COMBAT_ATTACKERS);

    expect(plan.actions.find(x => x.type === 'FORM_BAND')).toBeUndefined();
  });

  it('pairs a lone banding attacker with the highest-value non-banding attacker when a gap exists', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'], power: 1, toughness: 1 });
    const c = makeCreature('c', { controller: 'o', keywords: [], power: 8, toughness: 8 });
    const s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, c] }); // KARAG, aggression 1.0

    const plan = getAIPlan(s, PHASE.COMBAT_ATTACKERS);

    const band = plan.actions.find(x => x.type === 'FORM_BAND');
    expect(band).toBeTruthy();
    expect(band.iids.sort()).toEqual(['a', 'c']);
  });

  it('does not attempt to form a band with a solo banding attacker and nobody to pair with', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'], power: 1, toughness: 1 });
    const s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a] }); // KARAG, aggression 1.0

    const plan = getAIPlan(s, PHASE.COMBAT_ATTACKERS);

    expect(plan.actions.find(x => x.type === 'FORM_BAND')).toBeUndefined();
  });

  // -- Both damage-division choices (chooseBandingDamageOrder) ----------------

  it('702.22j: the least valuable blocker takes all of the damage if somebody has to die', () => {
    const a = makeCreature('a', { controller: 'p', keywords: [], power: 2, toughness: 10 });
    const x = makeCreature('x', { controller: 'o', keywords: ['BANDING'], power: 5, toughness: 5 }); // higher value
    const y = makeCreature('y', { controller: 'o', keywords: [], power: 1, toughness: 1 });           // lower value
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'p', pBf: [a], oBf: [x, y] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' });
    s = toBlockersPhase(s);
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'a', blId: 'x' });
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'a', blId: 'y' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' }); // -> COMBAT_DAMAGE, pauses for the 702.22j choice

    expect(s.pendingChoice.kind).toBe('bandAttackerDamageOrder');
    expect(s.pendingChoice.controller).toBe('o'); // defending player is 'o' here

    expect(chooseBandingDamageOrder(s.pendingChoice, s)).toEqual({ x: 2, y: 0 }); // x (5/5) survives 2 damage, y (1/1) wouldn't
  });

  it('702.22k: a member of the band that survives all of the damage takes it', () => {
    const m1 = makeCreature('m1', { controller: 'o', keywords: ['BANDING'], power: 6, toughness: 6 }); // higher value
    const m2 = makeCreature('m2', { controller: 'o', keywords: ['BANDING'], power: 1, toughness: 5 });  // lower value
    const x = makeCreature('x', { controller: 'p', keywords: [], power: 3, toughness: 10 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [m1, m2], pBf: [x] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'm1' });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'm2' });
    s = duelReducer(s, { type: 'FORM_BAND', iids: ['m1', 'm2'] });
    s = toBlockersPhase(s);
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'm1', blId: 'x' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' }); // -> COMBAT_DAMAGE, pauses for the 702.22k choice

    expect(s.pendingChoice.kind).toBe('bandBlockerDamageOrder');
    expect(s.pendingChoice.controller).toBe('o'); // active player chooses

    expect(chooseBandingDamageOrder(s.pendingChoice, s)).toEqual({ m1: 3, m2: 0 }); // nobody dies
  });

  it('its own attackers kill what is worth the most, and trample over when there is enough for everybody', () => {
    const attack = (power, keywords, ...sizes) => {
      const wurm = makeCreature('wurm', { controller: 'o', keywords, power, toughness: 9, attacking: true });
      const blockers = sizes.map(([pow, toughness], i) => makeCreature(`b${i}`, { controller: 'p', keywords: [], power: pow, toughness, blocking: 'wurm' }));
      const s = { ...makeState({ phase: PHASE.COMBAT_AFTER_BLOCKERS, active: 'o', oBf: [wurm], pBf: blockers }), attackers: ['wurm'], blockers: Object.fromEntries(blockers.map(b => [b.iid, 'wurm'])) };
      const asked = duelReducer(s, { type: 'ADVANCE_PHASE' });
      expect(asked.pendingChoice.controller).toBe('o');
      return chooseBandingDamageOrder(asked.pendingChoice, asked);
    };
    expect(attack(4, [], [1, 1], [4, 4])).toEqual({ b0: 0, b1: 4 });
    expect(attack(4, ['TRAMPLE'], [1, 1], [4, 4])).toEqual({ b0: 0, b1: 4 });
    expect(attack(6, ['TRAMPLE'], [1, 1], [4, 4])).toEqual({ b0: 1, b1: 4, p: 1 });
  });

  // Each creature is [power, toughness, changes]. The shares are in their order.
  const divided = (power, members, by = 'o') => {
    const source = makeCreature('x', { controller: by === 'o' ? 'p' : 'o', keywords: [], power, toughness: 10, attacking: true });
    const blockers = members.map(([pow, toughness, over], i) => makeCreature(`m${i}`, { controller: by, keywords: ['BANDING'], power: pow, toughness, blocking: 'x', ...over }));
    let s = makeState({ phase: PHASE.COMBAT_AFTER_BLOCKERS, active: 'p', pBf: [source], oBf: blockers });
    s = { ...s, attackers: ['x'], blockers: Object.fromEntries(blockers.map(b => [b.iid, 'x'])) };
    s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    const shares = chooseBandingDamageOrder(s.pendingChoice, s);
    expect(duelReducer(s, { type: 'RESOLVE_CHOICE', shares }).pendingChoice).toBeFalsy();
    return members.map((_, i) => shares[`m${i}`]);
  };

  it('spreads the damage so that nobody dies', () => {
    expect(divided(4, [[3, 3], [3, 3]])).toEqual([2, 2]);
    expect(divided(5, [[3, 3], [3, 3], [2, 2]])).toEqual([2, 2, 1]);
  });

  it('or has all of it on the least valuable one', () => {
    expect(divided(6, [[4, 4], [1, 1]])).toEqual([0, 6]);
    expect(divided(8, [[4, 4], [1, 1], [3, 3]])).toEqual([0, 8, 0]);
  });

  it('or on one that regenerates', () => {
    expect(divided(6, [[4, 4], [1, 1], [3, 3, { regenerating: true }]])).toEqual([0, 0, 6]);
  });

  it("with its own Two-Headed Giant it kills what is worth the most to the player", () => {
    const kills = (power, ...sizes) => {
      const giant = makeCreature('giant', { controller: 'o', keywords: [], power, toughness: 9, blocking: 'a0' });
      const attackers = sizes.map(([pow, toughness], i) => makeCreature(`a${i}`, { controller: 'p', keywords: [], power: pow, toughness, attacking: true }));
      const s = { ...makeState({ phase: PHASE.COMBAT_AFTER_BLOCKERS, active: 'p', pBf: attackers, oBf: [giant] }),
        attackers: attackers.map(c => c.iid), blockers: { giant: 'a0' }, alsoBlocks: { giant: ['a1'] } };
      const asked = duelReducer(s, { type: 'ADVANCE_PHASE' });
      return chooseBandingDamageOrder(asked.pendingChoice, asked);
    };
    expect(kills(4, [1, 1], [4, 4])).toEqual({ a0: 0, a1: 4 });
    expect(kills(4, [2, 2], [2, 2])).toEqual({ a0: 2, a1: 2 });
    expect(kills(4, [2, 2], [5, 5])).toEqual({ a0: 4, a1: 0 });
  });

  // -- planBlock band-power awareness ------------------------------------------

  it('declines a block that looks safe against one band member alone but is lethal against the combined band', () => {
    const m1 = makeCreature('m1', { controller: 'p', keywords: ['BANDING'], power: 1, toughness: 1 });
    const m2 = makeCreature('m2', { controller: 'p', keywords: ['BANDING'], power: 1, toughness: 1 });
    const blk = makeCreature('blk', { controller: 'o', keywords: [], power: 1, toughness: 2 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'p', pBf: [m1, m2], oBf: [blk] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'm1' });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'm2' });
    s = duelReducer(s, { type: 'FORM_BAND', iids: ['m1', 'm2'] });
    s = toBlockersPhase(s);

    // blk's toughness (2) beats m1's own power (1) in isolation -- a
    // block-evaluation that only looks at the targeted attacker's own power
    // would call this a safe block. Combined band power is 2, which blk
    // does not survive, so the fixed heuristic should decline to block.
    const plan = getAIPlan(s, PHASE.COMBAT_BLOCKERS);

    expect(plan.actions.filter(x => x.type === 'BLOCK')).toHaveLength(0);
  });

  it('still blocks when the blocker genuinely survives the full combined band power', () => {
    const m1 = makeCreature('m1', { controller: 'p', keywords: ['BANDING'], power: 1, toughness: 1 });
    const m2 = makeCreature('m2', { controller: 'p', keywords: ['BANDING'], power: 1, toughness: 1 });
    const blk = makeCreature('blk', { controller: 'o', keywords: [], power: 1, toughness: 5 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'p', pBf: [m1, m2], oBf: [blk] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'm1' });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'm2' });
    s = duelReducer(s, { type: 'FORM_BAND', iids: ['m1', 'm2'] });
    s = toBlockersPhase(s);

    const plan = getAIPlan(s, PHASE.COMBAT_BLOCKERS);

    const blocks = plan.actions.filter(x => x.type === 'BLOCK');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].blockerId).toBe('blk');
  });

  it('regression: an unbanded attacker still uses its own power alone in the block risk calculation', () => {
    const a = makeCreature('a', { controller: 'p', keywords: [], power: 2, toughness: 2 });
    const blk = makeCreature('blk', { controller: 'o', keywords: [], power: 3, toughness: 3 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'p', pBf: [a], oBf: [blk] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' });
    s = toBlockersPhase(s);

    const plan = getAIPlan(s, PHASE.COMBAT_BLOCKERS);

    const blocks = plan.actions.filter(x => x.type === 'BLOCK');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].blockerId).toBe('blk');
    expect(blocks[0].attackerId).toBe('a');
  });

  // -- Control cases: no banding creature present ------------------------------

  it('control: planAttack never forms a band when no attacker has banding, regardless of aggression or value spread', () => {
    const a = makeCreature('a', { controller: 'o', keywords: [], power: 1, toughness: 1 });
    const b = makeCreature('b', { controller: 'o', keywords: [], power: 8, toughness: 8 });
    const s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, b] }); // KARAG, aggression 1.0

    const plan = getAIPlan(s, PHASE.COMBAT_ATTACKERS);

    expect(plan.actions.find(x => x.type === 'FORM_BAND')).toBeUndefined();
  });

  it('control: the aggregate lethal chump-block pass is unaffected by the banding changes', () => {
    const a = makeCreature('a', { controller: 'p', keywords: [], power: 12, toughness: 12 });
    const b = makeCreature('b', { controller: 'p', keywords: [], power: 12, toughness: 12 });
    const chump = makeCreature('chump', { controller: 'o', keywords: [], power: 1, toughness: 1 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'p', pBf: [a, b], oBf: [chump] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'b' });
    s = toBlockersPhase(s);

    const plan = getAIPlan(s, PHASE.COMBAT_BLOCKERS);

    // 24 incoming damage against 20 life is lethal -- the aggregate pass should
    // still force the chump to block the biggest attacker, same as pre-banding.
    const blocks = plan.actions.filter(x => x.type === 'BLOCK');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].blockerId).toBe('chump');
    expect(blocks[0].attackerId).toBe('a');
  });

});
