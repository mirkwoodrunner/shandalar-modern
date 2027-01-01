/**
 * @module-tag engine
 */
// Tempest, Stronghold and Exodus (docs/TEMPEST_PLAN.md): the cards that are only data.
// One row for each kind of ability, and for each rule that came with them. Keywords have their own tests.

import { describe, expect, it, vi } from 'vitest';
import { planPayment } from '../../src/session/mana.js';
import { blocksOf, applyCostTax, attackBan, canBlockDuel, getPow, getTou, landColors, maxHandSize } from '../../src/engine/DuelCore.js';
import { forcedBlocks } from '../../src/engine/core/turn.js';
import { computeCharacteristics } from '../../src/engine/layers.js';
import { aiDecide } from '../../src/engine/AI.js';
import { castExtras, chooseOption, permanentTargets, planAbility, spellTargets } from '../../src/engine/aiCards.js';
import { CARD_DB_TEMPEST } from '../../src/data/cardsTempest.js';
import { PHASE } from '../../src/engine/phases.js';
import { unsupportedCards } from '../../src/session/cardSupport.js';
import { isArt } from '../../src/engine/core/cardTypes.js';
import { advanceTo, answer, at, cast, casts, find, go, ids, many, mine, put, resolve, theirs, use } from './_table.js';

const size = (s, iid) => [getPow(find(s, iid), s), getTou(find(s, iid), s)];
const words = (s, iid) => computeCharacteristics(find(s, iid), s).keywords;
/** A table with these cards. An id that starts with "o-" is the opponent's. */
const table = (cards, { stack = [], ...more } = {}) => ({ ...at({ p: cards.filter(id => !id.startsWith('o-')).map(id => mine(id)), o: cards.filter(id => id.startsWith('o-')).map(id => theirs(id.slice(2))), ...more }), stack });

describe('Tempest cards', () => {
  it('can all be played in the Godot duel', () => {
    expect(unsupportedCards(CARD_DB_TEMPEST, true)).toEqual([]);
  });

  it.each([
    ['angelic_blessing', ['grizzly_bears'], 'p-grizzly_bears', s => [size(s, 'p-grizzly_bears'), words(s, 'p-grizzly_bears')], [[5, 5], ['FLYING']]],
    ['leap', ['grizzly_bears'], 'p-grizzly_bears', s => [words(s, 'p-grizzly_bears'), s.p.hand.length], [['FLYING'], 1]],
    ['natural_spring', [], 'o', s => [s.p.life, s.o.life], [20, 28]],
    ['perish', ['grizzly_bears', 'o-craw_wurm', 'o-hill_giant'], null, s => [...ids(s.p.bf), ...ids(s.o.bf)], ['o-hill_giant']],
    ['rain_of_tears', ['o-forest'], 'o-forest', s => s.o.bf.length, 0],
    ['shock', [], 'o', s => s.o.life, 18],
    ['time_warp', [], 'o', s => [s.p.extraTurns, s.o.extraTurns], [0, 1]],
    ['verdigris', ['o-sol_ring'], 'o-sol_ring', s => s.o.bf.length, 0],
    ['staunch_defenders', [], null, s => s.p.life, 24],
    ['wall_of_blossoms', [], null, s => s.p.hand.length, 1],
    ['pacifism', ['o-hill_giant', 'grizzly_bears'], 'o-hill_giant', s => canBlockDuel(find(s, 'o-hill_giant'), find(s, 'p-grizzly_bears'), s.o.bf, s), false],
    ['dread_of_night', ['pearled_unicorn', 'o-grizzly_bears'], null, s => [size(s, 'p-pearled_unicorn'), size(s, 'o-grizzly_bears')], [[1, 1], [2, 2]]],
    ['stronghold_taskmaster', ['scathe_zombies'], null, s => [size(s, 'p-scathe_zombies'), size(s, 'p-stronghold_taskmaster')], [[1, 1], [4, 3]]],
  ])('casts %s', (id, board, tgt, seen, expected) => {
    expect(seen(casts(table(board, { hand: [id] }), `p-${id}`, tgt))).toEqual(expected);
  });

  it.each([
    ['blood_pet', [], null, s => [s.p.mana.B, s.p.gy.length], [10, 1]],
    ['lotus_petal', [], null, s => [s.p.mana.U, s.p.gy.length], [10, 1], { chosenColor: 'U' }],
    ['skyshroud_elf', [], null, s => [s.p.mana.W, s.p.mana.C], [10, 8], { abilityId: 'skyshroud_elf_filter', chosenColor: 'W' }],
    ['darkling_stalker', [], null, s => size(s, 'p-darkling_stalker'), [2, 2], { abilityId: 'darkling_stalker_pump' }],
    ['fevered_convulsions', ['o-hill_giant'], 'o-hill_giant', s => size(s, 'o-hill_giant'), [2, 2]],
    ['fireslinger', [], 'o', s => [s.p.life, s.o.life], [19, 19]],
    ['flowstone_hellion', [], null, s => size(s, 'p-flowstone_hellion'), [4, 2]],
    ['giant_crab', [], null, s => words(s, 'p-giant_crab'), ['SHROUD']],
    ['master_decoy', ['o-hill_giant'], 'o-hill_giant', s => find(s, 'o-hill_giant').tapped, true],
    ['orim_samite_healer', [], 'p', s => s.p.damageShield, 3],
    ['puppet_strings', ['o-hill_giant'], 'o-hill_giant', s => find(s, 'o-hill_giant').tapped, true],
    ['shield_mate', ['grizzly_bears'], 'p-grizzly_bears', s => size(s, 'p-grizzly_bears'), [2, 6]],
    ['storm_front', ['o-air_elemental'], 'o-air_elemental', s => find(s, 'o-air_elemental').tapped, true],
    ['storm_front', ['o-hill_giant'], 'o-hill_giant', s => find(s, 'o-hill_giant').tapped, false],
    ['sword_of_the_chosen', ['mirri_cat_warrior'], 'p-mirri_cat_warrior', s => size(s, 'p-mirri_cat_warrior'), [4, 5]],
    ['treasure_trove', [], null, s => s.p.hand.length, 1],
  ])('uses %s with %j', (id, board, tgt, seen, expected, more = {}) => {
    expect(seen(use(table([id, ...board]), `p-${id}`, tgt, more))).toEqual(expected);
  });

  it('keeps the once-a-turn limit of Rootwalla', () => {
    const once = use(table(['rootwalla']), 'p-rootwalla');
    expect([size(once, 'p-rootwalla'), size(use(once, 'p-rootwalla'), 'p-rootwalla')]).toEqual([[4, 4], [4, 4]]);
  });

  it('gives +1/-1 to what Flowstone Blade is on', () => {
    const worn = casts(table(['hill_giant'], { hand: ['flowstone_blade'] }), 'p-flowstone_blade', 'p-hill_giant');
    expect(size(use(worn, 'p-flowstone_blade', null, { abilityId: 'flowstone_blade_pump' }), 'p-hill_giant')).toEqual([4, 2]);
  });

  it('makes two mana with Ancient Tomb for 2 damage, and two more with Overgrowth', () => {
    const tapped = go(table(['ancient_tomb'], { mana: 0 }), { type: 'TAP_LAND', who: 'p', iid: 'p-ancient_tomb', mana: 'C' });
    expect([tapped.p.mana.C, tapped.p.life, tapped.manaTapSnapshot]).toEqual([2, 18, null]);
    const grown = casts(table(['forest'], { hand: ['overgrowth'] }), 'p-overgrowth', 'p-forest');
    const { G } = grown.p.mana;
    expect(go(grown, { type: 'TAP_LAND', who: 'p', iid: 'p-forest', mana: 'G' }).p.mana.G).toBe(G + 3);
    // Paying for {2} with two Islands costs no life.
    const choice = lands => planPayment(table(['ancient_tomb', ...lands], { mana: 0 }), '2').map(t => t.iid);
    expect([choice([]), choice(['island', 'swamp']).sort()]).toEqual([['p-ancient_tomb'], ['p-island', 'p-swamp']]);
  });

  it('counters and then draws with Dismiss, and counters with Ertai', () => {
    const spell = { id: 's', caster: 'o', card: theirs('hill_giant'), targets: [], xVal: 0 };
    const dismissed = go(table([], { hand: ['dismiss'], stack: [spell] }), { type: 'CAST_SPELL', who: 'p', iid: 'p-dismiss', tgt: 's' }, { type: 'RESOLVE_STACK' });
    expect([dismissed.stack, ids(dismissed.o.gy), dismissed.p.hand.length]).toEqual([[], ['o-hill_giant'], 1]);
    const ertai = go(table(['ertai_wizard_adept'], { stack: [spell] }), { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'p-ertai_wizard_adept', tgt: 's' }, { type: 'RESOLVE_STACK' });
    expect(ids(ertai.o.gy)).toEqual(['o-hill_giant']);
  });

  it('asks the player which card to discard, and only as a sorcery', () => {
    const board = (who, more) => at({ [who]: [who === 'p' ? mine('cat_burglar') : theirs('cat_burglar')], hand: ['shock', 'leap'], oHand: ['shock'], ...more });
    const burgle = (s, who, tgt) => use(s, `${who}-cat_burglar`, tgt, { abilityId: 'cat_burglar_discard' }, who);
    expect(burgle(board('p'), 'p', 'o').o.hand).toEqual([]);
    expect(burgle(board('p', { active: 'o' }), 'p', 'o').o.hand).toHaveLength(1);
    expect(burgle(board('o', { active: 'o' }), 'o', 'p').pendingCleanupDiscard).toMatchObject({ controller: 'p', count: 1 });
  });

  it('keeps Craven Giant from blocking', () => {
    const s = table(['craven_giant', 'o-grizzly_bears']);
    expect(canBlockDuel(find(s, 'p-craven_giant'), find(s, 'o-grizzly_bears'), s.p.bf, s)).toBe(false);
  });

  it('takes a land from Exalted Dragon\'s controller when it attacks, a tapped one first', () => {
    const attack = lands => go({ ...at({ p: [mine('exalted_dragon'), ...lands] }), phase: PHASE.COMBAT_ATTACKERS }, { type: 'DECLARE_ATTACKER', iid: 'p-exalted_dragon' });
    const s = attack([mine('plains'), mine('island', { tapped: true })]);
    expect([s.attackers, ids(s.p.gy)]).toEqual([['p-exalted_dragon'], ['p-island']]);
    expect(attack([]).attackers).toEqual([]);
  });

  it('keeps strong creatures tapped with Marble Titan', () => {
    const s = advanceTo(table(['marble_titan', 'o-hill_giant', 'o-grizzly_bears'], { phase: PHASE.END, o: ['hill_giant', 'grizzly_bears'].map(id => theirs(id, { tapped: true })) }), PHASE.MAIN_1);
    expect(s.o.bf.map(c => c.tapped)).toEqual([true, false]);
  });

  it('triggers for others that enter, red spells, small hands and attacks', () => {
    expect(casts(table(['soul_warden'], { hand: ['grizzly_bears'] }), 'p-grizzly_bears').p.life).toBe(21);
    expect(casts(table([], { hand: ['soul_warden'] }), 'p-soul_warden').p.life).toBe(20);
    const warmed = id => resolve(go(at({ p: [mine('warmth')], oHand: [id], active: 'o' }), { type: 'CAST_SPELL', who: 'o', iid: `o-${id}`, tgt: 'p' }));
    expect([warmed('shock').p.life, warmed('natural_spring').p.life]).toEqual([20, 28]);
    const upkeep = hand => advanceTo(at({ p: [mine('scalding_tongs')], hand, active: 'o', phase: PHASE.END }), PHASE.DRAW).o.life;
    expect([upkeep([]), upkeep(['shock', 'leap', 'boil', 'perish'])]).toEqual([19, 20]);
  });

  it('destroys what Lowland Basilisk has hurt at end of combat', () => {
    const s = at({ p: [mine('lowland_basilisk')], o: [theirs('craw_wurm')], phase: PHASE.COMBAT_AFTER_BLOCKERS, fights: [['p-lowland_basilisk', 'o-craw_wurm']] });
    expect(ids(advanceTo(s, PHASE.MAIN_2).o.gy)).toEqual(['o-craw_wurm']);
  });

  it('has the AI use them', () => {
    const their = (cards, more = {}) => table(cards.map(id => `o-${id}`), more);
    const plan = s => { const a = planAbility(s); return a && [a.sourceId, a.targets?.[0] ?? null]; };
    const aimed = (iid, by = 'terror') => ({ stack: [{ id: 's', caster: 'p', card: mine(by), targets: [iid], xVal: 0 }] });
    expect(plan(their(['giant_crab'], aimed('o-giant_crab')))).toEqual(['o-giant_crab', null]);
    expect(plan(their(['ertai_wizard_adept'], aimed('o-ertai_wizard_adept')))).toEqual(['o-ertai_wizard_adept', 's']);
    expect(plan(their(['master_decoy'], { p: [mine('craw_wurm')], phase: PHASE.UPKEEP }))).toEqual(['o-master_decoy', 'p-craw_wurm']);
    expect(plan(their(['storm_front'], { p: [mine('craw_wurm')], phase: PHASE.UPKEEP }))).toBeNull();
    expect(plan(their(['fevered_convulsions'], { p: [mine('merfolk_of_the_pearl_trident'), mine('craw_wurm')] }))).toEqual(['o-fevered_convulsions', 'p-merfolk_of_the_pearl_trident']);
    expect(plan(their(['cat_burglar'], { active: 'o', hand: ['shock'] }))).toEqual(['o-cat_burglar', 'p']);

    const targets = (id, more) => spellTargets(theirs(id), at({ active: 'o', ...more }));
    expect(targets('perish', { p: [mine('craw_wurm')], o: [theirs('hill_giant')] })).toEqual([]);
    expect(targets('perish', { p: [mine('hill_giant')], o: [theirs('craw_wurm')] })).toBeNull();
    expect([targets('time_warp', {}), targets('natural_spring', {}), targets('natural_spring', { oLife: 6 })]).toEqual([['o'], null, ['o']]);
    expect(targets('angelic_blessing', { p: [mine('craw_wurm')], o: [theirs('hill_giant')] })).toEqual(['o-hill_giant']);
    expect(targets('leap', { active: 'p', phase: PHASE.END, o: [theirs('hill_giant')] })).toEqual(['o-hill_giant']);
  });

  it('has the AI put its Auras on the right side, and keep Ancient Tomb for last', () => {
    const board = (id, lands) => at({ active: 'o', mana: 0, oHand: [id], p: [mine('craw_wurm')], o: [theirs('hill_giant'), ...lands.map((l, i) => theirs(l, { iid: `l${i}` }))] });
    const cast = (id, lands) => aiDecide(board(id, lands)).find(a => a.type === 'CAST_SPELL')?.tgt;
    expect([cast('pacifism', ['plains', 'plains']), cast('torment', ['swamp', 'swamp']), cast('heros_resolve', ['plains', 'plains'])]).toEqual(['p-craw_wurm', 'p-craw_wurm', 'o-hill_giant']);
    const taps = aiDecide(board('pacifism', ['ancient_tomb', 'plains', 'plains'])).filter(a => a.type === 'TAP_LAND').map(a => a.iid);
    expect(taps).toEqual(['l1', 'l2']);
  });
});

describe('Tempest spells with a script', () => {
  const board = s => [...ids(s.p.bf), ...ids(s.o.bf)];
  it.each([
    ['aftershock', ['o-sol_ring'], 'o-sol_ring', s => [s.o.bf.length, s.p.life], [0, 17]],
    ['bandage', [], 'p', s => [s.p.damageShield, s.p.hand.length], [1, 1]],
    ['crossbow_ambush', ['hill_giant', 'o-hill_giant'], null, s => [words(s, 'p-hill_giant'), words(s, 'o-hill_giant')], [['REACH'], []]],
    ['diabolic_edict', ['o-hill_giant'], 'o', board, []],
    ['evacuation', ['hill_giant', 'o-hill_giant', 'o-sol_ring'], null, s => [board(s), s.p.hand.length, s.o.hand.length], [['o-sol_ring'], 1, 1]],
    ['mob_justice', ['hill_giant', 'grizzly_bears', 'o-hill_giant'], 'o', s => s.o.life, 18],
    ['nausea', ['fireslinger', 'o-hill_giant'], null, s => [board(s), size(s, 'o-hill_giant')], [['o-hill_giant'], [2, 2]]],
    ['overrun', ['hill_giant', 'o-hill_giant'], null, s => [size(s, 'p-hill_giant'), words(s, 'p-hill_giant'), size(s, 'o-hill_giant')], [[6, 6], ['TRAMPLE'], [3, 3]]],
    ['price_of_progress', ['forest', 'ancient_tomb', 'o-ancient_tomb', 'o-maze_of_ith'], null, s => [s.p.life, s.o.life], [18, 16]],
    ['ruination', ['forest', 'ancient_tomb', 'o-maze_of_ith'], null, board, ['p-forest']],
    ['scare_tactics', ['hill_giant', 'o-hill_giant'], null, s => [size(s, 'p-hill_giant'), size(s, 'o-hill_giant')], [[4, 3], [3, 3]]],
    ['serene_offering', ['o-crusade'], 'o-crusade', s => [board(s), s.p.life], [[], 22]],
    ['stun', ['hill_giant', 'o-hill_giant'], 'o-hill_giant', s => [canBlockDuel(find(s, 'o-hill_giant'), find(s, 'p-hill_giant'), s.o.bf, s), s.p.hand.length], [false, 1]],
    ['sudden_impact', [], 'o', s => s.o.life, 17, { oHand: ['shock', 'leap', 'boil'] }],
    ['theft_of_dreams', [], null, s => s.p.hand.length, 2, { o: ['hill_giant', 'craw_wurm'].map(id => theirs(id, { tapped: true })) }],
    ['time_ebb', ['o-hill_giant'], 'o-hill_giant', s => [board(s), s.o.lib[0].iid], [[], 'o-hill_giant']],
    ['twitch', ['o-sol_ring'], 'o-sol_ring', s => [find(s, 'o-sol_ring').tapped, s.p.hand.length], [true, 1]],
    ['death_stroke', [], 'o-hill_giant', board, [], { o: [theirs('hill_giant', { tapped: true })] }],
    ['reanimate', [], 'o-craw_wurm', s => [ids(s.p.bf), s.p.life], [['o-craw_wurm'], 14], { oGy: [theirs('craw_wurm')] }],
    ['reclaim', [], 'p-craw_wurm', s => s.p.lib[0].iid, 'p-craw_wurm', { pGy: [mine('craw_wurm')] }],
  ])('casts %s', (id, cards, tgt, seen, expected, more = {}) => {
    expect(seen(casts(table(cards, { hand: [id], ...more }), `p-${id}`, tgt))).toEqual(expected);
  });

  const cast = (s, id, tgt, more = {}) => resolve(go(s, { type: 'CAST_SPELL', who: 'p', iid: `p-${id}`, tgt, ...more }));

  it('gives up a creature, a land or a card as a cost', () => {
    const flung = cast(table(['craw_wurm'], { hand: ['fling'] }), 'fling', 'o', { additionalCostIid: 'p-craw_wurm' });
    expect([flung.p.bf, flung.o.life]).toEqual([[], 14]);
    expect(cast(table([], { hand: ['fling'] }), 'fling', 'o').o.life).toBe(20);
    const burnt = cast(table(['hill_giant', 'grizzly_bears', 'o-hill_giant', 'o-craw_wurm'], { hand: ['spontaneous_combustion'] }), 'spontaneous_combustion', null, { additionalCostIid: 'p-hill_giant' });
    expect(board(burnt)).toEqual(['o-craw_wurm']);
    const burst = cast(table([], { hand: ['sonic_burst', 'leap'] }), 'sonic_burst', 'o');
    expect([burst.o.life, burst.p.hand, burst.p.gy.length]).toEqual([16, [], 2]);
    expect(cast(table([], { hand: ['sonic_burst'] }), 'sonic_burst', 'o').o.life).toBe(20);
  });

  it('finds basic lands with Harrow and Rampant Growth', () => {
    const stocked = s => ({ ...s, p: { ...s.p, lib: ['forest', 'island', 'shock'].map(id => mine(id)) } });
    let s = cast(stocked(table(['swamp'], { hand: ['harrow'] })), 'harrow', null, { additionalCostIid: 'p-swamp' });
    expect(s.pendingChoice.options.map(o => o.id)).toEqual(['p-forest', 'p-island', 'NONE']);
    s = answer(answer(s, 'p-forest'), 'p-island');
    expect([ids(s.p.bf).sort(), s.p.bf.some(c => c.tapped)]).toEqual([['p-forest', 'p-island'], false]);
    s = answer(cast(stocked(table([], { hand: ['rampant_growth'] })), 'rampant_growth', null), 'p-island');
    expect(s.p.bf.map(c => [c.iid, c.tapped])).toEqual([['p-island', true]]);
  });

  it('asks whoever has to choose', () => {
    let s = cast(table(['hill_giant', 'grizzly_bears'], { hand: ['diabolic_edict'] }), 'diabolic_edict', 'p');
    expect(board(answer(s, 'p-grizzly_bears'))).toEqual(['p-hill_giant']);
    s = cast(table([], { hand: ['coercion'], oHand: ['shock', 'leap'] }), 'coercion', null);
    expect([s.pendingChoice.controller, ids(answer(s, 'o-leap').o.hand)]).toEqual(['p', ['o-shock']]);
    expect(cast(table([], { hand: ['fugue'], oHand: ['shock', 'leap'] }), 'fugue', 'o').o.hand).toEqual([]);
    s = cast(table([], { hand: ['sift'] }), 'sift', null);
    expect(s.p.hand).toHaveLength(3);
    expect(s.pendingCleanupDiscard ?? s.pendingChoice).toMatchObject({ controller: 'p' });
  });

  it('takes several targets, and does what it can if one of them is gone', () => {
    const near = ['o-hill_giant', 'o-grizzly_bears', 'o-craw_wurm'];
    const surge = cast(table(near, { hand: ['tidal_surge'] }), 'tidal_surge', near[0], { moreTgts: near.slice(1) });
    expect(surge.o.bf.map(c => c.tapped)).toEqual([true, true, true]);
    const spite = go(table(near, { hand: ['reckless_spite'] }), { type: 'CAST_SPELL', who: 'p', iid: 'p-reckless_spite', tgt: near[0], moreTgts: [near[1]] });
    expect([board(resolve(spite)), resolve(spite).p.life]).toEqual([['o-craw_wurm'], 15]);
    const late = resolve({ ...spite, o: { ...spite.o, bf: spite.o.bf.filter(c => c.iid !== near[0]) } });
    expect([board(late), late.p.life]).toEqual([['o-craw_wurm'], 15]);
  });

  it('works in combat, and past regeneration', () => {
    const fight = { phase: PHASE.COMBAT_AFTER_BLOCKERS, active: 'o', p: [mine('grizzly_bears')], o: [theirs('hill_giant')], fights: [['o-hill_giant', 'p-grizzly_bears']] };
    expect(board(casts(at({ ...fight, hand: ['smite'] }), 'p-smite', 'o-hill_giant'))).toEqual(['p-grizzly_bears']);
    expect(size(casts(at({ ...fight, hand: ['gallantry'] }), 'p-gallantry', 'p-grizzly_bears'), 'p-grizzly_bears')).toEqual([6, 6]);
    const winds = casts(at({ hand: ['winds_of_rath'], o: [theirs('hill_giant', { regenerating: true }), theirs('craw_wurm', { enchantments: [{ iid: 'x', name: 'Leap', mod: {}, controller: 'o' }] })] }), 'p-winds_of_rath', null);
    expect(board(winds)).toEqual(['o-craw_wurm']);
  });

  it('counters with Mana Leak unless {3} is paid', () => {
    const spell = { id: 's', caster: 'o', card: theirs('hill_giant'), targets: [], xVal: 0 };
    const s = go(table([], { hand: ['mana_leak'], stack: [spell] }), { type: 'CAST_SPELL', who: 'p', iid: 'p-mana_leak', tgt: 's' }, { type: 'RESOLVE_STACK' });
    expect(s.pendingConditionalCounter).toMatchObject({ cardName: 'Mana Leak', cost: 3, targetCaster: 'o' });
    expect(ids(go(s, { type: 'CONDITIONAL_COUNTER_CHOICE', paid: false }).o.gy)).toEqual(['o-hill_giant']);
  });

  it('has the AI cast them where they help', () => {
    const targets = (id, more) => spellTargets(theirs(id), at({ active: 'o', ...more }));
    const p = (...list) => list.map(c => mine(c)); const o = (...list) => list.map(c => theirs(c));
    expect(targets('aftershock', { p: p('craw_wurm', 'sol_ring') })).toEqual(['p-craw_wurm']);
    expect([targets('evacuation', { p: p('craw_wurm', 'air_elemental', 'hill_giant') }), targets('evacuation', { o: o('craw_wurm'), p: p('grizzly_bears') })]).toEqual([[], null]);
    expect([targets('nausea', { p: p('fireslinger', 'raging_goblin', 'soul_warden') }), targets('nausea', { o: o('fireslinger') })]).toEqual([[], null]);
    expect([targets('fling', { pLife: 6, o: o('craw_wurm') }), targets('fling', { o: o('craw_wurm') })]).toEqual([['p'], null]);
    // Ball Lightning is worth one attack, the Wurm of the other graveyard many.
    expect(targets('reanimate', { pGy: p('craw_wurm'), oGy: o('ball_lightning') })).toEqual(['p-craw_wurm']);
    expect([targets('reanimate', { pGy: p('craw_wurm'), oGy: o('grizzly_bears') }), targets('reanimate', { pGy: p('craw_wurm'), oLife: 5 })]).toEqual([['p-craw_wurm'], null]);
    expect(targets('reckless_spite', { p: p('craw_wurm', 'air_elemental', 'grizzly_bears') })?.sort()).toEqual(['p-air_elemental', 'p-craw_wurm']);
    expect([targets('price_of_progress', { pLife: 4, p: p('ancient_tomb', 'maze_of_ith') }), targets('price_of_progress', { p: p('forest') })]).toEqual([[], null]);
    expect([targets('diabolic_edict', { p: p('craw_wurm') }), targets('diabolic_edict', {})]).toEqual([['p'], null]);
    expect([targets('stun', { pLife: 6, p: p('hill_giant'), o: o('craw_wurm') }), targets('overrun', { pLife: 8, p: p('hill_giant'), o: o('craw_wurm', 'grizzly_bears') })]).toEqual([['p-hill_giant'], []]);
    const raid = foe => ({ active: 'p', phase: PHASE.COMBAT_AFTER_ATTACKERS, p: p(foe), o: o('craw_wurm'), fights: [[`p-${foe}`, null]] });
    expect([targets('crossbow_ambush', raid('air_elemental')), targets('crossbow_ambush', raid('hill_giant'))]).toEqual([[], null]);
    expect([targets('coercion', { hand: ['shock'] }), targets('coercion', {}), targets('sift', {})]).toEqual([[], null, []]);
  });
});

describe('Tempest abilities with a price', () => {
  const abilityOf = id => CARD_DB_TEMPEST.find(c => c.id === id).activatedAbilities.at(-1).id;
  /** Uses the last ability of the player's card `id`. */
  const activate = (s, id, tgt = null, more = {}) => use(s, `p-${id}`, tgt, { abilityId: abilityOf(id), ...more });
  const zones = s => [ids(s.p.hand), ids(s.p.gy)];

  it.each([
    ['altar_of_dementia', ['hill_giant'], 'o', { sacIid: 'p-hill_giant' }, s => [s.o.gy.length, ids(s.p.gy)], [3, ['p-hill_giant']]],
    ['amok', ['hill_giant'], 'p-hill_giant', {}, s => [size(s, 'p-hill_giant'), ids(s.p.gy)], [[4, 4], ['p-shock']]],
    ['auratog', ['warmth'], null, { sacIid: 'p-warmth' }, s => size(s, 'p-auratog'), [3, 4]],
    ['canyon_drake', [], null, {}, s => size(s, 'p-canyon_drake'), [3, 2]],
    ['ephemeron', [], null, { sacIid: 'p-shock' }, zones, [['p-ephemeron'], ['p-shock']]],
    ['gerrards_battle_cry', ['hill_giant', 'o-hill_giant'], null, {}, s => [size(s, 'p-hill_giant'), size(s, 'o-hill_giant')], [[4, 4], [3, 3]]],
    ['goblin_bombardment', ['hill_giant'], 'o', { sacIid: 'p-hill_giant' }, s => s.o.life, 19],
    ['heartwood_giant', ['forest'], 'o', { sacIid: 'p-forest' }, s => [s.o.life, ids(s.p.gy)], [18, ['p-forest']]],
    ['mage_il_vec', [], 'o', {}, s => [s.o.life, ...zones(s)], [19, [], ['p-shock']]],
    ['marsh_lurker', ['swamp'], null, { sacIid: 'p-swamp' }, s => words(s, 'p-marsh_lurker'), ['FEAR']],
    ['medicine_bag', ['hill_giant'], 'p-hill_giant', { sacIid: 'p-shock' }, s => find(s, 'p-hill_giant').regenerating, true],
    ['mind_over_matter', ['o-forest'], 'o-forest', { sacIid: 'p-shock' }, s => find(s, 'o-forest').tapped, true],
    ['mogg_raider', ['hill_giant'], 'p-hill_giant', { sacIid: 'p-mogg_raider' }, s => size(s, 'p-hill_giant'), [4, 4]],
    ['mogg_raider', ['hill_giant'], 'p-hill_giant', { sacIid: 'p-hill_giant' }, s => size(s, 'p-hill_giant'), [3, 3]],
    ['morgue_thrull', [], null, {}, s => s.p.gy.length, 4],
    ['opportunist', [], 'o-craw_wurm', {}, s => find(s, 'o-craw_wurm').damage, 2, { o: [theirs('craw_wurm', { damage: 1 })] }],
    ['patchwork_gnomes', [], null, { sacIid: 'p-shock' }, s => find(s, 'p-patchwork_gnomes').regenerating, true],
    ['peace_of_mind', [], null, { sacIid: 'p-shock' }, s => s.p.life, 23],
    ['pegasus_refuge', [], null, { sacIid: 'p-shock' }, s => s.p.bf.map(c => c.name), ['Pegasus Refuge', 'Pegasus']],
    ['rats_of_rath', ['forest', 'o-forest'], 'p-forest', {}, s => [s.p.bf.length, s.o.bf.length], [1, 1]],
    ['rats_of_rath', ['forest', 'o-forest'], 'o-forest', {}, s => [s.p.bf.length, s.o.bf.length], [2, 1]],
    ['rootwater_diver', [], 'p-sol_ring', {}, zones, [['p-shock', 'p-sol_ring'], ['p-rootwater_diver']], { pGy: [mine('sol_ring')] }],
    ['seismic_assault', [], 'o', { sacIid: 'p-shock' }, s => s.o.life, 20],
    ['seismic_assault', [], 'o', { sacIid: 'p-forest' }, s => s.o.life, 18, { hand: ['forest'] }],
    ['selenia_dark_angel', [], null, {}, s => [s.p.life, s.p.bf.length], [18, 0]],
    ['skyshaper', ['hill_giant', 'o-hill_giant'], null, {}, s => [words(s, 'p-hill_giant'), words(s, 'o-hill_giant')], [['FLYING'], []]],
    ['skyshroud_archer', ['o-air_elemental'], 'o-air_elemental', {}, s => size(s, 'o-air_elemental'), [3, 3]],
    ['souldrinker', [], null, {}, s => [s.p.life, size(s, 'p-souldrinker')], [17, [3, 3]]],
    ['stronghold_assassin', ['o-hill_giant'], 'o-hill_giant', { sacIid: 'p-stronghold_assassin' }, s => [s.p.bf.length, s.o.bf.length], [0, 0]],
    ['tooth_and_claw', ['hill_giant', 'grizzly_bears'], null, { sacIid: 'p-hill_giant', sacIid2: 'p-grizzly_bears' }, s => s.p.bf.map(c => c.name), ['Tooth and Claw', 'Carnivore']],
    ['tooth_and_claw', ['hill_giant'], null, { sacIid: 'p-hill_giant', sacIid2: 'p-hill_giant' }, s => s.p.bf.length, 2],
    ['tortured_existence', [], 'p-craw_wurm', { sacIid: 'p-hill_giant' }, zones, [['p-craw_wurm'], ['p-hill_giant']], { hand: ['hill_giant'], pGy: [mine('craw_wurm')] }],
    ['vampire_hounds', [], null, { sacIid: 'p-shock' }, s => size(s, 'p-vampire_hounds'), [2, 2]],
    ['volraths_stronghold', [], 'p-craw_wurm', {}, s => s.p.lib[0].iid, 'p-craw_wurm', { pGy: [mine('craw_wurm')] }],
    ['wasteland', ['o-ancient_tomb', 'o-forest'], 'o-ancient_tomb', {}, s => [s.p.bf.length, ids(s.o.bf)], [0, ['o-forest']]],
    ['wayward_soul', [], null, {}, s => [s.p.bf.length, s.p.lib[0].iid], [0, 'p-wayward_soul']],
  ])('uses %s with %j on %s', (id, cards, tgt, more, seen, expected, over = {}) => {
    expect(seen(activate(table([id, ...cards], { hand: ['shock'], ...over }), id, tgt, more))).toEqual(expected);
  });

  it('draws and then asks what to discard', () => {
    const s = activate(table(['merfolk_looter'], { hand: ['shock'] }), 'merfolk_looter');
    expect([s.p.hand.length, (s.pendingCleanupDiscard ?? s.pendingChoice)?.controller]).toEqual([2, 'p']);
    expect(activate(table(['fools_tome'], { hand: ['shock'] }), 'fools_tome').p.hand).toHaveLength(1);
    expect(activate(table(['fools_tome']), 'fools_tome').p.hand).toHaveLength(1);
  });

  it('makes a spell fail against shroud, before and after it is cast', () => {
    const s = table(['giant_crab'], { oHand: ['shock'] });
    const late = go(cast(s, 'o-shock', 'p-giant_crab', {}, 'o'), { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'p-giant_crab' });
    expect(find(resolve(late), 'p-giant_crab').damage).toBe(0);
    const early = cast(use(s, 'p-giant_crab'), 'o-shock', 'p-giant_crab', {}, 'o');
    expect([early.stack, ids(early.o.hand)]).toEqual([[], ['o-shock']]);
  });

  it('returns Auras to the hand, and holds a creature with Shackles', () => {
    const worn = casts(table(['o-hill_giant'], { hand: ['shackles'] }), 'p-shackles', 'o-hill_giant');
    expect(find(worn, 'o-hill_giant').tapped).toBe(false);
    const tapped = { ...worn, phase: PHASE.END, o: { ...worn.o, bf: worn.o.bf.map(c => ({ ...c, tapped: true })) } };
    const later = advanceTo(tapped, PHASE.MAIN_1);
    expect([later.active, find(later, 'o-hill_giant').tapped, later.pendingUpkeepChoice ?? null]).toEqual(['o', true, null]);
    const home = activate(worn, 'shackles');
    expect([ids(home.p.hand), find(home, 'o-hill_giant').enchantments]).toEqual([['p-shackles'], []]);
    const crowned = casts(table(['hill_giant'], { hand: ['crown_of_flames'] }), 'p-crown_of_flames', 'p-hill_giant');
    expect(size(use(crowned, 'p-crown_of_flames', null, { abilityId: 'crown_of_flames_pump' }), 'p-hill_giant')).toEqual([4, 3]);
  });

  it('counters a noncreature spell for the whole hand', () => {
    const stack = id => ({ hand: ['shock', 'forest'], stack: [{ id: 's', caster: 'o', card: theirs(id), targets: id === 'shock' ? ['p'] : [], xVal: 0 }] });
    const paid = activate(table(['null_brooch'], stack('shock')), 'null_brooch', 's');
    expect([paid.p.life, ids(paid.o.gy), paid.p.hand]).toEqual([20, ['o-shock'], []]);
    expect(ids(activate(table(['null_brooch'], stack('hill_giant')), 'null_brooch', 's').o.gy)).toEqual([]);
  });

  it('works on attackers and blockers in a fight', () => {
    const fight = (id, over = {}) => table([], { phase: PHASE.COMBAT_AFTER_BLOCKERS, p: [mine(id), mine('forest')], o: [theirs('hill_giant'), theirs('craw_wurm')], fights: [[`p-${id}`, 'o-hill_giant']], ...over });
    expect(ids(activate(fight('knight_of_dusk'), 'knight_of_dusk', 'o-hill_giant').o.bf)).toEqual(['o-craw_wurm']);
    expect(ids(activate(fight('knight_of_dusk'), 'knight_of_dusk', 'o-craw_wurm').o.bf)).toHaveLength(2);
    expect(find(activate(fight('flowstone_salamander'), 'flowstone_salamander', 'o-hill_giant'), 'o-hill_giant').damage).toBe(1);
    const raid = { active: 'o', fights: [['o-hill_giant', null]] };
    expect(size(activate(fight('elven_palisade', raid), 'elven_palisade', 'o-hill_giant', { sacIid: 'p-forest' }), 'o-hill_giant')).toEqual([0, 3]);
    expect(size(activate(table([], { phase: PHASE.COMBAT_AFTER_BLOCKERS, p: [mine('grizzly_bears'), mine('rabid_rats')], o: [theirs('hill_giant')], fights: [['p-grizzly_bears', 'o-hill_giant']] }), 'rabid_rats', 'o-hill_giant'), 'o-hill_giant')).toEqual([2, 2]);
  });

  it('has the AI use them where they help', () => {
    const plan = (cards, more = {}) => { const a = planAbility(table(cards, { active: 'o', ...more })); return a && [a.sourceId, a.targets?.[0] ?? null, a._extra?.sacIid ?? null]; };
    const terror = (iid, by = 'terror') => ({ active: 'p', stack: [{ id: 's', caster: 'p', card: mine(by), targets: [iid], xVal: 0 }] });
    const end = { active: 'p', phase: PHASE.END };
    expect(plan(['o-goblin_bombardment', 'o-hill_giant'], { pLife: 1 })).toEqual(['o-goblin_bombardment', 'p', 'o-hill_giant']);
    expect(plan(['o-goblin_bombardment', 'o-hill_giant'])).toBeNull();
    expect(plan(['o-goblin_bombardment', 'o-hill_giant', 'fireslinger'], terror('o-hill_giant'))).toEqual(['o-goblin_bombardment', 'p-fireslinger', 'o-hill_giant']);
    expect(plan(['o-selenia_dark_angel'], terror('o-selenia_dark_angel', 'swords_to_plowshares'))).toEqual(['o-selenia_dark_angel', null, null]);
    expect(plan(['o-selenia_dark_angel'])).toBeNull();
    expect(plan(['o-wayward_soul'], terror('o-wayward_soul'))).toEqual(['o-wayward_soul', null, null]);
    expect(plan(['o-stronghold_assassin', 'o-raging_goblin', 'craw_wurm'])).toEqual(['o-stronghold_assassin', 'p-craw_wurm', 'o-raging_goblin']);
    expect(plan(['o-seismic_assault', 'hill_giant'], { oHand: ['forest'], p: [mine('serra_angel', { damage: 2 })] })).toEqual(['o-seismic_assault', 'p-serra_angel', 'o-forest']);
    expect(plan(['o-merfolk_looter'], end)).toEqual(['o-merfolk_looter', null, null]);
    expect(plan(['o-wasteland', 'o-forest', 'o-forest', 'o-forest', 'ancient_tomb'])).toEqual(['o-wasteland', 'p-ancient_tomb', null]);
    expect(plan(['o-volraths_stronghold'], { ...end, oGy: [theirs('craw_wurm')] })).toEqual(['o-volraths_stronghold', 'o-craw_wurm', null]);
    const fight = id => ({ phase: PHASE.COMBAT_AFTER_BLOCKERS, p: [mine('craw_wurm')], o: [theirs(id)], fights: [[`o-${id}`, 'p-craw_wurm']] });
    expect(plan([], fight('knight_of_dusk'))).toEqual(['o-knight_of_dusk', 'p-craw_wurm', null]);
    expect(plan([], { ...fight('patchwork_gnomes'), oHand: ['forest'] })?.[0]).toBe('o-patchwork_gnomes');
  });
});

describe('Tempest triggers', () => {
  const aura = id => ({ iid: `p-${id}`, name: id, controller: 'p', cardData: CARD_DB_TEMPEST.find(c => c.id === id), mod: CARD_DB_TEMPEST.find(c => c.id === id).mod });
  /** The player's creature wears the player's Aura. */
  const wearing = (id, on = 'hill_giant') => [mine(on, { enchantments: [aura(id)] }), mine(id)];
  const cast = (id, over = {}, tgt = null) => casts(table([], { hand: [id], ...over }), `p-${id}`, tgt);
  const upkeep = (cards, over = {}) => resolve(advanceTo(table(cards, { phase: PHASE.END, active: 'o', ...over }), PHASE.UPKEEP));

  it.each([
    ['gravedigger', { pGy: [mine('craw_wurm'), mine('shock')] }, 'p-craw_wurm', s => ids(s.p.hand), ['p-craw_wurm']],
    ['gravedigger', { pGy: [mine('craw_wurm')] }, 'NONE', s => ids(s.p.hand), []],
    ['anarchist', { pGy: [mine('stone_rain'), mine('shock')] }, 'p-stone_rain', s => ids(s.p.hand), ['p-stone_rain']],
    ['scrivener', { pGy: [mine('stone_rain'), mine('shock')] }, 'p-shock', s => ids(s.p.hand), ['p-shock']],
    ['cloudchaser_eagle', { o: [theirs('warmth'), theirs('havoc')] }, 'o-warmth', s => ids(s.o.bf), ['o-havoc']],
    ['cloudchaser_eagle', { o: [theirs('warmth')] }, null, s => ids(s.o.bf), []],
    ['ravenous_baboons', { o: [theirs('forest'), theirs('ancient_tomb')] }, null, s => ids(s.o.bf), ['o-forest']],
    ['serpent_warrior', {}, null, s => s.p.life, 17],
    ['wood_elves', {}, 'p-lib-0', s => ids(s.p.bf), ['p-wood_elves', 'p-lib-0']],
  ])('asks as %s enters with %j', (id, over, picked, seen, expected) => {
    const s = cast(id, over);
    expect(seen(picked ? resolve(answer(s, picked)) : s)).toEqual(expected);
  });

  it.each([
    ['ancient_runes', ['sol_ring', 'mox_jet'], {}, s => s.p.life, 18],
    ['bottomless_pit', [], { hand: ['shock', 'forest'] }, s => [s.p.hand.length, s.pendingCleanupDiscard ?? null], [1, null]],
    ['convalescence', [], { pLife: 10 }, s => s.p.life, 11],
    ['convalescence', [], { pLife: 11 }, s => s.p.life, 11],
    ['thumbscrews', [], { hand: ['shock', 'forest', 'swamp', 'island', 'plains'] }, s => s.o.life, 19],
    ['verdant_force', [], {}, s => s.p.bf.map(c => c.name), ['Verdant Force', 'Saproling']],
    ['verdant_force', [], { active: 'p' }, s => s.p.bf.map(c => c.name), ['Verdant Force', 'Saproling']],
  ])('has %s with %j in an upkeep', (id, cards, over, seen, expected) => expect(seen(upkeep([id, ...cards], over))).toEqual(expected));

  it.each([
    ['contemplation', [], 'raging_goblin', s => s.p.life, 21],
    ['spellshock', [], 'raging_goblin', s => s.p.life, 18],
    ['o-havoc', [], 'savannah_lions', s => s.p.life, 18],
    ['o-havoc', [], 'raging_goblin', s => s.p.life, 20],
    ['o-insight', [], 'grizzly_bears', s => s.o.hand.length, 1],
    ['onslaught', ['o-hill_giant'], 'raging_goblin', s => find(s, 'o-hill_giant').tapped, true],
    ['onslaught', ['o-hill_giant'], 'warmth', s => find(s, 'o-hill_giant').tapped, false],
  ])('has %s with %j notice %s', (id, cards, spell, seen, expected) => {
    const s = casts(table([id, ...cards], { hand: [spell] }), `p-${spell}`);
    expect(seen(s.pendingChoice ? resolve(answer(s, 'o-hill_giant')) : s)).toEqual(expected);
  });

  it('notices lands that are played, discards and deaths', () => {
    const land = table(['horn_of_greed', 'o-dirtcowl_wurm'], { hand: ['forest'] });
    const played = resolve(go(land, { type: 'PLAY_LAND', who: 'p', iid: 'p-forest' }));
    expect([played.p.hand.length, size(played, 'o-dirtcowl_wurm')]).toEqual([1, [4, 5]]);
    const cut = casts(table(['megrim'], { hand: ['mind_twist'], oHand: ['shock'] }), 'p-mind_twist', 'o', { xVal: 1 });
    expect([cut.o.hand.length, cut.o.life]).toEqual([0, 18]);
    const bolt = (p, target) => casts(at({ p, hand: ['shock'] }), 'p-shock', target);
    const souls = bolt([mine('field_of_souls'), mine('grizzly_bears')], 'p-grizzly_bears');
    expect(souls.p.bf.map(c => c.name)).toEqual(['Field of Souls', 'Spirit']);
    expect(bolt(souls.p.bf, souls.p.bf[1].iid).p.bf.map(c => c.name)).toEqual(['Field of Souls']);
    expect(bolt(wearing('bequeathal', 'grizzly_bears'), 'p-grizzly_bears').p.hand).toHaveLength(2);
    expect(size(bolt([...wearing('sadistic_glee'), mine('grizzly_bears')], 'p-grizzly_bears'), 'p-hill_giant')).toEqual([4, 4]);
  });

  it('answers damage with damage or life', () => {
    const shocked = id => { const s = casts(table([id], { hand: ['shock'] }), 'p-shock', `p-${id}`); return [s.p.life, s.o.life]; };
    expect(['jackal_pup', 'mogg_maniac', 'wall_of_essence'].map(shocked)).toEqual([[18, 20], [20, 18], [20, 20]]);
    const blocks = id => { const s = resolve(advanceTo(at({ active: 'o', phase: PHASE.COMBAT_AFTER_BLOCKERS, p: [mine(id)], o: [theirs('hill_giant')], fights: [['o-hill_giant', `p-${id}`]] }), PHASE.COMBAT_END)); return [s.p.life, s.o.life]; };
    expect(['wall_of_essence', 'wall_of_souls'].map(blocks)).toEqual([[23, 20], [20, 17]]);
  });

  it('triggers on attacks and blocks', () => {
    const raid = (own, foes, fights, phase = PHASE.COMBAT_BLOCKERS, active = 'p') => at({ active, phase, p: own.map(id => (id.iid ? id : mine(id))), o: foes.map(id => theirs(id)), fights });
    const after = s => resolve(advanceTo(s, PHASE.COMBAT_AFTER_BLOCKERS));
    const swarmed = raid(['rabid_wolverines'], ['hill_giant', 'grizzly_bears'], [['p-rabid_wolverines', 'o-hill_giant']]);
    swarmed.blockers['o-grizzly_bears'] = find(swarmed, 'o-grizzly_bears').blocking = 'p-rabid_wolverines';
    expect(size(after(swarmed), 'p-rabid_wolverines')).toEqual([6, 6]);
    const thrown = after(raid(['elite_javelineer'], ['hill_giant'], [['o-hill_giant', 'p-elite_javelineer']], PHASE.COMBAT_BLOCKERS, 'o'));
    expect(find(thrown, 'o-hill_giant').damage).toBe(1);
    const wept = resolve(advanceTo(raid(['wall_of_tears'], ['hill_giant'], [['o-hill_giant', 'p-wall_of_tears']], PHASE.COMBAT_BLOCKERS, 'o'), PHASE.COMBAT_END));
    expect(ids(wept.o.hand)).toEqual(['o-hill_giant']);
    const sent = (own, foes) => resolve(advanceTo(raid(own, foes, own.filter(id => !id.iid).map(id => [`p-${id}`, null]), PHASE.COMBAT_ATTACKERS), PHASE.COMBAT_AFTER_ATTACKERS));
    const led = sent(['renegade_warlord', 'grizzly_bears'], []);
    expect(['p-renegade_warlord', 'p-grizzly_bears'].map(id => size(led, id)[0])).toEqual([3, 3]);
    expect(ids(answer(sent(['scalding_salamander'], ['raging_goblin', 'fireslinger', 'air_elemental']), 'yes').o.bf)).toEqual(['o-air_elemental']);
    const prayer = resolve(advanceTo(at({ active: 'o', phase: PHASE.COMBAT_ATTACKERS, p: [mine('orims_prayer')], o: [theirs('hill_giant'), theirs('grizzly_bears')], fights: [['o-hill_giant', null], ['o-grizzly_bears', null]] }), PHASE.COMBAT_AFTER_ATTACKERS));
    expect(prayer.p.life).toBe(22);
    const curious = resolve(advanceTo(at({ phase: PHASE.COMBAT_AFTER_BLOCKERS, p: wearing('curiosity'), fights: [['p-hill_giant', null]] }), PHASE.COMBAT_DAMAGE));
    expect([curious.o.life, resolve(answer(curious, 'yes')).p.hand.length]).toEqual([17, 1]);
  });
});

describe('Tempest permanents that change the rules', () => {
  it('makes spells cheaper or dearer', () => {
    const pays = (cards, mana, id) => casts({ ...table(cards, { hand: [id] }), p: { ...table(cards, { hand: [id] }).p, mana: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, ...mana } } }, `p-${id}`).p.bf.some(c => c.iid === `p-${id}`);
    expect([pays(['emerald_medallion'], { G: 1 }, 'grizzly_bears'), pays(['ruby_medallion'], { G: 1 }, 'grizzly_bears'), pays(['o-emerald_medallion'], { G: 1 }, 'grizzly_bears')]).toEqual([true, false, false]);
    expect([pays(['o-chill'], { R: 2 }, 'raging_goblin'), pays(['o-chill'], { R: 3 }, 'raging_goblin'), pays(['o-chill'], { G: 2 }, 'grizzly_bears')]).toEqual([false, true, true]);
  });

  it('holds Islands, shields artifacts and gives trample', () => {
    const s = advanceTo(table(['choke'], { phase: PHASE.END, o: ['island', 'forest'].map(id => theirs(id, { tapped: true })) }), PHASE.MAIN_1);
    expect(s.o.bf.map(c => c.tapped)).toEqual([true, false]);
    const kept = table(['primal_rage', 'hill_giant', 'hannas_custody', 'sol_ring', 'o-hill_giant']);
    expect(['p-hill_giant', 'p-sol_ring', 'o-hill_giant'].map(id => words(kept, id))).toEqual([['TRAMPLE'], ['SHROUD'], []]);
    expect(ids(casts(table(['o-hannas_custody', 'o-sol_ring'], { hand: ['shatter'] }), 'p-shatter', 'o-sol_ring').o.bf)).toHaveLength(2);
  });

  it('pays life for Hatred and a creature for Culling the Weak', () => {
    const hated = casts(table(['hill_giant'], { hand: ['hatred'] }), 'p-hatred', 'p-hill_giant', { xVal: 7 });
    expect([hated.p.life, size(hated, 'p-hill_giant')]).toEqual([13, [10, 3]]);
    expect(casts(table(['hill_giant'], { hand: ['hatred'] }), 'p-hatred', 'p-hill_giant', { xVal: 20 }).p).toMatchObject({ life: 20, hand: [{ id: 'hatred' }] });
    const before = table(['hill_giant'], { hand: ['culling_the_weak'] });
    const culled = casts(before, 'p-culling_the_weak', null, { additionalCostIid: 'p-hill_giant' });
    expect([culled.p.mana.B - before.p.mana.B, culled.p.bf.length]).toEqual([3, 0]);
  });

  it('has the AI use them where they help', () => {
    const fight = more => at({ active: 'o', phase: PHASE.COMBAT_AFTER_BLOCKERS, o: [theirs('hill_giant')], fights: [['o-hill_giant', null]], ...more });
    const s = fight({ pLife: 9, oHand: ['hatred'] });
    expect([spellTargets(theirs('hatred'), s), castExtras(theirs('hatred'), ['o-hill_giant'], s)]).toEqual([['o-hill_giant'], { xVal: 6 }]);
    expect(spellTargets(theirs('hatred'), fight({ pLife: 9, oLife: 6 }))).toBeNull();
    const poor = { active: 'o', o: [theirs('raging_goblin'), theirs('swamp')], oHand: ['culling_the_weak', 'juzam_djinn'], mana: 0 };
    expect(aiDecide(at(poor)).find(a => a.type === 'CAST_SPELL')).toMatchObject({ iid: 'o-culling_the_weak', additionalCostIid: 'o-raging_goblin' });
    expect(aiDecide(at({ ...poor, oHand: ['culling_the_weak'] })).some(a => a.type === 'CAST_SPELL')).toBe(false);
    const asks = (id, more) => { const c = casts(at({ active: 'o', oHand: [id], ...more }), `o-${id}`, null, {}, 'o'); return c.pendingChoice && chooseOption(c.pendingChoice, c); };
    expect(asks('gravedigger', { o: many(theirs('swamp'), 5), oGy: [theirs('grizzly_bears'), theirs('air_elemental')] })).toBe('o-air_elemental');
    expect(asks('cloudchaser_eagle', { p: [mine('warmth')], o: [theirs('field_of_souls')] })).toBe('p-warmth');
  });
});

describe('Shadow, Slivers, Spikes and en-Kor', () => {
  const activate = (s, id, tgt = null, k = null, more = {}) => use(s, `p-${id}`, tgt, { ...(k && { abilityId: `${id}_${k}` }), ...more });
  const blocks = (bl, atk) => { const s = table([bl, `o-${atk}`]); return canBlockDuel(find(s, `p-${bl}`), find(s, `o-${atk}`), s.p.bf, s); };
  /** The player attacks with their creatures, and nobody has blocked yet. */
  const raid = (own, more = {}) => at({ phase: PHASE.COMBAT_BLOCKERS, p: own.map(id => mine(id)), fights: [[`p-${own[0]}`, null]], ...more });
  const to = (s, phase) => resolve(advanceTo(s, phase));

  it('lets creatures with shadow block only each other', () => {
    expect([['dauthi_marauder', 'soltari_monk'], ['dauthi_marauder', 'hill_giant'], ['hill_giant', 'dauthi_marauder'], ['heartwood_dryad', 'dauthi_marauder'],
      ['wall_of_diffusion', 'hill_giant'], ['soltari_foot_soldier', 'dauthi_horror'], ['thalakos_sentry', 'dauthi_horror']].map(pair => blocks(...pair)))
      .toEqual([false, false, false, true, true, false, true]);
  });

  it.each([
    ['dauthi_embrace', ['hill_giant'], 'p-hill_giant', null, s => words(s, 'p-hill_giant'), ['SHADOW']],
    ['dauthi_cutthroat', ['o-soltari_priest'], 'o-soltari_priest', null, s => s.o.bf.length, 0],
    ['dauthi_cutthroat', ['o-hill_giant'], 'o-hill_giant', null, s => s.o.bf.length, 1],
    ['soltari_emissary', [], null, null, s => words(s, 'p-soltari_emissary'), ['SHADOW']],
    ['thalakos_mistfolk', [], null, null, s => s.p.lib[0].iid, 'p-thalakos_mistfolk'],
    ['sliver_queen', [], null, null, s => s.p.bf.map(c => c.name), ['Sliver Queen', 'Sliver']],
  ])('uses %s with %j', (id, cards, tgt, k, seen, expected) => expect(seen(activate(table([id, ...cards]), id, tgt, k))).toEqual(expected));

  it('gives and takes shadow, and counts it', () => {
    const cast = (id, cards, tgt) => casts(table(cards, { hand: [id] }), `p-${id}`, tgt);
    const anchored = cast('reality_anchor', ['o-dauthi_slayer'], 'o-dauthi_slayer');
    expect([words(anchored, 'o-dauthi_slayer'), anchored.p.hand.length]).toEqual([['MUST_ATTACK'], 1]);
    expect(ids(cast('shadowstorm', ['hill_giant', 'o-soltari_priest', 'o-dauthi_marauder']).o.bf)).toEqual(['o-soltari_priest']);
    const s = table(['dauthi_warlord', 'dauthi_ghoul', 'o-dauthi_marauder', 'hill_giant'], { hand: ['shock'] });
    expect(size(s, 'p-dauthi_warlord')).toEqual([3, 1]);
    const after = casts(s, 'p-shock', 'o-dauthi_marauder');
    expect(['p-dauthi_warlord', 'p-dauthi_ghoul'].map(id => size(after, id))).toEqual([[2, 1], [2, 2]]);
    const asked = activate(table(['phyrexian_splicer', 'hill_giant', 'grizzly_bears', 'o-air_elemental']), 'phyrexian_splicer', 'o-air_elemental', 'flying');
    expect(asked.pendingChoice.options.map(o => o.id)).not.toContain('o-air_elemental');
    const spliced = answer(asked, 'p-hill_giant');
    expect([words(spliced, 'o-air_elemental'), words(spliced, 'p-hill_giant')]).toEqual([[], ['FLYING']]);
  });

  it('discards for shadow, and draws as Thalakos Seer leaves', () => {
    const paid = activate(table(['thalakos_drifters'], { hand: ['forest'] }), 'thalakos_drifters', null, 'shadow', { sacIid: 'p-forest' });
    expect([words(paid, 'p-thalakos_drifters'), paid.p.hand]).toEqual([['SHADOW'], []]);
    expect(casts(table(['thalakos_seer'], { hand: ['unsummon'] }), 'p-unsummon', 'p-thalakos_seer').p.hand).toHaveLength(2);
  });

  it('triggers when an attacker isn\'t blocked', () => {
    const ripped = to(raid(['dauthi_mindripper'], { oHand: ['shock', 'forest', 'swamp', 'island'] }), PHASE.COMBAT_AFTER_BLOCKERS);
    const cut = answer(ripped, 'yes');
    expect([cut.p.bf.length, cut.o.hand.length || cut.pendingChoice]).toMatchObject([0, expect.anything()]);
    expect(answer(ripped, 'no').p.bf).toHaveLength(1);
    const fooled = answer(to(raid(['thalakos_deceiver'], { o: [theirs('hill_giant')] }), PHASE.COMBAT_AFTER_BLOCKERS), 'o-hill_giant');
    expect([ids(fooled.p.bf), fooled.o.bf]).toEqual([['o-hill_giant'], []]);
    const stopped = raid(['dauthi_mindripper'], { o: [theirs('dauthi_marauder')], fights: [['p-dauthi_mindripper', 'o-dauthi_marauder']] });
    expect(to(stopped, PHASE.COMBAT_AFTER_BLOCKERS).pendingChoice ?? null).toBeNull();
  });

  it('leads, strikes first, and strikes a creature instead of the player', () => {
    const led = to(raid(['soltari_champion', 'hill_giant'], { phase: PHASE.COMBAT_ATTACKERS }), PHASE.COMBAT_AFTER_ATTACKERS);
    expect(['p-soltari_champion', 'p-hill_giant'].map(id => size(led, id))).toEqual([[2, 2], [4, 4]]);
    const lancer = raid(['soltari_lancer']);
    expect([words(lancer, 'p-soltari_lancer'), words(table(['soltari_lancer']), 'p-soltari_lancer')]).toEqual([['SHADOW', 'FIRST_STRIKE'], ['SHADOW']]);
    const war = raid(['soltari_guerrillas'], { phase: PHASE.COMBAT_AFTER_BLOCKERS, o: [theirs('hill_giant')] });
    const struck = to(activate(war, 'soltari_guerrillas', 'o-hill_giant'), PHASE.COMBAT_END);
    expect([struck.o.life, struck.o.bf.length]).toEqual([20, 0]);
    expect(to(war, PHASE.COMBAT_END).o.life).toBe(17);
  });

  it('holds a creature for as long as Thalakos Dreamsower stays tapped', () => {
    const held = advanceTo(answer(to(raid(['thalakos_dreamsower'], { phase: PHASE.COMBAT_AFTER_BLOCKERS, o: [theirs('hill_giant')] }), PHASE.COMBAT_DAMAGE), 'o-hill_giant'), PHASE.COMBAT_END);
    expect(find(held, 'o-hill_giant')).toMatchObject({ tapped: true, lockedByIid: 'p-thalakos_dreamsower' });
    const theirTurn = advanceTo(held, PHASE.UPKEEP);
    expect([theirTurn.active, find(theirTurn, 'o-hill_giant').tapped]).toEqual(['o', true]);
    const freed = casts({ ...theirTurn, p: { ...theirTurn.p, hand: [mine('twiddle')], mana: { ...theirTurn.p.mana, U: 1 } } }, 'p-twiddle', 'p-thalakos_dreamsower');
    expect(find(freed, 'o-hill_giant').lockedByIid).toBeUndefined();
  });

  it('takes an attacker with shadow out of the fight', () => {
    const s = raid(['maze_of_shadows'], { active: 'o', phase: PHASE.COMBAT_AFTER_ATTACKERS, o: [theirs('dauthi_marauder')], fights: [['o-dauthi_marauder', null]] });
    const lost = activate(s, 'maze_of_shadows', 'o-dauthi_marauder', 'maze');
    expect([find(lost, 'o-dauthi_marauder').tapped, to(lost, PHASE.COMBAT_END).p.life, to(s, PHASE.COMBAT_END).p.life]).toEqual([false, 20, 17]);
  });

  it('shields from a creature with shadow', () => {
    const s = raid(['circle_of_protection_shadow'], { active: 'o', phase: PHASE.COMBAT_AFTER_BLOCKERS, o: [theirs('dauthi_marauder'), theirs('hill_giant')], fights: [['o-dauthi_marauder', null], ['o-hill_giant', null]] });
    const asked = activate(s, 'circle_of_protection_shadow');
    expect(ids(asked.pendingDamageShieldChoice.pool)).toEqual(['o-dauthi_marauder']);
    expect(to(go(asked, { type: 'RESOLVE_DAMAGE_SHIELD_CHOICE', iid: 'o-dauthi_marauder' }), PHASE.COMBAT_END).p.life).toBe(17);
  });

  it('gives every Sliver what each of them has', () => {
    const joined = (id, cards) => casts(table(cards, { hand: [id] }), `p-${id}`);
    const pair = joined('acidic_sliver', ['muscle_sliver', 'o-metallic_sliver', 'hill_giant']);
    expect(['p-muscle_sliver', 'p-acidic_sliver', 'o-metallic_sliver', 'p-hill_giant'].map(id => [size(pair, id)[0], (find(pair, id).activatedAbilities ?? []).map(a => a.id)]))
      .toEqual([[2, ['acidic_sliver_burn']], [3, ['acidic_sliver_burn']], [2, ['acidic_sliver_burn']], [3, []]]);
    const burnt = use(pair, 'p-muscle_sliver', 'o', { abilityId: 'acidic_sliver_burn' });
    expect([burnt.o.life, ids(burnt.p.gy)]).toEqual([18, ['p-muscle_sliver']]);
    const gone = use(pair, 'p-acidic_sliver', 'o', { abilityId: 'acidic_sliver_burn' });
    expect([find(gone, 'p-muscle_sliver').activatedAbilities, gone.p.gy[0].activatedAbilities]).toEqual([undefined, undefined]);
    const home = use(joined('hibernation_sliver', ['metallic_sliver']), 'p-metallic_sliver', null, { abilityId: 'hibernation_sliver_return' });
    expect([home.p.life, ids(home.p.hand)]).toEqual([18, ['p-metallic_sliver']]);
    const swarmed = raid(['muscle_sliver', 'spined_sliver'], { o: [theirs('hill_giant')], fights: [['p-muscle_sliver', 'o-hill_giant']] });
    expect(size(to(swarmed, PHASE.COMBAT_AFTER_BLOCKERS), 'p-muscle_sliver')).toEqual([3, 3]);
  });

  it('moves +1/+1 counters around', () => {
    const spike = (id, n) => mine(id, { counters: { P1P1: n } });
    const entered = casts(table(['grizzly_bears'], { hand: ['spike_feeder'] }), 'p-spike_feeder');
    expect(size(entered, 'p-spike_feeder')).toEqual([2, 2]);
    const given = activate(entered, 'spike_feeder', 'p-grizzly_bears', 'give');
    expect([size(given, 'p-spike_feeder'), size(given, 'p-grizzly_bears')]).toEqual([[1, 1], [3, 3]]);
    const eaten = activate(given, 'spike_feeder', null, 'life');
    expect([eaten.p.life, ids(eaten.p.gy)]).toEqual([22, ['p-spike_feeder']]);
    const all = casts(at({ p: [spike('spike_colony', 4), spike('spike_soldier', 3)], hand: ['spike_cannibal'] }), 'p-spike_cannibal');
    expect([ids(all.p.bf), size(all, 'p-spike_cannibal')]).toEqual([['p-spike_cannibal'], [8, 8]]);
    const rogue = activate(at({ p: [spike('spike_rogue', 2), spike('spike_drone', 1)] }), 'spike_rogue', null, 'take', { sacIid: 'p-spike_drone' });
    expect([ids(rogue.p.bf), size(rogue, 'p-spike_rogue')]).toEqual([['p-spike_rogue'], [3, 3]]);
    const thought = activate(at({ p: [spike('mindless_automaton', 3)] }), 'mindless_automaton', null, 'draw');
    expect([size(thought, 'p-mindless_automaton'), thought.p.hand.length]).toEqual([[1, 1], 1]);
    expect(activate(thought, 'mindless_automaton', null, 'draw').p.hand).toHaveLength(1);
    const horse = activate(at({ p: [spike('workhorse', 4)], mana: 0 }), 'workhorse', null, 'mana');
    expect([horse.p.mana.C, size(horse, 'p-workhorse')]).toEqual([1, [3, 3]]);
    const wings = activate(at({ p: [spike('thopter_squadron', 3)] }), 'thopter_squadron', null, 'token');
    const [, thopter] = wings.p.bf;
    expect([thopter.name, words(wings, thopter.iid)]).toEqual(['Thopter', ['FLYING']]);
    expect(size(activate(wings, 'thopter_squadron', null, 'grow', { sacIid: thopter.iid }), 'p-thopter_squadron')).toEqual([3, 3]);
    const war = raid(['spike_weaver'], { active: 'o', phase: PHASE.COMBAT_AFTER_BLOCKERS, p: [spike('spike_weaver', 3)], o: [theirs('hill_giant')], fights: [['o-hill_giant', null]] });
    expect(to(activate(war, 'spike_weaver', null, 'fog'), PHASE.COMBAT_END).p.life).toBe(20);
  });

  it('passes damage on with en-Kor, also in a fight', () => {
    const s = table(['nomads_en_kor', 'hill_giant'], { hand: ['shock'] });
    const twice = [1, 2].reduce(t => activate(t, 'nomads_en_kor', 'p-hill_giant'), s);
    const shocked = casts(twice, 'p-shock', 'p-nomads_en_kor');
    expect(['p-nomads_en_kor', 'p-hill_giant'].map(id => find(shocked, id).damage)).toEqual([0, 2]);
    expect(ids(casts(activate(s, 'nomads_en_kor', 'p-hill_giant'), 'p-shock', 'p-nomads_en_kor').p.gy)).toContain('p-nomads_en_kor');
    const war = raid(['warrior_en_kor', 'craw_wurm'], { phase: PHASE.COMBAT_AFTER_BLOCKERS, o: [theirs('grizzly_bears')], fights: [['p-warrior_en_kor', 'o-grizzly_bears']] });
    const won = to(activate(war, 'warrior_en_kor', 'p-craw_wurm'), PHASE.COMBAT_END);
    expect([ids(won.p.bf), ids(won.o.bf), find(won, 'p-craw_wurm').damage]).toEqual([['p-warrior_en_kor', 'p-craw_wurm'], [], 1]);
  });

  it('pays with the two-color lands', () => {
    const lake = resolve(go(table([], { hand: ['caldera_lake'] }), { type: 'PLAY_LAND', who: 'p', iid: 'p-caldera_lake' }));
    expect(find(lake, 'p-caldera_lake').tapped).toBe(true);
    const tap = (id, mana) => go(table([id], { mana: 0 }), { type: 'TAP_LAND', who: 'p', iid: `p-${id}`, mana });
    expect(['C', 'U', 'R'].map(m => { const s = tap('caldera_lake', m); return [s.p.life, s.p.mana[m]]; })).toEqual([[20, 1], [19, 1], [19, 1]]);
    expect(['C', 'B'].map(m => Boolean(find(tap('cinder_marsh', m), 'p-cinder_marsh').skipNextUntap))).toEqual([false, true]);
    const rested = s => advanceTo({ ...s, active: 'o', phase: PHASE.END }, PHASE.MAIN_1);
    expect(['C', 'B'].map(m => find(rested(tap('cinder_marsh', m)), 'p-cinder_marsh').tapped)).toEqual([false, true]);
    const plan = (cards, cost) => planPayment(table(cards, { mana: 0 }), cost).map(t => [t.iid, t.mana]);
    expect(plan(['caldera_lake', 'mountain'], '1R')).toEqual([['p-mountain', 'R'], ['p-caldera_lake', 'C']]);
    expect(plan(['caldera_lake', 'mountain'], '1U')).toEqual([['p-caldera_lake', 'U'], ['p-mountain', 'R']]);
  });

  describe('the AI', () => {
    const spike = (id, n) => theirs(id, { counters: { P1P1: n } });
    /** What it does with its creatures: in its main phase, or in the player's attack once the blocks are made. */
    const plan = s => { const a = planAbility(s); return a && [a.sourceId, a.abilityId ?? null, a.targets?.[0] ?? null]; };
    const main = (o, p = [], more = {}) => at({ active: 'o', o, p: p.map(id => mine(id)), ...more });
    const hit = (o, p, blocks = {}, more = {}) => at({ phase: PHASE.COMBAT_AFTER_BLOCKERS, o, p: p.map(id => mine(id)), fights: p.map(id => [`p-${id}`, blocks[id] ?? null]), ...more });

    it.each([
      ['passes damage on to a bigger creature', () => hit([theirs('warrior_en_kor'), theirs('craw_wurm')], ['hill_giant'], { hill_giant: 'o-warrior_en_kor' }), ['o-warrior_en_kor', null, 'o-craw_wurm']],
      ['keeps it if nobody can take it', () => hit([theirs('warrior_en_kor'), theirs('goblin_hero')], ['craw_wurm'], { craw_wurm: 'o-warrior_en_kor' }), null],
      ['strikes a creature with Soltari Guerrillas', () => main([theirs('soltari_guerrillas')], ['hill_giant'], { phase: PHASE.COMBAT_AFTER_BLOCKERS, fights: [['o-soltari_guerrillas', null]] }), ['o-soltari_guerrillas', null, 'p-hill_giant']],
      ['takes an attacker with shadow out of the fight', () => hit([theirs('maze_of_shadows')], ['dauthi_marauder']), ['o-maze_of_shadows', 'maze_of_shadows_maze', 'p-dauthi_marauder']],
      ['prevents deadly combat damage', () => hit([spike('spike_weaver', 2)], ['craw_wurm'], {}, { oLife: 5 }), ['o-spike_weaver', 'spike_weaver_fog', null]],
      ['gives a creature shadow to get past a blocker', () => main([theirs('dauthi_embrace'), theirs('hill_giant')], ['craw_wurm']), ['o-dauthi_embrace', null, 'o-hill_giant']],
      ['leaves the counters of a dying Spike to another creature', () => hit([spike('spike_worker', 1), theirs('serra_angel')], ['hill_giant'], { hill_giant: 'o-spike_worker' }), ['o-spike_worker', 'spike_worker_give', 'o-serra_angel']],
      ['gains life with a dying Spike Feeder', () => hit([spike('spike_feeder', 1)], ['hill_giant'], { hill_giant: 'o-spike_feeder' }), ['o-spike_feeder', 'spike_feeder_life', null]],
      ['keeps the counters of a Spike that is safe', () => main([spike('spike_feeder', 2), theirs('serra_angel')]), null],
      ['burns with Spitting Hydra', () => main([spike('spitting_hydra', 4)], ['llanowar_elves']), ['o-spitting_hydra', 'spitting_hydra_burn', 'p-llanowar_elves']],
    ])('%s', (_, board, expected) => expect(plan(board())).toEqual(expected));

    it('has a creature held, gives shadow away, and rips the player\'s hand', () => {
      const reality = at({ phase: PHASE.END, o: [theirs('hill_giant')], p: [mine('dauthi_slayer')], oHand: ['reality_anchor'] });
      expect(spellTargets(theirs('reality_anchor'), reality)).toEqual(['p-dauthi_slayer']);
      const ripped = hand => to(at({ active: 'o', phase: PHASE.COMBAT_BLOCKERS, o: [theirs('dauthi_mindripper')], fights: [['o-dauthi_mindripper', null]], hand }), PHASE.COMBAT_AFTER_BLOCKERS);
      const asks = s => chooseOption(s.pendingChoice, s);
      expect([asks(ripped(['shock', 'forest', 'swamp'])), asks(ripped(['shock']))]).toEqual(['yes', 'no']);
    });

    it('never helps or attacks a creature that can neither attack nor block', () => {
      const calm = (who, id) => ({ ...put(who)(id), enchantments: [{ iid: 'x', name: 'Pacifism', mod: { cantAttack: true, cantBlock: true }, controller: 'p' }] });
      const casts = (id, o, p = []) => aiDecide(at({ active: 'o', o, p, oHand: [id] })).find(a => a.type === 'CAST_SPELL')?.tgt ?? null;
      expect([casts('divine_transformation', [calm('o', 'dragon_whelp')]), casts('divine_transformation', [calm('o', 'shivan_dragon'), theirs('dragon_whelp')])]).toEqual([null, 'o-dragon_whelp']);
      const angels = [calm('p', 'serra_angel'), mine('hill_giant')];
      expect(['pacifism', 'terror'].map(id => casts(id, [], angels))).toEqual(['p-hill_giant', 'p-hill_giant']);
    });
  });
});

describe('The white cards of Tempest with rules of their own', () => {
  const to = (s, phase) => resolve(advanceTo(s, phase));
  /** The opponent attacks with these, and the player's creatures are `own`. */
  const defend = (foes, own, more = {}) => at({ active: 'o', phase: PHASE.COMBAT_AFTER_BLOCKERS, p: own.map(id => mine(id)), o: foes.map(id => theirs(id)), fights: foes.map(id => [`o-${id}`, null]), ...more });
  const board = s => [ids(s.p.bf), ids(s.o.bf)];

  it.each([
    ['repentance', ['o-hill_giant'], 'o-hill_giant', s => ids(s.o.gy), ['o-hill_giant']],
    ['angelic_protector', ['o-hill_giant'], null, s => size(casts({ ...s, p: { ...s.p, hand: [mine('leap')] } }, 'p-leap', 'p-angelic_protector'), 'p-angelic_protector'), [2, 5]],
    ['light_of_day', ['grizzly_bears', 'o-scathe_zombies'], null, s => canBlockDuel(find(s, 'o-scathe_zombies'), find(s, 'p-grizzly_bears'), s.o.bf, s), false],
  ])('casts %s', (id, cards, tgt, seen, expected) => {
    expect(seen(casts(table(cards, { hand: [id] }), `p-${id}`, tgt))).toEqual(expected);
  });

  it('blocks more with High Ground and Mounted Archers', () => {
    const blocks = s => ['hill_giant', 'grizzly_bears', 'craw_wurm'].reduce((t, id) => go(t, { type: 'DECLARE_BLOCKER', blId: s.p.bf[0].iid, attId: `o-${id}` }), s);
    const line = (own, phase = PHASE.COMBAT_BLOCKERS) => defend(['hill_giant', 'grizzly_bears', 'craw_wurm'], own, { phase });
    const held = s => 20 - to(blocks(s), PHASE.COMBAT_END).p.life;
    expect([held(line(['wall_of_stone'])), held(line(['wall_of_stone', 'high_ground']))]).toEqual([5, 2]);
    const ready = use(line(['mounted_archers'], PHASE.COMBAT_AFTER_ATTACKERS), 'p-mounted_archers', null, { abilityId: 'mounted_archers_block' });
    expect(blocksOf(blocks(to(ready, PHASE.COMBAT_BLOCKERS)), 'p-mounted_archers')).toHaveLength(2);
  });

  it('lets Walls attack with Rolling Stones, and holds black creatures with Light of Day', () => {
    const attacks = (cards, id) => go(table(cards, { phase: PHASE.COMBAT_ATTACKERS }), { type: 'DECLARE_ATTACKER', iid: `p-${id}` }).attackers.length;
    expect([attacks(['wall_of_stone'], 'wall_of_stone'), attacks(['wall_of_stone', 'rolling_stones'], 'wall_of_stone')]).toEqual([0, 1]);
    expect([attacks(['scathe_zombies'], 'scathe_zombies'), attacks(['scathe_zombies', 'light_of_day'], 'scathe_zombies')]).toEqual([1, 0]);
  });

  it('gives protection from a color that the player chooses', () => {
    const knight = answer(use(table(['knight_of_dawn', 'o-hill_giant']), 'p-knight_of_dawn', null, { abilityId: 'knight_of_dawn_protect' }), 'R');
    expect(canBlockDuel(find(knight, 'o-hill_giant'), find(knight, 'p-knight_of_dawn'), knight.o.bf, knight)).toBe(false);
  });

  it('prevents the next damage of a source with Samite Blessing and Penance', () => {
    const fight = own => defend(['hill_giant'], own, { hand: ['forest'] });
    const blessed = casts(table(['grizzly_bears'], { hand: ['samite_blessing'] }), 'p-samite_blessing', 'p-grizzly_bears');
    const bear = find(blessed, 'p-grizzly_bears');
    const line = defend(['hill_giant'], []);
    line.p.bf = [bear, mine('pearled_unicorn', { blocking: 'o-hill_giant' })];
    line.blockers['p-pearled_unicorn'] = 'o-hill_giant';
    const ability = bear.lordAbilityGiven ?? bear.activated ?? bear.activatedAbilities[0];
    const asked = use(line, bear.iid, 'p-pearled_unicorn', ability.id ? { abilityId: ability.id } : {});
    expect(asked.pendingChoice.kind).toBe('guardSource');
    expect(ids(to(answer(asked, 'o-hill_giant'), PHASE.COMBAT_END).p.bf)).toContain('p-pearled_unicorn');
    const penance = use(fight(['penance']), 'p-penance', null, { abilityId: find(fight(['penance']), 'p-penance').activatedAbilities?.[0].id, sacIid: 'p-forest' });
    expect([penance.p.lib[0].iid, penance.p.hand.length]).toEqual(['p-forest', 0]);
    expect(to(answer(penance, 'o-hill_giant'), PHASE.COMBAT_END).p.life).toBe(20);
  });

  it('takes the damage out of a spell with Hidden Retreat', () => {
    const burning = cast(at({ active: 'o', p: [mine('hidden_retreat')], hand: ['forest'], oHand: ['shock'] }), 'o-shock', 'p', {}, 'o');
    const quiet = resolve(go(burning, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'p-hidden_retreat', abilityId: find(burning, 'p-hidden_retreat').activatedAbilities?.[0].id, sacIid: 'p-forest', tgt: burning.stack[0].id }));
    expect([resolve(burning).p.life, quiet.p.life]).toEqual([18, 20]);
  });

  it('sends the damage of Kor Chant to another creature', () => {
    const s = defend(['hill_giant', 'grizzly_bears'], ['pearled_unicorn'], { hand: ['kor_chant'], fights: [['o-hill_giant', 'p-pearled_unicorn'], ['o-grizzly_bears', null]] });
    const sent = answer(answer(casts(s, 'p-kor_chant', 'p-pearled_unicorn'), 'o-grizzly_bears'), 'o-hill_giant');
    expect(board(to(sent, PHASE.COMBAT_END))).toEqual([['p-pearled_unicorn'], ['o-hill_giant']]);
  });

  it('turns prevented damage into counters with Temper', () => {
    const shielded = casts(table(['grizzly_bears'], { hand: ['temper', 'shock'] }), 'p-temper', 'p-grizzly_bears', { xVal: 3 });
    expect(size(casts(shielded, 'p-shock', 'p-grizzly_bears'), 'p-grizzly_bears')).toEqual([4, 4]);
  });

  it('has each player keep one of each kind with Cataclysm, and five lands with Limited Resources', () => {
    const swept = casts(table(['hill_giant', 'grizzly_bears', 'forest', 'o-sol_ring', 'o-craw_wurm'], { hand: ['cataclysm'] }), 'p-cataclysm');
    expect([swept.pendingChoice.kind, ids(swept.pendingChoice.options.map(o => ({ iid: o.id })))]).toEqual(['keepOnly', ['p-hill_giant', 'p-grizzly_bears']]);
    expect(board(answer(swept, 'p-grizzly_bears'))).toEqual([['p-grizzly_bears', 'p-forest'], ['o-sol_ring', 'o-craw_wurm']]);
    const lands = (who, n) => many(put(who)('forest'), n);
    let few = casts(at({ hand: ['limited_resources'], p: lands('p', 6), o: lands('o', 4) }), 'p-limited_resources');
    while (few.pendingChoice) few = answer(few, few.pendingChoice.options[0].id);
    expect([few.p.bf.filter(c => c.id === 'forest').length, few.o.bf.length]).toEqual([5, 4]);
    const full = at({ hand: ['forest'], p: [mine('limited_resources'), ...lands('p', 5)], o: lands('o', 5) });
    expect(go(full, { type: 'PLAY_LAND', who: 'p', iid: 'p-forest' }).p.hand).toHaveLength(1);
  });

  it('has the opponent choose attackers for Oracle en-Vec, and destroys those that stay at home', () => {
    const asked = use(table(['oracle_en_vec', 'o-hill_giant', 'o-grizzly_bears']), 'p-oracle_en_vec', 'o', { abilityId: 'oracle_en_vec_orders' });
    expect(asked.pendingChoice).toMatchObject({ kind: 'orders', controller: 'o' });
    const told = answer(answer(asked, 'o-hill_giant'), 'NONE');
    const attack = to(to(told, PHASE.UPKEEP), PHASE.COMBAT_ATTACKERS);
    expect([attack.active, find(attack, 'o-hill_giant').mustAttack, find(attack, 'o-grizzly_bears').mustAttack ?? false]).toEqual(['o', true, false]);
    expect(go(attack, { type: 'DECLARE_ATTACKER', iid: 'o-grizzly_bears' }).attackers).not.toContain('o-grizzly_bears');
    const main = to(to(told, PHASE.UPKEEP), PHASE.MAIN_1);
    const idle = { ...main, o: { ...main.o, bf: main.o.bf.map(c => ({ ...c, tapped: true })) } };
    expect(ids(to(idle, PHASE.END).o.bf)).toEqual(['o-grizzly_bears']);
    expect(use(table(['oracle_en_vec']), 'p-oracle_en_vec', 'p', { abilityId: 'oracle_en_vec_orders' }).pendingChoice ?? null).toBeNull();
  });

  it('puts study counters on Pursuit of Knowledge instead of drawing', () => {
    const asked = casts(table(['pursuit_of_knowledge'], { hand: ['ancestral_recall'] }), 'p-ancestral_recall', 'p');
    const some = answer(answer(answer(asked, 'STUDY'), 'DRAW'), 'STUDY');
    expect([some.p.hand.length, find(some, 'p-pursuit_of_knowledge').counters.STUDY]).toEqual([1, 2]);
    const ready = table([]);
    ready.p.bf = [mine('pursuit_of_knowledge', { counters: { STUDY: 3 } })];
    expect(use(ready, 'p-pursuit_of_knowledge', null, { abilityId: ready.p.bf[0].activatedAbilities?.[0].id }).p.hand).toHaveLength(7);
  });

  it('takes creatures out of a fight with Reconnaissance, Safeguard and Wall of Nets', () => {
    const war = at({ phase: PHASE.COMBAT_AFTER_BLOCKERS, p: [mine('hill_giant'), mine('reconnaissance')], o: [theirs('craw_wurm')], fights: [['p-hill_giant', 'o-craw_wurm']] });
    const back = use(war, 'p-reconnaissance', 'p-hill_giant', { abilityId: war.p.bf[1].activatedAbilities?.[0].id });
    expect([find(back, 'p-hill_giant').tapped, ids(to(back, PHASE.COMBAT_END).p.bf)]).toEqual([false, ['p-hill_giant', 'p-reconnaissance']]);
    const hit = defend(['craw_wurm'], ['safeguard']);
    expect(to(use(hit, 'p-safeguard', 'o-craw_wurm', { abilityId: hit.p.bf[0].activatedAbilities?.[0].id }), PHASE.COMBAT_END).p.life).toBe(20);
    const caught = to(defend(['craw_wurm'], ['wall_of_nets'], { fights: [['o-craw_wurm', 'p-wall_of_nets']] }), PHASE.MAIN_2);
    expect(caught.o.bf).toEqual([]);
    const freed = casts({ ...caught, p: { ...caught.p, hand: [mine('disenchant')], mana: { ...caught.p.mana, W: 5, C: 5 } } }, 'p-disenchant', 'p-wall_of_nets');
    expect(freed.o.bf).toEqual([]);
  });

  it('returns what it can: lands with Sacred Ground, several creatures with Scapegoat', () => {
    const ruined = casts(at({ active: 'o', p: [mine('sacred_ground'), mine('forest')], oHand: ['stone_rain'] }), 'o-stone_rain', 'p-forest', {}, 'o');
    expect(ids(ruined.p.bf)).toEqual(['p-sacred_ground', 'p-forest']);
    const home = casts(table(['hill_giant', 'grizzly_bears', 'craw_wurm'], { hand: ['scapegoat'] }), 'p-scapegoat', 'p-hill_giant', { additionalCostIid: 'p-craw_wurm', moreTgts: ['p-grizzly_bears'] });
    expect([ids(home.p.hand).sort(), home.p.bf]).toEqual([['p-grizzly_bears', 'p-hill_giant'], []]);
  });

  it('finds cards with Sacred Guide and Welkin Hawk, and puts Avenging Angel on top', () => {
    const s = table(['sacred_guide', 'welkin_hawk', 'avenging_angel'], { hand: ['terror'] });
    s.p.lib = [...s.p.lib.slice(0, 2), mine('healing_salve'), mine('welkin_hawk', { iid: 'other' }), ...s.p.lib.slice(2)];
    const dug = use(s, 'p-sacred_guide', null, { abilityId: s.p.bf[0].activatedAbilities?.[0].id });
    expect([ids(dug.p.hand), dug.p.exile.length]).toEqual([['p-terror', 'p-healing_salve'], 2]);
    expect(ids(answer(answer(casts(s, 'p-terror', 'p-welkin_hawk'), 'yes'), 'other').p.hand)).toEqual(['other']);
    expect(answer(casts(s, 'p-terror', 'p-avenging_angel'), 'yes').p.lib[0].iid).toBe('p-avenging_angel');
    expect(ids(answer(casts(s, 'p-terror', 'p-avenging_angel'), 'no').p.gy)).toContain('p-avenging_angel');
  });

  it('works in the upkeep with Spirit Mirror and Zealots en-Dal', () => {
    const upkeep = own => to(at({ active: 'o', phase: PHASE.END, p: own.map(id => mine(id)) }), PHASE.UPKEEP);
    const first = upkeep(['spirit_mirror']);
    expect(first.p.bf.filter(c => c.isToken).map(c => c.name)).toEqual(['Reflection']);
    const broken = use(first, 'p-spirit_mirror', first.p.bf[1].iid, { abilityId: first.p.bf[0].activatedAbilities?.[0].id });
    expect(broken.p.bf).toHaveLength(1);
    expect([upkeep(['zealots_en_dal', 'forest']).p.life, upkeep(['zealots_en_dal', 'hill_giant']).p.life]).toEqual([21, 20]);
  });

  it('returns Flickering Ward to the hand', () => {
    const worn = casts(table(['hill_giant'], { hand: ['flickering_ward'] }), 'p-flickering_ward', 'p-hill_giant');
    const warded = worn.pendingChoice ? answer(worn, 'R') : worn;
    expect(find(warded, 'p-hill_giant').enchantments).toHaveLength(1);
  });

  describe('the AI', () => {
    const plan = s => { const a = planAbility(s); return a && [a.sourceId, a.targets?.[0] ?? null]; };
    const mineAll = list => list.map(id => mine(id));
    const fight = (o, p, blocks = {}, more = {}) => at({ phase: PHASE.COMBAT_AFTER_BLOCKERS, o: o.map(id => theirs(id)), p: mineAll(p), fights: p.map(id => [`p-${id}`, blocks[id] ?? null]), ...more });
    const sent = (o, p, blocks) => at({ active: 'o', phase: PHASE.COMBAT_AFTER_BLOCKERS, o: o.map(id => theirs(id)), p: mineAll(p), fights: [[`o-${o[0]}`, blocks ?? null]] });
    const main = (o, p = [], more = {}) => at({ active: 'o', o: o.map(id => (id.iid ? id : theirs(id))), p: mineAll(p), ...more });
    const bolt = (id, tgt, more) => cast(at({ hand: [id], ...more }), `p-${id}`, tgt);

    it.each([
      ['stops a big attacker with Safeguard', () => fight(['safeguard'], ['craw_wurm']), ['o-safeguard', 'p-craw_wurm']],
      ['takes a dying attacker back with Reconnaissance', () => sent(['hill_giant', 'reconnaissance'], ['craw_wurm'], 'p-craw_wurm'), ['o-reconnaissance', 'o-hill_giant']],
      ['lets a winning attacker fight on', () => sent(['craw_wurm', 'reconnaissance'], ['hill_giant'], 'p-hill_giant'), null],
      ['protects Knight of Dawn from a burn spell', () => bolt('shock', 'o-knight_of_dawn', { o: [theirs('knight_of_dawn')] }), ['o-knight_of_dawn', null]],
      ['stops the damage of a red creature with Penance', () => fight(['penance'], ['hill_giant'], {}, { oHand: ['forest'] }), ['o-penance', null]],
      ['gives orders with Oracle en-Vec', () => main(['oracle_en_vec'], ['hill_giant']), ['o-oracle_en_vec', 'p']],
      ['leaves Oracle en-Vec alone if nobody can be ordered', () => main(['oracle_en_vec']), null],
      ['draws seven cards with Pursuit of Knowledge', () => main([theirs('pursuit_of_knowledge', { counters: { STUDY: 3 } })]), ['o-pursuit_of_knowledge', null]],
      ['sacrifices a dying Sacred Guide', () => fight(['sacred_guide'], ['craw_wurm'], { craw_wurm: 'o-sacred_guide' }), ['o-sacred_guide', null]],
      ['keeps its own Reflection', () => { const s = main(['spirit_mirror']); s.o.bf.push(theirs('hill_giant', { name: 'Reflection', subtype: 'Reflection', isToken: true })); return s; }, null],
      ['mutes a burn spell with Hidden Retreat', () => bolt('lightning_bolt', 'o', { o: [theirs('hidden_retreat')], oHand: ['forest'], oLife: 3 }), ['o-hidden_retreat', expect.any(String)]],
    ])('%s', (_, board, expected) => expect(plan(board())).toEqual(expected));

    it('casts the white spells where they help', () => {
      const targets = (id, s) => spellTargets(theirs(id), s, 3);
      expect(targets('kor_chant', fight(['pearled_unicorn'], ['hill_giant', 'grizzly_bears'], { hill_giant: 'o-pearled_unicorn' }))).toEqual(['o-pearled_unicorn']);
      expect(targets('temper', fight(['serra_angel'], ['craw_wurm'], { craw_wurm: 'o-serra_angel' }))).toEqual(['o-serra_angel']);
      const swept = bolt('wrath_of_god', null, { o: [theirs('serra_angel'), theirs('grizzly_bears')] });
      expect([targets('scapegoat', swept), castExtras(theirs('scapegoat'), ['o-serra_angel'], swept).additionalCostIid]).toEqual([['o-serra_angel'], 'o-grizzly_bears']);
      expect(targets('cataclysm', main(['serra_angel'], ['hill_giant', 'craw_wurm', 'grizzly_bears', 'forest', 'swamp']))).toEqual([]);
      expect(targets('cataclysm', main(['hill_giant', 'craw_wurm', 'grizzly_bears'], ['serra_angel']))).toBeNull();
    });

    it('answers the questions of the white cards', () => {
      const asks = s => chooseOption(s.pendingChoice, s);
      const knight = resolve(go(bolt('shock', 'o-knight_of_dawn', { o: [theirs('knight_of_dawn')] }), { type: 'ACTIVATE_ABILITY', who: 'o', iid: 'o-knight_of_dawn', abilityId: 'knight_of_dawn_protect' }));
      expect([asks(knight), ids(answer(knight, asks(knight)).o.bf)]).toEqual(['R', ['o-knight_of_dawn']]);
      const kept = casts(table(['o-hill_giant', 'o-craw_wurm'], { hand: ['cataclysm'] }), 'p-cataclysm');
      expect(asks(kept)).toBe('o-craw_wurm');
      const ordered = use(table(['oracle_en_vec', 'o-craw_wurm', 'grizzly_bears']), 'p-oracle_en_vec', 'o', { abilityId: 'oracle_en_vec_orders' });
      expect(asks(ordered)).toBe('o-craw_wurm');
    });
  });
});

describe('The blue cards of Tempest with rules of their own', () => {
  const to = (s, phase) => resolve(advanceTo(s, phase));
  const ability = (id, n = 0) => ({ abilityId: CARD_DB_TEMPEST.find(c => c.id === id).activatedAbilities[n].id });
  const board = s => [ids(s.p.bf), ids(s.o.bf)];
  const lib = (s, ...cards) => { s.p.lib = [...cards.map(id => mine(id)), ...s.p.lib.slice(0, 5)]; return s; };
  const attack = (s, ...who) => who.reduce((t, id) => go(t, { type: 'DECLARE_ATTACKER', iid: id }), s);

  it('draws and sorts cards with Dream Cache, Intuition, Mana Severance, Ransack and Precognition', () => {
    const cached = answer(answer(answer(casts(table([], { hand: ['dream_cache', 'shock', 'leap'] }), 'p-dream_cache'), 'BOTTOM'), 'p-shock'), 'p-leap');
    expect([cached.p.hand.length, ids(cached.p.lib.slice(-2))]).toEqual([3, ['p-shock', 'p-leap']]);
    let found = casts(lib(table([], { hand: ['intuition'] }), 'shock', 'leap', 'terror'), 'p-intuition', 'o');
    for (const id of ['p-shock', 'p-leap', 'p-terror']) found = answer(found, id);
    expect(found.pendingChoice).toMatchObject({ kind: 'intuitionGive', controller: 'o' });
    found = answer(found, 'p-leap');
    expect([ids(found.p.hand), ids(found.p.gy).sort()]).toEqual([['p-leap'], ['p-intuition', 'p-shock', 'p-terror']]);
    const bare = answer(casts(lib(table([], { hand: ['mana_severance'] }), 'shock'), 'p-mana_severance'), 'ALL');
    expect([ids(bare.p.lib), bare.p.exile.length]).toEqual([['p-shock'], 5]);
    const s = lib(table([], { hand: ['ransack'] }), 'shock', 'leap', 'terror', 'disenchant', 'giant_growth');
    const sorted = ['p-leap', 'p-shock', 'NONE', 'p-giant_growth', 'p-terror'].reduce(answer, casts(s, 'p-ransack', 'p'));
    expect([ids(sorted.p.lib.slice(0, 3)), ids(sorted.p.lib.slice(-2))]).toEqual([['p-giant_growth', 'p-terror', 'p-disenchant'], ['p-leap', 'p-shock']]);
    const upkeep = to(at({ active: 'o', phase: PHASE.END, p: [mine('precognition')] }), PHASE.UPKEEP);
    expect(upkeep.pendingChoice.kind).toBe('foretell');
    expect(answer(upkeep, 'BOTTOM').o.lib.at(-1).iid).toBe(upkeep.o.lib[0].iid);
  });

  it('skips the next turn after Meditate', () => {
    const s = casts(table([], { hand: ['meditate'] }), 'p-meditate');
    const theirTurn = to(s, PHASE.UPKEEP);
    const next = to(theirTurn, PHASE.UPKEEP);
    expect([s.p.hand.length, theirTurn.active, next.active, next.turn > theirTurn.turn, to(next, PHASE.UPKEEP).active]).toEqual([4, 'o', 'o', true, 'p']);
  });

  it('counters an ability with Interdict, and stops the permanent for the turn', () => {
    const shot = go(at({ active: 'o', hand: ['interdict'], o: [theirs('fireslinger')] }), { type: 'ACTIVATE_ABILITY', who: 'o', iid: 'o-fireslinger', tgt: 'p' });
    const stopped = casts(shot, 'p-interdict', shot.stack[0].id);
    expect([stopped.p.life, stopped.p.hand.length]).toEqual([20, 1]);
    const again = s => use({ ...s, o: { ...s.o, bf: s.o.bf.map(c => ({ ...c, tapped: false })) } }, 'o-fireslinger', 'p', {}, 'o').p.life;
    expect([again(stopped), again(to(to(stopped, PHASE.UPKEEP), PHASE.UPKEEP))]).toEqual([20, 19]);
  });

  it('changes targets with Rebound and Silver Wyvern', () => {
    const shock = cast(at({ active: 'o', hand: ['rebound'], oHand: ['shock'] }), 'o-shock', 'p', {}, 'o');
    const back = casts(shock, 'p-rebound', shock.stack[0].id);
    expect([back.p.life, back.o.life]).toEqual([20, 18]);
    const bolt = cast(at({ active: 'o', p: [mine('silver_wyvern')], o: [theirs('grizzly_bears')], oHand: ['lightning_bolt'] }), 'o-lightning_bolt', 'p-silver_wyvern', {}, 'o');
    const asked = use(bolt, 'p-silver_wyvern', bolt.stack[0].id, ability('silver_wyvern'));
    const options = asked.pendingChoice.options.map(o => o.id);
    expect(options.every(id => id.endsWith('grizzly_bears'))).toBe(true);
    expect(board(answer(asked, options[0]))).toEqual([['p-silver_wyvern'], []]);
  });

  it('changes control with Legacy\'s Allure, Legerdemain, Rootwater Matriarch, Steal Enchantment and Reins of Power', () => {
    const allure = counters => at({ p: [mine('legacys_allure', { counters: { TREASURE: counters } })], o: [theirs('grizzly_bears')] });
    expect([1, 2].map(n => board(use(allure(n), 'p-legacys_allure', 'o-grizzly_bears', ability('legacys_allure'))))).toEqual([[[], ['o-grizzly_bears']], [['o-grizzly_bears'], []]]); // Too big with one counter
    const swap = casts(table(['sol_ring', 'grizzly_bears', 'o-hill_giant', 'o-forest'], { hand: ['legerdemain'] }), 'p-legerdemain', 'o-hill_giant');
    expect(swap.pendingChoice.options.map(o => o.id)).toEqual(['p-grizzly_bears']);
    expect(board(answer(swap, 'p-grizzly_bears')).map(l => [...l].sort())).toEqual([['o-hill_giant', 'p-sol_ring'], ['o-forest', 'p-grizzly_bears']]);
    // The creature goes back once nothing enchants it any more.
    const worn = casts(table(['rootwater_matriarch', 'o-hill_giant'], { hand: ['pacifism', 'disenchant'] }), 'p-pacifism', 'o-hill_giant');
    const held = use(worn, 'p-rootwater_matriarch', 'o-hill_giant', ability('rootwater_matriarch'));
    expect(ids(held.p.bf)).toContain('o-hill_giant');
    expect(ids(casts(held, 'p-disenchant', 'p-pacifism').o.bf)).toEqual(['o-hill_giant']);
    expect(ids(casts(table(['o-propaganda'], { hand: ['steal_enchantment'] }), 'p-steal_enchantment', 'o-propaganda').p.bf)).toContain('o-propaganda');
    const reins = casts(at({ hand: ['reins_of_power'], p: [mine('grizzly_bears')], o: [theirs('hill_giant', { tapped: true, summoningSick: true })] }), 'p-reins_of_power', 'o');
    expect([board(reins), find(reins, 'o-hill_giant').tapped]).toEqual([[['o-hill_giant'], ['p-grizzly_bears']], false]);
    expect(to(attack(to(reins, PHASE.COMBAT_ATTACKERS), 'o-hill_giant'), PHASE.COMBAT_END).o.life).toBe(17);
    expect(board(to(reins, PHASE.UPKEEP))).toEqual([['p-grizzly_bears'], ['o-hill_giant']]);
  });

  it('asks two mana for each attacker with Propaganda', () => {
    const s = at({ phase: PHASE.COMBAT_ATTACKERS, mana: 0, p: [mine('hill_giant'), mine('grizzly_bears'), ...many(mine('forest'), 3)], o: [theirs('propaganda')] });
    const sent = attack(s, 'p-hill_giant', 'p-grizzly_bears');
    expect([sent.attackers, sent.p.bf.filter(c => c.id === 'forest' && c.tapped).length]).toEqual([['p-hill_giant'], 2]);
    // Artifacts pay what the lands can't.
    const jewels = { ...s, p: { ...s.p, bf: [...s.p.bf, mine('mox_jet')] } };
    const both = attack(jewels, 'p-hill_giant', 'p-grizzly_bears');
    expect([both.attackers.length, both.p.bf.filter(c => c.tapped && !c.attacking).length, Object.values(both.p.mana).every(n => n === 0)]).toEqual([2, 4, true]);
  });

  it('takes the keywords of the opponent\'s creatures with Escaped Shapeshifter, and copies with Unstable Shapeshifter', () => {
    const s = table(['escaped_shapeshifter', 'o-air_elemental', 'o-white_knight']);
    expect([words(s, 'p-escaped_shapeshifter').sort(), words(table(['escaped_shapeshifter', 'air_elemental']), 'p-escaped_shapeshifter')]).toEqual([['FIRST_STRIKE', 'FLYING'], []]);
    const first = casts(table(['unstable_shapeshifter'], { hand: ['hill_giant', 'grizzly_bears'] }), 'p-hill_giant');
    expect([find(first, 'p-unstable_shapeshifter').name, size(first, 'p-unstable_shapeshifter')]).toEqual(['Hill Giant', [3, 3]]);
    expect(size(casts(first, 'p-grizzly_bears'), 'p-unstable_shapeshifter')).toEqual([2, 2]);
  });

  it('keeps the limits of Fylamarid, Dream Prowler, Walking Dream, Skyshroud Condor and Rootwater Shaman', () => {
    const fly = table(['fylamarid', 'o-air_elemental', 'o-serra_angel']);
    const blocks = (s, foe, own) => canBlockDuel(find(s, foe), find(s, own), s.o.bf, s);
    const painted = use(fly, 'p-fylamarid', 'o-serra_angel', ability('fylamarid'));
    expect([blocks(fly, 'o-air_elemental', 'p-fylamarid'), blocks(fly, 'o-serra_angel', 'p-fylamarid'), blocks(painted, 'o-serra_angel', 'p-fylamarid')]).toEqual([false, true, false]);
    const prowl = (...who) => attack(table(['dream_prowler', 'hill_giant', 'o-grizzly_bears'], { phase: PHASE.COMBAT_ATTACKERS }), ...who);
    expect([prowl('p-dream_prowler'), prowl('p-dream_prowler', 'p-hill_giant')].map(s => blocks(s, 'o-grizzly_bears', 'p-dream_prowler'))).toEqual([false, true]);
    const sleeps = foes => find(to(at({ active: 'o', phase: PHASE.END, p: [mine('walking_dream', { tapped: true })], o: many(theirs('grizzly_bears'), foes) }), PHASE.UPKEEP), 'p-walking_dream').tapped;
    expect([sleeps(1), sleeps(2)]).toEqual([false, true]);
    const s = table([], { hand: ['skyshroud_condor', 'shock'] });
    expect([casts(s, 'p-skyshroud_condor').p.bf.length, casts(casts(s, 'p-shock', 'o'), 'p-skyshroud_condor').p.bf.length]).toEqual([0, 1]);
    const late = own => casts(at({ active: 'o', p: own.map(id => mine(id)), hand: ['pacifism'], o: [theirs('hill_giant')] }), 'p-pacifism', 'o-hill_giant').p.hand.length;
    expect([late([]), late(['rootwater_shaman'])]).toEqual([1, 0]);
  });

  it('holds a creature with Volrath\'s Curse until its controller sacrifices a permanent', () => {
    const s = casts(at({ hand: ['volraths_curse'], o: [theirs('fireslinger'), theirs('forest')], p: [mine('grizzly_bears')] }), 'p-volraths_curse', 'o-fireslinger');
    const shoots = t => use(t, 'o-fireslinger', 'p', {}, 'o').p.life;
    expect([shoots(s), canBlockDuel(find(s, 'o-fireslinger'), find(s, 'p-grizzly_bears'), s.o.bf, s)]).toEqual([20, false]);
    const free = use(s, 'p-volraths_curse', null, { ...ability('volraths_curse'), sacIid: 'o-forest' }, 'o');
    expect([ids(free.o.gy), shoots(free), canBlockDuel(find(free, 'o-fireslinger'), find(free, 'p-grizzly_bears'), free.o.bf, free)]).toEqual([['o-forest'], 19, true]);
    expect(use(s, 'p-volraths_curse', null, ability('volraths_curse', 1)).p.hand).toHaveLength(1);
  });

  it('sends Contempt and Cunning away after the fight', () => {
    const fought = id => to(attack(to(casts(table(['grizzly_bears'], { hand: [id] }), `p-${id}`, 'p-grizzly_bears'), PHASE.COMBAT_ATTACKERS), 'p-grizzly_bears'), PHASE.MAIN_2);
    expect(ids(fought('contempt').p.hand).sort()).toEqual(['p-contempt', 'p-grizzly_bears']);
    const cunning = fought('cunning');
    expect([cunning.o.life, size(cunning, 'p-grizzly_bears')]).toEqual([15, [5, 5]]);
    const after = to(cunning, PHASE.UPKEEP);
    expect([size(after, 'p-grizzly_bears'), ids(after.p.gy)]).toEqual([[2, 2], ['p-cunning']]);
  });

  it('notices spells with Hesitation, Mana Breach, Equilibrium and Mirozel', () => {
    const met = casts(at({ hand: ['grizzly_bears'], o: [theirs('hesitation')] }), 'p-grizzly_bears');
    expect([board(met), ids(met.p.gy)]).toEqual([[[], []], ['p-grizzly_bears']]);
    const breach = casts(table(['o-mana_breach', 'forest', 'island'], { hand: ['grizzly_bears'] }), 'p-grizzly_bears');
    expect(breach.pendingChoice).toMatchObject({ kind: 'returnLand', controller: 'p' });
    expect(ids(answer(breach, 'p-island').p.hand)).toEqual(['p-island']);
    const offered = casts(table(['equilibrium', 'o-hill_giant'], { hand: ['grizzly_bears'] }), 'p-grizzly_bears');
    expect(offered.pendingChoice.kind).toBe('payForScript');
    const aimed = answer(offered, 'PAY');
    expect(ids((aimed.pendingChoice ? answer(aimed, 'o-hill_giant') : aimed).o.hand)).toEqual(['o-hill_giant']);
    expect(ids(casts(table(['mirozel'], { hand: ['shock'] }), 'p-shock', 'p-mirozel').p.hand)).toEqual(['p-mirozel']);
  });

  it('keeps creatures tapped with Intruder Alarm until another one enters', () => {
    const s = to(at({ active: 'o', phase: PHASE.END, hand: ['grizzly_bears'], p: [mine('intruder_alarm'), mine('hill_giant', { tapped: true }), mine('forest', { tapped: true })] }), PHASE.MAIN_1);
    const entered = casts({ ...s, p: { ...s.p, mana: { ...s.p.mana, G: 2, C: 2 } } }, 'p-grizzly_bears');
    expect([s, entered].map(t => ['p-hill_giant', 'p-forest'].map(id => find(t, id).tapped))).toEqual([[true, false], [false, false]]);
  });

  it('takes the prices of Fade Away, Aether Tide, Mask of the Mimic and Tradewind Rider', () => {
    const fade = casts(table(['grizzly_bears', 'hill_giant', 'forest', 'o-craw_wurm'], { hand: ['fade_away'] }), 'p-fade_away');
    const gone = ['1', 'p-forest', '0'].reduce((s, id) => (s.pendingChoice ? answer(s, id) : s), fade);
    expect(board(gone)).toEqual([['p-grizzly_bears', 'p-hill_giant'], []]);
    const tide = casts(table(['o-hill_giant', 'o-craw_wurm'], { hand: ['aether_tide', 'grizzly_bears', 'air_elemental'] }), 'p-aether_tide', 'o-hill_giant', { xVal: 2, moreTgts: ['o-craw_wurm'], discards: ['p-grizzly_bears', 'p-air_elemental'] });
    expect([tide.o.bf, ids(tide.p.hand)]).toEqual([[], []]);
    const mimic = casts(lib(table(['grizzly_bears', 'o-craw_wurm'], { hand: ['mask_of_the_mimic'] }), 'shock', 'craw_wurm'), 'p-mask_of_the_mimic', 'o-craw_wurm', { additionalCostIid: 'p-grizzly_bears' });
    expect(mimic.pendingChoice.options.map(o => o.id).filter(id => id !== 'NONE')).toEqual(['p-craw_wurm']);
    expect(ids(answer(mimic, 'p-craw_wurm').p.bf)).toEqual(['p-craw_wurm']);
    const rider = use(table(['tradewind_rider', 'grizzly_bears', 'hill_giant', 'o-forest']), 'p-tradewind_rider', 'o-forest', { ...ability('tradewind_rider'), sacIid: 'p-grizzly_bears', sacIid2: 'p-hill_giant' });
    expect([rider.o.bf.length, rider.p.bf.every(c => c.tapped)]).toEqual([0, true]);
  });

  it('turns a land into an Island with Tidal Warrior', () => {
    const s = use(table(['tidal_warrior', 'segovian_leviathan', 'o-forest', 'o-hill_giant']), 'p-tidal_warrior', 'o-forest', ability('tidal_warrior'));
    expect(canBlockDuel(find(s, 'o-hill_giant'), find(s, 'p-segovian_leviathan'), s.o.bf, s)).toBe(false);
  });

  describe('the AI', () => {
    const plan = s => { const a = planAbility(s); return a && [a.sourceId, a.targets?.[0] ?? null]; };
    const main = (o, p = [], more = {}) => at({ active: 'o', o: o.map(id => (id.iid ? id : theirs(id))), p: p.map(id => (id.iid ? id : mine(id))), ...more });
    const targets = (id, s, x = null) => spellTargets(theirs(id), s, x);
    const bolt = (id, tgt, more) => cast(at({ hand: [id], ...more }), `p-${id}`, tgt);
    const asks = s => chooseOption(s.pendingChoice, s);

    it.each([
      ['takes a big creature with Legacy\'s Allure', () => main([theirs('legacys_allure', { counters: { TREASURE: 4 } })], ['serra_angel', 'grizzly_bears']), ['o-legacys_allure', 'p-serra_angel']],
      ['waits with one treasure counter', () => main([theirs('legacys_allure', { counters: { TREASURE: 1 } })], ['serra_angel', 'savannah_lions']), null],
      ['takes an enchanted creature with Rootwater Matriarch', () => main(['rootwater_matriarch'], [mine('hill_giant', { enchantments: [{ iid: 'x', name: 'Leap', mod: {}, controller: 'p' }] }), 'serra_angel']), ['o-rootwater_matriarch', 'p-hill_giant']],
      ['returns the best permanent with Tradewind Rider', () => main(['tradewind_rider', 'grizzly_bears', 'wall_of_wood'], ['serra_angel']), ['o-tradewind_rider', 'p-serra_angel']],
      ['sends a burn spell on with Silver Wyvern', () => bolt('lightning_bolt', 'o-silver_wyvern', { o: [theirs('silver_wyvern')], p: [mine('hill_giant')] }), ['o-silver_wyvern', expect.any(String)]],
      ['makes an Island for an islandwalker', () => main(['tidal_warrior', 'segovian_leviathan'], ['forest', 'hill_giant']), ['o-tidal_warrior', 'p-forest']],
      ['keeps its permanents from Volrath\'s Curse', () => resolve(cast(main(['hill_giant', 'forest'], ['wall_of_stone'], { hand: ['volraths_curse'] }), 'p-volraths_curse', 'o-hill_giant')), null],
    ])('%s', (_, board, expected) => expect(plan(board())).toEqual(expected));

    it('casts the blue spells where they help', () => {
      expect(targets('rebound', bolt('lightning_bolt', 'o', {}))).toEqual([expect.any(String)]);
      expect(targets('rebound', bolt('lightning_bolt', 'o-hill_giant', { o: [theirs('hill_giant')] }))).toBeNull();
      expect(targets('legerdemain', main(['savannah_lions'], ['serra_angel']))).toEqual(['p-serra_angel']);
      expect(targets('legerdemain', main(['serra_angel'], ['savannah_lions']))).toBeNull();
      expect(permanentTargets(theirs('volraths_curse'), main([], ['serra_angel', 'savannah_lions']))).toEqual(['p-serra_angel']);
      expect(permanentTargets(theirs('steal_enchantment'), main([], ['propaganda']))).toEqual(['p-propaganda']);
      const killing = main(['savannah_lions'], ['craw_wurm', 'craw_wurm'].map((id, i) => mine(id, { iid: `w${i}` })), { pLife: 6 });
      expect([targets('reins_of_power', killing), targets('reins_of_power', main(['savannah_lions'], ['craw_wurm']))]).toEqual([['p'], null]);
      const tide = main(['hill_giant'], ['serra_angel'], { pLife: 3, oHand: ['craw_wurm'] });
      expect([targets('aether_tide', tide, 1), castExtras(theirs('aether_tide'), ['p-serra_angel'], tide).discards]).toEqual([['p-serra_angel'], ['o-craw_wurm']]);
      const mimic = main(['savannah_lions'], ['craw_wurm']);
      mimic.o.lib[3] = theirs('craw_wurm');
      expect([targets('mask_of_the_mimic', mimic), castExtras(theirs('mask_of_the_mimic'), ['p-craw_wurm'], mimic).additionalCostIid]).toEqual([['p-craw_wurm'], 'o-savannah_lions']);
      const quiet = { ...main([], []), phase: PHASE.MAIN_2 };
      expect([targets('meditate', quiet), targets('meditate', { ...main([], ['craw_wurm', 'serra_angel']), phase: PHASE.MAIN_2 })]).toEqual([[], null]);
    });

    it('attacks only with what it can pay for under Propaganda', () => {
      const s = at({ active: 'o', phase: PHASE.COMBAT_ATTACKERS, mana: 0, p: [mine('propaganda')], o: [theirs('craw_wurm'), theirs('hill_giant'), ...many(theirs('forest'), 3)], pLife: 5 });
      expect(aiDecide(s).filter(a => a.type === 'DECLARE_ATTACKER').map(a => a.iid)).toEqual(['o-craw_wurm']);
    });

    it('answers the questions of the blue cards', () => {
      const breach = casts(at({ active: 'o', p: [mine('mana_breach')], o: [theirs('forest'), theirs('island', { tapped: true })], oHand: ['grizzly_bears'] }), 'o-grizzly_bears', null, {}, 'o');
      expect(asks(breach)).toBe('o-island');
      const s = at({ hand: ['intuition'] });
      s.p.lib = ['craw_wurm', 'forest', 'shock'].map(id => mine(id));
      const given = ['p-craw_wurm', 'p-forest', 'p-shock'].reduce(answer, casts(s, 'p-intuition', 'o'));
      expect(asks(given)).toBe('p-forest');
      const fade = at({ active: 'o', mana: 0, o: [theirs('serra_angel'), theirs('hill_giant'), theirs('forest', { tapped: true })], oHand: ['fade_away'] });
      fade.o.mana = { ...fade.o.mana, U: 1, C: 3 }; // One is left to pay with.
      let t = casts(fade, 'o-fade_away', null, {}, 'o');
      for (let i = 0; t.pendingChoice && i < 6; i++) t = answer(t, asks(t));
      expect(ids(t.o.bf)).toEqual(['o-serra_angel', 'o-hill_giant']);
    });
  });
});

describe('The black cards of Tempest with rules of their own', () => {
  const to = (s, phase) => resolve(advanceTo(s, phase));
  const ability = (id, n = 0) => ({ abilityId: CARD_DB_TEMPEST.find(c => c.id === id).activatedAbilities[n].id });
  const board = s => [ids(s.p.bf), ids(s.o.bf)];
  const attack = (s, ...who) => who.reduce((t, id) => go(t, { type: 'DECLARE_ATTACKER', iid: id }), s);
  /** The player's next upkeep, with these in play. */
  const upkeep = (own, more = {}) => to(at({ active: 'o', phase: PHASE.END, p: own.map(c => (c.iid ? c : mine(c))), ...more }), PHASE.UPKEEP);

  it('discards and takes cards with Abandon Hope, Thrull Surgeon and Mind Maggots', () => {
    const hope = casts(at({ hand: ['abandon_hope', 'shock', 'leap', 'terror'], oHand: ['hill_giant', 'sol_ring', 'forest'] }), 'p-abandon_hope', 'o', { xVal: 2, discards: ['p-shock', 'p-leap'] });
    expect([ids(hope.p.hand), hope.pendingChoice.prompt]).toEqual([['p-terror'], 'Abandon Hope: choose a card to discard (2 to go)']);
    expect(ids(['o-hill_giant', 'o-forest'].reduce(answer, hope).o.hand)).toEqual(['o-sol_ring']);
    expect(casts(at({ hand: ['abandon_hope', 'shock'], oHand: ['forest'] }), 'p-abandon_hope', 'o', { xVal: 2, discards: ['p-shock'] }).p.hand).toHaveLength(2); // Too few
    const surgeon = use(at({ p: [mine('thrull_surgeon')], oHand: ['hill_giant', 'forest'] }), 'p-thrull_surgeon', 'o', ability('thrull_surgeon'));
    expect([ids(answer(surgeon, 'o-hill_giant').o.hand), ids(surgeon.p.gy)]).toEqual([['o-forest'], ['p-thrull_surgeon']]);
    const maggots = casts(at({ hand: ['mind_maggots', 'hill_giant', 'grizzly_bears', 'shock'] }), 'p-mind_maggots');
    expect(maggots.pendingChoice.options.map(o => o.id)).toEqual(['p-hill_giant', 'p-grizzly_bears', 'NONE']);
    expect(size(answer(answer(maggots, 'p-hill_giant'), 'NONE'), 'p-mind_maggots')).toEqual([4, 4]);
  });

  it('marks and kills with Bounty Hunter, and pays twice the mana value with Plaguebearer', () => {
    const marked = use(table(['bounty_hunter', 'o-hill_giant']), 'p-bounty_hunter', 'o-hill_giant', ability('bounty_hunter'));
    const ready = { ...marked, p: { ...marked.p, bf: marked.p.bf.map(c => ({ ...c, tapped: false })) } };
    expect([marked, ready].map(s => use(s, 'p-bounty_hunter', 'o-hill_giant', ability('bounty_hunter', 1)).o.bf.length)).toEqual([1, 0]);
    const plague = C => { const s = at({ mana: 0, p: [mine('plaguebearer')], o: [theirs('grizzly_bears')] }); s.p.mana = { ...s.p.mana, B: 1, C }; return use(s, 'p-plaguebearer', 'o-grizzly_bears', ability('plaguebearer')).o.bf.length; };
    expect([plague(3), plague(4)]).toEqual([1, 0]);
  });

  it('exiles itself and a creature with Carrionette, unless {2} is paid, and only from the graveyard', () => {
    const grave = more => at({ pGy: ['carrionette'].map(id => mine(id)), o: [theirs('hill_giant')], ...more });
    const asked = use(grave(), 'p-carrionette', 'o-hill_giant', ability('carrionette'));
    expect(asked.pendingChoice).toMatchObject({ kind: 'exileUnless', controller: 'o' });
    const [paid, not] = ['PAY', 'NO'].map(id => answer(asked, id));
    expect([paid, not].map(s => [s.o.bf.length, ids(s.p.gy), ids(s.p.exile)])).toEqual([[1, ['p-carrionette'], []], [0, [], ['p-carrionette']]]);
    expect(use(table(['carrionette', 'o-hill_giant']), 'p-carrionette', 'o-hill_giant', ability('carrionette')).pendingChoice).toBeFalsy();
  });

  it('keeps what Coffin Queen raised for as long as she stays tapped', () => {
    const raised = use(at({ p: [mine('coffin_queen')], oGy: ['hill_giant'].map(id => theirs(id)), hand: ['shock'] }), 'p-coffin_queen', 'o-hill_giant', ability('coffin_queen'));
    expect(board(raised)).toEqual([['p-coffin_queen', 'o-hill_giant'], []]);
    expect(ids(to(raised, PHASE.UPKEEP).p.bf)).toContain('o-hill_giant');
    const killed = casts(raised, 'p-shock', 'p-coffin_queen');
    expect([board(killed), ids(killed.o.exile)]).toEqual([[[], []], ['o-hill_giant']]);
  });

  it('exiles one and grows the other with Cannibalize', () => {
    const asked = casts(table(['o-hill_giant', 'o-grizzly_bears'], { hand: ['cannibalize'] }), 'p-cannibalize', 'o-hill_giant', { moreTgts: ['o-grizzly_bears'] });
    const done = answer(asked, 'o-hill_giant');
    expect([ids(done.o.exile), size(done, 'o-grizzly_bears')]).toEqual([['o-hill_giant'], [4, 4]]);
  });

  it('destroys many with Dregs of Sorrow, Extinction and Living Death', () => {
    const dregs = casts(table(['o-hill_giant', 'o-grizzly_bears'], { hand: ['dregs_of_sorrow'] }), 'p-dregs_of_sorrow', 'o-hill_giant', { xVal: 2, moreTgts: ['o-grizzly_bears'] });
    expect([dregs.o.bf.length, dregs.p.hand.length]).toEqual([0, 2]);
    const asked = casts(table(['scathe_zombies', 'o-scathe_zombies', 'o-hill_giant', 'o-forest'], { hand: ['extinction'] }), 'p-extinction');
    expect(asked.pendingChoice.options).toEqual([{ id: 'Giant', label: 'Giant (1 of your opponent\'s)' }, { id: 'Zombie', label: 'Zombie (1 of yours, 1 of your opponent\'s)' }]);
    expect(board(answer(asked, 'Zombie'))).toEqual([[], ['o-hill_giant', 'o-forest']]);
    const swapped = casts(at({ hand: ['living_death'], p: [mine('hill_giant'), mine('forest')], pGy: ['craw_wurm', 'shock'].map(id => mine(id)), o: [theirs('grizzly_bears')], oGy: ['air_elemental'].map(id => theirs(id)) }), 'p-living_death');
    expect([board(swapped).map(l => l.sort()), ids(swapped.p.gy).sort(), ids(swapped.o.gy)]).toEqual([[['p-craw_wurm', 'p-forest'], ['o-air_elemental']], ['p-hill_giant', 'p-living_death', 'p-shock'], ['o-grizzly_bears']]);
  });

  it('makes creatures attack or die with Maddening Imp, only before combat in the opponent\'s turn', () => {
    const s = at({ active: 'o', phase: PHASE.UPKEEP, p: [mine('maddening_imp')], o: [theirs('hill_giant'), theirs('wall_of_stone')] });
    const mad = use(s, 'p-maddening_imp', null, ability('maddening_imp'));
    expect(find(mad, 'o-hill_giant').mustAttack).toBe(true);
    const idle = { ...mad, o: { ...mad.o, bf: mad.o.bf.map(c => ({ ...c, tapped: true })) } };
    expect(ids(to(idle, PHASE.UPKEEP).o.bf)).toEqual(['o-wall_of_stone']);
    expect(find(use(table(['maddening_imp', 'o-hill_giant']), 'p-maddening_imp', null, ability('maddening_imp')), 'p-maddening_imp').tapped).toBe(false);
  });

  it('keeps the upkeeps of Carnophage, Crovax, Kezzerdrix, Sarcomancy and Pit Spawn', () => {
    const phage = upkeep(['carnophage']);
    expect(['yes', 'no'].map(id => answer(phage, id)).map(s => [s.p.life, find(s, 'p-carnophage').tapped])).toEqual([[19, false], [20, true]]);
    const crovax = upkeep([mine('crovax_the_cursed', { counters: { P1P1: 4 } }), 'grizzly_bears']);
    expect([['p-grizzly_bears', 5], ['NONE', 3]].map(([id, n]) => size(answer(crovax, id), 'p-crovax_the_cursed')[0] === n)).toEqual([true, true]);
    expect([[], [theirs('grizzly_bears')]].map(o => upkeep(['kezzerdrix'], { o }).p.life)).toEqual([16, 20]);
    expect([upkeep(['sarcomancy']).p.life, upkeep(['sarcomancy'], { o: [theirs('scathe_zombies')] }).p.life]).toEqual([19, 20]);
    expect(casts(at({ hand: ['sarcomancy'] }), 'p-sarcomancy').p.bf.map(c => c.name)).toEqual(['Sarcomancy', 'Zombie']);
  });

  it('notices damage and deaths with Bellowing Fiend, Pit Spawn, Death Pits of Rath, Grave Pact and Mortuary', () => {
    const fought = (own, foe, more = []) => {
      const sent = to(attack(at({ phase: PHASE.COMBAT_ATTACKERS, p: [mine(own), ...more.map(id => mine(id))], o: [theirs(foe)] }), `p-${own}`), PHASE.COMBAT_BLOCKERS);
      return to(go(sent, { type: 'DECLARE_BLOCKER', blId: `o-${foe}`, attId: `p-${own}` }), PHASE.COMBAT_END);
    };
    const fiend = fought('bellowing_fiend', 'air_elemental');
    expect([fiend.p.life, fiend.o.life]).toEqual([17, 17]);
    expect(ids(fought('pit_spawn', 'wall_of_stone').o.exile)).toEqual(['o-wall_of_stone']);
    const pits = casts(table(['death_pits_of_rath', 'o-craw_wurm'], { hand: ['shock'] }), 'p-shock', 'o-craw_wurm');
    expect(pits.o.bf).toHaveLength(0);
    const pact = casts(table(['grave_pact', 'grizzly_bears', 'o-craw_wurm'], { hand: ['shock'] }), 'p-shock', 'p-grizzly_bears');
    expect(pact.o.bf).toHaveLength(0);
    const buried = casts(table(['mortuary', 'grizzly_bears'], { hand: ['shock'] }), 'p-shock', 'p-grizzly_bears');
    expect([buried.p.lib[0].iid, ids(buried.p.gy)]).toEqual(['p-grizzly_bears', ['p-shock']]);
  });

  it('counts for Minion of the Wastes, Revenant, Entropic Specter and Endless Scream', () => {
    const minion = casts(table([], { hand: ['minion_of_the_wastes'] }), 'p-minion_of_the_wastes');
    const paid = answer(minion, '7');
    expect([paid.p.life, size(paid, 'p-minion_of_the_wastes')]).toEqual([13, [7, 7]]);
    expect(size(at({ p: [mine('revenant')], pGy: ['hill_giant', 'shock', 'craw_wurm'].map(id => mine(id)) }), 'p-revenant')).toEqual([2, 2]);
    const scream = casts(table(['grizzly_bears'], { hand: ['endless_scream'] }), 'p-endless_scream', 'p-grizzly_bears', { xVal: 3 });
    expect(size(scream, 'p-grizzly_bears')).toEqual([5, 2]);
  });

  it('destroys a creature with Spinal Graft once something targets it', () => {
    const worn = casts(table(['grizzly_bears'], { hand: ['spinal_graft', 'leap'] }), 'p-spinal_graft', 'p-grizzly_bears');
    expect(size(worn, 'p-grizzly_bears')).toEqual([5, 5]);
    expect(casts(worn, 'p-leap', 'p-grizzly_bears').p.bf).toHaveLength(0);
  });

  it('grows Skeleton Scavengers each time they regenerate', () => {
    const s = at({ p: [mine('skeleton_scavengers', { counters: { P1P1: 2 } })], hand: ['shock'] });
    const shot = casts(use(s, 'p-skeleton_scavengers', null, ability('skeleton_scavengers')), 'p-shock', 'p-skeleton_scavengers');
    expect([find(shot, 'p-skeleton_scavengers').tapped, size(shot, 'p-skeleton_scavengers')]).toEqual([true, [3, 3]]);
  });

  it('draws for life with Necrologia in the own end step, and gives cards back with Death\'s Duet', () => {
    const s = at({ hand: ['necrologia'], phase: PHASE.END });
    const drawn = casts(s, 'p-necrologia', null, { xVal: 4 });
    expect([drawn.p.life, drawn.p.hand.length, casts(at({ hand: ['necrologia'] }), 'p-necrologia', null, { xVal: 4 }).p.life]).toEqual([16, 4, 20]);
    const duet = casts(at({ hand: ['deaths_duet'], pGy: ['hill_giant', 'grizzly_bears'].map(id => mine(id)) }), 'p-deaths_duet', 'p-hill_giant', { moreTgts: ['p-grizzly_bears'] });
    expect(ids(duet.p.hand).sort()).toEqual(['p-grizzly_bears', 'p-hill_giant']);
  });

  it('trades creatures with Recurring Nightmare, and locks a hand with Volrath\'s Dungeon', () => {
    const s = use(at({ p: [mine('recurring_nightmare'), mine('grizzly_bears')], pGy: ['craw_wurm'].map(id => mine(id)) }), 'p-recurring_nightmare', 'p-craw_wurm', { ...ability('recurring_nightmare'), sacIid: 'p-grizzly_bears' });
    expect([ids(s.p.bf), ids(s.p.hand), ids(s.p.gy)]).toEqual([['p-craw_wurm'], ['p-recurring_nightmare'], ['p-grizzly_bears']]);
    const lock = use(at({ p: [mine('volraths_dungeon')], hand: ['shock'], oHand: ['hill_giant', 'forest'] }), 'p-volraths_dungeon', 'o', { ...ability('volraths_dungeon', 1), sacIid: 'p-shock' });
    expect(answer(lock, 'o-forest').o.lib[0].iid).toBe('o-forest');
    const freed = use(at({ active: 'o', p: [mine('volraths_dungeon')] }), 'p-volraths_dungeon', null, ability('volraths_dungeon'), 'o');
    expect([freed.p.bf.length, freed.o.life]).toEqual([0, 15]);
  });

  describe('the AI', () => {
    const plan = s => { const a = planAbility(s); return a && [a.sourceId, a.targets?.[0] ?? null]; };
    const main = (o, p = [], more = {}) => at({ active: 'o', o: o.map(id => (id.iid ? id : theirs(id))), p: p.map(id => (id.iid ? id : mine(id))), ...more });
    const targets = (id, s, x = null) => spellTargets(theirs(id), s, x);
    const asks = s => chooseOption(s.pendingChoice, s);

    it.each([
      ['marks the best creature with Bounty Hunter', () => main(['bounty_hunter'], ['serra_angel', 'grizzly_bears']), ['o-bounty_hunter', 'p-serra_angel']],
      ['collects the bounty', () => main(['bounty_hunter'], [mine('serra_angel', { counters: { BOUNTY: 1 } })]), ['o-bounty_hunter', 'p-serra_angel']],
      ['uses Carrionette when the player can\'t pay', () => main([], ['serra_angel'], { oGy: ['carrionette'].map(id => theirs(id)) }), ['o-carrionette', 'p-serra_angel']],
      ['raises the best creature with Coffin Queen', () => main(['coffin_queen'], [], { pGy: ['serra_angel', 'savannah_lions'].map(id => mine(id)) }), ['o-coffin_queen', 'p-serra_angel']],
      ['kills what it can pay for with Plaguebearer', () => main(['plaguebearer'], ['serra_angel']), ['o-plaguebearer', 'p-serra_angel']],
      ['trades a small creature for a big one', () => main(['recurring_nightmare', 'savannah_lions'], [], { oGy: ['serra_angel'].map(id => theirs(id)) }), ['o-recurring_nightmare', 'o-serra_angel']],
      ['flies with Crovax past the blockers', () => main([theirs('crovax_the_cursed', { counters: { P1P1: 4 } })], ['hill_giant']), ['o-crovax_the_cursed', null]],
      ['pays life against the player\'s Dungeon', () => main([], ['volraths_dungeon'], { oHand: ['shock'] }), ['p-volraths_dungeon', null]],
    ])('%s', (_, state, expected) => expect(plan(state())).toEqual(expected));

    it('casts the black spells where they help', () => {
      const big = main(['savannah_lions'], ['serra_angel', 'grizzly_bears']);
      expect(targets('cannibalize', big)).toEqual(['p-serra_angel', 'p-grizzly_bears']);
      expect([targets('dregs_of_sorrow', big, 2), castExtras(theirs('dregs_of_sorrow'), ['p-serra_angel', 'p-grizzly_bears'], big)]).toEqual([['p-serra_angel', 'p-grizzly_bears'], { moreTgts: ['p-grizzly_bears'] }]);
      expect([targets('extinction', big), targets('extinction', main(['serra_angel'], ['serra_angel']))]).toEqual([[], null]);
      expect([targets('living_death', main([], ['serra_angel'], { oGy: ['craw_wurm'].map(id => theirs(id)) })), targets('living_death', main(['serra_angel'], []))]).toEqual([[], null]);
      const hope = main([...many(theirs('swamp'), 4)], [], { oHand: ['forest', 'abandon_hope'], hand: ['serra_angel'] });
      expect([targets('abandon_hope', hope, 1), castExtras(theirs('abandon_hope'), ['p'], hope, 1)]).toEqual([['p'], { discards: ['o-forest'] }]);
      const duet = main([], [], { oGy: ['craw_wurm', 'savannah_lions', 'serra_angel'].map(id => theirs(id)) });
      expect(targets('deaths_duet', duet).sort()).toEqual(['o-craw_wurm', 'o-serra_angel']);
      const late = at({ active: 'o', phase: PHASE.END, oHand: ['necrologia'] });
      expect(aiDecide(late).find(a => a.type === 'CAST_SPELL')).toMatchObject({ iid: 'o-necrologia', xVal: expect.any(Number) });
    });

    it('answers the questions of the black cards', () => {
      const death = casts(main(['scathe_zombies'], ['serra_angel', 'scathe_zombies'], { oHand: ['extinction'] }), 'o-extinction', null, {}, 'o');
      expect(asks(death)).toBe('Angel');
      const eaten = casts(main([], ['serra_angel', 'grizzly_bears'], { oHand: ['cannibalize'] }), 'o-cannibalize', 'p-serra_angel', { moreTgts: ['p-grizzly_bears'] }, 'o');
      expect(asks(eaten)).toBe('p-serra_angel');
      const ransomed = use(at({ pGy: ['carrionette'].map(id => mine(id)), o: [theirs('serra_angel'), ...many(theirs('plains'), 2)] }), 'p-carrionette', 'o-serra_angel', ability('carrionette'));
      expect(asks(ransomed)).toBe('PAY');
    });
  });
});

describe('The red cards of Tempest with rules of their own', () => {
  const ability = (id, n = 0) => ({ abilityId: CARD_DB_TEMPEST.find(c => c.id === id).activatedAbilities[n].id });
  /** The coin comes up like this for everything that `play` does. */
  const flip = (won, play) => { const coin = vi.spyOn(Math, 'random').mockReturnValue(won ? 0.9 : 0.1); try { return play(); } finally { coin.mockRestore(); } };
  const blocked = (p, o, more = {}) => at({ phase: PHASE.COMBAT_AFTER_BLOCKERS, p: [mine(p)], o: [theirs(o)], fights: [[`p-${p}`, `o-${o}`]], ...more });
  const upkeep = (p, more = {}) => resolve(advanceTo(at({ active: 'o', phase: PHASE.END, p, ...more }), PHASE.UPKEEP));

  it.each([
    ['apocalypse', ['hill_giant', 'o-forest'], null, {}, s => [s.p.bf.length, s.o.bf.length, s.p.hand.length, s.p.exile.length + s.o.exile.length], [0, 0, 0, 2]],
    ['flame_wave', ['hill_giant', 'o-hill_giant', 'o-air_elemental', 'o-wall_of_stone'], 'o', {}, s => [s.o.life, ids(s.o.bf), s.p.bf.length], [16, ['o-wall_of_stone'], 1]],
    ['mogg_infestation', ['o-hill_giant', 'o-air_elemental', 'o-forest'], 'o', {}, s => [s.o.bf.length, s.o.bf.filter(c => c.name === 'Goblin').length], [5, 4]],
    ['deadshot', ['craw_wurm', 'o-air_elemental'], 'p-craw_wurm', { moreTgts: ['o-air_elemental'] }, s => [find(s, 'p-craw_wurm').tapped, ids(s.o.bf)], [true, []]],
    ['rolling_thunder', ['o-hill_giant', 'o-savannah_lions'], 'o-hill_giant', { moreTgts: ['o-hill_giant', 'o-hill_giant', 'o-savannah_lions', 'o'] }, s => [ids(s.o.bf), s.o.life, s.p.mana.R], [[], 19, 7]],
  ])('casts %s', (id, board, tgt, more, seen, expected) => {
    expect(seen(casts(table(board, { hand: [id, 'forest'] }), `p-${id}`, tgt, more))).toEqual(expected);
  });

  it('counts Kindle in all graveyards, and pays for Scorched Earth with lands', () => {
    expect(casts(at({ hand: ['kindle'], pGy: [mine('kindle', { iid: 'k1' })], oGy: [theirs('kindle')] }), 'p-kindle', 'o').o.life).toBe(16);
    const s = at({ hand: ['scorched_earth', 'forest', 'swamp', 'shock'], o: [theirs('mountain'), theirs('island')] });
    const burnt = casts(s, 'p-scorched_earth', 'o-mountain', { moreTgts: ['o-island'], discards: ['p-forest', 'p-swamp'] });
    expect([burnt.o.bf.length, ids(burnt.p.hand)]).toEqual([0, ['p-shock']]);
    expect(casts(s, 'p-scorched_earth', 'o-mountain', { discards: ['p-shock'] }).o.bf).toHaveLength(2);
  });

  it('doubles all damage with Furnace of Rath, and doubles it twice with two', () => {
    const furnace = mine('furnace_of_rath');
    const shocked = p => casts(at({ hand: ['shock'], p }), 'p-shock', 'o').o.life;
    expect([shocked([furnace]), shocked([furnace, { ...furnace, iid: 'f2' }])]).toEqual([16, 12]);
    expect(resolve(advanceTo(at({ phase: PHASE.COMBAT_AFTER_BLOCKERS, p: [furnace, mine('hill_giant')], fights: [['p-hill_giant', null]] }), PHASE.COMBAT_DAMAGE)).o.life).toBe(14);
  });

  it('destroys what Blood Frenzy made stronger, and lets it be cast only before damage', () => {
    const s = casts(blocked('hill_giant', 'craw_wurm', { hand: ['blood_frenzy'] }), 'p-blood_frenzy', 'p-hill_giant');
    expect(size(s, 'p-hill_giant')).toEqual([7, 3]);
    const late = at({ phase: PHASE.COMBAT_AFTER_BLOCKERS, hand: ['blood_frenzy'], p: [mine('hill_giant')], fights: [['p-hill_giant', null]] });
    expect(resolve(advanceTo(casts(late, 'p-blood_frenzy', 'p-hill_giant'), PHASE.CLEANUP)).p.bf).toEqual([]);
    expect(cast({ ...late, phase: PHASE.MAIN_2 }, 'p-blood_frenzy', 'p-hill_giant').stack).toEqual([]);
  });

  it('flips coins for Chaotic Goo, Fighting Chance, Mogg Assassin and Wild Wurm', () => {
    const goo = upkeep([mine('chaotic_goo', { counters: { P1P1: 3 } })]);
    expect([true, false].map(won => flip(won, () => size(answer(goo, 'yes'), 'p-chaotic_goo')))).toEqual([[4, 4], [2, 2]]);
    const chance = won => flip(won, () => casts(blocked('grizzly_bears', 'hill_giant', { hand: ['fighting_chance'] }), 'p-fighting_chance').o.bf[0].preventCombatDamageDealt ?? false);
    expect([chance(true), chance(false)]).toEqual([true, false]);
    const shot = use(at({ p: [mine('mogg_assassin'), mine('craw_wurm')], o: [theirs('hill_giant')] }), 'p-mogg_assassin', 'o-hill_giant', ability('mogg_assassin'));
    expect(shot.pendingChoice.controller).toBe('o');
    expect([true, false].map(won => flip(won, () => { const s = answer(shot, 'p-craw_wurm'); return [ids(s.p.bf).includes('p-craw_wurm'), s.o.bf.length]; }))).toEqual([[true, 0], [false, 1]]);
    expect([true, false].map(won => flip(won, () => casts(at({ hand: ['wild_wurm'] }), 'p-wild_wurm').p.bf.length))).toEqual([1, 0]);
  });

  it('lets Cinder Crawler pump only while it is blocked', () => {
    const pumped = s => size(use(s, 'p-cinder_crawler'), 'p-cinder_crawler');
    expect([pumped(blocked('cinder_crawler', 'hill_giant')), pumped(at({ p: [mine('cinder_crawler')] }))]).toEqual([[2, 2], [1, 2]]);
  });

  it('shoots flyers with Dizzying Gaze, and keeps a blocker from Duct Crawler', () => {
    const gaze = casts(at({ hand: ['dizzying_gaze'], p: [mine('hill_giant')], o: [theirs('scryb_sprites')] }), 'p-dizzying_gaze', 'p-hill_giant');
    expect(use(gaze, 'p-dizzying_gaze', 'o-scryb_sprites', ability('dizzying_gaze')).o.bf).toEqual([]);
    const s = use(at({ p: [mine('duct_crawler'), mine('grizzly_bears')], o: [theirs('hill_giant')] }), 'p-duct_crawler', 'o-hill_giant', ability('duct_crawler'));
    expect(['p-duct_crawler', 'p-grizzly_bears'].map(iid => canBlockDuel(find(s, 'o-hill_giant'), find(s, iid), s.o.bf, s))).toEqual([false, true]);
  });

  it('keeps instants and abilities out of combat with Hand to Hand, but not mana', () => {
    const fight = blocked('hill_giant', 'craw_wurm', { hand: ['shock'] });
    const s = { ...fight, p: { ...fight.p, bf: [...fight.p.bf, mine('hand_to_hand'), mine('fireslinger'), mine('sol_ring')] } };
    expect(cast(s, 'p-shock', 'o').stack).toEqual([]);
    expect(use(s, 'p-fireslinger', 'o').o.life).toBe(20);
    expect(go(s, { type: 'TAP_ART_MANA', who: 'p', iid: 'p-sol_ring' }).p.mana.C).toBe(11);
    expect(casts({ ...s, phase: PHASE.MAIN_2, attackers: [], blockers: {} }, 'p-shock', 'o').o.life).toBe(18);
  });

  it('triggers on blocks with Heat of Battle and No Quarter', () => {
    const fought = (id, att, bl) => resolve(go(at({ phase: PHASE.COMBAT_BLOCKERS, p: [mine(id), mine(att)], o: [theirs(bl)], fights: [[`p-${att}`, `o-${bl}`]] }), { type: 'ADVANCE_PHASE' }));
    expect(fought('heat_of_battle', 'hill_giant', 'craw_wurm').o.life).toBe(19);
    expect([ids(fought('no_quarter', 'hill_giant', 'craw_wurm').p.bf), fought('no_quarter', 'craw_wurm', 'hill_giant').o.bf.length, fought('no_quarter', 'hill_giant', 'gray_ogre').o.bf.length]).toEqual([['p-no_quarter'], 0, 0]);
  });

  it('asks each upkeep for Magmasaur, and bursts for its counters', () => {
    const s = upkeep([mine('magmasaur', { counters: { P1P1: 4 } })], { o: [theirs('hill_giant'), theirs('air_elemental')] });
    expect(size(answer(s, 'yes'), 'p-magmasaur')).toEqual([3, 3]);
    const burst = answer(s, 'no');
    expect([burst.p.bf.length, ids(burst.o.bf), burst.p.life, burst.o.life]).toEqual([0, ['o-air_elemental'], 16, 16]);
  });

  it('sends Mogg Bombers at a player as another creature enters', () => {
    const s = answer(casts(at({ hand: ['grizzly_bears'], p: [mine('mogg_bombers')] }), 'p-grizzly_bears'), 'o');
    expect([ids(s.p.bf), s.o.life]).toEqual([['p-grizzly_bears'], 17]);
  });

  it('limits the attacks of Mogg Conscripts, Mogg Flunkies and Monstrous Hound', () => {
    const send = (s, ...list) => go({ ...s, phase: PHASE.COMBAT_ATTACKERS }, ...list.map(id => ({ type: 'DECLARE_ATTACKER', iid: `p-${id}` })));
    const conscripts = at({ hand: ['grizzly_bears'], p: [mine('mogg_conscripts')] });
    expect([send(conscripts, 'mogg_conscripts'), send(casts(conscripts, 'p-grizzly_bears'), 'mogg_conscripts')].map(s => s.attackers.length)).toEqual([0, 1]);
    const flunkies = at({ p: [mine('mogg_flunkies'), mine('grizzly_bears')] });
    const final = (...list) => go(send(flunkies, ...list), { type: 'ADVANCE_PHASE' });
    expect([final('mogg_flunkies').attackers, find(final('mogg_flunkies'), 'p-mogg_flunkies').tapped, final('mogg_flunkies', 'grizzly_bears').attackers.length]).toEqual([[], false, 2]);
    const blocks = go(at({ phase: PHASE.COMBAT_BLOCKERS, p: [mine('hill_giant')], o: [theirs('mogg_flunkies')], fights: [['p-hill_giant', 'o-mogg_flunkies']] }), { type: 'ADVANCE_PHASE' });
    expect(blocks.blockers).toEqual({});
    const hound = lands => at({ p: [mine('monstrous_hound'), ...many(mine('mountain'), lands)], o: [theirs('forest'), theirs('hill_giant')] });
    expect([1, 2].map(n => send(hound(n), 'monstrous_hound').attackers.length)).toEqual([0, 1]);
    expect([1, 2].map(n => canBlockDuel(find(hound(n), 'p-monstrous_hound'), find(hound(n), 'o-hill_giant'), hound(n).p.bf, hound(n)))).toEqual([false, true]);
  });

  it('counts for Mogg Squad and Pallimud, and changes sizes with Tahngarth\'s Rage and Reckless Ogre', () => {
    expect(size(table(['mogg_squad', 'grizzly_bears', 'o-hill_giant']), 'p-mogg_squad')).toEqual([1, 1]);
    expect(size(at({ p: [mine('pallimud')], o: [theirs('forest', { tapped: true }), theirs('swamp')] }), 'p-pallimud')).toEqual([1, 3]);
    const raged = casts(at({ hand: ['tahngarths_rage'], p: [mine('hill_giant')] }), 'p-tahngarths_rage', 'p-hill_giant');
    expect(size(raged, 'p-hill_giant')).toEqual([1, 2]);
    const s = go({ ...raged, phase: PHASE.COMBAT_ATTACKERS }, { type: 'DECLARE_ATTACKER', iid: 'p-hill_giant' });
    expect(size(s, 'p-hill_giant')).toEqual([6, 3]);
    const ogre = (...with_) => { const t = at({ phase: PHASE.COMBAT_ATTACKERS, p: [mine('reckless_ogre'), mine('grizzly_bears')] }); return size(resolve(go(t, ...['p-reckless_ogre', ...with_].map(iid => ({ type: 'DECLARE_ATTACKER', iid })), { type: 'ADVANCE_PHASE' })), 'p-reckless_ogre'); };
    expect([ogre(), ogre('p-grizzly_bears')]).toEqual([[6, 2], [3, 2]]);
  });

  it('lets the controller of a creature use Pandemonium', () => {
    const s = casts(at({ active: 'o', p: [mine('pandemonium')], oHand: ['hill_giant'] }), 'o-hill_giant', null, {}, 'o');
    expect([s.pendingChoice.controller, answer(s, 'p').p.life, answer(s, 'NONE').p.life]).toEqual(['o', 17, 20]);
  });

  it('reveals a card for Paroxysm', () => {
    const wearing = top => {
      const s = casts(at({ hand: ['paroxysm'], o: [theirs('hill_giant')] }), 'p-paroxysm', 'o-hill_giant');
      return resolve(advanceTo({ ...s, phase: PHASE.END, o: { ...s.o, lib: [theirs(top, { iid: 'top' }), ...s.o.lib] } }, PHASE.UPKEEP));
    };
    expect([wearing('forest').o.bf.length, size(wearing('shock'), 'o-hill_giant')]).toEqual([0, [6, 6]]);
  });

  it('asks for two Mountains with Rathi Dragon', () => {
    const s = casts(at({ hand: ['rathi_dragon'], p: many(mine('mountain'), 3) }), 'p-rathi_dragon');
    const paid = answer(answer(s, 'p-mountain-0'), 'p-mountain-2');
    expect([ids(paid.p.bf).sort(), ids(answer(s, 'NONE').p.bf).length]).toEqual([['p-mountain-1', 'p-rathi_dragon'], 3]);
    expect(casts(at({ hand: ['rathi_dragon'], p: [mine('mountain')] }), 'p-rathi_dragon').p.bf).toHaveLength(1);
  });

  it('bursts and comes back with Shard Phoenix', () => {
    const s = use(at({ p: [mine('shard_phoenix')], o: [theirs('grizzly_bears'), theirs('scryb_sprites')] }), 'p-shard_phoenix', null, ability('shard_phoenix'));
    expect([ids(s.o.bf), ids(s.p.gy)]).toEqual([['o-scryb_sprites'], ['p-shard_phoenix']]);
    const rises = phase => use({ ...s, phase }, 'p-shard_phoenix', null, ability('shard_phoenix', 1)).p.hand.length;
    expect([rises(PHASE.UPKEEP), rises(PHASE.MAIN_1)]).toEqual([1, 0]);
  });

  it('gives a new hand with Shocker, and hands Starke of Rath over', () => {
    const hit = resolve(advanceTo(at({ phase: PHASE.COMBAT_AFTER_BLOCKERS, p: [mine('shocker')], oHand: ['shock', 'hill_giant'], fights: [['p-shocker', null]] }), PHASE.COMBAT_DAMAGE));
    expect([hit.o.hand.map(c => c.id), hit.o.gy.length]).toEqual([['forest', 'forest'], 2]);
    const s = use(at({ p: [mine('starke_of_rath')], o: [theirs('hill_giant')] }), 'p-starke_of_rath', 'o-hill_giant', ability('starke_of_rath'));
    expect([s.p.bf.length, ids(s.o.bf)]).toEqual([0, ['p-starke_of_rath']]);
  });

  it('forbids regeneration with Furnace Brood', () => {
    const s = use(at({ p: [mine('furnace_brood')], o: [theirs('drudge_skeletons', { regenerating: true })], hand: ['shock'] }), 'p-furnace_brood', 'o-drudge_skeletons');
    expect(casts(s, 'p-shock', 'o-drudge_skeletons').o.bf).toEqual([]);
  });

  describe('the AI', () => {
    const plan = s => { const a = planAbility(s); return a && [a.sourceId, a.targets?.[0] ?? null]; };
    const main = (o, p = [], more = {}) => at({ active: 'o', o: o.map(id => (id.iid ? id : theirs(id))), p: p.map(id => (id.iid ? id : mine(id))), ...more });
    const targets = (id, s, x = null) => spellTargets(theirs(id), s, x);
    const asks = s => chooseOption(s.pendingChoice, s);

    it.each([
      ['gets Duct Crawler past the only blocker', () => main(['duct_crawler'], ['hill_giant']), ['o-duct_crawler', 'p-hill_giant']],
      ['shoots with Dizzying Gaze', () => main([theirs('hill_giant', { enchantments: [{ ...theirs('dizzying_gaze'), mod: {} }] }), 'dizzying_gaze'], ['scryb_sprites']), ['o-dizzying_gaze', 'p-scryb_sprites']],
      ['flips for the best creature with Mogg Assassin', () => main(['mogg_assassin'], ['serra_angel', 'grizzly_bears']), ['o-mogg_assassin', 'p-serra_angel']],
      ['gives Starke of Rath up for the best creature', () => main(['starke_of_rath'], ['serra_angel']), ['o-starke_of_rath', 'p-serra_angel']],
      ['bursts with Shard Phoenix', () => main(['shard_phoenix'], ['savannah_lions', 'grizzly_bears', 'elvish_archers']), ['o-shard_phoenix', null]],
      ['brings Shard Phoenix back', () => at({ active: 'o', phase: PHASE.UPKEEP, oGy: [theirs('shard_phoenix')] }), ['o-shard_phoenix', null]],
    ])('%s', (_, state, expected) => expect(plan(state())).toEqual(expected));

    it('casts the red spells where they help', () => {
      const big = main(['savannah_lions'], ['serra_angel', 'grizzly_bears', 'hill_giant']);
      expect([targets('apocalypse', big), targets('apocalypse', main(['serra_angel'], ['grizzly_bears']))]).toEqual([[], null]);
      expect([targets('flame_wave', big), targets('flame_wave', main([], []))]).toEqual([['p'], null]);
      expect(targets('deadshot', big)).toEqual(['p-serra_angel', 'p-hill_giant']);
      expect(targets('rolling_thunder', big, 5)).toEqual([...Array(2).fill('p-grizzly_bears'), ...Array(3).fill('p-hill_giant')]);
      expect(targets('mogg_infestation', big)).toEqual(['p']);
      const lands = main(many(theirs('mountain'), 5), ['forest', 'island'], { oHand: ['mountain', 'swamp'] });
      expect([targets('scorched_earth', lands, 2), castExtras(theirs('scorched_earth'), ['p-forest', 'p-island'], lands, 2).discards]).toEqual([['p-forest', 'p-island'], ['o-mountain', 'o-swamp']]);
      const raid = at({ active: 'o', phase: PHASE.COMBAT_AFTER_BLOCKERS, pLife: 6, o: [theirs('hill_giant')], fights: [['o-hill_giant', null]] });
      expect(targets('blood_frenzy', raid)).toEqual(['o-hill_giant']);
      expect([permanentTargets(theirs('paroxysm'), main([], ['serra_angel'])), permanentTargets(theirs('tahngarths_rage'), main([], ['elvish_archers']))]).toEqual([['p-serra_angel'], ['p-elvish_archers']]);
    });

    it('answers the questions of the red cards', () => {
      const dragon = casts(main([theirs('mountain', { iid: 'tapped', tapped: true }), ...many(theirs('mountain'), 2)], [], { oHand: ['rathi_dragon'] }), 'o-rathi_dragon', null, {}, 'o');
      expect(asks(dragon)).toBe('tapped');
      const shot = use(at({ p: [mine('mogg_assassin'), mine('craw_wurm')], o: [theirs('hill_giant')] }), 'p-mogg_assassin', 'o-hill_giant', ability('mogg_assassin'));
      expect(asks(shot)).toBe('p-craw_wurm');
      const fire = casts(main([], ['pandemonium', 'savannah_lions'], { oHand: ['hill_giant'] }), 'o-hill_giant', null, {}, 'o');
      expect(asks(fire)).toBe('p-savannah_lions');
    });

    it('never sends Mogg Flunkies alone, and lets somebody else block', () => {
      const alone = at({ active: 'o', phase: PHASE.COMBAT_ATTACKERS, o: [theirs('mogg_flunkies')] });
      expect(aiDecide(alone).filter(a => a.type === 'DECLARE_ATTACKER')).toEqual([]);
      const pressed = at({ phase: PHASE.COMBAT_BLOCKERS, oLife: 3, p: [mine('hill_giant')], o: [theirs('mogg_flunkies')], fights: [['p-hill_giant', null]] });
      expect(aiDecide(pressed).filter(a => a.type === 'DECLARE_BLOCKER')).toEqual([]);
    });
  });

  describe('green cards', () => {
    const main = (p = [], o = [], more = {}) => at({ p: p.map(c => (typeof c === 'string' ? mine(c) : c)), o: o.map(c => (typeof c === 'string' ? theirs(c) : c)), ...more });
    const ability = id => CARD_DB_TEMPEST.find(c => c.id === id).activatedAbilities[0].id;

    it.each([
      ['rampages with Nature\'s Revolt', () => casts(main(['forest'], [], { hand: ['natures_revolt'] }), 'p-natures_revolt'), s => size(s, 'p-forest'), [2, 2]],
      ['gives other Elves forestwalk and shroud with Eladamri', () => main(['eladamri_lord_of_leaves', 'llanowar_elves']), s => words(s, 'p-llanowar_elves').sort(), ['FORESTWALK', 'SHROUD']],
      ['grows Skyshroud Elite and War Beast for nonbasic lands', () => main(['skyshroud_elite', 'skyshroud_war_beast'], ['ancient_tomb', 'wasteland']), s => [size(s, 'p-skyshroud_elite'), size(s, 'p-skyshroud_war_beast')], [[2, 3], [2, 2]]],
      ['taps artifacts and lands that enter under Root Maze', () => casts(main(['root_maze'], [], { hand: ['sol_ring'] }), 'p-sol_ring'), s => find(s, 'p-sol_ring').tapped, true],
      ['sorts the top four cards with Mulch', () => casts(main([], [], { hand: ['mulch'] }), 'p-mulch'), s => [s.p.hand.length, s.p.lib.length], [4, 16]],
      ['gains 1 life for each attacker with Respite', () => casts(main([], ['hill_giant', 'grizzly_bears'], { hand: ['respite'], active: 'o', phase: PHASE.COMBAT_AFTER_BLOCKERS, fights: [['o-hill_giant', null], ['o-grizzly_bears', null]] }), 'p-respite'), s => [s.p.life, s.fogActive], [22, true]],
      ['splits two counters with Elven Rite', () => casts(main(['grizzly_bears', 'hill_giant'], [], { hand: ['elven_rite'] }), 'p-elven_rite', 'p-grizzly_bears', { moreTgts: ['p-hill_giant'] }), s => [size(s, 'p-grizzly_bears'), size(s, 'p-hill_giant')], [[3, 3], [4, 4]]],
      ['puts both on one with Elven Rite', () => casts(main(['grizzly_bears'], [], { hand: ['elven_rite'] }), 'p-elven_rite', 'p-grizzly_bears', { moreTgts: ['p-grizzly_bears'] }), s => size(s, 'p-grizzly_bears'), [4, 4]],
      ['sacrifices Endangered Armodon next to a small creature', () => casts(main(['endangered_armodon'], [], { hand: ['savannah_lions'] }), 'p-savannah_lions'), s => ids(s.p.gy), ['p-endangered_armodon']],
      ['returns Jackalope Herd when its controller casts a spell', () => casts(main(['jackalope_herd'], [], { hand: ['shock'] }), 'p-shock', 'o'), s => ids(s.p.hand), ['p-jackalope_herd']],
      ['draws for a spell and skips the draw step with Recycle', () => casts(main(['recycle'], [], { hand: ['shock'] }), 'p-shock', 'o'), s => [s.p.hand.length, maxHandSize(s, 'p')], [1, 2]],
    ])('%s', (_, play, seen, expected) => expect(seen(play())).toEqual(expected));

    it('will not counter Scragnoth', () => {
      const spell = { id: 's', caster: 'o', card: theirs('scragnoth'), targets: [], xVal: 0 };
      const answered = go({ ...main([], [], { hand: ['dismiss'] }), stack: [spell] }, { type: 'CAST_SPELL', who: 'p', iid: 'p-dismiss', tgt: 's' }, { type: 'RESOLVE_STACK' });
      expect(answered.stack.map(i => i.id)).toEqual(['s']);
    });

    it('allows one blocker for Charging Rhino, and none for enchanted creatures under Song of Serenity', () => {
      const s = main(['charging_rhino'], ['grizzly_bears', 'hill_giant'], { phase: PHASE.COMBAT_BLOCKERS, fights: [['p-charging_rhino', 'o-grizzly_bears']] });
      expect(canBlockDuel(find(s, 'o-hill_giant'), find(s, 'p-charging_rhino'), s.o.bf, s)).toBe(false);
      const worn = main(['song_of_serenity'], [theirs('grizzly_bears', { enchantments: [{ ...theirs('pacifism'), mod: {} }] })]);
      expect(canBlockDuel(find(worn, 'o-grizzly_bears'), find(worn, 'p-song_of_serenity'), worn.o.bf, worn)).toBe(false);
    });

    it('makes a creature block with Trumpeting Armodon, and with Provoke', () => {
      const s = main(['trumpeting_armodon', 'grizzly_bears'], ['hill_giant'], { phase: PHASE.COMBAT_AFTER_ATTACKERS, fights: [['p-trumpeting_armodon', null], ['p-grizzly_bears', null]] });
      const called = use(s, 'p-trumpeting_armodon', 'o-hill_giant', { abilityId: ability('trumpeting_armodon') });
      const blocking = { ...called, phase: PHASE.COMBAT_BLOCKERS };
      expect([canBlockDuel(find(blocking, 'o-hill_giant'), find(blocking, 'p-grizzly_bears'), blocking.o.bf, blocking), forcedBlocks(blocking).blockers['o-hill_giant']]).toEqual([false, 'p-trumpeting_armodon']);
      const provoked = casts(main([], [theirs('hill_giant', { tapped: true })], { hand: ['provoke'] }), 'p-provoke', 'o-hill_giant');
      expect([find(provoked, 'o-hill_giant').tapped, find(provoked, 'o-hill_giant').mustBlock]).toEqual([false, true]);
    });

    it('lets the defending player choose the blocker of Crashing Boars', () => {
      const s = go(main(['crashing_boars'], ['grizzly_bears', 'hill_giant'], { phase: PHASE.COMBAT_ATTACKERS }), { type: 'DECLARE_ATTACKER', iid: 'p-crashing_boars' });
      const asked = advanceTo(s, PHASE.COMBAT_AFTER_ATTACKERS);
      expect([asked.pendingChoice?.controller, asked.pendingChoice && chooseOption(asked.pendingChoice, asked)]).toEqual(['o', 'o-grizzly_bears']);
    });

    it('asks for the cards of Reap, Burgeoning and Survival of the Fittest', () => {
      const reaped = casts(main([], ['scathe_zombies'], { hand: ['reap'], pGy: [mine('shock'), mine('leap')] }), 'p-reap');
      expect(ids(answer(reaped, 'p-shock').p.hand)).toEqual(['p-shock']);
      const found = use(main(['survival_of_the_fittest'], [], { hand: ['grizzly_bears'] }), 'p-survival_of_the_fittest', null, { abilityId: ability('survival_of_the_fittest'), sacIid: 'p-grizzly_bears' });
      expect([found.pendingChoice?.prompt, ids(found.p.gy)]).toEqual(['Survival of the Fittest: no creature card in your library', ['p-grizzly_bears']]);
      const sprung = resolve(go(main(['burgeoning'], [], { active: 'o', oHand: ['forest'], hand: ['island'] }), { type: 'PLAY_LAND', who: 'o', iid: 'o-forest' }));
      expect(ids(answer(sprung, 'p-island').p.bf)).toContain('p-island');
    });

    it('gives creatures a way to regenerate with Resuscitate, and regenerates with Broken Fall', () => {
      const lent = casts(main(['grizzly_bears'], [], { hand: ['resuscitate'] }), 'p-resuscitate');
      expect(find(use(lent, 'p-grizzly_bears', null, { abilityId: 'resuscitate_regenerate' }), 'p-grizzly_bears').regenerating).toBe(true);
      const fallen = use(main(['broken_fall', 'grizzly_bears']), 'p-broken_fall', 'p-grizzly_bears', { abilityId: ability('broken_fall') });
      expect([ids(fallen.p.hand), find(fallen, 'p-grizzly_bears').regenerating]).toEqual([['p-broken_fall'], true]);
    });

    it('adds {G}{G} for whoever has their first main phase with Eladamri\'s Vineyard', () => {
      const s = advanceTo(main(['eladamris_vineyard'], [], { mana: 0, phase: PHASE.DRAW, active: 'o' }), PHASE.MAIN_1);
      expect([s.o.mana.G, s.p.mana.G]).toEqual([2, 0]);
    });

    it('holds Apes of Rath down after an attack, and puts the blocker of Elven Warhounds on its owner\'s library', () => {
      const attack = cards => go(main(cards, ['hill_giant'], { phase: PHASE.COMBAT_ATTACKERS }), { type: 'DECLARE_ATTACKER', iid: `p-${cards[0]}` });
      expect(find(advanceTo(attack(['apes_of_rath']), PHASE.COMBAT_AFTER_ATTACKERS), 'p-apes_of_rath').skipNextUntap).toBe(true);
      const blocking = go(advanceTo(attack(['elven_warhounds']), PHASE.COMBAT_BLOCKERS), { type: 'DECLARE_BLOCKER', blId: 'o-hill_giant', attId: 'p-elven_warhounds' });
      expect(advanceTo(blocking, PHASE.COMBAT_AFTER_BLOCKERS).o.lib[0].iid).toBe('o-hill_giant');
    });

    it('draws for an Aura on Fugitive Druid, and sacrifices Crazed Armodon at the end step', () => {
      const druid = casts(main(['fugitive_druid'], [], { hand: ['pacifism'] }), 'p-pacifism', 'p-fugitive_druid');
      expect(druid.p.hand).toHaveLength(1);
      const crazed = use(main(['crazed_armodon']), 'p-crazed_armodon', null, { abilityId: ability('crazed_armodon') });
      expect([size(crazed, 'p-crazed_armodon'), words(crazed, 'p-crazed_armodon')]).toEqual([[6, 3], ['TRAMPLE']]);
      expect(ids(advanceTo(crazed, PHASE.END).p.gy)).toEqual(['p-crazed_armodon']);
    });

    it('leaves four Dogs after Mongrel Pack dies in combat, and empties the hand for Manabond', () => {
      const bitten = casts(main(['mongrel_pack'], [], { hand: ['shock'], phase: PHASE.COMBAT_BEGIN }), 'p-shock', 'p-mongrel_pack');
      expect(bitten.p.bf.filter(c => c.isToken)).toHaveLength(4);
      const bond = advanceTo(main(['manabond'], [], { hand: ['forest', 'shock'], phase: PHASE.MAIN_2 }), PHASE.END);
      const after = answer(bond, 'yes');
      expect([ids(after.p.bf).includes('p-forest'), ids(after.p.gy)]).toEqual([true, ['p-shock']]);
    });

    it('lets the AI use the green cards', () => {
      const plan = s => { const a = planAbility(s); return a && [a.sourceId, a.targets?.[0] ?? null]; };
      expect(plan(at({ active: 'p', phase: PHASE.END, o: [theirs('hermit_druid')] }))).toEqual(['o-hermit_druid', null]);
      const called = at({ active: 'o', phase: PHASE.COMBAT_AFTER_ATTACKERS, o: [theirs('trumpeting_armodon')], p: [mine('grizzly_bears')], fights: [['o-trumpeting_armodon', null]] });
      expect(plan(called)).toEqual(['o-trumpeting_armodon', 'p-grizzly_bears']);
      const targets = (id, more) => spellTargets(theirs(id), at({ active: 'o', ...more }));
      expect(targets('elven_rite', { o: [theirs('grizzly_bears')] })).toEqual(['o-grizzly_bears', 'o-grizzly_bears']);
      expect(targets('provoke', { o: [theirs('craw_wurm')], p: [mine('grizzly_bears')] })).toEqual(['p-grizzly_bears']);
    });
  });

  describe('artifacts, lands and multicolor cards', () => {
    const main = (p = [], o = [], more = {}) => at({ p: p.map(c => (typeof c === 'string' ? mine(c) : c)), o: o.map(c => (typeof c === 'string' ? theirs(c) : c)), ...more });
    const ability = (id, n = 0) => ({ abilityId: CARD_DB_TEMPEST.find(c => c.id === id).activatedAbilities[n].id });

    it.each([
      ['grows Goblins with Coat of Arms', () => main(['coat_of_arms', 'monss_goblin_raiders', 'goblin_balloon_brigade']), s => size(s, 'p-monss_goblin_raiders'), [2, 2]],
      ['holds attackers with Ensnaring Bridge and an empty hand', () => main(['grizzly_bears'], ['ensnaring_bridge']), s => Boolean(attackBan(s, find(s, 'p-grizzly_bears'))), true],
      ['makes spells cost more with Sphere of Resistance', () => main(['sphere_of_resistance']), s => applyCostTax('R', theirs('shock'), s), 'R1'],
      ['makes abilities cost less with Heartstone, never below one mana', () => main(['heartstone', 'grizzly_bears']), s => ['2', '1G', 'G'].map(cost => applyCostTax(cost, mine('grizzly_bears'), s, true)), ['1', '0G', 'G']],
      ['gives Reflecting Pool the mana of the other lands', () => main(['reflecting_pool', 'forest', 'island']), s => landColors(find(s, 'p-reflecting_pool'), s).sort(), ['G', 'U']],
      ['sacrifices City of Traitors for another land', () => resolve(go(main(['city_of_traitors'], [], { hand: ['forest'] }), { type: 'PLAY_LAND', who: 'p', iid: 'p-forest' })), s => ids(s.p.gy), ['p-city_of_traitors']],
      ['shrinks attackers with Watchdog', () => main(['watchdog'], [theirs('hill_giant', { attacking: true })]), s => size(s, 'o-hill_giant'), [2, 3]],
      ['destroys the Hornet of Hornet Cannon at the end step', () => advanceTo(use(main(['hornet_cannon']), 'p-hornet_cannon'), PHASE.END), s => s.p.bf.map(c => c.name), ['Hornet Cannon']],
      ['returns a creature with Erratic Portal when nobody pays', () => answer(use(main(['erratic_portal'], ['grizzly_bears']), 'p-erratic_portal', 'o-grizzly_bears'), 'NO'), s => ids(s.o.hand), ['o-grizzly_bears']],
      ['counts elixir for Essence Bottle', () => use(main([mine('essence_bottle', { counters: { ELIXIR: 3 } })]), 'p-essence_bottle', null, ability('essence_bottle', 1)), s => [s.p.life, find(s, 'p-essence_bottle').counters.ELIXIR], [26, 0]],
      ['gives landwalk with Excavator', () => use(main(['excavator', 'forest', 'grizzly_bears']), 'p-excavator', 'p-grizzly_bears', { ...ability('excavator'), sacIid: 'p-forest' }), s => words(s, 'p-grizzly_bears'), ['FORESTWALK']],
      ['wakes Stalking Stones', () => use(main(['stalking_stones']), 'p-stalking_stones', null, ability('stalking_stones')), s => [size(s, 'p-stalking_stones'), find(s, 'p-stalking_stones').type.includes('Land')], [[3, 3], true]],
      ['gives a creature to the opponent with Jinxed Idol', () => use(main(['jinxed_idol', 'grizzly_bears']), 'p-jinxed_idol', null, { ...ability('jinxed_idol'), sacIid: 'p-grizzly_bears' }), s => ids(s.o.bf), ['p-jinxed_idol']],
      ['lasts Helm of Possession\'s control while it stays tapped', () => use(main(['helm_of_possession', 'grizzly_bears'], ['hill_giant']), 'p-helm_of_possession', 'o-hill_giant', { ...ability('helm_of_possession'), sacIid: 'p-grizzly_bears' }), s => ids(s.p.bf), ['p-helm_of_possession', 'o-hill_giant']],
      ['puts Mox Diamond away unless a land is discarded', () => answer(casts(main([], [], { hand: ['mox_diamond', 'forest'] }), 'p-mox_diamond'), 'NONE'), s => ids(s.p.gy), ['p-mox_diamond']],
      ['sizes Dracoplasm by what it eats', () => answer(answer(casts(main(['hill_giant'], [], { hand: ['dracoplasm'] }), 'p-dracoplasm'), 'p-hill_giant'), 'NONE'), s => size(s, 'p-dracoplasm'), [3, 3]],
      ['makes a 2/2 of the chosen color and type with Volrath\'s Laboratory', () => use(answer(answer(casts(main([], [], { hand: ['volraths_laboratory'] }), 'p-volraths_laboratory'), 'R'), 'Goblin'), 'p-volraths_laboratory', null, ability('volraths_laboratory')), s => s.p.bf.filter(c => c.isToken).map(c => [c.color, c.subtype, c.power]), [['R', 'Goblin', 2]]],
      ['takes every copy with Lobotomy', () => answer(casts(main([], [], { hand: ['lobotomy'], oHand: ['shock'], oGy: [theirs('shock', { iid: 'o-shock-2' })] }), 'p-lobotomy', 'o'), 'o-shock'), s => ids(s.o.exile).sort(), ['o-shock', 'o-shock-2']],
      ['trades cards with Scroll Rack', () => answer(answer(use(main(['scroll_rack'], [], { hand: ['shock'] }), 'p-scroll_rack'), 'p-shock'), 'NONE'), s => [ids(s.p.hand), s.p.lib[0].iid], [['p-lib-0'], 'p-shock']],
      ['sets base toughness 1 with Vhati il-Dal', () => answer(use(main(['vhati_il_dal'], ['hill_giant']), 'p-vhati_il_dal', 'o-hill_giant'), 'TOUGHNESS'), s => size(s, 'o-hill_giant'), [3, 1]],
    ])('%s', (_, play, seen, expected) => expect(seen(play())).toEqual(expected));

    it('keeps what Portcullis and Cold Storage exile until they leave', () => {
      const shut = casts(main(['portcullis', 'grizzly_bears'], ['hill_giant'], { hand: ['savannah_lions'] }), 'p-savannah_lions');
      expect(ids(shut.p.exile)).toEqual(['p-savannah_lions']);
      expect(ids(casts({ ...shut, p: { ...shut.p, hand: [mine('shatter')] } }, 'p-shatter', 'p-portcullis').p.bf)).toContain('p-savannah_lions');
      const held = use(main(['cold_storage', 'grizzly_bears']), 'p-cold_storage', 'p-grizzly_bears', ability('cold_storage'));
      expect(ids(held.p.exile)).toEqual(['p-grizzly_bears']);
      expect(ids(use(held, 'p-cold_storage', null, ability('cold_storage', 1)).p.bf)).toEqual(['p-grizzly_bears']);
    });

    it('lets two permanents untap under Static Orb', () => {
      const s = advanceTo(main(['static_orb'], [theirs('forest', { tapped: true }), theirs('grizzly_bears', { tapped: true }), theirs('hill_giant', { tapped: true })], { phase: PHASE.CLEANUP }), PHASE.UPKEEP);
      expect(s.o.bf.filter(c => !c.tapped)).toHaveLength(2);
    });

    it('pulls magnet creatures into combat with Magnetic Web, and makes Watchdog block', () => {
      const magnet = { counters: { MAGNET: 1 } };
      const s = main(['magnetic_web', mine('grizzly_bears', magnet), mine('hill_giant', magnet)], [theirs('gray_ogre', magnet), 'watchdog'], { phase: PHASE.COMBAT_ATTACKERS });
      const fighting = advanceTo(go(s, { type: 'DECLARE_ATTACKER', iid: 'p-grizzly_bears' }), PHASE.COMBAT_AFTER_BLOCKERS);
      expect(fighting.attackers.sort()).toEqual(['p-grizzly_bears', 'p-hill_giant']);
      expect(Object.keys(fighting.blockers).sort()).toEqual(['o-gray_ogre', 'o-watchdog']);
    });

    it('lets the AI use the artifacts', () => {
      const plan = s => { const a = planAbility(s); return a && [a.sourceId, a.targets?.[0] ?? null]; };
      expect(plan(at({ active: 'o', o: [theirs('bullwhip')], p: [mine('llanowar_elves')] }))).toEqual(['o-bullwhip', 'p-llanowar_elves']);
      expect(plan(at({ active: 'o', o: [theirs('helm_of_possession'), theirs('monss_goblin_raiders')], p: [mine('air_elemental')] }))).toEqual(['o-helm_of_possession', 'p-air_elemental']);
      const targets = (id, more) => spellTargets(theirs(id), at({ active: 'o', ...more }));
      expect([targets('dracoplasm'), targets('dracoplasm', { o: [theirs('grizzly_bears')] })]).toEqual([null, []]);
      const asks = casts(at({ active: 'o', oHand: ['dracoplasm'], o: [theirs('hill_giant')] }), 'o-dracoplasm', null, {}, 'o');
      expect(chooseOption(asks.pendingChoice, asks)).toBe('o-hill_giant');
    });

    it('taps a Reflecting Pool on its own for nothing', () => {
      const s = main(['reflecting_pool'], [], { mana: 0, hand: ['shock'] });
      expect(go(s, { type: 'TAP_LAND', who: 'p', iid: 'p-reflecting_pool' })).toBe(s);
      expect(planPayment(s, 'R')).toBeNull();
    });
  });
});

describe('Keepers, Oaths and Licids', () => {
  const main = (p = [], o = [], more = {}) => at({ p: p.map(c => (typeof c === 'string' ? mine(c) : c)), o: o.map(c => (typeof c === 'string' ? theirs(c) : c)), ...more });
  const side = (id, n = 0) => ({ abilityId: CARD_DB_TEMPEST.find(c => c.id === id).activatedAbilities[n].id });
  const keeper = (id, s, tgt) => use(s, `p-${id}`, tgt, side(id));
  // The player's upkeep, after the opponent's turn.
  const upkeep = (p, o, more = {}) => resolve(advanceTo(main(p, o, { active: 'o', phase: PHASE.END, ...more }), PHASE.UPKEEP));
  const attach = (id, host, theirsToo = []) => use(main([id, ...(host.startsWith('p-') ? [host.slice(2)] : [])], [...(host.startsWith('o-') ? [host.slice(2)] : []), ...theirsToo]), `p-${id}`, host, side(id));

  it('lets a Keeper work only while the opponent is ahead', () => {
    const behind = main(['keeper_of_the_flame'], [], { pLife: 10 });
    expect(keeper('keeper_of_the_flame', behind).o.life).toBe(18);
    expect(keeper('keeper_of_the_flame', main(['keeper_of_the_flame'])).o.life).toBe(20);
    expect(find(keeper('keeper_of_the_beasts', main(['keeper_of_the_beasts'], ['grizzly_bears', 'hill_giant'])), 'p-keeper_of_the_beasts').tapped).toBe(true);
  });

  it('asks the player whose upkeep it is about an Oath', () => {
    const mages = upkeep(['oath_of_mages'], [], { pLife: 10 });
    expect(mages.pendingChoice.controller).toBe('p');
    expect(answer(mages, 'YES').o.life).toBe(19);
    expect(upkeep(['oath_of_mages'], []).pendingChoice ?? null).toBeNull();
    const druids = answer(upkeep(['oath_of_druids'], ['grizzly_bears']), 'YES');
    expect(druids.p.bf.length).toBeGreaterThanOrEqual(1);
  });

  it('turns a Licid into an Aura and back', () => {
    const calm = attach('calming_licid', 'o-hill_giant');
    expect(find(calm, 'o-hill_giant').enchantments.map(e => e.mod)).toEqual([{ cantAttack: true }]);
    expect(find(calm, 'p-calming_licid').type).toBe('Enchantment');
    const back = go(calm, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'p-calming_licid', abilityId: 'licid_end' });
    expect(find(back, 'o-hill_giant').enchantments).toEqual([]);
    expect([find(back, 'p-calming_licid').type, size(back, 'p-calming_licid'), back.stack.length]).toEqual(['Creature', [2, 2], 0]);
  });

  it.each([
    ['takes control with Dominating Licid', () => attach('dominating_licid', 'o-hill_giant'), s => ids(s.p.bf).sort(), ['o-hill_giant', 'p-dominating_licid']],
    ['gives fear with Corrupting Licid', () => attach('corrupting_licid', 'p-grizzly_bears'), s => words(s, 'p-grizzly_bears'), ['FEAR']],
    ['makes an artifact creature with Transmogrifying Licid', () => attach('transmogrifying_licid', 'p-grizzly_bears'), s => [size(s, 'p-grizzly_bears'), isArt(find(s, 'p-grizzly_bears'))], [[3, 3], true]],
    ['hurts the controller in their upkeep with Leeching Licid', () => resolve(advanceTo({ ...attach('leeching_licid', 'o-hill_giant'), phase: PHASE.CLEANUP }, PHASE.UPKEEP)), s => s.o.life, 19],
  ])('%s', (_, play, seen, expected) => expect(seen(play())).toEqual(expected));

  it('sends the Licid card to the graveyard with its creature', () => {
    const calm = attach('calming_licid', 'o-grizzly_bears');
    const dead = casts({ ...calm, p: { ...calm.p, hand: [mine('shock')] } }, 'p-shock', 'o-grizzly_bears');
    expect(dead.p.gy.filter(c => c.iid === 'p-calming_licid').map(c => c.type)).toEqual(['Creature']);
    expect(ids(dead.p.bf)).toEqual([]);
  });

  it('has the AI attach a Licid and take the best creature', () => {
    const s = at({ active: 'o', o: [theirs('dominating_licid'), theirs('island'), theirs('island'), theirs('island')], p: [mine('grizzly_bears'), mine('serra_angel')] });
    expect(aiDecide(s).find(a => a.type === 'ACTIVATE_ABILITY')).toMatchObject({ iid: 'o-dominating_licid', tgt: 'p-serra_angel' });
  });
});

describe('the ten cards that needed a decision', () => {
  const main = (p = [], o = [], more = {}) => at({ p: p.map(c => (typeof c === 'string' ? mine(c) : c)), o: o.map(c => (typeof c === 'string' ? theirs(c) : c)), ...more });

  it('takes abilities and size with Humility, and gives them back', () => {
    const s = casts(main(['serra_angel'], [], { hand: ['humility'] }), 'p-humility');
    expect([size(s, 'p-serra_angel'), words(s, 'p-serra_angel')]).toEqual([[1, 1], []]);
    const freed = casts({ ...s, p: { ...s.p, hand: [mine('disenchant')] } }, 'p-disenchant', 'p-humility');
    expect([size(freed, 'p-serra_angel'), words(freed, 'p-serra_angel').includes('FLYING')]).toEqual([[4, 4], true]);
  });

  it('lets small creatures in for free and at instant speed with Aluren', () => {
    const s = main(['aluren'], [], { hand: ['grizzly_bears', 'craw_wurm'], mana: 0, active: 'o' });
    expect(ids(casts(s, 'p-grizzly_bears').p.bf)).toContain('p-grizzly_bears');
    expect(go(s, { type: 'CAST_SPELL', who: 'p', iid: 'p-craw_wurm' }).stack).toEqual([]);
  });

  it('deals 2 damage with Cursed Scroll when the named card is revealed', () => {
    const s = use(main(['cursed_scroll'], [], { hand: ['shock'] }), 'p-cursed_scroll', 'o');
    expect(answer(s, s.pendingChoice.options[0].id).o.life).toBe(18);
  });

  it('puts the named cards in hand with Wood Sage', () => {
    const table = main(['wood_sage']);
    table.p.lib = [mine('grizzly_bears'), mine('forest'), ...table.p.lib];
    const s = answer(use(table, 'p-wood_sage'), 'Grizzly Bears');
    expect([ids(s.p.hand), s.p.gy.length]).toEqual([['p-grizzly_bears'], 3]);
  });

  it('exchanges the hand for the five cards of Duplicity, and loses them with it', () => {
    const held = casts(main([], [], { hand: ['duplicity', 'shock'] }), 'p-duplicity');
    expect(held.p.exile.filter(c => c.faceDown)).toHaveLength(5);
    const upkeep = resolve(advanceTo({ ...held, active: 'o', phase: PHASE.END }, PHASE.UPKEEP));
    const swapped = answer(upkeep, 'YES');
    expect([swapped.p.hand.length, ids(swapped.p.exile)]).toEqual([5, ['p-shock']]);
    const gone = casts({ ...swapped, p: { ...swapped.p, hand: [mine('disenchant')], mana: held.p.mana } }, 'p-disenchant', 'p-duplicity');
    expect(ids(gone.p.gy)).toContain('p-shock');
  });

  it("brings a spell back after Ertai's Meddling", () => {
    const table = main([], [], { active: 'o', oHand: ['shock'], hand: ['ertais_meddling'] });
    const shocked = go(table, { type: 'CAST_SPELL', who: 'o', iid: 'o-shock', tgt: 'p' });
    const meddled = resolve(go(shocked, { type: 'CAST_SPELL', who: 'p', iid: 'p-ertais_meddling', tgt: shocked.stack[0].id, xVal: 1 }));
    expect([meddled.p.life, ids(meddled.o.exile), meddled.stack.length]).toEqual([20, ['o-shock'], 0]);
    const back = resolve(advanceTo({ ...meddled, active: 'p', phase: PHASE.END }, PHASE.UPKEEP));
    expect([back.p.life, ids(back.o.exile)]).toEqual([18, []]);
  });

  it('springs Booby Trap when the named card is drawn', () => {
    const set = answer(casts(main([], [], { hand: ['booby_trap'] }), 'p-booby_trap'), 'Shock');
    set.o.lib = [theirs('shock'), ...set.o.lib];
    const drawn = resolve(advanceTo({ ...set, phase: PHASE.END }, PHASE.DRAW));
    expect([drawn.o.life, ids(drawn.p.gy)]).toEqual([10, ['p-booby_trap']]);
  });

  it("makes Volrath's Shapeshifter the creature on top of the graveyard", () => {
    const s = go(main(['volraths_shapeshifter'], [], { pGy: [mine('serra_angel')] }), { type: 'OPEN_PRIORITY_WINDOW' });
    expect([find(s, 'p-volraths_shapeshifter').name, size(s, 'p-volraths_shapeshifter')]).toEqual(['Serra Angel', [4, 4]]);
    const after = go({ ...s, p: { ...s.p, gy: [mine('serra_angel'), mine('shock')] } }, { type: 'OPEN_PRIORITY_WINDOW' });
    expect(find(after, 'p-volraths_shapeshifter').name).toBe("Volrath's Shapeshifter");
  });

  it('casts a spell by discarding a card of its color with Dream Halls', () => {
    const s = main(['dream_halls'], [], { hand: ['shock', 'lightning_bolt'], mana: 0 });
    const cast = resolve(go(s, { type: 'CAST_SPELL', who: 'p', iid: 'p-shock', tgt: 'o', halls: 'p-lightning_bolt' }));
    expect([cast.o.life, ids(cast.p.gy).sort()]).toEqual([18, ['p-lightning_bolt', 'p-shock']]);
  });

  it('makes every creature block with Invasion Plans', () => {
    const s = main(['invasion_plans', 'grizzly_bears'], ['hill_giant', 'gray_ogre'], { phase: PHASE.COMBAT_ATTACKERS });
    const fought = advanceTo(go(s, { type: 'DECLARE_ATTACKER', iid: 'p-grizzly_bears' }), PHASE.COMBAT_AFTER_BLOCKERS);
    expect(Object.keys(fought.blockers).sort()).toEqual(['o-gray_ogre', 'o-hill_giant']);
  });
});

describe('the AI and the cards that name a card', () => {
  it('names what the player has most of for Booby Trap', () => {
    const s = casts(at({ active: 'o', oHand: ['booby_trap'] }), 'o-booby_trap', undefined, { who: 'o' });
    s.p.lib = [mine('shock', { iid: 'a' }), mine('shock', { iid: 'b' }), mine('grizzly_bears'), ...s.p.lib];
    const entered = s;
    expect(entered.pendingChoice).toMatchObject({ kind: 'boobyName', controller: 'o' });
    const named = go(entered, { type: 'RESOLVE_CHOICE', optionId: chooseOption(entered.pendingChoice, entered) });
    expect(named.o.bf.find(c => c.id === 'booby_trap').trapName).toBe('Shock');
  });
});
