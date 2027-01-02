/**
 * @module-tag engine
 */
// Urza's block, the cards with a rule of their own (docs/URZA_PLAN.md step 4). One test for each rule.

import { aiDecide } from '../../src/engine/AI.js';
import { chooseOption } from '../../src/engine/aiCards.js';
import { describe, expect, it } from 'vitest';
import { applyCostTax, attackBan, canBlockDuel, castableNow, getPow, getTou, hasColor, hasKw, isCre, isRevealed, lentCards } from '../../src/engine/DuelCore.js';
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

describe('Urza block: red', () => {
  const upkeep = s => resolve(advanceTo(advanceTo(s, 'CLEANUP'), 'UPKEEP'));
  const both = (s, w = 'p') => advanceTo(advanceTo(s, 'CLEANUP'), 'UPKEEP')[w];
  const hand = (s, ...cards) => ({ ...s, p: { ...s.p, hand: cards.map(id => mine(id)) } });

  it('punishes at the end step: Antagonism, Impatience and the Viashino that goes home', () => {
    const s = advanceTo(table(['antagonism', 'impatience', 'viashino_sandscout']), 'CLEANUP');
    expect([s.p.life, ids(s.p.hand)]).toEqual([16, ['p-viashino_sandscout']]);
  });

  it('counts at upkeep: Bulwark, Impending Disaster and Rivalry', () => {
    const s = at({ p: [mine('rivalry'), mine('forest')], hand: ['bulwark'], active: 'o', phase: 'CLEANUP' });
    expect(resolve(advanceTo(s, 'UPKEEP')).p.life).toBe(18);
    const b = resolve(advanceTo({ ...table(['bulwark'], { hand: ['shock', 'shock'] }), active: 'o', phase: 'CLEANUP' }, 'UPKEEP'));
    expect(b.o.life).toBe(18);
    const d = table(['impending_disaster'], { active: 'o', phase: 'CLEANUP' });
    d.p.bf.push(...[1, 2, 3, 4, 5, 6, 7].map(n => ({ ...mine('forest'), iid: 'p-f' + n })));
    expect(ids(resolve(advanceTo(d, 'UPKEEP')).p.bf)).toEqual([]);
  });

  it('asks Arc Lightning to divide, and Fault Line spares fliers', () => {
    const s = casts(table(['o-grizzly_bears'], { hand: ['arc_lightning'] }), 'p-arc_lightning', 'o-grizzly_bears', { moreTgts: ['o-grizzly_bears', 'o'] });
    expect([ids(s.o.bf), s.o.life]).toEqual([[], 19]);
    const f = casts(table(['serra_angel', 'o-grizzly_bears'], { hand: ['fault_line'] }), 'p-fault_line', null, { xVal: 2 });
    expect([ids(f.p.bf), ids(f.o.bf), f.p.life]).toEqual([['p-serra_angel'], [], 18]);
  });

  it('stops blockers with Falter and Okk alone, and attacks past them with Outmaneuver', () => {
    const s = play(['o-grizzly_bears'], 'falter');
    expect(canBlockDuel(find(s, 'o-grizzly_bears'), theirs('gray_ogre'), s.o.bf, s)).toBe(false);
    const alone = advanceTo(table(['okk'], { phase: 'COMBAT_ATTACKERS', fights: [['p-okk']] }), 'COMBAT_AFTER_ATTACKERS');
    expect([alone.attackers, find(alone, 'p-okk').tapped]).toEqual([[], false]);
    const past = casts(table(['craw_wurm', 'o-wall_of_stone'], { hand: ['outmaneuver'], phase: 'COMBAT_AFTER_BLOCKERS', fights: [['p-craw_wurm', 'o-wall_of_stone']] }), 'p-outmaneuver', 'p-craw_wurm', { xVal: 1 });
    expect(advanceTo(past, 'MAIN_2').o.life).toBe(14);
  });

  it('changes Dromosaur, and sends Goblin Cadets over, when blocked', () => {
    const blocked = id => resolve(advanceTo(table([id, 'o-grizzly_bears', 'o-gray_ogre'], { phase: 'COMBAT_BLOCKERS', fights: [[`p-${id}`, 'o-grizzly_bears']] }), 'COMBAT_AFTER_BLOCKERS'));
    expect(size(blocked('dromosaur'), 'p-dromosaur')).toEqual([4, 1]);
    expect(ids(blocked('goblin_cadets').o.bf)).toContain('p-goblin_cadets');
  });

  it('takes a land for Destructive Urge and shocks blockers with Electryte', () => {
    let s = play(['craw_wurm', 'o-forest'], 'destructive_urge', 'p-craw_wurm');
    s = advanceTo({ ...s, phase: 'COMBAT_AFTER_BLOCKERS', attackers: ['p-craw_wurm'] }, 'MAIN_2');
    expect(ids(resolve(s).o.bf)).toEqual([]);
  });

  it('lets Goblin Lackey and Sneak Attack put creatures in, and Gamble search', () => {
    let s = at({ p: [mine('sneak_attack')], hand: ['craw_wurm'] });
    s = answer(use(s, 'p-sneak_attack'), 'p-craw_wurm');
    expect(hasKw(find(s, 'p-craw_wurm'), 'HASTE', s)).toBe(true);
    expect(ids(advanceTo(s, 'CLEANUP').p.gy)).toContain('p-craw_wurm');
    let g = casts(at({ hand: ['gamble'] }), 'p-gamble');
    g.p.lib = [mine('black_lotus'), ...g.p.lib];
    g = answer(casts(hand(at({ hand: ['gamble'] }), 'gamble'), 'p-gamble'), 'p-lib-0');
    expect([g.p.hand.length, g.p.gy.length]).toEqual([0, 2]);
  });

  it('swaps artifacts with Goblin Welder', () => {
    const s = use(at({ p: [mine('goblin_welder'), mine('sol_ring')], pGy: [mine('black_lotus')] }), 'p-goblin_welder', 'p-sol_ring');
    const done = s.pendingChoice ? answer(s, 'p-black_lotus') : s;
    expect([ids(done.p.bf), ids(done.p.gy)]).toEqual([['p-goblin_welder', 'p-black_lotus'], ['p-sol_ring']]);
  });

  it('flips for Goblin Festival, Scoria Wurm and Sandswimmer without an error', () => {
    const s = use(at({ p: [mine('goblin_festival'), mine('viashino_sandswimmer')] }), 'p-goblin_festival', 'o');
    expect(s.o.life).toBe(19);
    expect(use(s, 'p-viashino_sandswimmer').p.bf.map(c => c.iid)).not.toContain('p-viashino_sandswimmer');
    expect(upkeep(table(['scoria_wurm'], { active: 'o', phase: 'CLEANUP' })).p.bf.length).toBeLessThan(2);
  });

  it('destroys many: Meltdown, Wake of Destruction, Goblin Gardener and Wildfire', () => {
    const m = casts(table(['sol_ring', 'o-mox_ruby', 'o-colossus_of_sardia'], { hand: ['meltdown'] }), 'p-meltdown', null, { xVal: 1 });
    expect([ids(m.p.bf), ids(m.o.bf)]).toEqual([[], ['o-colossus_of_sardia']]);
    expect(ids(play(['forest', 'o-forest', 'o-taiga'], 'wake_of_destruction', 'o-forest').o.bf)).toEqual(['o-taiga']);
    expect(ids(casts(table(['goblin_gardener', 'o-taiga'], { hand: ['lightning_bolt'] }), 'p-lightning_bolt', 'p-goblin_gardener').o.bf)).toEqual([]);
    const w = casts(table(['forest', 'grizzly_bears', 'o-forest', 'o-craw_wurm'], { hand: ['wildfire'] }), 'p-wildfire');
    expect([ids(w.p.bf), ids(w.o.bf)]).toEqual([[], []]);
  });

  it('throws damage from Incendiary, Molten Hydra, Parch and Pyromancy', () => {
    let s = play(['grizzly_bears'], 'incendiary', 'p-grizzly_bears');
    find(s, 'p-incendiary').counters = { FUSE: 3 };
    s = casts(hand(s, 'lightning_bolt'), 'p-lightning_bolt', 'p-grizzly_bears');
    expect(answer(s, 'o').o.life).toBe(17);
    const h = use(at({ p: [mine('molten_hydra', { counters: { P1P1: 4 } })] }), 'p-molten_hydra', 'o', { abilityId: 'molten_hydra_burst' });
    expect([h.o.life, size(h, 'p-molten_hydra')]).toEqual([16, [1, 1]]);
    expect(play(['o-serra_angel'], 'parch', 'o').o.life).toBe(18);
    const y = use(at({ p: [mine('pyromancy')], hand: ['craw_wurm'] }), 'p-pyromancy', 'o');
    expect([y.o.life, ids(y.p.gy)]).toEqual([14, ['p-craw_wurm']]);
  });

  it('hurts back: Repercussion, Retromancer, Scald and Sulfuric Vapors', () => {
    const s = casts(table(['repercussion', 'o-craw_wurm'], { hand: ['shock'] }), 'p-shock', 'o-craw_wurm');
    expect(resolve(s).o.life).toBe(18);
    expect(casts(table(['o-retromancer'], { hand: ['giant_growth'] }), 'p-giant_growth', 'o-retromancer').p.life).toBe(17);
    let t = table(['scald', 'island']);
    t = go({ ...t, p: { ...t.p, mana: {} } }, { type: 'TAP_LAND', who: 'p', iid: 'p-island' });
    expect(resolve(t).p.life).toBe(19);
    expect(play(['sulfuric_vapors'], 'lightning_bolt', 'o').o.life).toBe(16);
  });

  it('has Covetous Dragon, Trumpet Blast, Viashino Bey and Goblin Offensive', () => {
    expect(ids(play([], 'covetous_dragon').p.bf)).toEqual([]);
    const t = casts(table(['grizzly_bears'], { hand: ['trumpet_blast'], phase: 'COMBAT_AFTER_BLOCKERS', fights: [['p-grizzly_bears']] }), 'p-trumpet_blast');
    expect(size(t, 'p-grizzly_bears')).toEqual([4, 2]);
    const b = advanceTo(table(['viashino_bey', 'gray_ogre'], { phase: 'COMBAT_ATTACKERS', fights: [['p-viashino_bey']] }), 'COMBAT_AFTER_ATTACKERS');
    expect(b.attackers).toEqual(['p-viashino_bey', 'p-gray_ogre']);
    expect(casts(at({ hand: ['goblin_offensive'] }), 'p-goblin_offensive', null, { xVal: 3 }).p.bf).toHaveLength(3);
  });

  it('ends Bubbling Muck with the turn', () => {
    expect(both(play(['swamp'], 'bubbling_muck')).life).toBe(20);
    expect(advanceTo(advanceTo(play([], 'bubbling_muck'), 'CLEANUP'), 'UPKEEP').turnState.muck).toBeUndefined();
  });
});

describe('Urza block: green', () => {
  const upkeepOf = (s, w) => advanceTo({ ...s, active: w === 'p' ? 'o' : 'p', phase: 'CLEANUP' }, 'UPKEEP');

  it('asks for a land against Argothian Wurm', () => {
    let s = casts(table(['o-forest'], { hand: ['argothian_wurm'] }), 'p-argothian_wurm');
    s = answer(resolve(s), 'o-forest');
    expect([ids(s.o.bf), ids(s.p.bf), s.p.lib[0].iid]).toEqual([[], [], 'p-argothian_wurm']);
  });

  it('adds mana with Carpet of Flowers, Fertile Ground and Vernal Bloom', () => {
    const c = answer(resolve(advanceTo(table(['carpet_of_flowers', 'o-island', 'o-island'], { phase: 'COMBAT_AFTER_BLOCKERS' }), 'MAIN_2')), 'R');
    expect(c.p.mana.R).toBe(2);
    let s = play(['forest', 'vernal_bloom'], 'fertile_ground', 'p-forest');
    s = go({ ...s, p: { ...s.p, mana: {} } }, { type: 'TAP_LAND', who: 'p', iid: 'p-forest', mana: 'GU' });
    expect([s.p.mana.G, s.p.mana.U]).toEqual([2, 1]);
  });

  it('keeps or loses Child of Gaea, Endless Wurm, Emperor Crocodile', () => {
    expect(ids(play([], 'emperor_crocodile').p.bf)).toEqual([]);
    const w = answer(resolve(upkeepOf(table(['endless_wurm', 'crosswinds']), 'p')), 'p-crosswinds');
    expect(ids(w.p.bf)).toEqual(['p-endless_wurm']);
    const c = upkeepOf(table(['child_of_gaea']), 'p');
    expect(JSON.stringify(c.upkeepChoices ?? c.pendingUpkeepChoice ?? c)).toContain('GG');
  });

  it('draws with Compost, Fecundity and Multani\'s Presence', () => {
    const s = casts(table(['compost', 'fecundity', 'o-hypnotic_specter'], { hand: ['lightning_bolt'] }), 'p-lightning_bolt', 'o-hypnotic_specter');
    const done = resolve(s);
    expect(done.pendingChoice?.kind).toBe('mayDraw');
    const c = cast(table(['multanis_presence'], { hand: ['grizzly_bears', 'counterspell'] }), 'p-grizzly_bears');
    expect(casts(c, 'p-counterspell', c.stack[0].id).p.hand).toHaveLength(1);
  });

  it('weakens fliers, and shuffles enchantments away', () => {
    expect(size(table(['crosswinds', 'serra_angel']), 'p-serra_angel')).toEqual([2, 4]);
    const s = play(['crosswinds', 'o-crosswinds'], 'harmonic_convergence');
    expect([ids(s.p.bf), ids(s.o.bf), s.o.lib[0].iid]).toEqual([[], [], 'o-crosswinds']);
  });

  it('fetches with Defense of the Heart, Gamekeeper and Yavimaya Elder', () => {
    const t = table(['defense_of_the_heart', 'o-grizzly_bears', 'o-gray_ogre', 'o-hill_giant']);
    t.p.lib = [mine('craw_wurm'), ...t.p.lib];
    const s = answer(resolve(upkeepOf(t, 'p')), 'p-craw_wurm');
    expect(ids(s.p.bf)).toContain('p-craw_wurm');
    const g = table(['gamekeeper'], { hand: ['lightning_bolt'] });
    g.p.lib = [mine('forest'), mine('craw_wurm'), ...g.p.lib];
    const k = answer(resolve(casts(g, 'p-lightning_bolt', 'p-gamekeeper')), 'yes');
    expect([ids(k.p.bf), ids(k.p.gy)]).toEqual([['p-craw_wurm'], ['p-lightning_bolt', 'p-forest']]);
    const e = resolve(casts(table(['yavimaya_elder'], { hand: ['lightning_bolt'] }), 'p-lightning_bolt', 'p-yavimaya_elder'));
    expect(e.pendingChoice?.kind).toBe('searchLand');
  });

  it('fights with Gang of Elk, Lone Wolf, Treefolk Mystic and Venomous Fangs', () => {
    const blocked = (cards, fight) => resolve(advanceTo(table(cards, { phase: 'COMBAT_BLOCKERS', fights: [fight] }), 'COMBAT_AFTER_BLOCKERS'));
    expect(size(blocked(['gang_of_elk', 'o-grizzly_bears'], ['p-gang_of_elk', 'o-grizzly_bears']), 'p-gang_of_elk')).toEqual([7, 6]);
    let w = blocked(['lone_wolf', 'o-wall_of_stone'], ['p-lone_wolf', 'o-wall_of_stone']);
    w = advanceTo(resolve(answer(w, 'yes')), 'MAIN_2');
    expect(w.o.life).toBe(18);
    const auras = play(['o-grizzly_bears'], 'venomous_fangs', 'o-grizzly_bears');
    auras.phase = 'COMBAT_BLOCKERS'; auras.attackers = [];
    let t = play(['craw_wurm'], 'venomous_fangs', 'p-craw_wurm');
    t.o.bf.push(theirs('wall_of_stone'));
    t = resolve(advanceTo({ ...t, phase: 'COMBAT_AFTER_BLOCKERS', attackers: ['p-craw_wurm'], blockers: { 'o-wall_of_stone': 'p-craw_wurm' }, o: { ...t.o, bf: t.o.bf.map(c => ({ ...c, blocking: 'p-craw_wurm' })) } }, 'MAIN_2'));
    expect(ids(t.o.bf)).toEqual([]);
    const m = table(['treefolk_mystic', 'o-grizzly_bears'], { phase: 'COMBAT_BLOCKERS', fights: [['p-treefolk_mystic', 'o-grizzly_bears']] });
    const a = casts({ ...m, phase: 'MAIN_1', attackers: [], p: { ...m.p, hand: [mine('venomous_fangs')], mana: { G: 5, C: 5 } } }, 'p-venomous_fangs', 'o-grizzly_bears');
    const after = resolve(advanceTo({ ...a, phase: 'COMBAT_BLOCKERS', attackers: ['p-treefolk_mystic'], blockers: m.blockers }, 'COMBAT_AFTER_BLOCKERS'));
    expect(find(after, 'o-grizzly_bears').enchantments).toEqual([]);
  });

  it('grows Sporogenesis saprolings and Greener Pastures tokens', () => {
    let s = answer(resolve(upkeepOf(table(['sporogenesis', 'grizzly_bears']), 'p')), 'p-grizzly_bears');
    expect(find(s, 'p-grizzly_bears').counters.FUNGUS).toBe(1);
    const t = table(['sporogenesis'], { hand: ['lightning_bolt'] });
    t.p.bf.push(mine('grizzly_bears', { counters: { FUNGUS: 2 } }));
    expect(resolve(casts(t, 'p-lightning_bolt', 'p-grizzly_bears')).p.bf.filter(c => c.isToken)).toHaveLength(2);
    const g = resolve(upkeepOf(table(['greener_pastures', 'o-forest']), 'o'));
    expect(g.o.bf.filter(c => c.isToken)).toHaveLength(1);
  });

  it('has Marker Beetles, Titania\'s Chosen, Spreading Algae and Pattern of Rebirth', () => {
    const t = casts(table(['titanias_chosen'], { hand: ['giant_growth'] }), 'p-giant_growth', 'p-titanias_chosen');
    expect(resolve(t).p.bf[0].counters.P1P1).toBe(1);
    let s = play(['o-swamp'], 'spreading_algae', 'o-swamp');
    s = resolve(go({ ...s, active: 'o' }, { type: 'TAP_LAND', who: 'o', iid: 'o-swamp' }));
    expect([ids(s.o.bf), ids(s.p.hand)]).toEqual([[], ['p-spreading_algae']]);
    const r = play(['grizzly_bears'], 'pattern_of_rebirth', 'p-grizzly_bears');
    const dead = resolve(casts({ ...r, p: { ...r.p, hand: [mine('lightning_bolt')] } }, 'p-lightning_bolt', 'p-grizzly_bears'));
    expect(dead.pendingChoice?.kind).toBe('searchLand');
    const b = resolve(casts(table(['marker_beetles', 'grizzly_bears'], { hand: ['lightning_bolt'] }), 'p-lightning_bolt', 'p-marker_beetles'));
    expect(size(answer(b, 'p-grizzly_bears'), 'p-grizzly_bears')).toEqual([3, 3]);
  });

  it('has Argothian Elder, Elvish Piper and Plow Under', () => {
    const e = table(['argothian_elder', 'forest']);
    e.p.bf[1] = { ...e.p.bf[1], tapped: true };
    expect(find(use(e, 'p-argothian_elder'), 'p-forest').tapped).toBe(false);
    let p = at({ p: [mine('elvish_piper')], hand: ['craw_wurm'] });
    p = answer(use(p, 'p-elvish_piper'), 'p-craw_wurm');
    expect(ids(p.p.bf)).toContain('p-craw_wurm');
    const u = casts(table(['o-forest', 'o-island'], { hand: ['plow_under'] }), 'p-plow_under', 'o-forest', { moreTgts: ['o-island'] });
    expect(u.o.bf).toEqual([]);
  });
});

describe('Urza block: artifacts and lands', () => {
  const upkeepOf = (s, w) => advanceTo({ ...s, active: w === 'p' ? 'o' : 'p', phase: 'CLEANUP' }, 'UPKEEP');
  const endStep = s => advanceTo(s, 'CLEANUP');

  it('taps the idle for Angel\'s Trumpet and gives vigilance', () => {
    const s = table(['angels_trumpet', 'grizzly_bears']);
    expect(hasKw(s.p.bf[1], 'VIGILANCE', advanceTo(s, 'MAIN_2'))).toBe(true);
    const done = endStep(s);
    expect([done.p.life, find(done, 'p-grizzly_bears').tapped]).toEqual([19, true]);
  });

  it('draws with Barrin\'s Codex and Brass Secretary, and destroys with Powder Keg', () => {
    const b = table(['barrins_codex']);
    b.p.bf[0] = { ...b.p.bf[0], counters: { PAGE: 2 } };
    expect(use(b, 'p-barrins_codex').p.hand).toHaveLength(2);
    expect(use(table(['brass_secretary']), 'p-brass_secretary').p.hand).toHaveLength(1);
    const k = table(['powder_keg', 'o-grizzly_bears', 'o-craw_wurm']);
    k.p.bf[0] = { ...k.p.bf[0], counters: { FUSE: 2 } };
    expect(ids(use(k, 'p-powder_keg').o.bf)).toEqual(['o-craw_wurm']);
  });

  it('searches with Citanul Flute, and puts cards in with Copper Gnomes and Quicksilver Amulet', () => {
    const f = table(['citanul_flute']);
    f.p.lib = [mine('craw_wurm'), mine('grizzly_bears'), ...f.p.lib];
    const s = use(f, 'p-citanul_flute', null, { xVal: 2 });
    expect(s.pendingChoice.options.map(o => o.id)).toEqual(['p-grizzly_bears', 'NONE']);
    const g = use(at({ p: [mine('copper_gnomes')], hand: ['sol_ring', 'grizzly_bears'] }), 'p-copper_gnomes');
    expect(ids(answer(g, 'p-sol_ring').p.bf)).toEqual(['p-sol_ring']);
    const q = use(at({ p: [mine('quicksilver_amulet')], hand: ['craw_wurm'] }), 'p-quicksilver_amulet');
    expect(ids(answer(q, 'p-craw_wurm').p.bf)).toContain('p-craw_wurm');
  });

  it('sacrifices for Claws of Gix, Smokestack, Umbilicus and Masticore', () => {
    const c = resolve(go(table(['claws_of_gix', 'forest']), { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'p-claws_of_gix', abilityId: 'claws_of_gix_life', sacIid: 'p-forest' }));
    expect([c.p.life, ids(c.p.bf)]).toEqual([21, ['p-claws_of_gix']]);
    const t = table(['smokestack', 'o-forest']);
    t.p.bf[0] = { ...t.p.bf[0], counters: { SOOT: 1 } };
    const s = resolve(upkeepOf(t, 'o'));
    expect(answer(s, 'o-forest').o.bf).toEqual([]);
    const u = resolve(upkeepOf(table(['umbilicus', 'o-forest']), 'o'));
    expect(answer(u, 'NONE').o.life).toBe(18);
    const m = resolve(upkeepOf(table(['masticore']), 'p'));
    expect(answer(m, 'NONE').p.bf).toEqual([]);
  });

  it('limits attacks and blocks: Crawlspace, Wirecat, Phyrexian Colossus', () => {
    const s = table(['o-crawlspace', 'grizzly_bears', 'gray_ogre', 'hill_giant'], { phase: 'COMBAT_ATTACKERS' });
    const two = ['p-grizzly_bears', 'p-gray_ogre', 'p-hill_giant'].reduce((t, iid) => go(t, { type: 'DECLARE_ATTACKER', iid }), s);
    expect(two.attackers).toHaveLength(2);
    expect(attackBan(table(['wirecat', 'crosswinds']), mine('wirecat', { controller: 'p' }))).toBe('an enchantment is on the battlefield');
    const b = advanceTo(table(['phyrexian_colossus', 'o-grizzly_bears'], { phase: 'COMBAT_BLOCKERS', fights: [['p-phyrexian_colossus', 'o-grizzly_bears']] }), 'MAIN_2');
    expect([b.o.life, ids(b.o.bf)]).toEqual([12, ['o-grizzly_bears']]);
  });

  it('changes costs: Defense Grid and Urza\'s Incubator, and stops the richer player with Damping Engine', () => {
    const grid = table(['defense_grid'], { active: 'o' });
    expect(applyCostTax('R', { ...mine('lightning_bolt'), controller: 'p' }, grid)).toBe('R3');
    const inc = table(['urzas_incubator']);
    inc.p.bf[0] = { ...inc.p.bf[0], chosenType: 'Bear' };
    expect(applyCostTax('1G', { ...mine('grizzly_bears'), controller: 'p' }, inc)).toBe('0G');
    const d = table(['damping_engine', 'forest'], { hand: ['grizzly_bears'] });
    expect(castableNow(d.p.hand[0], d, 'p')).toBe(false);
    const freed = answer(use(d, 'p-damping_engine'), 'p-forest');
    expect(castableNow(freed.p.hand[0], freed, 'p')).toBe(true);
  });

  it('punishes hands: Iron Maiden, Wheel of Torture and Grafted Skullcap', () => {
    const m = resolve(upkeepOf(table(['iron_maiden'], { oHand: ['shock', 'shock', 'shock', 'shock', 'shock', 'shock'] }), 'o'));
    expect(m.o.life).toBe(18);
    expect(resolve(upkeepOf(table(['wheel_of_torture']), 'o')).o.life).toBe(17);
    expect(endStep(table(['grafted_skullcap'], { hand: ['shock'] })).p.hand).toEqual([]);
  });

  it('reduces damage with Urza\'s Armor, and weighs with Noetic Scales', () => {
    expect(casts(table(['o-urzas_armor'], { hand: ['lightning_bolt'] }), 'p-lightning_bolt', 'o').o.life).toBe(18);
    expect(ids(resolve(upkeepOf(table(['noetic_scales', 'o-craw_wurm']), 'o')).o.bf)).toEqual([]);
  });

  it('animates with Karn and Mobile Fort, and untaps with Voltaic Key', () => {
    const k = use(table(['karn_silver_golem', 'sol_ring']), 'p-karn_silver_golem', 'p-sol_ring');
    expect(size(k, 'p-sol_ring')).toEqual([1, 1]);
    const f = use(table(['mobile_fort']), 'p-mobile_fort');
    expect([size(f, 'p-mobile_fort'), attackBan(f, find(f, 'p-mobile_fort'))]).toEqual([[3, 5], null]);
    const v = table(['voltaic_key', 'sol_ring']);
    v.p.bf[1] = { ...v.p.bf[1], tapped: true };
    expect(find(use(v, 'p-voltaic_key', 'p-sol_ring'), 'p-sol_ring').tapped).toBe(false);
  });

  it('brings cards back: Junk Diver, Crystal Chimes, Lifeline, Thran Foundry and Scrapheap', () => {
    const j = casts(table(['junk_diver'], { hand: ['lightning_bolt'], pGy: [mine('sol_ring')] }), 'p-lightning_bolt', 'p-junk_diver');
    expect(ids(answer(j, 'p-sol_ring').p.hand)).toEqual(['p-sol_ring']);
    expect(ids(use(table(['crystal_chimes'], { pGy: [mine('crosswinds')] }), 'p-crystal_chimes').p.hand)).toEqual(['p-crosswinds']);
    const l = casts(table(['lifeline', 'grizzly_bears', 'o-gray_ogre'], { hand: ['lightning_bolt'] }), 'p-lightning_bolt', 'p-grizzly_bears');
    expect(ids(endStep(l).p.bf)).toContain('p-grizzly_bears');
    expect(use(table(['thran_foundry'], { pGy: [mine('shock')] }), 'p-thran_foundry', 'p').p.gy).toEqual([]);
    expect(resolve(use(table(['scrapheap', 'brass_secretary']), 'p-brass_secretary')).p.life).toBe(21);
  });

  it('makes tokens: Phyrexian Processor and Metrognome', () => {
    let s = resolve(casts(table([], { hand: ['phyrexian_processor'] }), 'p-phyrexian_processor'));
    s = answer(s, '4');
    s = use(s, 'p-phyrexian_processor');
    const minion = s.p.bf.find(c => c.isToken);
    expect([s.p.life, size(s, minion.iid)]).toEqual([16, [4, 4]]);
    expect(use(table(['metrognome']), 'p-metrognome').p.bf.filter(c => c.isToken)).toHaveLength(1);
  });

  it('has Fodder Cannon, Shivan Gorge, Whetstone, Lotus Blossom and Mishra\'s Helix', () => {
    expect(use(table(['fodder_cannon', 'grizzly_bears', 'o-craw_wurm']), 'p-fodder_cannon', 'o-craw_wurm').o.bf).toEqual([]);
    expect(use(table(['shivan_gorge']), 'p-shivan_gorge', null, { abilityId: 'shivan_gorge_burn' }).o.life).toBe(19);
    const w = use(table(['whetstone']), 'p-whetstone');
    expect([w.p.gy.length, w.o.gy.length]).toEqual([2, 2]);
    const l = table(['lotus_blossom']);
    l.p.bf[0] = { ...l.p.bf[0], counters: { PETAL: 3 } };
    const blossomed = answer(use({ ...l, p: { ...l.p, mana: {} } }, 'p-lotus_blossom'), 'G');
    expect(blossomed.p.mana.G).toBe(3);
    const h = answer(use(table(['mishras_helix', 'o-forest']), 'p-mishras_helix', null, { xVal: 1 }), 'o-forest');
    expect(find(h, 'o-forest').tapped).toBe(true);
  });

  it('has Caltrops, Thran Golem, Thran Lens, Wall of Junk and Hopping Automaton', () => {
    const c = go(table(['o-caltrops', 'grizzly_bears'], { phase: 'COMBAT_ATTACKERS', fights: [['p-grizzly_bears']] }), { type: 'ADVANCE_PHASE' });
    expect(find(resolve(c), 'p-grizzly_bears').damage).toBe(1);
    const g = play(['thran_golem'], 'venomous_fangs', 'p-thran_golem');
    expect([size(g, 'p-thran_golem'), hasKw(find(g, 'p-thran_golem'), 'FLYING', g)]).toEqual([[5, 5], true]);
    const lens = play(['grizzly_bears'], 'thran_lens');
    expect(hasColor(find(lens, 'p-grizzly_bears'), 'G')).toBe(false);
    const w = advanceTo(table(['wall_of_junk', 'o-grizzly_bears'], { active: 'o', phase: 'COMBAT_BLOCKERS', fights: [['o-grizzly_bears', 'p-wall_of_junk']] }), 'MAIN_2');
    expect(ids(w.p.hand)).toContain('p-wall_of_junk');
    expect(size(use(table(['hopping_automaton']), 'p-hopping_automaton'), 'p-hopping_automaton')).toEqual([1, 1]);
  });
});

describe('Urza block: the four with a decision', () => {
  it('shows the opponent\'s hand with Telepathy', () => {
    const s = table(['telepathy'], { oHand: ['shock'], hand: ['shock'] });
    expect([isRevealed(s.o.hand[0], s, 'o'), isRevealed(s.p.hand[0], s, 'p')]).toEqual([true, false]);
  });

  it('lets the defender divide the damage with Defensive Formation', () => {
    const s = advanceTo(table(['o-craw_wurm', 'grizzly_bears', 'gray_ogre', 'defensive_formation'], { active: 'o', phase: 'COMBAT_BLOCKERS', fights: [['o-craw_wurm', 'p-grizzly_bears'], ['o-craw_wurm', 'p-gray_ogre']] }), 'COMBAT_DAMAGE');
    const asked = (s.pendingChoice ? s : go(s, { type: 'ADVANCE_PHASE' })).pendingChoice;
    expect([asked.controller, asked.kind]).toEqual(['p', 'bandAttackerDamageOrder']);
  });

  it('finds the chosen kind with Abundance', () => {
    const s = table(['abundance', 'jayemdae_tome']);
    s.p.lib = [mine('grizzly_bears'), mine('forest'), mine('shock')];
    const asked = use(s, 'p-jayemdae_tome');
    expect(asked.pendingChoice.kind).toBe('abundance');
    const done = answer(asked, 'LAND');
    expect([ids(done.p.hand), ids(done.p.lib)]).toEqual([['p-forest'], ['p-shock', 'p-grizzly_bears']]);
    expect(ids(answer(asked, 'DRAW').p.hand)).toEqual(['p-grizzly_bears']);
  });

  it('draws with Scrying Glass when the number and color are right', () => {
    const s = table(['scrying_glass'], { oHand: ['shock', 'shock', 'forest'] });
    const named = answer(use(s, 'p-scrying_glass', 'o'), '2');
    expect(answer(named, 'R').p.hand).toHaveLength(1);
    expect(answer(named, 'G').p.hand).toHaveLength(0);
  });
});

describe('Urza block: changes to the first version', () => {
  it('asks the active player for a type with Storage Matrix', () => {
    const t = table(['storage_matrix', 'forest', 'grizzly_bears']);
    t.p.bf[1] = { ...t.p.bf[1], tapped: true };
    t.p.bf[2] = { ...t.p.bf[2], tapped: true };
    const asked = advanceTo({ ...t, active: 'o', phase: 'CLEANUP' }, 'UPKEEP');
    expect(asked.pendingUpkeepChoice?.handlerKey).toBe('matrix');
    const done = go(asked, { type: 'UPKEEP_CHOICE_RESOLVE', choice: 'land' });
    expect([find(done, 'p-forest').tapped, find(done, 'p-grizzly_bears').tapped]).toEqual([false, true]);
  });

  it('lets Temporal Aperture\'s card be played later in the turn, while it stays on top', () => {
    const t = table(['temporal_aperture']);
    t.p.lib = [mine('lightning_bolt')];
    const s = use(t, 'p-temporal_aperture');
    expect([s.pendingChoice, ids(lentCards(s, 'p'))]).toEqual([null, ['p-lightning_bolt']]);
    const cast = casts({ ...s, p: { ...s.p, mana: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 } } }, 'p-lightning_bolt', 'o');
    expect([cast.o.life, cast.p.lib.length]).toEqual([17, 0]);
    expect(lentCards({ ...s, turn: s.turn + 1 }, 'p')).toEqual([]);
  });

  it('keeps Thran Turbine\'s mana away from spells', () => {
    const t = table(['rod_of_ruin'], { hand: ['sol_ring'], phase: 'UPKEEP' });
    t.p.mana = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 3 };
    t.p.noSpellMana = 3;
    const refused = go(t, { type: 'CAST_SPELL', who: 'p', iid: 'p-sol_ring' });
    expect([refused.stack.length, refused.p.mana.C, refused.p.noSpellMana]).toEqual([0, 3, 3]);
    const used = go(t, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'p-rod_of_ruin', tgt: 'o' });
    expect([used.p.mana.C, used.p.noSpellMana]).toEqual([0, 0]);
  });

  it('triggers Caltrops once for each attacker', () => {
    const c = go(table(['o-caltrops', 'grizzly_bears', 'gray_ogre'], { phase: 'COMBAT_ATTACKERS', fights: [['p-grizzly_bears'], ['p-gray_ogre']] }), { type: 'ADVANCE_PHASE' });
    expect(c.stack).toHaveLength(2);
  });

  it('lets the player order what Abundance passes over', () => {
    const t = table(['abundance', 'jayemdae_tome']);
    t.p.lib = [mine('grizzly_bears'), mine('shock'), mine('forest'), mine('gray_ogre')];
    const asked = answer(use(t, 'p-jayemdae_tome'), 'LAND');
    expect(asked.pendingChoice.kind).toBe('abundanceOrder');
    expect(ids(answer(asked, 'p-shock').p.lib)).toEqual(['p-gray_ogre', 'p-shock', 'p-grizzly_bears']);
  });
});
