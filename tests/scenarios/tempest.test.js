/**
 * @module-tag engine
 */
// Tempest, Stronghold and Exodus (docs/TEMPEST_PLAN.md): the cards that are only data.
// One row for each kind of ability, and for each rule that came with them. Keywords have their own tests.

import { describe, expect, it } from 'vitest';
import { canBlockDuel, getPow, getTou } from '../../src/engine/DuelCore.js';
import { computeCharacteristics } from '../../src/engine/layers.js';
import { aiDecide } from '../../src/engine/AI.js';
import { castExtras, chooseOption, planAbility, spellTargets } from '../../src/engine/aiCards.js';
import { CARD_DB_TEMPEST } from '../../src/data/cardsTempest.js';
import { PHASE } from '../../src/engine/phases.js';
import { unsupportedCards } from '../../src/session/cardSupport.js';
import { planPayment } from '../../src/session/mana.js';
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
