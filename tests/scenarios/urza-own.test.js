/**
 * @module-tag engine
 */
// Urza's block, the cards with a rule of their own (docs/URZA_PLAN.md step 4). One test for each rule.

import { aiDecide } from '../../src/engine/AI.js';
import { describe, expect, it } from 'vitest';
import { canBlockDuel, getPow, getTou, isCre } from '../../src/engine/DuelCore.js';
import { advanceTo, answer, at, cast, casts, find, go, ids, mine, resolve, theirs, use } from './_table.js';

const table = (cards, more = {}) => at({ p: cards.filter(id => !id.startsWith('o-')).map(id => mine(id)), o: cards.filter(id => id.startsWith('o-')).map(id => theirs(id.slice(2))), ...more });
const size = (s, iid) => [getPow(find(s, iid), s), getTou(find(s, iid), s)];
const play = (cards, id, tgt = null, more = {}) => casts(table(cards, { hand: [id] }), `p-${id}`, tgt, more);

describe('Urza block: white', () => {
  it('flickers a permanent, which comes back new', () => {
    const s = play(['grizzly_bears'], 'flicker', 'p-grizzly_bears');
    expect([ids(s.p.bf), find(s, 'p-grizzly_bears').summoningSick]).toEqual([['p-grizzly_bears'], true]);
  });

  it('destroys all lands or all creatures, as chosen', () => {
    const s = play(['forest', 'o-grizzly_bears'], 'catastrophe');
    expect(ids(answer(s, 'lands').p.bf)).toEqual([]);
    expect(ids(answer(s, 'creatures').o.bf)).toEqual([]);
  });

  it('deals the damage to Pariah\'s creature', () => {
    let s = play(['craw_wurm'], 'pariah', 'p-craw_wurm');
    s = use({ ...s, o: { ...s.o, bf: [theirs('prodigal_sorcerer')] } }, 'o-prodigal_sorcerer', 'p', {}, 'o');
    expect([s.p.life, find(s, 'p-craw_wurm').damage]).toEqual([20, 1]);
  });

  it('keeps life at 1 with Worship and a creature', () => {
    const bolt = cards => casts(table(cards, { hand: ['lightning_bolt'], pLife: 2 }), 'p-lightning_bolt', 'p');
    expect([bolt(['worship', 'grizzly_bears']).p.life, bolt(['worship']).p.life]).toEqual([1, -1]);
  });

  it('animates enchantments with Opalescence and sacrifices a Griffin without one', () => {
    const s = play(['crusade', 'tethered_griffin'], 'opalescence');
    expect([isCre(find(s, 'p-crusade')), size(s, 'p-crusade')]).toEqual([true, [3, 3]]);
    const alone = casts(table(['tethered_griffin'], { hand: ['lightning_bolt'] }), 'p-lightning_bolt', 'o');
    expect(ids(alone.p.bf)).toEqual([]);
  });

  it('brings enchantments back, an Aura only onto something that it can enchant', () => {
    const back = cards => casts(table(cards, { hand: ['replenish'], pGy: [mine('crusade'), mine('holy_strength')] }), 'p-replenish', null);
    const s = answer(back(['grizzly_bears']), 'p-grizzly_bears');
    expect(size(s, 'p-grizzly_bears')).toEqual([3, 4]);
    expect(ids(back([]).p.gy).sort()).toEqual(['p-holy_strength', 'p-replenish']);
  });

  it('takes a creature\'s abilities until end of turn, or until a creature spell is cast', () => {
    expect(size(play(['o-serra_angel'], 'humble', 'o-serra_angel'), 'o-serra_angel')).toEqual([0, 1]);
    let s = use(table(['soul_sculptor', 'o-serra_angel'], { hand: ['grizzly_bears'] }), 'p-soul_sculptor', 'o-serra_angel', { abilityId: 'soul_sculptor_sculpt' });
    expect(isCre(find(s, 'o-serra_angel'))).toBe(false);
    expect(isCre(find(cast(s, 'p-grizzly_bears'), 'o-serra_angel'))).toBe(true);
  });

  it('exiles Waylay\'s Knights at the cleanup step', () => {
    const s = play([], 'waylay');
    expect(s.p.bf).toHaveLength(3);
    expect(advanceTo(s, 'UPKEEP').p.bf).toEqual([]);
  });

  it('gets the card that Academy Rector is traded for', () => {
    let s = casts(table(['academy_rector'], { hand: ['lightning_bolt'] }), 'p-lightning_bolt', 'p-academy_rector');
    s.p.lib = [mine('crusade'), ...s.p.lib];
    s = answer(answer(s, 'yes'), 'p-crusade');
    expect([ids(s.p.bf), ids(s.p.exile)]).toEqual([['p-crusade'], ['p-academy_rector']]);
  });
});

describe('Urza block: blue', () => {
  it('lets each player cast one spell a turn with Arcane Laboratory', () => {
    const s = casts(table(['arcane_laboratory'], { hand: ['grizzly_bears', 'gray_ogre'] }), 'p-grizzly_bears');
    expect(cast(s, 'p-gray_ogre').stack).toEqual([]);
  });

  it('keeps blockers off the Beebles and blockers\' damage off Fog Bank', () => {
    const s = table(['bouncing_beebles', 'o-sol_ring', 'o-grizzly_bears']);
    expect(canBlockDuel(find(s, 'o-grizzly_bears'), find(s, 'p-bouncing_beebles'), s.o.bf, s)).toBe(false);
    const fight = advanceTo(table(['o-fog_bank', 'craw_wurm'], { phase: 'COMBAT_AFTER_BLOCKERS', fights: [['p-craw_wurm', 'o-fog_bank']] }), 'MAIN_2');
    expect([find(fight, 'o-fog_bank')?.damage, find(fight, 'p-craw_wurm').damage]).toEqual([0, 0]);
  });

  it('prevents damage with Energy Field until a card goes to the graveyard', () => {
    let s = at({ p: [mine('energy_field')], o: [theirs('prodigal_sorcerer')], hand: ['lightning_bolt'] });
    s = use(s, 'o-prodigal_sorcerer', 'p', {}, 'o');
    expect([s.p.life, ids(s.p.bf)]).toEqual([20, ['p-energy_field']]);
    expect(ids(casts(s, 'p-lightning_bolt', 'o').p.bf)).toEqual([]);
  });

  it('moves permanents between players and hands', () => {
    let s = play(['sol_ring'], 'donate', 'o');
    s = s.pendingChoice ? answer(s, 'p-sol_ring') : s;
    expect(ids(s.o.bf)).toEqual(['p-sol_ring']);
    const drake = answer(play(['o-craw_wurm'], 'gilded_drake'), 'o-craw_wurm');
    expect([ids(drake.p.bf), ids(drake.o.bf)]).toEqual([['o-craw_wurm'], ['p-gilded_drake']]);
  });

  it('puts an Aura from the hand or a graveyard on the creature that asks for it', () => {
    const s = answer(casts(at({ hand: ['academy_researchers', 'holy_strength'] }), 'p-academy_researchers'), 'p-holy_strength');
    expect(size(s, 'p-academy_researchers')).toEqual([3, 4]);
    const back = answer(casts(at({ hand: ['iridescent_drake'], oGy: [theirs('holy_strength')] }), 'p-iridescent_drake'), 'o-holy_strength');
    expect(size(back, 'p-iridescent_drake')).toEqual([3, 4]);
  });

  it('skips a draw step, and keeps nonbasic lands tapped', () => {
    const s = play(['back_to_basics'], 'fatigue', 'o');
    s.o.bf.push(theirs('taiga', { tapped: true }), theirs('forest', { tapped: true }));
    const next = advanceTo(advanceTo(s, 'CLEANUP'), 'MAIN_1');
    expect([next.o.hand.length, find(next, 'o-taiga').tapped, find(next, 'o-forest').tapped]).toEqual([0, true, false]);
  });

  it('charges {2} for each other enchantment with Aura Flux', () => {
    let s = table(['aura_flux', 'o-crusade']);
    s = advanceTo(s, 'CLEANUP');
    s = advanceTo(s, 'UPKEEP');
    s = resolve(s);
    expect(s.pendingChoice?.kind).toBe('keepOrSacrifice');
    expect(ids(answer(s, 'NO').o.bf)).toEqual([]);
  });

  it('pays Tinker\'s artifact and gets another one', () => {
    let s = table(['sol_ring'], { hand: ['tinker'] });
    s.p.lib = [mine('black_lotus'), ...s.p.lib];
    s = casts(s, 'p-tinker', null, { additionalCostIid: 'p-sol_ring' });
    expect(ids(answer(s, 'p-black_lotus').p.bf)).toEqual(['p-black_lotus']);
  });

  it('has the AI give up an artifact for Tinker', () => {
    const s = table(['o-sol_ring']);
    Object.assign(s, { active: 'o' });
    s.o.hand = [theirs('tinker')];
    s.o.lib = [theirs('colossus_of_sardia'), ...s.o.lib];
    s.o.bf.push(...[1, 2, 3].map(n => ({ ...theirs('mox_sapphire'), iid: 'o-mox' + n })));
    const cast = aiDecide(s).reduce((ns, action) => go(ns, action), s);
    expect(ids(cast.o.gy)).toContain('o-mox1');
    expect(ids(answer(cast, 'o-colossus_of_sardia').o.bf)).toContain('o-colossus_of_sardia');
  });

  it('taps everything of one kind with Turnabout, and returns a creature of each player with Curfew', () => {
    const s = answer(play(['o-grizzly_bears', 'o-forest'], 'turnabout', 'o'), 'tap:creatures');
    expect([find(s, 'o-grizzly_bears').tapped, find(s, 'o-forest').tapped]).toEqual([true, false]);
    const home = answer(answer(play(['gray_ogre', 'o-grizzly_bears'], 'curfew'), 'p-gray_ogre'), 'o-grizzly_bears');
    expect([ids(home.p.bf), ids(home.o.bf)]).toEqual([[], []]);
  });
});
