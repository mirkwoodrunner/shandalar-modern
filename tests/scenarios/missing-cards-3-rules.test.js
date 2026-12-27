/**
 * @module-tag engine
 */
// The third batch of cards that the pool listed and the game didn't have. Most of them ask a question as they resolve.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { applyCostTax, castableNow, drawD, duelReducer, getPow, getTou, isBlocked, knownNames } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { advanceTo, answer, at, cast, casts, find, go, ids, many, mine, resolve, theirs, use } from './_table.js';

const size = (s, iid) => [getPow(find(s, iid), s), getTou(find(s, iid), s)];
const options = s => s.pendingChoice?.options.map(o => o.id);
const POOR = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
/** Blocks have been declared, and nobody has done anything since. */
const fighting = (fights, table) => at({ phase: PHASE.COMBAT_AFTER_BLOCKERS, fights, ...table });
/** Math.random gives these, one after another, and then the last of them forever. */
const dice = (...rolls) => vi.spyOn(Math, 'random').mockImplementation(() => (rolls.length > 1 ? rolls.shift() : rolls[0]));
afterEach(() => vi.restoreAllMocks());

describe('@engine Scenario: creatures of the third batch', () => {
  it('Firestorm Phoenix returns to its hand, and waits there for a turn', () => {
    const s = casts(at({ hand: ['lightning_bolt'], p: [mine('firestorm_phoenix')] }), 'p-lightning_bolt', 'p-firestorm_phoenix');
    expect([ids(s.p.hand), ids(s.p.gy)]).toEqual([['p-firestorm_phoenix'], ['p-lightning_bolt']]);
    expect(castableNow(s.p.hand[0], s, 'p')).toBe(false);
    expect(casts(s, 'p-firestorm_phoenix').p.bf).toEqual([]);
    const theirTurn = advanceTo(s, PHASE.MAIN_1);
    expect(theirTurn.active).toBe('o');
    expect(castableNow(theirTurn.p.hand[0], theirTurn, 'p')).toBe(false);
    const next = advanceTo(advanceTo(theirTurn, PHASE.END), PHASE.MAIN_1);
    expect(castableNow(next.p.hand[0], next, 'p')).toBe(true);
  });

  it("Frankenstein's Monster is stitched together from the graveyard", () => {
    const table = { hand: ['frankensteins_monster'], pGy: [mine('grizzly_bears'), mine('hill_giant'), mine('gray_ogre')] };
    let s = casts(at(table), 'p-frankensteins_monster', null, { xVal: 2 });
    expect(ids(s.p.exile)).toEqual(['p-grizzly_bears', 'p-gray_ogre']);
    s = answer(answer(s, 'P2P0'), 'P0P2');
    expect(s.pendingChoice).toBeNull();
    expect(size(s, 'p-frankensteins_monster')).toEqual([2, 3]);
    const short = casts(at(table), 'p-frankensteins_monster', null, { xVal: 4 });
    expect([short.p.bf.length, ids(short.p.gy).includes('p-frankensteins_monster')]).toEqual([0, true]);
  });

  it('Nameless Race is as big as the life paid, up to what is white on the other side', () => {
    const table = { hand: ['nameless_race'], o: [theirs('white_knight'), theirs('savannah_lions'), theirs('hill_giant')], oGy: [theirs('swords_to_plowshares')] };
    const s = casts(at(table), 'p-nameless_race');
    expect(options(s)).toEqual(['0', '1', '2', '3']);
    const big = answer(s, '3');
    expect([big.p.life, size(big, 'p-nameless_race')]).toEqual([17, [3, 3]]);
    expect(ids(answer(s, '0').p.gy)).toContain('p-nameless_race');
    expect(ids(casts(at({ ...table, o: [], oGy: [] }), 'p-nameless_race').p.gy)).toContain('p-nameless_race');
  });

  it('Wood Elemental is as big as the untapped Forests it takes', () => {
    const forests = [...many(mine('forest'), 3), mine('forest', { iid: 'tapped', tapped: true }), mine('island')];
    const s = casts(at({ hand: ['wood_elemental'], p: forests }), 'p-wood_elemental');
    expect(options(s)).toEqual(['0', '1', '2', '3']);
    const big = answer(s, '2');
    expect(size(big, 'p-wood_elemental')).toEqual([2, 2]);
    expect(big.p.bf.filter(c => c.id === 'forest')).toHaveLength(2);
  });

  it('Nebuchadnezzar names what the opponent has shown, and discards what he finds', () => {
    const s = at({ p: [mine('nebuchadnezzar')], o: [theirs('hill_giant')], oHand: ['hill_giant', 'gray_ogre'].map(id => id) });
    s.o.hand = [theirs('hill_giant', { iid: 'h1' }), theirs('hill_giant', { iid: 'h2' }), theirs('gray_ogre')];
    expect(knownNames(s, 'o')).toEqual(['Forest', 'Hill Giant', 'Island', 'Mountain', 'Plains', 'Swamp']);
    const asked = use(s, 'p-nebuchadnezzar', null, { xVal: 3 });
    expect(asked.p.mana.C).toBe(6);
    expect(ids(answer(asked, 'Hill Giant').o.hand)).toEqual(['o-gray_ogre']);
    expect(answer(asked, 'Island').o.hand).toHaveLength(3);
    expect(use({ ...s, active: 'o' }, 'p-nebuchadnezzar', null, { xVal: 3 }).pendingChoice).toBeFalsy();
  });

  it('Petra Sphinx gives the card to whoever names it, and else the graveyard gets it', () => {
    const s = at({ p: [mine('petra_sphinx')] });
    s.p.lib = [mine('hill_giant'), ...s.p.lib];
    const asked = use(s, 'p-petra_sphinx', 'p');
    expect(options(asked)).toEqual(['Forest', 'Hill Giant']);
    expect(ids(answer(asked, 'Hill Giant').p.hand)).toEqual(['p-hill_giant']);
    expect(ids(answer(asked, 'Forest').p.gy)).toEqual(['p-hill_giant']);
    expect(use(s, 'p-petra_sphinx', 'o').pendingChoice.controller).toBe('o');
  });

  it('Scarwood Bandits take an artifact unless the opponent pays, and lose it when they go', () => {
    const s = use(at({ hand: ['lightning_bolt'], p: [mine('scarwood_bandits')], o: [theirs('jayemdae_tome')] }), 'p-scarwood_bandits', 'o-jayemdae_tome');
    expect(s.pendingChoice).toMatchObject({ kind: 'holdUp', controller: 'o' });
    const paid = answer(s, 'PAY');
    expect([find(paid, 'o-jayemdae_tome').controller, paid.o.mana.C]).toEqual(['o', 7]);
    const taken = answer(s, 'NO');
    expect(find(taken, 'o-jayemdae_tome').controller).toBe('p');
    expect(find(casts(taken, 'p-lightning_bolt', 'p-scarwood_bandits'), 'o-jayemdae_tome').controller).toBe('o');
  });
});

describe('@engine Scenario: enchantments of the third batch', () => {
  it("Land's Edge turns land cards into damage, for both players", () => {
    const s = at({ hand: ['forest', 'hill_giant'], p: [mine('lands_edge')], oHand: ['island'] });
    const edge = (sacIid, tgt, who) => use(s, 'p-lands_edge', tgt, { abilityId: 'lands_edge_throw', sacIid }, who);
    expect([edge('p-forest', 'o').o.life, edge('p-hill_giant', 'o').o.life]).toEqual([18, 20]);
    expect(ids(edge('p-hill_giant', 'o').p.gy)).toEqual(['p-hill_giant']);
    expect(edge('o-island', 'p', 'o').p.life).toBe(18);
  });

  it('Land Equilibrium makes the opponent give up a land for each new one', () => {
    const table = { active: 'o', p: [mine('land_equilibrium'), mine('island')], oHand: ['forest'] };
    const play = s => resolve(go(s, { type: 'PLAY_LAND', who: 'o', iid: 'o-forest' }));
    const even = play(at({ ...table, o: [theirs('mountain')] }));
    expect(even.pendingChoice).toMatchObject({ kind: 'giveUpLand', controller: 'o' });
    expect(ids(answer(even, 'o-mountain').o.bf)).toEqual(['o-forest']);
    expect(play(at(table)).pendingChoice).toBeFalsy();
  });

  it('Invoke Prejudice taxes creatures of the wrong colors', () => {
    const s = at({ active: 'o', p: [mine('invoke_prejudice'), mine('hill_giant')], oHand: ['gray_ogre', 'grizzly_bears'] });
    expect(cast(s, 'o-gray_ogre', null, {}, 'o').triggerQueue.length + cast(s, 'o-gray_ogre', null, {}, 'o').stack.length).toBe(1);
    expect(casts(s, 'o-gray_ogre', null, {}, 'o').pendingConditionalCounter).toBeFalsy();
    expect(casts(s, 'o-grizzly_bears', null, {}, 'o').pendingConditionalCounter).toMatchObject({ targetCaster: 'o', cost: 2 });
  });

  it('Chains of Mephistopheles turn draws into discards, or into mills', () => {
    const s = at({ p: [mine('chains_of_mephistopheles')], hand: ['hill_giant', 'gray_ogre'] });
    const asked = drawD(s, 'p', 2);
    expect(options(asked)).toEqual(['p-hill_giant', 'p-gray_ogre']);
    const once = answer(asked, 'p-hill_giant');
    expect([once.p.hand.length, options(once).length]).toEqual([2, 2]);
    expect(answer(once, 'p-gray_ogre').p.gy).toHaveLength(2);
    const empty = drawD({ ...s, p: { ...s.p, hand: [] } }, 'p', 2);
    expect([empty.p.hand.length, empty.p.gy.length]).toEqual([0, 2]);
    // The first card of the draw step is free, a second one isn't.
    const mined = advanceTo(at({ phase: PHASE.END, active: 'o', p: [mine('chains_of_mephistopheles'), mine('howling_mine')], hand: ['hill_giant'] }), PHASE.DRAW);
    expect([mined.p.hand.length, mined.pendingChoice.kind]).toEqual([2, 'chains']);
    expect(answer(mined, 'p-hill_giant').p.hand).toHaveLength(2);
  });

  it('Two Chains of Mephistopheles cost two discards for each draw', () => {
    const s = drawD(at({ p: [mine('chains_of_mephistopheles')], o: [theirs('chains_of_mephistopheles')], hand: ['hill_giant', 'gray_ogre', 'grizzly_bears'] }), 'p');
    const done = answer(answer(s, 'p-hill_giant'), 'p-gray_ogre');
    expect([done.pendingChoice, done.p.hand.length, done.p.gy.length]).toEqual([null, 2, 2]);
  });

  it('Imprison counters abilities and stops attacks while it is paid for', () => {
    const s = casts(at({ hand: ['imprison'], o: [theirs('prodigal_sorcerer')] }), 'p-imprison', 'o-prodigal_sorcerer');
    const pinged = use(s, 'o-prodigal_sorcerer', 'p', {}, 'o');
    expect([pinged.pendingChoice.kind, pinged.p.life]).toEqual(['imprison', 20]);
    const held = answer(pinged, 'PAY');
    expect([held.p.life, held.stack.length, held.p.bf.length]).toEqual([20, 0, 1]);
    const broken = answer(pinged, 'NO');
    expect([broken.p.life, ids(broken.p.gy)]).toEqual([19, ['p-imprison']]);

    const attack = { ...s, active: 'o', phase: PHASE.COMBAT_ATTACKERS };
    const asked = resolve(go(attack, { type: 'DECLARE_ATTACKER', iid: 'o-prodigal_sorcerer' }, { type: 'ADVANCE_PHASE' }));
    const stopped = answer({ ...asked, p: { ...asked.p, mana: { ...POOR, C: 1 } } }, 'PAY');
    expect([stopped.attackers, find(stopped, 'o-prodigal_sorcerer').tapped]).toEqual([[], true]);
    expect(answer(asked, 'NO').attackers).toEqual(['o-prodigal_sorcerer']);
  });

  it('Imprison frees what its creature was blocking', () => {
    const s = casts(at({ hand: ['imprison'], p: [mine('hill_giant')], o: [theirs('gray_ogre')] }), 'p-imprison', 'o-gray_ogre');
    const blocked = go({ ...s, phase: PHASE.COMBAT_BLOCKERS, attackers: ['p-hill_giant'] }, { type: 'DECLARE_BLOCKER', blId: 'o-gray_ogre', attId: 'p-hill_giant' }, { type: 'ADVANCE_PHASE' });
    const asked = resolve({ ...blocked, p: { ...blocked.p, mana: { ...POOR, C: 1 } } });
    expect(isBlocked(asked, 'p-hill_giant')).toBe(true);
    expect(isBlocked(answer(asked, 'PAY'), 'p-hill_giant')).toBe(false);
  });

  it('Equinox counters what would destroy your lands, and nothing else', () => {
    const s = casts(at({ hand: ['equinox'], p: [mine('plains'), mine('forest')], o: [theirs('hill_giant')], oHand: ['stone_rain', 'armageddon', 'lightning_bolt'] }), 'p-equinox', 'p-plains');
    expect(find(s, 'p-plains').activated.effect).toBe('counterLandDestruction');
    const reply = (iid, tgt) => {
      const t = cast({ ...s, active: 'o' }, iid, tgt, {}, 'o');
      return resolve(go(t, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'p-plains', tgt: t.stack[0].id }));
    };
    expect(reply('o-stone_rain', 'p-forest').p.bf).toHaveLength(3);
    expect(reply('o-armageddon', null).p.bf).toHaveLength(3);
    expect(reply('o-lightning_bolt', 'p').p.life).toBe(17);
  });

  it('City in a Bottle breaks everything from Arabian Nights, and keeps it out', () => {
    const s = casts(at({ hand: ['city_in_a_bottle', 'kird_ape', 'desert'], p: [mine('juzam_djinn'), mine('hill_giant')], o: [theirs('library_of_alexandria')] }), 'p-city_in_a_bottle');
    expect([ids(s.p.bf), ids(s.o.bf)]).toEqual([['p-hill_giant', 'p-city_in_a_bottle'], []]);
    expect(casts(s, 'p-kird_ape').p.bf).toHaveLength(2);
    expect(go(s, { type: 'PLAY_LAND', who: 'p', iid: 'p-desert' }).p.bf).toHaveLength(2);
  });
});

describe('@engine Scenario: spells of the third batch', () => {
  it("All Hallow's Eve screams twice, and then all of the dead rise", () => {
    let s = casts(at({ hand: ['all_hallows_eve'], pGy: [mine('hill_giant')], oGy: [theirs('gray_ogre'), theirs('lightning_bolt')] }), 'p-all_hallows_eve');
    expect(s.p.exile[0].counters.SCREAM).toBe(2);
    s = advanceTo(advanceTo(s, PHASE.UPKEEP), PHASE.UPKEEP);
    expect([s.active, s.p.exile[0].counters.SCREAM, s.p.bf.length]).toEqual(['p', 1, 0]);
    s = advanceTo(advanceTo(s, PHASE.UPKEEP), PHASE.UPKEEP);
    expect([ids(s.p.bf), ids(s.o.bf), ids(s.p.gy), s.p.exile]).toEqual([['p-hill_giant'], ['o-gray_ogre'], ['p-all_hallows_eve'], []]);
  });

  it('Backdraft gives back half of what a sorcery dealt', () => {
    const s = casts(at({ active: 'o', hand: ['backdraft'], oHand: ['fireball', 'lightning_bolt'] }), 'o-fireball', 'p', { xVal: 5 }, 'o');
    expect(s.p.life).toBe(15);
    expect(casts(s, 'p-backdraft').o.life).toBe(18);
    const bolt = casts(at({ active: 'o', hand: ['backdraft'], oHand: ['lightning_bolt'] }), 'o-lightning_bolt', 'p', {}, 'o');
    expect(casts(bolt, 'p-backdraft').o.life).toBe(20);
  });

  it('Blood of the Martyr takes the damage of chosen creatures', () => {
    const s = casts(at({ hand: ['blood_of_the_martyr'], p: [mine('hill_giant'), mine('gray_ogre')], o: [theirs('grizzly_bears')], oHand: ['earthquake'] }), 'p-blood_of_the_martyr');
    expect(options(s)).toEqual(['ALL', 'p-hill_giant', 'p-gray_ogre', 'o-grizzly_bears', 'NONE']);
    const quake = t => casts({ ...t, active: 'o' }, 'o-earthquake', null, { xVal: 3 }, 'o');
    const all = quake(answer(s, 'ALL'));
    expect([all.p.life, all.p.bf.length, all.o.bf.length]).toEqual([11, 2, 0]);
    const one = quake(answer(answer(s, 'p-gray_ogre'), 'NONE'));
    expect([one.p.life, ids(one.p.bf)]).toEqual([14, ['p-gray_ogre']]);
  });

  it('Enchantment Alteration moves an Aura, and control with it', () => {
    let s = casts(at({ hand: ['control_magic', 'enchantment_alteration'], p: [mine('grizzly_bears')], o: [theirs('hill_giant'), theirs('gray_ogre'), theirs('mountain')] }), 'p-control_magic', 'o-hill_giant');
    expect(find(s, 'o-hill_giant').controller).toBe('p');
    s = casts(s, 'p-enchantment_alteration', 'p-control_magic');
    expect(options(s).sort()).toEqual(['o-gray_ogre', 'p-grizzly_bears']);
    s = answer(s, 'o-gray_ogre');
    expect([find(s, 'o-hill_giant').controller, find(s, 'o-gray_ogre').controller]).toEqual(['o', 'p']);
  });

  it('Enchantment Alteration moves a land Aura to a land', () => {
    let s = casts(at({ hand: ['psychic_venom', 'enchantment_alteration'], p: [mine('island')], o: [theirs('hill_giant'), theirs('mountain'), theirs('swamp')] }), 'p-psychic_venom', 'o-mountain');
    s = answer(casts(s, 'p-enchantment_alteration', 'p-psychic_venom'), 'o-swamp');
    expect(resolve(go(s, { type: 'TAP_LAND', who: 'o', iid: 'o-swamp', mana: 'B' })).o.life).toBe(18);
    expect(resolve(go(s, { type: 'TAP_LAND', who: 'o', iid: 'o-mountain', mana: 'R' })).o.life).toBe(20);
  });

  it('Eureka goes around until nobody has anything more to put down', () => {
    let s = casts(at({ hand: ['eureka', 'colossus_of_sardia', 'forest', 'lightning_bolt'], oHand: ['mahamoti_djinn'] }), 'p-eureka');
    expect([s.pendingChoice.controller, options(s)]).toEqual(['p', ['p-colossus_of_sardia', 'p-forest', 'NONE']]);
    s = answer(s, 'p-colossus_of_sardia');
    expect(s.pendingChoice.controller).toBe('o');
    s = answer(s, 'NONE');
    s = answer(s, 'p-forest');
    s = answer(s, 'o-mahamoti_djinn');
    expect([s.pendingChoice, ids(s.p.bf), ids(s.o.bf)]).toEqual([null, ['p-colossus_of_sardia', 'p-forest'], ['o-mahamoti_djinn']]);
  });

  it('False Orders sends a blocker to another attacker', () => {
    const table = { hand: ['false_orders'], p: [mine('hill_giant'), mine('gray_ogre')], o: [theirs('grizzly_bears')] };
    const s = fighting([['p-hill_giant', 'o-grizzly_bears'], ['p-gray_ogre', null]], table);
    expect(castableNow(getCardById('false_orders'), { ...s, phase: PHASE.MAIN_1 }, 'p')).toBe(false);
    const asked = casts(s, 'p-false_orders', 'o-grizzly_bears');
    expect(isBlocked(asked, 'p-hill_giant')).toBe(false);
    const moved = answer(asked, 'p-gray_ogre');
    expect([isBlocked(moved, 'p-gray_ogre'), isBlocked(moved, 'p-hill_giant')]).toEqual([true, false]);
    expect(advanceTo(answer(asked, 'NONE'), PHASE.MAIN_2).o.life).toBe(15);
  });

  it('Juxtapose exchanges the greatest creatures, and then the greatest artifacts', () => {
    const s = casts(at({ hand: ['juxtapose'], p: [mine('grizzly_bears'), mine('mox_jet')], o: [theirs('hill_giant'), theirs('gray_ogre'), theirs('hurloon_minotaur'), theirs('jayemdae_tome'), theirs('sol_ring')] }), 'p-juxtapose', 'o');
    expect(ids(s.p.bf).sort()).toEqual(['o-hill_giant', 'o-jayemdae_tome']);
    expect(ids(s.o.bf).sort()).toEqual(['o-gray_ogre', 'o-hurloon_minotaur', 'o-sol_ring', 'p-grizzly_bears', 'p-mox_jet']);
    const tied = casts(at({ hand: ['juxtapose'], p: [mine('grizzly_bears')], o: [theirs('gray_ogre'), theirs('hurloon_minotaur')] }), 'p-juxtapose', 'o');
    expect([tied.pendingChoice.controller, options(tied)]).toEqual(['o', ['o-gray_ogre', 'o-hurloon_minotaur']]);
    expect(ids(answer(tied, 'o-gray_ogre').p.bf)).toEqual(['o-gray_ogre']);
  });

  it('Metamorphosis makes one more mana than the creature cost', () => {
    const s = casts(at({ mana: 1, hand: ['metamorphosis'], p: [mine('hill_giant')] }), 'p-metamorphosis', null, { additionalCostIid: 'p-hill_giant' });
    expect(answer(s, 'B').p.mana).toMatchObject({ B: 6, G: 0 });
  });

  it('Orcish Catapult spreads its counters at random', () => {
    dice(0.99);
    const s = casts(at({ hand: ['orcish_catapult'], o: [theirs('hill_giant'), theirs('gray_ogre'), theirs('wall_of_stone')] }), 'p-orcish_catapult', null, { xVal: 5 });
    const counters = [...s.o.bf, ...s.o.gy].reduce((sum, c) => sum + (c.counters?.M0M1 ?? 0), 0);
    expect(counters + (s.o.gy.length ? 1 : 0)).toBeGreaterThan(0);
    expect(s.p.bf).toEqual([]);
  });

  it('Psychic Purge stings, and more so whoever makes you discard it', () => {
    expect(casts(at({ hand: ['psychic_purge'] }), 'p-psychic_purge', 'o').o.life).toBe(19);
    const s = at({ active: 'o', oHand: ['mind_twist'], hand: ['psychic_purge'] });
    expect(casts(s, 'o-mind_twist', 'p', { xVal: 1 }, 'o').o.life).toBe(15);
  });

  it('Reincarnation brings back a creature when its target dies', () => {
    const s = casts(at({ hand: ['reincarnation', 'lightning_bolt'], p: [mine('hill_giant')], pGy: [mine('mahamoti_djinn')] }), 'p-reincarnation', 'p-hill_giant');
    const died = casts(s, 'p-lightning_bolt', 'p-hill_giant');
    expect(options(died)).toEqual(['p-mahamoti_djinn', 'p-hill_giant']);
    expect(ids(answer(died, 'p-mahamoti_djinn').p.bf)).toEqual(['p-mahamoti_djinn']);
  });
});

describe('@engine Scenario: artifacts and lands of the third batch', () => {
  it('Golgothian Sylex sweeps up Antiquities, itself included', () => {
    const s = use(at({ p: [mine('golgothian_sylex'), mine('strip_mine'), mine('sol_ring')], o: [theirs('su_chi'), theirs('hill_giant')] }), 'p-golgothian_sylex');
    expect([ids(s.p.bf), ids(s.o.bf)]).toEqual([['p-sol_ring'], ['o-hill_giant']]);
  });

  it('Gauntlets of Chaos exchange permanents of a kind, and strip them of Auras', () => {
    const table = { hand: ['holy_strength'], p: [mine('gauntlets_of_chaos'), mine('grizzly_bears'), mine('forest')], o: [theirs('mahamoti_djinn')] };
    const s = use(casts(at(table), 'p-holy_strength', 'p-grizzly_bears'), 'p-gauntlets_of_chaos', 'o-mahamoti_djinn');
    expect(options(s)).toEqual(['p-grizzly_bears']);
    const done = answer(s, 'p-grizzly_bears');
    expect([ids(done.p.bf), ids(done.o.bf)]).toEqual([['p-forest', 'o-mahamoti_djinn'], ['p-grizzly_bears']]);
    expect(ids(done.p.gy).sort()).toEqual(['p-gauntlets_of_chaos', 'p-holy_strength']);
  });

  it('Knowledge Vault stores cards for a new hand, and loses them when it goes', () => {
    const ready = s => ({ ...s, p: { ...s.p, bf: s.p.bf.map(c => ({ ...c, tapped: false })) } });
    let s = at({ p: [mine('knowledge_vault')], hand: ['hill_giant'], oHand: ['shatter'] });
    s = ready(use(ready(use(s, 'p-knowledge_vault')), 'p-knowledge_vault'));
    expect([s.p.exile.length, s.p.exile.every(c => c.faceDown)]).toEqual([2, true]);
    const opened = use(s, 'p-knowledge_vault', null, { abilityId: 'knowledge_vault_open' });
    expect([opened.p.hand.length, opened.p.hand.some(c => c.faceDown), ids(opened.p.gy).sort()]).toEqual([2, false, ['p-hill_giant', 'p-knowledge_vault']]);
    const lost = casts(s, 'o-shatter', 'p-knowledge_vault', {}, 'o');
    expect([lost.p.exile.length, lost.p.gy.length]).toEqual([0, 3]);
  });

  it('North Star pays for one spell with any mana', () => {
    const s = use(at({ mana: 0, p: [mine('north_star', {})], hand: ['hill_giant', 'mahamoti_djinn'] }), 'p-north_star');
    expect(s.p.northStar).toBeFalsy();
    const lit = { ...s, p: { ...s.p, northStar: true, mana: { ...POOR, G: 10 } } };
    expect(applyCostTax('4UU', lit.p.hand[1], lit)).toBe('6');
    const done = casts(lit, 'p-mahamoti_djinn');
    expect([ids(done.p.bf).includes('p-mahamoti_djinn'), done.p.northStar]).toEqual([true, undefined]);
    expect(casts(done, 'p-hill_giant').p.hand).toHaveLength(1);
    const red = casts({ ...lit, p: { ...lit.p, mana: { ...POOR, R: 4 } } }, 'p-hill_giant');
    expect(red.p.northStar).toBe(true);
  });

  it("Pandora's Box deals out copies of a creature from the decks", () => {
    // Heads both times. Ids are drawn from these rolls too, so no two are the same.
    dice(...Array.from({ length: 200 }, (_, i) => 0.99 - i / 1e5));
    const s = use(at({ p: [mine('pandoras_box')], hand: ['hill_giant'] }), 'p-pandoras_box');
    expect([...s.p.bf, ...s.o.bf].filter(c => c.isToken).map(c => c.id)).toEqual(['hill_giant', 'hill_giant']);
  });

  it('Reflecting Mirror turns a spell on its caster', () => {
    const s = cast(at({ active: 'o', p: [mine('reflecting_mirror')], oHand: ['lightning_bolt', 'fireball'] }), 'o-lightning_bolt', 'p', {}, 'o');
    const mirror = (t, xVal) => resolve(go(t, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'p-reflecting_mirror', tgt: t.stack[0].id, xVal }));
    const turned = mirror(s, 2);
    expect([turned.p.life, turned.o.life]).toEqual([20, 17]);
    expect(mirror(s, 1).p.life).toBe(17);
  });

  it('Sword of the Ages throws the power of the creatures it takes', () => {
    const table = { p: [mine('sword_of_the_ages'), mine('hill_giant'), mine('gray_ogre'), mine('grizzly_bears')] };
    const s = use(at(table), 'p-sword_of_the_ages', 'o', { sacIids: ['p-hill_giant', 'p-gray_ogre'] });
    expect([s.o.life, ids(s.p.bf), s.p.gy, ids(s.p.exile).sort()]).toEqual([15, ['p-grizzly_bears'], [], ['p-gray_ogre', 'p-hill_giant', 'p-sword_of_the_ages']]);
    expect(find(casts(at({ hand: ['sword_of_the_ages'] }), 'p-sword_of_the_ages'), 'p-sword_of_the_ages').tapped).toBe(true);
  });

  it('Wand of Ith asks for life, or takes the card', () => {
    const s = use(at({ p: [mine('wand_of_ith')], oHand: ['hill_giant'] }), 'p-wand_of_ith', 'o');
    expect(s.pendingChoice).toMatchObject({ kind: 'wand', controller: 'o', amount: 4 });
    expect([answer(s, 'LIFE').o.life, answer(s, 'LIFE').o.hand.length]).toEqual([16, 1]);
    expect(ids(answer(s, 'DISCARD').o.gy)).toEqual(['o-hill_giant']);
    expect(use(at({ p: [mine('wand_of_ith')], oHand: ['forest'] }), 'p-wand_of_ith', 'o').pendingChoice.amount).toBe(1);
    expect(use(at({ p: [mine('wand_of_ith')], oHand: ['hill_giant'], oLife: 3 }), 'p-wand_of_ith', 'o').o.gy).toHaveLength(1);
  });

  it("Sorrow's Path makes two blockers trade places, for a price", () => {
    const s = fighting([['p-hill_giant', 'o-grizzly_bears'], ['p-craw_wurm', 'o-wall_of_stone']],
      { p: [mine('sorrows_path'), mine('hill_giant'), mine('craw_wurm'), mine('savannah_lions')], o: [theirs('grizzly_bears'), theirs('wall_of_stone')] });
    const asked = use(s, 'p-sorrows_path', 'o-grizzly_bears');
    expect([asked.p.life, ids(asked.p.bf).includes('p-savannah_lions')]).toEqual([18, false]);
    const done = answer(asked, 'o-wall_of_stone');
    expect(done.blockers).toEqual({ 'o-grizzly_bears': 'p-craw_wurm', 'o-wall_of_stone': 'p-hill_giant' });
  });
});
