/**
 * @module-tag engine
 */
// The rules that only Spectral Chaos needs (docs/SYSTEMS.md S8.5), and its first cards.

import { describe, it, expect } from 'vitest';
import { applyCostTax, attackBan, canBlockDuel, duelReducer, getPow, getTou, landColors, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { aiDecide } from '../../src/engine/AI.js';
import { ALL_CARDS, CARD_DB, getCardById } from '../../src/data/cards.js';
import { CARD_DB_SPECTRAL_CHAOS } from '../../src/data/cardsSpectralChaos.js';
import { CARD_DB_PREMODERN } from '../../src/data/cardsPremodern.js';
import { CARD_SETS } from '../../src/data/cardSets.js';
import { validateCardShape } from '../../src/data/cardShape.js';
import { RULESETS } from '../../src/data/rulesets.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const RICH = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
const real = (id, controller = 'p', over = {}) => ({
  ...getCardById(id), iid: over.iid ?? (controller === 'p' ? id : `o-${id}`), controller, tapped: false, summoningSick: false, attacking: false,
  blocking: null, damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const cards = (list, controller) => list.map(c => (typeof c === 'string' ? real(c, controller) : c));
const board = (p, o = [], over = {}) => recomputeTypeEffects(makeState({ pBf: cards(p, 'p'), oBf: cards(o, 'o'), ...over }));
const settle = s => {
  let ns = s;
  while (ns.stack.length && !ns.pendingChoice && !ns.pendingConditionalCounter) ns = duelReducer(ns, { type: 'RESOLVE_STACK' });
  return ns.priorityWindow ? { ...ns, priorityWindow: false } : ns;
};
const rich = s => ({ ...s, p: { ...s.p, mana: RICH } });
const act = (s, action) => settle(duelReducer(rich(s), { who: 'p', ...action }));
const cast = (s, id, tgt, more = {}) => act({ ...s, p: { ...s.p, hand: [...s.p.hand, real(id, 'p', { iid: `new-${id}` })] } }, { type: 'CAST_SPELL', iid: `new-${id}`, tgt, ...more });
const use = (s, iid, tgt, abilityId) => act(s, { type: 'ACTIVATE_ABILITY', iid, tgt, abilityId });
const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);
const size = (s, iid) => [getPow(find(s, iid), s), getTou(find(s, iid), s)];
const until = (s, phase) => {
  let ns = s;
  for (let i = 0; ns.phase !== phase && i < 20; i++) ns = settle(duelReducer(ns, { type: 'ADVANCE_PHASE' }));
  return ns;
};
const EMPTY = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };

describe('White cards', () => {
  const ids = (s, who = 'p') => s[who].bf.map(c => c.id);
  const blocks = (blocker, attacker, more = []) => { const s = board([attacker, ...more], [blocker]); return canBlockDuel(find(s, `o-${blocker}`), find(s, attacker), s.o.bf, s); };

  it.each([['crimson', 'hill_giant'], ['obsidian', 'scathe_zombies'], ['jade', 'craw_wurm'], ['river', 'air_elemental'], ['ebony', 'serra_angel']])(
    '%s Acolyte has protection from a color and lends it', (color, foe) => {
      const id = CARD_DB_SPECTRAL_CHAOS.find(c => c.id.startsWith(`${color}_acolyte`)).id;
      expect(blocks(foe, id)).toBe(false);
      const s = use(board([id, 'grizzly_bears'], [foe]), id, 'grizzly_bears');
      expect(canBlockDuel(find(s, `o-${foe}`), find(s, 'grizzly_bears'), s.o.bf, s)).toBe(false);
      expect(find(s, id).tapped).toBe(true);
      expect(blocks('savannah_lions', 'grizzly_bears')).toBe(true);
    });

  it('Telmarian Acolyte: protection from colorless, and other Clerics get +1/+1', () => {
    expect([blocks('ornithopter', 'telmarian_acolyte'), blocks('hill_giant', 'telmarian_acolyte')]).toEqual([false, true]);
    const s = board(['telmarian_acolyte', 'crimson_acolyte_spectral', 'grizzly_bears'], ['samite_healer']);
    expect([size(s, 'telmarian_acolyte'), size(s, 'crimson_acolyte_spectral'), size(s, 'grizzly_bears'), size(s, 'o-samite_healer')]).toEqual([[3, 3], [3, 3], [2, 2], [2, 2]]);
    const lent = use(s, 'telmarian_acolyte', 'grizzly_bears');
    expect(use({ ...lent, p: { ...lent.p, bf: [...lent.p.bf, real('rod_of_ruin')] } }, 'rod_of_ruin', 'grizzly_bears').p.bf.find(c => c.id === 'grizzly_bears')?.damage).toBe(0);
  });

  it('Telmarian Ambassador can\'t be blocked', () => expect(blocks('hill_giant', 'telmarian_ambassador')).toBe(false));

  it('Northern Ranger: destroys a red permanent for {W}{W} and 1 life', () => {
    const s = use(board(['northern_ranger'], ['hill_giant', 'grizzly_bears']), 'northern_ranger', 'o-hill_giant');
    expect([ids(s, 'o'), s.p.life]).toEqual([['grizzly_bears'], 19]);
    expect(ids(use(board(['northern_ranger'], ['grizzly_bears']), 'northern_ranger', 'o-grizzly_bears'), 'o')).toEqual(['grizzly_bears']);
  });

  it('Latonian Cleric: banding for a blue creature only', () => {
    const banding = id => find(use(board(['latonian_cleric', id]), 'latonian_cleric', id), id).eotBuffs.some(b => b.keywords?.includes('BANDING'));
    expect([banding('air_elemental'), banding('grizzly_bears')]).toEqual([true, false]);
  });

  it('Wall of Life: its controller gains what it is dealt, in and out of combat', () => {
    const s = act({ ...board(['mountain'], ['wall_of_life']), p: { ...board(['mountain']).p, hand: [real('lightning_bolt')] } }, { type: 'CAST_SPELL', iid: 'lightning_bolt', tgt: 'o-wall_of_life' });
    expect([s.o.life, find(s, 'o-wall_of_life').damage]).toEqual([23, 3]);
    let fight = { ...board(['craw_wurm'], ['wall_of_life'], { phase: PHASE.COMBAT_ATTACKERS, active: 'p' }) };
    fight = duelReducer(fight, { type: 'DECLARE_ATTACKER', iid: 'craw_wurm' });
    while (fight.phase !== PHASE.COMBAT_BLOCKERS) fight = settle(duelReducer(fight, { type: 'ADVANCE_PHASE' }));
    fight = duelReducer(fight, { type: 'DECLARE_BLOCKER', blId: 'o-wall_of_life', attId: 'craw_wurm' });
    fight = until(fight, PHASE.COMBAT_END);
    expect([fight.o.life, fight.o.gy.map(c => c.id)]).toEqual([26, ['wall_of_life']]);
  });

  it('Shiva the Destroyer blocks anything but white creatures', () => {
    expect([blocks('shiva_the_destroyer', 'savannah_lions'), blocks('shiva_the_destroyer', 'air_elemental')]).toEqual([false, true]);
    expect(blocks('shiva_the_destroyer', 'air_elemental', ['purification'])).toBe(false);
  });

  it.each([['blue', 'air_elemental'], ['red', 'hill_giant'], ['white', 'savannah_lions'], ['black', 'scathe_zombies'], ['green', 'craw_wurm']])('%s Cloak: +1/+1 and protection', (color, foe) => {
    const s = cast(board(['grizzly_bears'], [foe]), `${color}_cloak`, 'grizzly_bears');
    expect(size(s, 'grizzly_bears')).toEqual([3, 3]);
    expect(canBlockDuel(find(s, `o-${foe}`), find(s, 'grizzly_bears'), s.o.bf, s)).toBe(false);
    expect(find(s, 'grizzly_bears').enchantments).toHaveLength(1);
  });

  it('Colorless Ward and Halo', () => {
    const s = cast(board(['grizzly_bears'], ['juggernaut']), 'colorless_ward', 'grizzly_bears');
    expect([size(s, 'grizzly_bears'), canBlockDuel(find(s, 'o-juggernaut'), find(s, 'grizzly_bears'), s.o.bf, s)]).toEqual([[3, 3], false]);
    const halo = cast(board(['grizzly_bears']), 'halo', 'grizzly_bears');
    expect(size(halo, 'grizzly_bears')).toEqual([2, 3]);
    expect(duelReducer({ ...halo, phase: PHASE.COMBAT_ATTACKERS }, { type: 'DECLARE_ATTACKER', iid: 'grizzly_bears' })).toMatchObject({ attackers: ['grizzly_bears'], p: { bf: [{ tapped: false }, { id: 'halo' }] } });
  });

  it('Blessed Land: one more mana, and the land can\'t be destroyed or enchanted', () => {
    const s = cast(board(['forest']), 'blessed_land', 'forest');
    const tapped = duelReducer({ ...s, p: { ...s.p, mana: EMPTY } }, { type: 'TAP_LAND', who: 'p', iid: 'forest', mana: 'G' });
    expect(tapped.p.mana).toMatchObject({ G: 1, C: 1 });
    expect(ids(cast(s, 'stone_rain', 'forest'))).toContain('forest');
    expect(ids(cast(s, 'armageddon'))).toContain('forest');
    const worn = cast(cast(board(['forest']), 'wildfire_spectral', 'forest'), 'blessed_land', 'forest');
    expect(find(worn, 'forest').enchantments.map(e => e.name)).toEqual(['Blessed Land']);
  });

  it('Bad Karma: 1 damage for each Swamp that untaps, to whoever controls it', () => {
    const swamps = ['swamp', real('swamp', 'p', { iid: 'swamp2' }), 'bog', 'forest', 'swamp'].slice(0, 4).map(c => (typeof c === 'string' ? real(c) : c)).map((c, i) => ({ ...c, tapped: i !== 1 }));
    const s = board(swamps, ['bad_karma', real('swamp', 'o', { tapped: true })], { active: 'o', phase: PHASE.CLEANUP });
    const mine = until(s, PHASE.UPKEEP);
    expect([mine.active, mine.p.life, mine.o.life]).toEqual(['p', 18, 20]);
    const tap = duelReducer(board(['bad_karma', 'swamp']), { type: 'TAP_LAND', who: 'p', iid: 'swamp', mana: 'B' });
    expect(settle(duelReducer(tap, { type: 'UNDO_MANA_TAPS' })).p.life).toBe(20);
  });

  it('Health: each player with a Plains, in its controller\'s upkeep only', () => {
    const upkeep = (p, o, active) => { const s = until(board(p, o, { active: active === 'p' ? 'o' : 'p', phase: PHASE.CLEANUP }), PHASE.UPKEEP); return [s.p.life, s.o.life]; };
    expect(upkeep(['health', 'plains'], ['plains'], 'p')).toEqual([21, 21]);
    expect(upkeep(['health', 'plains'], ['mesa'], 'o')).toEqual([20, 20]);
    expect(upkeep(['health', 'forest'], ['mesa'], 'p')).toEqual([20, 21]);
  });

  it('Purification: everything but lands and artifacts is white', () => {
    const s = board(['purification', 'hill_giant', 'forest', 'ornithopter'], ['craw_wurm']);
    expect([find(s, 'hill_giant'), find(s, 'o-craw_wurm'), find(s, 'forest'), find(s, 'ornithopter')].map(c => c.colorEff ?? c.color)).toEqual(['W', 'W', '', '']);
  });

  it('Animate Walls: Walls attack, on both sides', () => {
    const attack = p => duelReducer(board(p, [], { phase: PHASE.COMBAT_ATTACKERS }), { type: 'DECLARE_ATTACKER', iid: 'wall_of_swords' }).attackers;
    expect([attack(['wall_of_swords']), attack(['wall_of_swords', 'animate_walls'])]).toEqual([[], ['wall_of_swords']]);
  });

  it.each([['blue', 'air_elemental'], ['red', 'hill_giant'], ['white', 'serra_angel'], ['black', 'scathe_zombies'], ['green', 'craw_wurm']])('%s Damping Field: a shield for 1 life', (color, foe) => {
    const id = `${color}_damping_field`;
    const s = use(board([id], [foe, 'juggernaut']), id);
    expect([s.p.life, s.pendingDamageShieldChoice.pool.map(c => c.id).filter(x => x !== id)]).toEqual([19, [foe]]);
  });
});

describe('Homesickness', () => {
  const homesick = (p, o = []) => board(['homesickness', ...p], o, { phase: PHASE.COMBAT_ATTACKERS });
  const ban = (id, p, o) => { const s = homesick([id, ...p], o); return attackBan(s, find(s, id)); };

  it.each([['spider_monkey', 'Forest', 'forest'], ['bog_wraith', 'Swamp', 'swamp'], ['righteous_avengers', 'Plains', 'plains'], ['desert_nomads', 'Desert', 'desert'], ['livonya_silone', 'legendary land', 'hammerheim']])(
    '%s attacks only a player with a %s, and can be blocked there', (id, name, land) => {
      expect(ban(id, [land], ['island'])).toBe(`the defending player controls no ${name}`);
      expect(ban(id, [], [land])).toBeFalsy();
      const s = homesick([id], [land, 'craw_wurm']);
      expect(canBlockDuel(find(s, 'o-craw_wurm'), find(s, id), s.o.bf, s)).toBe(true);
      const free = board([id], [land, 'craw_wurm']);
      expect(canBlockDuel(find(free, 'o-craw_wurm'), find(free, id), free.o.bf, free)).toBe(false);
    });

  it('Night Walker loses its walk and keeps its home', () => {
    const s = homesick(['night_walker'], ['fen', 'craw_wurm']);
    expect(canBlockDuel(find(s, 'o-craw_wurm'), find(s, 'night_walker'), s.o.bf, s)).toBe(true);
    expect(ban('night_walker', [], ['forest'])).toBe('the defending player controls no chaotic land');
  });

  it('sacrifices walkers of both players without such a land, at the end of their own turn', () => {
    const end = s => until({ ...s, phase: PHASE.MAIN_2 }, PHASE.CLEANUP);
    expect(end(homesick(['spider_monkey', 'grizzly_bears'])).p.gy.map(c => c.id)).toEqual(['spider_monkey']);
    expect(end(homesick(['spider_monkey', 'forest'])).p.gy).toEqual([]);
    expect(end(board(['spider_monkey'])).p.gy).toEqual([]);
    expect(end({ ...homesick([], ['spider_monkey']), active: 'o' }).o.gy.map(c => c.id)).toEqual(['spider_monkey']);
  });

  it('leaves everyone else alone, and ends when it leaves', () => {
    expect(ban('grizzly_bears', [], [])).toBeFalsy();
    const gone = board(['spider_monkey']);
    expect(attackBan(gone, find(gone, 'spider_monkey'))).toBeFalsy();
  });

  it('a walk given later is kept', () => {
    const s = homesick([real('grizzly_bears', 'p', { eotBuffs: [{ keywords: ['FORESTWALK'], enterTs: 99 }] })]);
    expect(attackBan(s, find(s, 'grizzly_bears'))).toBeFalsy();
  });
});

describe('Recurring Nightmare', () => {
  it('is as big as its controller has Mountains, of any kind', () => {
    const s = board(['recurring_nightmare_spectral', 'mountain', 'mesa', 'swamp'], ['mountain']);
    expect(size(s, 'recurring_nightmare_spectral')).toEqual([2, 2]);
  });

  it('regenerates for {U}', () => {
    const s = use(board(['recurring_nightmare_spectral', 'mountain']), 'recurring_nightmare_spectral', 'recurring_nightmare_spectral');
    expect(find(s, 'recurring_nightmare_spectral').regenerating).toBeTruthy();
  });
});

describe('@engine Spectral Chaos: the cards', () => {
  it('have all fields, ids of their own and a mana value that fits', () => {
    expect(CARD_DB_SPECTRAL_CHAOS.filter(c => !validateCardShape(c).valid)).toEqual([]);
    expect(new Set(ALL_CARDS.map(c => c.id)).size).toBe(ALL_CARDS.length);
    expect(new Set(CARD_DB_SPECTRAL_CHAOS.map(c => c.no)).size).toBe(CARD_DB_SPECTRAL_CHAOS.length);
  });

  it('stay out of CARD_DB and Classic, and share eight cards with it', () => {
    expect(CARD_DB.filter(c => c.set)).toEqual([]);
    expect(CARD_DB_SPECTRAL_CHAOS.filter(CARD_SETS.CLASSIC.has)).toEqual([]);
    expect(CARD_DB.filter(CARD_SETS.SPECTRAL_CHAOS.has).map(c => c.name)).toEqual(
      ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Celestial Prism', 'Power Sink', 'Spell Blast'].sort((a, b) => CARD_DB.findIndex(c => c.name === a) - CARD_DB.findIndex(c => c.name === b)));
  });

  it('have an id with "_spectral" when Classic or Premodern has another card of that name', () => {
    for (const c of CARD_DB_SPECTRAL_CHAOS) expect([c.id, c.id.endsWith('_spectral')]).toEqual([c.id, [...CARD_DB, ...CARD_DB_PREMODERN].some(x => x.name === c.name)]);
  });
});

describe('@engine Spectral Chaos: landhome', () => {
  it.each([['sylvan_adder', 'forest', 'Forest'], ['sidewinder', 'plains', 'Plains'], ['dark_viper', 'swamp', 'Swamp'], ['king_snake', 'mountain', 'Mountain'], ['kraken', 'island', 'Island'], ['night_walker', 'fen', 'chaotic land']])(
    '%s attacks only a player with a %s', (id, land, name) => {
      const attack = s => duelReducer({ ...s, phase: PHASE.COMBAT_ATTACKERS }, { type: 'DECLARE_ATTACKER', iid: id });
      const other = land === 'swamp' ? 'forest' : 'swamp';
      const without = board([id], [other]);
      expect(attackBan(without, find(without, id))).toBe(`the defending player controls no ${name}`);
      expect(attack(without).attackers).toEqual([]);
      expect(attack(board([id], [other, land])).attackers).toEqual([id]);
    });

  it('is sacrificed at the end of a turn in which its controller has no such land', () => {
    const end = s => until({ ...s, phase: PHASE.MAIN_2 }, PHASE.CLEANUP);
    expect(end(board(['sylvan_adder', 'island'])).p.gy.map(c => c.id)).toEqual(['sylvan_adder']);
    expect(end(board(['sylvan_adder', 'forest'])).p.gy).toEqual([]);
    expect(end(board(['night_walker', 'swamp'])).p.gy.map(c => c.id)).toEqual(['night_walker']);
    expect(end(board(['night_walker', 'bog'])).p.gy).toEqual([]);
  });

  it('chaotic landwalk: nobody with a chaotic land can block it', () => {
    const blocks = land => {
      const s = board(['night_walker'], ['grizzly_bears', land]);
      return canBlockDuel(find(s, 'o-grizzly_bears'), find(s, 'night_walker'), s.o.bf, s);
    };
    expect([blocks('swamp'), blocks('mesa')]).toEqual([true, false]);
  });
});

describe('@engine Spectral Chaos: chaotic cards', () => {
  const landing = (id, bf) => duelReducer(makeState({ pBf: cards(bf, 'p'), pHand: [real(id, 'p', { iid: 'new' })] }), { type: 'PLAY_LAND', who: 'p', iid: 'new' });

  it('Fen and its like: only one of each at a time', () => {
    expect(landing('fen', ['fen']).p.hand).toHaveLength(1);
    expect(landing('fen', ['bog', 'swamp']).p.bf.map(c => c.id)).toEqual(['bog', 'swamp', 'fen']);
    expect(landColors(real('fen'), board(['fen']))).toEqual(['W', 'B']);
  });

  it('Holy Water: destroys only what is chaotic, lands too', () => {
    const s = board([], ['fen', 'swamp', 'night_walker']);
    expect(cast(s, 'holy_water', 'o-fen').o.gy.map(c => c.id)).toEqual(['fen']);
    expect(cast(s, 'holy_water', 'o-night_walker').o.gy.map(c => c.id)).toEqual(['night_walker']);
    expect(cast(s, 'holy_water', 'o-swamp').o.gy).toEqual([]);
  });

  it('Chaos Curse: counts what that player or the creature\'s controller has', () => {
    const s = board(['mesa'], ['fen', 'bog', 'night_walker', 'grizzly_bears']);
    expect(cast(s, 'chaos_curse', 'o').o.life).toBe(17);
    expect(cast(s, 'chaos_curse', 'p').p.life).toBe(19);
    expect(cast(s, 'chaos_curse', 'o-grizzly_bears').o.gy.map(c => c.id)).toEqual(['grizzly_bears']);
    expect(cast(board([], ['swamp']), 'chaos_curse', 'o').o.life).toBe(20);
  });

  it('Order: {3} more, for the opponent\'s chaotic spells only', () => {
    const s = board(['order']);
    expect(applyCostTax('2BG', real('night_walker', 'o'), s)).toBe('5BG');
    expect(applyCostTax('2BG', real('night_walker'), s)).toBe('2BG');
    expect(applyCostTax('1G', real('grizzly_bears', 'o'), s)).toBe('1G');
  });

  it('the Helms: once the chaotic spell has resolved, and not if it is countered', () => {
    const s = board(['helm_of_disorder', 'helm_of_order']);
    const own = cast(s, 'night_walker');
    expect([own.p.life, own.o.life]).toEqual([21, 20]);
    const theirs = settle({ ...s, active: 'o', stack: [{ id: 'x', card: real('night_walker', 'o'), caster: 'o', targets: [], xVal: 1 }] });
    expect([theirs.p.life, theirs.o.life, theirs.o.bf.map(c => c.id)]).toEqual([21, 18, ['night_walker']]);
    const countered = cast({ ...s, stack: [{ id: 'x', card: real('night_walker', 'o'), caster: 'o', targets: [], xVal: 1 }] }, 'gybes_spell_freeze', 'x');
    expect([countered.p.life, countered.o.life, countered.o.gy.map(c => c.id)]).toEqual([20, 20, ['night_walker']]);
    expect(cast(s, 'dwarven_ritual').p.life).toBe(20);
  });

  it('Vicarious Entity: alive with no life, until it leaves', () => {
    const low = cast({ ...board(['white_dolphin']), p: { ...board(['white_dolphin']).p, life: 2 } }, 'vicarious_entity', 'white_dolphin');
    const hit = cast(low, 'flame_strike', 'p');
    expect([hit.p.life, hit.over]).toEqual([-2, null]);
    const gone = cast(hit, 'disenchant_spectral', 'new-vicarious_entity');
    expect(gone.over).toMatchObject({ winner: 'o' });
    const dead = cast(hit, 'swords_to_plowshares_spectral', 'white_dolphin');
    expect(dead.over).toMatchObject({ winner: 'o' });
  });
});

describe('@engine Spectral Chaos: other cards', () => {
  const tap = (s, iid, mana) => duelReducer({ ...s, p: { ...s.p, mana: EMPTY } }, { type: 'TAP_LAND', who: 'p', iid, mana }).p.mana;

  it('Rapid Flight: on the opponent\'s turn, as no other Aura can be', () => {
    const s = { ...board(['grizzly_bears'], ['serra_angel']), active: 'o', phase: PHASE.COMBAT_AFTER_ATTACKERS };
    expect(cast(s, 'rapid_flight', 'grizzly_bears').p.bf[0].enchantments).toHaveLength(1);
    expect(cast(s, 'flight', 'grizzly_bears').p.bf[0].enchantments).toEqual([]);
  });

  it('Wildfire: a red mana more. Arbez: white is black, and black is white', () => {
    expect(tap(cast(board(['forest']), 'wildfire_spectral', 'forest'), 'forest', 'G')).toMatchObject({ G: 1, R: 1 });
    expect(tap(board(['arbez', 'plains']), 'plains', 'B')).toMatchObject({ W: 0, B: 1 });
    expect(tap(board(['arbez', 'swamp']), 'swamp', 'W')).toMatchObject({ W: 1, B: 0 });
    expect(landColors(real('forest'), board(['arbez', 'forest']))).toEqual(['G']);
  });

  it('Resummon: regenerates for {U}', () => {
    const s = cast(board(['grizzly_bears']), 'resummon', 'grizzly_bears');
    expect(find(s, 'grizzly_bears').activated).toMatchObject({ cost: 'U', effect: 'regenerate' });
    expect(find(cast(board(['grizzly_bears']), 'regeneration', 'grizzly_bears'), 'grizzly_bears').activated.cost).toBe('G');
  });

  it('Psionic Surge: 5 to the target, 3 to its caster. Flame Strike: 4', () => {
    const s = cast(board([], ['craw_wurm']), 'psionic_surge', 'o');
    expect([s.p.life, s.o.life]).toEqual([17, 15]);
    expect(cast(board([], ['craw_wurm']), 'psionic_surge', 'o-craw_wurm').o.gy.map(c => c.id)).toEqual(['craw_wurm']);
    expect(cast(board([]), 'flame_strike', 'o')).toMatchObject({ o: { life: 16 }, p: { life: 20 } });
  });

  it('Psychic Leech: counters unless they pay {1}, and taps their lands', () => {
    const spell = { id: 'x', card: real('craw_wurm', 'o'), caster: 'o', targets: [], xVal: 1 };
    const asked = use({ ...board(['psychic_leech'], ['forest']), active: 'o', stack: [spell] }, 'psychic_leech', 'x');
    expect(asked.pendingConditionalCounter).toMatchObject({ cardName: 'Psychic Leech', cost: 1, targetCaster: 'o' });
    const refused = duelReducer(asked, { type: 'CONDITIONAL_COUNTER_CHOICE', paid: false });
    expect([refused.o.gy.map(c => c.id), refused.o.bf[0].tapped]).toEqual([['craw_wurm'], true]);
  });

  it('Unnatural Rock Formation: 6/1 until end of turn. Enrage: +1/-1, which can kill', () => {
    const rock = use(board(['unnatural_rock_formation']), 'unnatural_rock_formation');
    expect(size(rock, 'unnatural_rock_formation')).toEqual([6, 1]);
    expect(size(until({ ...rock, phase: PHASE.MAIN_2 }, PHASE.UPKEEP), 'unnatural_rock_formation')).toEqual([1, 6]);
    const once = use(cast(board(['grizzly_bears']), 'enrage_spectral', 'grizzly_bears'), 'new-enrage_spectral');
    expect(size(once, 'grizzly_bears')).toEqual([3, 1]);
    expect(use(once, 'new-enrage_spectral').p.gy.map(c => c.id).sort()).toEqual(['enrage_spectral', 'grizzly_bears']);
  });

  it('Ronnam Longbowman: either of two shots, for one tap', () => {
    const shot = abilityId => use(board(['ronnam_longbowman']), 'ronnam_longbowman', 'o', abilityId);
    expect([shot('ronnam_1').o.life, shot('ronnam_2').o.life]).toEqual([19, 18]);
    expect(use(shot('ronnam_1'), 'ronnam_longbowman', 'o', 'ronnam_2').o.life).toBe(19);
  });

  it('Copy Spell: a blue copy, where Fork makes a red one', () => {
    const copyOf = id => {
      const spell = { id: 'x', card: real('ancestral_recall', 'o'), caster: 'o', targets: ['o'], xVal: 1 };
      const s = rich({ ...board([]), stack: [spell], p: { ...board([]).p, hand: [real(id)] } });
      return duelReducer(duelReducer(s, { type: 'CAST_SPELL', who: 'p', iid: id, tgt: 'x' }), { type: 'RESOLVE_STACK' }).stack.at(-1);
    };
    expect([copyOf('copy_spell').card.color, copyOf('fork').card.color]).toEqual(['U', 'R']);
  });

  it('Demon of Air & Darkness: 3 damage in each of your upkeeps', () => {
    const s = until({ ...board([], ['demon_of_air_darkness']), phase: PHASE.END, p: { ...board([]).p, lib: cards(['forest', 'swamp']) } }, PHASE.DRAW);
    expect([s.active, s.o.life, s.p.life]).toEqual(['o', 17, 20]);
  });

  it('Mnemosyne: no maximum hand size', () => {
    const hand = Array.from({ length: 9 }, (_, i) => real('forest', 'o', { iid: `h${i}` }));
    const left = bf => until({ ...board([], bf), active: 'o', phase: PHASE.END, o: { ...board([], bf).o, hand }, ruleset: RULESETS.CLASSIC }, PHASE.UPKEEP).o.hand.length;
    expect(left(['mnemosyne'])).toBe(9);
    expect(left([])).toBeLessThan(9);
  });

  it('Faded Circle of Protection: offers only colorless sources', () => {
    const s = use(board(['faded_circle_of_protection'], ['ornithopter', 'grizzly_bears']), 'faded_circle_of_protection');
    const pool = JSON.stringify(s.pendingDamageShieldChoice);
    expect([pool.includes('o-ornithopter'), pool.includes('o-grizzly_bears')]).toEqual([true, false]);
  });

  it('Scroll of Parchment and Refraction Beast: a mana of any color', () => {
    const scroll = duelReducer({ ...board(['scroll_of_parchment']) }, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'scroll_of_parchment', chosenColor: 'R' });
    expect([scroll.p.mana.R, scroll.p.gy.map(c => c.id)]).toEqual([1, ['scroll_of_parchment']]);
    const beast = duelReducer({ ...board(['refraction_beast']), p: { ...board(['refraction_beast']).p, mana: { ...EMPTY, C: 1 } } }, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'refraction_beast', chosenColor: 'G' });
    expect(beast.p.mana).toMatchObject({ C: 0, G: 1 });
  });
});

describe('@engine Spectral Chaos: the AI', () => {
  const BASICS = { W: 'plains', U: 'island', B: 'swamp', R: 'mountain', G: 'forest' };
  const at = ({ hand = [], o = [], p = [], mana = '', oLife = 20, pLife = 20, fights = [], ...over }) => {
    const lands = [...mana].map((c, i) => real(BASICS[c], 'o', { iid: `land${i}` }));
    const s = board(p, [...lands, ...cards(o, 'o')], { active: 'o', phase: PHASE.MAIN_1, turn: 9, landsPlayed: 1, ...over });
    s.oppArch = { id: 'GENERIC' };
    Object.assign(s.o, { life: oLife, hand: cards(hand, 'o').map(c => ({ ...c, iid: `hand-${c.id}` })), lib: Array.from({ length: 30 }, (_, i) => real('forest', 'o', { iid: `lib${i}` })) });
    Object.assign(s.p, { life: pLife, lib: Array.from({ length: 30 }, (_, i) => real('forest', 'p', { iid: `plib${i}` })) });
    if (over.stack) s.stack = over.stack;
    if (s.active === 'p') s.priorityWindow = true;
    for (const [attacker, blocker] of fights) {
      Object.assign(find(s, attacker), { attacking: true, tapped: true });
      s.attackers.push(attacker);
      if (blocker) { find(s, blocker).blocking = attacker; s.blockers[blocker] = attacker; }
    }
    return s;
  };
  const plays = position => aiDecide(at(position)).filter(a => a.type === 'CAST_SPELL').map(a => [a.iid.replace('hand-', ''), a.tgt]);
  const uses = position => aiDecide(at(position)).filter(a => a.type === 'ACTIVATE_ABILITY').map(a => [a.iid, a.tgt ?? null]);

  it.each([
    ['holy_water', 'WW', 'fen'], ['disenchant_spectral', 'WWW', 'juggernaut'], ['swords_to_plowshares_spectral', 'WW', 'craw_wurm'],
    ['psionic_surge', 'UUUU', 'hill_giant'], ['flame_strike', 'RRR', 'hill_giant'], ['phantasmal_terrain_spectral', 'U', 'forest'],
  ])('%s: aims at the player\'s card', (id, mana, target) => {
    expect(plays({ hand: [id], mana, p: [target] })).toEqual([[id, target]]);
  });

  it.each([['supernatural_power', 'GGG'], ['golden_fleece', 'GW'], ['resummon', 'G'], ['rapid_flight', 'U'], ['enrage_spectral', 'B']])('%s: on its own creature', (id, mana) => {
    expect(plays({ hand: [id], mana, o: ['craw_wurm'], p: id === 'enrage_spectral' ? [] : ['hill_giant'] })).toEqual([[id, 'o-craw_wurm']]);
  });

  it('every creature and artifact that costs no choice: cast when there is mana', () => {
    const plain = CARD_DB_SPECTRAL_CHAOS.filter(c => /Creature|Artifact/.test(c.type));
    const kept = plain.filter(c => !plays({ hand: [c.id], mana: 'WWWWUUUUUBBBBRRRRGGGG', o: ['fen'], p: ['fen', 'forest'] }).length).map(c => c.id);
    expect(kept).toEqual([]);
  });

  it('Wildfire: goes on its own land, and its mana counts from then on', () => {
    expect(plays({ hand: ['wildfire_spectral'], mana: 'G' })).toEqual([['wildfire_spectral', 'land0']]);
    const goblins = grown => {
      const s = at({ hand: ['goblin_king'], mana: 'RR' });
      if (grown) s.o.bf[0].enchantments = [{ iid: 'w', name: 'Wildfire', mod: { extraMana: 'R' }, controller: 'o' }];
      return aiDecide(s).filter(a => a.type === 'CAST_SPELL').length;
    };
    expect([goblins(false), goblins(true)]).toEqual([0, 1]);
  });

  it('a second Fen: plays another land instead, or none', () => {
    const lands = hand => aiDecide({ ...at({ hand, o: ['fen'] }), landsPlayed: 0 }).filter(a => a.type === 'PLAY_LAND').map(a => a.iid);
    expect(lands(['fen', 'swamp'])).toEqual(['hand-swamp']);
    expect(lands(['fen'])).toEqual([]);
    expect(lands(['bog'])).toEqual(['hand-bog']);
  });

  it('White enchantments: only when they help', () => {
    expect(plays({ hand: ['bad_karma'], mana: 'WWW', p: ['swamp'] })).toHaveLength(1);
    expect(plays({ hand: ['bad_karma'], mana: 'WWW', p: ['forest'] })).toEqual([]);
    expect(plays({ hand: ['health'], mana: 'WW' })).toHaveLength(1);
    expect(plays({ hand: ['animate_walls'], mana: 'WWWW', o: ['wall_of_swords'] })).toHaveLength(1);
    expect(plays({ hand: ['animate_walls'], mana: 'WWWW', o: ['grizzly_bears'] })).toEqual([]);
    for (const [color, land] of [['white', 'plains'], ['blue', 'island'], ['black', 'swamp'], ['red', 'mountain'], ['green', 'forest']]) {
      const field = (p, o = {}) => plays({ hand: [`${color}_damping_field`], mana: 'WW', p, ...o }).length;
      expect([color, field([land]), field([color === 'green' ? 'island' : 'forest']), field([land], { oLife: 5 })]).toEqual([color, 1, 0, 0]);
    }
    expect(plays({ hand: ['purification'], mana: 'WWWW', o: ['ebony_acolyte'], p: ['hill_giant'] })).toHaveLength(1);
    expect(plays({ hand: ['purification'], mana: 'WWWW', o: ['grizzly_bears'], p: ['hill_giant'] })).toEqual([]);
    expect(plays({ hand: ['blessed_land'], mana: 'W' })).toEqual([['blessed_land', 'land0']]);
    expect(plays({ hand: ['halo'], mana: 'W', o: ['craw_wurm'] })).toEqual([['halo', 'o-craw_wurm']]);
    expect(plays({ hand: ['blue_cloak'], mana: 'W', o: ['craw_wurm'] })).toEqual([['blue_cloak', 'o-craw_wurm']]);
  });

  it('Acolytes and Northern Ranger: aim at the right creature', () => {
    expect(uses({ mana: 'R', o: ['crimson_acolyte_spectral', 'craw_wurm'], p: ['hill_giant'] })).toEqual([['o-crimson_acolyte_spectral', 'o-craw_wurm']]);
    expect(uses({ mana: 'R', o: ['crimson_acolyte_spectral', 'craw_wurm'], p: ['grizzly_bears'] })).toEqual([]);
    expect(uses({ mana: 'WW', o: ['northern_ranger'], p: ['hill_giant', 'grizzly_bears'] })).toEqual([['o-northern_ranger', 'hill_giant']]);
  });

  it('Latonian Cleric: bands a small blue creature with the best attacker', () => {
    const helped = small => uses({ mana: 'W', o: ['latonian_cleric', 'hill_giant', small], p: ['hill_giant'] });
    expect([helped('merfolk_of_the_pearl_trident'), helped('monss_goblin_raiders')]).toEqual([[['o-latonian_cleric', 'o-merfolk_of_the_pearl_trident']], []]);
  });

  it('Damping fields: 1 life for a hit that costs more', () => {
    const inFight = { active: 'p', phase: PHASE.COMBAT_AFTER_BLOCKERS, o: ['red_damping_field'] };
    const paid = (attacker, over) => uses({ ...inFight, p: [attacker], fights: [[attacker]], ...over }).length;
    expect([paid('hill_giant'), paid('hill_giant', { oLife: 2 }), paid('hill_giant', { oLife: 1 })]).toEqual([1, 1, 0]);
    expect([paid('craw_wurm'), paid('monss_goblin_raiders')]).toEqual([0, 0]);
  });

  it('Homesickness: only against more walkers than its own', () => {
    const position = { hand: ['homesickness'], mana: 'RRWW' };
    expect(plays({ ...position, p: ['spider_monkey'] })).toHaveLength(1);
    expect(plays({ ...position, p: ['spider_monkey'], o: ['bog_wraith'] })).toEqual([]);
    expect(plays({ ...position, p: ['grizzly_bears'] })).toEqual([]);
  });

  it('Vicarious Entity: only once life runs low', () => {
    const position = { hand: ['vicarious_entity'], mana: 'WWBB', o: ['craw_wurm'] };
    expect(plays({ ...position, oLife: 4 })).toEqual([['vicarious_entity', 'o-craw_wurm']]);
    expect(plays(position)).toEqual([]);
  });

  it('Chaos Curse: kills a good creature, or the player', () => {
    const position = { hand: ['chaos_curse'], mana: 'BRR' };
    expect(plays({ ...position, p: ['fen', 'bog', 'mesa', 'serra_angel', 'coral_reef_spectral'] })).toEqual([['chaos_curse', 'serra_angel']]);
    expect(plays({ ...position, p: ['fen', 'bog'], pLife: 2 })).toEqual([['chaos_curse', 'p']]);
    expect(plays({ ...position, p: ['forest', 'serra_angel'] })).toEqual([]);
  });

  it('Psychic Leech: counters what costs something', () => {
    const facing = id => uses({ active: 'p', o: ['psychic_leech'], stack: [{ id: 'x', card: real(id), caster: 'p', targets: [], xVal: 1 }] });
    expect(facing('craw_wurm')).toEqual([['o-psychic_leech', 'x']]);
    expect(facing('mox_ruby')).toEqual([]);
  });

  it('Copy Spell: a copy of a spell that draws cards', () => {
    const facing = id => plays({ hand: ['copy_spell'], mana: 'UUU', active: 'p', stack: [{ id: 'x', card: real(id), caster: 'p', targets: ['p'], xVal: 4 }] });
    expect(facing('braingeyser')).toEqual([['copy_spell', 'x']]);
    expect(facing('lightning_bolt')).toEqual([]);
  });

  it('Unnatural Rock Formation: takes a big attacker along', () => {
    const position = { active: 'p', phase: PHASE.COMBAT_AFTER_BLOCKERS, mana: 'B', o: ['unnatural_rock_formation'], fights: [['craw_wurm', 'o-unnatural_rock_formation']], p: ['craw_wurm'] };
    expect(uses(position)).toEqual([['o-unnatural_rock_formation', null]]);
    expect(uses({ ...position, p: ['merfolk_of_the_pearl_trident'], fights: [['merfolk_of_the_pearl_trident', 'o-unnatural_rock_formation']] })).toEqual([]);
  });

  it('Enrage: one more damage from what gets through', () => {
    const wurm = real('craw_wurm', 'o', { enchantments: [{ iid: 'o-enrage_spectral', name: 'Enrage', mod: {}, controller: 'o' }] });
    const position = { phase: PHASE.COMBAT_AFTER_BLOCKERS, mana: 'U', o: [wurm, 'enrage_spectral'], fights: [['o-craw_wurm']] };
    expect(uses(position)).toEqual([['o-enrage_spectral', null]]);
  });

  it('Ronnam Longbowman: 1 for free, 2 for {W}{W}', () => {
    const shot = position => aiDecide(at({ o: ['ronnam_longbowman'], ...position })).filter(a => a.type === 'ACTIVATE_ABILITY').map(a => [a.abilityId, a.tgt]);
    expect(shot({ p: ['llanowar_elves'] })).toEqual([['ronnam_1', 'llanowar_elves']]);
    expect(shot({ p: ['grizzly_bears'], mana: 'WW' })).toEqual([['ronnam_2', 'grizzly_bears']]);
  });
});
