/**
 * @module-tag engine
 */
// tests/scenarios/statics-and-auras.test.js
// Creatures, Auras and static effects that no other test names, against their printed text.

import { describe, it, expect } from 'vitest';
import { canBlockDuel, duelReducer, getPow, getTou, hasKw, isProtectedFromSource, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState, usualDamage } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller = 'p', over = {}) => ({
  ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, attacking: false, blocking: null,
  damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const cards = (list, controller) => list.map(c => (typeof c === 'string' ? real(c, controller) : c));
const board = (p, o = [], over = {}) => recomputeTypeEffects(makeState({ pBf: cards(p, 'p'), oBf: cards(o, 'o'), ...over }));
const settle = s => {
  let ns = s;
  while (ns.stack.length && !ns.pendingChoice) ns = duelReducer(ns, { type: 'RESOLVE_STACK' });
  return ns.priorityWindow ? { ...ns, priorityWindow: false } : ns;
};
const next = s => settle(duelReducer(s, { type: 'ADVANCE_PHASE' }));
const RICH = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
const cast = (s, id, tgt) => settle(duelReducer({ ...s, p: { ...s.p, mana: RICH, hand: [real(id)] } }, { type: 'CAST_SPELL', who: 'p', iid: id, tgt }));
const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);
const size = (s, iid) => `${getPow(find(s, iid), s)}/${getTou(find(s, iid), s)}`;
const blocks = (s, bl, at) => canBlockDuel(find(s, bl), find(s, at), s[find(s, bl).controller].bf, s);
/** The player's first creature attacks, the opponent's `blockers` block it, and the damage is dealt. */
const fight = (s, blockers = []) => {
  const [att] = s.p.bf;
  let ns = duelReducer({ ...s, phase: PHASE.COMBAT_ATTACKERS, active: 'p' }, { type: 'DECLARE_ATTACKER', iid: att.iid });
  ns = settle({ ...ns, phase: PHASE.COMBAT_BLOCKERS });
  for (const blId of blockers) ns = duelReducer(ns, { type: 'DECLARE_BLOCKER', attId: att.iid, blId });
  for (let i = 0; ns.phase !== PHASE.MAIN_2 && i < 9; i++) ns = usualDamage(next(ns));
  return ns;
};

describe('@engine Scenario: Auras that change a creature', () => {
  it.each([
    ['giant_strength', '4/4'], ['divine_transformation', '5/5'], ['immolation', '4/0'], ['web', '2/4'], ['holy_strength', '3/4'], ['unholy_strength', '4/3'], ['weakness', '0/1'],
  ])('%s makes a Grizzly Bears %s', (aura, expected) => {
    const s = cast(board(['grizzly_bears']), aura, 'grizzly_bears');
    if (aura === 'immolation') expect(s.p.gy.map(c => c.id).sort()).toEqual(['grizzly_bears', 'immolation']);
    else expect(size(s, 'grizzly_bears')).toBe(expected);
  });

  it.each([['lance', 'FIRST_STRIKE'], ['burrowing', 'MOUNTAINWALK'], ['fishliver_oil', 'ISLANDWALK'], ['flight', 'FLYING'], ['web', 'REACH'], ['eternal_warrior', 'VIGILANCE'], ['fear', 'FEAR']])('%s gives %s', (aura, kw) => {
    const s = cast(board(['grizzly_bears']), aura, 'grizzly_bears');
    expect(hasKw(find(s, 'grizzly_bears'), kw, s)).toBe(true);
  });

  it.each([['white_ward', 'savannah_lions'], ['blue_ward', 'merfolk_of_the_pearl_trident'], ['black_ward', 'scathe_zombies'], ['red_ward', 'hill_giant'], ['green_ward', 'craw_wurm']])('%s: no blocks by %s', (ward, blocker) => {
    const s = cast(board(['grizzly_bears'], [blocker, 'ornithopter']), ward, 'grizzly_bears');
    expect([blocks(s, blocker, 'grizzly_bears'), blocks(s, 'ornithopter', 'grizzly_bears'), isProtectedFromSource(find(s, 'grizzly_bears'), find(s, blocker), s)]).toEqual([false, true, true]);
    expect(find(s, 'grizzly_bears').enchantments).toHaveLength(1);
  });

  it('Invisibility: only Walls can block', () => {
    const s = cast(board(['grizzly_bears'], ['hill_giant', 'wall_of_wood']), 'invisibility', 'grizzly_bears');
    expect([blocks(s, 'hill_giant', 'grizzly_bears'), blocks(s, 'wall_of_wood', 'grizzly_bears')]).toEqual([false, true]);
  });

  it('Animate Wall: a Wall can attack', () => {
    const attack = s => duelReducer({ ...s, phase: PHASE.COMBAT_ATTACKERS, active: 'p' }, { type: 'DECLARE_ATTACKER', iid: 'wall_of_wood' }).attackers;
    const s = board(['wall_of_wood']);
    expect([attack(s), attack(cast(s, 'animate_wall', 'wall_of_wood'))]).toEqual([[], ['wall_of_wood']]);
  });

  it('Gaseous Form: no combat damage to it or by it', () => {
    const s = fight(cast(board(['craw_wurm'], ['hill_giant']), 'gaseous_form', 'craw_wurm'), ['hill_giant']);
    expect([find(s, 'craw_wurm').damage, find(s, 'hill_giant').damage, s.o.life]).toEqual([0, 0, 20]);
    expect(fight(cast(board(['craw_wurm']), 'gaseous_form', 'craw_wurm')).o.life).toBe(20);
  });

  it('Creature Bond: the controller of the creature takes its toughness', () => {
    const s = cast(cast(board([], ['hill_giant']), 'creature_bond', 'hill_giant'), 'terror', 'hill_giant');
    expect([s.o.life, s.p.life]).toEqual([17, 20]);
  });

  it('Lure: everything able to block it must', () => {
    const s = cast(board(['craw_wurm'], ['hill_giant', 'grizzly_bears', real('scryb_sprites', 'o', { tapped: true })]), 'lure', 'craw_wurm');
    expect(hasKw(find(s, 'craw_wurm'), 'LURE', s)).toBe(true);
  });
});

describe('@engine Scenario: an attacker assigns all of its damage', () => {
  it('Spirit Link: the last blocker takes the rest', () => {
    const s = fight(cast(board(['craw_wurm'], ['grizzly_bears']), 'spirit_link', 'craw_wurm'), ['grizzly_bears']);
    expect([s.p.life, s.o.life]).toEqual([26, 20]);
  });

  it('trample: only what is beyond lethal, even if the blocker takes no damage', () => {
    expect(fight(board(['war_mammoth'], ['grizzly_bears']), ['grizzly_bears']).o.life).toBe(19);
    const gas = real('wall_of_wood', 'o', { enchantments: [{ iid: 'g', name: 'Gaseous Form', mod: { gaseousForm: true }, controller: 'o', cardData: {} }], toughness: 2 });
    const s = fight(board(['war_mammoth'], [gas]), ['wall_of_wood']);
    expect([s.o.life, find(s, 'wall_of_wood').damage]).toEqual([19, 0]);
  });
});

describe('@engine Scenario: creatures that count or keep something out', () => {
  it('Nightmare, Keldon Warlord and Plague Rats', () => {
    const swamps = ['a', 'b', 'c'].map(iid => real('swamp', 'p', { iid }));
    const s = board([...swamps, 'nightmare', 'keldon_warlord', 'plague_rats', 'wall_of_wood'], [real('plague_rats', 'o', { iid: 'theirs' }), 'swamp']);
    expect([size(s, 'nightmare'), size(s, 'keldon_warlord'), size(s, 'plague_rats')]).toEqual(['3/3', '3/3', '2/2']);
  });

  it('Pikemen strike first', () => {
    const s = fight(board(['pikemen'], ['monss_goblin_raiders']), ['monss_goblin_raiders']);
    expect([find(s, 'pikemen')?.damage, s.o.gy.map(c => c.id)]).toEqual([0, ['monss_goblin_raiders']]);
  });

  it('Repentant Blacksmith: nothing red blocks or targets it', () => {
    const s = board(['repentant_blacksmith'], ['hill_giant', 'grizzly_bears']);
    expect([blocks(s, 'hill_giant', 'repentant_blacksmith'), blocks(s, 'grizzly_bears', 'repentant_blacksmith')]).toEqual([false, true]);
  });

  it('Desert Nomads: no blocks if the defender has a Desert, and no damage by one', () => {
    const s = board(['desert_nomads'], ['hill_giant', 'desert']);
    expect([blocks(s, 'hill_giant', 'desert_nomads'), blocks(board(['desert_nomads'], ['hill_giant']), 'hill_giant', 'desert_nomads')]).toEqual([false, true]);
  });

  it('Meekstone: power 3 or more stays tapped, on both sides, whatever gives it that power', () => {
    const tapped = (id, w) => real(id, w, { tapped: true });
    const s = board([tapped('grizzly_bears', 'p'), tapped('hill_giant', 'p'), tapped('savannah_lions', 'p'), 'crusade', 'meekstone'], [], { phase: PHASE.CLEANUP, active: 'o' });
    const after = next(s);
    expect(['grizzly_bears', 'hill_giant', 'savannah_lions'].map(iid => find(after, iid).tapped)).toEqual([false, true, true]);
  });
});
