/**
 * @module-tag engine
 */
// The rules that only Spectral Chaos needs (docs/SYSTEMS.md S8.5), and its first cards.

import { describe, it, expect } from 'vitest';
import { applyCostTax, attackBan, blocksOf, canBlockDuel, duelReducer, isArt, isChaotic, isCre, isEnch, isInst, isLand, isLegendary, isSort, getPow, getTou, hasKw, hackPlaces, hackWord, landColors, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { aiDecide } from '../../src/engine/AI.js';
import { chooseOption, freeCastPlan } from '../../src/engine/aiCards.js';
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
/** Through combat. Whoever is asked how to divide damage does it as it is suggested. */
const fought = s => {
  let ns = s;
  for (let i = 0; ns.phase !== PHASE.MAIN_2 && i < 20; i++) ns = settle(duelReducer(ns, ns.pendingChoice ? { type: 'RESOLVE_CHOICE' } : { type: 'ADVANCE_PHASE' }));
  return ns;
};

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

describe('White cards with rules of their own', () => {
  const answer = (s, optionId) => settle(duelReducer(s, { type: 'RESOLVE_CHOICE', optionId }));
  /** The player attacks with these, blocked as in `blocks`, and nobody has dealt damage yet. */
  const fight = (s, attackers, blocks = {}) => {
    let ns = until({ ...s, active: 'p', phase: PHASE.MAIN_1 }, PHASE.COMBAT_ATTACKERS);
    for (const iid of attackers) ns = duelReducer(ns, { type: 'DECLARE_ATTACKER', iid });
    ns = until(ns, PHASE.COMBAT_BLOCKERS);
    for (const [blId, attId] of Object.entries(blocks)) ns = duelReducer(ns, { type: 'DECLARE_BLOCKER', blId, attId });
    return until(ns, PHASE.COMBAT_AFTER_BLOCKERS);
  };

  it('Page\'s Lace: the color chosen while casting it, for a permanent or a spell', () => {
    expect(find(cast(board(['grizzly_bears']), 'pages_lace', 'grizzly_bears', { toColor: 'U' }), 'grizzly_bears').color).toBe('U');
    const bolt = { ...board([]), stack: [{ id: 'x', card: real('lightning_bolt', 'o'), caster: 'o', targets: ['p'], xVal: 1 }], priorityWindow: true };
    const s = duelReducer(duelReducer({ ...rich(bolt), p: { ...bolt.p, mana: RICH, hand: [real('pages_lace')] } }, { type: 'CAST_SPELL', who: 'p', iid: 'pages_lace', tgt: 'x', toColor: 'W' }), { type: 'RESOLVE_STACK' });
    expect(s.stack[0].card.color).toBe('W');
  });

  it('Page\'s Ward: a color as it enters and in each of its controller\'s upkeeps', () => {
    let s = cast(board(['grizzly_bears'], ['hill_giant', 'air_elemental']), 'pages_ward', 'grizzly_bears');
    const stops = ns => ['o-hill_giant', 'o-air_elemental'].map(iid => !canBlockDuel(find(ns, iid), find(ns, 'grizzly_bears'), ns.o.bf, ns));
    expect(s.pendingChoice).toMatchObject({ kind: 'wardColor', controller: 'p' });
    s = answer(s, 'R');
    expect(stops(s)).toEqual([true, false]);
    expect(until({ ...s, active: 'p', phase: PHASE.CLEANUP }, PHASE.UPKEEP).pendingChoice ?? null).toBe(null);
    s = until({ ...s, active: 'o', phase: PHASE.CLEANUP }, PHASE.UPKEEP);
    s = answer(s, 'U');
    expect(stops(s)).toEqual([false, true]);
    // White doesn't take it off, or keep it from going on.
    s = answer(until({ ...s, active: 'o', phase: PHASE.CLEANUP }, PHASE.UPKEEP), 'W');
    expect(find(s, 'grizzly_bears').enchantments).toHaveLength(1);
  });

  it('Stream of Healing: X is the number of creatures its caster controls', () => {
    const s = board(['grizzly_bears', 'hill_giant'], ['craw_wurm']);
    const pay = mana => settle(duelReducer({ ...s, p: { ...s.p, hand: [real('stream_of_healing')], mana: { ...EMPTY, ...mana } } }, { type: 'CAST_SPELL', who: 'p', iid: 'stream_of_healing', xVal: 0 }));
    expect(pay({ W: 2 }).p.hand).toHaveLength(1);
    const healed = pay({ W: 3 });
    expect([healed.p.mana.W, size(healed, 'grizzly_bears'), size(healed, 'o-craw_wurm')]).toEqual([0, [2, 5], [6, 7]]);
    expect(size(until({ ...healed, phase: PHASE.END }, PHASE.UPKEEP), 'grizzly_bears')).toEqual([2, 2]);
    const alone = board([], ['craw_wurm']);
    expect(size(settle(duelReducer({ ...alone, p: { ...alone.p, hand: [real('stream_of_healing')], mana: { ...EMPTY, W: 1 } } }, { type: 'CAST_SPELL', who: 'p', iid: 'stream_of_healing' })), 'o-craw_wurm')).toEqual([6, 7]);
  });

  describe('Arizona Phoenix', () => {
    const with_ = (gy, additionalCostIid) => { const s = board([]); return cast({ ...s, p: { ...s.p, gy: cards(gy, 'p') } }, 'arizona_phoenix', undefined, { additionalCostIid }); };
    it('has the power of the creature card that was exiled for it', () => {
      const s = with_(['craw_wurm', 'lightning_bolt'], 'craw_wurm');
      expect([size(s, 'new-arizona_phoenix'), s.p.exile.map(c => c.id), s.p.gy.map(c => c.id)]).toEqual([[6, 6], ['craw_wurm'], ['lightning_bolt']]);
    });
    it('is 3/3 if that power isn\'t a printed number', () => {
      for (const id of ['recurring_nightmare_spectral', 'arizona_phoenix']) expect(size(with_([id], id), 'new-arizona_phoenix')).toEqual([3, 3]);
    });
    it('can\'t be cast without one', () => {
      expect(with_(['lightning_bolt'], 'lightning_bolt').p.bf).toEqual([]);
      expect(with_([]).p.hand).toHaveLength(1);
    });
    it('is 0/0 again in any other zone', () => {
      const s = cast(with_(['craw_wurm'], 'craw_wurm'), 'swords_to_plowshares_spectral', 'new-arizona_phoenix');
      expect(s.p.exile.at(-1)).toMatchObject({ id: 'arizona_phoenix', power: 0, toughness: 0 });
    });
  });

  it('Cleric of Sameze: +0/+1 and an ability for a green creature, until end of turn', () => {
    let s = use(board(['cleric_of_sameze', 'grizzly_bears', 'hill_giant']), 'cleric_of_sameze', 'grizzly_bears');
    expect(size(s, 'grizzly_bears')).toEqual([2, 3]);
    s = use(use(s, 'grizzly_bears'), 'grizzly_bears');
    expect([size(s, 'grizzly_bears'), find(s, 'grizzly_bears').tapped]).toEqual([[2, 5], false]);
    s = until({ ...s, phase: PHASE.END }, PHASE.UPKEEP);
    expect([size(s, 'grizzly_bears'), find(s, 'grizzly_bears').activated]).toEqual([[2, 2], undefined]);
    expect(size(use(board(['cleric_of_sameze', 'hill_giant']), 'cleric_of_sameze', 'hill_giant'), 'hill_giant')).toEqual([3, 3]);
    // Next to an ability of its own
    const own = use(board(['cleric_of_sameze', 'llanowar_elves']), 'cleric_of_sameze', 'llanowar_elves');
    expect(size(use(own, 'llanowar_elves', undefined, find(own, 'llanowar_elves').lordAbilityGiven.id), 'llanowar_elves')).toEqual([1, 3]);
  });

  it('Medical Training: {X} in green mana, for a player or a creature', () => {
    const s = cast(board(['grizzly_bears']), 'medical_training', 'grizzly_bears');
    const heal = (mana, xVal, tgt) => settle(duelReducer({ ...s, p: { ...s.p, mana: { ...EMPTY, ...mana } } }, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'grizzly_bears', tgt, xVal }));
    expect([heal({ G: 3 }, 3, 'p').p.damageShield, find(heal({ G: 3 }, 3, 'p'), 'grizzly_bears').tapped]).toEqual([3, true]);
    expect(heal({ G: 2, W: 5 }, 3, 'p').p.damageShield ?? 0).toBe(0);
    expect(find(heal({ G: 2 }, 2, 'grizzly_bears'), 'grizzly_bears').damageShield).toBe(2);
    expect(find(cast(s, 'disenchant_spectral', 'new-medical_training'), 'grizzly_bears').activated).toBeUndefined();
  });

  it('Oasis: exactly {G}{W} instead of the land\'s own mana', () => {
    for (const id of ['swamp', 'mishrass_workshop']) {
      const s = cast(board([id]), 'oasis_spectral', id);
      expect(duelReducer({ ...s, p: { ...s.p, mana: EMPTY } }, { type: 'TAP_LAND', who: 'p', iid: id, mana: 'B' }).p.mana).toEqual({ ...EMPTY, G: 1, W: 1 });
    }
  });

  it('Hyperion: two fighting creatures switch their powers until end of turn', () => {
    const s = fight(board(['hyperion', 'grizzly_bears'], ['craw_wurm']), ['grizzly_bears'], { 'o-craw_wurm': 'grizzly_bears' });
    const swap = (a, b) => act(s, { type: 'ACTIVATE_ABILITY', iid: 'hyperion', tgt: a, tgt2: b });
    let after = swap('grizzly_bears', 'o-craw_wurm');
    expect([size(after, 'grizzly_bears'), size(after, 'o-craw_wurm')]).toEqual([[6, 2], [2, 4]]);
    after = cast(after, 'giant_growth', 'o-craw_wurm');
    expect(size(after, 'o-craw_wurm')).toEqual([5, 7]);
    // Not with one that stays out of the fight, or with itself
    for (const b of ['hyperion', 'grizzly_bears', undefined]) expect([size(swap('grizzly_bears', b), 'grizzly_bears'), find(swap('grizzly_bears', b), 'hyperion').tapped]).toEqual([[2, 2], false]);
  });

  describe('Reflection', () => {
    const reflect = (s, iid) => { const ns = cast(s, 'reflection'); return ns.pendingDamageShieldChoice ? settle(duelReducer(ns, { type: 'RESOLVE_DAMAGE_SHIELD_CHOICE', iid })) : ns; };
    const enemySpell = (s, id, targets, xVal = 1) => ({ ...s, stack: [{ id: 'spell', card: real(id, 'o'), caster: 'o', targets, xVal }] });
    it('sends an attacker\'s damage back to it, whoever it was meant for', () => {
      const s = reflect(fight(board(['hill_giant', 'craw_wurm'], ['grizzly_bears']), ['hill_giant', 'craw_wurm'], { 'o-grizzly_bears': 'hill_giant' }), 'hill_giant');
      const after = until(s, PHASE.COMBAT_END);
      expect([after.p.gy.map(c => c.id).filter(id => id !== 'reflection'), after.o.bf.map(c => c.id), after.o.life]).toEqual([['hill_giant'], ['grizzly_bears'], 14]);
    });
    it('sends a spell\'s damage back to its controller, all of it at once, and only once', () => {
      const s = board(['grizzly_bears', 'hill_giant', 'mountain']);
      const quake = cast(s, 'earthquake', undefined, { xVal: 2 });
      expect([quake.p.life, quake.o.life, quake.p.bf.length]).toEqual([18, 18, 2]);
      const asked = duelReducer(duelReducer({ ...enemySpell(s, 'earthquake', [], 2), p: { ...s.p, mana: RICH, hand: [real('reflection')] } }, { type: 'CAST_SPELL', who: 'p', iid: 'reflection' }), { type: 'RESOLVE_STACK' });
      const chosen = duelReducer(asked, { type: 'RESOLVE_DAMAGE_SHIELD_CHOICE', iid: 'o-earthquake' });
      const after = settle(chosen);
      // 2 for each player and for each of the two creatures
      expect([after.p.life, after.o.life, after.p.bf.length]).toEqual([20, 12, 3]);
      expect(after.turnState.reflections ?? []).toEqual([]);
    });
    it('works once, and wears off at the end of the turn', () => {
      let s = reflect(board(['grizzly_bears'], ['prodigal_sorcerer']), 'o-prodigal_sorcerer');
      const ping = ns => settle(duelReducer(ns, { type: 'ACTIVATE_ABILITY', who: 'o', iid: 'o-prodigal_sorcerer', tgt: 'p' }));
      expect([ping(s).p.life, ping(s).o.gy.map(c => c.id)]).toEqual([20, ['prodigal_sorcerer']]);
      s = until({ ...s, phase: PHASE.END }, PHASE.UPKEEP);
      expect(ping(s).p.life).toBe(19);
    });
  });

  it('Sanctuary: no damage, no attack, no block, and it may move in its controller\'s upkeep', () => {
    let s = cast(board([], ['craw_wurm', 'hill_giant']), 'sanctuary', 'o-craw_wurm');
    expect(find(cast(s, 'fireball', 'o-craw_wurm', { xVal: 9 }), 'o-craw_wurm').damage).toBe(0);
    expect(duelReducer({ ...s, active: 'o', phase: PHASE.COMBAT_ATTACKERS }, { type: 'DECLARE_ATTACKER', iid: 'o-craw_wurm' }).attackers).toEqual([]);
    const may = ns => { const b = board(['grizzly_bears']); return canBlockDuel(find(ns, 'o-craw_wurm'), find(b, 'grizzly_bears'), ns.o.bf, ns); };
    expect(may(s)).toBe(false);
    s = until({ ...s, active: 'o', phase: PHASE.CLEANUP }, PHASE.UPKEEP);
    expect(s.pendingChoice).toMatchObject({ kind: 'moveSanctuary', controller: 'p' });
    expect(may(answer(s, 'NONE'))).toBe(false);
    s = answer(s, 'o-hill_giant');
    expect([may(s), find(s, 'o-hill_giant').enchantments.map(e => e.name)]).toEqual([true, ['Sanctuary']]);
  });
});

describe('Chaotic is a supertype, like Legendary', () => {
  it.each(['Chaotic', 'Legendary'])('%s says nothing about what kind of card it is', supertype => {
    const kinds = { Land: isLand, Creature: isCre, Artifact: isArt, Enchantment: isEnch, Instant: isInst, Sorcery: isSort };
    for (const type of Object.keys(kinds)) {
      const card = { type: `${supertype} ${type}` };
      expect(Object.keys(kinds).filter(k => kinds[k](card))).toEqual([type]);
      expect([isChaotic(card), isLegendary(card)]).toEqual([supertype === 'Chaotic', supertype === 'Legendary']);
    }
  });

  it('a permanent keeps it when it becomes something else', () => {
    const land = (type, id) => real('swamp', 'p', { iid: id, type: `${type} Land` });
    const s = cast(board([land('Chaotic', 'c'), land('Legendary', 'l')]), 'kormus_bell');
    expect(['c', 'l'].map(iid => [isCre(find(s, iid)), isLand(find(s, iid)), isChaotic(find(s, iid)), isLegendary(find(s, iid))])).toEqual([[true, true, true, false], [true, true, false, true]]);
  });
});

describe('Blue cards', () => {
  const answer = (s, optionId) => settle(duelReducer(s, { type: 'RESOLVE_CHOICE', optionId }));
  const fight = (s, attackers, blocks = {}) => {
    let ns = until({ ...s, active: 'p', phase: PHASE.MAIN_1 }, PHASE.COMBAT_ATTACKERS);
    for (const iid of attackers) ns = duelReducer(ns, { type: 'DECLARE_ATTACKER', iid });
    ns = until(ns, PHASE.COMBAT_BLOCKERS);
    for (const [blId, attId] of Object.entries(blocks)) ns = duelReducer(ns, { type: 'DECLARE_BLOCKER', blId, attId });
    return until(ns, PHASE.COMBAT_AFTER_BLOCKERS);
  };
  const names = (s, who = 'p', zone = 'bf') => s[who][zone].map(c => c.id).sort();
  const tapped = (s, iid) => find(s, iid).tapped;

  it('Storm Cloud: 2 damage to a flying creature, and it is gone', () => {
    const s = use(board(['storm_cloud'], ['scryb_sprites', 'grizzly_bears']), 'storm_cloud', 'o-scryb_sprites');
    expect([names(s), names(s, 'o')]).toEqual([[], ['grizzly_bears']]);
    expect(find(use(board(['storm_cloud'], ['grizzly_bears']), 'storm_cloud', 'o-grizzly_bears'), 'o-grizzly_bears').damage).toBe(0);
  });

  it('Ravenous Shark: +3/+1 against a creature that has been dealt damage this turn', () => {
    const start = board(['ravenous_shark', 'prodigal_sorcerer'], ['craw_wurm']);
    const blocks = { 'o-craw_wurm': 'ravenous_shark' };
    expect(size(fight(start, ['ravenous_shark'], blocks), 'ravenous_shark')).toEqual([2, 2]);
    expect(size(fight(use(start, 'prodigal_sorcerer', 'o-craw_wurm'), ['ravenous_shark'], blocks), 'ravenous_shark')).toEqual([5, 3]);
  });

  it('Twiddlebug: taps or untaps a land or an artifact, and nothing else', () => {
    const s = board(['twiddlebug'], ['forest', 'juggernaut', 'grizzly_bears']);
    const turned = use(s, 'twiddlebug', 'o-forest');
    expect(tapped(turned, 'o-forest')).toBe(true);
    const again = { ...turned, p: { ...turned.p, bf: turned.p.bf.map(c => ({ ...c, tapped: false })) } };
    expect([tapped(use(again, 'twiddlebug', 'o-forest'), 'o-forest'), tapped(use(s, 'twiddlebug', 'o-juggernaut'), 'o-juggernaut'), tapped(use(s, 'twiddlebug', 'o-grizzly_bears'), 'o-grizzly_bears')]).toEqual([false, true, false]);
  });

  it('Mages: flying for a white creature, forestwalk for a black one with power 3 or less', () => {
    const stopped = (s, blocker, attacker) => !canBlockDuel(find(s, `o-${blocker}`), find(s, attacker), s.o.bf, s);
    const lodge = board(['mage_of_the_white_lodge', 'savannah_lions', 'hill_giant'], ['grizzly_bears']);
    expect(['savannah_lions', 'hill_giant'].map(id => stopped(use(lodge, 'mage_of_the_white_lodge', id), 'grizzly_bears', id))).toEqual([true, false]);
    const way = board(['mage_of_the_hidden_way', 'scathe_zombies', 'sengir_vampire', 'hill_giant'], ['forest', 'air_elemental']);
    expect(['scathe_zombies', 'sengir_vampire', 'hill_giant'].map(id => stopped(use(way, 'mage_of_the_hidden_way', id), 'air_elemental', id))).toEqual([true, false, false]);
  });

  it('Mist: grows against red, and has a pump for each stat', () => {
    const attacked = id => size(until(duelReducer(until(duelReducer(until({ ...board(['mist'], [id]), active: 'o', phase: PHASE.MAIN_1 }, PHASE.COMBAT_ATTACKERS),
      { type: 'DECLARE_ATTACKER', iid: `o-${id}` }), PHASE.COMBAT_BLOCKERS), { type: 'DECLARE_BLOCKER', blId: 'mist', attId: `o-${id}` }), PHASE.COMBAT_AFTER_BLOCKERS), 'mist');
    expect([attacked('hill_giant'), attacked('grizzly_bears')]).toEqual([[1, 3], [0, 2]]);
    expect(size(use(use(board(['mist']), 'mist'), 'mist', undefined, 'mist_white'), 'mist')).toEqual([1, 3]);
  });

  it('Mental Agility: {U} more for each one, a card at once, and one more in every draw step', () => {
    const cost = (p, o = []) => { const c = real('mental_agility'); return applyCostTax(c.cost, c, board(p, o)); };
    expect([cost([]), cost(['mental_agility']), cost(['mental_agility'], ['mental_agility'])]).toEqual(['1U', '1UU', '1UUU']);
    const lib = Array.from({ length: 9 }, (_, i) => real('forest', 'p', { iid: `lib${i}` }));
    const s = board([]);
    const cast_ = cast({ ...s, p: { ...s.p, lib }, o: { ...s.o, lib: lib.map(c => ({ ...c, iid: `o${c.iid}`, controller: 'o' })) } }, 'mental_agility');
    expect(cast_.p.hand).toHaveLength(1);
    const theirs = until({ ...cast_, active: 'p', phase: PHASE.CLEANUP }, PHASE.MAIN_1);
    expect(theirs.o.hand).toHaveLength(2);
  });

  it('Psychic Ripple counts the enchantments that player controls', () => {
    const s = board(['conversion'], ['conversion', 'gloom', 'grizzly_bears']);
    expect([cast(s, 'psychic_ripple', 'o').o.life, cast(s, 'psychic_ripple', 'p').p.life]).toEqual([16, 17]);
  });

  it('Daydream: {W} for each player\'s own tapped creatures', () => {
    const lying = (id, w) => real(id, w, { tapped: true });
    const s = board([lying('grizzly_bears', 'p'), 'hill_giant', lying('forest', 'p')], [lying('craw_wurm', 'o'), lying('ornithopter', 'o')]);
    const after = settle(duelReducer({ ...s, o: { ...s.o, mana: EMPTY }, p: { ...s.p, mana: { ...EMPTY, U: 1 }, hand: [real('daydream')] } }, { type: 'CAST_SPELL', who: 'p', iid: 'daydream' }));
    expect([after.p.mana.W, after.o.mana.W]).toEqual([1, 2]);
  });

  it('Dolphin King: another dolphin gives {C} more, but not he himself', () => {
    const s = board(['dolphin_king', 'white_dolphin', real('dolphin_king', 'p', { iid: 'second' })]);
    const mana = iid => duelReducer({ ...s, p: { ...s.p, mana: EMPTY } }, { type: 'TAP_ART_MANA', who: 'p', iid }).p.mana;
    expect([mana('white_dolphin'), mana('dolphin_king')]).toEqual([{ ...EMPTY, W: 1, C: 2 }, { ...EMPTY, C: 2 }]);
  });

  it('Sultanic Ardor: a card for each player\'s first small creature of the turn', () => {
    const lib = Array.from({ length: 5 }, (_, i) => real('forest', 'p', { iid: `lib${i}` }));
    const s = board([], ['sultanic_ardor']);
    const once = cast({ ...s, p: { ...s.p, lib } }, 'scryb_sprites');
    expect([once.p.hand.length, once.o.hand.length]).toEqual([1, 0]);
    expect(cast(once, 'mons_goblin_raiders').p.hand).toHaveLength(1);
    expect(cast({ ...s, p: { ...s.p, lib } }, 'grizzly_bears').p.hand).toHaveLength(0);
  });

  it('Updraft: everybody flies', () => {
    const s = cast(board(['grizzly_bears'], ['hill_giant', 'giant_spider']), 'updraft_spectral');
    expect(use({ ...s, p: { ...s.p, bf: [...s.p.bf, real('storm_cloud')] } }, 'storm_cloud', 'o-hill_giant').o.bf.find(c => c.id === 'hill_giant').damage).toBe(2);
    expect(canBlockDuel(find(s, 'o-hill_giant'), find(s, 'grizzly_bears'), s.o.bf, s)).toBe(true);
  });

  it('Sayers\' Influence: one of the top five stays on top, and the others go', () => {
    const lib = ['forest', 'island', 'swamp', 'plains', 'mountain', 'bog', 'fen'].map(id => real(id, 'o', { iid: `lib-${id}` }));
    const s = board([]);
    const asked = cast({ ...s, o: { ...s.o, lib } }, 'sayers_influence', 'o');
    expect(asked.pendingChoice.options.map(o => o.id)).toEqual(lib.slice(0, 5).map(c => c.iid));
    const after = answer(asked, 'lib-swamp');
    expect([after.o.lib.map(c => c.id), names(after, 'o', 'gy')]).toEqual([['swamp', 'bog', 'fen'], ['forest', 'island', 'mountain', 'plains']]);
  });

  it('Great Flood: destroys what neither flies nor lives on Islands, and turns all land mana blue this turn', () => {
    const s = cast(board(['grizzly_bears', 'segovian_leviathan', 'forest'], ['hill_giant', 'air_elemental', 'kraken', 'swamp']), 'great_flood');
    expect([names(s), names(s, 'o')]).toEqual([['forest', 'segovian_leviathan'], ['air_elemental', 'kraken', 'swamp']]);
    const mana = (ns, who, iid, asked) => duelReducer({ ...ns, [who]: { ...ns[who], mana: EMPTY } }, { type: 'TAP_LAND', who, iid, mana: asked })[who].mana;
    expect([mana(s, 'p', 'forest', 'G').U, mana(s, 'o', 'o-swamp', 'B').U]).toEqual([1, 1]);
    expect(landColors(find(until({ ...s, phase: PHASE.END }, PHASE.UPKEEP), 'forest'), until({ ...s, phase: PHASE.END }, PHASE.UPKEEP))).toEqual(['G']);
  });

  it('Magpie: as big as there are artifacts, on both sides', () => {
    expect(size(board(['magpie', 'mox_ruby'], ['ornithopter']), 'magpie')).toEqual([2, 2]);
    expect(names(cast(board([]), 'magpie'))).toEqual([]);
  });

  describe('Blue Whale', () => {
    const swallowed = () => until(fight(board(['blue_whale', 'hill_giant'], ['wall_of_stone', 'grizzly_bears']), ['blue_whale'], { 'o-wall_of_stone': 'blue_whale' }), PHASE.MAIN_2);
    it('exiles what it fought at the end of combat, until it leaves', () => {
      const s = swallowed();
      expect([names(s, 'o'), names(s, 'o', 'exile')]).toEqual([['grizzly_bears'], ['wall_of_stone']]);
      const freed = cast(s, 'swords_to_plowshares_spectral', 'blue_whale');
      expect([names(freed, 'o'), names(freed, 'o', 'exile'), names(freed)]).toEqual([['grizzly_bears', 'wall_of_stone'], [], ['hill_giant']]);
    });
    it('exiles nothing if it has left by then', () => {
      const s = cast(fight(board(['blue_whale'], ['wall_of_stone']), ['blue_whale'], { 'o-wall_of_stone': 'blue_whale' }), 'swords_to_plowshares_spectral', 'blue_whale');
      expect(names(until(s, PHASE.MAIN_2), 'o')).toEqual(['wall_of_stone']);
    });
  });

  it('Mass Unsummon and Mass Twiddle', () => {
    const s = board([real('grizzly_bears', 'p', { tapped: true }), 'forest'], ['hill_giant', real('swamp', 'o', { tapped: true })]);
    const home = cast(s, 'mass_unsummon');
    expect([names(home), names(home, 'p', 'hand'), names(home, 'o', 'hand')]).toEqual([['forest'], ['grizzly_bears'], ['hill_giant']]);
    const turned = cast(s, 'mass_twiddle');
    expect(['grizzly_bears', 'forest', 'o-hill_giant', 'o-swamp'].map(iid => tapped(turned, iid))).toEqual([false, true, true, false]);
  });
});

describe('Blue cards with rules of their own', () => {
  const answer = (s, id) => settle(duelReducer(s, { type: 'RESOLVE_CHOICE', optionId: id }));
  const options = s => s.pendingChoice.options.map(o => o.id);
  const upkeep = (s, active = 'p') => settle(duelReducer({ ...s, active, phase: PHASE.UNTAP, turnState: { ...s.turnState } }, { type: 'ADVANCE_PHASE' }));
  const gone = (s, iid) => !find(s, iid);

  describe('Tadpole', () => {
    const frog = (more = []) => use(board([real('tadpole', 'p', { counters: { P1P1: 1 }, damage: 1 }), ...more], ['air_elemental', 'hill_giant']), 'tadpole');
    it('becomes Giant Frog and keeps what happened to it', () => {
      const s = frog();
      expect(find(s, 'tadpole')).toMatchObject({ name: 'Giant Frog', subtype: 'Frog', tapped: true, damage: 1, counters: { P1P1: 1 }, keywords: [], activated: { effect: 'damage2Flying' } });
      expect(size(s, 'tadpole')).toEqual([2, 2]);
    });
    it('the Frog hits flyers only', () => {
      const s = frog();
      const ready = { ...s, p: { ...s.p, bf: s.p.bf.map(c => ({ ...c, tapped: false })) } };
      expect(find(use(ready, 'tadpole', 'o-air_elemental'), 'o-air_elemental').damage).toBe(2);
      expect(find(use(ready, 'tadpole', 'o-hill_giant'), 'o-hill_giant').damage).toBe(0);
    });
    it('is Tadpole again in every other zone', () => {
      const s = act({ ...frog(), p: { ...frog().p, hand: [real('unsummon', 'p', { iid: 'u' })] } }, { type: 'CAST_SPELL', iid: 'u', tgt: 'tadpole' });
      const [card] = s.p.hand;
      expect([card.name, card.subtype, card.keywords, card.activated.effect, card.faceId]).toEqual(['Tadpole', 'Frog Shapeshifter', ['ISLANDWALK'], 'transform', undefined]);
    });
    it('a Clone of the Frog is the Frog, and a Clone of the Tadpole has no other side', () => {
      const s = cast(frog(), 'clone', 'tadpole');
      expect(find(s, 'new-clone')).toMatchObject({ name: 'Giant Frog', activated: { effect: 'damage2Flying' } });
      const dead = act({ ...s, p: { ...s.p, hand: [real('unsummon', 'p', { iid: 'u' })] } }, { type: 'CAST_SPELL', iid: 'u', tgt: 'new-clone' });
      expect(dead.p.hand.map(c => [c.name, c.faceId])).toEqual([['Clone', undefined]]);
      const copy = cast(board(['tadpole']), 'clone', 'tadpole');
      const ready = { ...copy, p: { ...copy.p, bf: copy.p.bf.map(c => ({ ...c, summoningSick: false })) } };
      expect(find(use(ready, 'new-clone'), 'new-clone').name).toBe('Tadpole');
    });
  });

  it('Illusions of Grandeur: 20 life, and {U} more every turn', () => {
    let s = cast(board([]), 'illusions_of_grandeur_spectral');
    expect(s.p.life).toBe(40);
    for (const n of [1, 2]) {
      s = upkeep(s);
      expect(s.pendingUpkeepChoice.upkeepCost).toBe('U'.repeat(n));
      s = settle(duelReducer({ ...s, p: { ...s.p, mana: { ...EMPTY, U: n } } }, { type: 'UPKEEP_CHOICE_RESOLVE', choice: 'PAY' }));
      expect([find(s, 'new-illusions_of_grandeur_spectral').counters.AGE, s.p.mana.U, s.p.life]).toEqual([n, 0, 40]);
    }
    s = settle(duelReducer(upkeep(s), { type: 'UPKEEP_CHOICE_RESOLVE', choice: 'DECLINE' }));
    expect([gone(s, 'new-illusions_of_grandeur_spectral'), s.p.life]).toEqual([true, 20]);
  });

  it('Illusion: any mix of mana and life, or the creature goes', () => {
    const s = cast(board([], ['craw_wurm']), 'illusion', 'o-craw_wurm');
    const first = upkeep(s, 'o');
    expect([first.pendingChoice.controller, options(first)]).toEqual(['o', ['0', '1', 'NO']]);
    const second = upkeep(answer(first, '1'), 'o');
    expect([second.o.life, options(second)]).toEqual([19, ['0', '1', '2', 'NO']]);
    const mixed = answer({ ...second, o: { ...second.o, mana: { ...EMPTY, G: 1 } } }, '1');
    expect([mixed.o.life, mixed.o.mana.G, gone(mixed, 'o-craw_wurm')]).toEqual([18, 0, false]);
    expect(gone(answer(second, 'NO'), 'o-craw_wurm')).toBe(true);
    // Without the mana it isn't paid.
    expect(gone(answer({ ...second, o: { ...second.o, mana: EMPTY } }, '0'), 'o-craw_wurm')).toBe(true);
  });

  describe('Copy Enchantment', () => {
    it('copies an enchantment, and is itself again when it leaves', () => {
      const s = cast(board(['savannah_lions'], ['crusade']), 'copy_enchantment', 'o-crusade');
      expect([find(s, 'new-copy_enchantment').name, size(s, 'savannah_lions')]).toEqual(['Crusade', [4, 3]]);
      const after = act({ ...s, p: { ...s.p, hand: [real('disenchant', 'p', { iid: 'd' })] } }, { type: 'CAST_SPELL', iid: 'd', tgt: 'new-copy_enchantment' });
      expect([after.p.gy.map(c => c.id).sort(), size(after, 'savannah_lions')]).toEqual([['copy_enchantment', 'disenchant'], [3, 2]]);
    });
    it('as an Aura it goes on what its controller picks, and falls off as Copy Enchantment', () => {
      const s = cast(board(['savannah_lions', 'grizzly_bears'], ['hill_giant']), 'holy_strength', 'grizzly_bears');
      const asked = cast(s, 'copy_enchantment', 'new-holy_strength');
      expect([asked.pendingChoice.kind, options(asked).sort()]).toEqual(['copyHost', ['grizzly_bears', 'o-hill_giant', 'savannah_lions']]);
      const on = answer(asked, 'savannah_lions');
      expect([size(on, 'savannah_lions'), on.p.bf.filter(c => c.iid === 'new-copy_enchantment').length]).toEqual([[3, 3], 1]);
      const dead = act({ ...on, p: { ...on.p, hand: [real('terror', 'p', { iid: 't' })] } }, { type: 'CAST_SPELL', iid: 't', tgt: 'savannah_lions' });
      expect(dead.p.gy.map(c => c.name).sort()).toEqual(['Copy Enchantment', 'Savannah Lions', 'Terror']);
    });
    it('takes a creature as Control Magic, and gives it back', () => {
      const s = board(['grizzly_bears'], ['hill_giant']);
      const taken = cast({ ...s, active: 'p' }, 'control_magic', 'o-hill_giant');
      const stolen = answer(cast({ ...taken, o: { ...taken.o, bf: [real('craw_wurm', 'o')] } }, 'copy_enchantment', 'new-control_magic'), 'o-craw_wurm');
      expect(stolen.p.bf.map(c => c.id).sort()).toEqual(['control_magic', 'control_magic', 'craw_wurm', 'grizzly_bears', 'hill_giant']);
      const back = act({ ...stolen, p: { ...stolen.p, hand: [real('disenchant', 'p', { iid: 'd' })] } }, { type: 'CAST_SPELL', iid: 'd', tgt: 'new-copy_enchantment' });
      expect([back.o.bf.map(c => c.id), back.p.gy.map(c => c.id).sort()]).toEqual([['craw_wurm'], ['copy_enchantment', 'disenchant']]);
    });
    it('goes to the graveyard as an Aura that nothing fits, and stays as itself if it copies nothing', () => {
      const s = cast(board(['forest']), 'wild_growth', 'forest');
      const bare = { ...s, p: { ...s.p, bf: s.p.bf.map(c => (c.id === 'forest' ? { ...c, cantBeEnchanted: true } : c)) } };
      expect(cast(bare, 'copy_enchantment', 'new-wild_growth').p.gy.map(c => c.id)).toEqual(['copy_enchantment']);
      expect(find(cast(board([]), 'copy_enchantment'), 'new-copy_enchantment').name).toBe('Copy Enchantment');
    });
    it('asks anew for a color, and gains life as Illusions of Grandeur', () => {
      const s = cast(board([], [real('psychic_allergy', 'o', { chosenColor: 'R' })]), 'copy_enchantment', 'o-psychic_allergy');
      expect(options(s)).toEqual(['W', 'U', 'B', 'R', 'G']);
      const done = answer(s, 'G');
      expect(done.p.bf.map(c => [c.name, c.chosenColor])).toEqual([['Psychic Allergy', 'G']]);
      expect(cast(board([], ['illusions_of_grandeur_spectral']), 'copy_enchantment', 'o-illusions_of_grandeur_spectral').p.life).toBe(40);
    });
  });

  describe('Imprison', () => {
    const jail = () => cast(board([], ['craw_wurm']), 'imprison_spectral', 'o-craw_wurm');
    it('holds a creature until it leaves', () => {
      const s = jail();
      expect([s.o.bf, s.o.exile.map(c => c.id)]).toEqual([[], ['craw_wurm']]);
      const free = act({ ...s, p: { ...s.p, hand: [real('disenchant', 'p', { iid: 'd' })] } }, { type: 'CAST_SPELL', iid: 'd', tgt: 'new-imprison_spectral' });
      expect([free.o.bf.map(c => c.id), free.o.exile]).toEqual([['craw_wurm'], []]);
    });
    it('asks its controller first and then the other player, and goes if nobody pays', () => {
      const asked = upkeep(jail());
      expect(asked.pendingChoice).toMatchObject({ kind: 'ransom', controller: 'p' });
      const paid = answer({ ...asked, p: { ...asked.p, mana: { ...EMPTY, U: 2 } } }, 'PAY');
      expect([paid.pendingChoice, paid.p.mana.U, gone(paid, 'new-imprison_spectral')]).toEqual([null, 0, false]);
      const passed = answer(asked, 'NO');
      expect(passed.pendingChoice.controller).toBe('o');
      expect(answer(passed, 'NO').o.bf.map(c => c.id)).toEqual(['craw_wurm']);
    });
  });

  describe('Color Hack', () => {
    const hack = (s, tgt, place, to) => cast(s, 'color_hack', tgt, { hack: { place, to } });
    it('changes a landwalk, a protection, a cost, a land and the mana something makes', () => {
      const s = board(['bog_wraith', 'white_knight', 'drudge_skeletons', 'swamp', 'llanowar_elves', 'sea_serpent']);
      expect(find(hack(s, 'bog_wraith', 'walk:SWAMPWALK', 'Forest'), 'bog_wraith').keywords).toEqual(['FORESTWALK']);
      expect(find(hack(s, 'white_knight', 'word:B', 'R'), 'white_knight').protection).toEqual(['red']);
      expect(find(hack(s, 'drudge_skeletons', 'cost:0:B', 'G'), 'drudge_skeletons')).toMatchObject({ activated: { cost: 'G' }, text: expect.stringContaining('{G}: Regenerate') });
      const land = hack(s, 'swamp', 'type:Swamp', 'Plains');
      expect([landColors(find(land, 'swamp'), land), find(land, 'swamp').subtype]).toEqual([['W'], 'Basic Plains']);
      expect(find(hack(s, 'llanowar_elves', 'made:G', 'U'), 'llanowar_elves').activated.mana).toBe('U');
      expect(find(hack(s, 'sea_serpent', 'attackRequiresDefenderLand', 'Plains'), 'sea_serpent').text).toContain('controls a Plains');
    });
    it('changes one symbol only, never the mana cost or the color', () => {
      const ship = find(hack(board(['ghost_ship']), 'ghost_ship', 'cost:0:U', 'R'), 'ghost_ship');
      expect([ship.activated.cost, ship.cost, ship.color]).toEqual(['RUU', getCardById('ghost_ship').cost, 'U']);
    });
    it('works on a spell too, and ends when the card leaves', () => {
      const s = duelReducer(rich({ ...board([]), p: { ...board([]).p, hand: [real('bog_wraith'), real('color_hack')] } }), { type: 'CAST_SPELL', who: 'p', iid: 'bog_wraith' });
      const on = act(s, { type: 'CAST_SPELL', iid: 'color_hack', tgt: s.stack[0].id, hack: { place: 'walk:SWAMPWALK', to: 'Island' } });
      expect(find(on, 'bog_wraith').keywords).toEqual(['ISLANDWALK']);
      const back = act({ ...on, p: { ...on.p, hand: [real('unsummon')] } }, { type: 'CAST_SPELL', iid: 'unsummon', tgt: 'bog_wraith' });
      expect([back.p.hand[0].keywords, back.p.hand[0].text]).toEqual([getCardById('bog_wraith').keywords, getCardById('bog_wraith').text]);
    });
    it('finds only words that are there, on every card', () => {
      for (const card of ALL_CARDS) for (const { id, kind, from } of hackPlaces(card)) {
        const to = kind === 'land' ? (from === 'Island' ? 'Swamp' : 'Island') : from === 'U' ? 'B' : 'U';
        const now = hackWord(card, id, to);
        expect(now, `${card.id} ${id}`).not.toBeNull();
        expect([now.cost, now.color, now.name]).toEqual([card.cost, card.color, card.name]);
      }
      expect([hackWord(getCardById('bog_wraith'), 'walk:ISLANDWALK', 'Forest'), hackWord(getCardById('bog_wraith'), 'walk:SWAMPWALK', 'Swamp')]).toEqual([null, null]);
    });
  });

  it('Urza\'s Spectral Shift: a color for each mana', () => {
    let s = cast(board([]), 'urzas_spectral_shift', null, { xVal: 3 });
    const before = s.p.mana;
    expect(options(s)).toEqual(['W', 'U', 'B', 'R', 'G', 'C']);
    for (const id of ['R', 'G', 'C']) s = answer(s, id);
    expect([s.pendingChoice, s.p.mana.R - before.R, s.p.mana.G - before.G, s.p.mana.C - before.C]).toEqual([null, 1, 1, 1]);
  });

  it('Magic Marker: removes up to two counters, or adds up to two that are there', () => {
    const s = board([real('grizzly_bears', 'p', { counters: { P1P1: 1 } })], [real('hill_giant', 'o', { counters: { M1M1: 1 } })]);
    const mark = (tgt, kind, by) => cast(s, 'magic_marker', tgt, { mark: { kind, by } });
    expect(size(mark('grizzly_bears', 'P1P1', 2), 'grizzly_bears')).toEqual([5, 5]);
    expect(size(mark('grizzly_bears', 'P1P1', -2), 'grizzly_bears')).toEqual([2, 2]);
    expect(gone(mark('o-hill_giant', 'M1M1', 2), 'o-hill_giant')).toBe(true);
    expect(mark('grizzly_bears', 'M1M1', 2).p.bf[0].counters).toEqual({ P1P1: 1 });
  });
});

describe('Black cards', () => {
  const answer = (s, optionId) => settle(duelReducer(s, { type: 'RESOLVE_CHOICE', optionId }));
  const options = s => s.pendingChoice.options.map(o => o.id);
  const upkeep = (s, active = 'p') => settle(duelReducer({ ...s, active, phase: PHASE.UNTAP, turnState: { ...s.turnState } }, { type: 'ADVANCE_PHASE' }));
  const names = (s, who = 'p', zone = 'bf') => s[who][zone].map(c => c.id).sort();
  const pay = (s, iid, sacIid, more) => act(s, { type: 'ACTIVATE_ABILITY', iid, abilityId: getCardById(iid).activatedAbilities[0].id, sacIid, ...more });
  const buried = (p, ...ids) => { const s = board(p); return { ...s, p: { ...s.p, gy: ids.map(id => real(id)) } }; };

  it.each([
    ['fire_shade', null, s => size(s, 'fire_shade'), [2, 2]],
    ['imp_of_the_iron_hooves', 'air_elemental', s => find(s, 'air_elemental').eotBuffs[0]?.keywords, ['TRAMPLE']],
    ['imp_of_the_iron_hooves', 'hill_giant', s => find(s, 'hill_giant').eotBuffs, []],
    ['pastoral_faucoun', 'hill_giant', s => find(s, 'hill_giant').eotBuffs[0]?.keywords, ['PLAINSWALK']],
    ['rous_eel', null, s => size(s, 'rous_eel'), [2, 3]],
    ['horned_devil', null, s => size(s, 'horned_devil'), [4, 3]],
  ])('%s: its ability, on %s', (id, target, look, expected) => {
    expect(look(use(board([id, ...(target ? [target] : [])]), id, target))).toEqual(expected);
  });

  it.each([
    ['nightfall', null, s => [size(s, 'scathe_zombies'), size(s, 'o-black_knight'), size(s, 'grizzly_bears')], [[4, 4], [4, 4], [2, 2]]],
    ['satans_reward', null, s => [names(s), names(s, 'o'), s.p.life, s.o.life], [[], [], 22, 21]],
    ['deathshriek', null, s => [names(s), names(s, 'o'), s.p.life], [[], [], 23]],
    ['groaning_demon', null, s => [size(s, 'grizzly_bears'), size(s, 'new-groaning_demon')], [[1, 1], [4, 4]]],
    ['starvation', null, s => [names(s), size(s, 'o-black_knight')], [['starvation'], [1, 1]]],
  ])('%s: what it does to every creature', (id, target, look, expected) => {
    expect(look(cast(board(['grizzly_bears', 'scathe_zombies'], ['black_knight']), id, target))).toEqual(expected);
  });

  it('Shadow: comes back once two other creature cards lie above it', () => {
    const s = buried(['grizzly_bears'], 'shadow', 'hill_giant', 'terror');
    expect(names(cast(s, 'satans_reward'))).toEqual(['shadow']);
    const below = buried(['grizzly_bears'], 'hill_giant', 'shadow');
    expect(names(cast(below, 'satans_reward'))).toEqual([]);
  });

  it('Slimeballs and Pteryx: a counter in each of their controller\'s upkeeps', () => {
    const s = upkeep(cast(board(['forest', 'pteryx']), 'slimeballs'));
    expect([size(s, 'new-slimeballs'), size(s, 'pteryx')]).toEqual([[3, 3], [9, 1]]);
    const next = upkeep({ ...s, p: { ...s.p, bf: s.p.bf.filter(c => c.id !== 'forest') } });
    expect([size(next, 'new-slimeballs'), names(next)]).toEqual([[3, 3], ['slimeballs']]);
  });

  it('Vampire Bat grows after a fight, and Medusa turns whoever fights her to stone', () => {
    const fight = (mine, theirs) => {
      let s = until(board([mine], [theirs], { active: 'p', phase: PHASE.MAIN_1 }), PHASE.COMBAT_ATTACKERS);
      s = until(duelReducer(s, { type: 'DECLARE_ATTACKER', iid: mine }), PHASE.COMBAT_BLOCKERS);
      return until(duelReducer(s, { type: 'DECLARE_BLOCKER', blId: `o-${theirs}`, attId: mine }), PHASE.MAIN_2);
    };
    expect(size(fight('vampire_bat', 'scryb_sprites'), 'vampire_bat')).toEqual([2, 4]);
    const stoned = fight('medusa', 'grizzly_bears');
    const foes = until({ ...stoned, phase: PHASE.CLEANUP }, PHASE.COMBAT_ATTACKERS);
    expect([foes.active, duelReducer(foes, { type: 'DECLARE_ATTACKER', iid: 'o-grizzly_bears' }).attackers]).toEqual(['o', []]);
  });

  it('Vile Incantation: costs and burns by the toughness of what was sacrificed', () => {
    const s = board(['vile_incantation', 'hill_giant', 'craw_wurm'], ['grizzly_bears', 'craw_wurm']);
    const burnt = pay({ ...s, p: { ...s.p, mana: RICH } }, 'vile_incantation', 'hill_giant');
    expect([names(burnt), names(burnt, 'o'), burnt.p.life, burnt.o.life]).toEqual([['craw_wurm', 'vile_incantation'], ['craw_wurm'], 17, 17]);
    const poor = mana => settle(duelReducer({ ...s, p: { ...s.p, mana: { ...EMPTY, B: mana } } }, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'vile_incantation', abilityId: 'vile_incantation_burn', sacIid: 'hill_giant' })).o.life;
    expect([poor(4), poor(5)]).toEqual([20, 17]);
  });

  it('Graveyard Vulture and Soul Sucker: what they feed on', () => {
    const vulture = buried(['graveyard_vulture'], 'terror', 'hill_giant');
    expect(size(pay(vulture, 'graveyard_vulture', 'terror'), 'graveyard_vulture')).toEqual([2, 2]);
    const fed = pay(vulture, 'graveyard_vulture', 'hill_giant');
    expect([size(fed, 'graveyard_vulture'), names(fed, 'p', 'gy'), names(fed, 'p', 'exile')]).toEqual([[3, 3], ['terror'], ['hill_giant']]);
    const sucker = board(['soul_sucker', 'grizzly_bears', 'scathe_zombies']);
    expect(find(pay(sucker, 'soul_sucker', 'scathe_zombies'), 'soul_sucker').regenerating).toBeFalsy();
    expect(find(pay(sucker, 'soul_sucker', 'grizzly_bears'), 'soul_sucker').regenerating).toBe(true);
  });

  it('Cremation: as much blue mana as the exiled creature has printed toughness, or three', () => {
    const made = id => { const s = cast(buried([], id), 'cremation', null, { additionalCostIid: id }); return [s.p.mana.U - RICH.U, names(s, 'p', 'exile')]; };
    expect([made('craw_wurm'), made('nightmare')]).toEqual([[4, ['craw_wurm']], [3, ['nightmare']]]);
  });

  it('Injury: taps the creature, which shrinks each time it untaps', () => {
    const s = cast(board([], ['hill_giant']), 'injury', 'o-hill_giant');
    expect([find(s, 'o-hill_giant').tapped, size(s, 'o-hill_giant')]).toEqual([true, [3, 3]]);
    const next = until({ ...s, phase: PHASE.CLEANUP }, PHASE.UPKEEP);
    expect([next.active, size(next, 'o-hill_giant')]).toEqual(['o', [2, 2]]);
  });

  it('Hand of Anubis: back to its owner\'s hand instead of dying, this turn', () => {
    const s = cast(cast(board([], ['hill_giant']), 'hand_of_anubis', 'o-hill_giant'), 'lightning_bolt', 'o-hill_giant');
    expect([names(s, 'o'), names(s, 'o', 'gy'), s.o.hand.some(c => c.id === 'hill_giant')]).toEqual([[], [], true]);
  });

  it('Waterfall: {U}{U} and nothing else', () => {
    const s = cast(board(['forest']), 'waterfall', 'forest');
    expect(landColors(find(s, 'forest'), s)).toEqual(['U']);
    expect(duelReducer({ ...s, p: { ...s.p, mana: EMPTY } }, { type: 'TAP_LAND', who: 'p', iid: 'forest', mana: 'G' }).p.mana).toEqual({ ...EMPTY, U: 2 });
  });

  it('Deadly Inflation: {G}{G} more for each green mana symbol, for the opponent only', () => {
    const s = board(['deadly_inflation']);
    const cost = (id, who) => applyCostTax(getCardById(id).cost, real(id, who), s);
    expect([cost('craw_wurm', 'o'), cost('craw_wurm', 'p'), cost('hill_giant', 'o')]).toEqual(['4GGGGGG', '4GG', '3R']);
  });

  it('Floating Skull: mana for damage, if its controller wants it', () => {
    const hit = cast(board(['floating_skull']), 'lightning_bolt', 'floating_skull');
    expect(options(hit)).toEqual(['YES', 'NO']);
    expect(['YES', 'NO'].map(id => answer({ ...hit, p: { ...hit.p, mana: EMPTY } }, id).p.mana.U)).toEqual([3, 0]);
  });

  it('Lunacy: four sizes for black creatures, in turns', () => {
    let s = cast(board(['royal_assassin', 'scathe_zombies', 'grizzly_bears']), 'lunacy');
    expect(names(s)).toEqual(['grizzly_bears', 'lunacy', 'scathe_zombies']);
    const seen = [1, 2, 3, 4].map(() => { s = upkeep(s); return size(s, 'scathe_zombies'); });
    expect(seen).toEqual([[3, 3], [5, 4], [3, 3], [1, 1]]);
    expect(size(s, 'grizzly_bears')).toEqual([2, 2]);
  });

  it('Lesser Black Demon: a creature, or 5 damage', () => {
    const s = upkeep(board(['lesser_black_demon', 'grizzly_bears']));
    expect(options(s)).toEqual(['lesser_black_demon', 'grizzly_bears', 'NONE']);
    expect([names(answer(s, 'grizzly_bears')), answer(s, 'NONE').p.life]).toEqual([['lesser_black_demon'], 15]);
  });

  it('Black Widow: counters instead of damage', () => {
    const s = cast(board(['black_widow']), 'lightning_bolt', 'black_widow');
    expect([size(s, 'black_widow'), find(s, 'black_widow').damage]).toEqual([[5, 5], 0]);
  });

  it('White Doom: 1 life for each white permanent, and permanents for life', () => {
    const s = upkeep(board(['white_doom'], ['savannah_lions', 'crusade', 'forest']), 'o');
    expect([s.o.life, s.pendingChoice.controller, options(s)]).toEqual([18, 'o', ['o-savannah_lions', 'o-crusade', 'o-forest', 'NONE']]);
    const paid = answer(answer(s, 'o-forest'), 'NONE');
    expect([paid.o.life, names(paid, 'o'), paid.pendingChoice ?? null]).toEqual([19, ['crusade', 'savannah_lions'], null]);
  });
});

describe('Black cards with rules of their own', () => {
  const names = (s, who = 'p', zone = 'bf') => s[who][zone].map(c => c.id ?? c.tokenId).sort();
  const pick = (s, iid) => settle(duelReducer(s, { type: 'RESOLVE_DAMAGE_SHIELD_CHOICE', iid }));
  const fight = (s, attacker, blocker) => {
    let ns = until({ ...s, active: 'p', phase: PHASE.MAIN_1 }, PHASE.COMBAT_ATTACKERS);
    ns = until(duelReducer(ns, { type: 'DECLARE_ATTACKER', iid: attacker }), PHASE.COMBAT_BLOCKERS);
    return until(duelReducer(ns, { type: 'DECLARE_BLOCKER', blId: blocker, attId: attacker }), PHASE.COMBAT_AFTER_BLOCKERS);
  };

  it('Martyr takes what one source deals to one other creature, once', () => {
    const met = fight(board(['martyr', 'grizzly_bears'], ['hill_giant']), 'grizzly_bears', 'o-hill_giant');
    const s = until(pick(use(met, 'martyr', 'grizzly_bears'), 'o-hill_giant'), PHASE.MAIN_2);
    expect([names(s), find(s, 'grizzly_bears').damage]).toEqual([['grizzly_bears'], 0]);
    const shielded = pick(use(board(['martyr', 'grizzly_bears'], ['prodigal_sorcerer']), 'martyr', 'grizzly_bears'), 'o-prodigal_sorcerer');
    const bolted = cast(shielded, 'lightning_bolt', 'grizzly_bears');
    expect([names(bolted), find(bolted, 'martyr').damage]).toEqual([['martyr'], 0]);
  });

  it('Wall of Death: 1 less, and 1 to its target, each time it is used', () => {
    const waiting = use(board(['wall_of_death'], ['llanowar_elves']), 'wall_of_death', 'o-llanowar_elves');
    const s = cast(use(waiting, 'wall_of_death', 'o'), 'lightning_bolt', 'wall_of_death');
    expect([find(s, 'wall_of_death').damage, names(s, 'o'), s.o.life]).toEqual([2, [], 20]);
    expect(names(cast(s, 'lightning_bolt', 'wall_of_death'))).toEqual([]);
  });

  it('Avenger: only whoever killed, in a fight, with an ability or with a spell', () => {
    const o = ['royal_assassin', 'grizzly_bears'];
    const calm = board(['avenger'], o);
    expect(use(calm, 'avenger', 'o').o.life).toBe(20);
    const shot = settle(duelReducer({ ...board(['avenger', real('craw_wurm', 'p', { tapped: true })], o), active: 'o' }, { type: 'ACTIVATE_ABILITY', who: 'o', iid: 'o-royal_assassin', tgt: 'craw_wurm' }));
    expect(names(shot, 'p', 'gy')).toEqual(['craw_wurm']);
    expect([names(use(shot, 'avenger', 'o-royal_assassin'), 'o'), use(shot, 'avenger', 'o').o.life, find(use(shot, 'avenger', 'o-grizzly_bears'), 'o-grizzly_bears').damage]).toEqual([['grizzly_bears'], 18, 0]);
    const mine = cast(calm, 'lightning_bolt', 'o-grizzly_bears');
    expect([use(mine, 'avenger', 'p').p.life, use(mine, 'avenger', 'o').o.life]).toEqual([18, 20]);
    const met = until(fight(board(['avenger', 'grizzly_bears'], ['hill_giant']), 'grizzly_bears', 'o-hill_giant'), PHASE.MAIN_2);
    expect(find(use(met, 'avenger', 'o-hill_giant'), 'o-hill_giant') ?? null).toBe(null);
  });

  it('Ophion: a Zombie instead of dying, and the card in the graveyard once the Zombie dies', () => {
    const s = cast(use(board(['ophion', 'grizzly_bears']), 'ophion', 'grizzly_bears'), 'lightning_bolt', 'grizzly_bears');
    expect([names(s), names(s, 'p', 'exile'), names(s, 'p', 'gy')]).toEqual([['ophion', 'ophion_zombie'], ['grizzly_bears'], ['lightning_bolt']]);
    const zombie = s.p.bf.find(c => c.isToken);
    const dead = cast(s, 'lightning_bolt', zombie.iid);
    expect([names(dead, 'p', 'exile'), names(dead, 'p', 'gy')]).toEqual([[], ['grizzly_bears', 'lightning_bolt', 'lightning_bolt']]);
    expect(names(cast(s, 'swords_to_plowshares', zombie.iid), 'p', 'exile')).toEqual(['grizzly_bears']);
  });
});

describe('Red cards', () => {
  const names = (s, who = 'p', zone = 'bf') => s[who][zone].map(c => c.id).sort();
  const answer = (s, optionId) => settle(duelReducer(s, { type: 'RESOLVE_CHOICE', optionId }));
  const upkeep = (s, active = 'p') => settle(duelReducer({ ...s, active, phase: PHASE.UNTAP, turnState: { ...s.turnState } }, { type: 'ADVANCE_PHASE' }));
  const fight = (s, attacker, blocker) => {
    const ns = until(duelReducer(until({ ...s, active: 'p', phase: PHASE.MAIN_1 }, PHASE.COMBAT_ATTACKERS), { type: 'DECLARE_ATTACKER', iid: attacker }), PHASE.COMBAT_BLOCKERS);
    return until(blocker ? duelReducer(ns, { type: 'DECLARE_BLOCKER', blId: blocker, attId: attacker }) : ns, PHASE.MAIN_2);
  };

  it.each([
    ['dragon_pup', null, s => size(use(use(s, 'dragon_pup'), 'dragon_pup'), 'dragon_pup'), [3, 1]],
    ['koskite_wyvern', null, s => size(s, 'koskite_wyvern'), [6, 4]],
    ['dusk_gargoyle', null, s => size(s, 'dusk_gargoyle'), [2, 3]],
    ['avatvian_warlord', 'black_knight', s => find(s, 'black_knight').eotBuffs[0]?.keywords, ['FIRST_STRIKE']],
    ['avatvian_warlord', 'hill_giant', s => find(s, 'hill_giant').eotBuffs, []],
    ['avatvian_fakir', 'grizzly_bears', s => size(use(use(s, 'grizzly_bears'), 'grizzly_bears'), 'grizzly_bears'), [4, 2]],
    ['efreet', 'air_elemental', s => [find(s, 'air_elemental').damage, canBlockDuel({ ...find(s, 'efreet'), tapped: false }, find(s, 'air_elemental'), [], s)], [1, true]],
    ['efreet', 'hill_giant', s => find(s, 'hill_giant').damage, 0],
  ])('%s: its ability, on %s', (id, target, look, expected) => {
    expect(look(use(board([id, ...(target ? [target] : [])]), id, target))).toEqual(expected);
  });

  it.each([
    ['dead_orc_swordsman', s => [size(s, 'hill_giant'), size(s, 'new-dead_orc_swordsman')], [[4, 4], [1, 1]]],
    ['gahchgah_one_eye', s => [size(s, 'o-bog_orcs'), size(s, 'new-gahchgah_one_eye')], [[3, 3], [3, 3]]],
    ['spirit_of_excalibur', s => [size(s, 'o-white_knight'), size(s, 'hill_giant')], [[3, 3], [3, 3]]],
    ['incessant_tomtoms', s => [size(s, 'o-white_knight'), size(s, 'savannah_lions')], [[1, 1], [2, 1]]],
    ['horns_of_jericho', s => [names(s), names(s, 'o')], [['hill_giant', 'savannah_lions'], ['bog_orcs', 'white_knight']]],
    ['spontaneous_combustion_spectral', s => [names(s), names(s, 'o')], [[], ['wall_of_stone']]],
  ])('%s: what it does to every creature', (id, look, expected) => {
    expect(look(cast(board(['hill_giant', 'savannah_lions'], ['bog_orcs', 'white_knight', 'wall_of_stone']), id))).toEqual(expected);
  });

  it('Goblin Foresters: a Forest for two mana of the colors asked for', () => {
    const s = act(board(['goblin_foresters', 'forest', 'mountain']), { type: 'ACTIVATE_ABILITY', iid: 'goblin_foresters', abilityId: 'goblin_foresters_mana', sacIid: 'forest', chosenColor: 'BR' });
    expect([names(s), s.p.mana.B, s.p.mana.R]).toEqual([['goblin_foresters', 'mountain'], 10, 10]);
  });

  it('Killer Bee: dies at the end of a combat that it attacked in', () => {
    const s = fight(board(['killer_bee']), 'killer_bee');
    expect([s.o.life, names(s, 'p', 'gy')]).toEqual([15, ['killer_bee']]);
  });

  it('Thorgar and the Mossy Rolling Stone take a Wall down with them', () => {
    expect(names(fight(board(['thorgar_the_huge'], ['wall_of_stone']), 'thorgar_the_huge', 'o-wall_of_stone'), 'o', 'gy')).toEqual(['wall_of_stone']);
  });

  it('Bog Orcs: the land is a Swamp until the upkeep of whoever used them', () => {
    const s = use(board(['bog_orcs'], ['forest']), 'bog_orcs', 'o-forest');
    const makes = ns => landColors(find(ns, 'o-forest'), ns);
    expect([makes(s), makes(upkeep(s, 'o')), makes(upkeep(s))]).toEqual([['B'], ['B'], ['G']]);
  });

  it('Air Turbulence: 2 damage and no more flying, for one that flies', () => {
    const s = cast(board([], ['air_elemental', 'hill_giant']), 'air_turbulence', 'o-air_elemental');
    expect([find(s, 'o-air_elemental').damage, canBlockDuel(find(s, 'o-hill_giant'), find(s, 'o-air_elemental'), [], s)]).toEqual([2, true]);
    expect(names(cast(s, 'air_turbulence', 'o-hill_giant'), 'p', 'gy')).toEqual(['air_turbulence']);
  });

  it('Incessant Tomtoms: white spells cost their controller\'s opponents {1}{W} more', () => {
    const s = board(['incessant_tomtoms']);
    const price = (id, who) => applyCostTax(getCardById(id).cost, real(id, who), s);
    expect([price('savannah_lions', 'o'), price('serra_angel', 'o'), price('hill_giant', 'o'), price('savannah_lions', 'p')]).toEqual(['WW1', '4WWW', '3R', 'W']);
  });

  it('Blight: goes on to a land of the same type and player, as long as there is one', () => {
    const s = cast(board(['swamp', 'forest'], [real('swamp', 'o', { iid: 's1' }), real('swamp', 'o', { iid: 's2' }), 'mountain']), 'blight_spectral', 's1');
    const tap = (ns, iid) => settle(duelReducer(ns, { type: 'TAP_LAND', who: 'o', iid }));
    const one = tap(s, 's1');
    expect([names(one, 'o'), find(one, 'new-blight_spectral').enchantedLandIid]).toEqual([['mountain', 'swamp'], 's2']);
    expect([names(tap(one, 's2'), 'o'), names(tap(one, 's2'), 'p', 'gy')]).toEqual([['mountain'], ['blight_spectral']]);
  });

  it('Lesser Red Demon: a land or 5 damage', () => {
    const asked = upkeep(board(['lesser_red_demon', 'mountain', 'grizzly_bears']));
    expect(asked.pendingChoice.options.map(o => o.id)).toEqual(['mountain', 'NONE']);
    expect([names(answer(asked, 'mountain')), answer(asked, 'NONE').p.life]).toEqual([['grizzly_bears', 'lesser_red_demon'], 15]);
  });

  it('Prometheus: the top card stays or goes to the graveyard', () => {
    const s = board(['prometheus']);
    const asked = use({ ...s, o: { ...s.o, lib: [real('craw_wurm', 'o'), real('forest', 'o')] } }, 'prometheus', 'o');
    expect([names(answer(asked, 'BURY'), 'o', 'gy'), names(answer(asked, 'KEEP'), 'o', 'lib')]).toEqual([['craw_wurm'], ['craw_wurm', 'forest']]);
  });

  it('Stream of Destruction: costs {1} for each artifact, and destroys them all', () => {
    const s = board(['ornithopter'], ['sol_ring', 'grizzly_bears']);
    const paid = cast(s, 'stream_of_destruction', null, { xVal: 0 });
    expect([names(paid), names(paid, 'o'), Object.values(paid.p.mana).reduce((a, b) => a + b, 0)]).toEqual([[], ['grizzly_bears'], 49]);
  });
});

describe('Red cards with rules of their own', () => {
  const held = (s, id, mana) => ({ ...s, p: { ...s.p, hand: [real(id)], mana: { ...EMPTY, ...mana } } });
  const paid = (s, id, tgt, mana, more) => settle(duelReducer(held(s, id, mana), { type: 'CAST_SPELL', who: 'p', iid: id, tgt, ...more }));
  const wounds = (s, ...ids) => ids.map(id => find(s, id)?.damage ?? 'gone');

  it('Fireblast and Prismatic Blast: only some mana pays for X', () => {
    const life = (id, xVal, mana) => paid(board([]), id, 'o', mana, { xVal }).o.life;
    expect([life('fireblast_spectral', 4, { R: 3, G: 2 }), life('fireblast_spectral', 4, { R: 3, G: 1, U: 5 })]).toEqual([16, 20]);
    // {R} doesn't count, so three red mana are fine. A third blue one isn't.
    expect([life('prismatic_blast', 5, { R: 3, U: 2, C: 1 }), life('prismatic_blast', 5, { R: 3, U: 5 })]).toEqual([15, 20]);
  });

  it('Fireblast: no regeneration', () => {
    const s = board([], [real('drudge_skeletons', 'o', { regenerating: true })]);
    expect(find(paid(s, 'fireblast_spectral', 'o-drudge_skeletons', { R: 2 }, { xVal: 1 }), 'o-drudge_skeletons')).toBeUndefined();
  });

  it('Shock Wave: one mana of each kind for X, and it hits everybody', () => {
    const s = paid(board(['hill_giant'], ['craw_wurm']), 'shock_wave', null, { R: 2, G: 1 }, { xVal: 2 });
    expect([s.p.life, s.o.life, ...wounds(s, 'hill_giant', 'o-craw_wurm')]).toEqual([18, 18, 2, 2]);
    expect(paid(board([]), 'shock_wave', null, { R: 5 }, { xVal: 2 }).o.life).toBe(20);
  });

  it('Plasma Balls: one, two or three targets, by the kicker', () => {
    const s = board([], ['hill_giant', 'craw_wurm']);
    const hit = (mana, more) => { const after = paid(s, 'plasma_balls', 'o-craw_wurm', mana, more); return [after.o.life, ...wounds(after, 'o-hill_giant', 'o-craw_wurm')]; };
    expect(hit({ R: 3 })).toEqual([20, 0, 3]);
    expect(hit({ R: 3, B: 1 }, { kicked: 'B', moreTgts: ['o'] })).toEqual([18, 0, 2]);
    expect(hit({ R: 3, G: 1 }, { kicked: 'G', moreTgts: ['o', 'o-hill_giant'] })).toEqual([19, 1, 1]);
    // Not without the mana, or with the wrong number of targets.
    expect([hit({ R: 4 }, { kicked: 'B', moreTgts: ['o'] }), hit({ R: 3, B: 1 }, { kicked: 'B' })]).toEqual([[20, 0, 0], [20, 0, 0]]);
  });

  it('Grenade: 3, 1 and 1, also when one of them is gone', () => {
    const s = board([], ['craw_wurm', 'hill_giant']);
    const thrown = duelReducer(held(s, 'grenade', { R: 3 }), { type: 'CAST_SPELL', who: 'p', iid: 'grenade', tgt: 'o-craw_wurm', moreTgts: ['o', 'o-hill_giant'] });
    const [all, two] = [thrown, { ...thrown, o: { ...thrown.o, bf: thrown.o.bf.slice(1) } }].map(settle);
    expect([all.o.life, ...wounds(all, 'o-craw_wurm', 'o-hill_giant')]).toEqual([19, 3, 1]);
    expect([two.o.life, ...wounds(two, 'o-craw_wurm', 'o-hill_giant')]).toEqual([19, 'gone', 1]);
  });

  it('Orcish Flamethrower: X to two of them, and X+2 to its caster', () => {
    const s = paid(board([], ['craw_wurm']), 'orcish_flamethrower', 'o-craw_wurm', { R: 4 }, { xVal: 3, moreTgts: ['o'] });
    expect([s.p.life, s.o.life, ...wounds(s, 'o-craw_wurm')]).toEqual([15, 17, 3]);
    // All of it is dealt at once, so nobody wins.
    const low = board([], ['craw_wurm']);
    expect(paid({ ...low, p: { ...low.p, life: 5 }, o: { ...low.o, life: 3 } }, 'orcish_flamethrower', 'o', { R: 4 }, { xVal: 3, moreTgts: ['o-craw_wurm'] }).over).toMatchObject({ winner: null });
  });

  describe('Energy Boost', () => {
    it('adds the caster\'s red creatures to the next damage of a creature, once', () => {
      let s = cast(board(['hill_giant', 'goblin_foresters', 'grizzly_bears'], [], { phase: PHASE.MAIN_1 }), 'energy_boost', 'hill_giant');
      const attack = from => until(duelReducer({ ...from, phase: PHASE.COMBAT_ATTACKERS }, { type: 'DECLARE_ATTACKER', iid: 'hill_giant' }), PHASE.COMBAT_END);
      s = attack(s);
      expect([s.o.life, s.turnState.boosts]).toEqual([15, []]);
    });

    it('works on a spell, for everyone it hits', () => {
      let s = held(board(['hill_giant'], ['craw_wurm']), 'shock_wave', { R: 2 });
      s = duelReducer(s, { type: 'CAST_SPELL', who: 'p', iid: 'shock_wave', xVal: 1, tgt: null });
      s = { ...s, p: { ...s.p, hand: [real('energy_boost')], mana: { ...EMPTY, R: 1 } } };
      s = settle(duelReducer(s, { type: 'CAST_SPELL', who: 'p', iid: 'energy_boost', tgt: s.stack[0].id }));
      expect([s.p.life, s.o.life, ...wounds(s, 'hill_giant', 'o-craw_wurm')]).toEqual([18, 18, 2, 2]);
    });

    it('only for what is red', () => expect(cast(board(['grizzly_bears', 'hill_giant']), 'energy_boost', 'grizzly_bears').turnState.boosts).toBeUndefined());
  });

  it('Keldon Walker: the landwalk of the land it taps, and it blocks the ones with a landwalk', () => {
    const s = board(['keldon_walker', 'forest'], ['forest', 'grizzly_bears', 'bog_wraith', 'swamp']);
    const walking = duelReducer(s, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'keldon_walker', abilityId: 'keldon_walker_walk', sacIid: 'forest' });
    const blocks = from => canBlockDuel(find(from, 'o-grizzly_bears'), find(from, 'keldon_walker'), from.o.bf, from);
    expect([blocks(s), blocks(settle(walking)), find(walking, 'forest').tapped, walking.p.mana.G]).toEqual([true, false, true, 0]);
    const swampy = board(['keldon_walker', 'hill_giant', 'swamp'], ['bog_wraith']);
    expect(['keldon_walker', 'hill_giant'].map(id => canBlockDuel(find(swampy, id), find(swampy, 'o-bog_wraith'), swampy.p.bf, swampy))).toEqual([true, false]);
  });

  it('Mana Beetle: {B}{B}{R} from the graveyard, once', () => {
    const s = { ...board([]), p: { ...board([]).p, gy: [real('mana_beetle')] } };
    const after = duelReducer(s, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'mana_beetle' });
    expect([after.p.mana.B, after.p.mana.R, after.p.gy.length, after.p.exile.length, after.stack.length]).toEqual([2, 1, 0, 1, 0]);
  });

  it('Starburst: saves a creature, and half of the damage goes to every creature', () => {
    let s = board(['craw_wurm', 'grizzly_bears'], ['llanowar_elves', 'hill_giant']);
    s = { ...s, stack: [{ id: 'x', card: real('fireball', 'o'), caster: 'o', targets: ['craw_wurm'], xVal: 5 }], p: { ...s.p, hand: [real('starburst')], mana: RICH } };
    s = duelReducer(duelReducer(s, { type: 'CAST_SPELL', who: 'p', iid: 'starburst', tgt: 'craw_wurm' }), { type: 'RESOLVE_STACK' });
    expect(s.pendingDamageShieldChoice.pool.map(c => c.iid)).toEqual(['o-fireball']);
    s = settle(duelReducer(s, { type: 'RESOLVE_DAMAGE_SHIELD_CHOICE', iid: 'o-fireball' }));
    expect(wounds(s, 'craw_wurm', 'grizzly_bears', 'o-llanowar_elves', 'o-hill_giant')).toEqual([2, 'gone', 'gone', 2]);
  });
});

describe('Green cards', () => {
  const answer = (s, id) => settle(duelReducer({ ...s, [s.pendingChoice.controller]: { ...s[s.pendingChoice.controller], mana: RICH } }, { type: 'RESOLVE_CHOICE', optionId: id }));

  it('the sizes that others give: Archdruid, King of the Jungle, Mother Nature, Highland Eagle, Hanging Vines', () => {
    const sizes = (cardsThere, ...ids) => { const s = board(cardsThere, ['air_elemental', 'grizzly_bears']); return ids.map(id => size(s, id)); };
    expect(sizes(['archdruid', 'ley_druid', 'grizzly_bears'], 'archdruid', 'ley_druid', 'grizzly_bears')).toEqual([[2, 2], [2, 2], [2, 2]]);
    // Itself a green Cat, and nobody else's side matters.
    expect(sizes(['king_of_the_jungle', 'hill_giant'], 'king_of_the_jungle', 'o-grizzly_bears', 'hill_giant')).toEqual([[3, 3], [3, 3], [3, 3]]);
    expect(sizes(['mother_nature'], 'mother_nature', 'o-grizzly_bears')).toEqual([[0, 9], [3, 3]]);
    expect(sizes(['highland_eagle', 'mountain', 'badlands', 'plains'], 'highland_eagle')).toEqual([[2, 1]]);
    expect(sizes(['hanging_vines', 'grizzly_bears'], 'o-air_elemental', 'grizzly_bears')).toEqual([[2, 4], [2, 2]]);
  });

  it.each([
    ['snapping_turtle', undefined, s => size(s, 'snapping_turtle'), [0, 10]],
    ['caterpillar', undefined, s => [find(s, 'caterpillar').name, find(s, 'caterpillar').color, ...size(s, 'caterpillar')], ['Moth', 'W', 2, 2]],
    ['hestian_quickling', 'hill_giant', s => find(s, 'hill_giant').regenerating, true],
    ['hestian_quickling', 'grizzly_bears', s => Boolean(find(s, 'grizzly_bears').regenerating), false],
    ['archdruid', 'o-forest', s => find(s, 'o-forest').tapped, true],
    ['heavy_crossbowman', 'o', s => s.o.life, 18, 'crossbow_2'],
  ])('%s, used on %s', (id, tgt, result, expected, abilityId) => {
    expect(result(use(board([id, 'hill_giant', 'grizzly_bears'], ['forest']), id, tgt, abilityId))).toEqual(expected);
  });

  it('Pax Oliphant attacks for {W}, from the pool or from a land', () => {
    const attack = (lands, mana) => {
      const s = board(['pax_oliphant', ...lands], [], { phase: PHASE.COMBAT_ATTACKERS });
      const after = duelReducer({ ...s, p: { ...s.p, mana: { ...EMPTY, ...mana } } }, { type: 'DECLARE_ATTACKER', iid: 'pax_oliphant' });
      return [after.attackers.length, after.p.bf.filter(c => c.tapped && c.id !== 'pax_oliphant').map(c => c.id), after.p.mana.W];
    };
    expect([attack(['forest', 'plains']), attack(['plains'], { W: 1 }), attack(['forest'])]).toEqual([[1, ['plains'], 0], [1, [], 0], [0, [], 0]]);
  });

  it('High Quickling: only Walls can block', () => {
    const s = use(board(['high_quickling', 'savannah_lions'], ['grizzly_bears', 'wall_of_stone']), 'high_quickling', 'savannah_lions');
    expect(['o-grizzly_bears', 'o-wall_of_stone'].map(id => canBlockDuel(find(s, id), find(s, 'savannah_lions'), s.o.bf, s))).toEqual([false, true]);
  });

  it('Elvish Aura: protection from black for its controller\'s creatures that aren\'t black', () => {
    const s = board(['elvish_aura', 'grizzly_bears', 'scathe_zombies'], ['scathe_zombies']);
    expect(['grizzly_bears', 'scathe_zombies'].map(id => canBlockDuel(find(s, 'o-scathe_zombies'), find(s, id), s.o.bf, s))).toEqual([false, true]);
  });

  it('Tempest: the Auras go first, and then whatever still flies is hit', () => {
    const s = cast(cast(board(['grizzly_bears'], ['scryb_sprites', 'air_elemental']), 'flight', 'grizzly_bears'), 'tempest');
    expect([s.p.bf.map(c => c.id), find(s, 'grizzly_bears').damage, s.o.bf.map(c => [c.id, c.damage])]).toEqual([['grizzly_bears'], 0, [['air_elemental', 1]]]);
  });

  it('El Timtor\'s Charm: four changes, for whoever controls it', () => {
    let s = cast(board([], ['hill_giant']), 'el_timtors_charm', 'o-hill_giant');
    for (const color of ['u', 'r', 'r', 'w', 'b', 'b']) s = use(s, 'new-el_timtors_charm', undefined, `charm_${color}`);
    expect(size(s, 'o-hill_giant')).toEqual([4, 2]);
    expect(find(until(s, PHASE.CLEANUP), 'o-hill_giant')).toBeTruthy();
    s = use(use(s, 'new-el_timtors_charm', undefined, 'charm_b'), 'new-el_timtors_charm', undefined, 'charm_b');
    expect([s.o.bf, s.p.bf]).toEqual([[], []]);
  });

  it('Spectral Growth: any color, next to what the land makes', () => {
    const s = cast(board(['forest']), 'spectral_growth', 'forest');
    expect(landColors(find(s, 'forest'), s)).toEqual(['G', 'W', 'U', 'B', 'R']);
  });

  it('Wild Joker: a green copy of a spell', () => {
    let s = { ...board(['wild_joker']), stack: [{ id: 'x', card: real('fireball', 'o'), caster: 'o', targets: ['p'], xVal: 3 }] };
    s = duelReducer(s, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'wild_joker', abilityId: 'wild_joker_copy', tgt: 'x' });
    s = duelReducer(s, { type: 'RESOLVE_STACK', copyTgt: 'o' });
    expect([s.p.bf, s.stack[1].card.color]).toEqual([[], 'G']);
    expect([settle(s).p.life, settle(s).o.life]).toEqual([17, 17]);
  });

  it('Atlas: a second land each turn', () => {
    const plays = bf => ['forest', 'plains', 'swamp'].reduce((s, iid) => duelReducer(s, { type: 'PLAY_LAND', who: 'p', iid }), { ...board(bf), p: { ...board(bf).p, hand: ['forest', 'plains', 'swamp'].map(id => real(id)) } }).landsPlayed;
    expect([plays(['atlas']), plays([])]).toEqual([2, 1]);
  });

  it('Tinkerer and Old Man Willow ask for mana', () => {
    const lib = [real('forest'), real('swamp')];
    const s = board(['tinkerer', 'old_man_willow'], [], { active: 'o' });
    const asked = cast({ ...s, active: 'p', p: { ...s.p, lib } }, 'juggernaut');
    expect([answer(asked, 'PAY').p.hand.length, answer(asked, 'NO').p.hand.length, cast({ ...s, active: 'p', p: { ...s.p, lib } }, 'grizzly_bears').pendingChoice]).toEqual([1, 0, null]);
    let upkeep = { ...s, phase: PHASE.CLEANUP };
    for (let i = 0; !upkeep.pendingChoice && i < 20; i++) upkeep = settle(duelReducer(upkeep, { type: 'ADVANCE_PHASE' }));
    expect([size(answer(upkeep, 'PAY'), 'old_man_willow'), size(answer(upkeep, 'NO'), 'old_man_willow')]).toEqual([[2, 2], [1, 1]]);
  });

  it('Lifestealer: +0/+3, and 3 damage to another creature of its controller', () => {
    const s = board(['lifestealer', 'craw_wurm'], ['hill_giant']);
    const after = use(s, 'lifestealer', 'craw_wurm', 'lifestealer_harden');
    expect([size(after, 'lifestealer'), find(after, 'craw_wurm').damage]).toEqual([[5, 4], 3]);
    for (const wrong of ['lifestealer', 'o-hill_giant']) expect(size(use(s, 'lifestealer', wrong, 'lifestealer_harden'), 'lifestealer')).toEqual([5, 1]);
  });
});

describe('Green cards with rules of their own', () => {
  const answer = (s, id) => settle(duelReducer(s, { type: 'RESOLVE_CHOICE', optionId: id }));
  const turns = (s, n) => { let ns = s; for (let i = 0; ns.turn < s.turn + n && i < 60; i++) ns = settle(duelReducer(ns, { type: 'ADVANCE_PHASE' })); return ns; };

  // Whoever `attacks`, up to the declaration of blockers.
  const attacked = (s, ...attacks) => until(attacks.reduce((ns, iid) => duelReducer(ns, { type: 'DECLARE_ATTACKER', iid }), { ...s, phase: PHASE.COMBAT_ATTACKERS }), PHASE.COMBAT_BLOCKERS);

  it('Craw Chameleon takes the color of the mana that pays for it, for a turn', () => {
    const s = use(board(['craw_chameleon']), 'craw_chameleon', undefined, 'chameleon_b');
    expect([find(s, 'craw_chameleon').colorEff, find(turns(s, 1), 'craw_chameleon').colorEff]).toEqual(['B', undefined]);
    const poor = board(['craw_chameleon']);
    expect(duelReducer({ ...poor, p: { ...poor.p, mana: { ...EMPTY, C: 3 } } }, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'craw_chameleon', abilityId: 'chameleon_b' }).stack).toEqual([]);
  });

  it('Fizzle: X enchantments go, and X of its caster\'s own', () => {
    const s = cast(board(['castle', 'crusade', 'bad_moon'], ['castle', 'crusade']), 'fizzle', 'o-castle', { moreTgts: ['o-crusade'] });
    expect([s.o.bf.length, s.pendingChoice.options.map(o => o.id)]).toEqual([0, ['castle', 'crusade', 'bad_moon']]);
    expect(answer(answer(s, 'castle'), 'bad_moon').p.bf.map(c => c.id)).toEqual(['crusade']);
    expect(cast(board(['castle'], ['castle', 'crusade']), 'fizzle', 'o-castle', { moreTgts: ['o-crusade'] }).p.bf).toEqual([]);
  });

  it('Worshipper of the Holy Flame: white mana as red, and red as white, for a turn', () => {
    const colors = s => ['plains', 'mountain', 'forest'].map(id => landColors(find(s, id), s).join(''));
    const s = use(board(['worshipper_of_the_holy_flame', 'plains', 'mountain', 'forest']), 'worshipper_of_the_holy_flame');
    expect([colors(s), colors(turns(s, 1))]).toEqual([['WR', 'RW', 'G'], ['W', 'R', 'G']]);
  });

  it('Lemming attacks and blocks with the others, and never alone', () => {
    const attack = ids => {
      let s = board(['lemming', 'grizzly_bears'], [], { phase: PHASE.COMBAT_ATTACKERS });
      for (const iid of ids) s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid });
      return duelReducer(s, { type: 'ADVANCE_PHASE' }).attackers;
    };
    expect([attack(['grizzly_bears']), attack([])]).toEqual([['grizzly_bears', 'lemming'], []]);
    const block = ids => {
      let s = attacked(board(['craw_wurm', 'grizzly_bears'], ['lemming', 'hill_giant']), 'craw_wurm', 'grizzly_bears');
      for (const blId of ids) s = duelReducer(s, { type: 'DECLARE_BLOCKER', blId, attId: 'craw_wurm' });
      return duelReducer(s, { type: 'ADVANCE_PHASE' }).blockers;
    };
    expect([block(['o-hill_giant']), block([])]).toEqual([{ 'o-hill_giant': 'craw_wurm', 'o-lemming': 'grizzly_bears' }, {}]);
  });

  it('Forbidden Lore: the land has an ability, a better one as a Plains', () => {
    const boost = (land, id, more = []) => {
      const s = use(cast(board([land, 'grizzly_bears', ...more]), 'forbidden_lore_spectral', land), land, 'grizzly_bears');
      return [s.pendingChoice.options.map(o => o.label), size(answer(s, id), 'grizzly_bears'), find(s, land).tapped];
    };
    expect(boost('forest', 'POWER')).toEqual([['+1/+0', '+0/+1'], [3, 2], true]);
    expect(boost('plains', 'TOUGHNESS')).toEqual([['+1/+0', '+0/+2'], [2, 4], true]);
    // Blood Moon takes a land's own abilities, not this one.
    expect(boost('badlands', 'TOUGHNESS', ['blood_moon'])[1]).toEqual([2, 3]);
  });

  it('Drought: Islands stay tapped, until something else untaps them', () => {
    let s = cast(board([], ['island', 'tropical_island', 'forest']), 'drought_spectral', undefined, { xVal: 2 });
    expect(s.pendingChoice.options.map(o => o.id)).toEqual(['o-island', 'o-tropical_island', 'NONE']);
    s = answer(answer(s, 'o-island'), 'o-tropical_island');
    const tapped = state => ['o-island', 'o-tropical_island'].map(id => find(state, id).tapped);
    const lib = Array.from({ length: 9 }, (_, i) => real('forest', 'p', { iid: `lib${i}` }));
    const gone = { ...s, p: { ...s.p, bf: [], lib }, o: { ...s.o, lib } };
    expect([tapped(turns(gone, 1)), tapped(turns(gone, 3))]).toEqual([[true, true], [true, true]]);
    const freed = { ...gone, o: { ...gone.o, bf: gone.o.bf.map(c => (c.id === 'island' ? { ...c, tapped: false } : c)) } };
    const later = turns(freed, 1);
    expect(tapped(turns(duelReducer(later, { type: 'TAP_LAND', who: 'o', iid: 'o-island', mana: 'U' }), 2))).toEqual([false, true]);
  });

  it('Frumious Bandersnatch: 5 damage to whoever it fought, if combat killed it', () => {
    let s = attacked(board(['craw_wurm'], ['frumious_bandersnatch', 'hill_giant']), 'craw_wurm');
    s = duelReducer(s, { type: 'DECLARE_BLOCKER', blId: 'o-frumious_bandersnatch', attId: 'craw_wurm' });
    s = until(s, PHASE.MAIN_2);
    expect([s.p.bf, s.o.bf.map(c => [c.id, c.damage])]).toEqual([[], [['hill_giant', 0]]]);
    expect(cast(board([], ['frumious_bandersnatch', 'hill_giant']), 'lightning_bolt', 'o-frumious_bandersnatch').o.bf.map(c => c.damage)).toEqual([0]);
  });

  it('Alter Land: one basic land type becomes another, and the rest stays', () => {
    const lands = ['mountain', 'badlands', 'plains'];
    const change = (tgt, moreTgts, hack) => cast(board([], lands), 'alter_land', tgt, { moreTgts, hack });
    const s = change('o-mountain', ['o-badlands'], { from: 'Mountain', to: 'Forest' });
    expect(s.o.bf.map(c => landColors(c, s).slice().sort().join(''))).toEqual(['G', 'BG', 'W']);
    expect(landColors(find(turns(s, 2), 'o-mountain'), s)).toEqual(['G']);
    // All of them need the type.
    expect(change('o-mountain', ['o-plains'], { from: 'Mountain', to: 'Forest' }).o.bf.map(c => c.subtype)).toEqual(board([], lands).o.bf.map(c => c.subtype));
  });

  it('Lifebringer: life for its damage, doubled by each use of its ability', () => {
    const hit = uses => {
      let s = attacked(board(['lifebringer'], ['forest']), 'lifebringer');
      s = until(s, PHASE.COMBAT_AFTER_BLOCKERS);
      for (let i = 0; i < uses; i++) s = use(s, 'lifebringer');
      s = { ...s, p: { ...s.p, mana: EMPTY } };
      return until(s, PHASE.MAIN_2).p.life;
    };
    expect([hit(0), hit(1), hit(2)]).toEqual([22, 24, 28]);
  });
});

describe('Multicolor cards', () => {
  const upkeep = (s, active = 'p') => settle(duelReducer({ ...s, active, phase: PHASE.UNTAP, turnState: { ...s.turnState } }, { type: 'ADVANCE_PHASE' }));
  const answer = (s, id) => settle(duelReducer(rich(s), { type: 'RESOLVE_CHOICE', optionId: id }));
  const ids = cards => cards.map(c => c.id);
  const plenty = (n, who) => Array.from({ length: n }, (_, i) => real('forest', who, { iid: `${who}lib${i}` }));
  const stocked = (s, n = 20) => ({ ...s, p: { ...s.p, lib: plenty(n, 'p') }, o: { ...s.o, lib: plenty(n, 'o') } });

  it.each([
    ['frost_fiend', ['hill_giant'], 'hill_giant', [5, 1]], ['harpy', ['serra_angel'], 'serra_angel', [2, 5]], ['eosian_stag', ['black_knight'], 'black_knight', [1, 1]],
    ['liquid_doom', ['craw_wurm'], 'craw_wurm', [8, 2]], ['fiery_shrub', ['air_elemental'], 'air_elemental', [2, 5]], ['moorish_general', ['black_knight'], 'black_knight', [3, 3]],
    ['moorish_general', [], 'moorish_general', [4, 5]], ['mystic_spirit', ['bad_moon', 'mental_agility'], 'mystic_spirit', [2, 2]],
    ['blood_purist', ['craw_wurm', 'hill_giant', 'grizzly_bears', 'bad_moon'], 'blood_purist', [2, 2]],
    ['ice_fiend', ['hill_giant', 'grizzly_bears'], 'ice_fiend', [5, 5]], ['ice_fiend', ['hill_giant'], 'hill_giant', [2, 2]],
  ])('%s next to %j: %s is %j', (id, others, seen, expected) => expect(size(board([id, ...others]), seen)).toEqual(expected));

  it('Werewolf and Life Leech change with the turn and with life', () => {
    expect(['p', 'o'].map(active => size(board(['werewolf'], [], { active }), 'werewolf'))).toEqual([[4, 1], [1, 4]]);
    const s = board(['life_leech']);
    expect([20, 15, 10, 5, 2, 1].map(life => size({ ...s, p: { ...s.p, life } }, 'life_leech')[0])).toEqual([1, 2, 3, 4, 5, 7]);
  });

  it('Moorish General has banding with two Plains', () => {
    const banding = n => { const s = board(['moorish_general', ...Array.from({ length: n }, (_, i) => real('plains', 'p', { iid: `plains${i}` }))]); return hasKw(find(s, 'moorish_general'), 'BANDING', s); };
    expect([banding(1), banding(2)]).toEqual([false, true]);
  });

  it('The Banshees hurt everybody as they die, and the Meemies each turn', () => {
    const s = cast(board(['craw_wurm'], ['wailing_banshee']), 'lightning_bolt', 'o-wailing_banshee');
    expect([s.p.life, s.o.life, find(s, 'craw_wurm').damage]).toEqual([19, 19, 1]);
    const m = board(['screeching_meemies'], ['hill_giant', 'craw_wurm']);
    expect([upkeep(m), upkeep(m, 'o')].map(x => [x.p.life, x.o.life, ids(x.o.bf)])).toEqual([[17, 17, ['craw_wurm']], [20, 20, ['hill_giant', 'craw_wurm']]]);
  });

  it('Fidget hurts only if it was untapped as the turn began', () => {
    expect([false, true].map(tapped => until(board([real('fidget', 'p', { tapped })], [], { active: 'o', phase: PHASE.CLEANUP }), PHASE.UPKEEP).p.life)).toEqual([19, 20]);
  });

  it('Mildeworm and Ice Maiden grow for mana', () => {
    expect(size(answer(upkeep(board(['mildeworm'])), 'PAY'), 'mildeworm')).toEqual([2, 2]);
    const s = upkeep(board(['ice_maiden']));
    expect(s.pendingChoice.options.map(o => o.price)).toEqual(['W', 'U', undefined]);
    expect(['PAY', 'PAY2', 'NO'].map(id => size(answer(s, id), 'ice_maiden'))).toEqual([[2, 3], [2, 3], [2, 2]]);
  });

  it('An Antimana gives the other color for each tapped land of its two types', () => {
    const lands = ['mountain', 'island', 'volcanic_island', 'forest'].map(id => real(id, 'p', { tapped: true }));
    const s = duelReducer(duelReducer({ ...board([...lands, real('mountain', 'p', { iid: 'fresh' })]), p: { ...board(lands).p, bf: [...lands, real('mountain', 'p', { iid: 'fresh' })], hand: [real('blue_red_antimana')] } },
      { type: 'CAST_SPELL', who: 'p', iid: 'blue_red_antimana' }), { type: 'RESOLVE_STACK' });
    expect(s.p.mana).toEqual({ ...EMPTY, U: 2, R: 2 });
  });

  it('Convert Creature takes a creature tapped, and costs {G} each turn', () => {
    const s = cast(board([], ['craw_wurm']), 'convert_creature', 'o-craw_wurm');
    expect([find(s, 'o-craw_wurm').controller, find(s, 'o-craw_wurm').tapped]).toEqual(['p', true]);
    const due = upkeep(s);
    expect(due.pendingUpkeepChoice).toMatchObject({ handlerKey: 'sacrificeUnlessPaid', upkeepCost: 'G' });
    expect(['convert_land:forest', 'convert_enchantment:bad_moon'].map(x => x.split(':')).map(([id, tgt]) => find(cast(board([], [tgt]), id, `o-${tgt}`), `o-${tgt}`).controller)).toEqual(['p', 'p']);
  });

  it('Solar Flare: eleven cards for ten, and three more in every hand', () => {
    const s = cast(stocked(board([])), 'solar_flare');
    expect([s.p.hand.length, s.o.hand.length]).toEqual([11, 10]);
    expect(until({ ...s, active: 'o' }, PHASE.CLEANUP).o.hand.length).toBe(10);
  });

  it('Hyperactivity untaps the creature and hurts it', () => {
    const s = cast(board([real('craw_wurm', 'p', { tapped: true })]), 'hyperactivity', 'craw_wurm');
    expect(find(use(s, 'new-hyperactivity'), 'craw_wurm')).toMatchObject({ tapped: false, damage: 1 });
  });

  it('Natural Defenses and Rampage', () => {
    expect(size(cast(board(['craw_wurm']), 'natural_defenses', 'craw_wurm'), 'craw_wurm')).toEqual([7, 8]);
    const s = until(duelReducer(board(['hill_giant', 'craw_wurm'], ['forest'], { phase: PHASE.COMBAT_ATTACKERS }), { type: 'DECLARE_ATTACKER', iid: 'hill_giant' }), PHASE.COMBAT_AFTER_BLOCKERS);
    const after = cast(s, 'rampage');
    expect([size(after, 'hill_giant'), hasKw(find(after, 'hill_giant'), 'TRAMPLE', after), size(after, 'craw_wurm')]).toEqual([[4, 3], true, [6, 4]]);
  });

  it('Grim Reaper buries a creature for another one', () => {
    const s = act(board(['grim_reaper', 'grizzly_bears'], [real('craw_wurm', 'o', { regenerating: true })]), { type: 'ACTIVATE_ABILITY', iid: 'grim_reaper', tgt: 'o-craw_wurm', sacIid: 'grizzly_bears' });
    expect([ids(s.p.bf), ids(s.o.bf)]).toEqual([['grim_reaper'], []]);
  });

  it('The spells that hit everything', () => {
    const all = ['forest', 'craw_wurm', 'bad_moon', 'mox_pearl'];
    const after = (id, more) => cast(board(all, all), id, undefined, more);
    expect(ids(after('resonance', { xVal: 2 }).o.bf)).toEqual(['forest', 'craw_wurm', 'mox_pearl']);
    const burnt = after('hellfire_damnation');
    expect([burnt.p.bf, burnt.o.bf, burnt.o.gy.length, burnt.p.mana]).toEqual([[], [], 4, EMPTY]);
    const loop = after('temporal_loop');
    expect([ids(loop.p.hand), ids(loop.o.hand), loop.p.mana]).toEqual([all, all, EMPTY]);
    // Auras go back too, and a creature that somebody took goes to its owner.
    const stolen = cast(cast(board([], ['craw_wurm']), 'convert_creature', 'o-craw_wurm'), 'temporal_loop');
    expect([ids(stolen.p.hand), ids(stolen.o.hand)]).toEqual([['convert_creature'], ['craw_wurm']]);
    const s = board([]);
    const recall = cast({ ...s, p: { ...s.p, gy: cards(['forest'], 'p') }, o: { ...s.o, gy: cards(['swamp', 'terror'], 'o') } }, 'total_recall');
    expect([ids(recall.p.hand), ids(recall.p.gy), ids(recall.o.hand)]).toEqual([['forest'], ['total_recall'], ['swamp', 'terror']]);
    expect(['p', 'o'].map(w => cast(s, 'lifegeyser')[w].life)).toEqual([120, 120]);
  });

  it('Frenzy: whoever can attack has to', () => {
    const s = duelReducer(board(['frenzy', 'grizzly_bears', 'wall_of_swords', real('hill_giant', 'p', { summoningSick: true })], [], { phase: PHASE.COMBAT_BEGIN }), { type: 'ADVANCE_PHASE' });
    expect([s.attackers, duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'grizzly_bears' }).attackers]).toEqual([['grizzly_bears'], ['grizzly_bears']]);
  });

  it('Swamp Hydra enters with X counters and loses them to damage', () => {
    const s = cast(board([]), 'swamp_hydra', undefined, { xVal: 4 });
    expect([size(s, 'new-swamp_hydra'), size(cast(s, 'lightning_bolt', 'new-swamp_hydra'), 'new-swamp_hydra')]).toEqual([[4, 4], [1, 1]]);
  });

  it('Sheherazad: whoever casts it goes first', () => {
    for (let i = 0; i < 5; i++) expect(cast(stocked(board([])), 'sheherazad')).toMatchObject({ active: 'p', outerGame: { subgameOf: 'Sheherazad' } });
  });
});

describe('Artifacts and lands', () => {
  const ids = (s, who = 'p') => s[who].bf.map(c => c.id);
  const poor = (s, mana = {}) => ({ ...s, p: { ...s.p, mana: { ...EMPTY, ...mana } } });
  const ability = (s, id, abilityId, more = {}) => settle(duelReducer(s, { type: 'ACTIVATE_ABILITY', who: 'p', iid: id, abilityId, ...more }));
  const ownUpkeep = s => until(until({ ...s, active: 'o' }, PHASE.CLEANUP), PHASE.UPKEEP);

  it.each([['crystal_sceptre', 'unsummon'], ['iron_rose', 'lightning_bolt'], ['ivory_chalice', 'swords_to_plowshares'], ['crown_of_bone', 'terror'], ['ivy_sphere', 'giant_growth'], ['rainbow_orb', 'waterlog']])(
    '%s: one life for a spell of its color, whoever cast it', (id, spell) => {
      const other = id === 'iron_rose' ? 'unsummon' : 'lightning_bolt';
      const s = board([id, 'grizzly_bears'], ['hill_giant', 'air_elemental']);
      expect([cast(s, spell, spell === 'waterlog' ? 'o-air_elemental' : 'o-hill_giant').p.life, cast(s, other, 'o-hill_giant').p.life]).toEqual([21, 20]);
    });

  it('Soul Gate, Lifegiver and Holy Grail give life for what is gone', () => {
    expect(cast(board(['soul_gate'], ['grizzly_bears']), 'lightning_bolt', 'o-grizzly_bears').p.life).toBe(21);
    expect(cast(board(['lifegiver']), 'lightning_bolt', 'lifegiver').p.life).toBe(22);
    const saved = cast(board([real('lifegiver', 'p', { regenerating: true })]), 'lightning_bolt', 'lifegiver');
    expect([ids(saved), saved.p.life]).toEqual([['lifegiver'], 22]);
    const grail = cast(board([]), 'holy_grail');
    expect([grail.p.life, cast(grail, 'shatter', 'new-holy_grail').p.life]).toEqual([10, 30]);
  });

  it('Shylock\'s Mazer lends three mana', () => {
    const s = ability(poor(board(['shylocks_mazer'])), 'shylocks_mazer', 'mazer_mana', { chosenColor: 'G' });
    expect([s.p.mana.G, find(s, 'shylocks_mazer').counters.CHARGE, s.stack.length]).toEqual([3, 3, 0]);
    const next = ownUpkeep(poor(s));
    expect(find(next, 'shylocks_mazer').counters.CHARGE).toBe(4);
    const paid = ability(poor(next, { C: 1 }), 'shylocks_mazer', 'mazer_pay');
    expect(until(poor(paid), PHASE.MAIN_1).p.life).toBe(17);
    expect(find(ownUpkeep(board(['shylocks_mazer'])), 'shylocks_mazer').counters.CHARGE ?? 0).toBe(0);
  });

  it('Mana Magnet keeps mana from burning, once each turn grows, and pays out', () => {
    let s = ability(poor({ ...board(['mana_magnet']), ruleset: RULESETS.CLASSIC }, { C: 3 }), 'mana_magnet', 'magnet_counter');
    s = ability(s, 'mana_magnet', 'magnet_counter');
    expect([find(s, 'mana_magnet').counters.MAGNET, s.p.mana.C]).toEqual([1, 2]);
    const burnt = id => until({ ...s, p: { ...s.p, bf: s.p.bf.map(c => (id ? c : { ...c, noBurn: false })) } }, PHASE.END).p.life;
    expect([burnt(true), burnt(false)]).toEqual([20, 18]);
    expect(find(ability({ ...board(['mana_magnet']), active: 'o', p: rich(s).p }, 'mana_magnet', 'magnet_counter'), 'mana_magnet').counters.MAGNET).toBe(1);
    const spent = ability(poor(s), 'mana_magnet', 'magnet_mana');
    expect([spent.p.mana.C, ids(spent)]).toEqual([1, []]);
  });

  it('Scroll of Papyrus, Lunar Ring and Orcish Canal', () => {
    expect(ability(poor(board(['scroll_of_papyrus'])), 'scroll_of_papyrus', 'papyrus_mana', { chosenColor: 'WUG' }).p.mana).toMatchObject({ W: 1, U: 1, G: 1 });
    const ring = active => duelReducer({ ...poor(board(['lunar_ring'])), active }, { type: 'TAP_ART_MANA', who: 'p', iid: 'lunar_ring' }).p.mana.C;
    expect([ring('p'), ring('o')]).toEqual([0, 3]);
    const tapped = duelReducer(poor(board(['orcish_canal'])), { type: 'TAP_LAND', who: 'p', iid: 'orcish_canal', mana: 'R' });
    expect([tapped.p.mana.R, find(tapped, 'orcish_canal').counters.TIDE]).toEqual([1, 1]);
    const again = poor({ ...tapped, p: { ...tapped.p, bf: tapped.p.bf.map(c => ({ ...c, tapped: false })) } });
    expect(duelReducer(again, { type: 'TAP_LAND', who: 'p', iid: 'orcish_canal', mana: 'R' }).p.mana.R).toBe(0);
    const flood = ability(again, 'orcish_canal', 'canal_flood');
    expect([flood.p.mana.U, ids(flood)]).toEqual([4, []]);
  });

  it('Dale makes two mana of its colors, and lets no land be played', () => {
    const tap = mana => duelReducer(poor(board(['dale'])), { type: 'TAP_LAND', who: 'p', iid: 'dale', mana }).p.mana;
    expect([tap('RW'), tap('G'), tap('UU')]).toEqual([{ ...EMPTY, R: 1, W: 1 }, { ...EMPTY, G: 2 }, { ...EMPTY, G: 2 }]);
    const lands = s => duelReducer({ ...s, landsPlayed: 0, p: { ...s.p, hand: [real('forest', 'p', { iid: 'new' })] } }, { type: 'PLAY_LAND', who: 'p', iid: 'new' }).p.bf.length;
    expect([lands(board(['dale'])), lands(use(board(['dale']), 'dale', undefined, 'dale_leave'))]).toEqual([1, 1]);
    expect(lands(board([]))).toBe(1);
    expect(ids(use(board(['dale']), 'dale', undefined, 'dale_leave'))).toEqual([]);
  });

  it('Terramorph and Unstable Terrain become other lands', () => {
    const colors = (s, iid) => landColors(find(s, iid), s);
    expect(colors(board(['terramorph']), 'terramorph')).toEqual(['U']);
    const asked = ownUpkeep(board(['terramorph', 'forest', 'swamp', 'island', 'fen']));
    expect(asked.pendingChoice).toMatchObject({ kind: 'terramorph', options: [{ id: 'Swamp' }, { id: 'Forest' }] });
    const became = duelReducer(asked, { type: 'RESOLVE_CHOICE', optionId: 'Swamp' });
    expect(colors(became, 'terramorph')).toEqual(['B']);
    expect(ids(ownUpkeep(board(['terramorph', 'island'])))).toEqual(['island']);
    const shaken = n => colors(ownUpkeep(board([real('unstable_terrain', 'p', { counters: { SEISMIC: n } })])), 'unstable_terrain');
    expect([0, 1, 2, 3, 4].map(shaken)).toEqual([['R'], ['W'], ['B'], ['G'], ['U']]);
  });

  it('Jaccartel, Segalasaurus and Perimeterradactyl have the size that the duel gives them', () => {
    expect(size(board(['jaccartel'], ['forest', 'island', 'bog', 'plains']), 'jaccartel')).toEqual([3, 3]);
    const s = board(['segalasaurus']);
    expect(size({ ...s, p: { ...s.p, hand: cards(['forest', 'island'], 'p') }, o: { ...s.o, hand: cards(['forest', 'island', 'fen'], 'o') } }, 'segalasaurus')).toEqual([3, 2]);
    const asked = cast(board([]), 'perimeterradactyl');
    expect(asked.pendingChoice.options).toHaveLength(11);
    const chosen = duelReducer(asked, { type: 'RESOLVE_CHOICE', optionId: '7' });
    expect(size(chosen, 'new-perimeterradactyl')).toEqual([7, 3]);
    expect(ownUpkeep(chosen).pendingChoice.kind).toBe('chooseSize');
  });

  it('Sequential keeps the last form', () => {
    let s = use(board(['sequential']), 'sequential', undefined, 'sequential_u');
    expect([size(s, 'sequential'), hasKw(find(s, 'sequential'), 'FLYING', s)]).toEqual([[2, 3], true]);
    s = use(until(s, PHASE.UPKEEP), 'sequential', undefined, 'sequential_r');
    expect([size(s, 'sequential'), hasKw(find(s, 'sequential'), 'FLYING', s)]).toEqual([[3, 4], false]);
    expect(ids(use(s, 'sequential', undefined, 'sequential_b'))).toEqual([]);
  });

  it('Viscous Blob, Felice, Gymnasium and The Hill make creatures bigger', () => {
    const blob = cast(board([]), 'viscous_blob', undefined, { xVal: 2 });
    const grown = use(use(use(blob, 'new-viscous_blob', undefined, 'blob_power'), 'new-viscous_blob', undefined, 'blob_toughness'), 'new-viscous_blob', undefined, 'blob_power');
    expect([find(blob, 'new-viscous_blob').counters.MORPH, size(grown, 'new-viscous_blob')]).toEqual([2, [1, 3]]);
    const felice = ['u', 'r', 'w', 'b', 'g'].reduce((s, c) => use(s, 'felice_of_many_colors', undefined, `felice_${c}`), board(['felice_of_many_colors']));
    const f = find(felice, 'felice_of_many_colors');
    expect([size(felice, f.iid), hasKw(f, 'FLYING', felice), hasKw(f, 'TRAMPLE', felice), f.regenerating]).toEqual([[2, 2], true, true, true]);
    const trained = act(board(['gymnasium', 'grizzly_bears']), { type: 'ACTIVATE_ABILITY', iid: 'gymnasium', abilityId: 'gymnasium_train', sacIid: 'grizzly_bears' });
    expect([size(trained, 'grizzly_bears'), find(trained, 'grizzly_bears').tapped]).toEqual([[3, 3], true]);
    const hill = use(board(['the_hill']), 'the_hill', undefined, 'hill_create');
    const ant = hill.p.bf.find(c => c.name === 'Ant');
    const free = { ...hill, p: { ...hill.p, bf: hill.p.bf.map(c => ({ ...c, tapped: false })) } };
    expect(size(use(free, 'the_hill', ant.iid, 'hill_grow'), ant.iid)).toEqual([2, 2]);
  });

  it('Village in the Clouds blocks only flyers, and nothing hurts it. Ethereal Shifter is only hurt in combat', () => {
    const s = use(board(['village_in_the_clouds'], ['air_elemental', 'hill_giant']), 'village_in_the_clouds', undefined, 'village_rise');
    const village = find(s, 'village_in_the_clouds');
    expect([size(s, village.iid), ...['o-air_elemental', 'o-hill_giant'].map(id => canBlockDuel(village, find(s, id), s.p.bf, s))]).toEqual([[0, 1], true, false]);
    expect(ids(cast(s, 'pyrotechnics', village.iid))).toContain('village_in_the_clouds');
    expect(ids(cast(board(['ethereal_shifter', 'grizzly_bears']), 'earthquake', undefined, { xVal: 2 }))).toEqual(['ethereal_shifter']);
  });

  it('Rings, orbs and symbols', () => {
    expect(ids(use(board(['annihilator_orb'], ['craw_wurm']), 'annihilator_orb', 'o-craw_wurm'), 'o')).toEqual([]);
    expect(ids(use(board(['annihilator_orb'], ['craw_wurm']), 'annihilator_orb', 'o-craw_wurm'))).toEqual([]);
    const home = phase => use(board(['ring_of_unsummoning', 'grizzly_bears'], [], { phase }), 'ring_of_unsummoning', 'grizzly_bears').p.hand.length;
    expect([home(PHASE.MAIN_1), home(PHASE.COMBAT_AFTER_BLOCKERS)]).toEqual([1, 0]);
    const taken = board(['ring_of_undoing', 'forest'], [real('craw_wurm', 'o', { owner: 'p' })]);
    const back = act(taken, { type: 'ACTIVATE_ABILITY', iid: 'ring_of_undoing', tgt: 'forest', tgt2: 'o-craw_wurm' });
    expect(back.p.hand.map(c => c.id).sort()).toEqual(['craw_wurm', 'forest']);
    expect(use(board(['symbol_of_pain']), 'symbol_of_pain').o.life).toBe(19);
    expect(size(board(['symbol_of_power', 'grizzly_bears']), 'grizzly_bears')).toEqual([3, 1]);
    const s = board(['round_table', 'white_knight', 'grizzly_bears']);
    expect(['white_knight', 'grizzly_bears'].map(id => hasKw(find(s, id), 'BANDING', s))).toEqual([true, false]);
    const guarded = use(board(['symbol_of_protection', 'grizzly_bears']), 'symbol_of_protection', 'grizzly_bears');
    expect(find(cast(guarded, 'lightning_bolt', 'grizzly_bears'), 'grizzly_bears').damage).toBe(1);
    expect(use(board(['staff_of_odin']), 'staff_of_odin').over).toMatchObject({ winner: null });
    const s2 = board(['wand_of_resurrection']);
    expect(ids(use({ ...s2, p: { ...s2.p, gy: [real('craw_wurm')] } }, 'wand_of_resurrection', 'craw_wurm'))).toEqual(['wand_of_resurrection', 'craw_wurm']);
  });

  it('Time Bomb, Jayellem Tome and Mystical Runes hit both players', () => {
    const armed = ownUpkeep(board([real('time_bomb_spectral', 'p', { counters: { TIME: 2 } }), 'grizzly_bears'], ['craw_wurm']));
    const s = use(armed, 'time_bomb_spectral');
    expect([s.p.life, s.o.life, ids(s), find(s, 'o-craw_wurm').damage]).toEqual([17, 17, [], 3]);
    const deck = who => Array.from({ length: 9 }, (_, i) => real('forest', who, { iid: `${who}lib${i}` }));
    const table = board(['jayellem_tome']);
    const read = use({ ...table, p: { ...table.p, lib: deck('p') }, o: { ...table.o, lib: deck('o') } }, 'jayellem_tome');
    expect([read.p.hand.length, read.o.hand.length, find(read, 'jayellem_tome').tapped, find(use(read, 'jayellem_tome', undefined, 'jayellem_untap'), 'jayellem_tome').tapped]).toEqual([1, 1, true, false]);
    const full = { ...board(['mystical_runes'], [], { active: 'o', phase: PHASE.END }), ruleset: RULESETS.CLASSIC };
    expect(until({ ...full, o: { ...full.o, hand: cards(Array(7).fill('forest'), 'o').map((c, i) => ({ ...c, iid: `h${i}` })) } }, PHASE.UPKEEP).o.hand).toHaveLength(5);
  });
});

describe('The other cards that cost no decision', () => {
  const ids = (s, who = 'p') => s[who].bf.map(c => c.id);
  const answer = (s, optionId) => settle(duelReducer(s, { type: 'RESOLVE_CHOICE', optionId }));
  const nextUpkeep = s => until(until({ ...s, active: 'o' }, PHASE.CLEANUP), PHASE.UPKEEP);
  const foesSpell = (id, over = {}) => ({ id: 'x', card: real(id, 'o'), caster: 'o', targets: [], xVal: 0, ...over });

  it('Arsonist is lost over a Forest of the opponent, but not over one\'s own', () => {
    const s = board(['arsonist', 'forest'], ['forest']);
    const theirs = duelReducer(duelReducer(s, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'arsonist', tgt: 'o-forest' }), { type: 'RESOLVE_STACK' });
    expect([ids(theirs), ids(theirs, 'o'), theirs.p.mana.R]).toEqual([['forest'], [], 2]);
    expect(ids(use(s, 'arsonist', 'forest'))).toEqual(['arsonist']);
  });

  it('Shield Bearer shields the last creature that was chosen, until it is gone', () => {
    const s = answer(cast(board(['grizzly_bears', 'hill_giant']), 'shield_bearer_spectral'), 'grizzly_bears');
    expect(size(s, 'grizzly_bears')).toEqual([2, 6]);
    const moved = answer(nextUpkeep(s), 'hill_giant');
    expect([size(moved, 'grizzly_bears'), size(moved, 'hill_giant')]).toEqual([[2, 2], [3, 7]]);
    expect(size(cast(moved, 'terror', 'new-shield_bearer_spectral'), 'hill_giant')).toEqual([3, 3]);
  });

  it('Water Lilies multiply, and Poltergeist wears out an artifact', () => {
    expect(use(board(['water_lilies']), 'water_lilies').p.bf.map(c => [c.id, c.isToken ?? false])).toEqual([['water_lilies', false], ['water_lilies', true]]);
    const s = use(board(['poltergeist', 'howling_mine']), 'poltergeist', 'howling_mine');
    expect([size(s, 'howling_mine'), hasKw(find(s, 'howling_mine'), 'FLYING', s)]).toEqual([[3, 3], true]);
    expect(ids(until(s, PHASE.END))).toEqual(['poltergeist']);
  });

  it("Pettey's Hex hurts whoever untaps the permanent", () => {
    const s = cast(board([], [real('forest', 'o', { tapped: true })]), 'petteys_hex', 'o-forest');
    expect(until({ ...s, active: 'p' }, PHASE.CLEANUP).o.life).toBe(20);
    expect(until(until(s, PHASE.CLEANUP), PHASE.UPKEEP).o.life).toBe(18);
  });

  it('Three-Headed Cyclops blocks three', () => {
    const foes = ['gray_ogre', 'grizzly_bears', 'hill_giant', 'craw_wurm'].map(id => real(id, 'o', { attacking: true, tapped: true }));
    let s = { ...board(['three_headed_cyclops'], foes), active: 'o', phase: PHASE.COMBAT_BLOCKERS, attackers: foes.map(c => c.iid) };
    for (const { iid } of foes.slice(0, 3)) s = duelReducer(s, { type: 'DECLARE_BLOCKER', blId: 'three_headed_cyclops', attId: iid });
    expect(blocksOf(s, 'three_headed_cyclops')).toEqual(['o-gray_ogre', 'o-grizzly_bears', 'o-hill_giant']);
    expect(fought(s).p.life).toBe(14);
  });

  it('Madness: has to attack, and cannot tap for anything', () => {
    const mad = id => ({ iid: `mad-${id}`, name: 'Madness', mod: getCardById('madness').mod, controller: 'o' });
    const s = board([real('prodigal_sorcerer', 'p', { enchantments: [mad('a')], toughness: 3 }), real('llanowar_elves', 'p', { enchantments: [mad('b')], toughness: 3 })], ['hill_giant'], { phase: PHASE.MAIN_1 });
    expect(size(s, 'prodigal_sorcerer')).toEqual([2, 2]);
    expect(find(use(s, 'prodigal_sorcerer', 'o-hill_giant'), 'prodigal_sorcerer').tapped).toBe(false);
    expect(duelReducer(s, { type: 'TAP_ART_MANA', who: 'p', iid: 'llanowar_elves' }).p.mana.G).toBe(0);
    expect(until(s, PHASE.COMBAT_ATTACKERS).attackers).toEqual(['prodigal_sorcerer', 'llanowar_elves']);
  });

  it('Elvish Ranger: the whole cost again, in its colors', () => {
    const s = mana => ({ ...board(['elvish_ranger_spectral']), stack: [foesSpell('hypnotic_specter')], o: { ...board([]).o, mana: { ...EMPTY, ...mana } } });
    const asked = mana => duelReducer(duelReducer(s(mana), { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'elvish_ranger_spectral', tgt: 'x' }), { type: 'RESOLVE_STACK' });
    expect([asked({ B: 3 }), asked({ B: 1, R: 2 })].map(a => a.pendingConditionalCounter)).toMatchObject([{ price: '1BB', canPay: true }, { price: '1BB', canPay: false }]);
    const pay = paid => duelReducer(asked({ B: 3 }), { type: 'CONDITIONAL_COUNTER_CHOICE', paid });
    expect([pay(true).stack.length, pay(true).o.mana.B, pay(false).o.gy.length]).toEqual([1, 0, 1]);
  });

  it('Gremlin counters the ability and destroys the artifact', () => {
    const s = { ...board(['gremlin'], ['aladdinss_ring']), stack: [foesSpell('aladdinss_ring', { card: real('aladdinss_ring', 'o'), isAbility: true, targets: ['p'] })] };
    const jammed = use(s, 'gremlin', 'x');
    expect([jammed.p.life, ids(jammed, 'o')]).toEqual([20, []]);
  });

  it('Acid Rain grows, and dries up without creatures', () => {
    const s = nextUpkeep(board(['acid_rain_spectral', 'llanowar_elves'], ['craw_wurm']));
    expect([ids(s), find(s, 'o-craw_wurm').damage]).toEqual([['acid_rain_spectral'], 1]);
    expect(ids(cast(s, 'terror', 'o-craw_wurm'))).toEqual([]);
  });

  it('Great Bearded Hulker takes a turn off, and Thief of Baghdad stays with the loot', () => {
    const struck = use(board(['great_bearded_hulker'], ['forest']), 'great_bearded_hulker', 'o-forest');
    expect([ids(struck, 'o'), find(nextUpkeep(struck), 'great_bearded_hulker').tapped]).toEqual([[], true]);
    const theft = use(board(['thief_of_baghdad'], ['howling_mine']), 'thief_of_baghdad', 'o-howling_mine');
    expect([ids(theft), find(nextUpkeep(theft), 'thief_of_baghdad').tapped]).toEqual([['thief_of_baghdad', 'howling_mine'], true]);
    expect(find(nextUpkeep(cast(theft, 'shatter', 'o-howling_mine')), 'thief_of_baghdad').tapped).toBe(false);
  });

  it('Greater Demon wants a land and a creature, or eleven life', () => {
    const asked = nextUpkeep(board(['greater_demon', 'grizzly_bears', 'forest']));
    expect(size(board(['greater_demon', 'lesser_red_demon']), 'lesser_red_demon')).toEqual([6, 6]);
    const fed = answer(answer(asked, 'forest'), 'grizzly_bears');
    expect([fed.p.gy.map(c => c.id).sort(), asked.p.life - fed.p.life]).toEqual([['forest', 'grizzly_bears'], 0]);
    for (const refused of [answer(asked, 'NONE'), answer(answer(asked, 'forest'), 'NONE')]) expect([asked.p.life - refused.p.life, refused.p.gy.length]).toEqual([11, 0]);
  });

  it('Ion Storm takes one off each source of damage', () => {
    const s = board(['ion_storm'], ['craw_wurm']);
    expect([cast(s, 'lightning_bolt', 'o').o.life, find(cast(s, 'lightning_bolt', 'o-craw_wurm'), 'o-craw_wurm').damage]).toEqual([18, 2]);
    const fight = { ...board(['ion_storm', 'hill_giant', 'grizzly_bears'], [real('craw_wurm', 'o', { attacking: true, tapped: true })]), active: 'o', phase: PHASE.COMBAT_BLOCKERS, attackers: ['o-craw_wurm'] };
    const after = fought(['hill_giant', 'grizzly_bears'].reduce((ns, blId) => duelReducer(ns, { type: 'DECLARE_BLOCKER', blId, attId: 'o-craw_wurm' }), fight));
    expect(find(after, 'o-craw_wurm').damage).toBe(3);
  });

  it('Mass Resurrection and Afterlife bring the dead back', () => {
    const lib = Array.from({ length: 5 }, (_, i) => real('forest', 'o', { iid: `lib${i}` }));
    const base = board(['hill_giant'], ['gray_ogre']);
    const s = { ...base, p: { ...base.p, gy: cards(['craw_wurm', 'grizzly_bears', 'forest'], 'p') }, o: { ...base.o, lib, gy: cards(['serra_angel'], 'o') } };
    const risen = cast(s, 'mass_resurrection');
    expect([ids(risen), risen.o.life, risen.o.hand.length]).toEqual([['hill_giant', 'craw_wurm', 'grizzly_bears'], 40, 2]);
    const traded = cast(s, 'afterlife_spectral');
    expect([ids(traded), ids(traded, 'o'), traded.o.gy.map(c => c.id)]).toEqual([['craw_wurm', 'grizzly_bears'], ['serra_angel'], ['gray_ogre']]);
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
    for (const c of CARD_DB_SPECTRAL_CHAOS) expect([c.id, c.id.endsWith('_spectral')]).toEqual([c.id, [...CARD_DB, ...CARD_DB_PREMODERN].some(x => x.name.toLowerCase() === c.name.toLowerCase())]);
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
    // Those that only help sometimes are below. Holy Grail costs ten life, and nobody destroys their own.
    const sometimes = ['mox_diamond_spectral', 'mirror', 'moonstone', 'el_timtors_tiny_staff', 'mystical_runes', 'ring_of_unsummoning', 'time_bomb_spectral', 'ring_of_undoing', 'symbol_of_power', 'round_table', 'staff_of_odin', 'segalasaurus', 'holy_grail', 'greater_demon', 'thought_stone', 'earth_stone', 'pure_stone', 'death_stone', 'life_stone',
      'paxins_gauntlets', 'antiredundancy_coil', 'weakstone_spectral', 'ruin'];
    const plain = CARD_DB_SPECTRAL_CHAOS.filter(c => /Creature|Artifact/.test(c.type) && !c.additionalCost && !/Land/.test(c.type) && !sometimes.includes(c.id));
    const kept = plain.filter(c => !plays({ hand: [c.id], mana: 'WWWWUUUUUBBBBRRRRGGGG', o: ['fen', 'order', 'grizzly_bears'], p: ['fen', 'forest', 'ornithopter'] }).length).map(c => c.id);
    expect(kept).toEqual([]);
  });

  it('the last multicolor cards that cost no decision', () => {
    const ring = { id: 'x', card: real('aladdinss_ring'), caster: 'p', targets: ['o'], isAbility: true };
    expect(uses({ o: ['arsonist'], p: ['forest', 'island'] })).toEqual([['o-arsonist', 'forest']]);
    expect(uses({ o: ['great_bearded_hulker'], p: ['craw_wurm', 'forest'] })).toEqual([['o-great_bearded_hulker', 'craw_wurm']]);
    expect(uses({ o: ['thief_of_baghdad'], p: ['howling_mine', 'forest'] })).toEqual([['o-thief_of_baghdad', 'howling_mine']]);
    expect(uses({ o: ['gremlin'], p: ['aladdinss_ring'], active: 'p', stack: [ring] })).toEqual([['o-gremlin', 'x']]);
    expect(uses({ o: ['elvish_ranger_spectral'], active: 'p', stack: [{ id: 'x', card: real('hypnotic_specter'), caster: 'p', targets: [] }] })).toEqual([['o-elvish_ranger_spectral', 'x']]);
    expect(uses({ o: ['poltergeist', 'howling_mine'], mana: 'UB', pLife: 3 })).toEqual([['o-poltergeist', 'o-howling_mine']]);
    expect(uses({ o: ['water_lilies'], mana: 'UUU', active: 'p', phase: PHASE.END })).toEqual([['o-water_lilies', null]]);
    expect(plays({ hand: ['madness'], mana: 'BR', p: ['craw_wurm', 'prodigal_sorcerer'] })).toEqual([['madness', 'prodigal_sorcerer']]);
    expect(plays({ hand: ['petteys_hex'], mana: 'UBB', p: ['forest'] })).toEqual([['petteys_hex', 'forest']]);
    expect(plays({ hand: ['acid_rain_spectral'], mana: 'BBBG', p: ['llanowar_elves', 'grizzly_bears'] }).length).toBe(1);
    expect(plays({ hand: ['ion_storm'], mana: 'RRRW', o: ['craw_wurm'] }).length).toBe(1);
    expect(plays({ hand: ['greater_demon'], mana: 'BBBBRRRR' })).toEqual([]);
    const dead = position => { const s = at(position); s.o.gy = cards(['craw_wurm', 'force_of_nature'], 'o'); return aiDecide(s).filter(a => a.type === 'CAST_SPELL').length; };
    expect([dead({ hand: ['mass_resurrection'], mana: 'GGGW' }), dead({ hand: ['afterlife_spectral'], mana: 'WWWBB', p: ['hill_giant'] })]).toEqual([1, 1]);
  });

  it('artifacts that only help sometimes', () => {
    const has = (id, position) => plays({ hand: [id], mana: 'WWWWUUUUUBBBBRRRRGGGG', ...position }).length;
    expect(has('mystical_runes', {})).toBe(0);
    expect(has('ring_of_unsummoning', { o: [real('craw_wurm', 'o', { enchantments: [{ iid: 'x', controller: 'p', mod: {} }] })] })).toBe(1);
    expect(has('time_bomb_spectral', { p: ['craw_wurm'] })).toBe(1);
    expect(has('ring_of_undoing', { p: [real('craw_wurm', 'p', { owner: 'o' })] })).toBe(1);
    expect(has('symbol_of_power', { p: ['llanowar_elves'], o: ['craw_wurm'] })).toBe(1);
    expect(has('round_table', { o: ['white_knight'] })).toBe(1);
    expect(has('staff_of_odin', { oLife: 3, p: ['craw_wurm'] })).toBe(1);
    expect(has('jaccartel', { p: ['forest', 'island', 'plains', 'swamp', 'mountain'] })).toBe(1);
  });

  it('artifacts and lands with an ability', () => {
    const end = { active: 'p', phase: PHASE.END };
    const used = position => aiDecide(at(position)).filter(a => a.type === 'ACTIVATE_ABILITY').map(a => a.abilityId ?? [a.tgt, a.tgt2].filter(Boolean).join() ?? null);
    expect(used({ ...end, o: ['gymnasium', 'craw_wurm'] })).toEqual(['gymnasium_train']);
    expect(used({ ...end, o: ['the_hill'], mana: 'RRR' })).toEqual(['hill_create']);
    expect(used({ ...end, o: ['symbol_of_pain'], mana: 'R' })).toHaveLength(1);
    expect(used({ ...end, o: ['annihilator_orb'], p: ['craw_wurm'], mana: 'RRRRR' })).toEqual(['craw_wurm']);
    expect(used({ phase: PHASE.UPKEEP, o: [real('shylocks_mazer', 'o', { counters: { CHARGE: 2 } })], mana: 'R' })).toEqual(['mazer_pay']);
    expect(used({ o: ['sequential'], p: ['craw_wurm'], mana: 'U' })).toEqual(['sequential_u']);
    expect(used({ o: ['ring_of_undoing', 'grizzly_bears'], p: [real('craw_wurm', 'p', { owner: 'o' })] })).toEqual(['craw_wurm,o-grizzly_bears']);
    expect(used({ active: 'p', phase: PHASE.COMBAT_AFTER_ATTACKERS, o: ['village_in_the_clouds'], p: ['air_elemental'], fights: [['air_elemental']] })).toEqual(['village_rise']);
    expect(used({ phase: PHASE.COMBAT_AFTER_BLOCKERS, o: ['felice_of_many_colors'], fights: [['o-felice_of_many_colors']], mana: 'R' })).toEqual(['felice_r']);
    const lent = aiDecide(at({ o: ['scroll_of_papyrus'], hand: ['serra_angel'], mana: 'RR' }));
    expect(lent.filter(a => /ABILITY|CAST/.test(a.type)).map(a => a.chosenColor ?? a.iid)).toEqual([expect.stringMatching(/W/), 'hand-serra_angel']);
  });

  it('Dale: pays for two colors at once, and comes after other lands', () => {
    expect(plays({ o: ['dale'], hand: ['brown_fungus'] })).toEqual([['brown_fungus', null]]);
    const lands = hand => aiDecide({ ...at({ hand }), landsPlayed: 0 }).filter(a => a.type === 'PLAY_LAND').map(a => a.iid);
    expect(lands(['dale', 'swamp'])).toEqual(['hand-swamp']);
    expect(lands(['dale'])).toEqual(['hand-dale']);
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

  describe('White cards with rules of their own', () => {
    const decided = position => aiDecide(at(position));
    const spell = position => decided(position).find(a => a.type === 'CAST_SPELL') ?? null;
    const theirTurn = { active: 'p', phase: PHASE.COMBAT_AFTER_BLOCKERS };
    const bolt = { active: 'p', stack: [{ id: 'x', card: real('lightning_bolt'), caster: 'p', targets: ['o'], xVal: 1 }] };

    it('Sanctuary goes on the player\'s best creature, and moves on to a better one', () => {
      expect(plays({ hand: ['sanctuary'], mana: 'WWW', o: ['serra_angel'], p: ['grizzly_bears', 'craw_wurm'] })).toEqual([['sanctuary', 'craw_wurm']]);
      expect(plays({ hand: ['sanctuary'], mana: 'WWW', o: ['serra_angel'] })).toEqual([]);
      const asks = (p, host) => {
        const s = cast({ ...board(p, [], {}) }, 'sanctuary', host);
        const theirs = recomputeTypeEffects({ ...s, active: 'o', phase: PHASE.UPKEEP, o: { ...s.o, bf: s.p.bf.filter(c => c.id === 'sanctuary').map(c => ({ ...c, controller: 'o' })) },
          p: { ...s.p, bf: s.p.bf.filter(c => c.id !== 'sanctuary').map(c => ({ ...c, enchantments: c.enchantments.map(e => ({ ...e, controller: 'o' })) })) } });
        return chooseOption({ kind: 'moveSanctuary', controller: 'o', iid: 'new-sanctuary', options: [...p.filter(id => id !== host), 'NONE'].map(id => ({ id })) }, theirs);
      };
      expect([asks(['grizzly_bears', 'craw_wurm'], 'grizzly_bears'), asks(['grizzly_bears', 'craw_wurm'], 'craw_wurm')]).toEqual(['craw_wurm', 'NONE']);
    });

    it('Page\'s Ward guards from the color the player has', () => {
      expect(plays({ hand: ['pages_ward'], mana: 'WW', o: ['serra_angel'], p: ['hill_giant'] })).toEqual([['pages_ward', 'o-serra_angel']]);
      const color = p => chooseOption({ kind: 'wardColor', controller: 'o', iid: 'w', options: [...'WUBRG'].map(id => ({ id })) }, at({ p }));
      expect([color(['hill_giant', 'forest', 'island']), color(['swamp', 'swamp'])]).toEqual(['R', 'B']);
    });

    it('Oasis and Medical Training', () => {
      expect(plays({ hand: ['oasis_spectral'], mana: 'W' })).toEqual([['oasis_spectral', 'land0']]);
      expect(plays({ hand: ['medical_training'], mana: 'WWGG', o: ['craw_wurm'] })).toEqual([['medical_training', 'o-craw_wurm']]);
      const ability = getCardById('medical_training').mod.layerDef.addAbility;
      const nurse = real('scryb_sprites', 'o', { enchantments: [{ iid: 'm', name: 'Medical Training', controller: 'o', mod: { layerDef: { layer: 6, addAbility: ability } } }] });
      const used = decided({ ...theirTurn, mana: 'GGG', o: [nurse], p: ['hill_giant'], fights: [['hill_giant']] }).find(a => a.type === 'ACTIVATE_ABILITY');
      expect(used).toMatchObject({ iid: 'o-scryb_sprites', tgt: 'o', xVal: 3 });
      const saves = decided({ ...theirTurn, mana: 'GGG', o: [nurse, 'craw_wurm'], p: ['shivan_dragon'], fights: [['shivan_dragon', 'o-craw_wurm']] }).find(a => a.type === 'ACTIVATE_ABILITY');
      expect(saves).toMatchObject({ iid: 'o-scryb_sprites', tgt: 'o-craw_wurm', xVal: 2 });
    });

    it('Arizona Phoenix: exiles its biggest creature card, and waits without one', () => {
      const cast6 = gy => { const s = at({ hand: ['arizona_phoenix'], mana: 'WWWWWW' }); return aiDecide({ ...s, o: { ...s.o, gy: cards(gy, 'o') } }).find(a => a.type === 'CAST_SPELL') ?? null; };
      expect(cast6(['grizzly_bears', 'craw_wurm'])).toMatchObject({ additionalCostIid: 'o-craw_wurm' });
      expect([cast6([]), cast6(['grizzly_bears'])]).toEqual([null, null]);
    });

    it('Reflection: for a real hit, not for a small one', () => {
      const has = { hand: ['reflection'], mana: 'WW' };
      expect(spell({ ...has, ...bolt })).toMatchObject({ iid: 'hand-reflection' });
      expect(spell({ ...has, ...theirTurn, p: ['hill_giant'], fights: [['hill_giant']] })).toMatchObject({ iid: 'hand-reflection' });
      expect(spell({ ...has, ...theirTurn, p: ['wall_of_wood'], fights: [['wall_of_wood']] })).toBe(null);
      const s = settle(aiDecide(at({ ...has, ...bolt })).reduce(duelReducer, at({ ...has, ...bolt })));
      expect([s.p.life, s.o.life]).toEqual([17, 20]);
    });

    it('Stream of Healing: when its own creatures are the ones about to die', () => {
      const has = { ...theirTurn, hand: ['stream_of_healing'], mana: 'WWW' };
      expect(spell({ ...has, p: ['serra_angel'], o: ['hill_giant'], fights: [['serra_angel', 'o-hill_giant']] })).toMatchObject({ iid: 'hand-stream_of_healing', xVal: 1 });
      expect(spell({ ...has, p: ['grizzly_bears'], o: ['serra_angel'], fights: [['grizzly_bears', 'o-serra_angel']] })).toBe(null);
    });

    it('Hyperion: makes the player\'s big attacker small', () => {
      const s = { ...theirTurn, o: ['hyperion', 'grizzly_bears'], p: ['craw_wurm'], fights: [['craw_wurm', 'o-grizzly_bears']] };
      const used = decided(s).find(a => a.type === 'ACTIVATE_ABILITY');
      expect([used?.iid, [used?.tgt, used?.tgt2].sort()]).toEqual(['o-hyperion', ['craw_wurm', 'o-grizzly_bears']]);
    });

    it('Cleric of Sameze: saves a green creature, with {W} for the rest', () => {
      const s = missing => ({ ...theirTurn, mana: 'WW', o: ['cleric_of_sameze', 'craw_wurm'], p: [missing], fights: [[missing, 'o-craw_wurm']] });
      expect(uses(s('shivan_dragon'))).toEqual([['o-cleric_of_sameze', 'o-craw_wurm']]);
      expect(uses(s('grizzly_bears'))).toEqual([]);
      const after = settle(aiDecide(at(s('shivan_dragon'))).reduce(duelReducer, at(s('shivan_dragon'))));
      expect(aiDecide(after).find(a => a.type === 'ACTIVATE_ABILITY')?.iid).toBe('o-craw_wurm');
    });

    it('Page\'s Lace: gets its creature out of reach of a spell', () => {
      const s = { hand: ['pages_lace'], mana: 'W', o: ['craw_wurm'], active: 'p', stack: [{ id: 'x', card: real('terror'), caster: 'p', targets: ['o-craw_wurm'], xVal: 1 }] };
      expect(spell(s)).toMatchObject({ tgt: 'o-craw_wurm', toColor: 'B' });
    });
  });

  describe('Green cards', () => {
    const bolt = { active: 'p', stack: [{ id: 'x', card: real('lightning_bolt'), caster: 'p', targets: [] }] };
    const bolted = iid => ({ ...bolt, stack: [{ ...bolt.stack[0], targets: [iid] }] });

    it.each([
      ['Snapping Turtle hides from burn', { mana: 'G', o: ['snapping_turtle'], ...bolted('o-snapping_turtle') }, [['o-snapping_turtle', null]]],
      ['Hestian Quickling saves a red creature', { o: ['hestian_quickling', 'hill_giant'], ...bolted('o-hill_giant') }, [['o-hestian_quickling', 'o-hill_giant']]],
      ['Lifestealer hurts one that lives through it', { mana: 'B', o: ['lifestealer', 'craw_wurm', 'grizzly_bears'], ...bolted('o-lifestealer') }, [['o-lifestealer', 'o-craw_wurm']]],
      ['Caterpillar turns at the end of the player\'s turn', { active: 'p', phase: PHASE.END, o: ['caterpillar'] }, [['o-caterpillar', null]]],
      ['Archdruid taps an attacker', { active: 'p', phase: PHASE.UPKEEP, o: ['archdruid'], p: ['craw_wurm', 'forest'] }, [['o-archdruid', 'craw_wurm']]],
      ['High Quickling helps a white creature past a blocker', { o: ['high_quickling', 'pearled_unicorn'], p: ['hill_giant'] }, [['o-high_quickling', 'o-pearled_unicorn']]],
    ])('%s', (_, position, expected) => expect(uses(position).map(([iid, tgt]) => [iid, tgt])).toEqual(expected));

    it('Tempest: when it costs the player more', () => {
      expect([plays({ hand: ['tempest'], mana: 'GGG', p: ['scryb_sprites', 'mesa_pegasus'] }).length, plays({ hand: ['tempest'], mana: 'GGG', o: ['scryb_sprites', 'mesa_pegasus'] }).length]).toEqual([1, 0]);
    });

    it('El Timtor\'s Charm: red mana for an unblocked attacker', () => {
      const s = at({ mana: 'RR', phase: PHASE.COMBAT_AFTER_BLOCKERS, o: ['hill_giant'], fights: [['o-hill_giant']] });
      const charm = { ...real('el_timtors_charm', 'o'), enchantedIid: 'o-hill_giant' };
      const enchanted = { ...s, o: { ...s.o, bf: [...s.o.bf.map(c => (c.id === 'hill_giant' ? { ...c, enchantments: [{ ...charm }] } : c)), charm] } };
      expect(aiDecide(enchanted).find(a => a.type === 'ACTIVATE_ABILITY')).toMatchObject({ iid: 'o-el_timtors_charm', abilityId: 'charm_r' });
    });

    it('Atlas: the AI plays a second land', () => {
      const lands = o => aiDecide(at({ hand: ['forest'], o, landsPlayed: 1 })).filter(a => a.type === 'PLAY_LAND').length;
      expect([lands(['atlas']), lands([])]).toEqual([1, 0]);
    });
  });

  describe('Multicolor cards', () => {
    const casts = position => aiDecide(at(position)).filter(a => a.type === 'CAST_SPELL').map(a => [a.iid.replace('hand-', ''), a.tgt]);
    it.each([
      ['earthshake', { mana: 'WU', active: 'p', stack: [{ id: 'x', card: real('lightning_bolt'), caster: 'p', targets: ['o'] }] }, 'x'],
      ['gybes_psychic_crush', { mana: 'UBB', p: ['black_knight', 'sengir_vampire'] }, 'sengir_vampire'],
      ['convert_creature', { mana: 'WUGG', p: ['craw_wurm'] }, 'craw_wurm'],
      ['convert_land', { mana: 'WUUU', p: ['forest'] }, 'forest'],
      ['convert_enchantment', { mana: 'WUUU', p: ['bad_moon', 'castle'] }, 'castle'],
      ['forbidden_knowledge', { mana: 'UUUB', o: ['grizzly_bears'] }, 'o-grizzly_bears'],
      ['hyperactivity', { mana: 'GUUU', p: ['serra_angel', 'black_knight'] }, 'black_knight'],
    ])('%s: finds its target', (id, position, tgt) => expect(casts({ hand: [id], ...position })).toEqual([[id, tgt]]));

    it.each([
      ['solar_flare', { mana: 'RWW' }, { mana: 'RWW', hand: ['solar_flare', ...['a', 'b', 'c'].map(x => real('craw_wurm', 'o', { iid: x }))] }],
      ['frenzy', { mana: 'GUU', o: ['craw_wurm'], p: ['grizzly_bears'] }, { mana: 'GUU', p: ['craw_wurm'] }],
      ['resonance', { mana: 'GUUUU', p: ['sol_ring', 'mana_vault', 'savannah_lions'] }, { mana: 'GUUUU', p: ['craw_wurm'] }],
      ['temporal_loop', { mana: 'GWUUUUU', p: ['craw_wurm', 'serra_angel', 'shivan_dragon', 'sengir_vampire', 'air_elemental'] }, { mana: 'GWUUUUU', p: ['craw_wurm'] }],
      ['hellfire_damnation', { mana: 'BBBBRRRR', p: ['craw_wurm', 'serra_angel', 'shivan_dragon', 'sengir_vampire', 'air_elemental', 'mahamoti_djinn'] }, { mana: 'BBBBRRRR', p: ['craw_wurm'] }],
      ['mystic_spirit', { mana: 'WUUU', p: ['bad_moon'] }, { mana: 'WUUU' }],
      ['screeching_meemies', { mana: 'BBBGGGG' }, { mana: 'BBBGGGG', oLife: 6 }],
      ['lifegeyser', { mana: 'GGGGUUUU', oLife: 4 }, { mana: 'GGGGUUUU' }],
    ])('%s: cast when it helps, and kept when not', (id, good, bad) => {
      expect([good, bad].map(position => casts({ hand: [id], ...position }).map(([c]) => c).filter(c => c === id))).toEqual([[id], []]);
    });

    it('An Antimana pays for a card that is out of reach', () => {
      const actions = aiDecide(at({ hand: ['blue_red_antimana', 'fire_elemental'], mana: 'UUR' })).map(a => a.type === 'CAST_SPELL' ? a.iid : a.type);
      expect(actions.slice(0, 4)).toEqual(['TAP_LAND', 'TAP_LAND', 'TAP_LAND', 'hand-blue_red_antimana']);
      expect(casts({ hand: ['blue_red_antimana'], mana: 'UUR' })).toEqual([]);
    });

    it.each([
      ['Grim Reaper', { mana: 'B', o: ['grim_reaper', 'savannah_lions'], p: ['craw_wurm'] }, [['o-grim_reaper', 'craw_wurm']]],
      ['Grim Reaper, with nobody to spare', { mana: 'B', o: ['grim_reaper'], p: ['craw_wurm'] }, []],
      ['Brown Fungus regenerates', { mana: 'R', active: 'p', phase: PHASE.COMBAT_AFTER_BLOCKERS, o: ['brown_fungus'], p: ['craw_wurm'], fights: [['craw_wurm', 'o-brown_fungus']] }, [['o-brown_fungus', null]]],
    ])('%s', (_, position, expected) => expect(uses(position)).toEqual(expected));

    it('Ice Maiden grows with whatever mana there is', () => {
      const choice = { kind: 'willow', options: [{ id: 'PAY', price: 'W' }, { id: 'PAY2', price: 'U' }, { id: 'NO' }] };
      expect(['UUUU', 'WWWW', 'GGGG'].map(mana => chooseOption(choice, at({ mana })))).toEqual(['PAY2', 'PAY', 'NO']);
    });
  });

  describe('Green cards with rules of their own', () => {
    it.each([
      ['Craw Chameleon hides from Terror', { mana: 'WB', o: ['craw_chameleon'], active: 'p', stack: [{ id: 'x', card: real('terror'), caster: 'p', targets: ['o-craw_chameleon'] }] }, ['black']],
      ['Craw Chameleon gets past protection from green', { mana: 'W', phase: PHASE.COMBAT_AFTER_BLOCKERS, o: ['craw_chameleon'], p: ['jade_acolyte'], fights: [['o-craw_chameleon', 'jade_acolyte']] }, ['white']],
      ['Worshipper of the Holy Flame, for a red card', { o: ['worshipper_of_the_holy_flame', 'plains'], hand: ['lightning_bolt'], p: ['hill_giant'] }, ['swap']],
      ['Worshipper of the Holy Flame, without a use', { o: ['worshipper_of_the_holy_flame', 'plains'], hand: ['counterspell'] }, []],
      ['Lifebringer, unblocked', { mana: 'BBB', phase: PHASE.COMBAT_AFTER_BLOCKERS, o: ['lifebringer'], fights: [['o-lifebringer']] }, ['double']],
    ])('%s', (_, position, expected) => expect(uses(position)).toHaveLength(expected.length));

    it('Forbidden Lore turns a fight around', () => {
      const s = at({ phase: PHASE.COMBAT_AFTER_BLOCKERS, o: ['grizzly_bears', 'plains'], p: ['hill_giant'], fights: [['o-grizzly_bears', 'hill_giant']] });
      const lore = { ...real('forbidden_lore_spectral', 'o') };
      const lent = recomputeTypeEffects({ ...s, o: { ...s.o, bf: [...s.o.bf.map(c => (c.id === 'plains' ? { ...c, enchantments: [lore] } : c)), lore] } });
      expect(aiDecide(lent).find(a => a.type === 'ACTIVATE_ABILITY')).toMatchObject({ iid: 'o-plains', tgt: 'o-grizzly_bears' });
      expect(chooseOption({ kind: 'lore', iid: 'o-grizzly_bears', toughness: 2, source: lore, controller: 'o', options: [{ id: 'POWER' }, { id: 'TOUGHNESS' }] }, lent)).toBe('TOUGHNESS');
    });

    it('Drought, Fizzle and Alter Land: only with something to win', () => {
      const cast = position => aiDecide(at(position)).filter(a => a.type === 'CAST_SPELL').map(a => [a.xVal, a.tgt, a.moreTgts, a.hack?.from]);
      expect(cast({ hand: ['drought_spectral'], mana: 'GGG', p: ['island', 'forest'] })).toEqual([[1, null, undefined, undefined]]);
      expect(cast({ hand: ['fizzle'], mana: 'GGG', o: ['castle'], p: ['castle', 'crusade'] })).toEqual([[2, 'castle', ['crusade'], undefined]]);
      expect(cast({ hand: ['fizzle'], mana: 'GG', o: ['castle'], p: ['castle'] })).toEqual([]);
      expect(cast({ hand: ['alter_land'], mana: 'GGGGG', p: ['swamp', 'badlands', 'forest', 'black_knight'] })).toEqual([[2, 'swamp', ['badlands'], 'Swamp']]);
    });
  });

  describe('Red cards with rules of their own', () => {
    const casts = position => aiDecide(at(position)).filter(a => a.type === 'CAST_SPELL').map(a => [a.iid.replace('hand-', ''), a.tgt, ...(a.moreTgts ?? []), ...(a.kicked ? [a.kicked] : [])]);

    it('burn with an X takes the mana that may pay for it', () => {
      const x = (id, mana, over) => aiDecide(at({ hand: [id], mana, pLife: 3, ...over })).filter(a => a.type === 'CAST_SPELL').map(a => a.xVal);
      expect([x('fireblast_spectral', 'RRGG'), x('prismatic_blast', 'RRRUU'), x('fireblast_spectral', 'RUUU')]).toEqual([[3], [3], []]);
      expect(x('shock_wave', 'RRUG', { pLife: 20, p: ['llanowar_elves', 'grizzly_bears'] })).toEqual([2]);
    });

    it('Plasma Balls: the way that kills the most', () => {
      const position = { hand: ['plasma_balls'], mana: 'RRRBG' };
      expect(casts({ ...position, p: ['hill_giant'] })).toEqual([['plasma_balls', 'hill_giant']]);
      expect(casts({ ...position, p: ['grizzly_bears', 'savannah_lions'] })[0].slice().sort()).toEqual(['B', 'grizzly_bears', 'plasma_balls', 'savannah_lions']);
      expect(casts({ ...position, mana: 'RRR', p: ['grizzly_bears', 'savannah_lions'] })[0]).toHaveLength(2);
    });

    it('Grenade: the most for the first creature, the small ones for the others', () => {
      expect(casts({ hand: ['grenade'], mana: 'RRR', p: ['llanowar_elves', 'hill_giant'] })).toEqual([['grenade', 'hill_giant', 'llanowar_elves', 'p']]);
      expect(casts({ hand: ['grenade'], mana: 'RRR', p: ['craw_wurm'] })).toEqual([]);
    });

    it('Orcish Flamethrower: not at the cost of its own life', () => {
      const position = { hand: ['orcish_flamethrower'], mana: 'RRRR', p: ['hill_giant', 'gray_ogre'] };
      expect(casts(position)).toHaveLength(1);
      expect(casts({ ...position, oLife: 7 })).toEqual([]);
      expect(casts({ ...position, oLife: 6, pLife: 3 })).toHaveLength(1);
    });

    it('Energy Boost: to win the duel', () => {
      const position = { hand: ['energy_boost'], mana: 'R', phase: PHASE.COMBAT_AFTER_BLOCKERS, o: ['hill_giant', 'goblin_foresters'], fights: [['o-hill_giant']] };
      expect(casts({ ...position, pLife: 5 })).toEqual([['energy_boost', 'o-hill_giant']]);
      expect(casts(position)).toEqual([]);
    });

    it('Keldon Walker: past a blocker, with a land that no card needs', () => {
      const position = { o: ['keldon_walker', 'forest'], p: ['forest', 'wall_of_stone'] };
      const taps = more => aiDecide(at({ ...position, ...more })).filter(a => a.type === 'ACTIVATE_ABILITY').map(a => a.sacIid);
      expect([taps(), taps({ hand: ['llanowar_elves'], landsPlayed: 1 }).length, taps({ p: ['wall_of_stone'] })]).toEqual([['o-forest'], 0, []]);
    });

    it('Mana Beetle: for a card that is out of reach', () => {
      const s = at({ hand: ['juzam_djinn'], mana: 'B' });
      const used = gy => aiDecide({ ...s, o: { ...s.o, gy } }).filter(a => a.type === 'ACTIVATE_ABILITY').map(a => a.iid);
      expect([used([real('mana_beetle', 'o')]), used([])]).toEqual([['o-mana_beetle'], []]);
    });

    it('Starburst: against a burn spell', () => {
      const facing = (id, xVal) => plays({ hand: ['starburst'], mana: 'RRR', active: 'p', o: ['craw_wurm'], stack: [{ id: 'x', card: real(id), caster: 'p', targets: ['o-craw_wurm'], xVal }] });
      expect([facing('fireball', 5), facing('fireball', 2)]).toEqual([[['starburst', 'o-craw_wurm']], []]);
    });
  });

  describe('Blue cards with rules of their own', () => {
    const answers = (choice, s) => chooseOption({ controller: 'o', ...choice, options: choice.options.map(id => ({ id })) }, s);
    it('doesn\'t set mana aside for a card in a color it can\'t make', () => {
      expect(plays({ hand: ['white_dolphin', 'scryb_sprites', 'craw_wurm'], mana: 'UU' })).toEqual([['white_dolphin', null]]);
      expect(plays({ hand: ['grizzly_bears', 'merfolk_of_the_pearl_trident', 'mons_goblin_raiders'], mana: 'UG' }).map(([id]) => id)).toEqual(['grizzly_bears']);
    });
    it('Imprison, Illusion and Copy Enchantment: on the player\'s best creature', () => {
      expect(plays({ hand: ['imprison_spectral'], mana: 'U', p: ['serra_angel', 'savannah_lions'] })).toEqual([['imprison_spectral', 'serra_angel']]);
      expect(plays({ hand: ['illusion'], mana: 'UUU', p: ['serra_angel', 'savannah_lions'], o: ['craw_wurm'] })).toEqual([['illusion', 'serra_angel']]);
      const copy = o => plays({ hand: ['copy_enchantment'], mana: 'UUU', ...o });
      expect(copy({ p: ['crusade'], o: ['savannah_lions', 'white_knight'] })).toEqual([['copy_enchantment', 'crusade']]);
      expect(copy({ p: ['crusade', 'savannah_lions'], o: ['craw_wurm'] })).toEqual([]);
      expect(copy({})).toEqual([]);
    });
    it('Copy Enchantment: picks what the Aura goes on', () => {
      const s = at({ p: ['serra_angel', 'savannah_lions'], o: [real('control_magic', 'o', { iid: 'copy' }), 'craw_wurm'] });
      expect(answers({ kind: 'copyHost', iid: 'copy', options: ['savannah_lions', 'serra_angel', 'o-craw_wurm'] }, s)).toBe('serra_angel');
    });
    it('Illusions of Grandeur: only with little life left', () => {
      const casts = life => { const s = at({ hand: ['illusions_of_grandeur_spectral'], mana: 'U' }); return aiDecide({ ...s, o: { ...s.o, life } }).filter(a => a.type === 'CAST_SPELL').length; };
      expect([casts(6), casts(15)]).toEqual([1, 0]);
    });
    it('Illusion: pays life while it has plenty, then mana, then nothing', () => {
      const s = (life, mana = '') => { const x = at({ o: ['craw_wurm'], mana }); return { ...x, o: { ...x.o, life } }; };
      const pays = (amount, state) => answers({ kind: 'toll', iid: 'o-craw_wurm', amount, options: [...Array(amount + 1).keys()].map(String).concat('NO') }, state);
      expect([pays(2, s(20)), pays(2, s(5, 'GG')), pays(2, s(3)), pays(30, s(60))]).toEqual(['2', '0', 'NO', 'NO']);
    });
    it('Imprison: pays to keep the player\'s creature away, never its own', () => {
      const s = (who, mana) => { const x = at({ mana }); return { ...x, [who]: { ...x[who], exile: [real('serra_angel', who, { heldBy: 'jail' })] } }; };
      const pays = x => answers({ kind: 'ransom', iid: 'jail', options: ['PAY', 'NO'] }, x);
      expect([pays(s('p', 'UU')), pays(s('p', 'U')), pays(s('o', 'UU'))]).toEqual(['PAY', 'NO', 'NO']);
    });
    it('Color Hack: the word that does the most', () => {
      const cast1 = o => aiDecide(at({ hand: ['color_hack'], mana: 'U', ...o })).find(a => a.type === 'CAST_SPELL');
      expect(cast1({ p: ['drudge_skeletons', 'swamp'] })).toMatchObject({ tgt: 'drudge_skeletons', hack: { place: 'cost:0:B' } });
      expect(cast1({ p: ['forest'], o: ['bog_wraith'] })).toMatchObject({ tgt: 'o-bog_wraith', hack: { place: 'walk:SWAMPWALK', to: 'Forest' } });
      expect(cast1({ p: ['grizzly_bears'] })).toBe(undefined);
    });
    it('Magic Marker: finishes a creature off or makes its own grow', () => {
      const cast1 = o => aiDecide(at({ hand: ['magic_marker'], mana: 'U', ...o })).find(a => a.type === 'CAST_SPELL');
      expect(cast1({ p: [real('hill_giant', 'p', { counters: { M1M1: 1 } })] })).toMatchObject({ tgt: 'hill_giant', mark: { kind: 'M1M1', by: 2 } });
      expect(cast1({ o: [real('hill_giant', 'o', { counters: { P1P1: 1 } })] })).toMatchObject({ tgt: 'o-hill_giant', mark: { kind: 'P1P1', by: 2 } });
      expect(cast1({ p: ['hill_giant'] })).toBe(undefined);
    });
    it('Urza\'s Spectral Shift: for a card in colors that its lands don\'t make', () => {
      let s = at({ hand: ['urzas_spectral_shift', 'hill_giant'], mana: 'UUUUU' });
      s = aiDecide(s).reduce(duelReducer, s);
      while (s.stack.length || s.pendingChoice) s = duelReducer(s, s.pendingChoice ? { type: 'RESOLVE_CHOICE', optionId: chooseOption(s.pendingChoice, s) } : { type: 'RESOLVE_STACK' });
      const next = aiDecide({ ...s, priorityWindow: false });
      expect(next.find(a => a.type === 'CAST_SPELL')?.iid).toBe('hand-hill_giant');
      expect(plays({ hand: ['urzas_spectral_shift', 'white_dolphin'], mana: 'UUU' })).toEqual([['white_dolphin', null]]);
    });
    it('Tadpole: turns into a frog against flyers', () => {
      const used = o => aiDecide(at({ o: ['tadpole'], ...o })).filter(a => a.type === 'ACTIVATE_ABILITY').length;
      expect([used({ p: ['air_elemental'] }), used({ p: ['hill_giant'] })]).toEqual([1, 0]);
    });
  });

  describe('Blue cards', () => {
    it('sorceries: only when they hurt the player more', () => {
      expect(plays({ hand: ['great_flood'], mana: 'UUUUU', p: ['craw_wurm', 'hill_giant'], o: ['air_elemental'] })).toEqual([['great_flood', null]]);
      expect(plays({ hand: ['great_flood'], mana: 'UUUUU', o: ['craw_wurm'], p: ['air_elemental'] })).toEqual([]);
      expect(plays({ hand: ['mass_unsummon'], mana: 'UUUU', p: ['craw_wurm', 'hill_giant'] })).toEqual([['mass_unsummon', null]]);
      expect(plays({ hand: ['mass_unsummon'], mana: 'UUUU', o: ['craw_wurm'], p: ['grizzly_bears'] })).toEqual([]);
      expect(plays({ hand: ['psychic_ripple'], mana: 'UU', p: ['conversion'] })).toEqual([['psychic_ripple', 'p']]);
      expect(plays({ hand: ['psychic_ripple'], mana: 'UU' })).toEqual([]);
    });

    it('Mass Twiddle: after its own attack', () => {
      const s = phase => ({ hand: ['mass_twiddle'], mana: 'UUUU', phase, o: [real('craw_wurm', 'o', { tapped: true })], p: ['hill_giant'] });
      expect([plays(s(PHASE.MAIN_1)), plays(s(PHASE.MAIN_2))]).toEqual([[], [['mass_twiddle', null]]]);
    });

    it('Daydream: to burn a player whose creatures are tapped', () => {
      const s = n => ({ hand: ['daydream'], mana: 'U', p: Array.from({ length: n }, (_, i) => real('grizzly_bears', 'p', { iid: `b${i}`, tapped: true })) });
      const casts = n => aiDecide({ ...at(s(n)), ruleset: RULESETS.CLASSIC }).filter(a => a.type === 'CAST_SPELL').length;
      expect([casts(3), casts(1)]).toEqual([1, 0]);
    });

    it('Sayers\' Influence: leaves the player the worst card', () => {
      expect(plays({ hand: ['sayers_influence'], mana: 'UU', p: [], pLib: ['forest', 'craw_wurm'] })).toEqual([['sayers_influence', 'p']]);
      const s = at({ p: Array(6).fill('forest').map((id, i) => real(id, 'p', { iid: `f${i}` })) });
      const lib = ['craw_wurm', 'island', 'grizzly_bears'].map(id => real(id));
      expect(chooseOption({ kind: 'sayers', controller: 'o', owner: 'p', options: lib.map(c => ({ id: c.iid })) }, { ...s, p: { ...s.p, lib } })).toBe('island');
    });

    it('Updraft, Sultanic Ardor, Mental Agility, Magpie', () => {
      expect([plays({ hand: ['updraft_spectral'], mana: 'U', o: ['hill_giant'], p: ['air_elemental'] }).length, plays({ hand: ['updraft_spectral'], mana: 'U', o: ['air_elemental'], p: ['hill_giant'] }).length]).toEqual([1, 0]);
      const ardor = small => { const s = at({ hand: ['sultanic_ardor'], mana: 'U' }); return aiDecide({ ...s, o: { ...s.o, lib: [...s.o.lib, ...Array(small).fill(real('white_dolphin', 'o'))] } }).filter(a => a.type === 'CAST_SPELL').length; };
      expect([ardor(4), ardor(0)]).toEqual([1, 0]);
      expect(plays({ hand: ['mental_agility'], mana: 'UU' })).toHaveLength(1);
      expect([plays({ hand: ['magpie'], mana: 'UUUU' }).length, plays({ hand: ['magpie'], mana: 'UUUU', p: ['juggernaut'] }).length]).toEqual([0, 1]);
    });

    it('abilities: Storm Cloud, the Mages and Twiddlebug', () => {
      expect(uses({ mana: 'B', o: ['storm_cloud'], p: ['serra_angel', real('phantom_monster', 'p', { damage: 1 })] })).toEqual([['o-storm_cloud', 'phantom_monster']]);
      expect(uses({ o: ['mage_of_the_white_lodge', 'white_knight'], p: ['hill_giant'] })).toEqual([['o-mage_of_the_white_lodge', 'o-white_knight']]);
      expect(uses({ o: ['mage_of_the_hidden_way', 'scathe_zombies'], p: ['hill_giant', 'forest'] })).toEqual([['o-mage_of_the_hidden_way', 'o-scathe_zombies']]);
      expect(uses({ active: 'p', phase: PHASE.UPKEEP, o: ['twiddlebug'], p: ['forest', 'juggernaut'] })).toEqual([['o-twiddlebug', 'juggernaut']]);
    });

    it('pays with the mana that Dolphin King adds', () => {
      const s = at({ hand: ['air_elemental'], mana: 'UU', o: ['dolphin_king', 'white_dolphin'] });
      expect(aiDecide(s).filter(a => a.type === 'CAST_SPELL')).toHaveLength(1);
    });
  });

  describe('Black cards', () => {
    it('spells and enchantments: only when they hurt the player more', () => {
      const all = { mana: 'BBBBBUUU' };
      const casts = (hand, position) => plays({ ...all, hand: [hand], ...position }).length;
      const crowd = ['grizzly_bears', 'white_knight', 'scryb_sprites'];
      for (const id of ['deathshriek', 'satans_reward', 'starvation']) expect([id, casts(id, { p: crowd }), casts(id, { o: crowd, p: ['craw_wurm'] })]).toEqual([id, 1, 0]);
      expect([casts('white_doom', { p: ['white_knight'] }), casts('white_doom', { p: ['hill_giant'] })]).toEqual([1, 0]);
      expect([casts('deadly_inflation', { p: ['forest', 'craw_wurm'] }), casts('deadly_inflation', { p: ['mountain'] })]).toEqual([1, 0]);
      expect([casts('lunacy', { p: ['royal_assassin'] }), casts('lunacy', { o: ['royal_assassin'], p: ['royal_assassin'] })]).toEqual([1, 0]);
      expect(plays({ ...all, hand: ['injury'], p: ['craw_wurm', 'royal_assassin'] })).toEqual([['injury', 'royal_assassin']]);
    });

    it('Cremation: pays for something blue', () => {
      const s = at({ hand: ['cremation', 'air_elemental'], mana: 'BBUU' });
      s.o.gy = [real('craw_wurm', 'o')];
      const casts = state => aiDecide(state).filter(a => a.type === 'CAST_SPELL').map(a => [a.iid, a.additionalCostIid]);
      expect(casts(s)[0]).toEqual(['hand-cremation', 'o-craw_wurm']);
      expect(casts({ ...s, o: { ...s.o, hand: s.o.hand.slice(0, 1) } })).toEqual([]);
    });

    it('abilities: Vile Incantation, the Imp, the Vulture and Soul Sucker', () => {
      expect(uses({ mana: 'BBBB', o: ['vile_incantation', 'grizzly_bears'], p: ['white_knight', 'black_knight', 'hill_giant'] })).toEqual([['o-vile_incantation', null]]);
      expect(uses({ mana: 'BBBB', o: ['vile_incantation', 'grizzly_bears'], p: ['craw_wurm'] })).toEqual([]);
      expect(uses({ o: ['imp_of_the_iron_hooves', 'air_elemental'], p: ['giant_spider'] })).toEqual([['o-imp_of_the_iron_hooves', 'o-air_elemental']]);
      const inFight = { active: 'p', phase: PHASE.COMBAT_AFTER_BLOCKERS, fights: [['craw_wurm', 'o-soul_sucker']], p: ['craw_wurm'] };
      expect(uses({ ...inFight, o: ['soul_sucker', 'llanowar_elves'] })).toEqual([['o-soul_sucker', null]]);
      expect(uses({ ...inFight, o: ['soul_sucker'] })).toEqual([]);
    });

    it('the red cards: when it casts them, and what it uses them on', () => {
      const casts = (hand, position) => plays({ mana: 'RRRRRR', hand: [hand], ...position });
      expect(casts('air_turbulence', { p: ['hill_giant', 'serra_angel'] })).toEqual([['air_turbulence', 'serra_angel']]);
      expect([casts('incessant_tomtoms', { p: ['white_knight'] }).length, casts('incessant_tomtoms', { p: ['hill_giant'] }).length]).toEqual([1, 0]);
      expect([casts('spontaneous_combustion_spectral', { p: ['hill_giant', 'grizzly_bears'] }).length, casts('spontaneous_combustion_spectral', { o: ['hill_giant'], p: ['wall_of_stone'] }).length]).toEqual([1, 0]);
      expect([casts('stream_of_destruction', { p: ['juggernaut'] }).length, casts('stream_of_destruction', { o: ['juggernaut'] }).length]).toEqual([1, 0]);
      expect(uses({ o: ['efreet'], p: ['scryb_sprites'], mana: 'G' })).toEqual([['o-efreet', 'scryb_sprites']]);
      expect(uses({ active: 'p', phase: PHASE.UPKEEP, o: ['bog_orcs'], p: ['forest'] })).toEqual([['o-bog_orcs', 'forest']]);
      expect(uses({ active: 'p', phase: PHASE.END, o: ['prometheus'] })).toEqual([['o-prometheus', 'p']]);
      const blocks = { active: 'p', phase: PHASE.COMBAT_AFTER_BLOCKERS };
      expect(uses({ ...blocks, fights: [['hill_giant', 'o-grizzly_bears']], p: ['hill_giant'], o: ['avatvian_fakir', 'grizzly_bears'], mana: 'R' })).toEqual([['o-avatvian_fakir', 'o-grizzly_bears']]);
      expect(uses({ ...blocks, fights: [['grizzly_bears', 'o-black_knight']], p: ['grizzly_bears'], o: ['dusk_gargoyle', 'black_knight'], mana: 'B' })).toEqual([]);
      const s = at({ hand: ['hill_giant'], mana: 'GRR', o: ['goblin_foresters'] });
      expect(aiDecide(s).filter(a => a.type === 'ACTIVATE_ABILITY')).toEqual([]);
      const rich = at({ hand: ['groaning_demon'], mana: 'GRRRB', o: ['goblin_foresters'] });
      expect(aiDecide(rich).filter(a => a.type === 'ACTIVATE_ABILITY').map(a => a.sacIid)).toEqual(['land0']);
    });

    it('Martyr, Wall of Death, Avenger and Ophion', () => {
      const inFight = (blocker, o, p = 'hill_giant') => ({ active: 'p', phase: PHASE.COMBAT_AFTER_BLOCKERS, fights: [[p, `o-${blocker}`]], p: [p], o });
      expect(uses(inFight('serra_angel', ['martyr', 'serra_angel'], 'craw_wurm'))).toEqual([['o-martyr', 'o-serra_angel']]);
      expect(uses(inFight('llanowar_elves', ['martyr', 'llanowar_elves']))).toEqual([]);
      expect(uses({ ...inFight('wall_of_death', ['wall_of_death']), p: ['hill_giant', 'royal_assassin'] })).toEqual([['o-wall_of_death', 'royal_assassin']]);
      const s = at({ o: ['avenger'], p: ['hill_giant', 'grizzly_bears'] });
      s.turnState = { ...s.turnState, killers: [{ by: 'grizzly_bears', who: 'p' }] };
      expect(aiDecide(s).filter(a => a.type === 'ACTIVATE_ABILITY').map(a => a.tgt)).toEqual(['grizzly_bears']);
      expect(uses({ active: 'p', phase: PHASE.END, o: ['ophion', 'grizzly_bears'] })).toEqual([['o-ophion', 'o-ophion']]);
    });

    it('Great Flood: its lands make blue mana that turn, whatever they are', () => {
      const position = { hand: ['air_elemental'], mana: 'RRRRR' };
      const s = at(position);
      expect(aiDecide({ ...s, o: { ...s.o, deepWater: true } }).some(a => a.type === 'CAST_SPELL')).toBe(true);
      expect(plays(position)).toEqual([]);
    });

    it('its answers: Lesser Black Demon and White Doom', () => {
      const demon = real('lesser_black_demon', 'o');
      const asked = (o, oLife, kind = 'demonToll') => { const s = at({ o, oLife }); return chooseOption({ kind, controller: 'o', source: demon, options: [...s.o.bf, { iid: 'NONE' }].map(c => ({ id: c.iid })) }, s); };
      expect([asked([demon, 'llanowar_elves'], 20), asked([demon], 20), asked([demon], 4)]).toEqual(['o-llanowar_elves', 'NONE', 'o-lesser_black_demon']);
      expect(asked(['savannah_lions'], 20, 'whiteDoom')).toBe('NONE');
    });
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

  it('the cards that change the rules for everybody', () => {
    const has = (id, position) => plays({ hand: [id], mana: 'WWWWUUUUUBBBBRRRRGGGG', ...position }).length;
    const small = ['llanowar_elves', 'scryb_sprites', 'savannah_lions'];
    expect([has('simplicity', { o: small, p: ['craw_wurm', 'serra_angel'] }), has('simplicity', { p: small, o: ['craw_wurm'] })]).toEqual([1, 0]);
    expect([has('shift', { p: ['ornithopter', 'wall_of_stone'], o: ['grizzly_bears'] }), has('shift', { o: ['wall_of_stone'] })]).toEqual([1, 0]);
    expect([['forest', 'grizzly_bears', 'craw_wurm'], ['forest']].map(p => plays({ hand: ['mana_inversion'], mana: 'RRWW', p }).length)).toEqual([1, 0]);
    const dawn = who => { const s = at({ hand: ['dawn_of_the_dead_spectral'], mana: 'WWBB' }); s[who].gy = ['craw_wurm', 'hill_giant'].map(id => real(id, who)); return aiDecide(s).filter(a => a.type === 'CAST_SPELL').length; };
    expect([dawn('o'), dawn('p')]).toEqual([1, 0]);
    expect([has('earth_stone', {}), plays({ hand: ['earth_stone', 'hill_giant'], mana: 'RR' })]).toEqual([0, [['earth_stone', null]]]);
    expect([has('punishment', { o: ['white_knight', 'black_knight'], p: ['hill_giant'] }), has('punishment', { p: ['white_knight', 'black_knight'] })]).toEqual([1, 0]);
    expect([has('sift_spectral', { p: ['juggernaut'] }), has('sift_spectral', { o: ['juggernaut'] })]).toEqual([1, 0]);
    expect(plays({ hand: ['copy_chaos'], mana: 'UURG', p: ['great_bearded_hulker', 'craw_wurm'] })).toEqual([['copy_chaos', 'great_bearded_hulker']]);
    expect(plays({ hand: ['color_blindness', 'craw_wurm'], mana: 'WBUUUU' }).map(([id]) => id)).toContain('color_blindness');
  });

  it('Swarm: kicked as often as the mana allows', () => {
    const kicks = mana => aiDecide(at({ hand: ['swarm'], mana })).filter(a => a.type === 'CAST_SPELL').map(a => a.kicked);
    expect([kicks('GWGWGWG'), kicks('GWW')]).toEqual([['GWGW'], [undefined]]);
  });

  it('Mana Explosion and Multichannel: only for a card out of reach', () => {
    const first = (hand, mana, over = {}) => aiDecide({ ...at({ hand, mana }), ...over }).find(a => a.type === 'CAST_SPELL')?.iid;
    expect([first(['mana_explosion', 'serra_angel'], 'BRUUU'), first(['mana_explosion', 'grizzly_bears'], 'BRU')]).toEqual(['hand-mana_explosion', undefined]);
    expect([first(['multichannel', 'serra_angel'], 'BGWW'), first(['multichannel', 'colossus_of_sardia'], 'BGW')]).toEqual(['hand-multichannel', undefined]);
    const s = at({ hand: ['serra_angel'], mana: 'WWW' });
    const paid = aiDecide({ ...s, o: { ...s.o, multichannel: 0 } });
    expect(paid.filter(a => a.type === 'USE_CHANNEL').map(a => a.color)).toEqual(['W', 'W']);
    expect(paid.some(a => a.type === 'CAST_SPELL')).toBe(true);
  });

  it('Undo counters, and Healing Potion saves a creature or gains life', () => {
    const stack = [{ id: 'x', card: real('craw_wurm'), caster: 'p', targets: [], xVal: 1 }];
    expect(plays({ hand: ['undo_spectral'], mana: 'RWUUU', active: 'p', stack })).toEqual([['undo_spectral', 'x']]);
    expect(plays({ hand: ['healing_potion'], mana: 'GW', oLife: 4 })).toHaveLength(1);
    const bolt = [{ id: 'x', card: real('lightning_bolt'), caster: 'p', targets: ['o-serra_angel'], xVal: 1 }];
    const hurt = [real('serra_angel', 'o', { damage: 2 })];
    expect(plays({ hand: ['healing_potion'], mana: 'GW', active: 'p', o: hurt, stack: bolt })).toEqual([['healing_potion', 'o-serra_angel']]);
  });

  it('the cards that ask for a choice: cast when they help', () => {
    const has = (id, position) => plays({ hand: [id], mana: 'WWWUUUBBBRRRGGG', ...position }).length;
    expect([has('antiredundancy_coil', { p: ['howling_mine', 'howling_mine'].map((id, i) => real(id, 'p', { iid: `m${i}` })), mana: 'WB' }), has('antiredundancy_coil', {})]).toEqual([1, 0]);
    expect([has('weakstone_spectral', { p: ['craw_wurm'] }), has('weakstone_spectral', { o: ['craw_wurm'] })]).toEqual([1, 0]);
    expect([has('ruin', { o: ['prodigal_sorcerer'] }), has('ruin', { o: ['craw_wurm'] })]).toEqual([1, 0]);
    expect([has('paxins_gauntlets', { o: ['grizzly_bears', 'hill_giant'] }), has('paxins_sword', { o: ['wall_of_wood'] })]).toEqual([1, 0]);
    expect([has('empathy', {}), has('soulitude', { p: ['karma'] }), has('soulitude', { o: ['karma'] })]).toEqual([1, 1, 0]);
    expect([has('chain_reaction', { o: ['craw_wurm'], p: ['hill_giant'] }), has('chain_reaction', { o: ['hill_giant'], p: ['craw_wurm'] })]).toEqual([1, 0]);
    expect([has('population_control', { p: ['craw_wurm', 'serra_angel'] }), has('population_control', { o: ['craw_wurm', 'serra_angel'] })]).toEqual([1, 0]);
    expect([has('psychic_storm', { p: ['craw_wurm', 'serra_angel', 'juggernaut'], mana: 'GGUUU' }), has('psychic_storm', { o: ['craw_wurm'] })]).toEqual([1, 0]);
    expect([has('landfall', { p: ['serra_angel'] }), has('landfall', { p: ['serra_angel'], mana: 'UBUBU' }), has('unruly_summons', {})]).toEqual([1, 0, 1]);
    expect(plays({ hand: ['virus'], mana: 'UB', p: ['craw_wurm', 'grizzly_bears', 'serra_angel'], o: [] })).toHaveLength(1);
    const number = aiDecide(at({ hand: ['lucky_number'], mana: 'GUUUUU', o: ['hill_giant'], p: ['serra_angel'] })).find(a => a.type === 'CAST_SPELL');
    expect(number?.xVal ?? number?._xVal).toBe(3);
  });

  it('the cards that ask for a choice: what it answers', () => {
    const play = (id, position) => {
      let s = at({ hand: [id], ...position });
      s = duelReducer({ ...s, o: { ...s.o, mana: RICH } }, { type: 'CAST_SPELL', who: 'o', iid: `hand-${id}`, tgt: null });
      while (s.stack.length || s.pendingChoice) s = duelReducer(s, s.pendingChoice ? { type: 'RESOLVE_CHOICE', optionId: chooseOption(s.pendingChoice, s) } : { type: 'RESOLVE_STACK' });
      return s;
    };
    const wearer = (id, o) => play(id, { o }).o.bf.find(c => c.id === id).equipsIid;
    expect([wearer('paxins_sword', ['grizzly_bears', 'serra_angel']), wearer('paxins_winged_boots', ['hill_giant', 'serra_angel']), wearer('paxins_gauntlets', ['grizzly_bears', 'serra_angel'])])
      .toEqual(['o-serra_angel', 'o-hill_giant', 'o-grizzly_bears']);
    expect(play('voodoo_doll_spectral', {}).o.bf.find(c => c.id === 'voodoo_doll_spectral').hexesIid).toBe('p');
    const land = play('landfall', { mana: 'UUUUUBBBBB', p: ['serra_angel', 'grizzly_bears'] });
    expect([land.p.bf.map(c => c.id), land.o.bf.length]).toEqual([[], 4]);
    const summons = at({});
    const lib = ['craw_wurm', 'grizzly_bears', 'serra_angel'].map(id => real(id, 'p', { iid: `l-${id}` }));
    const choice = first => chooseOption({ kind: 'summons', controller: 'o', first, options: lib.map(c => ({ id: c.iid })) }, { ...summons, p: { ...summons.p, lib } });
    expect([choice(null), choice('x')]).toEqual(['l-serra_angel', 'l-grizzly_bears']);
  });

  it('the abilities of the cards that ask for a choice', () => {
    expect(uses({ o: ['bricklayer', 'craw_wurm'], p: ['hill_giant'] })).toEqual([['o-bricklayer', 'hill_giant']]);
    expect(uses({ o: ['distracting_imp', 'craw_wurm'], mana: 'U', p: ['hill_giant'] })).toEqual([['o-distracting_imp', 'hill_giant']]);
    const bolt = [{ id: 'x', card: real('lightning_bolt'), caster: 'p', targets: ['o'], xVal: 1 }];
    expect(uses({ o: ['lightning_rod'], active: 'p', stack: bolt })).toEqual([['o-lightning_rod', 'lightning_bolt']]);
    const gloves = real('paxins_gauntlets', 'o', { equipsIid: 'o-grizzly_bears' });
    const lifts = pLife => { const s = recomputeTypeEffects(at({ o: ['grizzly_bears', 'hill_giant', gloves], p: ['wall_of_wood'], pLife })); return aiDecide(s).filter(a => a.type === 'ACTIVATE_ABILITY').map(a => a.tgt); };
    expect([lifts(5), lifts(20)]).toEqual([['o-hill_giant'], []]);
  });

  it('the hard cards: cast when they help', () => {
    const attack = { active: 'p', phase: PHASE.COMBAT_AFTER_ATTACKERS };
    expect(plays({ hand: ['high_treason'], mana: 'UURR', p: ['craw_wurm', 'hill_giant'], fights: [['craw_wurm'], ['hill_giant']], ...attack })).toEqual([['high_treason', 'craw_wurm']]);
    expect(plays({ hand: ['battle_swap'], mana: 'WWUURR', o: ['serra_angel'], p: ['craw_wurm'], fights: [['craw_wurm', 'o-serra_angel']], active: 'p', phase: PHASE.COMBAT_AFTER_BLOCKERS })).toEqual([['battle_swap', 'o-serra_angel']]);
    expect(plays({ hand: ['brainwash_spectral'], mana: 'GUBBB', p: ['craw_wurm', 'grizzly_bears'] })).toEqual([['brainwash_spectral', 'craw_wurm']]);
    const semaphore = aiDecide(at({ hand: ['semaphore'], mana: 'WUU', p: ['craw_wurm', 'hill_giant', 'grizzly_bears', 'ornithopter'] })).find(a => a.type === 'CAST_SPELL');
    expect([semaphore.tgt, semaphore.tgt2]).toEqual(['craw_wurm', 'hill_giant']);
    const twist = (o, p) => plays({ hand: ['mind_twister'], mana: 'GGUU', o, p }).length;
    expect([twist(['grizzly_bears'], ['serra_angel', 'craw_wurm']), twist(['serra_angel'], ['grizzly_bears'])]).toEqual([1, 0]);
    const bolt = target => [{ id: 'x', card: real('lightning_bolt'), caster: 'p', targets: [target], xVal: 1 }];
    const pipe = stack => plays({ hand: ['pipe'], mana: 'UUU', o: ['serra_angel', 'hill_giant'], p: ['hill_giant'], stack: stack ?? bolt('o-hill_giant'), active: 'p' });
    expect(pipe()).toEqual([['pipe', 'x']]);
  });

  it('the hard cards: what it answers', () => {
    const asked = (choice, position) => { const s = at(position); return chooseOption({ controller: 'o', ...choice, options: choice.ids.map(id => ({ id })) }, s); };
    // Only a guard that survives, and doesn't kill the AI's own attacker, is worth it.
    const raid = { o: ['craw_wurm', 'wall_of_stone', 'grizzly_bears'], fights: [['o-craw_wurm']], phase: PHASE.COMBAT_BLOCKERS };
    const betrayed = { kind: 'betrayed', iid: 'o-craw_wurm', ids: ['o-wall_of_stone', 'o-grizzly_bears', 'NONE'] };
    expect([asked(betrayed, raid), asked(betrayed, { ...raid, oLife: 6 })]).toEqual(['o-wall_of_stone', 'o-wall_of_stone']);
    expect(asked({ ...betrayed, ids: ['o-grizzly_bears', 'NONE'] }, raid)).toBe('NONE');
    const incite = { kind: 'incite', side: 'p', blocks: false, source: { iid: 'x' }, ids: ['grizzly_bears', 'craw_wurm', 'NONE'] };
    expect(asked(incite, { o: ['wall_of_stone', 'hill_giant'], p: ['grizzly_bears', 'craw_wurm'] })).toBe('grizzly_bears');
  });

  it('plays what it may play from exile, and the player\'s Discovered Country gives it mana', () => {
    const lent = at({ mana: 'RRRR' });
    lent.p.exile = [{ ...real('hill_giant'), playBy: 'o' }];
    const cast = aiDecide(lent).filter(a => a.type !== 'RESOLVE_STACK');
    expect(cast.at(-1)).toMatchObject({ type: 'CAST_SPELL', iid: 'hill_giant' });
    expect(cast.reduce((s, a) => duelReducer(s, a), lent).stack).toHaveLength(1);
    const country = tapped => uses({ hand: ['hill_giant'], mana: 'RRR', p: [real('discovered_country', 'p', { tapped })] });
    expect([country(true), country(false)]).toEqual([[['discovered_country', null]], []]);
  });

  it('Unnatural Selection: casts the card at a good target, or lets it go', () => {
    const plan = (id, position) => { const s = at(position); s.o.lib = [real(id, 'o')]; return freeCastPlan({ kind: 'freeCast', controller: 'o', iid: `o-${id}`, options: [{ id: 'PLAY' }, { id: 'NO' }] }, s, () => ['craw_wurm', 'o-hill_giant']); };
    expect(plan('terror', { o: ['hill_giant'], p: ['craw_wurm'] })).toMatchObject({ optionId: 'PLAY', tgt: 'craw_wurm' });
  });

  it('the last cards: cast when they help', () => {
    const has = (id, position) => plays({ hand: [id], mana: 'WWUUBBBBRRGG', ...position });
    expect(has('changeling', { o: ['grizzly_bears'], p: ['craw_wurm'] })).toEqual([['changeling', 'craw_wurm']]);
    expect(has('polymorph_spectral', { p: ['craw_wurm'], mana: 'RRRR' })).toEqual([['polymorph_spectral', 'craw_wurm']]);
    const meld = aiDecide(at({ hand: ['fusion'], mana: 'UURRR', p: ['craw_wurm', 'serra_angel', 'grizzly_bears'] })).find(a => a.type === 'CAST_SPELL');
    // The flyer would be worse with the Wurm's strength.
    expect([meld?.tgt, meld?.tgt2].sort()).toEqual(['grizzly_bears', 'serra_angel']);
    expect(plays({ hand: ['stunt_double', 'grizzly_bears'], mana: 'GU', o: ['hill_giant'], p: ['craw_wurm'], fights: [['craw_wurm', 'o-hill_giant']], active: 'p', phase: PHASE.COMBAT_AFTER_BLOCKERS })).toEqual([['stunt_double', 'craw_wurm']]);
    const swap = (o, p, more) => has('spectral_chaos', { o, p, ...more }).length;
    expect([swap([], ['craw_wurm', 'serra_angel', 'hill_giant', 'forest'], { mana: 'WWUUBBRRGG', oLife: 3 }), swap(['craw_wurm', 'serra_angel'], [], { mana: 'WWUUBBRRGG' })]).toEqual([1, 0]);
    expect([has('elrics_oath', {}).length, has('elrics_oath', { p: ['craw_wurm'] }).length]).toEqual([1, 0]);
    expect(has('mox_diamond_spectral', { o: ['undiscovered_country'] })).toHaveLength(1);
    expect(plays({ hand: ['grizzly_bears'], mana: 'G', o: ['undiscovered_country', 'mox_diamond_spectral'] })).toHaveLength(1);
  });

  it('the last cards: what it answers', () => {
    const asked = (choice, position) => { const s = at(position); return chooseOption({ controller: 'o', ...choice, options: choice.ids.map(id => ({ id })) }, s); };
    expect(asked({ kind: 'polymorph', iid: 'craw_wurm', source: real('polymorph_spectral', 'o'), ids: ['land0', 'o-serra_angel'] }, { mana: 'R', o: ['serra_angel'], p: ['craw_wurm'] })).toBe('land0');
    expect(asked({ kind: 'oathPrice', source: real('elrics_oath', 'o'), left: 1, ids: ['o-elrics_oath', 'o-serra_angel', 'o-ornithopter'] }, { o: ['elrics_oath', 'serra_angel', 'ornithopter'] })).toBe('o-ornithopter');
    expect(asked({ kind: 'enqueue', players: ['o'], order: [], ids: ['hand-craw_wurm', 'hand-grizzly_bears'] }, { hand: ['craw_wurm', 'grizzly_bears'] })).toBe('hand-grizzly_bears');
    expect(asked({ kind: 'reform', as: 'changeling', iid: 'x', ids: ['grizzly_bears', 'craw_wurm'] }, { p: ['grizzly_bears', 'craw_wurm'] })).toBe('craw_wurm');
  });
});

describe('Cards that change the rules for everybody', () => {
  const pool = (s, mana) => ({ ...s, p: { ...s.p, mana: { ...EMPTY, ...mana } } });
  const tap = (s, iid, mana) => duelReducer(pool(s, {}), { type: 'TAP_LAND', who: 'p', iid, mana }).p.mana;

  it('Color Blindness: blue, red and green pay for each other, and white and black don\'t', () => {
    const casts = (id, mana, bf = ['color_blindness']) => {
      const s = pool(board(bf), mana);
      const after = duelReducer({ ...s, p: { ...s.p, hand: [real(id)] } }, { type: 'CAST_SPELL', who: 'p', iid: id });
      return after.stack.length ? after.p.mana : null;
    };
    expect(casts('craw_wurm', { U: 2, R: 3, G: 1 })).toMatchObject(EMPTY);
    expect(casts('grizzly_bears', { G: 1, U: 2 })).toMatchObject({ ...EMPTY, U: 1 });
    expect([casts('grizzly_bears', { W: 1, B: 1 }), casts('white_knight', { U: 9 }), casts('grizzly_bears', { U: 2 }, [])]).toEqual([null, null, null]);
  });

  it('Mana Inversion: basic lands make one of two other colors, and the rest {C}', () => {
    const s = board(['mana_inversion', 'island', 'plains', 'bayou']);
    expect(['island', 'plains', 'bayou'].map(iid => landColors(find(s, iid), s))).toEqual([['R', 'G'], ['B', 'R'], ['C']]);
    expect([tap(s, 'island', 'G'), tap(s, 'island', 'U'), tap(s, 'bayou', 'B')]).toMatchObject([{ G: 1, U: 0 }, { R: 1, U: 0 }, { C: 1, B: 0 }]);
  });

  it('Mana Explosion: three colors from each basic land, until end of turn', () => {
    const s = cast(board(['island', 'bayou']), 'mana_explosion');
    expect([tap(s, 'island', 'U'), tap(s, 'bayou', 'B')]).toMatchObject([{ U: 1, W: 1, B: 1 }, { B: 1, G: 0 }]);
    expect(tap(until(until(s, PHASE.CLEANUP), PHASE.UPKEEP), 'island', 'U')).toMatchObject({ U: 1, W: 0 });
  });

  it('the Stones: {1} less, or one mana of the color if there is nothing else to save, for both players', () => {
    const cost = (id, who = 'p') => applyCostTax(getCardById(id).cost, real(id, who), board(['earth_stone', 'earth_stone']));
    expect([cost('hill_giant'), cost('hill_giant', 'o'), cost('lightning_bolt'), cost('stone_rain'), cost('grizzly_bears')]).toEqual(['1R', '1R', '0', '0R', '1G']);
  });

  it('Shift: power and toughness change places, and two of them cancel out', () => {
    expect([size(board(['shift', 'craw_wurm']), 'craw_wurm'), size(board(['shift', real('shift', 'p', { iid: 'b' }), 'craw_wurm']), 'craw_wurm')]).toEqual([[4, 6], [6, 4]]);
    expect(cast(board(['wall_of_wood', 'ornithopter']), 'shift').p.bf.map(c => c.id)).toEqual(['shift']);
  });

  it('Simplicity: 2/2 without color or abilities, and counters still count', () => {
    const s = board(['simplicity', 'goblin_king', 'monss_goblin_raiders', 'serra_angel', real('prodigal_sorcerer', 'p', { counters: { P1P1: 1 } })], ['hill_giant']);
    expect(['goblin_king', 'monss_goblin_raiders', 'serra_angel', 'prodigal_sorcerer', 'o-hill_giant'].map(iid => size(s, iid))).toEqual([[2, 2], [2, 2], [2, 2], [3, 3], [2, 2]]);
    expect([hasKw(find(s, 'serra_angel'), 'FLYING', s), isArt(find(s, 'serra_angel'))]).toEqual([false, true]);
    expect(use(s, 'prodigal_sorcerer', 'o').o.life).toBe(20);
    const gone = recomputeTypeEffects({ ...s, p: { ...s.p, bf: s.p.bf.slice(1) } });
    expect([size(gone, 'monss_goblin_raiders'), isArt(find(gone, 'serra_angel')), use(gone, 'prodigal_sorcerer', 'o').o.life]).toEqual([[2, 2], false, 19]);
  });

  it('Stream of Consciousness: artifacts are as big as they cost, and with Simplicity they are 2/2', () => {
    const s = cast(board(['sol_ring', 'juggernaut', 'mox_ruby', 'grizzly_bears']), 'stream_of_consciousness');
    expect([size(s, 'sol_ring'), size(s, 'juggernaut'), size(s, 'grizzly_bears'), find(s, 'mox_ruby')]).toEqual([[1, 1], [4, 4], [2, 2], undefined]);
    expect(size(cast(s, 'simplicity'), 'sol_ring')).toEqual([2, 2]);
  });

  it('Animate Lands: 1/2 creatures of the colors that they make', () => {
    const s = board(['animate_lands', 'forest', 'bayou', 'strip_mine']);
    expect(['forest', 'bayou', 'strip_mine'].map(iid => [size(s, iid), find(s, iid).colorEff ?? ''])).toEqual([[[1, 2], 'G'], [[1, 2], 'BG'], [[1, 2], '']]);
    expect(isCre(find(s, 'forest')) && isLand(find(s, 'forest'))).toBe(true);
  });

  it('Punishment and Manaddiction: 4 life less one for each color, or for each kind of tapped basic land', () => {
    const punished = (bf, o) => until({ ...board(['punishment', ...bf], o), active: 'o', phase: PHASE.END }, PHASE.DRAW).p.life;
    expect([punished([], []), punished(['white_knight', 'air_elemental', 'hill_giant'], [])]).toEqual([18, 21]);
    const lands = ['island', 'island', 'swamp', 'bayou', 'forest'].map((id, i) => real(id, 'o', { iid: `l${i}`, tapped: id !== 'forest' }));
    const s = until({ ...board(['manaddiction'], lands), active: 'p', phase: PHASE.END }, PHASE.DRAW);
    expect([s.active, s.o.life, s.p.life]).toEqual(['o', 18, 20]);
  });

  it('Equilibrium: fills the hand after the normal draw', () => {
    const library = n => Array.from({ length: n }, (_, i) => real('forest', 'p', { iid: `lib${i}` }));
    const drawn = (hand, bf = []) => {
      const s = board(['equilibrium_spectral', ...bf], [], { active: 'o', phase: PHASE.END });
      return until({ ...s, ruleset: { ...s.ruleset, maxHandSize: 7 }, p: { ...s.p, lib: library(30), hand: library(hand).map(c => ({ ...c, iid: `h${c.iid}` })) } }, PHASE.MAIN_1).p.hand.length;
    };
    expect([drawn(0), drawn(6), drawn(8), drawn(0, ['library_of_leng'])]).toEqual([8, 8, 9, 11]);
  });

  it('Swarm and Army Ants: a counter for each kick, and a kick has to be paid', () => {
    const kicked = (id, more) => cast(board([]), id, null, more).p.bf.map(c => c.counters.P1P1 ?? 0);
    expect([kicked('swarm', { kicked: 'GWGWGW' }), kicked('army_ants_spectral', {}), kicked('swarm', { kicked: 'GG' })]).toEqual([[3], [0], []]);
    const s = pool(board([]), { G: 2, W: 1 });
    expect(duelReducer({ ...s, p: { ...s.p, hand: [real('swarm')] } }, { type: 'CAST_SPELL', who: 'p', iid: 'swarm', kicked: 'GW' }).stack).toEqual([]);
  });

  it('SIFT: the dearest artifacts go, and X is how many there are', () => {
    const s = cast(board(['juggernaut', 'sol_ring'], ['jayemdae_tome']), 'sift_spectral');
    expect([s.p.bf.map(c => c.id), s.o.bf, Object.values(s.p.mana).reduce((a, b) => a + b, 0)]).toEqual([['sol_ring'], [], 50]);
    expect(cast(board([]), 'sift_spectral').p.gy).toHaveLength(1);
  });

  it('Undo: both cards go back to the hands, and nothing goes back without a spell', () => {
    const s = board([], [], { active: 'o' });
    const theirs = { id: 'x', card: real('craw_wurm', 'o'), caster: 'o', targets: [], xVal: 1 };
    const after = cast({ ...s, stack: [theirs] }, 'undo_spectral', 'x');
    expect([after.p.hand, after.o.hand, after.p.gy, after.o.gy].map(zone => zone.map(c => c.id))).toEqual([['undo_spectral'], ['craw_wurm'], [], []]);
    expect(cast(s, 'undo_spectral').stack).toEqual([]);
  });

  it('Dawn of the Dead: black 2/2 Zombies without a mana cost, until they leave', () => {
    const s = board([]);
    const risen = cast({ ...s, p: { ...s.p, gy: [real('serra_angel')] }, o: { ...s.o, gy: [real('nightmare', 'o'), real('forest', 'o')] } }, 'dawn_of_the_dead_spectral');
    const angel = find(risen, 'serra_angel');
    expect([size(risen, 'serra_angel'), size(risen, 'o-nightmare'), angel.color, angel.cmc, angel.subtype, hasKw(angel, 'FLYING', risen)]).toEqual([[2, 2], [2, 2], 'B', 0, 'Angel Zombie', true]);
    const dead = cast(risen, 'wrath_of_god').p.gy.find(c => c.id === 'serra_angel');
    expect(dead).toMatchObject({ power: 4, toughness: 4, color: 'W', cmc: 5, subtype: 'Angel' });
  });

  it('Multichannel: the first mana is free, and the others cost 2 life each', () => {
    const more = (s, color) => duelReducer(s, { type: 'USE_CHANNEL', who: 'p', color });
    const s = pool(cast(board([]), 'multichannel'), {});
    const paid = ['W', 'U', 'U'].reduce(more, s);
    expect([paid.p.mana, paid.p.life]).toMatchObject([{ W: 1, U: 2 }, 16]);
    expect(more({ ...paid, p: { ...paid.p, life: 2 } }, 'G').p.life).toBe(2);
    expect(more(pool(board([]), {}), 'G').p.mana.G).toBe(0);
    expect(more(until(s, PHASE.CLEANUP), 'G').p.mana.G).toBe(0);
  });

  it('Kaleidescope Beast: +2/+2 once a turn for each color', () => {
    const s = ['beast_w', 'beast_u', 'beast_w'].reduce((ns, id) => use(ns, 'kaleidescope_beast', null, id), board(['kaleidescope_beast']));
    expect(size(s, 'kaleidescope_beast')).toEqual([5, 5]);
  });

  it('Copy Chaos: a Chaotic permanent, and an enchantment as well', () => {
    const s = cast(board([], ['solar_flare']), 'copy_chaos', 'o-solar_flare');
    expect(s.p.bf.map(c => c.name)).toEqual(['Solar Flare']);
    const stone = cast(board(['earth_stone']), 'copy_chaos', 'earth_stone').p.bf[1];
    expect([stone.name, isArt(stone), isEnch(stone)]).toEqual(['Earth Stone', true, true]);
    expect(cast(board([], ['grizzly_bears']), 'copy_chaos', 'o-grizzly_bears').p.bf.map(c => c.name)).toEqual(['Copy Chaos']);
  });

  it('Healing Potion: 5 life, or 3 damage prevented wherever it is wanted', () => {
    const asked = cast(board(['grizzly_bears']), 'healing_potion');
    const answer = (s, optionId) => settle(duelReducer(s, { type: 'RESOLVE_CHOICE', optionId }));
    expect(answer(asked, 'gain').p.life).toBe(25);
    const s = ['prevent', 'p', 'grizzly_bears', 'grizzly_bears'].reduce(answer, asked);
    expect([s.pendingChoice, find(s, 'grizzly_bears').damageShield, s.p.damageShield]).toEqual([null, 2, 1]);
  });

  it('Cleric of Amon-Ra: {1}{G} for each point of damage', () => {
    const s = board(['cleric_of_amon_ra']);
    const helped = act(s, { type: 'ACTIVATE_ABILITY', iid: 'cleric_of_amon_ra', tgt: 'p', xVal: 3 });
    expect([helped.p.damageShield, helped.p.mana.G]).toEqual([3, 6]);
    expect(duelReducer(pool(s, { G: 2, W: 1 }), { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'cleric_of_amon_ra', tgt: 'p', xVal: 2 }).stack).toEqual([]);
  });
});

describe('Cards that ask for a choice', () => {
  const pool = (s, mana) => ({ ...s, p: { ...s.p, mana: { ...EMPTY, ...mana } } });
  const answer = (s, optionId) => settle(duelReducer(s, { type: 'RESOLVE_CHOICE', optionId }));
  const answers = (s, ...ids) => ids.reduce(answer, s);
  const options = s => s.pendingChoice?.options.map(o => o.id);
  const upkeep = (p, o = [], over = {}) => until({ ...board(p, o), active: 'o', phase: PHASE.END, ...over }, PHASE.UPKEEP);
  const ids = (s, who = 'p') => s[who].bf.map(c => c.id);
  /** The player's `attackers` have attacked, `blocks` say who blocks whom, and combat is over. */
  const fight = (s, attackers, blocks = {}) => {
    let ns = until({ ...s, active: 'p', phase: PHASE.MAIN_1 }, PHASE.COMBAT_ATTACKERS);
    for (const iid of attackers) ns = duelReducer(ns, { type: 'DECLARE_ATTACKER', iid });
    ns = until(ns, PHASE.COMBAT_BLOCKERS);
    for (const [blId, attId] of Object.entries(blocks)) ns = duelReducer(ns, { type: 'DECLARE_BLOCKER', blId, attId });
    return fought(ns);
  };

  it('Equipment: goes to a creature that is no Wall as it enters, and may move in the upkeep', () => {
    const s = cast(board(['grizzly_bears', 'hill_giant', 'wall_of_wood'], ['craw_wurm']), 'paxins_sword');
    expect(options(s)).toEqual(['grizzly_bears', 'hill_giant', 'NONE']);
    const worn = answer(s, 'grizzly_bears');
    expect([size(worn, 'grizzly_bears'), size(worn, 'hill_giant')]).toEqual([[6, 2], [3, 3]]);
    const next = until({ ...worn, active: 'o', phase: PHASE.END }, PHASE.UPKEEP);
    expect(options(next)).toEqual(['hill_giant', 'NONE']);
    expect(size(answer(next, 'NONE'), 'grizzly_bears')).toEqual([6, 2]);
    const moved = answer(next, 'hill_giant');
    expect([size(moved, 'grizzly_bears'), size(moved, 'hill_giant')]).toEqual([[2, 2], [7, 3]]);
  });

  it.each([['paxins_sword', false], ['paxins_winged_boots', true]])('%s: is it still there when its creature has died?', (id, stays) => {
    const worn = answer(cast(board(['grizzly_bears']), id), 'grizzly_bears');
    const dead = cast(worn, 'terror', 'grizzly_bears');
    expect([find(dead, 'grizzly_bears'), ids(dead).includes(id)]).toEqual([undefined, stays]);
    if (stays) expect(find(dead, `new-${id}`).equipsIid).toBeUndefined();
  });

  it('what each piece does: flying, only Walls block, no combat damage, +0/+4', () => {
    const wearing = id => answer(cast(board(['grizzly_bears'], ['hill_giant', 'wall_of_wood']), id), 'grizzly_bears');
    const blocks = (s, by) => canBlockDuel(find(s, by), find(s, 'grizzly_bears'), s.o.bf, s);
    expect(hasKw(find(wearing('paxins_winged_boots'), 'grizzly_bears'), 'FLYING', wearing('paxins_winged_boots'))).toBe(true);
    expect([blocks(wearing('paxins_helm'), 'o-hill_giant'), blocks(wearing('paxins_helm'), 'o-wall_of_wood')]).toEqual([false, true]);
    expect(size(wearing('paxins_shield'), 'grizzly_bears')).toEqual([2, 6]);
    const after = fight(wearing('paxins_armor'), ['grizzly_bears'], { 'o-hill_giant': 'grizzly_bears' });
    expect([find(after, 'grizzly_bears').damage, find(after, 'o-hill_giant').damage]).toEqual([0, 2]);
  });

  it('Paxin\'s Gauntlets: their wearer lifts another creature, which dies at the end of the turn', () => {
    const s = answer(cast(board(['grizzly_bears', 'hill_giant']), 'paxins_gauntlets'), 'grizzly_bears');
    const lifted = use(s, 'grizzly_bears', 'hill_giant');
    expect([size(lifted, 'hill_giant'), hasKw(find(lifted, 'hill_giant'), 'FLYING', lifted), find(lifted, 'grizzly_bears').tapped]).toEqual([[5, 3], true, true]);
    expect(ids(until(lifted, PHASE.CLEANUP))).toEqual(['grizzly_bears', 'paxins_gauntlets']);
  });

  it('Distracting Imp: gone until the next upkeep of the Imp\'s player, and not during blocks', () => {
    const s = use(board(['distracting_imp'], ['hill_giant']), 'distracting_imp', 'o-hill_giant');
    expect([ids(s, 'o'), s.o.exile.map(c => c.id)]).toEqual([[], ['hill_giant']]);
    const theirs = until({ ...s, phase: PHASE.END }, PHASE.UPKEEP);
    expect([theirs.active, ids(theirs, 'o')]).toEqual(['o', []]);
    expect(ids(until({ ...theirs, phase: PHASE.END, p: { ...theirs.p, bf: [] } }, PHASE.UPKEEP), 'o')).toEqual(['hill_giant']);
    expect(ids(use(board(['distracting_imp'], ['hill_giant'], { phase: PHASE.COMBAT_BLOCKERS }), 'distracting_imp', 'o-hill_giant'), 'o')).toEqual(['hill_giant']);
  });

  it('Spitting Cobra: whoever fights it stays tapped until {4} is paid', () => {
    const s = fight(board(['wall_of_stone'].map(id => real(id, 'p', { iid: 'x', keywords: [], toughness: 8 })), ['spitting_cobra']), ['x'], { 'o-spitting_cobra': 'x' });
    expect(find(s, 'x').counters.PARALYSIS).toBe(1);
    const next = until({ ...s, active: 'o', phase: PHASE.END }, PHASE.UPKEEP);
    expect([find(next, 'x').tapped, options(next)]).toEqual([true, ['PAY', 'NO']]);
    expect([find(answer(rich(next), 'PAY'), 'x').tapped, find(answer(next, 'PAY'), 'x').tapped]).toEqual([false, true]);
  });

  it('Voodoo Doll: its damage hurts what it stands for as well', () => {
    const s = cast(board([], ['craw_wurm']), 'voodoo_doll_spectral');
    expect(options(s)).toEqual(['o', 'p', 'new-voodoo_doll_spectral', 'o-craw_wurm']);
    const doll = 'new-voodoo_doll_spectral';
    expect(cast(answer(s, 'o'), 'lightning_bolt', doll).o.life).toBe(17);
    expect(find(cast(answer(s, 'o-craw_wurm'), 'lightning_bolt', doll), 'o-craw_wurm').damage).toBe(3);
  });

  it('Lightning Rod: takes the next damage of a source outside combat, once for each player', () => {
    const s = board(['prodigal_sorcerer'], ['lightning_rod']);
    const aimed = use(s, 'o-lightning_rod', 'prodigal_sorcerer');
    expect(use(aimed, 'o-lightning_rod', 'prodigal_sorcerer').turnState.rods).toHaveLength(1);
    const shot = use(aimed, 'prodigal_sorcerer', 'o');
    expect([shot.o.life, find(shot, 'o-lightning_rod').damage, shot.turnState.rods]).toEqual([20, 1, []]);
    const bolt = { id: 'x', card: real('lightning_bolt', 'o'), caster: 'o', targets: ['p'], xVal: 1 };
    const saved = use({ ...board(['lightning_rod']), stack: [bolt] }, 'lightning_rod', 'x');
    expect([saved.p.life, find(saved, 'lightning_rod').damage]).toEqual([20, 3]);
  });

  it('Entropy\'s Little Helper: both pick a permanent that is no token, and both go at once', () => {
    const s = upkeep(['entropys_little_helper', 'forest', real('hill_giant', 'p', { isToken: true })], ['island', 'plains']);
    expect(options(s)).toEqual(['entropys_little_helper', 'forest']);
    const one = answer(s, 'forest');
    expect([ids(one).length, options(one), one.pendingChoice.controller]).toEqual([3, ['o-island', 'o-plains'], 'o']);
    const both = answer(one, 'o-island');
    expect([ids(both), ids(both, 'o')]).toEqual([['entropys_little_helper', 'hill_giant'], ['plains']]);
  });

  it('Population Control and Psychic Storm: half, rounded up, and life for the power', () => {
    const s = cast(board(['hill_giant', 'grizzly_bears', 'craw_wurm'], ['serra_angel']), 'population_control');
    const after = answers(s, 'hill_giant', 'grizzly_bears');
    expect([ids(after), ids(after, 'o'), after.p.life, after.o.life]).toEqual([['craw_wurm'], [], 25, 24]);
    const storm = answers(cast(board(['forest', 'island', 'hill_giant'], []), 'psychic_storm'), 'forest', 'hill_giant');
    expect([ids(storm), storm.p.life]).toEqual([['island'], 20]);
  });

  it('Empathy: a death hurts everybody unless {W}{W} is paid', () => {
    const s = cast(board(['empathy', 'hill_giant', 'grizzly_bears']), 'terror', 'grizzly_bears');
    expect(s.pendingChoice).toMatchObject({ controller: 'p', kind: 'empathy' });
    const hit = answer(s, 'NO');
    expect([hit.p.life, hit.o.life, find(hit, 'hill_giant').damage]).toEqual([19, 19, 1]);
    const paid = answer(s, 'PAY');
    expect([paid.p.life, paid.p.mana.W]).toEqual([20, s.p.mana.W - 2]);
  });

  it('Chain Reaction: the dead creature\'s toughness hits a less tough one, and so on', () => {
    const s = cast(board(['chain_reaction', 'craw_wurm', 'hill_giant'], ['serra_angel', 'grizzly_bears']), 'terror', 'craw_wurm');
    expect(options(s)).toEqual(['hill_giant', 'o-grizzly_bears']);
    const next = answer(s, 'hill_giant');
    expect([ids(next), options(next)]).toEqual([['chain_reaction'], ['o-grizzly_bears']]);
    expect(ids(answer(next, 'o-grizzly_bears'), 'o')).toEqual(['serra_angel']);
  });

  it('Soulitude: {G} from the dead creature\'s player destroys an enchantment of their choice', () => {
    const s = cast(board(['grizzly_bears'], ['soulitude', 'karma']), 'terror', 'grizzly_bears');
    expect([s.pendingChoice.controller, options(s)]).toEqual(['p', ['o-soulitude', 'o-karma', 'NONE']]);
    expect([ids(answer(s, 'o-karma'), 'o'), ids(answer(pool(s, {}), 'o-karma'), 'o'), ids(answer(s, 'NONE'), 'o')]).toEqual([['soulitude'], ['soulitude', 'karma'], ['soulitude', 'karma']]);
  });

  it('Virus: -2/-2, spreads in combat, and ends with the last Virus', () => {
    const s = cast(board(['craw_wurm'], [real('craw_wurm', 'o', { iid: 'x' })]), 'virus', 'craw_wurm');
    expect(size(s, 'craw_wurm')).toEqual([4, 2]);
    let ns = until({ ...s, phase: PHASE.MAIN_1 }, PHASE.COMBAT_ATTACKERS);
    ns = until(duelReducer(ns, { type: 'DECLARE_ATTACKER', iid: 'craw_wurm' }), PHASE.COMBAT_BLOCKERS);
    ns = until(duelReducer(ns, { type: 'DECLARE_BLOCKER', blId: 'x', attId: 'craw_wurm' }), PHASE.COMBAT_AFTER_BLOCKERS);
    expect(size(ns, 'x')).toEqual([4, 2]);
    // The wurm dies of the fight, and Virus goes with it.
    const healed = cast(ns, 'terror', 'craw_wurm');
    expect([find(healed, 'craw_wurm'), size(healed, 'x')]).toEqual([undefined, [6, 4]]);
  });

  it('Landfall: as much damage as lands, divided one by one, and all at once', () => {
    const lands = ['a', 'b', 'c', 'd'].map(iid => real('swamp', 'p', { iid }));
    const s = answers(cast(board(lands, ['grizzly_bears', 'hill_giant']), 'landfall'), 'a', 'b', 'c', 'NONE');
    expect([s.p.bf.map(c => c.iid), options(s)]).toEqual([['d'], ['o-grizzly_bears', 'o-hill_giant']]);
    const after = answers(s, 'o-grizzly_bears', 'o-hill_giant', 'o-grizzly_bears');
    expect([ids(after, 'o'), find(after, 'o-hill_giant').damage]).toEqual([['hill_giant'], 1]);
    expect(answer(cast(board(lands, ['grizzly_bears']), 'landfall'), 'NONE').p.bf).toHaveLength(4);
  });

  it('Lucky Number: only creatures with X untap, and {2} wakes another one', () => {
    const tapped = list => list.map(id => real(id, 'p', { tapped: true }));
    const s = cast(board(tapped(['grizzly_bears', 'hill_giant', 'forest'])), 'lucky_number', null, { xVal: 3 });
    expect(find(s, 'new-lucky_number').chosenNumber).toBe(3);
    const next = until({ ...s, active: 'o', phase: PHASE.END }, PHASE.UPKEEP);
    expect(['grizzly_bears', 'hill_giant', 'forest'].map(iid => find(next, iid).tapped)).toEqual([true, false, false]);
    expect(find(answer(rich(next), 'PAY'), 'grizzly_bears').tapped).toBe(false);
  });

  it('Weakstone: no creature untaps, and waking one costs its power. The other Weakstone isn\'t touched', () => {
    const bf = [real('hill_giant', 'p', { tapped: true }), real('ornithopter', 'p', { tapped: true }), real('grizzly_bears', 'p', { tapped: true })];
    const s = upkeep(bf, ['weakstone_spectral']);
    expect([find(s, 'hill_giant').tapped, s.pendingChoice.options[0].price]).toEqual([true, '3']);
    const after = answers(pool(s, { R: 3 }), 'PAY', 'NO');
    expect(['hill_giant', 'ornithopter', 'grizzly_bears'].map(iid => find(after, iid).tapped)).toEqual([false, false, true]);
    const attacking = id => size(board([real('hill_giant', 'p', { attacking: true }), id]), 'hill_giant');
    expect([attacking('weakstone_spectral'), attacking('weakstone')]).toEqual([[3, 3], [2, 3]]);
  });

  it('Antiredundancy Coil: life, mana or the card for each double, for both players', () => {
    const forests = ['a', 'b', 'c'].map(iid => real('forest', 'p', { iid }));
    const s = upkeep(['antiredundancy_coil', ...forests], ['swamp', real('swamp', 'o', { iid: 'x' })]);
    expect(options(s)).toEqual(['LIFE', 'PAY', 'NO', 'ALL']);
    const ours = answers(pool(s, { G: 1 }), 'PAY', 'NO');
    expect([ours.p.bf.length, ours.p.life, ours.pendingChoice.controller]).toEqual([4, 20, 'o']);
    const both = answer(ours, 'LIFE');
    expect([ids(both), ids(both, 'o'), both.o.life]).toEqual([['antiredundancy_coil', 'forest', 'forest'], ['swamp', 'swamp'], 19]);
    expect(answer(s, 'ALL')).toMatchObject({ p: { life: 18 } });
  });

  it('Hot Potato: changes sides at the end of the turn, and burns whoever doesn\'t pay', () => {
    const s = cast(board([]), 'hot_potato');
    const theirs = until(until(s, PHASE.CLEANUP), PHASE.UPKEEP);
    expect([ids(theirs), ids(theirs, 'o'), theirs.o.bf[0].counters.CHARGE, theirs.pendingChoice.options[0].price]).toEqual([[], ['hot_potato'], 2, '2']);
    const burnt = answer(theirs, 'NO');
    expect([burnt.o.life, ids(burnt, 'o'), burnt.p.gy.map(c => c.id)]).toEqual([18, [], ['hot_potato']]);
    const paid = answer({ ...theirs, o: { ...theirs.o, mana: { ...EMPTY, B: 2 }, lib: [real('forest', 'o')] } }, 'PAY');
    expect(until(paid, PHASE.CLEANUP).p.bf[0].counters.CHARGE).toBe(3);
  });

  it('Bricklayer: no blocks either way, and an attack knocks bricks out instead of dealing damage', () => {
    const s = use(board(['bricklayer', 'hill_giant'], ['grizzly_bears']), 'bricklayer', 'hill_giant');
    const blocks = (a, b, side) => canBlockDuel(find(s, a), find(s, b), s[side].bf, s);
    expect([find(s, 'hill_giant').counters.BRICK, blocks('o-grizzly_bears', 'hill_giant', 'o'), blocks('hill_giant', 'o-grizzly_bears', 'p')]).toEqual([2, false, false]);
    const after = fight(s, ['hill_giant']);
    expect([after.o.life, find(after, 'hill_giant').counters.BRICK]).toEqual([20, 0]);
  });

  it('Python: holds what it blocks, and squeezes harder each upkeep', () => {
    const s = fight(board(['craw_wurm'], [real('python_spectral', 'o', { toughness: 20 })]), ['craw_wurm'], { 'o-python_spectral': 'craw_wurm' });
    expect([find(s, 'craw_wurm').counters.STRANGLE, find(s, 'o-python_spectral').tapped]).toEqual([1, true]);
    const next = until({ ...s, phase: PHASE.END }, PHASE.UPKEEP);
    const damage = ns => ['craw_wurm', 'o-python_spectral'].map(iid => find(ns, iid).damage);
    expect([next.active, find(next, 'o-python_spectral').tapped, find(next, 'craw_wurm').counters.STRANGLE, damage(next)]).toEqual(['o', true, 2, [2, 6]]);
    const mine = until({ ...next, phase: PHASE.END }, PHASE.UPKEEP);
    expect(find(mine, 'craw_wurm').tapped).toBe(true);
    const freed = cast({ ...next, active: 'p' }, 'disenchant', null).o.bf.length && cast(next, 'swords_to_plowshares', 'o-python_spectral');
    expect(find(until({ ...freed, active: 'o', phase: PHASE.END }, PHASE.UPKEEP), 'craw_wurm').tapped).toBe(false);
  });

  it('Ruin: a counter keeps a creature home and takes 1 off each damage', () => {
    const s = answers(upkeep(['ruin', 'hill_giant', 'grizzly_bears']), 'hill_giant', 'NONE');
    expect([find(s, 'hill_giant').counters.RUIN, find(s, 'grizzly_bears').counters.RUIN ?? 0]).toEqual([1, 0]);
    expect(attackBan(s, find(s, 'hill_giant'))).toMatch(/Ruin/);
    expect(canBlockDuel(find(s, 'hill_giant'), real('craw_wurm', 'o'), s.p.bf, s)).toBe(false);
    expect(find(cast(s, 'lightning_bolt', 'hill_giant'), 'hill_giant').damage).toBe(2);
    const again = until({ ...s, active: 'o', phase: PHASE.END }, PHASE.UPKEEP);
    expect(find(answer(again, 'hill_giant'), 'hill_giant').counters.RUIN).toBe(0);
  });

  it('Unruly Summons: one of their creatures for each side, and a single one for the caster', () => {
    const lib = list => list.map(id => real(id, 'o'));
    const from = list => { const s = board([]); return cast({ ...s, o: { ...s.o, lib: lib(list) } }, 'unruly_summons'); };
    const s = answers(from(['forest', 'craw_wurm', 'hill_giant', 'grizzly_bears']), 'o-craw_wurm', 'o-grizzly_bears');
    expect([ids(s), ids(s, 'o'), s.o.lib.map(c => c.id).sort()]).toEqual([['craw_wurm'], ['grizzly_bears'], ['forest', 'hill_giant']]);
    expect(cast(s, 'terror', 'o-craw_wurm').o.gy.map(c => c.id)).toEqual(['craw_wurm']);
    expect(ids(from(['forest', 'hill_giant']))).toEqual(['hill_giant']);
  });
  // -- The hard cards --
  const attack = (s, attackers) => attackers.reduce((acc, iid) => duelReducer(acc, { type: 'DECLARE_ATTACKER', iid }), until(s, PHASE.COMBAT_ATTACKERS));
  const declared = (s, attackers) => until(attack({ ...s, phase: PHASE.MAIN_1 }, attackers), PHASE.COMBAT_AFTER_ATTACKERS);
  const blocked = (s, pairs) => until(Object.entries(pairs).reduce((acc, [blId, attId]) => duelReducer(acc, { type: 'DECLARE_BLOCKER', blId, attId }), until(s, PHASE.COMBAT_BLOCKERS)), PHASE.COMBAT_AFTER_BLOCKERS);
  const theirs = (p, o) => board(p, o, { active: 'o' });

  it('High Treason: the attacker hurts its own controller, or fights their creature', () => {
    const s = cast(declared(theirs(['hill_giant'], ['craw_wurm', 'grizzly_bears', 'serra_angel']), ['o-craw_wurm', 'o-serra_angel']), 'high_treason', 'o-craw_wurm');
    const asked = until(s, PHASE.COMBAT_BLOCKERS);
    expect([asked.pendingChoice.controller, options(asked)]).toEqual(['o', ['o-grizzly_bears', 'NONE']]);
    expect(canBlockDuel(find(asked, 'hill_giant'), find(asked, 'o-craw_wurm'), asked.p.bf, asked)).toBe(false);
    const hit = fought(answer(asked, 'NONE'));
    expect([hit.o.life, hit.p.life]).toEqual([14, 16]);
    const chumped = fought(answer(asked, 'o-grizzly_bears'));
    expect([chumped.o.life, ids(chumped, 'o')]).toEqual([20, ['craw_wurm', 'serra_angel']]);
    expect(cast(declared(board(['craw_wurm']), ['craw_wurm']), 'high_treason', 'craw_wurm').turnState.traitors).toBeUndefined();
  });

  it('Battle Swap: a blocker leaves or blocks another attacker, or two attackers trade blockers', () => {
    const s = blocked(declared(theirs(['hill_giant', 'wall_of_wood'], ['craw_wurm', 'grizzly_bears']), ['o-craw_wurm', 'o-grizzly_bears']), { hill_giant: 'o-craw_wurm' });
    const picked = cast(s, 'battle_swap', 'hill_giant');
    expect(options(picked)).toEqual(['o-grizzly_bears', 'NONE']);
    const moved = fought(answer(picked, 'o-grizzly_bears'));
    expect([ids(moved, 'o'), ids(moved), moved.p.life]).toEqual([['craw_wurm'], ['hill_giant', 'wall_of_wood'], 20]); // The wurm stays blocked.
    const gone = fought(answer(picked, 'NONE'));
    expect([ids(gone, 'o').length, gone.p.life]).toEqual([2, 18]);
    const traded = answer(cast(s, 'battle_swap', 'o-craw_wurm'), 'o-grizzly_bears');
    expect(blocksOf(traded, 'hill_giant')).toEqual(['o-grizzly_bears']);
    expect(fought(traded).p.life).toBe(14);
  });

  it('Pipe: one target of a spell becomes another one that fits', () => {
    const bolt = duelReducer(rich({ ...board(['hill_giant'], ['grizzly_bears']), p: { ...board(['hill_giant']).p, hand: [real('lightning_bolt'), real('pipe')] } }), { type: 'CAST_SPELL', who: 'p', iid: 'lightning_bolt', tgt: 'hill_giant' });
    const piped = duelReducer(duelReducer(bolt, { type: 'CAST_SPELL', who: 'p', iid: 'pipe', tgt: bolt.stack[0].id }), { type: 'RESOLVE_STACK' });
    expect(options(piped)).toEqual(['0:p', '0:o', '0:o-grizzly_bears']);
    expect(ids(answer(piped, '0:o-grizzly_bears'), 'o')).toEqual([]);
    expect(answer(piped, '0:o').o.life).toBe(17);
  });

  it('Semaphore: destroys its two permanents once both are tapped, and goes with them', () => {
    const s = cast(board(['hill_giant', 'forest'], ['grizzly_bears']), 'semaphore', 'hill_giant', { tgt2: 'o-grizzly_bears' });
    expect(ids(s)).toEqual(['hill_giant', 'forest', 'semaphore']);
    const one = cast(s, 'twiddle', 'o-grizzly_bears');
    expect(one.o.bf).toHaveLength(1);
    const both = cast(one, 'twiddle', 'hill_giant');
    expect([ids(both), ids(both, 'o')]).toEqual([['forest'], []]);
    expect(ids(cast(s, 'terror', 'o-grizzly_bears'))).toEqual(['hill_giant', 'forest']);
    expect(cast(board([real('hill_giant', 'p', { tapped: true }), 'forest']), 'semaphore', 'hill_giant', { tgt2: 'forest' }).p.bf).toHaveLength(2);
  });

  it('Instigator: whoever it picks has to attack, walls and newcomers too', () => {
    const s = use({ ...theirs(['instigator_spectral'], ['wall_of_wood', real('grizzly_bears', 'o', { summoningSick: true }), 'hill_giant']), phase: PHASE.MAIN_1 }, 'instigator_spectral');
    const at = until(answers(s, 'o-wall_of_wood', 'o-grizzly_bears', 'NONE'), PHASE.COMBAT_ATTACKERS);
    expect(at.attackers.sort()).toEqual(['o-grizzly_bears', 'o-wall_of_wood']);
    const late = use(at, 'instigator_spectral');
    expect(late.pendingChoice).toBeNull();
  });

  it('Defensive Maneuvers: whoever it picks has to block, and nothing evades', () => {
    const s = cast(declared(board(['serra_angel', real('hill_giant', 'p', { protection: ['green'] })], ['grizzly_bears', 'wall_of_wood']), ['serra_angel', 'hill_giant']), 'defensive_maneuvers_spectral');
    expect(options(s)).toEqual(['o-grizzly_bears', 'o-wall_of_wood', 'NONE']);
    const at = until(answers(s, 'o-wall_of_wood', 'NONE'), PHASE.COMBAT_BLOCKERS);
    expect(['serra_angel', 'hill_giant'].map(iid => canBlockDuel(find(at, 'o-grizzly_bears'), find(at, iid), at.o.bf, at))).toEqual([true, true]);
    expect(blocksOf(until(at, PHASE.COMBAT_AFTER_BLOCKERS), 'o-wall_of_wood')).toEqual(['hill_giant']);
  });

  it('Mirror: Auras change sides as creatures fight, and the defender picks among several blockers', () => {
    const s = cast(cast(board(['mirror', 'hill_giant'], ['grizzly_bears', 'craw_wurm']), 'holy_strength', 'hill_giant'), 'unholy_strength', 'o-grizzly_bears');
    const single = blocked(declared(s, ['hill_giant']), { 'o-grizzly_bears': 'hill_giant' });
    expect([size(single, 'hill_giant'), size(single, 'o-grizzly_bears')]).toEqual([[5, 4], [3, 4]]);
    const two = blocked(declared(s, ['hill_giant']), { 'o-grizzly_bears': 'hill_giant', 'o-craw_wurm': 'hill_giant' });
    expect([two.pendingChoice.controller, options(two)]).toEqual(['o', ['o-grizzly_bears', 'o-craw_wurm']]);
    const after = answer(two, 'o-craw_wurm');
    expect([size(after, 'hill_giant'), size(after, 'o-grizzly_bears'), size(after, 'o-craw_wurm')]).toEqual([[5, 4], [2, 2], [7, 6]]);
  });

  it('Manipulation: each Aura may go to another creature of the same player', () => {
    const s = cast(board(['hill_giant', 'grizzly_bears'], ['craw_wurm']), 'holy_strength', 'hill_giant');
    const asked = cast(s, 'manipulation');
    expect(options(asked)).toEqual(['grizzly_bears', 'NONE']);
    expect([size(answer(asked, 'grizzly_bears'), 'grizzly_bears'), size(answer(asked, 'NONE'), 'hill_giant')]).toEqual([[3, 4], [4, 5]]);
  });

  it('El Timtor\'s Tiny Staff: Auras only give +1/+1, also Control Magic, until the Staff is gone', () => {
    const s = cast(cast(board(['hill_giant'], ['craw_wurm']), 'unholy_strength', 'hill_giant'), 'control_magic', 'o-craw_wurm');
    expect(ids(s)).toContain('craw_wurm');
    const quiet = cast(s, 'el_timtors_tiny_staff');
    expect([size(quiet, 'hill_giant'), size(quiet, 'o-craw_wurm'), find(quiet, 'o-craw_wurm').controller]).toEqual([[4, 4], [7, 5], 'o']);
    const loud = cast(quiet, 'disenchant', 'new-el_timtors_tiny_staff');
    expect([size(loud, 'hill_giant'), size(loud, 'o-craw_wurm'), find(loud, 'o-craw_wurm').controller]).toEqual([[5, 4], [6, 4], 'p']);
  });

  it('Moonstone: abilities of artifacts cost {1} less, and the rest comes back as mana', () => {
    const s = board(['moonstone', 'mox_ruby', 'jayemdae_tome', 'prodigal_sorcerer']);
    expect([applyCostTax('4,T', find(s, 'jayemdae_tome'), s, true), applyCostTax('4,T', find(s, 'prodigal_sorcerer'), s, true)]).toEqual(['3,T', '4,T']);
    const mana = duelReducer(s, { type: 'TAP_ART_MANA', who: 'p', iid: 'mox_ruby' }).p.mana;
    expect([mana.R, mana.C]).toEqual([1, 1]);
    const drawn = duelReducer({ ...s, p: { ...s.p, mana: { ...EMPTY, C: 3 } } }, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'jayemdae_tome' });
    expect([drawn.stack.length, drawn.p.mana.C]).toEqual([1, 0]);
  });

  it('Efficiency: excess damage goes to the creature that dealt it, or to the spell\'s controller', () => {
    const s = board(['efficiency', 'grizzly_bears'], ['hill_giant', 'craw_wurm']);
    expect(size(s, 'efficiency')).toEqual([5, 7]);
    expect(cast(s, 'lightning_bolt', 'grizzly_bears').p.life).toBe(19);
    const after = fight(s, ['grizzly_bears'], { 'o-craw_wurm': 'grizzly_bears' });
    expect([ids(after), ids(after, 'o'), after.p.life]).toEqual([['efficiency'], ['hill_giant'], 20]);
  });

  it('Discovered Country: only the opponent may untap it, for one mana of any color', () => {
    const s = duelReducer(board(['discovered_country']), { type: 'TAP_LAND', who: 'p', iid: 'discovered_country', mana: 'U' });
    const untap = who => duelReducer(s, { type: 'ACTIVATE_ABILITY', who, iid: 'discovered_country', abilityId: 'country_untap', chosenColor: 'R' });
    expect([s.p.mana.U, untap('p').p.bf[0].tapped]).toEqual([1, true]);
    expect([untap('o').p.bf[0].tapped, untap('o').o.mana.R, untap('o').stack.length]).toEqual([false, 1, 0]);
  });

  it('Mind Twister: deals the creatures without Auras anew, tapped, as many to each as before', () => {
    const s = cast(cast(board(['hill_giant', 'grizzly_bears', 'forest'], ['craw_wurm', real('serra_angel', 'o', { counters: { P1P1: 1 } }), 'ornithopter']), 'holy_strength', 'hill_giant'), 'mind_twister');
    const seen = who => s[who].bf.filter(isCre).filter(c => c.id !== 'hill_giant');
    expect([seen('p').length, seen('o').length, [...seen('p'), ...seen('o')].every(c => c.tapped)]).toEqual([1, 3, true]);
    expect([find(s, 'hill_giant').tapped, find(s, 'o-serra_angel').counters.P1P1, find(s, 'forest').tapped]).toEqual([false, 1, false]);
  });

  it('Brainwash: the caster can cast the exiled creature, and it still belongs to its owner', () => {
    const s = cast(board([], ['hill_giant']), 'brainwash_spectral', 'o-hill_giant');
    expect([s.o.bf, s.o.exile.map(c => c.playBy)]).toEqual([[], ['p']]);
    expect(duelReducer(s, { type: 'CAST_SPELL', who: 'o', iid: 'o-hill_giant' }).stack).toEqual([]);
    const mine = act(s, { type: 'CAST_SPELL', iid: 'o-hill_giant' });
    expect([ids(mine), mine.o.exile, mine.p.mana.R]).toEqual([['hill_giant'], [], 8]);
    expect(cast(mine, 'terror', 'o-hill_giant').o.gy.map(c => c.id)).toEqual(['hill_giant']);
  });

  it('Unnatural Selection: plays the top card for free, or puts it into the graveyard', () => {
    const from = (id, more = {}) => { const s = board([], ['grizzly_bears'], { landsPlayed: 1 }); return cast({ ...s, p: { ...s.p, lib: [real(id)] }, ...more }, 'unnatural_selection_spectral'); };
    expect(ids(from('forest'))).toEqual(['forest']);
    const answered = (s, more = {}) => settle(duelReducer({ ...s, p: { ...s.p, mana: { ...EMPTY, R: 2 } } }, { type: 'RESOLVE_CHOICE', optionId: 'PLAY', ...more }));
    expect(ids(answered(from('craw_wurm')))).toEqual(['craw_wurm']);
    expect(answered(from('fireball'), { tgt: 'o', xVal: 2 })).toMatchObject({ o: { life: 18 }, p: { mana: EMPTY } });
    expect(answered(from('counterspell')).p.gy.map(c => c.id).sort()).toEqual(['counterspell', 'unnatural_selection_spectral']);
    expect(answer(from('craw_wurm'), 'NO').p.lib).toHaveLength(1);
  });

  it('Graveyard Waltz: exiles a spell instead of drawing, and it can be cast once that turn', () => {
    const start = theirs([], ['graveyard_waltz']);
    const s = until({ ...start, turn: 4, phase: PHASE.END, p: { ...start.p, lib: [real('forest'), real('island')], gy: [real('lightning_bolt'), real('grizzly_bears')] } }, PHASE.DRAW);
    expect([s.pendingChoice.controller, options(s)]).toEqual(['p', ['lightning_bolt', 'NONE']]);
    expect(answer(s, 'NONE').p.hand).toHaveLength(1);
    const lent = answer(s, 'lightning_bolt');
    expect([lent.p.hand, lent.p.exile.length]).toEqual([[], 1]);
    const thrown = act(lent, { type: 'CAST_SPELL', iid: 'lightning_bolt', tgt: 'o' });
    expect([thrown.o.life, thrown.p.exile.length, thrown.p.gy.map(c => c.id)]).toEqual([17, 1, ['grizzly_bears']]);
    expect(act(thrown, { type: 'CAST_SPELL', iid: 'lightning_bolt', tgt: 'o' }).o.life).toBe(17);
  });
  const passed = s => until({ ...s, active: 'o', phase: PHASE.END }, PHASE.UPKEEP);

  it('Half mana: two halves of a color make one, of two colors {C}, and one that is left over burns', () => {
    const halves = (...colors) => ['undiscovered_country', 'mox_diamond_spectral'].reduce((s, id, i) => (colors[i]
      ? duelReducer(s, { type: id === 'undiscovered_country' ? 'TAP_LAND' : 'TAP_ART_MANA', who: 'p', iid: id, mana: colors[i] }) : s), board(['undiscovered_country', 'mox_diamond_spectral']));
    expect([halves('U', 'U').p.mana.U, halves('U', 'R').p.mana.C]).toEqual([1, 1]);
    const one = halves('U');
    expect([one.p.half, one.p.mana]).toEqual(['U', EMPTY]);
    expect(until({ ...one, ruleset: { ...one.ruleset, manaBurn: true } }, PHASE.COMBAT_BEGIN).p.life).toBe(19);
    const s = duelReducer({ ...halves('U', 'U'), p: { ...halves('U', 'U').p, mana: { ...EMPTY, C: 3 } } }, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'mox_diamond_spectral', abilityId: 'mox_diamond_untap' });
    expect([find(s, 'mox_diamond_spectral').tapped, s.p.mana.C]).toEqual([false, 0]);
    // Waterfall: "loses all other mana abilities".
    const worn = cast(board(['undiscovered_country']), 'waterfall', 'undiscovered_country');
    const wet = duelReducer({ ...worn, p: { ...worn.p, mana: EMPTY } }, { type: 'TAP_LAND', who: 'p', iid: 'undiscovered_country', mana: 'R' });
    expect([wet.p.mana.U, wet.p.half]).toEqual([2, undefined]);
  });

  it('Elric\'s Oath: life becomes cards, and damage is paid with permanents', () => {
    const start = board(['forest', 'grizzly_bears'], ['hill_giant']);
    const s = cast({ ...start, p: { ...start.p, life: 4, lib: ['island', 'swamp', 'plains', 'mountain', 'tundra'].map(id => real(id)) } }, 'elrics_oath');
    expect([s.p.life, s.p.hand.length, s.over]).toEqual([0, 4, null]);
    const hit = cast(s, 'lightning_bolt', 'p');
    expect([hit.pendingChoice.kind, hit.pendingChoice.left]).toEqual(['oathPrice', 3]);
    const paid = answers(hit, 'forest', 'grizzly_bears');
    expect([ids(paid), paid.over]).toEqual([['elrics_oath'], null]);
    expect(answer(paid, 'new-elrics_oath').over.winner).toBe('o');
    expect(cast(s, 'healing_salve', 'p').p.life).toBeLessThanOrEqual(0);
  });

  it('Changeling: a copy in its own colors, with what Auras gave, and another one in each upkeep', () => {
    const table = cast(board(['hill_giant'], ['craw_wurm']), 'flight', 'hill_giant');
    const s = cast(table, 'changeling', 'hill_giant');
    expect(find(s, 'new-changeling')).toMatchObject({ name: 'Hill Giant', color: 'GU', power: 3, keywords: ['FLYING'] });
    const later = passed(s);
    expect(options(later)).toEqual(['o-craw_wurm']);
    expect(find(answer(later, 'o-craw_wurm'), 'new-changeling')).toMatchObject({ name: 'Craw Wurm', color: 'GU', power: 6 });
    expect(find(passed({ ...s, o: { ...s.o, bf: [] } }), 'new-changeling')).toBeUndefined();
  });

  it('Mimic: a land or an artifact that is a blue 2/4 creature as well', () => {
    const s = cast(board(['forest', 'grizzly_bears'], ['howling_mine']), 'mimic', 'forest');
    expect(find(s, 'new-mimic')).toMatchObject({ name: 'Forest', type: 'Land Creature', color: 'U', power: 2, toughness: 4 });
    const later = passed(s);
    expect(options(later)).toEqual(['forest', 'o-howling_mine', 'NONE']);
    expect(find(answer(later, 'o-howling_mine'), 'new-mimic')).toMatchObject({ name: 'Howling Mine', power: 2 });
    expect(find(answer(later, 'NONE'), 'new-mimic').name).toBe('Forest');
  });

  it('Polymorph: a copy for as long as it stays, and an Aura asks where to go', () => {
    const s = cast(cast(board(['hill_giant', 'forest'], ['craw_wurm']), 'holy_strength', 'hill_giant'), 'polymorph_spectral', 'o-craw_wurm');
    const land = answer(s, 'forest');
    expect(find(land, 'o-craw_wurm')).toMatchObject({ name: 'Forest', controller: 'o' });
    expect(cast(land, 'stone_rain', 'o-craw_wurm').o.gy.map(c => c.name)).toEqual(['Craw Wurm']);
    const aura = answer(s, 'new-holy_strength');
    expect(options(aura)).toEqual(['hill_giant']);
    const worn = answer(aura, 'hill_giant');
    expect([size(worn, 'hill_giant'), worn.o.bf.map(c => c.name)]).toEqual([[5, 7], ['Holy Strength']]);
  });

  it('Fusion: two creatures become one, and come apart if it leaves', () => {
    const s = cast(board(['serra_angel', 'prodigal_sorcerer'], ['hill_giant']), 'fusion', 'serra_angel', { tgt2: 'prodigal_sorcerer' });
    expect(find(s, 'serra_angel')).toMatchObject({ name: 'Serra Angel + Prodigal Sorcerer', color: 'WU', activated: { effect: 'ping' } });
    expect([size(s, 'serra_angel'), find(s, 'prodigal_sorcerer')]).toEqual([[5, 5], undefined]);
    expect(cast(s, 'swords_to_plowshares', 'serra_angel').p.exile.map(c => c.id).sort()).toEqual(['prodigal_sorcerer', 'serra_angel']);
    const apart = cast(s, 'disenchant', 'new-fusion');
    expect([size(apart, 'serra_angel'), size(apart, 'prodigal_sorcerer'), apart.p.gy.map(c => c.id).sort()]).toEqual([[4, 4], [1, 1], ['disenchant', 'fusion']]);
    expect(cast(board(['serra_angel'], ['hill_giant']), 'fusion', 'serra_angel', { tgt2: 'o-hill_giant' }).p.bf).toHaveLength(1);
    const two = cast(board([real('prodigal_sorcerer'), real('samite_healer')]), 'fusion', 'samite_healer', { tgt2: 'prodigal_sorcerer' });
    expect(settle(duelReducer(two, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'samite_healer', abilityId: 'second', tgt: 'o' })).o.life).toBe(19);
  });

  it('Stunt Double: takes the place of a creature in combat until the end of the turn', () => {
    const fight = blocked(declared(board(['hill_giant'], ['grizzly_bears']), ['hill_giant']), { 'o-grizzly_bears': 'hill_giant' });
    const s = cast({ ...fight, p: { ...fight.p, hand: [real('craw_wurm')] } }, 'stunt_double', 'hill_giant');
    const swapped = answer(s, 'craw_wurm');
    expect([ids(swapped), swapped.attackers, swapped.blockers]).toEqual([['craw_wurm'], ['craw_wurm'], { 'o-grizzly_bears': 'craw_wurm' }]);
    const end = until(swapped, PHASE.END);
    expect([ids(end), end.p.gy.map(c => c.id).sort(), end.o.bf]).toEqual([['hill_giant'], ['craw_wurm', 'stunt_double'], []]);
    expect(cast(swapped, 'swords_to_plowshares', 'craw_wurm').p.gy.map(c => c.id)).toContain('hill_giant');
  });

  it('Enqueue: open hands in an order, and lands and instants at any time', () => {
    const start = board([]);
    const s = cast({ ...start, p: { ...start.p, hand: ['hill_giant', 'forest', 'grizzly_bears', 'lightning_bolt'].map(id => real(id)) } }, 'enqueue');
    const lined = answer(s, 'grizzly_bears');
    expect(lined.p.hand.map(c => c.id)).toEqual(['grizzly_bears', 'hill_giant', 'forest', 'lightning_bolt']);
    const tries = iid => act({ ...lined, p: { ...lined.p, mana: { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 } } }, { type: 'CAST_SPELL', iid, tgt: 'o' });
    expect([ids(tries('hill_giant')), ids(tries('grizzly_bears')), tries('lightning_bolt').o.life]).toEqual([['enqueue'], ['enqueue', 'grizzly_bears'], 17]);
  });

  it('Spectral Chaos: the players trade everything, and the next turn is the caster\'s', () => {
    const start = board(['forest', 'hill_giant'], ['craw_wurm']);
    const s = cast(cast({ ...start, p: { ...start.p, life: 3, lib: [real('island')] }, o: { ...start.o, life: 17, hand: [real('terror', 'o')], lib: [real('swamp', 'o'), real('swamp', 'o', { iid: 'x' })] } }, 'holy_strength', 'hill_giant'), 'spectral_chaos');
    expect([s.p.life, s.o.life, ids(s), s.p.hand.map(c => c.id), s.phase, s.active]).toEqual([17, 3, ['craw_wurm'], ['terror'], PHASE.CLEANUP, 'o']);
    expect(find(s, 'hill_giant')).toMatchObject({ controller: 'o', enchantments: [expect.objectContaining({ controller: 'o' })] });
    expect(s.o.gy.map(c => c.id)).toEqual(['spectral_chaos']);
    const next = until(s, PHASE.MAIN_1);
    expect([next.active, next.p.hand.length]).toEqual(['p', 2]);
  });
});
