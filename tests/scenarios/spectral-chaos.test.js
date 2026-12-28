/**
 * @module-tag engine
 */
// The rules that only Spectral Chaos needs (docs/SYSTEMS.md S8.5), and its first cards.

import { describe, it, expect } from 'vitest';
import { applyCostTax, attackBan, canBlockDuel, duelReducer, getPow, getTou, landColors, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { aiDecide } from '../../src/engine/AI.js';
import { chooseOption } from '../../src/engine/aiCards.js';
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
    const plain = CARD_DB_SPECTRAL_CHAOS.filter(c => /Creature|Artifact/.test(c.type) && !c.additionalCost);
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
