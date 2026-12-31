/**
 * @module-tag engine
 */
// Tempest, Stronghold and Exodus (docs/TEMPEST_PLAN.md): the cards that are only data.
// One row for each kind of ability, and for each rule that came with them. Keywords have their own tests.

import { describe, expect, it } from 'vitest';
import { canBlockDuel, getPow, getTou } from '../../src/engine/DuelCore.js';
import { computeCharacteristics } from '../../src/engine/layers.js';
import { aiDecide } from '../../src/engine/AI.js';
import { planAbility, spellTargets } from '../../src/engine/aiCards.js';
import { CARD_DB_TEMPEST } from '../../src/data/cardsTempest.js';
import { PHASE } from '../../src/engine/phases.js';
import { unsupportedCards } from '../../src/session/cardSupport.js';
import { planPayment } from '../../src/session/mana.js';
import { advanceTo, at, casts, find, go, ids, mine, resolve, theirs, use } from './_table.js';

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
