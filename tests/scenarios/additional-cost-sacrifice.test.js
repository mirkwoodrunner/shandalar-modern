/**
 * @module-tag engine
 */
// tests/scenarios/additional-cost-sacrifice.test.js
// Additional Costs Infrastructure + Sacrifice (Phase 3 of discard/cost work).
// Sacrifice: "As an additional cost to cast this spell, sacrifice a creature.
// Add an amount of {B} equal to the sacrificed creature's mana value."

import { describe, it, expect, vi } from 'vitest';
import { duelReducer, buildDuelState } from '../../src/engine/DuelCore.js';
import { PHASE } from '../../src/engine/phases.js';
import { RULESETS } from '../../src/data/rulesets.js';
import { CARD_DB } from '../../src/data/cards.js';
import { makeState, makeCreature, makeLand, makeSpell } from '../../src/engine/__tests__/_factory.js';

function makeSacrifice(iid, overrides = {}) {
  return makeSpell(iid, {
    id: 'sacrifice',
    name: 'Sacrifice',
    type: 'Instant',
    color: 'B',
    cmc: 1,
    cost: 'B',
    additionalCost: { type: 'sacrificeCreature' },
    effect: 'addManaFromSacrificedValue',
    ...overrides,
  });
}

// ── Engine-level infrastructure (SAC-01 .. SAC-10) ──────────────────────────

describe('@engine-batch-stubs-1 Scenario: additional-cost-sacrifice -- CAST_SPELL payment', () => {
  it('SAC-01: casting Sacrifice with one creature moves it bf->gy and adds B mana equal to its cmc on resolve', () => {
    const sac = makeSacrifice('sac-1');
    const cre = makeCreature('cre-1', { name: 'Big Bear', cmc: 3, controller: 'p' });
    let state = makeState({ phase: PHASE.MAIN_1, active: 'p', pHand: [sac], pBf: [cre] });
    state = { ...state, p: { ...state.p, mana: { ...state.p.mana, B: 1 } } };

    state = duelReducer(state, { type: 'CAST_SPELL', who: 'p', iid: 'sac-1', tgt: null, xVal: 1, additionalCostIid: 'cre-1' });

    expect(state.p.bf.some(c => c.iid === 'cre-1')).toBe(false);
    expect(state.p.gy.some(c => c.iid === 'cre-1')).toBe(true);
    expect(state.p.mana.B).toBe(0); // paid {B} to cast
    expect(state.stack.length).toBe(1);
    expect(state.log.some(l => l.text.includes('sacrifices Big Bear as an additional cost'))).toBe(true);

    state = duelReducer(state, { type: 'RESOLVE_STACK' });
    expect(state.p.mana.B).toBe(3);
    expect(state.log.some(l => l.text.includes('adds 3B'))).toBe(true);
  });

  it('SAC-02: CAST_SPELL is blocked at the reducer level when the caster controls zero creatures', () => {
    const sac = makeSacrifice('sac-2');
    let state = makeState({ phase: PHASE.MAIN_1, active: 'p', pHand: [sac], pBf: [] });
    state = { ...state, p: { ...state.p, mana: { ...state.p.mana, B: 1 } } };
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const after = duelReducer(state, { type: 'CAST_SPELL', who: 'p', iid: 'sac-2', tgt: null, xVal: 1, additionalCostIid: null });

    expect(after).toBe(state); // unchanged reference -- no mutation occurred
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('SAC-03: additionalCostIid pointing at a card not on the caster\'s battlefield is blocked', () => {
    const sac = makeSacrifice('sac-3');
    const oCre = makeCreature('ocre-3', { controller: 'o' });
    let state = makeState({ phase: PHASE.MAIN_1, active: 'p', pHand: [sac], pBf: [], oBf: [oCre] });
    state = { ...state, p: { ...state.p, mana: { ...state.p.mana, B: 1 } } };
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const after = duelReducer(state, { type: 'CAST_SPELL', who: 'p', iid: 'sac-3', tgt: null, xVal: 1, additionalCostIid: 'ocre-3' });

    expect(after).toBe(state);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('SAC-04: additionalCostIid pointing at a noncreature permanent the caster controls is blocked', () => {
    const sac = makeSacrifice('sac-4');
    const land = makeLand('land-4', { controller: 'p' });
    let state = makeState({ phase: PHASE.MAIN_1, active: 'p', pHand: [sac], pBf: [land] });
    state = { ...state, p: { ...state.p, mana: { ...state.p.mana, B: 1 } } };
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const after = duelReducer(state, { type: 'CAST_SPELL', who: 'p', iid: 'sac-4', tgt: null, xVal: 1, additionalCostIid: 'land-4' });

    expect(after).toBe(state);
    expect(after.p.bf.some(c => c.iid === 'land-4')).toBe(true);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  // additionalCostSnapshot is created and cleared atomically within the same
  // CAST_SPELL dispatch (never observable afterward -- see ENGINE_CONTRACT_SPEC.md),
  // so bfIndex correctness is verified directly against UNDO_ADDITIONAL_COST's
  // reinsertion logic using a hand-built snapshot fixture, same as SAC-07.
  it('SAC-05: a snapshot bfIndex for an interior position reinstates the creature between its original neighbors', () => {
    const c0 = makeCreature('c0', { controller: 'p' });
    const c1 = makeCreature('c1', { controller: 'p' });
    const c2 = makeCreature('c2', { name: 'Sacrificed', controller: 'p' }); // was at index 2 of 4
    const c3 = makeCreature('c3', { controller: 'p' });
    let state = makeState({ pBf: [c0, c1, c3] });
    state = {
      ...state,
      p: { ...state.p, gy: [{ ...c2, tapped: false, damage: 0 }] },
      additionalCostSnapshot: { type: 'sacrificeCreature', card: c2, bfIndex: 2 },
    };

    const after = duelReducer(state, { type: 'UNDO_ADDITIONAL_COST' });

    expect(after.p.bf.map(c => c.iid)).toEqual(['c0', 'c1', 'c2', 'c3']);
  });

  it('SAC-06: UNDO_ADDITIONAL_COST with no snapshot present is a no-op', () => {
    const cre = makeCreature('cre-6', { controller: 'p' });
    let state = { ...makeState({ pBf: [cre] }), additionalCostSnapshot: null };

    const after = duelReducer(state, { type: 'UNDO_ADDITIONAL_COST' });

    expect(after).toBe(state);
  });

  it('SAC-07: UNDO_ADDITIONAL_COST restores the exact creature at the exact original bfIndex and removes it from gy', () => {
    const creA = makeCreature('creA', { controller: 'p' });
    const creSac = makeCreature('creSac', { name: 'Sacrificed', cmc: 4, controller: 'p', tapped: true });
    let state = makeState({ pBf: [creA] }); // creSac was originally at index 1 (end)
    state = {
      ...state,
      p: { ...state.p, gy: [{ ...creSac, tapped: false, damage: 0 }] },
      additionalCostSnapshot: { type: 'sacrificeCreature', card: creSac, bfIndex: 1 },
    };

    const after = duelReducer(state, { type: 'UNDO_ADDITIONAL_COST' });

    expect(after.p.bf.map(c => c.iid)).toEqual(['creA', 'creSac']);
    expect(after.p.bf.find(c => c.iid === 'creSac').tapped).toBe(true); // exact pre-sacrifice snapshot restored
    expect(after.p.gy.some(c => c.iid === 'creSac')).toBe(false);
    expect(after.additionalCostSnapshot).toBeNull();
  });

  it('SAC-08: cancel after tapping lands and choosing a sacrifice target (pre-CAST_SPELL) only needs UNDO_MANA_TAPS -- the creature was never removed from bf', () => {
    // Mana tapping happens via separate TAP_LAND dispatches before CAST_SPELL,
    // same as any other cast. Choosing the sacrifice target is client-side
    // state
    // -- it never dispatches to the engine, so additionalCostSnapshot is never
    // set until CAST_SPELL itself fires (payment is atomic, one transaction).
    // Confirmed against pre-flight step 4 / the TAP_LAND-then-CAST_SPELL
    // sequencing already used elsewhere in DuelCore.js.
    const land = makeLand('land-8', { controller: 'p', produces: ['B'] });
    const cre = makeCreature('cre-8', { controller: 'p', cmc: 2 });
    let state = { ...makeState({ phase: PHASE.MAIN_1, active: 'p', pBf: [land, cre] }), manaTapSnapshot: null, additionalCostSnapshot: null };

    state = duelReducer(state, { type: 'TAP_LAND', who: 'p', iid: 'land-8', mana: 'B' });
    expect(state.manaTapSnapshot).not.toBeNull();
    expect(state.p.mana.B).toBe(1);

    // "Selection made" -- represented only as external castFlow state, not
    // reflected in the engine at all.
    expect(state.additionalCostSnapshot).toBeNull();
    expect(state.p.bf.some(c => c.iid === 'cre-8')).toBe(true);

    // cancelCastFlow: UNDO_MANA_TAPS fires (snapshot present); UNDO_ADDITIONAL_COST
    // would be a no-op since additionalCostSnapshot is null -- both payments of
    // one cast roll back together, and here only one had actually committed.
    state = duelReducer(state, { type: 'UNDO_MANA_TAPS' });
    expect(state.manaTapSnapshot).toBeNull();
    expect(state.p.mana.B).toBe(0);
    expect(state.p.bf.find(c => c.iid === 'land-8').tapped).toBe(false);
    expect(state.p.bf.some(c => c.iid === 'cre-8')).toBe(true); // creature never left
  });

  it('SAC-09: stack item additionalCostPaid.card reflects the sacrificed creature\'s full pre-sacrifice card object', () => {
    const sac = makeSacrifice('sac-9');
    const cre = makeCreature('cre-9', { name: 'Serra Angel', cmc: 5, controller: 'p' });
    let state = makeState({ phase: PHASE.MAIN_1, active: 'p', pHand: [sac], pBf: [cre] });
    state = { ...state, p: { ...state.p, mana: { ...state.p.mana, B: 1 } } };

    state = duelReducer(state, { type: 'CAST_SPELL', who: 'p', iid: 'sac-9', tgt: null, xVal: 1, additionalCostIid: 'cre-9' });

    const item = state.stack[0];
    expect(item.additionalCostPaid.type).toBe('sacrificeCreature');
    expect(item.additionalCostPaid.card.name).toBe('Serra Angel');
    expect(item.additionalCostPaid.card.cmc).toBe(5);
  });

  it('SAC-10: resolving Sacrifice with a 0-cmc sacrificed creature adds 0 B without erroring', () => {
    const sac = makeSacrifice('sac-10');
    const token = makeCreature('token-10', { name: 'Saproling', cmc: 0, controller: 'p' });
    let state = makeState({ phase: PHASE.MAIN_1, active: 'p', pHand: [sac], pBf: [token] });
    state = { ...state, p: { ...state.p, mana: { ...state.p.mana, B: 1 } } };

    state = duelReducer(state, { type: 'CAST_SPELL', who: 'p', iid: 'sac-10', tgt: null, xVal: 1, additionalCostIid: 'token-10' });

    expect(() => {
      state = duelReducer(state, { type: 'RESOLVE_STACK' });
    }).not.toThrow();
    expect(state.p.mana.B).toBe(0);
  });
});

// ── Regression/parity (SAC-19 .. SAC-22) ────────────────────────────────────

describe('@engine-batch-stubs-1 Scenario: additional-cost-sacrifice -- regression guards', () => {
  it('SAC-21: Sacrifice is fully implemented (not STUB)', () => {
    const sacrifice = CARD_DB.find(c => c.id === 'sacrifice');
    expect(sacrifice, 'expected sacrifice in CARD_DB').toBeTruthy();
    expect(sacrifice.effect).not.toBe('STUB');
  });

  it('SAC-22: additionalCostSnapshot defaults to null in fresh game state and is cleared at end-of-turn cleanup', () => {
    const pDeckIds = ['plains', 'plains', 'plains', 'plains', 'plains', 'plains', 'plains', 'savannah_lions'];
    const freshState = buildDuelState(pDeckIds, 'RED_BURN', RULESETS.CLASSIC, null, null, false, null);
    expect(freshState.additionalCostSnapshot).toBeNull();

    const cre = makeCreature('cre-22', { controller: 'p' });
    let state = makeState({ phase: PHASE.END, active: 'p', pBf: [cre] });
    state = { ...state, additionalCostSnapshot: { type: 'sacrificeCreature', card: cre, bfIndex: 0 } };

    const after = duelReducer(state, { type: 'ADVANCE_PHASE' });

    expect(after.additionalCostSnapshot).toBeNull();
  });
});
