/**
 * @module-tag engine
 */
// The AI's upkeep costs. Mana burns on the way into the upkeep, so the AI has to tap
// for a cost right there. The player's side is in upkeep-cost.test.js.

import { describe, expect, it } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { CARD_DB } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const real = (id, i = '', over = {}) => ({
  ...CARD_DB.find(c => c.id === id), iid: `${id}${i}`, controller: 'o', tapped: false, summoningSick: false, attacking: false, blocking: null,
  damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const some = (id, n) => Array.from({ length: n }, (_, i) => real(id, i));
const enchanted = (id, name) => real(id, '', { enchantments: [{ iid: `aura-${name}`, name, controller: 'p', cardData: { iid: `aura-${name}`, name, type: 'Enchantment' }, mod: {} }] });

/** The AI's upkeep, with these permanents. */
const upkeep = (oBf, { life = 20, pBf = [] } = {}) => {
  const s = makeState({ phase: PHASE.UNTAP, active: 'o', turn: 4, oBf, pBf });
  return duelReducer({ ...s, o: { ...s.o, life } }, { type: 'ADVANCE_PHASE' });
};
const has = (s, iid) => s.o.bf.some(c => c.iid === iid);
const tapped = s => s.o.bf.filter(c => c.tapped).map(c => c.iid);
const floating = s => Object.values(s.o.mana).reduce((a, b) => a + b, 0);

describe('@engine The AI pays upkeep costs', () => {
  it('Force of Nature: taps four Forests rather than take 8 damage', () => {
    const s = upkeep([real('force_of_nature'), ...some('forest', 5), real('mountain')]);
    expect([s.o.life, tapped(s).length, has(s, 'force_of_nature'), floating(s)]).toEqual([20, 4, true, 0]);
    expect(tapped(s)).not.toContain('mountain');
  });

  it('Force of Nature: takes the damage and keeps its lands if it is a mana short', () => {
    const s = upkeep([real('force_of_nature'), ...some('forest', 3), real('mountain')]);
    expect([s.o.life, tapped(s)]).toEqual([12, []]);
  });

  it('uses creatures and artifacts only when its lands are not enough', () => {
    const s = upkeep([real('llanowar_elves'), real('birds_of_paradise'), real('mox_emerald'), real('force_of_nature'), ...some('forest', 2)]);
    expect([s.o.life, tapped(s).length]).toEqual([20, 4]);
    expect(tapped(s)).toEqual(expect.arrayContaining(['forest0', 'forest1', 'mox_emerald']));
  });

  it('leaves alone a creature that just arrived, a Black Lotus, and a land that makes no mana', () => {
    const s = upkeep([real('force_of_nature'), real('llanowar_elves', '', { summoningSick: true }), real('black_lotus'), real('maze_of_ith'), ...some('forest', 3)]);
    // The elves are past their sickness when their controller's turn begins.
    expect(has(s, 'black_lotus')).toBe(true);
    expect(tapped(s)).not.toContain('maze_of_ith');
  });

  it('gives each color the land that nothing else needs', () => {
    const s = upkeep([real('palladia_mors'), real('taiga'), real('plateau'), real('plains')]); // RGW
    expect([has(s, 'palladia_mors'), tapped(s).sort(), floating(s)]).toEqual([true, ['plains', 'plateau', 'taiga'], 0]);
  });

  it.each([
    ['phantasmal_forces', 'island', 1], ['stasis', 'island', 1], ['conversion', 'plains', 2], ['junun_efreet', 'swamp', 2], ['sunken_city', 'island', 2],
    ['forethought_amulet', 'forest', 3], ['cosmic_horror', 'swamp', 6], ['demonic_hordes', 'swamp', 3], ['rohgahh_of_kher_keep', 'mountain', 3], ['primordial_ooze', 'forest', 1],
  ])('%s costs %s x%i', (id, land, n) => {
    const kept = upkeep([real(id), ...some(land, n)]);
    expect([has(kept, id), kept.o.life, tapped(kept).length, floating(kept)]).toEqual([true, 20, n, 0]);
    const short = upkeep([real(id), ...some(land, n - 1)]);
    expect(has(short, id) && short.o.life === 20 && !tapped(short).includes(id)).toBe(false);
  });

  it('Energy Flux: pays for an artifact that is worth it, but not for a Mox', () => {
    const s = upkeep([real('mox_ruby'), real('juggernaut'), ...some('forest', 4)], { pBf: [real('energy_flux', '', { controller: 'p' })] });
    expect([has(s, 'mox_ruby'), has(s, 'juggernaut'), tapped(s).length]).toEqual([false, true, 2]);
  });

  it('small costs come out of what it can spare', () => {
    const leak = n => upkeep([enchanted('mox_ruby', 'Power Leak'), ...some('forest', n)]);
    expect([leak(2).o.life, leak(3).o.life, leak(4).o.life]).toEqual([18, 19, 20]);
    const farm = n => upkeep([enchanted('plains', 'Farmstead'), ...some('plains', n)]);
    expect([farm(2).o.life, farm(3).o.life]).toEqual([20, 21]);
    const erosion = (n, life) => { const s = upkeep([enchanted('swamp', 'Erosion'), ...some('forest', n)], { life }); return [s.o.life, tapped(s).length, has(s, 'swamp')]; };
    expect([erosion(2, 20), erosion(1, 20), erosion(0, 1)]).toEqual([[20, 1, true], [19, 0, true], [1, 1, true]]);
  });
});

describe('@engine Demonic Hordes unpaid', () => {
  const answer = (s, choice) => duelReducer(s, { type: 'UPKEEP_CHOICE_RESOLVE', choice });
  const mine = (...ids) => ids.map((id, i) => real(id, i, { controller: 'p' }));

  it('the player picks which land the AI loses', () => {
    const asked = upkeep([real('demonic_hordes'), real('swamp'), real('taiga')]);
    expect(asked.pendingUpkeepChoice).toMatchObject({ handlerKey: 'chooseOpponentsLand', iid: 'demonic_hordes' });
    const s = answer(asked, 'taiga');
    expect([s.o.gy.map(c => c.iid), s.o.life, tapped(s), s.pendingUpkeepChoice]).toEqual([['taiga'], 20, ['demonic_hordes'], null]);
  });

  it('a last land goes without a question', () => {
    const s = upkeep([real('demonic_hordes'), real('swamp')]);
    expect([s.o.gy.map(c => c.iid), s.pendingUpkeepChoice]).toEqual([['swamp'], null]);
  });

  it.each([
    [['swamp', 'swamp', 'forest'], 'forest'],
    [['swamp', 'forest', 'taiga'], 'taiga'],
  ])('the AI takes the land that hurts the player most: %j', (lands, lost) => {
    const base = makeState({ phase: PHASE.UNTAP, active: 'p', turn: 3, pBf: [real('demonic_hordes', '', { controller: 'p' }), ...mine(...lands)] });
    const s = answer(duelReducer(base, { type: 'ADVANCE_PHASE' }), 'DECLINE');
    expect([s.p.gy.map(c => c.id), s.p.life]).toEqual([[lost], 20]);
  });
});

describe('@engine Gem Bazaar', () => {
  it('has a color from the moment it is played, and a tap for it cannot be undone', () => {
    const base = makeState({ phase: PHASE.MAIN_1, active: 'p' });
    const s = duelReducer({ ...base, p: { ...base.p, hand: [real('gem_bazaar', '', { controller: 'p' })] } }, { type: 'PLAY_LAND', who: 'p', iid: 'gem_bazaar' });
    const [color] = s.p.bf[0].produces;
    expect('WUBRG').toContain(color);
    // Whatever color the action names, it makes its own.
    const after = duelReducer(s, { type: 'TAP_LAND', who: 'p', iid: 'gem_bazaar', mana: color === 'W' ? 'U' : 'W' });
    expect(after.p.mana[color]).toBe(1);
    expect('WUBRG').toContain(after.p.bf[0].produces[0]);
    expect(duelReducer(after, { type: 'UNDO_MANA_TAPS' }).p.bf[0].tapped).toBe(true);
  });

  it('makes every color in time', () => {
    let s = makeState({ phase: PHASE.MAIN_1, active: 'p', pBf: [real('gem_bazaar', '', { controller: 'p', produces: ['W'] })] });
    for (let i = 0; i < 200; i++) {
      s = duelReducer({ ...s, p: { ...s.p, bf: s.p.bf.map(c => ({ ...c, tapped: false })) } }, { type: 'TAP_LAND', who: 'p', iid: 'gem_bazaar' });
    }
    expect('WUBRG'.split('').every(c => s.p.mana[c] > 0)).toBe(true);
    expect(s.p.mana.C).toBe(0);
  });
});
