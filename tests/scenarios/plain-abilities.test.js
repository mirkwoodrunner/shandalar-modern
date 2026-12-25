/**
 * @module-tag engine
 */
// tests/scenarios/plain-abilities.test.js
// Simple spells and activated abilities that no other test names, against their printed text and cost.

import { describe, it, expect } from 'vitest';
import { duelReducer, getPow, getTou, hasKw, hurt, hurtCreature, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller = 'p', over = {}) => ({
  ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, attacking: false, blocking: null,
  damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const cards = (list, controller) => list.map(c => (typeof c === 'string' ? real(c, controller) : c));
const many = (id, n, controller) => Array.from({ length: n }, (_, i) => real(id, controller, { iid: `${id}_${controller}${i}` }));
const NONE = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
const pool = text => [...text].reduce((m, c) => ({ ...m, [c]: m[c] + 1 }), { ...NONE });
const board = (p, o = [], mana = '', over = {}) => {
  const s = recomputeTypeEffects(makeState({ pBf: cards(p, 'p'), oBf: cards(o, 'o'), phase: PHASE.MAIN_1, active: 'p', ...over }));
  return { ...s, ...over, ruleset: { ...s.ruleset, triggersOnStack: true }, p: { ...s.p, mana: pool(mana), lib: many('forest', 9, 'p') }, o: { ...s.o, lib: many('forest', 9, 'o') } };
};
const settle = s => {
  let ns = s;
  while (ns.stack.length && !ns.pendingChoice) ns = duelReducer(ns, { type: 'RESOLVE_STACK' });
  return ns.priorityWindow ? { ...ns, priorityWindow: false } : ns;
};
const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);
const size = (s, iid) => `${getPow(find(s, iid), s)}/${getTou(find(s, iid), s)}`;
const left = s => Object.values(s.p.mana).reduce((a, b) => a + b, 0);
const use = (s, iid, tgt, more = {}) => settle(duelReducer(s, { type: 'ACTIVATE_ABILITY', who: 'p', iid, tgt, ...more }));
const cast = (s, id, tgt, xVal) => settle(duelReducer({ ...s, p: { ...s.p, hand: [...s.p.hand, real(id)] } }, { type: 'CAST_SPELL', who: 'p', iid: id, tgt, xVal }));
const has = (s, iid, kw) => Boolean(hasKw(find(s, iid), kw, s));

describe('@engine Scenario: abilities that destroy', () => {
  it.each([
    ['northern_paladin', 'WW', 'scathe_zombies', true], ['northern_paladin', 'WW', 'hill_giant', false], ['exorcist', 'WC', 'scathe_zombies', true], ['spinal_villain', '', 'azure_drake', true],
    ['spinal_villain', '', 'hill_giant', false], ['goblin_digging_team', '', 'wall_of_wood', true], ['scavenger_folk', 'G', 'sol_ring', true],
  ])('%s with {%s} on %s: %s', (id, mana, tgt, dies) => {
    const s = use(board([id], [tgt], mana), id, tgt);
    expect(!find(s, tgt)).toBe(dies);
    if (!dies) return;
    expect(left(s)).toBe(0);
    if (getCardById(id).text.includes('Sacrifice')) expect(s.p.gy.map(c => c.id)).toContain(id);
    else expect(find(s, id).tapped).toBe(true);
  });
  it('without the mana nothing happens', () => expect(find(use(board(['northern_paladin'], ['scathe_zombies'], 'W'), 'northern_paladin', 'scathe_zombies'), 'scathe_zombies')).toBeTruthy());
  it('Tunnel: a Wall, which can\'t be regenerated', () => {
    expect(find(cast(board([], [real('wall_of_wood', 'o', { regenerating: true })], 'R'), 'tunnel', 'wall_of_wood'), 'wall_of_wood')).toBeUndefined();
  });
  it('Miracle Worker: an Aura on your own creature', () => {
    const cursed = cast(board(['grizzly_bears', 'miracle_worker'], [], 'B'), 'weakness', 'grizzly_bears');
    expect(size(cursed, 'grizzly_bears')).toBe('0/1');
    expect(size(use(cursed, 'miracle_worker', 'weakness'), 'grizzly_bears')).toBe('2/2');
  });
});

describe('@engine Scenario: abilities that change a creature until end of turn', () => {
  it.each([
    ['granite_gargoyle', 'R', '2/3'], ['dragon_engine', 'CC', '2/3'], ['carrion_ants', 'C', '1/2'], ['killer_bees', 'G', '1/2'], ['wall_of_opposition', 'C', '1/6'],
  ])('%s for {%s}', (id, mana, expected) => {
    const s = use(board([id], [], mana), id);
    expect([size(s, id), left(s), find(s, id).tapped]).toEqual([expected, 0, false]);
  });
  it.each([['flying_carpet', 'CC'], ['pixie_queen', 'GGG']])('%s gives flying', (id, mana) => {
    const s = use(board([id, 'grizzly_bears'], [], mana), id, 'grizzly_bears');
    expect([has(s, 'grizzly_bears', 'FLYING'), left(s), find(s, id).tapped]).toEqual([true, 0, true]);
  });
  it('Emerald Dragonfly gains first strike', () => expect(has(use(board(['emerald_dragonfly'], [], 'GG'), 'emerald_dragonfly'), 'emerald_dragonfly', 'FIRST_STRIKE')).toBe(true));
  it('Ghosts of the Damned and Bone Flute: -1/-0', () => {
    expect(size(use(board(['ghosts_of_the_damned'], ['hill_giant']), 'ghosts_of_the_damned', 'hill_giant'), 'hill_giant')).toBe('2/3');
    const s = use(board(['bone_flute', 'grizzly_bears'], ['hill_giant'], 'CC'), 'bone_flute');
    expect([size(s, 'grizzly_bears'), size(s, 'hill_giant'), left(s)]).toEqual(['1/2', '2/3', 0]);
  });
  it('Singing Tree: base power 0, so what is added still counts', () => {
    const s = board(['singing_tree', 'crusade'], [real('savannah_lions', 'o', { attacking: true })], '', { active: 'o', phase: PHASE.COMBAT_AFTER_BLOCKERS, attackers: ['savannah_lions'] });
    expect([size(s, 'savannah_lions'), size(use(s, 'singing_tree', 'savannah_lions'), 'savannah_lions')]).toEqual(['3/2', '1/2']);
  });
  it('Morale: attacking creatures only', () => {
    const s = cast(board([real('grizzly_bears', 'p', { attacking: true }), 'hill_giant'], [], 'WWC', { phase: PHASE.COMBAT_BLOCKERS, attackers: ['grizzly_bears'] }), 'morale');
    expect([size(s, 'grizzly_bears'), size(s, 'hill_giant')]).toEqual(['3/3', '3/3']);
  });
  it.each([['ghost_ship', 'UUU'], ['wall_of_brambles', 'G']])('%s regenerates', (id, mana) => {
    const ready = use(board([id], [], mana), id, id);
    const s = settle(duelReducer(hurtCreature(ready, id, 9, 'Test'), { type: 'ADVANCE_PHASE' }));
    expect([Boolean(find(s, id)), find(s, id)?.tapped]).toEqual([true, true]);
  });
});

describe('@engine Scenario: abilities that tap, untap and add mana', () => {
  it('Ley Druid untaps a land, Saddlebags a creature, Ali Baba taps a Wall', () => {
    expect(find(use(board(['ley_druid', real('forest', 'p', { tapped: true })]), 'ley_druid', 'forest'), 'forest').tapped).toBe(false);
    expect(find(use(board(['jandorss_saddlebags', real('grizzly_bears', 'p', { tapped: true })], [], 'CCC'), 'jandorss_saddlebags', 'grizzly_bears'), 'grizzly_bears').tapped).toBe(false);
    expect(find(use(board(['ali_baba'], ['wall_of_wood'], 'R'), 'ali_baba', 'wall_of_wood'), 'wall_of_wood').tapped).toBe(true);
    expect(find(use(board(['ali_baba'], ['hill_giant'], 'R'), 'ali_baba', 'hill_giant'), 'hill_giant').tapped).toBe(false);
  });
  it('Ebony Horse: untaps an attacker, which deals and takes no combat damage', () => {
    let s = board([real('hill_giant', 'p', { attacking: true, tapped: true }), 'ebony_horse'], ['craw_wurm'], 'CC', { phase: PHASE.COMBAT_BLOCKERS, attackers: ['hill_giant'] });
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', attId: 'hill_giant', blId: 'craw_wurm' });
    s = use({ ...s, phase: PHASE.COMBAT_AFTER_BLOCKERS }, 'ebony_horse', 'hill_giant');
    expect(find(s, 'hill_giant').tapped).toBe(false);
    for (let i = 0; s.phase !== PHASE.COMBAT_END && i < 5; i++) s = settle(duelReducer(s, { type: 'ADVANCE_PHASE' }));
    expect([find(s, 'hill_giant')?.damage, find(s, 'craw_wurm').damage]).toEqual([0, 0]);
  });
  it('Energy Tap adds the mana value', () => {
    const s = cast(board(['craw_wurm'], [], 'U'), 'energy_tap', 'craw_wurm');
    expect([s.p.mana.C, find(s, 'craw_wurm').tapped]).toEqual([6, true]);
  });
  it('Fyndhorn Elves and Sisters of the Flame', () => {
    const tap = id => { const s = duelReducer(board([id]), { type: 'ACTIVATE_ABILITY', who: 'p', iid: id }); return [settle(s).p.mana, find(s, id).tapped]; };
    expect([tap('fyndhorn_elves'), tap('sisters_of_the_flame')]).toEqual([[{ ...NONE, G: 1 }, true], [{ ...NONE, R: 1 }, true]]);
  });
});

describe('@engine Scenario: life, damage and shields', () => {
  it('Fountain of Youth', () => expect(use(board(['fountain_of_youth'], [], 'CC'), 'fountain_of_youth').p.life).toBe(21));
  it('Conservator prevents 2, Amulet of Kroog 1, for a player or a creature', () => {
    expect(hurt(use(board(['conservator'], [], 'CCC'), 'conservator'), 'p', 3, 'Test').p.life).toBe(19);
    expect(hurt(use(board(['amulet_of_kroog'], [], 'CC'), 'amulet_of_kroog', 'p'), 'p', 3, 'Test').p.life).toBe(18);
    expect(find(hurtCreature(use(board(['amulet_of_kroog', 'hill_giant'], [], 'CC'), 'amulet_of_kroog', 'hill_giant'), 'hill_giant', 2, 'Test'), 'hill_giant').damage).toBe(1);
  });
  it('Argivian Blacksmith: artifact creatures only', () => {
    const after = tgt => find(hurtCreature(use(board(['argivian_blacksmith', tgt]), 'argivian_blacksmith', tgt), tgt, 2, 'Test'), tgt).damage;
    expect([after('su_chi'), after('hill_giant')]).toEqual([0, 2]);
  });
  it('Storm Seeker, Typhoon, Jovial Evil and Syphon Soul', () => {
    const hand = s => ({ ...s, o: { ...s.o, hand: many('forest', 4, 'o') } });
    expect(cast(hand(board([], [], 'GCCC')), 'storm_seeker', 'o').o.life).toBe(16);
    expect(cast(board(['island'], many('island', 3, 'o'), 'GCC'), 'typhoon').o.life).toBe(17);
    expect(cast(board(['savannah_lions'], ['white_knight', 'savannah_lions', 'hill_giant'].map(id => real(id, 'o', { iid: `${id}_o` })), 'BCC'), 'jovial_evil', 'o').o.life).toBe(16);
    const s = cast(board([], [], 'BCC'), 'syphon_soul');
    expect([s.p.life, s.o.life]).toEqual([22, 18]);
  });
  it('Consume Spirit: X from black mana only', () => {
    const s = cast(board([], [], 'BBBBC'), 'consume_spirit', 'o', 3);
    expect([s.p.life, s.o.life]).toEqual([23, 17]);
    expect(cast(board([], [], 'BRRRC'), 'consume_spirit', 'o', 3).o.life).toBe(20);
  });
});

describe('@engine Scenario: cards and turns', () => {
  it('Raise Dead', () => {
    const s = board([], [], 'B');
    const after = cast({ ...s, p: { ...s.p, gy: [real('hill_giant'), real('forest')] } }, 'raise_dead', 'hill_giant');
    expect(after.p.hand.map(c => c.id)).toEqual(['hill_giant']);
  });
  it('Timetwister: hands and graveyards go back, everybody draws seven, and it goes to the graveyard', () => {
    const s = board([], [], 'UCC');
    const after = cast({ ...s, p: { ...s.p, gy: [real('hill_giant')] }, o: { ...s.o, hand: many('swamp', 3, 'o') } }, 'timetwister');
    expect([after.p.hand.length, after.p.lib.length, after.p.gy.map(c => c.id), after.o.hand.length, after.o.lib.length]).toEqual([7, 3, ['timetwister'], 7, 5]);
  });
  it('Time Walk: the same player takes the next turn, and then the other one', () => {
    let s = cast(board([], [], 'UC'), 'time_walk');
    const turns = [];
    for (let turn = s.turn, i = 0; turns.length < 2 && i < 60; i++) {
      s = settle(duelReducer(s, { type: 'ADVANCE_PHASE' }));
      if (s.pendingCleanupDiscard) s = { ...s, pendingCleanupDiscard: null };
      if (s.turn !== turn) { turn = s.turn; turns.push(s.active); }
    }
    expect(turns).toEqual(['p', 'o']);
  });
});
