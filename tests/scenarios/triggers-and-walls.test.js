/**
 * @module-tag engine
 */
// tests/scenarios/triggers-and-walls.test.js
// Triggers and restrictions of permanents, against their printed text.

import { describe, it, expect } from 'vitest';
import { canBlockDuel, duelReducer, getPow, getTou, hurt, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller = 'p', over = {}) => ({
  ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, attacking: false, blocking: null,
  damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const many = (id, n, controller = 'p', over = {}) => Array.from({ length: n }, (_, i) => real(id, controller, { iid: `${id}_${i}`, ...over }));
const cards = (list, controller) => list.flat().map(c => (typeof c === 'string' ? real(c, controller) : c));
const board = (p, o = [], over = {}) => {
  const s = recomputeTypeEffects(makeState({ pBf: cards(p, 'p'), oBf: cards(o, 'o'), ...over }));
  // As in the Godot duel: a trigger waits on the stack.
  return { ...s, ruleset: { ...s.ruleset, triggersOnStack: true }, p: { ...s.p, lib: many('forest', 9, 'p') }, o: { ...s.o, lib: many('forest', 9, 'o') } };
};
const settle = s => {
  let ns = s;
  while (ns.stack.length && !ns.pendingChoice) ns = duelReducer(ns, { type: 'RESOLVE_STACK' });
  return ns.priorityWindow ? { ...ns, priorityWindow: false } : ns;
};
const next = s => settle(duelReducer(s, { type: 'ADVANCE_PHASE' }));
const RICH = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
const cast = (s, id, tgt, who = 'p') => settle(duelReducer({ ...s, active: who, [who]: { ...s[who], mana: RICH, hand: [real(id, who)] } }, { type: 'CAST_SPELL', who, iid: id, tgt }));
const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);
const size = (s, iid) => `${getPow(find(s, iid), s)}/${getTou(find(s, iid), s)}`;
const lives = s => [s.p.life, s.o.life];
/** `who` begins their upkeep. */
const upkeep = (s, who = 'p') => next({ ...s, active: who, phase: PHASE.UNTAP });
/** The player's first creature attacks and the opponent's `blockers` block it. Stops in `until`. */
const fight = (s, blockers = [], until = PHASE.MAIN_2) => {
  const [att] = s.p.bf;
  let ns = settle(duelReducer({ ...s, phase: PHASE.COMBAT_ATTACKERS, active: 'p' }, { type: 'DECLARE_ATTACKER', iid: att.iid }));
  for (let i = 0; ns.phase !== PHASE.COMBAT_BLOCKERS && i < 3; i++) ns = next(ns);
  for (const blId of blockers) ns = settle(duelReducer(ns, { type: 'DECLARE_BLOCKER', attId: att.iid, blId }));
  for (let i = 0; ns.phase !== until && i < 9; i++) ns = next(ns);
  return ns;
};
const hand = (s, who, n) => ({ ...s, [who]: { ...s[who], hand: many('forest', n, who) } });

describe('@engine Scenario: triggers at the beginning of an upkeep', () => {
  it.each([
    ['copper_tablet', [19, 20], [20, 19]], ['storm_world', [16, 20], [20, 16]], ['spiritual_sanctuary', [20, 20], [20, 20]],
  ])('%s: every player, in their own', (id, mine, theirs) => {
    const s = board([id]);
    expect([lives(upkeep(s, 'p')), lives(upkeep(s, 'o'))]).toEqual([mine, theirs]);
  });
  it('Spiritual Sanctuary: whoever has a Plains', () => {
    const s = board(['spiritual_sanctuary'], ['plains']);
    expect([lives(upkeep(s, 'p')), lives(upkeep(s, 'o'))]).toEqual([[20, 20], [20, 21]]);
  });
  it('Storm World: 4 minus the hand', () => {
    expect(lives(upkeep(hand(board(['storm_world']), 'o', 3), 'o'))).toEqual([20, 19]);
    expect(lives(upkeep(hand(board(['storm_world']), 'o', 6), 'o'))).toEqual([20, 20]);
  });
  it('Black Vise and The Rack: only the opponent', () => {
    expect(lives(upkeep(hand(board(['black_vise']), 'o', 7), 'o'))).toEqual([20, 17]);
    expect(lives(upkeep(hand(board(['black_vise']), 'p', 7), 'p'))).toEqual([20, 20]);
    expect(lives(upkeep(hand(board(['the_rack']), 'o', 1), 'o'))).toEqual([20, 18]);
    expect(lives(upkeep(hand(board(['the_rack']), 'p', 1), 'p'))).toEqual([20, 20]);
  });
  it('Cursed Land, Wanderlust and Warp Artifact: the controller of what they enchant', () => {
    for (const [id, host] of [['cursed_land', 'forest'], ['wanderlust', 'grizzly_bears'], ['warp_artifact', 'sol_ring']]) {
      const s = cast(board([], [host]), id, host);
      expect([id, lives(upkeep(s, 'o')), lives(upkeep(s, 'p'))]).toEqual([id, [20, 19], [20, 20]]);
    }
  });
  it('Unstable Mutation shrinks its creature in the upkeep of its controller', () => {
    const s = cast(board(['grizzly_bears']), 'unstable_mutation', 'grizzly_bears');
    expect([size(s, 'grizzly_bears'), size(upkeep(s, 'o'), 'grizzly_bears'), size(upkeep(s, 'p'), 'grizzly_bears')]).toEqual(['5/5', '5/5', '4/4']);
  });
  it('Wall of Tombstones: 1 plus the creature cards in its graveyard, until its next upkeep', () => {
    const s = board(['wall_of_tombstones']);
    const after = upkeep({ ...s, p: { ...s.p, gy: [...many('grizzly_bears', 3), real('forest')] } });
    expect(size(after, 'wall_of_tombstones')).toBe('0/4');
    expect(size({ ...after, p: { ...after.p, gy: [] } }, 'wall_of_tombstones')).toBe('0/4');
  });
  it('Nether Shadow: returns with three creature cards above it', () => {
    const s = board([]);
    // The graveyard's last card is its top one.
    const at = gy => { const t = upkeep({ ...s, p: { ...s.p, gy } }); return Boolean(find(t, 'nether_shadow') || t.pendingUpkeepChoice); };
    expect(at([real('nether_shadow'), ...many('grizzly_bears', 3)])).toBe(true);
    expect(at([real('nether_shadow'), ...many('grizzly_bears', 2), real('forest')])).toBe(false);
    expect(at([...many('grizzly_bears', 3), real('nether_shadow')])).toBe(false);
  });
});

describe('@engine Scenario: triggers in combat', () => {
  it('Murk Dwellers: 4 damage unblocked', () => expect(fight(board(['murk_dwellers'])).o.life).toBe(16));
  it('Merchant Ship: 2 life unblocked, none if blocked', () => {
    const s = board(['merchant_ship', 'island'], ['island', 'wall_of_water']);
    expect([lives(fight(s)), lives(fight(s, ['wall_of_water']))]).toEqual([[22, 20], [20, 20]]);
  });
  it('Giant Badger grows by blocking, until end of turn', () => {
    const s = fight(board(['hill_giant'], ['giant_badger']), ['giant_badger']);
    expect([find(s, 'hill_giant'), size(s, 'giant_badger')]).toEqual([undefined, '4/4']);
  });
  it('poison: Marsh Viper two, Pit Scorpion one, for each time', () => {
    expect(fight(board(['marsh_viper'])).o.poisonCounters).toBe(2);
    expect(fight(board(['pit_scorpion'])).o.poisonCounters).toBe(1);
  });
  it('Backfire: the controller of the creature takes what it deals to you', () => {
    const s = cast(board(['hill_giant']), 'backfire', 'hill_giant', 'o');
    expect(lives(fight(s))).toEqual([17, 17]);
  });
  it('Living Artifact: one counter for each damage', () => {
    const s = cast(board(['sol_ring']), 'living_artifact', 'sol_ring');
    const after = cast(s, 'lightning_bolt', 'p', 'o');
    expect([...after.p.bf, ...after.p.bf.flatMap(c => c.enchantments)].find(c => c.name === 'Living Artifact').counters).toMatchObject({ VITALITY: 3 });
  });
  it.each([
    ['cockatrice', 'scryb_sprites', true], ['cockatrice', 'wall_of_air', false],
    ['abomination', 'savannah_lions', true], ['abomination', 'hill_giant', false], ['infernal_medusa', 'wall_of_wood', false], ['infernal_medusa', 'war_mammoth', true],
  ])('%s blocked by %s: destroyed at end of combat: %s', (att, bl, dies) => {
    const s = fight(board([real(att, 'p', { power: 0 })], [bl]), [bl]);
    expect(!find(s, bl)).toBe(dies);
  });
  it('Infernal Medusa blocks: any attacker is destroyed, a Wall too', () => {
    const wall = real('wall_of_wood', 'p', { keywords: [], power: 0 });
    expect(find(fight(board([wall], ['infernal_medusa']), ['infernal_medusa']), 'wall_of_wood')).toBeUndefined();
  });
  it('Venom works for the creature with it, both ways', () => {
    const s = cast(board([real('grizzly_bears', 'p', { power: 0 })], ['craw_wurm']), 'venom', 'grizzly_bears');
    expect(find(fight(s, ['craw_wurm']), 'craw_wurm')).toBeUndefined();
    const t = cast(board([real('craw_wurm', 'p')], ['grizzly_bears']), 'venom', 'grizzly_bears');
    expect(find(fight(t, ['grizzly_bears']), 'craw_wurm')).toBeUndefined();
  });
  it('Battering Ram destroys the Wall that blocks it', () => {
    expect(find(fight(board(['battering_ram'], ['wall_of_stone']), ['wall_of_stone']), 'wall_of_stone')).toBeUndefined();
    expect(find(fight(board(['battering_ram'], ['craw_wurm']), ['craw_wurm']), 'craw_wurm')).toBeTruthy();
  });
  it('rampage: Marhault Elsdragon, one for each blocker beyond the first', () => {
    const s = fight(board(['marhault_elsdragon'], [many('wall_of_wood', 3, 'o')]), ['wall_of_wood_0', 'wall_of_wood_1', 'wall_of_wood_2'], PHASE.COMBAT_DAMAGE);
    expect(size(s, 'marhault_elsdragon')).toBe('6/8');
  });
  it('Rohgahh, Ali from Cairo and Fungusaur', () => {
    expect(hurt(board(['ali_from_cairo']), 'p', 50, 'Test').p.life).toBe(1);
    expect(size(fight(board(['fungusaur'], ['merfolk_of_the_pearl_trident']), ['merfolk_of_the_pearl_trident']), 'fungusaur')).toBe('3/3');
  });
});

describe('@engine Scenario: who may block or attack', () => {
  const blocks = (att, bl) => { const s = board([att], [bl]); return canBlockDuel(find(s, bl), find(s, att), s.o.bf, s); };
  it.each([
    ['amrou_kithkin', 'hill_giant', false], ['amrou_kithkin', 'grizzly_bears', true], ['bog_rats', 'wall_of_wood', false], ['bog_rats', 'grizzly_bears', true],
    ['elven_riders', 'wall_of_wood', true], ['elven_riders', 'scryb_sprites', true], ['elven_riders', 'giant_spider', false], ['elder_spawn', 'hill_giant', false], ['elder_spawn', 'grizzly_bears', true],
    ['juggernaut', 'wall_of_wood', false], ['hill_giant', 'ironclaw_orcs', false], ['mesa_pegasus', 'ironclaw_orcs', false], ['monss_goblin_raiders', 'ironclaw_orcs', true],
    ['white_knight', 'scathe_zombies', false], ['phantom_warrior', 'giant_spider', false], ['wall_of_light', 'grizzly_bears', true],
  ])('%s, blocked by %s: %s', (att, bl, can) => expect(blocks(att, bl)).toBe(can));

  const attacks = (s, iid) => duelReducer({ ...s, phase: PHASE.COMBAT_ATTACKERS, active: 'p' }, { type: 'DECLARE_ATTACKER', iid }).attackers.includes(iid);
  it('Moat: only flyers attack', () => {
    const s = board(['grizzly_bears', 'scryb_sprites'], ['moat']);
    expect([attacks(s, 'grizzly_bears'), attacks(s, 'scryb_sprites')]).toEqual([false, true]);
  });
  it('Goblin Rock Sled: only into Mountains, and rests a turn after it', () => {
    expect([attacks(board(['goblin_rock_sled'], ['island']), 'goblin_rock_sled'), attacks(board(['goblin_rock_sled'], ['mountain']), 'goblin_rock_sled')]).toEqual([false, true]);
    let s = fight(board(['goblin_rock_sled'], ['mountain']));
    expect(s.o.life).toBe(17);
    const untap = t => next({ ...t, active: 'o', phase: PHASE.CLEANUP });
    s = untap(s);
    expect([s.active, find(s, 'goblin_rock_sled').tapped]).toEqual(['p', true]);
    expect(find(untap(s), 'goblin_rock_sled').tapped).toBe(false);
  });
  it('Island Sanctuary: only flyers and islandwalkers', () => {
    const s = { ...board(['grizzly_bears', 'scryb_sprites']) };
    const safe = { ...s, o: { ...s.o, islandSanctuaryProtected: true } };
    expect([attacks(safe, 'grizzly_bears'), attacks(safe, 'scryb_sprites')]).toEqual([false, true]);
  });
});

describe('@engine Scenario: triggers on tapping, entering and leaving', () => {
  it('Kismet: their lands, artifacts and creatures come in tapped, yours do not', () => {
    const s = cast(board([], ['kismet']), 'grizzly_bears');
    expect(find(s, 'grizzly_bears').tapped).toBe(true);
    expect(find(cast(board(['kismet']), 'grizzly_bears'), 'grizzly_bears').tapped).toBe(false);
  });
  it('Dingus Egg: the controller of the land', () => expect(lives(cast(board(['dingus_egg'], ['forest']), 'stone_rain', 'forest'))).toEqual([20, 18]));
  it('Spirit Shackle: a -0/-2 counter each time', () => {
    const s = cast(board(['craw_wurm']), 'spirit_shackle', 'craw_wurm');
    expect(size(fight(s), 'craw_wurm')).toBe('6/2');
  });
  it('Lifetap: only the Forests of the opponent', () => {
    const tap = who => next(duelReducer({ ...board(['lifetap', real('forest', 'p', { iid: 'fp' })], [real('forest', 'o', { iid: 'fo' })]), active: who }, { type: 'TAP_LAND', who, iid: `f${who}` }));
    expect([lives(tap('p')), lives(tap('o'))]).toEqual([[20, 20], [21, 20]]);
  });
  it('Rabid Wombat: +2/+2 for each Aura', () => {
    const s = cast(cast(board(['rabid_wombat']), 'holy_strength', 'rabid_wombat'), 'eternal_warrior', 'rabid_wombat');
    expect(size(s, 'rabid_wombat')).toBe('5/7');
  });
  it('Ivory Guardians and Beasts of Bogardan look at what the opponent has', () => {
    const s = board(['ivory_guardians', 'beasts_of_bogardan'], ['hill_giant']);
    expect([size(s, 'ivory_guardians'), size(s, 'beasts_of_bogardan')]).toEqual(['4/4', '3/3']);
    const t = board(['ivory_guardians', 'beasts_of_bogardan', real('hill_giant'), real('savannah_lions')], ['savannah_lions']);
    expect([size(t, 'ivory_guardians'), size(t, 'beasts_of_bogardan')]).toEqual(['3/3', '4/4']);
  });
  it('Angry Mob: Swamps count during its own turn only', () => {
    const s = board(['angry_mob'], [many('swamp', 3, 'o')]);
    expect([size({ ...s, active: 'p' }, 'angry_mob'), size({ ...s, active: 'o' }, 'angry_mob')]).toEqual(['5/5', '2/2']);
  });
  it('Water Wurm, People of the Woods and Gaea\'s Avenger', () => {
    const s = board(['water_wurm', 'people_of_the_woods', 'gaeass_avenger', many('forest', 3)], ['island', 'sol_ring', 'ornithopter']);
    expect(['water_wurm', 'people_of_the_woods', 'gaeass_avenger'].map(id => size(s, id))).toEqual(['1/2', '1/3', '3/3']);
  });
  it('Verduran Enchantress: draws for enchantments only', () => {
    const drawn = id => { const s = cast(board(['verduran_enchantress']), id); return Boolean(s.pendingChoice) || s.p.hand.length > 0; };
    expect([drawn('crusade'), drawn('sol_ring')]).toEqual([true, false]);
  });
  it("Citanul Druid: grows for the opponent's artifacts, not for yours", () => {
    expect(size(cast(board(['citanul_druid']), 'sol_ring', null, 'o'), 'citanul_druid')).toBe('2/2');
    expect(size(cast(board(['citanul_druid']), 'sol_ring'), 'citanul_druid')).toBe('1/1');
  });
  it('Su-Chi leaves {C}{C}{C}{C}, Onulet 2 life, Cyclopean Mummy is exiled', () => {
    expect(cast(board([], ['su_chi']), 'shatter', 'su_chi').o.mana.C).toBe(4);
    expect(lives(cast(board(['onulet']), 'shatter', 'onulet'))).toEqual([22, 20]);
    const s = cast(board([], ['cyclopean_mummy']), 'lightning_bolt', 'cyclopean_mummy');
    expect([s.o.gy.length, s.o.exile.map(c => c.id)]).toEqual([0, ['cyclopean_mummy']]);
  });
});
