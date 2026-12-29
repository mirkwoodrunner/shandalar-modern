/**
 * @module-tag engine
 */
// tests/scenarios/blocked-and-lost-abilities.test.js
// An attacker stays blocked when its blocker is gone, a regenerated creature leaves combat, Titania's Song takes
// abilities away, and Consecrate Land's other Auras. Found on 2026-12-25 after CARD-TEXT-1.

import { describe, it, expect } from 'vitest';
import { applyCostTax, canBlockDuel, duelReducer, getPow, getTou, hasKw, isBlocked, isProtectedFromSource, landColors, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { chooseCopyTarget } from '../../src/engine/AI.js';
import { CARD_DB, getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller = 'p', over = {}) => ({
  ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, attacking: false, blocking: null,
  damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const cards = (list, controller) => list.map(c => (typeof c === 'string' ? real(c, controller) : c));
const board = (p, o = [], over = {}) => recomputeTypeEffects(makeState({ pBf: cards(p, 'p'), oBf: cards(o, 'o'), ...over }));
const settle = s => {
  let ns = s;
  while (ns.stack.length && !ns.pendingChoice) ns = duelReducer(ns, { type: 'RESOLVE_STACK' });
  return ns.priorityWindow ? { ...ns, priorityWindow: false } : ns;
};
const RICH = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
const act = (s, action) => settle(duelReducer({ ...s, p: { ...s.p, mana: RICH } }, { who: 'p', ...action }));
const cast = (s, id, tgt) => act({ ...s, p: { ...s.p, hand: [...s.p.hand, real(id)] } }, { type: 'CAST_SPELL', iid: id, tgt, xVal: 1 });
const use = (s, iid, tgt) => act(s, { type: 'ACTIVATE_ABILITY', iid, tgt });
const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);
const ids = list => list.map(c => c.id);
/** The player's creature attacks, these block it, and blocks are final. */
const facing = (p, o, blocking = o) => {
  const s = board(p, o);
  const [attacker] = s.p.bf;
  const iids = cards(blocking, 'o').map(c => c.iid);
  return { ...s, phase: PHASE.COMBAT_AFTER_BLOCKERS, active: 'p', attackers: [attacker.iid], blockers: Object.fromEntries(iids.map(iid => [iid, attacker.iid])),
    p: { ...s.p, bf: s.p.bf.map(c => (c === attacker ? { ...c, attacking: true, tapped: true } : c)) },
    o: { ...s.o, bf: s.o.bf.map(c => (iids.includes(c.iid) ? { ...c, blocking: attacker.iid } : c)) } };
};
const finish = s => {
  let ns = s;
  for (let i = 0; ns.phase !== PHASE.MAIN_2 && i < 9; i++) ns = settle(duelReducer(ns, { type: 'ADVANCE_PHASE' }));
  return ns;
};
const two = id => [real(id), real(id, 'p', { iid: `${id}_2` })];
const withKw = (id, ...keywords) => real(id, 'p', { keywords });

describe('@engine Scenario: a blocked attacker stays blocked', () => {
  it.each(['lightning_bolt', 'unsummon', 'swords_to_plowshares'])('%s on its only blocker: no damage gets through', spell => {
    const s = cast(facing(['craw_wurm'], ['hill_giant']), spell, 'hill_giant');
    expect([find(s, 'hill_giant'), isBlocked(s, 'craw_wurm'), finish(s).o.life]).toEqual([undefined, true, s.o.life]);
  });

  it('nobody blocks: all of it does', () => {
    expect(finish(facing(['craw_wurm'], ['hill_giant'], [])).o.life).toBe(14);
  });

  it('trample: all of it does', () => {
    expect(finish(cast(facing([withKw('craw_wurm', 'TRAMPLE')], ['hill_giant']), 'unsummon', 'hill_giant')).o.life).toBe(14);
  });

  it('one of two blockers is gone: the other takes the damage', () => {
    const s = finish(cast(facing(['craw_wurm'], ['hill_giant', 'grizzly_bears']), 'unsummon', 'grizzly_bears'));
    expect([s.o.life, ids(s.o.gy)]).toEqual([20, ['hill_giant']]);
  });
});

describe('@engine Scenario: a regenerated creature leaves combat', () => {
  it('as an attacker: it deals no damage', () => {
    const s = cast(use(facing(['drudge_skeletons'], ['hill_giant'], []), 'drudge_skeletons', 'drudge_skeletons'), 'lightning_bolt', 'drudge_skeletons');
    expect([s.attackers, find(s, 'drudge_skeletons')]).toEqual([[], expect.objectContaining({ attacking: false, tapped: true, damage: 0 })]);
    expect(finish(s).o.life).toBe(20);
  });

  it('as a blocker: it deals no damage, and the attacker stays blocked', () => {
    const s = facing(['hill_giant'], [real('drudge_skeletons', 'o', { regenerating: true })], ['drudge_skeletons']);
    const burnt = cast(s, 'lightning_bolt', 'drudge_skeletons');
    expect(find(burnt, 'drudge_skeletons').blocking).toBe(null);
    const after = finish(burnt);
    expect([after.o.life, find(after, 'hill_giant').damage, find(after, 'drudge_skeletons').damage]).toEqual([20, 0, 0]);
  });

  it('after first strike: it deals no damage in the second step', () => {
    const s = finish(facing([withKw('hill_giant', 'FIRST_STRIKE')], [real('drudge_skeletons', 'o', { regenerating: true })], ['drudge_skeletons']));
    expect([find(s, 'hill_giant').damage, find(s, 'drudge_skeletons').damage]).toEqual([0, 0]);
  });

  it('with ordinary damage on both sides it has already hit back', () => {
    const s = finish(facing(['hill_giant'], [real('drudge_skeletons', 'o', { regenerating: true })], ['drudge_skeletons']));
    expect([find(s, 'hill_giant').damage, find(s, 'drudge_skeletons').tapped]).toEqual([1, true]);
  });

  it('it still fought: a Clockwork Beast loses its counter', () => {
    const beast = real('clockwork_beast', 'p', { regenerating: true, counters: { P1P0: 7 } });
    expect(find(finish(cast(facing([beast], [], []), 'shatter', 'clockwork_beast')), 'clockwork_beast').counters.P1P0).toBe(6);
  });
});

describe('@engine Scenario: Titania\'s Song', () => {
  it('artifacts lose their activated, mana and upkeep abilities, and get them back', () => {
    const s = cast(board(['rod_of_ruin', 'sol_ring'], ['grizzly_bears']), 'titaniass_song');
    expect(use(s, 'rod_of_ruin', 'o').o.life).toBe(20);
    const ring = st => duelReducer(st, { type: 'TAP_ART_MANA', who: 'p', iid: 'sol_ring' }).p.bf.find(c => c.iid === 'sol_ring').tapped;
    expect(ring(s)).toBe(false);
    // It lasts until end of turn once the Song is gone.
    let gone = cast(s, 'disenchant', 'titaniass_song');
    expect(use(gone, 'rod_of_ruin', 'o').o.life).toBe(20);
    for (let i = 0; gone.active === 'p' && i < 20; i++) gone = settle(duelReducer(gone, { type: 'ADVANCE_PHASE' }));
    expect([find(gone, 'rod_of_ruin').abilitiesLost, use(gone, 'rod_of_ruin', 'o').o.life]).toEqual([undefined, 19]);
  });
});

describe('@engine Scenario: Consecrate Land', () => {
  it('puts the other Auras on that land into their owners\' graveyards', () => {
    let s = cast(board(['forest', 'swamp']), 'wild_growth', 'forest');
    s = cast(s, 'psychic_venom', 'forest');
    s = cast(s, 'blight', 'swamp');
    s = cast(s, 'consecrate_land', 'forest');
    expect(ids(s.p.gy).sort()).toEqual(['psychic_venom', 'wild_growth']);
    expect(find(s, 'forest').enchantments.map(e => e.name)).toEqual(['Consecrate Land']);
  });

  it('its land can\'t be destroyed, not even by Armageddon', () => {
    const s = cast(board(['forest', 'swamp']), 'consecrate_land', 'forest');
    expect(ids(cast(s, 'stone_rain', 'forest').p.bf)).toContain('forest');
    expect(ids(cast(s, 'armageddon').p.bf).sort()).toEqual(['consecrate_land', 'forest']);
  });
});

describe('@engine Scenario: abilities taken away until end of turn', () => {
  it('Radjan Spirit: the target loses flying, and has it back next turn', () => {
    const s = use(board(['radjan_spirit'], ['air_elemental']), 'radjan_spirit', 'air_elemental');
    expect(hasKw(find(s, 'air_elemental'), 'FLYING', s)).toBe(false);
    let next = s;
    for (let i = 0; next.active === 'p' && i < 20; i++) next = settle(duelReducer(next, { type: 'ADVANCE_PHASE' }));
    expect(hasKw(find(next, 'air_elemental'), 'FLYING', next)).toBe(true);
  });

  it('Tolaria: the target loses banding', () => {
    const s = act({ ...board(['tolaria'], ['benalish_hero']), phase: PHASE.UPKEEP }, { type: 'ACTIVATE_ABILITY', iid: 'tolaria', tgt: 'benalish_hero' });
    expect(hasKw(find(s, 'benalish_hero'), 'BANDING', s)).toBe(false);
  });
});

describe('@engine Scenario: Blood Lust and Nova Pentacle', () => {
  it.each([[[], '6/1'], [['castle'], '6/1'], [['castle', 'castle_2'], '6/2']])('Blood Lust counts all of the toughness: %j', (castles, size) => {
    const helpers = castles.map(iid => real('castle', 'p', { iid }));
    const s = cast(board(['grizzly_bears', ...helpers]), 'blood_lust', 'grizzly_bears');
    const bears = find(s, 'grizzly_bears');
    expect(`${getPow(bears, s)}/${getTou(bears, s)}`).toBe(size);
  });

  it.each([[['nova_pentacle', 'grizzly_bears', 'craw_wurm'], 'craw_wurm'], [['nova_pentacle'], 'ornithopter']])(
    'Nova Pentacle: an opponent chooses a creature of its user, %j: %s', (mine, victim) => {
      expect(use(board(mine, ['hill_giant', 'ornithopter']), 'nova_pentacle').pendingDamageShieldChoice.redirectToCreatureIid).toBe(victim);
    });
});

describe('@engine Scenario: Chain Lightning', () => {
  const RED = { R: 2, W: 0, U: 0, B: 0, G: 0, C: 0 };
  const struck = (tgt, mana = RED) => {
    const s = board(['grizzly_bears'], ['hill_giant', real('mountain', 'o'), real('mountain', 'o', { iid: 'm2' })]);
    return cast({ ...s, o: { ...s.o, mana } }, 'chain_lightning', tgt);
  };
  const answer = (s, optionId) => duelReducer(s, { type: 'RESOLVE_CHOICE', optionId });

  it.each([['o'], ['hill_giant']])('its target\'s controller may pay for a copy: %s', tgt => {
    const { pendingChoice } = struck(tgt);
    expect([pendingChoice.kind, pendingChoice.controller, pendingChoice.options.map(o => o.id)]).toEqual(
      ['copyOffer', 'o', tgt === 'o' ? ['NO', 'p', 'grizzly_bears', 'hill_giant', 'o'] : ['NO', 'p', 'grizzly_bears', 'o']]);
  });

  it('the copy costs RR, hits its new target, and can be copied in turn', () => {
    const copied = answer(struck('o'), 'grizzly_bears');
    expect([copied.o.mana.R, copied.stack.length, copied.priorityWindow]).toEqual([0, 1, true]);
    const s = duelReducer({ ...copied, p: { ...copied.p, mana: RICH, bf: [...copied.p.bf, real('forest'), real('mountain', 'p', { iid: 'm3' })] } }, { type: 'RESOLVE_STACK' });
    expect([ids(s.p.gy).sort(), s.pendingChoice.controller]).toEqual([['chain_lightning', 'grizzly_bears'], 'p']);
  });

  it('no copy without the mana, or after a no', () => {
    expect([answer(struck('o', { ...RED, R: 1 }), 'p').stack, answer(struck('o'), 'NO').stack]).toEqual([[], []]);
  });

  it('it isn\'t asked for of someone without mana', () => {
    expect(cast(board([], ['hill_giant']), 'chain_lightning', 'o').pendingChoice ?? null).toBe(null);
  });

  it('the AI copies it to the best creature that it kills, or to its opponent', () => {
    const s = struck('o');
    expect(chooseCopyTarget(s.pendingChoice, s)).toBe('grizzly_bears');
    const big = { ...s, p: { ...s.p, bf: [real('craw_wurm')] } };
    expect(chooseCopyTarget(s.pendingChoice, big)).toBe('p');
    expect(chooseCopyTarget(s.pendingChoice, { ...s, p: { ...s.p, life: 3 } })).toBe('p');
  });
});

/** Lady Orca is black and red, Jedit Ojanen white and blue. */
describe('@engine Scenario: cards of several colors have each of them', () => {
  const size = (s, iid) => { const c = find(s, iid); return `${getPow(c, s)}/${getTou(c, s)}`; };

  it.each([['terror'], ['dark_banishing']])('%s can\'t destroy Lady Orca, but Jedit Ojanen', spell => {
    const s = cast(cast(board([], ['lady_orca', 'jedit_ojanen']), spell, 'lady_orca'), spell, 'jedit_ojanen');
    expect(ids(s.o.bf)).toEqual(['lady_orca']);
  });

  it('Crusade and Bad Moon help them', () => {
    const s = board(['crusade', 'bad_moon', 'jedit_ojanen', 'lady_orca']);
    expect([size(s, 'jedit_ojanen'), size(s, 'lady_orca')]).toEqual(['6/6', '8/5']);
  });

  it('Cleanse, Blue Elemental Blast and Holy Light see each color', () => {
    expect(ids(cast(board([], ['lady_orca', 'jedit_ojanen']), 'cleanse').o.bf)).toEqual(['jedit_ojanen']);
    expect(ids(cast(board([], ['lady_orca']), 'blue_elemental_blast', 'lady_orca').o.bf)).toEqual([]);
    const s = cast(board(['jedit_ojanen', 'lady_orca']), 'holy_light');
    expect([size(s, 'jedit_ojanen'), size(s, 'lady_orca')]).toEqual(['5/5', '6/3']);
  });

  it('protection and fear, too', () => {
    const s = board(['white_knight', real('hill_giant', 'p', { keywords: ['FEAR'] })], ['lady_orca', 'jedit_ojanen']);
    const blocks = (bl, at) => canBlockDuel(find(s, bl), find(s, at), s.o.bf, s);
    expect([blocks('lady_orca', 'white_knight'), blocks('jedit_ojanen', 'white_knight')]).toEqual([false, true]);
    expect([blocks('lady_orca', 'hill_giant'), blocks('jedit_ojanen', 'hill_giant')]).toEqual([true, false]);
    expect(isProtectedFromSource(find(s, 'white_knight'), find(s, 'lady_orca'), s)).toBe(true);
  });

  it('a Circle of Protection stops them', () => {
    const { pool } = use(board(['circle_of_protection_red'], ['lady_orca', 'jedit_ojanen']), 'circle_of_protection_red').pendingDamageShieldChoice;
    expect(ids(pool)).toEqual(['lady_orca']);
  });
});

describe('@engine Scenario: several of one enchantment, and changed lands', () => {
  const attacking = id => real(id, 'p', { attacking: true, tapped: true });
  it.each([
    ['castle', real('grizzly_bears'), '2/6'], ['fortified_area', real('wall_of_wood'), '2/3'], ['weakstone', attacking('grizzly_bears'), '0/2'],
    ['mightstone', attacking('grizzly_bears'), '4/2'], ['orcish_oriflamme', attacking('grizzly_bears'), '4/2'], ['angelic_voices', real('savannah_lions'), '4/3'],
    ['crusade', real('savannah_lions'), '4/3'],
  ])('each %s counts', (id, creature, size) => {
    const s = board([...two(id), creature]);
    const c = find(s, creature.iid);
    expect(`${getPow(c, s)}/${getTou(c, s)}`).toBe(size);
  });

  it('a Forest under Evil Presence is a Swamp and no Forest', () => {
    const s = cast(board(['bog_wraith', 'shanodin_dryads'], ['forest', 'grizzly_bears']), 'evil_presence', 'forest');
    const blocks = at => canBlockDuel(find(s, 'grizzly_bears'), find(s, at), s.o.bf, s);
    expect([blocks('bog_wraith'), blocks('shanodin_dryads')]).toEqual([false, true]);
    expect(ids(cast(s, 'acid_rain').o.bf)).toEqual(['forest', 'grizzly_bears']);
  });

  it('Tsunami destroys what Phantasmal Terrain made an Island', () => {
    const s = cast(board([], ['forest']), 'phantasmal_terrain', 'forest');
    const island = settle(duelReducer(s, { type: 'RESOLVE_CHOICE', optionId: 'Island' }));
    expect(ids(cast(island, 'tsunami').o.bf)).toEqual([]);
  });
});

describe('@engine Scenario: combat sees what other cards give and take', () => {
  it('Earthbind: the creature can be blocked by those on the ground', () => {
    const s = cast(board(['grizzly_bears'], ['mahamoti_djinn']), 'earthbind', 'mahamoti_djinn');
    expect(canBlockDuel(find(s, 'grizzly_bears'), find(s, 'mahamoti_djinn'), s.p.bf, s)).toBe(true);
    expect(find(cast(s, 'hurricane'), 'mahamoti_djinn').damage).toBe(find(s, 'mahamoti_djinn').damage);
  });

  it('a Kobold lord gives first strike or trample in combat', () => {
    const lord = CARD_DB.find(c => c.lordKeywords?.includes('FIRST_STRIKE'));
    const s = finish(facing([real('kobolds_of_kher_keep', 'p', { power: 3 }), lord.id], ['hill_giant']));
    expect([ids(s.o.gy), ids(s.p.bf).includes('kobolds_of_kher_keep')]).toEqual([['hill_giant'], true]);
  });
});

describe('@engine Scenario: tapping a land for mana', () => {
  const tapped = (s, iid, mana) => {
    const ns = duelReducer(s, { type: 'TAP_LAND', who: 'p', iid, mana });
    return { ...ns, pool: Object.entries(ns.p.mana).filter(([, n]) => n).map(([c, n]) => `${n}${c}`).join(' ') };
  };
  it('each Mana Flare, Gauntlet of Might and Wild Growth adds one', () => {
    const land = real('mountain', 'p', { enchantments: two('wild_growth').map(c => ({ iid: c.iid, name: c.name, mod: c.mod, controller: 'p' })) });
    expect(tapped(board([...two('mana_flare'), land], [real('gauntlet_of_might', 'o')]), 'mountain').pool).toBe('4R 2G');
  });

  it('each Manabarbs and Lifeblood triggers', () => {
    const s = tapped(board(['mountain', ...two('manabarbs')], two('lifeblood').map(c => ({ ...c, controller: 'o' }))), 'mountain');
    expect([s.p.life, s.o.life]).toEqual([18, 22]);
  });

  it('Sunglasses of Urza: white mana can be red instead, but there is no more of it', () => {
    const s = board(['plains', 'sunglasses_of_urza']);
    expect([tapped(s, 'plains', 'W').pool, tapped(s, 'plains', 'R').pool, tapped(s, 'plains').pool]).toEqual(['1W', '1R', '1W']);
    expect(landColors(real('island'), board(['island', 'sunglasses_of_urza']))).toEqual(['U']);
  });
});

it('@engine Scenario: each Gloom adds {3} to a cost, whatever its generic part', () => {
  const cost = (id, n, ...rest) => applyCostTax(...rest, real(id), board(Array.from({ length: n }, (_, i) => real('gloom', 'p', { iid: `g${i}` }))), true);
  expect([cost('circle_of_protection_red', 0, '1'), cost('circle_of_protection_red', 1, '1'), cost('circle_of_protection_red', 2, '1'), cost('circle_of_protection_red', 2, 'WW')])
    .toEqual(['1', '4', '7', 'WW6']);
});

it('@engine Scenario: two Wanderlusts deal 2 damage, two Fastbonds as well', () => {
  const enchantments = ['a', 'b'].map(iid => ({ iid, name: 'Wanderlust', mod: {}, controller: 'p' }));
  const s = board([], [real('hill_giant', 'o', { enchantments })], { phase: PHASE.UNTAP, active: 'o' });
  expect(settle(duelReducer(s, { type: 'ADVANCE_PHASE' })).o.life).toBe(18);
  const lands = board(two('fastbond'), [], { phase: PHASE.MAIN_1, active: 'p' });
  const ready = { ...lands, landsPlayed: 1, p: { ...lands.p, hand: [real('forest')] } };
  expect(duelReducer(ready, { type: 'PLAY_LAND', who: 'p', iid: 'forest' }).p.life).toBe(18);
});
