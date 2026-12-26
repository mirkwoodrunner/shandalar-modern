/**
 * @module-tag engine
 */
// When the AI regenerates (planRegeneration), and how it counts on that when it blocks and attacks, in AI.js.
import { describe, it, expect } from 'vitest';
import { duelReducer, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { aiDecide } from '../../src/engine/AI.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState, makeCreature, makeLand } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller = 'o', over = {}) => ({
  ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, damage: 0, counters: {}, eotBuffs: [], enchantments: [], ...over,
});
const lands = (color, n) => Array.from({ length: n }, (_, i) => makeLand(`${color}${i}`, { controller: 'o', produces: [color] }));
const yours = (power, toughness, iid = 'yours', over = {}) => makeCreature(iid, { controller: 'p', power, toughness, ...over });
const profile = id => ({ oppArch: { id, profileId: id } });
const board = (over, id = 'SYLVARA') => recomputeTypeEffects({ ...makeState(over), ...profile(id) });
const RICH = { W: 20, U: 20, B: 20, R: 20, G: 20, C: 20 };

/** Lets the AI act, and then resolves everything. */
function answer(s) {
  let ns = s;
  for (const a of aiDecide(s)) if (!['RESOLVE_STACK', 'PASS_PRIORITY'].includes(a.type)) ns = duelReducer(ns, a);
  while (ns.stack.length) ns = duelReducer(ns, { type: 'RESOLVE_STACK' });
  return ns;
}
const uses = s => aiDecide(s).filter(a => ['ACTIVATE_ABILITY', 'CAST_SPELL'].includes(a.type)).map(a => a.iid);
/** On to combat damage. The engine doesn't leave a phase while somebody may still reply. */
const strike = s => duelReducer({ ...s, priorityWindow: false }, { type: 'ADVANCE_PHASE' });
const lives = (s, iid) => s.o.bf.some(c => c.iid === iid);

/** The player casts `id`, and it waits on the stack. */
const cast = (s, id, tgt, xVal = 1) => duelReducer({ ...s, p: { ...s.p, hand: [real(id, 'p')], mana: RICH } }, { type: 'CAST_SPELL', who: 'p', iid: id, tgt, xVal });

/** After blocks. `blocks` maps each blocker to its attacker. */
function combat({ active = 'p', attackers, blocks = {}, ...over }) {
  const s = board({ active, phase: PHASE.COMBAT_AFTER_BLOCKERS, ...over });
  const place = c => (c.type === 'Land' ? c
    : { ...c, attacking: attackers.includes(c.iid), tapped: attackers.includes(c.iid), blocking: blocks[c.iid] ?? null });
  return { ...s, attackers, blockers: blocks, priorityWindow: active === 'p', p: { ...s.p, bf: s.p.bf.map(place) }, o: { ...s.o, bf: s.o.bf.map(place) } };
}

describe('@engine Scenario: the AI regenerates a creature in combat', () => {
  const fight = (over = {}) => combat({ attackers: ['yours'], blocks: { drudge_skeletons: 'yours' }, pBf: [yours(3, 3)], oBf: [real('drudge_skeletons'), ...lands('B', 1)], ...over });

  it('a blocker, in your turn', () => {
    expect(uses(fight())).toEqual(['drudge_skeletons']);
    const s = strike(answer(fight()));
    expect(lives(s, 'drudge_skeletons')).toBe(true);
    expect(lives(strike(fight()), 'drudge_skeletons')).toBe(false);
  });

  it('an attacker, in its own turn', () => {
    const s = combat({ active: 'o', attackers: ['uthden_troll'], blocks: { yours: 'uthden_troll' }, pBf: [yours(3, 3)], oBf: [real('uthden_troll'), ...lands('R', 1)] });
    expect(lives(strike(answer(s)), 'uthden_troll')).toBe(true);
  });

  it('only if it would die, can pay, and has not done so already', () => {
    expect(uses(fight({ pBf: [yours(0, 3)] }))).toEqual([]);
    expect(uses(fight({ oBf: [real('drudge_skeletons'), ...lands('R', 1)] }))).toEqual([]);
    expect(uses(answer(fight({ oBf: [real('drudge_skeletons'), ...lands('B', 3)] })))).toEqual([]);
    expect(uses(fight({ oBf: [real('drudge_skeletons', 'o', { cantRegenerateThisTurn: true }), ...lands('B', 1)] }))).toEqual([]);
    expect(uses({ ...fight(), fogActive: true })).toEqual([]);
  });

  it('waits until its ability has resolved', () => {
    const s = fight({ oBf: [real('drudge_skeletons'), ...lands('B', 3)] });
    const waiting = aiDecide(s).filter(a => a.type !== 'PASS_PRIORITY').reduce(duelReducer, s);
    expect([waiting.stack.length, uses(waiting)]).toEqual([1, []]);
  });

  it('the most valuable first, with mana for one', () => {
    const s = combat({ attackers: ['a', 'b'], blocks: { drudge_skeletons: 'a', sedge_troll: 'b' }, pBf: [yours(5, 5, 'a'), yours(5, 5, 'b')],
      oBf: [real('drudge_skeletons'), real('sedge_troll'), ...lands('B', 1)] });
    expect(uses(s)).toEqual(['sedge_troll']);
  });

  it('through another card', () => {
    const with_ = (oBf, over = {}) => combat({ attackers: ['yours'], blocks: { [oBf[0].iid]: 'yours' }, pBf: [yours(9, 9)], oBf, ...over });
    const saved = s => !lives(strike(s), s.o.bf[0].iid) && lives(strike(answer(s)), s.o.bf[0].iid);
    const bears = over => real('grizzly_bears', 'o', over);
    expect(uses(with_([bears(), ...lands('B', 3)]))).toEqual([]);
    // Zombie Master gives it to a creature with an ability of its own, or without.
    expect(saved(with_([real('scathe_zombies'), real('zombie_master'), ...lands('B', 1)]))).toBe(true);
    // The Brute, Ragnar, Elephant Graveyard, Death Ward, a corpse counter, and a matrix counter.
    expect(saved(with_([bears({ enchantments: [{ ...real('the_brute'), mod: { power: 1 } }] }), real('the_brute'), ...lands('R', 3)]))).toBe(true);
    expect(saved(with_([bears(), real('ragnar'), ...lands('G', 1), ...lands('W', 1), ...lands('U', 1)]))).toBe(true);
    expect(saved(with_([real('war_elephant'), real('elephant_graveyard')]))).toBe(true);
    expect(saved(with_([bears(), ...lands('W', 1)], { oHand: [real('death_ward')] }))).toBe(true);
    expect(saved(with_([real('scavenging_ghoul', 'o', { counters: { CORPSE: 1 } })]))).toBe(true);
    expect(saved(with_([real('scavenging_ghoul')]))).toBe(false);
    expect(saved(with_([bears({ counters: { MATRIX: 1 }, activated: { cost: 'counter', effect: 'matrixRegen' } })]))).toBe(true);
  });
});

describe('@engine Scenario: the AI regenerates a creature in response', () => {
  const home = (id, over = {}) => board({ active: 'p', phase: PHASE.MAIN_1, oBf: [real(id), ...lands('B', 3), ...lands('R', 3)], ...over });

  it.each([
    ['lightning_bolt', 'sedge_troll', 'sedge_troll'], ['disenchant', 'clay_statue', 'clay_statue'], ['fireball', 'sedge_troll', 'sedge_troll', 5],
    ['earthquake', 'sedge_troll', undefined, 5], ['inferno', 'sedge_troll', undefined],
  ])('%s against %s', (spell, id, tgt, x) => {
    const s = cast(home(id), spell, tgt, x);
    expect(uses(s)).toEqual([id]);
    expect(lives(answer(s), id)).toBe(true);
  });

  it('Nevinyrral\'s Disk', () => {
    const start = home('sedge_troll', { pBf: [real('nevinyrral_disk', 'p')] });
    const s = duelReducer({ ...start, p: { ...start.p, mana: RICH } }, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'nevinyrral_disk', tgt: null });
    expect(uses(s)).toEqual(['sedge_troll']);
    expect(lives(answer(s), 'sedge_troll')).toBe(true);
  });

  it('not where it would not help, or is not needed', () => {
    for (const [spell, id, tgt, x] of [
      ['terror', 'uthden_troll', 'uthden_troll'], ['wrath_of_god', 'sedge_troll'], ['disintegrate', 'sedge_troll', 'sedge_troll', 5], ['swords_to_plowshares', 'sedge_troll', 'sedge_troll'],
      ['unsummon', 'sedge_troll', 'sedge_troll'], ['fireball', 'sedge_troll', 'sedge_troll', 1], ['lightning_bolt', 'sedge_troll', 'o'], ['hurricane', 'sedge_troll', undefined, 9],
    ]) expect([spell, uses(cast(home(id), spell, tgt, x))]).toEqual([spell, []]);
  });

  it('in every step of its own turn too, and counterspells as well', () => {
    for (const phase of [PHASE.UPKEEP, PHASE.MAIN_1, PHASE.COMBAT_AFTER_ATTACKERS, PHASE.END]) {
      expect(uses(cast(home('sedge_troll', { active: 'o', phase }), 'lightning_bolt', 'sedge_troll'))).toEqual(['sedge_troll']);
      const blue = board({ active: 'o', phase, oHand: [real('counterspell')], oBf: lands('U', 2) });
      expect(uses(cast(blue, 'lightning_bolt', 'o'))).toEqual(['counterspell']);
    }
  });
});

describe('@engine Scenario: the AI counts on regeneration when it fights', () => {
  const blocks = (oBf, attackers = [yours(3, 3)]) => aiDecide({
    ...board({ active: 'p', phase: PHASE.COMBAT_BLOCKERS, pBf: attackers.map(c => ({ ...c, attacking: true, tapped: true })), oBf }), attackers: attackers.map(c => c.iid),
  }).filter(a => a.type === 'DECLARE_BLOCKER').map(a => a.blId);
  const attacks = (oBf, pBf, id = 'SYLVARA') => aiDecide(board({ active: 'o', phase: PHASE.COMBAT_ATTACKERS, oBf, pBf }, id))
    .filter(a => a.type === 'DECLARE_ATTACKER').map(a => a.iid);

  it('blocks with a creature that it can regenerate', () => {
    expect(blocks([real('drudge_skeletons'), ...lands('B', 1)])).toEqual(['drudge_skeletons']);
    expect(blocks([real('drudge_skeletons')])).toEqual([]);
  });

  it('spends each mana once', () => {
    const two = [real('drudge_skeletons'), real('walking_dead')];
    const both = [yours(3, 3, 'a'), yours(3, 3, 'b')];
    expect(blocks([...two, ...lands('B', 1)], both)).toHaveLength(1);
    expect(blocks([...two, ...lands('B', 2)], both)).toHaveLength(2);
  });

  it('attacks into a creature that would kill it', () => {
    expect(attacks([real('uthden_troll'), ...lands('R', 1)], [yours(2, 2)])).toEqual(['uthden_troll']);
    expect(attacks([real('uthden_troll')], [yours(2, 3)])).toEqual([]);
    expect(attacks([real('uthden_troll'), ...lands('R', 1)], [yours(2, 3)], 'KARAG')).toEqual(['uthden_troll']);
  });
});
