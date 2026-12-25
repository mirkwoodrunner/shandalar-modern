/**
 * @module-tag engine
 */
// tests/scenarios/shrinking-creatures-and-copied-lords.test.js
// Three gaps found with Lord of Atlantis, Zombie Master and Sedge Troll, all fixed 2026-12-25: a wounded
// creature that lost toughness lived on, a copy of a lord helped nobody, and Drowned and Diabolic Machine
// could not regenerate.

import { describe, it, expect } from 'vitest';
import { duelReducer, getPow, getTou, hasKw, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller = 'p', over = {}) => ({
  ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, attacking: false, blocking: null,
  damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const board = (p, o = [], over = {}) => recomputeTypeEffects(makeState({
  pBf: p.map(c => (typeof c === 'string' ? real(c) : c)), oBf: o.map(c => (typeof c === 'string' ? real(c, 'o') : c)), ...over,
}));
const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);
const size = (s, iid) => [getPow(find(s, iid), s), getTou(find(s, iid), s)];
const graveyard = (s, who = 'p') => s[who].gy.map(c => c.iid).sort();
const PLENTY = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
const settle = s => {
  let ns = s;
  while (ns.stack.length) ns = duelReducer(ns, { type: 'RESOLVE_STACK' });
  return ns;
};
const cast = (s, id, tgt) => settle(duelReducer({ ...s, p: { ...s.p, hand: [real(id)], mana: PLENTY } },
  { type: 'CAST_SPELL', who: 'p', iid: id, tgt, xVal: 1 }));

describe('@engine Scenario: a wounded creature that shrinks dies at once', () => {
  const ape = damage => board([real('kird_ape', 'p', { damage }), 'forest']);

  it('Kird Ape, when its Forest is destroyed', () => {
    const s = cast(ape(2), 'stone_rain', 'forest');
    expect([find(s, 'kird_ape'), graveyard(s)]).toEqual([undefined, ['forest', 'kird_ape', 'stone_rain']]);
  });

  it('and not without a wound', () => {
    expect(graveyard(cast(ape(0), 'stone_rain', 'forest'))).toEqual(['forest', 'stone_rain']);
  });

  it.each([['terror'], ['unsummon']])('a Goblin, when %s takes its King', spell => {
    const s = cast(board([], ['goblin_king', real('monss_goblin_raiders', 'o', { damage: 1 })]), spell, 'goblin_king');
    expect(s.o.bf).toEqual([]);
    expect(graveyard(s, 'o')).toContain('monss_goblin_raiders');
  });

  it('a regeneration shield still saves it', () => {
    const start = board([real('drowned', 'p', { damage: 1, regenerating: true }), 'crusade']);
    const white = { ...start, p: { ...start.p, bf: start.p.bf.map(c => (c.iid === 'drowned' ? { ...c, color: 'W' } : c)) } };
    const s = cast(white, 'disenchant', 'crusade');
    expect([find(s, 'drowned').tapped, find(s, 'drowned').damage, graveyard(s)]).toEqual([true, 0, ['crusade', 'disenchant']]);
  });

  it('waits until all attackers are declared, since that can still be taken back', () => {
    let s = board([real('grizzly_bears', 'p', { damage: 2 }), 'castle'], [], { phase: PHASE.COMBAT_ATTACKERS, active: 'p' });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'grizzly_bears' });
    expect([find(s, 'grizzly_bears').attacking, size(s, 'grizzly_bears')]).toEqual([true, [2, 2]]);
    s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    expect(graveyard(s)).toEqual(['grizzly_bears']);
  });

  it('waits for a choice that decides the size', () => {
    let s = cast(board([]), 'primal_clay');
    expect([s.pendingChoice.kind, !!find(s, 'primal_clay')]).toEqual(['primalClayChoice', true]);
    s = duelReducer(s, { type: 'RESOLVE_CHOICE', optionId: 'wall' });
    expect(size(s, 'primal_clay')).toEqual([1, 6]);
  });
});

describe('@engine Scenario: a copy of a lord is a lord', () => {
  const copy = s => find(s, 'vesuvan_doppelganger');
  // The upkeep in which Vesuvan Doppelganger becomes a copy of something else.
  const become = (s, iid) => {
    const asked = duelReducer({ ...s, phase: PHASE.UNTAP, active: 'p', p: { ...s.p, mana: {} } }, { type: 'ADVANCE_PHASE' });
    expect(asked.pendingTriggerTarget).toBeTruthy();
    return duelReducer(asked, { type: 'RESOLVE_TRIGGER_TARGET', iid });
  };

  it('Vesuvan Doppelganger as Goblin King', () => {
    const s = cast(board(['monss_goblin_raiders'], ['goblin_king']), 'vesuvan_doppelganger', 'goblin_king');
    expect(copy(s).name).toBe('Goblin King');
    expect([size(s, 'monss_goblin_raiders'), size(s, 'goblin_king'), hasKw(find(s, 'goblin_king'), 'MOUNTAINWALK', s)]).toEqual([[3, 3], [3, 3], true]);
  });

  it('Vesuvan Doppelganger as Zombie Master, and what it gave ends when it becomes something else', () => {
    let s = cast(board(['scathe_zombies', 'grizzly_bears'], ['zombie_master']), 'vesuvan_doppelganger', 'zombie_master');
    s = cast(s, 'terror', 'grizzly_bears');
    s = { ...s, o: { ...s.o, bf: [real('hill_giant', 'o')] } };
    s = become(recomputeTypeEffects(s), 'hill_giant');
    expect([copy(s).name, 'activated' in find(s, 'scathe_zombies'), hasKw(find(s, 'scathe_zombies'), 'SWAMPWALK', s)]).toEqual(['Hill Giant', false, false]);
  });

  it('gives its ability at once when it becomes Zombie Master in the upkeep', () => {
    let s = cast(board(['scathe_zombies'], ['hill_giant']), 'vesuvan_doppelganger', 'hill_giant');
    s = become({ ...s, o: { ...s.o, bf: [real('zombie_master', 'o', { subtype: 'Zombie' })] } }, 'zombie_master');
    expect([copy(s).name, find(s, 'scathe_zombies').activated.effect]).toEqual(['Zombie Master', 'regenerate']);
  });

  it('a wounded Goblin dies when the copy stops being its King', () => {
    let s = cast(board(['monss_goblin_raiders'], ['goblin_king']), 'vesuvan_doppelganger', 'goblin_king');
    s = { ...s, p: { ...s.p, bf: s.p.bf.map(c => (c.iid === 'monss_goblin_raiders' ? { ...c, damage: 1 } : c)) }, o: { ...s.o, bf: [real('hill_giant', 'o')] } };
    expect(graveyard(become(s, 'hill_giant'))).toContain('monss_goblin_raiders');
  });

  it('Dance of Many: the token is a lord too', () => {
    const s = cast(board(['merfolk_of_the_pearl_trident'], ['lord_of_atlantis']), 'dance_of_many', 'lord_of_atlantis');
    expect(s.p.bf.find(c => c.isToken).name).toBe('Lord of Atlantis');
    expect([size(s, 'merfolk_of_the_pearl_trident'), size(s, 'lord_of_atlantis')]).toEqual([[3, 3], [3, 3]]);
  });

  it('a lord for its controller only stays that', () => {
    const s = cast(board(['kobold_overlord'], ['kobold_taskmaster', real('kobold_overlord', 'o', { iid: 'theirs' })]), 'vesuvan_doppelganger', 'kobold_taskmaster');
    expect([size(s, 'kobold_overlord'), size(s, 'theirs')]).toEqual([[2, 2], [2, 2]]);
  });

  it('Rohgahh of Kher Keep helps the Kobolds of Kher Keep', () => {
    const s = cast(board([real('kobolds_of_kher_keep')], ['rohgahh_of_kher_keep']), 'vesuvan_doppelganger', 'rohgahh_of_kher_keep');
    expect(size(s, 'kobolds_of_kher_keep')).toEqual([2, 3]);
  });
});

describe('@engine Scenario: Drowned and Diabolic Machine regenerate', () => {
  it.each([['drowned', { B: 1 }], ['diabolic_machine', { C: 3 }]])('%s', (id, pays) => {
    const mana = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
    const activate = s => settle(duelReducer(s, { type: 'ACTIVATE_ABILITY', who: 'p', iid: id, tgt: id }));
    const s = board([id]);
    expect(find(activate(s), id).regenerating).toBeFalsy();
    const ready = activate({ ...s, p: { ...s.p, mana: { ...mana, ...pays } } });
    expect([find(ready, id).regenerating, ready.p.mana]).toEqual([true, mana]);
    const wounded = { ...ready, p: { ...ready.p, bf: ready.p.bf.map(c => ({ ...c, damage: 5 })) } };
    expect(find(cast(wounded, 'stream_of_life', 'p'), id)).toMatchObject({ tapped: true, damage: 0, regenerating: false });
  });
});
