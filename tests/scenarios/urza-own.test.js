/**
 * @module-tag engine
 */
// Urza's block, the cards with a rule of their own (docs/URZA_PLAN.md step 4). One test for each rule.

import { aiDecide } from '../../src/engine/AI.js';
import { chooseOption } from '../../src/engine/aiCards.js';
import { describe, expect, it } from 'vitest';
import { canBlockDuel, getPow, getTou, hasKw, isCre } from '../../src/engine/DuelCore.js';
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

describe('Urza block: black', () => {
  it('sacrifices the Apprentice to bring a creature back with haste for a turn', () => {
    let s = at({ p: [mine('apprentice_necromancer')], pGy: [mine('craw_wurm')] });
    s = use(s, 'p-apprentice_necromancer', 'p-craw_wurm');
    expect(hasKw(find(s, 'p-craw_wurm'), 'HASTE', s)).toBe(true);
    expect(ids(advanceTo(s, 'CLEANUP').p.gy)).toContain('p-craw_wurm');
  });

  it('lends a creature to Diabolic Servitude until it dies or the enchantment leaves', () => {
    const back = () => casts(table([], { hand: ['diabolic_servitude'], pGy: [mine('grizzly_bears')] }), 'p-diabolic_servitude');
    expect(ids(back().p.bf).sort()).toEqual(['p-diabolic_servitude', 'p-grizzly_bears']);
    const dies = casts({ ...back(), p: { ...back().p, hand: [mine('lightning_bolt')] } }, 'p-lightning_bolt', 'p-grizzly_bears');
    expect([ids(dies.p.exile), ids(dies.p.hand)]).toEqual([['p-grizzly_bears'], ['p-diabolic_servitude']]);
    const gone = casts({ ...back(), p: { ...back().p, hand: [mine('disenchant')] } }, 'p-disenchant', 'p-diabolic_servitude');
    expect(ids(gone.p.exile)).toEqual(['p-grizzly_bears']);
  });

  it('exiles Body Snatcher without a creature card to discard, and gets one back when it dies', () => {
    expect(ids(play([], 'body_snatcher').p.exile)).toEqual(['p-body_snatcher']);
    let s = casts(at({ hand: ['body_snatcher', 'craw_wurm'] }), 'p-body_snatcher');
    s = answer(s, 'p-craw_wurm');
    s = casts({ ...s, p: { ...s.p, hand: [mine('lightning_bolt')] } }, 'p-lightning_bolt', 'p-body_snatcher');
    s = answer(s, 'p-craw_wurm');
    expect([ids(s.p.bf), ids(s.p.exile)]).toEqual([['p-craw_wurm'], ['p-body_snatcher']]);
  });

  it('shrinks the chosen creature type with Engineered Plague', () => {
    const s = answer(play(['o-grizzly_bears', 'o-gray_ogre'], 'engineered_plague'), 'Bear');
    expect([size(s, 'o-grizzly_bears'), size(s, 'o-gray_ogre')]).toEqual([[1, 1], [2, 2]]);
  });

  it('turns all lands to black with Contamination, which wants a creature every upkeep', () => {
    let s = table(['contamination', 'forest']);
    s = go({ ...s, p: { ...s.p, mana: {} } }, { type: 'TAP_LAND', who: 'p', iid: 'p-forest', mana: 'G' });
    expect([s.p.mana.B, s.p.mana.G ?? 0]).toEqual([1, 0]);
    const next = resolve(advanceTo(advanceTo(table(['contamination']), 'CLEANUP'), 'UPKEEP'));
    expect(ids(advanceTo(advanceTo(next, 'CLEANUP'), 'UPKEEP').p.bf)).toEqual([]);
  });

  it('brings creatures back for both players with Exhume and for the caster with Victimize', () => {
    const s = casts(at({ hand: ['exhume'], pGy: [mine('craw_wurm')], oGy: [theirs('gray_ogre')] }), 'p-exhume');
    const both = answer(answer(s, 'p-craw_wurm'), 'o-gray_ogre');
    expect([ids(both.p.bf), ids(both.o.bf)]).toEqual([['p-craw_wurm'], ['o-gray_ogre']]);
    const v = casts(table(['grizzly_bears'], { hand: ['victimize'], pGy: [mine('craw_wurm'), mine('gray_ogre')] }), 'p-victimize', 'p-craw_wurm', { tgt2: 'p-gray_ogre' });
    expect(ids(answer(v, 'p-grizzly_bears').p.bf).sort()).toEqual(['p-craw_wurm', 'p-gray_ogre']);
  });

  it('empties both hands and returns cards with Ill-Gotten Gains', () => {
    let s = casts(at({ hand: ['ill_gotten_gains', 'craw_wurm'], oHand: ['gray_ogre'] }), 'p-ill_gotten_gains');
    s = answer(answer(s, 'p-craw_wurm'), 'o-gray_ogre');
    expect([ids(s.p.hand), ids(s.o.hand), ids(s.p.exile)]).toEqual([['p-craw_wurm'], ['o-gray_ogre'], ['p-ill_gotten_gains']]);
  });

  it('answers damage: Flesh Reaver, No Mercy, Phyrexian Negator and Treacherous Link', () => {
    const ping = (cards, tgt) => use(table([...cards, 'o-prodigal_sorcerer']), 'o-prodigal_sorcerer', tgt, {}, 'o');
    const hit = ping(['phyrexian_negator', 'forest'], 'p-phyrexian_negator');
    expect(hit.pendingChoice?.kind).toBe('forfeit');
    expect(ids(answer(hit, 'p-forest').p.bf)).toEqual(['p-phyrexian_negator']);
    expect(ids(ping(['no_mercy'], 'p').o.bf)).toEqual([]);
    const linked = casts({ ...table(['grizzly_bears'], { hand: ['treacherous_link'] }) }, 'p-treacherous_link', 'p-grizzly_bears');
    const pinged = use({ ...linked, o: { ...linked.o, bf: [theirs('prodigal_sorcerer')] } }, 'o-prodigal_sorcerer', 'p-grizzly_bears', {}, 'o');
    expect([pinged.p.life, find(pinged, 'p-grizzly_bears').damage]).toEqual([19, 0]);
    const reaver = advanceTo(table(['flesh_reaver'], { phase: 'COMBAT_AFTER_BLOCKERS', fights: [['p-flesh_reaver']] }), 'MAIN_2');
    expect([reaver.o.life, reaver.p.life]).toEqual([16, 16]);
  });

  it('makes players pay for what they do: Oppression, Tainted Aether, Carnival of Souls and the Edict', () => {
    const s = casts(table(['oppression'], { hand: ['grizzly_bears', 'gray_ogre'] }), 'p-grizzly_bears');
    expect([s.p.hand.length, s.pendingChoice?.kind ?? null]).toEqual([0, null]);
    const t = play(['forest', 'tainted_aether', 'carnival_of_souls'], 'grizzly_bears');
    expect([t.p.life, t.pendingChoice?.kind]).toEqual([19, 'taint']);
    expect(ids(answer(t, 'p-forest').p.bf)).not.toContain('p-forest');
    const w = casts(table(['o-yawgmoths_edict'], { hand: ['white_knight'] }), 'p-white_knight');
    expect([w.p.life, w.o.life]).toEqual([19, 21]);
  });

  it('exiles what goes to a graveyard under Planar Void, and brings back what died with No Rest', () => {
    const s = casts(table(['planar_void', 'o-grizzly_bears'], { hand: ['lightning_bolt'] }), 'p-lightning_bolt', 'o-grizzly_bears');
    expect([ids(s.o.exile), s.p.gy.length]).toEqual([['o-grizzly_bears'], 0]);
    let r = casts(table(['no_rest_for_the_wicked', 'grizzly_bears'], { hand: ['lightning_bolt'] }), 'p-lightning_bolt', 'p-grizzly_bears');
    r = use(r, 'p-no_rest_for_the_wicked', null, { abilityId: 'no_rest_for_the_wicked_return' });
    expect(ids(r.p.hand)).toEqual(['p-grizzly_bears']);
  });

  it('has its other abilities: Carrion Beetles, Phyrexian Reclamation and a Swamp tapped under Bubbling Muck', () => {
    let s = at({ p: [mine('carrion_beetles'), mine('phyrexian_reclamation'), mine('swamp')], hand: ['bubbling_muck'], pGy: [mine('craw_wurm')], oGy: [theirs('gray_ogre')] });
    s = answer(use(s, 'p-carrion_beetles', 'o'), 'o-gray_ogre');
    expect(ids(s.o.exile)).toEqual(['o-gray_ogre']);
    s = use(s, 'p-phyrexian_reclamation', 'p-craw_wurm');
    expect([s.p.life, ids(s.p.hand)]).toEqual([18, ['p-bubbling_muck', 'p-craw_wurm']]);
    s = casts(s, 'p-bubbling_muck');
    expect(go({ ...s, p: { ...s.p, mana: {} } }, { type: 'TAP_LAND', who: 'p', iid: 'p-swamp' }).p.mana.B).toBe(2);
  });

  it('takes only a creature card with Ostracize', () => {
    const s = casts(at({ hand: ['ostracize'], oHand: ['lightning_bolt', 'gray_ogre'] }), 'p-ostracize', 'o');
    expect(s.pendingChoice.options.map(o => o.id)).toEqual(['o-gray_ogre']);
  });

  it('has the AI answer what black asks', () => {
    const s = casts(at({ hand: ['exhume'], oGy: [theirs('gray_ogre'), theirs('craw_wurm')] }), 'p-exhume');
    expect(chooseOption(s.pendingChoice, s)).toBe('o-craw_wurm');
  });
});
