/**
 * @module-tag engine
 */
// tests/scenarios/banding-core.test.js
// Banding core subsystem (CR 702.22): band formation validity, 702.22h/i
// blocked-propagation, the 702.22j/k damage-division choices, and the
// no-banding-present gating checks that keep ordinary combat unchanged.

import { describe, it, expect } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState, makeCreature } from '../../src/engine/__tests__/_factory.js';

// Drives ADVANCE_PHASE forward, auto-resolving any banding damage-division
// choice with its first (default/natural-order) option -- the same fallback
// useDuelController.ts already applies for any pendingChoice.controller==='o'.
// Stops the instant phase reaches COMBAT_DAMAGE with no pendingChoice left,
// i.e. once combat has actually resolved.
function runCombatDamage(state) {
  let s = state;
  while (true) {
    if (s.pendingChoice) {
      s = duelReducer(s, { type: 'RESOLVE_CHOICE', optionId: s.pendingChoice.options[0].id });
      continue;
    }
    if (s.phase === PHASE.COMBAT_DAMAGE) return s;
    s = duelReducer(s, { type: 'ADVANCE_PHASE' });
  }
}

// Advances from COMBAT_ATTACKERS through COMBAT_BLOCKERS declaration point
// (does not declare blocks itself) -- shared setup for every scenario below.
function toBlockersPhase(state) {
  const s1 = duelReducer(state, { type: 'ADVANCE_PHASE' }); // -> COMBAT_AFTER_ATTACKERS
  return duelReducer(s1, { type: 'ADVANCE_PHASE' });        // -> COMBAT_BLOCKERS
}

describe('@engine-banding-ante-2 Banding core (CR 702.22)', () => {

  // -- Band formation validity (702.22c) -------------------------------------

  it('FORM_BAND: two banding creatures form a band and share a bandId', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'] });
    const b = makeCreature('b', { controller: 'o', keywords: ['BANDING'] });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, b] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'b' });
    s = duelReducer(s, { type: 'FORM_BAND', iids: ['a', 'b'] });

    const ca = s.o.bf.find(c => c.iid === 'a');
    const cb = s.o.bf.find(c => c.iid === 'b');
    expect(ca.bandId).toBeTruthy();
    expect(ca.bandId).toBe(cb.bandId);
  });

  it('FORM_BAND: one banding creature plus one without banding is a legal band', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'] });
    const b = makeCreature('b', { controller: 'o', keywords: [] });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, b] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'b' });
    s = duelReducer(s, { type: 'FORM_BAND', iids: ['a', 'b'] });

    const ca = s.o.bf.find(c => c.iid === 'a');
    const cb = s.o.bf.find(c => c.iid === 'b');
    expect(ca.bandId).toBeTruthy();
    expect(cb.bandId).toBe(ca.bandId);
  });

  it('FORM_BAND: rejected when no member has banding', () => {
    const a = makeCreature('a', { controller: 'o', keywords: [] });
    const b = makeCreature('b', { controller: 'o', keywords: [] });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, b] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'b' });
    s = duelReducer(s, { type: 'FORM_BAND', iids: ['a', 'b'] });

    expect(s.o.bf.find(c => c.iid === 'a').bandId).toBeFalsy();
    expect(s.o.bf.find(c => c.iid === 'b').bandId).toBeFalsy();
  });

  it('FORM_BAND: rejected when 2+ members lack banding ("up to one without")', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'] });
    const b = makeCreature('b', { controller: 'o', keywords: [] });
    const c = makeCreature('c', { controller: 'o', keywords: [] });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, b, c] });
    for (const iid of ['a', 'b', 'c']) s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid });
    s = duelReducer(s, { type: 'FORM_BAND', iids: ['a', 'b', 'c'] });

    expect(s.o.bf.find(x => x.iid === 'a').bandId).toBeFalsy();
  });

  it('FORM_BAND: rejected when a member is not a declared attacker', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'] });
    const b = makeCreature('b', { controller: 'o', keywords: ['BANDING'] });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, b] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' }); // b never declared
    s = duelReducer(s, { type: 'FORM_BAND', iids: ['a', 'b'] });

    expect(s.o.bf.find(x => x.iid === 'a').bandId).toBeFalsy();
  });

  it('FORM_BAND: rejected when a member is already in another band', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'] });
    const b = makeCreature('b', { controller: 'o', keywords: ['BANDING'] });
    const c = makeCreature('c', { controller: 'o', keywords: ['BANDING'] });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, b, c] });
    for (const iid of ['a', 'b', 'c']) s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid });
    s = duelReducer(s, { type: 'FORM_BAND', iids: ['a', 'b'] });
    const firstBandId = s.o.bf.find(x => x.iid === 'a').bandId;
    s = duelReducer(s, { type: 'FORM_BAND', iids: ['b', 'c'] });

    // b's band membership from the first FORM_BAND call is untouched; c never joins.
    expect(s.o.bf.find(x => x.iid === 'b').bandId).toBe(firstBandId);
    expect(s.o.bf.find(x => x.iid === 'c').bandId).toBeFalsy();
  });

  // -- 702.22f: removed from combat -> removed from its band -----------------

  it('702.22f: un-declaring an attacker clears its bandId but leaves its bandmate alone', () => {
    // Vigilance so 'a' stays untapped after attacking -- DECLARE_ATTACKER's
    // own tapped guard otherwise blocks toggling a tapped attacker back off,
    // same restriction that applies with or without this feature.
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING', 'VIGILANCE'] });
    const b = makeCreature('b', { controller: 'o', keywords: ['BANDING'] });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, b] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'b' });
    s = duelReducer(s, { type: 'FORM_BAND', iids: ['a', 'b'] });
    const bandId = s.o.bf.find(x => x.iid === 'a').bandId;

    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' }); // toggle a back off

    expect(s.attackers).not.toContain('a');
    expect(s.o.bf.find(x => x.iid === 'a').bandId).toBeFalsy();
    expect(s.o.bf.find(x => x.iid === 'b').bandId).toBe(bandId);
  });

  // -- 702.22h/i propagation + 702.22k division -------------------------------

  it('702.22h: blocking one band member blocks the whole band -- the unblocked-looking member deals no player damage', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'], power: 2, toughness: 2 });
    const b = makeCreature('b', { controller: 'o', keywords: ['BANDING'], power: 2, toughness: 2 });
    const x = makeCreature('x', { controller: 'p', keywords: [], power: 1, toughness: 5 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, b], pBf: [x] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'b' });
    s = duelReducer(s, { type: 'FORM_BAND', iids: ['a', 'b'] });
    s = toBlockersPhase(s);
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'a', blId: 'x' }); // x blocks only a
    s = duelReducer(s, { type: 'ADVANCE_PHASE' }); // -> COMBAT_AFTER_BLOCKERS
    s = runCombatDamage(s);

    // b was never directly blocked, but propagation means it counts as blocked
    // too -- if this regressed, b's un-blocked 2 power would drop p to 18.
    expect(s.p.life).toBe(20);
    // x's power (1) is divided between a and b (702.22k), not dealt in full to
    // each -- natural order is [a,b], so a gets the full share and b gets 0.
    expect(s.o.bf.find(c => c.iid === 'a').damage).toBe(1);
    expect(s.o.bf.find(c => c.iid === 'b').damage).toBe(0);
    expect(s.p.bf.find(c => c.iid === 'x').damage).toBe(4); // a's 2 + b's 2
  });

  it('702.22k: choosing a different damage-division order changes which band member dies', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'], power: 2, toughness: 2 });
    const b = makeCreature('b', { controller: 'o', keywords: ['BANDING'], power: 2, toughness: 2 });
    const x = makeCreature('x', { controller: 'p', keywords: [], power: 3, toughness: 10 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, b], pBf: [x] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'b' });
    s = duelReducer(s, { type: 'FORM_BAND', iids: ['a', 'b'] });
    s = toBlockersPhase(s);
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'a', blId: 'x' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' }); // -> COMBAT_DAMAGE, pauses for the 702.22k choice

    expect(s.pendingChoice).toBeTruthy();
    expect(s.pendingChoice.kind).toBe('bandBlockerDamageOrder');
    // 702.22k: the ACTIVE player chooses (they control the blocked band).
    expect(s.pendingChoice.controller).toBe('o');

    // 1 damage to a, and the other 2 kill b -- the reverse of what happens without a choice.
    s = duelReducer(s, { type: 'RESOLVE_CHOICE', shares: { a: 1, b: 2 } });

    expect(s.o.bf.some(c => c.iid === 'b')).toBe(false); // b died
    expect(s.o.gy.some(c => c.iid === 'b')).toBe(true);
    expect(s.o.bf.find(c => c.iid === 'a').damage).toBe(1); // a survives with the remainder
  });

  // -- 702.22j gating and division --------------------------------------------

  it('510.1c: the attacking player divides the damage among ordinary blockers', () => {
    const a = makeCreature('a', { controller: 'o', keywords: [], power: 4, toughness: 4 });
    const x = makeCreature('x', { controller: 'p', keywords: [], power: 1, toughness: 1 });
    const y = makeCreature('y', { controller: 'p', keywords: [], power: 1, toughness: 1 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a], pBf: [x, y] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' });
    s = toBlockersPhase(s);
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'a', blId: 'x' });
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'a', blId: 'y' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' }); // -> COMBAT_DAMAGE

    expect(s.pendingChoice).toMatchObject({ kind: 'attackerDamageOrder', controller: 'o', options: [{ shares: { x: 1, y: 3 } }] });
    s = duelReducer(s, { type: 'RESOLVE_CHOICE' }); // without shares it is the usual division
    expect(s.p.bf.some(c => c.iid === 'x')).toBe(false);
    expect(s.p.bf.some(c => c.iid === 'y')).toBe(false);
  });

  it('702.22j gating: a double-block including one banding blocker queues a defending-player choice', () => {
    const a = makeCreature('a', { controller: 'o', keywords: [], power: 4, toughness: 4 });
    const x = makeCreature('x', { controller: 'p', keywords: ['BANDING'], power: 1, toughness: 3 });
    const y = makeCreature('y', { controller: 'p', keywords: [], power: 1, toughness: 3 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a], pBf: [x, y] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' });
    s = toBlockersPhase(s);
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'a', blId: 'x' });
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'a', blId: 'y' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' }); // -> COMBAT_DAMAGE, pauses

    expect(s.pendingChoice).toBeTruthy();
    expect(s.pendingChoice.kind).toBe('bandAttackerDamageOrder');
    // 702.22j: the DEFENDING player chooses, not a's controller.
    expect(s.pendingChoice.controller).toBe('p');
    expect(s.pendingChoice.recipients).toEqual([{ iid: 'x', lethal: 3 }, { iid: 'y', lethal: 3 }]);
    expect(s.pendingChoice.options[0].shares).toEqual({ x: 3, y: 1 });
  });

  it('702.22j: resolving with a different order changes which blocker dies', () => {
    const a = makeCreature('a', { controller: 'o', keywords: [], power: 4, toughness: 4 });
    const x = makeCreature('x', { controller: 'p', keywords: ['BANDING'], power: 1, toughness: 3 });
    const y = makeCreature('y', { controller: 'p', keywords: [], power: 1, toughness: 3 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a], pBf: [x, y] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' });
    s = toBlockersPhase(s);
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'a', blId: 'x' });
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'a', blId: 'y' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' }); // pauses for the choice

    // Without a choice x would die. Kill y instead.
    s = duelReducer(s, { type: 'RESOLVE_CHOICE', shares: { x: 1, y: 3 } });

    expect(s.p.bf.some(c => c.iid === 'y')).toBe(false); // y died instead
    expect(s.p.gy.some(c => c.iid === 'y')).toBe(true);
    expect(s.p.bf.find(c => c.iid === 'x').damage).toBe(1); // x survives with the remainder
  });

  // -- 702.22k gating ----------------------------------------------------------

  it('702.22j: the banding of a lone attacker changes nothing, so its controller divides the damage', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'], power: 4, toughness: 4 });
    const x = makeCreature('x', { controller: 'p', keywords: [], power: 1, toughness: 1 });
    const y = makeCreature('y', { controller: 'p', keywords: [], power: 1, toughness: 1 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a], pBf: [x, y] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' }); // never banded -- solo
    s = toBlockersPhase(s);
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'a', blId: 'x' });
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'a', blId: 'y' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' }); // -> COMBAT_DAMAGE

    expect(s.pendingChoice).toMatchObject({ kind: 'attackerDamageOrder', controller: 'o' });
    s = duelReducer(s, { type: 'RESOLVE_CHOICE' });
    expect(s.p.bf.some(c => c.iid === 'x')).toBe(false);
    expect(s.p.bf.some(c => c.iid === 'y')).toBe(false);
  });

  // -- Regression: banding keyword alone changes nothing without a band -------

  it('regression: a solo banding attacker blocked by one ordinary blocker resolves exactly like before this feature', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'], power: 2, toughness: 2 });
    const x = makeCreature('x', { controller: 'p', keywords: [], power: 2, toughness: 2 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a], pBf: [x] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' });
    s = toBlockersPhase(s);
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'a', blId: 'x' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' }); // -> COMBAT_DAMAGE

    expect(s.pendingChoice).toBeFalsy();
    expect(s.o.bf.some(c => c.iid === 'a')).toBe(false); // mutual lethal trade, both die
    expect(s.p.bf.some(c => c.iid === 'x')).toBe(false);
  });

  // -- 702.22e: a band lasts the rest of combat even if banding is removed ----

  it('702.22e: band membership survives a member losing the banding keyword mid-combat', () => {
    const a = makeCreature('a', { controller: 'o', keywords: ['BANDING'], power: 2, toughness: 2 });
    const b = makeCreature('b', { controller: 'o', keywords: ['BANDING'], power: 2, toughness: 2 });
    const x = makeCreature('x', { controller: 'p', keywords: [], power: 1, toughness: 5 });
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: [a, b], pBf: [x] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'a' });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'b' });
    s = duelReducer(s, { type: 'FORM_BAND', iids: ['a', 'b'] });

    // Simulate a's banding keyword being stripped after the band already
    // formed -- membership is looked up live off bandId/s.attackers, never
    // re-validated against hasKw, so this must not evict a from the band.
    s = { ...s, o: { ...s.o, bf: s.o.bf.map(c => c.iid === 'a' ? { ...c, keywords: [] } : c) } };

    s = toBlockersPhase(s);
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'a', blId: 'x' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    s = runCombatDamage(s);

    // b still counts as blocked via propagation despite a no longer having banding.
    expect(s.p.life).toBe(20);
  });

  // -- Any division will do (CR 702.22j/k), in each damage step (CR 510.4) ----

  const creature = (iid, controller, power, toughness, ...keywords) => makeCreature(iid, { name: iid, controller, power, toughness, keywords });
  // First strike damage pauses the combat. This carries on to the second step.
  const onward = s => (s.turnState.betweenStrikes ? duelReducer(s, { type: 'ADVANCE_PHASE' }) : s);
  /** Everybody of 'o' attacks, in a band if there is `band`. Stops at the first question about damage. */
  const fight = (attackers, blockers, blocks, band) => {
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf: attackers, pBf: blockers });
    for (const { iid } of attackers) s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid });
    if (band) s = duelReducer(s, { type: 'FORM_BAND', iids: attackers.map(c => c.iid) });
    s = toBlockersPhase(s);
    for (const [blId, attId] of blocks) s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId, blId });
    return onward(duelReducer(duelReducer(s, { type: 'ADVANCE_PHASE' }), { type: 'ADVANCE_PHASE' }));
  };
  const answer = (s, shares) => onward(duelReducer(s, { type: 'RESOLVE_CHOICE', shares }));
  const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);

  it('702.22k: a 1/1 can take all of the damage for the other one in its band', () => {
    const s = answer(fight([creature('small', 'o', 1, 1, 'BANDING'), creature('big', 'o', 3, 3)], [creature('x', 'p', 6, 4)], [['x', 'big']], true), { small: 6, big: 0 });
    expect([find(s, 'small'), find(s, 'big').damage, find(s, 'x')]).toEqual([undefined, 0, undefined]);
  });

  it('702.22j: all of the damage of an attacker with trample can go to one blocker, and none to the player', () => {
    const s = answer(fight([creature('a', 'o', 8, 8, 'TRAMPLE')], [creature('x', 'p', 1, 1, 'BANDING'), creature('y', 'p', 2, 2)], [['x', 'a'], ['y', 'a']]), { x: 8, y: 0 });
    expect([find(s, 'x'), find(s, 'y').damage, s.p.life]).toEqual([undefined, 0, 20]);
  });

  it('takes any division of all of the damage, and nothing else', () => {
    const three = fight([creature('a', 'o', 5, 9)], [creature('x', 'p', 1, 3, 'BANDING'), creature('y', 'p', 1, 3), creature('z', 'p', 1, 3)], [['x', 'a'], ['y', 'a'], ['z', 'a']]);
    expect(three.pendingChoice).toMatchObject({ prompt: 'Divide 5 damage from a', damage: 5, controller: 'p' });
    const s = answer(three, { x: 2, y: 1, z: 2 });
    expect(['x', 'y', 'z'].map(iid => find(s, iid).damage)).toEqual([2, 1, 2]);
    for (const wrong of [{ x: 2, y: 1, z: 1 }, { x: 5 }, { x: 6, y: -1, z: 0 }, { x: 2.5, y: 2.5, z: 0 }, { x: 5, y: 0, a: 0 }, { x: 5, y: 0, z: 0, a: 0 }]) expect(answer(three, wrong)).toBe(three);
  });

  it('510.4: who died to first strike gets none of the damage of the second step', () => {
    // x strikes first and kills a, so b is the only one that y still blocks.
    const over = fight([creature('a', 'o', 1, 1, 'BANDING'), creature('b', 'o', 0, 5)], [creature('x', 'p', 1, 9, 'FIRST_STRIKE'), creature('y', 'p', 3, 9)], [['x', 'a'], ['y', 'a']], true);
    expect(over.pendingChoice.prompt).toBe('Divide 1 damage from x');
    const s = answer(over, { a: 1, b: 0 });
    expect(s.pendingChoice).toBeFalsy();
    expect([find(s, 'a'), find(s, 'b').damage]).toEqual([undefined, 3]);
  });

  it('510.4: a question in the second step leaves the damage of the first one as it is', () => {
    const second = answer(fight([creature('a', 'o', 0, 4, 'BANDING'), creature('b', 'o', 0, 4)], [creature('x', 'p', 2, 9, 'FIRST_STRIKE'), creature('y', 'p', 2, 9)], [['x', 'a'], ['y', 'a']], true), { a: 2, b: 0 });
    expect([second.pendingChoice.prompt, find(second, 'a').damage]).toEqual(['Divide 2 damage from y', 2]);
    const s = answer(second, { a: 0, b: 2 });
    expect([find(s, 'a').damage, find(s, 'b').damage]).toEqual([2, 2]);
    expect(s.turnState).toMatchObject({ combatDamageShares: {}, firstStrikeDealt: false });
  });

  it('702.22k: without banding when damage is dealt, the controller of the blocker divides it', () => {
    let s = fight([creature('a', 'o', 1, 4, 'BANDING'), creature('b', 'o', 1, 4)], [creature('x', 'p', 2, 9)], [['x', 'a']], true);
    expect(s.pendingChoice.controller).toBe('o');
    s = { ...s, pendingChoice: null, phase: PHASE.COMBAT_AFTER_BLOCKERS, o: { ...s.o, bf: s.o.bf.map(c => ({ ...c, keywords: [] })) } };
    expect(duelReducer(s, { type: 'ADVANCE_PHASE' }).pendingChoice.controller).toBe('p');
  });

  it('702.22h: the rest of a band stays blocked when the member that was blocked is gone', () => {
    const asked = fight([creature('a', 'o', 1, 4, 'BANDING'), creature('b', 'o', 3, 4)], [creature('x', 'p', 2, 9)], [['x', 'a']], true);
    const without = (who, iid) => bf => (bf[0].controller === who ? bf.filter(c => c.iid !== iid) : bf);
    const gone = (...cut) => {
      const s = { ...asked, pendingChoice: null, phase: PHASE.COMBAT_AFTER_BLOCKERS, attackers: ['b'] };
      const bf = list => cut.reduce((left, remove) => (left.length ? remove(left) : left), list);
      return duelReducer({ ...s, p: { ...s.p, bf: bf(s.p.bf) }, o: { ...s.o, bf: bf(s.o.bf) } }, { type: 'ADVANCE_PHASE' });
    };
    const s = gone(without('o', 'a'));
    expect([s.p.life, find(s, 'b').damage, find(s, 'x').damage]).toEqual([20, 2, 3]);
    expect(gone(without('o', 'a'), without('p', 'x')).p.life).toBe(20);
  });

  // -- Ordinary attackers (CR 510.1c) and trample (702.19b) --------------------

  const two = (x = 2, y = 3) => [creature('x', 'p', 0, x), creature('y', 'p', 0, y)];
  const bothBlock = [['x', 'a'], ['y', 'a']];

  it('510.1c: an attacker may leave a blocker alone, and deal all of its damage to another', () => {
    const s = answer(fight([creature('a', 'o', 3, 3)], two(), bothBlock), { x: 0, y: 3 });
    expect(s.p.bf.map(c => [c.iid, c.damage])).toEqual([['x', 0]]);
  });

  it('702.19b: trample asks also with one blocker, and reaches the player only over lethal damage', () => {
    const asked = fight([creature('a', 'o', 5, 5, 'TRAMPLE')], [creature('x', 'p', 0, 2)], [['x', 'a']]);
    expect(asked.pendingChoice).toMatchObject({ controller: 'o', damage: 5, options: [{ shares: { x: 2, p: 3 }, label: '2 to x, 3 to you' }] });
    expect(asked.pendingChoice.recipients).toEqual([{ iid: 'x', lethal: 2 }, { iid: 'p', lethal: 20, player: true }]);
    expect(answer(asked, { x: 1, p: 4 })).toBe(asked);
    expect(answer(asked, { x: 2, p: 3 }).p.life).toBe(17);
    expect(answer(asked, { x: 5, p: 0 }).p.life).toBe(20);
  });

  it('702.19b: over two blockers, or with too little damage for both', () => {
    const enough = fight([creature('a', 'o', 6, 6, 'TRAMPLE')], two(), bothBlock);
    expect(answer(enough, { x: 2, y: 0, p: 4 })).toBe(enough);
    expect(answer(enough, { x: 2, y: 3, p: 1 }).p.life).toBe(19);
    expect(fight([creature('a', 'o', 4, 4, 'TRAMPLE')], two(), bothBlock).pendingChoice.recipients.map(r => r.iid)).toEqual(['x', 'y']);
  });

  it('702.19b: what another attacker deals to the same blocker counts', () => {
    // x blocks the whole band. a deals it 3 damage, so b doesn't have to deal it any.
    const s = fight([creature('b', 'o', 4, 4, 'TRAMPLE'), creature('a', 'o', 3, 3, 'BANDING')], [creature('x', 'p', 0, 3)], [['x', 'a']], true);
    expect(s.pendingChoice).toMatchObject({ sourceCardId: 'b', recipients: [{ iid: 'x', lethal: 0 }, { iid: 'p', player: true }] });
    const after = answer(s, { x: 0, p: 4 });
    expect([after.p.life, find(after, 'x')]).toEqual([16, undefined]);
  });

  it('510.4: each step of a trampler with first strike among others asks once', () => {
    const asked = fight([creature('a', 'o', 3, 3, 'TRAMPLE', 'FIRST_STRIKE'), creature('b', 'o', 3, 3, 'TRAMPLE')], two(1, 1), [['x', 'a'], ['y', 'b']]);
    expect(asked.pendingChoice.sourceCardId).toBe('a');
    const second = answer(asked, { x: 1, p: 2 });
    expect([second.pendingChoice.sourceCardId, second.p.life]).toEqual(['b', 18]);
    expect(answer(second, { y: 1, p: 2 }).p.life).toBe(16);
  });

  it('702.22j: a single blocker with banding keeps all of the damage of a trampler', () => {
    const s = fight([creature('a', 'o', 5, 5, 'TRAMPLE')], [creature('x', 'p', 0, 1, 'BANDING')], [['x', 'a']]);
    expect([s.pendingChoice, s.p.life]).toEqual([null, 20]);
  });

  it('asks nothing for one blocker, for trample that kills nothing to spare, or when all of the damage is prevented', () => {
    expect(fight([creature('a', 'o', 3, 3)], [creature('x', 'p', 0, 2)], [['x', 'a']]).pendingChoice).toBeFalsy();
    expect(fight([creature('a', 'o', 2, 3, 'TRAMPLE')], [creature('x', 'p', 0, 2)], [['x', 'a']]).pendingChoice).toBeFalsy();
    expect(fight([{ ...creature('a', 'o', 3, 3), preventCombatDamageDealt: true }], two(), bothBlock).pendingChoice).toBeFalsy();
  });

  it('asks nothing for a creature that deals no damage', () => {
    expect(fight([creature('a', 'o', 1, 4, 'BANDING'), creature('b', 'o', 1, 4)], [creature('wall', 'p', 0, 9)], [['wall', 'a']], true).pendingChoice).toBeFalsy();
  });

});
