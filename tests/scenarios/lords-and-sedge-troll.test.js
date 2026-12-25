/**
 * @module-tag engine
 */
// tests/scenarios/lords-and-sedge-troll.test.js
// Lord of Atlantis, Zombie Master and Sedge Troll, with the real cards. Until
// 2026-12-25 their static abilities were in their text only.

import { describe, it, expect } from 'vitest';
import { canBlockDuel, duelReducer, getPow, getTou, hasKw, recomputeTypeEffects, zMove } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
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
const mana = (over = {}) => ({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, ...over });
const withMana = (s, over) => ({ ...s, p: { ...s.p, mana: mana(over) } });
const settle = s => {
  let ns = s;
  while (ns.stack.length) ns = duelReducer(ns, { type: 'RESOLVE_STACK' });
  return ns;
};
const mayBlock = (s, blocker, attacker) => canBlockDuel(find(s, blocker), find(s, attacker), s.o.bf, s);

describe('@engine Scenario: Lord of Atlantis', () => {
  it('makes other Merfolk on both sides bigger, and not itself or anybody else', () => {
    const s = board(['lord_of_atlantis', 'merfolk_of_the_pearl_trident', 'grizzly_bears'], ['merfolk_assassin']);
    expect([size(s, 'merfolk_of_the_pearl_trident'), size(s, 'merfolk_assassin'), size(s, 'lord_of_atlantis'), size(s, 'grizzly_bears')])
      .toEqual([[2, 2], [2, 2], [2, 2], [2, 2]]);
    expect(hasKw(find(s, 'grizzly_bears'), 'ISLANDWALK', s)).toBe(false);
    expect(hasKw(find(s, 'lord_of_atlantis'), 'ISLANDWALK', s)).toBe(false);
  });

  it('two of them help each other', () => {
    const s = board(['lord_of_atlantis', real('lord_of_atlantis', 'p', { iid: 'second' }), 'merfolk_of_the_pearl_trident']);
    expect([size(s, 'lord_of_atlantis'), size(s, 'second'), size(s, 'merfolk_of_the_pearl_trident')]).toEqual([[3, 3], [3, 3], [3, 3]]);
  });

  it.each([['island', false], ['tundra', false], ['forest', true]])('islandwalk against %s: can be blocked is %s', (land, able) => {
    const s = board(['lord_of_atlantis', 'merfolk_of_the_pearl_trident'], ['grizzly_bears', land]);
    expect(mayBlock(s, 'grizzly_bears', 'merfolk_of_the_pearl_trident')).toBe(able);
    expect(mayBlock(s, 'grizzly_bears', 'lord_of_atlantis')).toBe(true);
  });

  it('gives nothing once it is gone', () => {
    const s = zMove(board(['lord_of_atlantis', 'merfolk_of_the_pearl_trident']), 'lord_of_atlantis', 'p', 'p', 'gy');
    expect([size(s, 'merfolk_of_the_pearl_trident'), hasKw(find(s, 'merfolk_of_the_pearl_trident'), 'ISLANDWALK', s)]).toEqual([[1, 1], false]);
  });
});

describe('@engine Scenario: Zombie Master', () => {
  const regenerate = (s, iid, more = {}) => settle(duelReducer(withMana(s, { B: 1 }), { type: 'ACTIVATE_ABILITY', who: 'p', iid, tgt: iid, ...more }));

  it('gives other Zombies swampwalk, and changes nobody\'s size', () => {
    const s = board(['zombie_master', 'scathe_zombies'], ['grizzly_bears', 'badlands']);
    expect([mayBlock(s, 'grizzly_bears', 'scathe_zombies'), mayBlock(s, 'grizzly_bears', 'zombie_master')]).toEqual([false, true]);
    expect([size(s, 'scathe_zombies'), size(s, 'zombie_master')]).toEqual([[2, 2], [2, 3]]);
  });

  it('gives Zombies on both sides the ability, and not itself or anybody else', () => {
    const s = board(['zombie_master', 'scathe_zombies', 'grizzly_bears'], ['murk_dwellers']);
    expect(['scathe_zombies', 'murk_dwellers', 'zombie_master', 'grizzly_bears'].map(iid => find(s, iid).activated?.effect))
      .toEqual(['regenerate', 'regenerate', undefined, undefined]);
  });

  it('a Zombie regenerates for {B}, and survives a deadly wound', () => {
    let s = regenerate(board(['zombie_master', 'scathe_zombies', 'mountain'], [], {}), 'scathe_zombies');
    expect([find(s, 'scathe_zombies').regenerating, s.p.mana.B]).toEqual([true, 0]);
    s = { ...s, p: { ...s.p, hand: [real('lightning_bolt')], mana: mana({ R: 1 }) } };
    s = settle(duelReducer(s, { type: 'CAST_SPELL', who: 'p', iid: 'lightning_bolt', tgt: 'scathe_zombies', xVal: 1 }));
    expect([find(s, 'scathe_zombies')?.tapped, s.p.gy.map(c => c.iid)]).toEqual([true, ['lightning_bolt']]);
  });

  it('costs mana', () => {
    const s = board(['zombie_master', 'scathe_zombies']);
    expect(find(settle(duelReducer(s, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'scathe_zombies', tgt: 'scathe_zombies' })), 'scathe_zombies').regenerating).toBeFalsy();
  });

  it('the ability goes when the Master goes, and with a Zombie that leaves', () => {
    const s = board(['zombie_master', 'scathe_zombies', 'walking_dead', 'boris_devilboon']);
    const alone = zMove(s, 'zombie_master', 'p', 'p', 'gy');
    expect('activated' in find(alone, 'scathe_zombies')).toBe(false);
    expect(find(alone, 'walking_dead').activated).toEqual(getCardById('walking_dead').activated);
    expect(find(alone, 'boris_devilboon').lordAbilityGiven).toBeUndefined();
    const [back] = zMove(s, 'scathe_zombies', 'p', 'p', 'hand').p.hand;
    expect(['activated' in back, 'lordAbilityGiven' in back]).toEqual([false, false]);
  });

  it('a second Master keeps it, and gives it to the first', () => {
    const s = board(['zombie_master', real('zombie_master', 'p', { iid: 'second' }), 'scathe_zombies']);
    expect(find(s, 'second').activated.effect).toBe('regenerate');
    expect(find(zMove(s, 'second', 'p', 'p', 'gy'), 'scathe_zombies').activated.effect).toBe('regenerate');
  });

  it('a Zombie with an ability of its own keeps that one, and gets this one too', () => {
    const s = board(['zombie_master', 'boris_devilboon', 'walking_dead']);
    expect(find(s, 'boris_devilboon').activated).toEqual(getCardById('boris_devilboon').activated);
    // Walking Dead already has the same.
    expect(find(s, 'walking_dead').lordAbilityGiven).toBeUndefined();
    const after = regenerate(s, 'boris_devilboon', { abilityId: find(s, 'boris_devilboon').lordAbilityGiven.id });
    expect([find(after, 'boris_devilboon').regenerating, find(after, 'boris_devilboon').tapped, after.p.bf.length]).toEqual([true, false, 3]);
  });

  it('Regeneration Aura still gives its own ability, which stays without the Master', () => {
    const start = board(['zombie_master', 'scathe_zombies']);
    const s = settle(duelReducer({ ...start, p: { ...start.p, hand: [real('regeneration')], mana: mana({ G: 1, C: 1 }) } },
      { type: 'CAST_SPELL', who: 'p', iid: 'regeneration', tgt: 'scathe_zombies', xVal: 1 }));
    expect([find(s, 'scathe_zombies').activated.cost, find(s, 'scathe_zombies').lordAbilityGiven?.cost]).toEqual(['G', 'B']);
    const alone = zMove(s, 'zombie_master', 'p', 'p', 'gy');
    expect([find(alone, 'scathe_zombies').activated.cost, find(alone, 'scathe_zombies').lordAbilityGiven]).toEqual(['G', undefined]);
  });
});

describe('@engine Scenario: Sedge Troll', () => {
  it.each([['swamp', [3, 3]], ['badlands', [3, 3]], ['mountain', [2, 2]]])('with %s', (land, expected) => {
    expect(size(board(['sedge_troll', land]), 'sedge_troll')).toEqual(expected);
  });

  it('counts one Swamp as well as two, and never the opponent\'s', () => {
    expect(size(board(['sedge_troll', 'swamp', real('swamp', 'p', { iid: 'another' })]), 'sedge_troll')).toEqual([3, 3]);
    expect(size(board(['sedge_troll'], ['swamp']), 'sedge_troll')).toEqual([2, 2]);
  });

  it('shrinks with the last Swamp', () => {
    const s = board(['sedge_troll', 'swamp', 'mountain']);
    const after = settle(duelReducer({ ...s, p: { ...s.p, hand: [real('stone_rain')], mana: mana({ R: 3 }) } },
      { type: 'CAST_SPELL', who: 'p', iid: 'stone_rain', tgt: 'swamp', xVal: 1 }));
    expect([after.p.gy.map(c => c.iid).sort(), size(after, 'sedge_troll')]).toEqual([['stone_rain', 'swamp'], [2, 2]]);
  });

  it('counts a land that has become a Swamp', () => {
    const s = board(['sedge_troll', real('mountain', 'p', { counters: { MIRE: 1 } })]);
    expect(size(s, 'sedge_troll')).toEqual([3, 3]);
  });
});
