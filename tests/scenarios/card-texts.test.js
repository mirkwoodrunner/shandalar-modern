/**
 * @module-tag engine
 */
// tests/scenarios/card-texts.test.js
// Cards whose numbers or behavior weren't those of their text. Found on 2026-12-25 by comparing cards.js with
// scryfall/shandalar-card-pool.json.

import { describe, it, expect, vi, afterEach } from 'vitest';
import { canBlockDuel, duelReducer, getPow, getTou, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { getAIPlan } from '../../src/engine/AI.js';
import { ALL_CARDS, getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller = 'p', over = {}) => ({
  ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, attacking: false, blocking: null,
  damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const cards = (list, controller) => list.map(c => (typeof c === 'string' ? real(c, controller) : c));
const board = (p, o = [], over = {}) => recomputeTypeEffects(makeState({ pBf: cards(p, 'p'), oBf: cards(o, 'o'), ...over }));
const onStack = s => ({ ...s, ruleset: { ...s.ruleset, triggersOnStack: true } });
const settle = s => {
  let ns = s;
  while (ns.stack.length && !ns.pendingChoice) ns = duelReducer(ns, { type: 'RESOLVE_STACK' });
  return ns.priorityWindow ? { ...ns, priorityWindow: false } : ns;
};
const RICH = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
const act = (s, action) => settle(duelReducer({ ...s, p: { ...s.p, mana: RICH } }, { who: 'p', ...action }));
const cast = (s, id, tgt, more = {}) => act({ ...s, p: { ...s.p, hand: [...s.p.hand, real(id)] } }, { type: 'CAST_SPELL', iid: id, tgt, xVal: 1, ...more });
const use = (s, iid, tgt, abilityId) => act(s, { type: 'ACTIVATE_ABILITY', iid, tgt, abilityId });
const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);
const size = (s, iid) => [getPow(find(s, iid), s), getTou(find(s, iid), s)];
const ids = list => list.map(c => c.id);
const hand = n => Array.from({ length: n }, (_, i) => real('mox_ruby', 'p', { iid: `h${i}` }));
const inHand = (s, w, list) => ({ ...s, [w]: { ...s[w], hand: list } });
/** One creature attacks, and maybe one blocks. Blocks are final next. */
const facing = (s, active, attacker, blocker) => {
  const mark = c => (c.iid === attacker ? { ...c, attacking: true, tapped: true } : c.iid === blocker ? { ...c, blocking: attacker } : c);
  return { ...s, phase: PHASE.COMBAT_BLOCKERS, active, attackers: [attacker], blockers: blocker ? { [blocker]: attacker } : {},
    p: { ...s.p, bf: s.p.bf.map(mark) }, o: { ...s.o, bf: s.o.bf.map(mark) } };
};
const advance = s => settle(duelReducer(s, { type: 'ADVANCE_PHASE' }));
const until = (s, phase) => {
  let ns = s;
  for (let i = 0; ns.phase !== phase && i < 20; i++) ns = advance(ns);
  return ns;
};

afterEach(() => vi.restoreAllMocks());

describe('@engine Scenario: printed numbers', () => {
  it.each([
    ['giant_tortoise', 1, 1], ['merfolk_assassin', 1, 2], ['goblin_hero', 2, 2], ['wall_of_bone', 1, 4], ['living_wall', 0, 6],
  ])('%s is %i/%i', (id, power, toughness) => {
    expect(getCardById(id)).toMatchObject({ power, toughness });
  });

  it.each([
    ['plague_rats', 3], ['force_of_nature', 6], ['braingeyser', 2], ['power_sink', 1], ['mind_twist', 1], ['fireball', 1], ['stream_of_life', 1], ['hurricane', 1],
  ])('%s has mana value %i', (id, cmc) => {
    expect(getCardById(id).cmc).toBe(cmc);
  });

  it('every mana value is that of the mana cost', () => {
    const valueOf = cost => (cost.match(/\d+|[WUBRG]/g) ?? []).reduce((sum, m) => sum + (Number(m) || (m === '0' ? 0 : 1)), 0);
    expect(ALL_CARDS.filter(c => typeof c.cost === 'string' && !/[^\dWUBRGXC]/.test(c.cost) && c.cmc !== valueOf(c.cost)).map(c => c.id)).toEqual([]);
  });

  it('Drain Power and Disintegrate are sorceries', () => {
    expect(['drain_power', 'disintegrate'].map(id => getCardById(id).type)).toEqual(['Sorcery', 'Sorcery']);
  });

  it('Giant Tortoise: +0/+3 only while untapped', () => {
    expect(size(board(['giant_tortoise']), 'giant_tortoise')).toEqual([1, 4]);
    expect(size(board([real('giant_tortoise', 'p', { tapped: true })]), 'giant_tortoise')).toEqual([1, 1]);
  });
});

describe('@engine Scenario: who can block', () => {
  it.each([
    ['hill_giant', 'phantom_warrior', false],
    ['hill_giant', 'elven_riders', false], ['serra_angel', 'elven_riders', true], ['wall_of_stone', 'elven_riders', true],
    ['wall_of_stone', 'juggernaut', false], ['hill_giant', 'juggernaut', true],
    ['ironclaw_orcs', 'grizzly_bears', false], ['ironclaw_orcs', 'monss_goblin_raiders', true],
  ])('%s against %s: %s', (blocker, attacker, able) => {
    const s = board([attacker], [blocker]);
    expect(canBlockDuel(find(s, blocker), find(s, attacker), s)).toBe(able);
  });
});

describe('@engine Scenario: abilities that weren\'t those of the card', () => {
  it.each([[6, 6], [7, 8], [8, 8]])('Library of Alexandria with %i cards in hand: then %i', (n, after) => {
    const s = inHand(board(['library_of_alexandria']), 'p', hand(n));
    const drawn = use({ ...s, p: { ...s.p, lib: hand(3).map((c, i) => ({ ...c, iid: `l${i}` })) } }, 'library_of_alexandria');
    expect(drawn.p.hand).toHaveLength(after);
  });

  it('Witch Hunter: hurts only a player, and returns a creature for mana', () => {
    const s = board(['witch_hunter'], ['hill_giant']);
    expect(use(s, 'witch_hunter', 'o', 'witch_hunter_ping').o.life).toBe(s.o.life - 1);
    expect(use(s, 'witch_hunter', 'hill_giant', 'witch_hunter_ping').o.bf[0].damage).toBe(0);
    const bounced = use(s, 'witch_hunter', 'hill_giant', 'witch_hunter_bounce');
    expect([ids(bounced.o.bf), ids(bounced.o.hand), find(bounced, 'witch_hunter').tapped]).toEqual([[], ['hill_giant'], true]);
    expect(use(s, 'witch_hunter', undefined, 'witch_hunter_bounce').p.bf[0].tapped).toBe(false);
  });

  it('Witch Hunter: can\'t return a creature with protection from white', () => {
    const s = board(['witch_hunter'], ['black_knight']);
    expect(find(use(s, 'witch_hunter', 'black_knight', 'witch_hunter_bounce'), 'witch_hunter').tapped).toBe(false);
  });

  it('Witch Hunter: an opponent uses it at the end of your turn', () => {
    const plan = getAIPlan({ ...board([], ['witch_hunter']), phase: PHASE.END, active: 'p', priorityWindow: true }, PHASE.END);
    expect(JSON.stringify(plan)).toContain('witch_hunter_ping');
  });

  it('Rag Man: takes only a creature card', () => {
    const s = inHand(board(['rag_man']), 'o', cards(['mox_ruby', 'hill_giant', 'lightning_bolt'], 'o'));
    const after = use(s, 'rag_man');
    expect([ids(after.o.hand), ids(after.o.gy)]).toEqual([['mox_ruby', 'lightning_bolt'], ['hill_giant']]);
    expect(use(inHand(s, 'o', [real('mox_ruby', 'o')]), 'rag_man').o.gy).toEqual([]);
  });

  it('Demonic Hordes: destroys a land for no mana', () => {
    const s = board(['demonic_hordes'], ['forest']);
    const after = settle(duelReducer(s, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'demonic_hordes', tgt: 'forest' }));
    expect(ids(after.o.gy)).toEqual(['forest']);
  });

  it('Fire Sprites: turns green mana into red', () => {
    const s = board(['fire_sprites']);
    const poor = duelReducer(s, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'fire_sprites' });
    expect([poor.p.mana.R, find(poor, 'fire_sprites').tapped]).toEqual([0, false]);
    const paid = settle(duelReducer({ ...s, p: { ...s.p, mana: { ...s.p.mana, G: 1 } } }, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'fire_sprites' }));
    expect([paid.p.mana.R, paid.p.mana.G, find(paid, 'fire_sprites').tapped]).toEqual([1, 0, true]);
  });

  it('Rock Hydra: heads for damage, a shield for R, and heads in your upkeep only', () => {
    const s = board([real('rock_hydra', 'p', { counters: { P1P1: 4 } })]);
    const hurt = cast(s, 'lightning_bolt', 'rock_hydra');
    expect([find(hurt, 'rock_hydra').counters.P1P1, find(hurt, 'rock_hydra').damage]).toEqual([1, 0]);
    const shielded = cast(use(s, 'rock_hydra', undefined, 'rock_hydra_prevent'), 'lightning_bolt', 'rock_hydra');
    expect(find(shielded, 'rock_hydra').counters.P1P1).toBe(2);
    expect(find(use(s, 'rock_hydra', undefined, 'rock_hydra_grow'), 'rock_hydra').counters.P1P1).toBe(4);
    expect(find(use({ ...s, phase: PHASE.UPKEEP }, 'rock_hydra', undefined, 'rock_hydra_grow'), 'rock_hydra').counters.P1P1).toBe(5);
  });

  it('Gaea\'s Liege: a land is a Forest while it is there', () => {
    const made = use(board(['gaea_liege', 'forest'], ['island']), 'gaea_liege', 'island');
    expect([find(made, 'island').subtypeEff, size(made, 'gaea_liege')]).toEqual([expect.stringContaining('Forest'), [1, 1]]);
    const gone = cast(made, 'unsummon', 'gaea_liege');
    expect(find(gone, 'island').subtypeEff ?? 'Island').not.toContain('Forest');
  });

  it('Staff of Zegon: -2/-0', () => {
    expect(size(use(board(['staff_of_zegon'], ['hill_giant']), 'staff_of_zegon', 'hill_giant'), 'hill_giant')).toEqual([1, 3]);
  });

  it('Rocket Launcher: not on its first turn, and gone at the end of the turn', () => {
    expect(use(board([real('rocket_launcher', 'p', { summoningSick: true })]), 'rocket_launcher', 'o').o.life).toBe(20);
    let s = board(['rocket_launcher'], ['hill_giant']);
    for (let i = 0; i < 3; i++) s = use(s, 'rocket_launcher', 'o');
    expect([s.o.life, ids(s.p.bf)]).toEqual([17, ['rocket_launcher']]);
    expect(ids(until({ ...s, phase: PHASE.MAIN_2 }, PHASE.END).p.gy)).toEqual(['rocket_launcher']);
  });

  it('Relic Barrier taps only artifacts', () => {
    const s = board(['relic_barrier'], ['hill_giant', 'mox_ruby']);
    expect(['hill_giant', 'mox_ruby'].map(iid => find(use(s, 'relic_barrier', iid), iid).tapped)).toEqual([false, true]);
  });
});

describe('@engine Scenario: spells and damage', () => {
  it('Pyrotechnics deals 4', () => {
    expect(cast(board([]), 'pyrotechnics', 'o').o.life).toBe(16);
  });

  it('Righteousness: only a blocking creature', () => {
    const s = board(['grizzly_bears'], ['hill_giant']);
    expect(size(cast(s, 'righteousness', 'grizzly_bears'), 'grizzly_bears')).toEqual([2, 2]);
    expect(size(cast(facing(s, 'o', 'hill_giant', 'grizzly_bears'), 'righteousness', 'grizzly_bears'), 'grizzly_bears')).toEqual([9, 9]);
  });

  it.each([['hill_giant', 5, 13], ['o', 5, 15]])('Drain Life on %s for %i: life %i', (tgt, xVal, life) => {
    const s = board([], ['hill_giant']);
    expect(cast({ ...s, p: { ...s.p, life: 10 } }, 'drain_life', tgt, { xVal }).p.life).toBe(life);
  });

  it('Drain Power takes the mana that the opponent already had', () => {
    const s = board([], ['forest']);
    const after = cast({ ...s, o: { ...s.o, mana: { ...s.o.mana, R: 2 } } }, 'drain_power', 'o');
    const before = cast(s, 'drain_power', 'o');
    expect([after.p.mana.R - before.p.mana.R, after.o.mana.R]).toEqual([2, 0]);
  });

  it('Argothian Treefolk: artifacts can\'t hurt it', () => {
    const s = board(['rod_of_ruin', 'argothian_treefolk', 'hill_giant']);
    expect(['argothian_treefolk', 'hill_giant'].map(iid => find(use(s, 'rod_of_ruin', iid), iid).damage)).toEqual([0, 1]);
  });

  it('Samite Healer\'s shield works against a spell', () => {
    const s = use(board(['samite_healer', 'hill_giant']), 'samite_healer', 'hill_giant');
    expect(find(cast(s, 'lightning_bolt', 'hill_giant'), 'hill_giant')?.damage).toBe(2);
  });

  it('a new world enchantment replaces the old one', () => {
    const s = cast({ ...board([], [real('storm_world', 'o', { enterTs: 1 })]), layerClock: 1 }, 'the_abyss');
    expect([ids(s.p.bf), ids(s.o.bf), ids(s.o.gy)]).toEqual([['the_abyss'], [], ['storm_world']]);
  });
});

describe.each([['at once', s => s], ['on the stack', onStack]])('@engine Scenario: triggers once blocks are final, %s', (_, rules) => {
  it('Giant Badger: +2/+2 before the damage', () => {
    const s = advance(facing(rules(board(['hill_giant'], ['giant_badger'])), 'p', 'hill_giant', 'giant_badger'));
    expect(size(s, 'giant_badger')).toEqual([4, 4]);
    const after = until(s, PHASE.MAIN_2);
    expect([ids(after.o.bf), ids(after.p.bf)]).toEqual([['giant_badger'], []]);
  });

  it.each([[null, 16, 2], ['wall_of_stone', 20, 2]])('Murk Dwellers against %s: life %i', (blocker, life, power) => {
    const s = until(facing(rules(board(['murk_dwellers'], blocker ? [blocker] : [])), 'p', 'murk_dwellers', blocker), PHASE.MAIN_2);
    expect([s.o.life, getPow(find(s, 'murk_dwellers'), s)]).toEqual([life, power]);
  });

  it('Wall of Dust: the creature stays home on its controller\'s next turn, and not after that', () => {
    const s = until(facing(rules(board([], [])), 'p', 'none', null), PHASE.MAIN_2);
    expect(s.phase).toBe(PHASE.MAIN_2);
    const fought = until(facing(rules(board(['craw_wurm'], ['wall_of_dust'], { turn: 3 })), 'p', 'craw_wurm', 'wall_of_dust'), PHASE.MAIN_2);
    const attacksOn = turn => duelReducer({ ...fought, turn, phase: PHASE.COMBAT_ATTACKERS, active: 'p', attackers: [],
      p: { ...fought.p, bf: fought.p.bf.map(c => ({ ...c, tapped: false })) } }, { type: 'DECLARE_ATTACKER', iid: 'craw_wurm' }).attackers.length;
    expect([attacksOn(5), attacksOn(7)]).toEqual([0, 1]);
  });
});

describe.each([['at once', s => s], ['on the stack', onStack]])('@engine Scenario: Kudzu, triggers %s', (_, rules) => {
  const kudzuOn = (iid, controller = 'p') => real('kudzu', controller, { enchantedLandIid: iid });
  // Mana gives nobody priority, so the trigger waits for the next action.
  const tap = (s, w, iid) => settle(duelReducer(duelReducer(s, { type: 'TAP_LAND', who: w, iid, mana: 'G' }), { type: 'OPEN_PRIORITY_WINDOW' }));

  it('nothing happens in the upkeep', () => {
    const s = advance({ ...rules(board([kudzuOn('forest'), 'forest'])), phase: PHASE.UNTAP, active: 'p' });
    expect(ids(s.p.bf)).toEqual(['kudzu', 'forest']);
  });

  it('your land: you choose the next one, or none', () => {
    const s = tap(rules(board([kudzuOn('forest'), 'forest', 'swamp'], ['island'])), 'p', 'forest');
    expect([ids(s.p.gy), ids(s.p.bf), s.pendingUpkeepChoice?.handlerKey]).toEqual([['forest'], ['kudzu', 'swamp'], 'kudzuSpread']);
    const spread = duelReducer(s, { type: 'UPKEEP_CHOICE_RESOLVE', choice: 'island' });
    expect([find(spread, 'kudzu').enchantedLandIid, spread.pendingUpkeepChoice ?? null]).toEqual(['island', null]);
    expect(ids(duelReducer(s, { type: 'UPKEEP_CHOICE_RESOLVE', choice: 'NONE' }).p.gy)).toEqual(['forest', 'kudzu']);
    // On to the opponent's land, and from there the opponent sends it back.
    const back = tap(spread, 'o', 'island');
    expect([ids(back.o.gy), find(back, 'kudzu').enchantedLandIid]).toEqual([['island'], 'swamp']);
  });

  it('no land left for the opponent to choose: it goes to the graveyard', () => {
    const s = tap(rules(board([kudzuOn('forest')], ['forest', 'swamp'])), 'o', 'forest');
    expect([ids(s.o.bf), ids(s.p.gy)]).toEqual([['swamp'], ['kudzu']]);
  });
});

describe('@engine Scenario: a card that comes back is a new one', () => {
  it('forgets what happened to it', () => {
    const marks = { cantAttackTurn: 99, forestWhile: 'x', skipNextUntap: true, damageShield: 3, destroyAtNextEnd: true, hasDamagedPlayers: { o: true } };
    const s = cast(board([real('hill_giant', 'p', marks)]), 'unsummon', 'hill_giant');
    const back = s.p.hand.find(c => c.id === 'hill_giant');
    expect(Object.keys(marks).filter(key => key in back)).toEqual([]);
  });
});
