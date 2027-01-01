/**
 * @module-tag engine
 */
// Urza's Saga, Urza's Legacy and Urza's Destiny (docs/URZA_PLAN.md): the cards that are only data.
// One row for each kind of ability, and one test for each rule that came with them.

import { aiDecide } from '../../src/engine/AI.js';
import { chooseOption, spellTargets } from '../../src/engine/aiCards.js';
import { describe, expect, it } from 'vitest';
import { getPow, getTou, canBlockDuel, manaPerTap } from '../../src/engine/DuelCore.js';
import { computeCharacteristics } from '../../src/engine/layers.js';
import { CARD_DB_URZA } from '../../src/data/cardsUrza.js';
import { abilitiesOf, unsupportedCards } from '../../src/session/cardSupport.js';
import { advanceTo, answer, at, cast, casts, find, go, ids, mine, put, resolve, theirs, use } from './_table.js';

const find0 = (s, id) => s.o.hand.find(c => c.id === id);
const size = (s, iid) => [getPow(find(s, iid), s), getTou(find(s, iid), s)];
const words = s => s.pendingChoice?.options.map(o => o.id);
const table = (cards, more = {}) => at({ p: cards.filter(id => !id.startsWith('o-')).map(id => mine(id)), o: cards.filter(id => id.startsWith('o-')).map(id => theirs(id.slice(2))), ...more });

describe('Urza block cards', () => {
  it('can all be played in the Godot duel', () => {
    expect(unsupportedCards(CARD_DB_URZA, true)).toEqual([]);
  });

  it.each([
    ['glorious_anthem', ['grizzly_bears', 'o-grizzly_bears'], null, s => [size(s, 'p-grizzly_bears'), size(s, 'o-grizzly_bears')], [[3, 3], [2, 2]]],
    ['multanis_decree', ['o-crusade', 'o-bad_moon'], null, s => [s.o.bf.length, s.p.life], [0, 24]],
    ['disorder', ['savannah_lions', 'o-gray_ogre'], null, s => [ids(s.p.bf), ids(s.o.bf), s.p.life, s.o.life], [[], ['o-gray_ogre'], 18, 20]],
    ['titanias_boon', ['grizzly_bears', 'o-grizzly_bears'], null, s => [size(s, 'p-grizzly_bears'), size(s, 'o-grizzly_bears')], [[3, 3], [2, 2]]],
    ['befoul', ['o-forest'], 'o-forest', s => s.o.bf.length, 0],
    ['about_face', ['craw_wurm'], 'p-craw_wurm', s => size(s, 'p-craw_wurm'), [4, 6]],
    ['darkest_hour', ['o-grizzly_bears'], null, s => computeCharacteristics(find(s, 'o-grizzly_bears'), s).color, 'B'],
    ['acidic_soil', ['forest', 'o-forest', 'o-mountain'], null, s => [s.p.life, s.o.life], [19, 18]],
    ['congregate', ['grizzly_bears', 'o-gray_ogre'], 'p', s => s.p.life, 24],
    ['corrupt', ['swamp', 'badlands', 'o-swamp'], 'o', s => [s.p.life, s.o.life], [22, 18]],
    ['granite_grip', ['grizzly_bears', 'mountain', 'mountain', 'o-mountain'], 'p-grizzly_bears', s => size(s, 'p-grizzly_bears'), [4, 2]],
  ])('resolves %s', (id, board, tgt, read, want) => {
    const s = casts(table(board, { hand: [id] }), `p-${id}`, tgt);
    expect(read(s)).toEqual(want);
  });

  it('counts the mana and the sizes that a card counts', () => {
    const s = table(['gaeas_cradle', 'serras_sanctum', 'priest_of_titania', 'grizzly_bears', 'o-beast_of_burden', 'yavimaya_enchantress', 'glorious_anthem']);
    // Three creatures of the player's own, and one enchantment.
    expect([manaPerTap(find(s, 'p-gaeas_cradle'), s), manaPerTap(find(s, 'p-serras_sanctum'), s)]).toEqual([3, 1]);
    expect(go(s, { type: 'TAP_LAND', who: 'p', iid: 'p-gaeas_cradle', mana: 'G' }).p.mana.G).toBe(12);
    expect(go(s, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'p-priest_of_titania' }).p.mana.G).toBe(10);
    expect(size(s, 'o-beast_of_burden')).toEqual([4, 4]);
    expect(size(s, 'p-yavimaya_enchantress')).toEqual([4, 4]); // 2/2, +1/+1 for the Anthem, and the Anthem itself.
  });

  it('reveals as many cards as the slider says', () => {
    let s = table(['o-craw_wurm'], { hand: ['scent_of_cinder', 'shock', 'lightning_bolt', 'grizzly_bears'] });
    s = casts(s, 'p-scent_of_cinder', 'o');
    expect(words(s)).toEqual(['0', '1', '2']);
    s = answer(s, '2');
    expect(s.o.life).toBe(18);
  });

  it('counters a spell unless its controller pays for each revealed card', () => {
    let s = table(['brine_seer'], { hand: ['counterspell'], oHand: ['shock'], active: 'o' });
    s = go(s, { type: 'CAST_SPELL', who: 'o', iid: 'o-shock', tgt: 'p' });
    s = answer(use(s, 'p-brine_seer', s.stack[0].id, { abilityId: 'brine_seer_reveal' }), '1');
    expect(s.pendingConditionalCounter).toMatchObject({ cost: 1, targetCaster: 'o' });
  });

  it('sacrifices as many as the player likes', () => {
    let s = casts(table(['mountain', 'forest'], { hand: ['landslide'] }), 'p-landslide', 'o');
    expect(words(s)).toEqual(['p-mountain', 'NONE']);
    s = answer(s, 'p-mountain');
    expect([s.o.life, ids(s.p.bf)]).toEqual([19, ['p-forest']]);
  });

  it('exiles every card with the name of what it takes', () => {
    const s = table(['o-grizzly_bears'], { hand: ['eradicate'] });
    s.o.lib = [put('o')('grizzly_bears', { iid: 'o-more' }), ...s.o.lib];
    const after = casts(s, 'p-eradicate', 'o-grizzly_bears');
    expect([after.o.bf.length, ids(after.o.exile).sort(), after.o.lib.length]).toEqual([0, ['o-grizzly_bears', 'o-more'], 20]);
  });

  it('takes a card of the allowed kind from the hand it shows', () => {
    let s = casts(table([], { hand: ['duress'], oHand: ['grizzly_bears', 'forest', 'shock'] }), 'p-duress', 'o');
    expect(words(s)).toEqual(['o-shock']);
    s = casts(table([], { hand: ['persecute'], oHand: ['grizzly_bears', 'forest', 'shock'] }), 'p-persecute', 'o');
    expect(ids(answer(s, 'G').o.hand)).toEqual(['o-forest', 'o-shock']);
  });

  it('makes a land a creature until end of turn', () => {
    let s = use(table(['treetop_village']), 'p-treetop_village', null, { abilityId: 'treetop_village_rise' });
    expect([size(s, 'p-treetop_village'), computeCharacteristics(find(s, 'p-treetop_village'), s).keywords]).toEqual([[3, 3], ['TRAMPLE']]);
    s = advanceTo(s, 'CLEANUP');
    s = advanceTo(s, 'UPKEEP');
    expect(find(s, 'p-treetop_village').type).toBe('Land');
    expect(computeCharacteristics(find(s, 'p-treetop_village'), s).types).not.toContain('Creature');
  });

  it('pays half its controller\'s life to turn Lurking Evil into a creature', () => {
    const s = use(table(['lurking_evil'], { pLife: 15 }), 'p-lurking_evil', null, { abilityId: 'lurking_evil_rise' });
    expect([s.p.life, size(s, 'p-lurking_evil')]).toEqual([7, [4, 4]]);
  });

  it('gives Confiscate control of any permanent', () => {
    const s = casts(table(['o-sol_ring'], { hand: ['confiscate'] }), 'p-confiscate', 'o-sol_ring');
    expect(find(s, 'o-sol_ring').controller).toBe('p');
  });

  it('asks for X when Chimeric Staff is used', () => {
    const s = table(['chimeric_staff'], { mana: 5 });
    const staff = use(s, 'p-chimeric_staff', null, { xVal: 5 });
    expect(size(staff, 'p-chimeric_staff')).toEqual([5, 5]);
    expect(abilitiesOf(find(s, 'p-chimeric_staff'), s)[0].mostX).toBe(Infinity);
  });

  it.each([
    ['casts Corrupt for the win', 'corrupt', ['swamp', 'swamp', 'swamp'], { pLife: 3 }, ['p']],
    ['takes a card with Duress', 'duress', [], {}, ['p']],
    ['burns a creature with Reckless Abandon', 'reckless_abandon', [], {}, null],
  ])('has an AI that %s', (_, id, lands, more, want) => {
    const s = at({ active: 'o', phase: 'MAIN_1', oHand: [id], o: lands.map((l, i) => theirs(l, { iid: `o-${l}${i}` })), p: [], hand: ['shock'], ...more });
    expect(spellTargets(find0(s, id), s)).toEqual(want);
  });

  it('has an AI that reveals all it can and pays half its life for nothing less than ten', () => {
    const s = at({ active: 'o', phase: 'MAIN_1', o: [theirs('lurking_evil')], oLife: 8 });
    expect(chooseOption({ kind: 'revealCount', options: [{ id: '0' }, { id: '1' }, { id: '2' }] }, s)).toBe('2');
    expect(aiDecide(s).some(a => a.type === 'ACTIVATE_ABILITY')).toBe(false);
  });

  it('lets only flyers block Treetop Rangers', () => {
    const s = table(['treetop_rangers', 'o-grizzly_bears', 'o-serra_angel']);
    expect(['o-grizzly_bears', 'o-serra_angel'].map(b => canBlockDuel(find(s, b), find(s, 'p-treetop_rangers'), s))).toEqual([false, true]);
  });
});

describe('Urza block: cycling and echo', () => {
  // The mana pool empties between steps, so it is filled again here.
  const pay = s => resolve(go({ ...s, p: { ...s.p, mana: { W: 0, U: 0, B: 0, R: 0, G: 3, C: 0 } } }, { type: 'UPKEEP_CHOICE_RESOLVE', choice: 'PAY' }));
  const upkeep = s => advanceTo({ ...s, phase: 'END', active: 'o' }, 'UPKEEP');
  const bf = (s, who = 'p') => ids(s[who].bf);

  it('cycles a card: pay, discard, draw', () => {
    let s = at({ hand: ['swat'], mana: 1 });
    s = go(s, { type: 'CYCLE', who: 'p', iid: 'p-swat' });
    expect([ids(s.p.gy), s.stack.length, s.p.hand.length]).toEqual([['p-swat'], 1, 0]);
    expect([resolve(s).p.hand.length, s.p.mana]).toEqual([1, expect.objectContaining({ C: 0 })]);
    // Fluctuator takes {2} off, which leaves nothing to pay.
    const free = go(at({ hand: ['swat'], p: [mine('fluctuator')], mana: 0 }), { type: 'CYCLE', who: 'p', iid: 'p-swat' });
    expect(ids(free.p.gy)).toEqual(['p-swat']);
  });

  it('asks for the echo cost at the next upkeep only, and sacrifices what is not paid for', () => {
    const s = upkeep(at({ p: [mine('cradle_guard')], o: [theirs('pouncing_jaguar')] }));
    expect(s.pendingUpkeepChoice).toMatchObject({ echo: true, upkeepCost: '1GG' });
    const paid = pay(s);
    expect(bf(paid)).toEqual(['p-cradle_guard']);
    expect(upkeep(paid).pendingUpkeepChoice).toBeFalsy();
    expect(bf(resolve(go(s, { type: 'UPKEEP_CHOICE_RESOLVE', choice: 'DECLINE' })))).toEqual([]);
  });

  it.each([
    ['rebuild', ['sol_ring', 'o-sol_ring'], null, s => [bf(s), bf(s, 'o'), s.o.hand.length], [[], [], 1]],
    ['hush', ['crusade', 'o-bad_moon'], null, s => [bf(s), bf(s, 'o')], [[], []]],
    ['swat', ['o-grizzly_bears', 'o-craw_wurm'], 'o-grizzly_bears', s => bf(s, 'o'), ['o-craw_wurm']],
    ['rejuvenate', [], null, s => s.p.life, 26],
    ['flame_jet', [], 'o', s => s.o.life, 17],
    ['sicken', ['o-craw_wurm'], 'o-craw_wurm', s => size(s, 'o-craw_wurm'), [5, 3]],
    ['lingering_mirage', ['o-forest'], 'o-forest', s => find(s, 'o-forest').subtypeEff ?? find(s, 'o-forest').landTypeOverride, expect.stringContaining('Island')],
  ])('resolves %s', (id, board, tgt, read, want) => {
    const s = casts(table(board, { hand: [id] }), `p-${id}`, tgt);
    expect(read(s)).toEqual(want);
  });

  it('brings back what was stolen, and what is buried', () => {
    let s = table(['o-craw_wurm'], { hand: ['brand'] });
    s.o.bf[0].owner = 'p';
    expect(bf(casts(s, 'p-brand'))).toEqual(['o-craw_wurm']);
    s = table([], { hand: ['repopulate'], oGy: [theirs('craw_wurm'), theirs('shock')] });
    s = casts(s, 'p-repopulate', 'o');
    expect([ids(s.o.gy), s.o.lib.length]).toEqual([['o-shock'], 21]);
    s = casts(table([], { hand: ['rapid_decay'], oGy: [theirs('craw_wurm'), theirs('shock')] }), 'p-rapid_decay', 'o');
    s = answer(answer(s, 'o-craw_wurm'), 'NONE');
    expect(ids(s.o.gy)).toEqual(['o-shock']);
  });

  it.each([
    ['avalanche_riders', 'o-forest', s => bf(s, 'o'), ['o-grizzly_bears']],
    ['bone_shredder', 'o-grizzly_bears', s => bf(s, 'o'), ['o-forest']],
    ['crater_hellion', null, s => [bf(s), bf(s, 'o')], [['p-crater_hellion'], ['o-forest']]],
    ['deranged_hermit', null, s => s.p.bf.filter(c => c.isToken).map(c => [getPow(c, s), getTou(c, s)]), Array(4).fill([2, 2])],
    ['goblin_marshal', null, s => s.p.bf.filter(c => c.isToken).length, 2],
    ['radiants_dragoons', null, s => s.p.life, 25],
  ])('does what %s does as it enters', (id, tgt, read, want) => {
    let s = casts(table(['o-grizzly_bears', 'o-forest'], { hand: [id] }), `p-${id}`);
    if (tgt && s.pendingChoice) s = answer(s, tgt);
    expect(read(s)).toEqual(want);
  });

  it('untaps two lands, and puts one of three cards in hand', () => {
    let s = table(['forest', 'mountain', 'island'], { hand: ['cloud_of_faeries'] });
    for (const land of s.p.bf) land.tapped = true;
    s = casts(s, 'p-cloud_of_faeries');
    s = answer(answer(s, 'p-forest'), 'p-mountain');
    expect(s.p.bf.filter(c => c.tapped).map(c => c.iid)).toEqual(['p-island']);
    s = casts(table([], { hand: ['raven_familiar'] }), 'p-raven_familiar');
    s = answer(s, 'p-lib-1');
    expect([ids(s.p.hand), s.p.lib.length, ids(s.p.lib.slice(-2))]).toEqual([['p-lib-1'], 19, ['p-lib-0', 'p-lib-2']]);
  });

  it('wakes a sleeping serpent when the opponent casts a spell', () => {
    let s = table(['veiled_serpent'], { oHand: ['shock'], active: 'o' });
    s = resolve(go(s, { type: 'CAST_SPELL', who: 'o', iid: 'o-shock', tgt: 'p' }));
    expect(size(s, 'p-veiled_serpent')).toEqual([4, 4]);
  });

  it('takes 2 life at the upkeep from whoever does not pay for Power Taint', () => {
    let s = casts(table(['o-crusade'], { hand: ['power_taint'], mana: 9 }), 'p-power_taint', 'o-crusade');
    s = advanceTo({ ...s, phase: 'END', active: 'p' }, 'UPKEEP');
    expect([s.o.life, s.o.mana.C + s.o.mana.W < 12]).toEqual([20, true]);
  });
});
