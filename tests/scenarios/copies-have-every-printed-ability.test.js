/**
 * @module-tag engine
 */
// tests/scenarios/copies-have-every-printed-ability.test.js
// A copy has everything that is printed on the card, and nothing of what it was before. Until 2026-12-25,
// applyPermanentCopy took a fixed list of fields that left out protection, triggered abilities and more.
// Also Kird Ape, which was 1/2 without a Forest.

import { describe, it, expect } from 'vitest';
import { canBlockDuel, duelReducer, getPow, getTou, hasKw, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { ALL_CARDS, getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller = 'p', over = {}) => ({
  ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, attacking: false, blocking: null,
  damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const board = (p, o = [], over = {}) => recomputeTypeEffects(makeState({
  pBf: p.map(c => (typeof c === 'string' ? real(c) : c)), oBf: o.map(c => (typeof c === 'string' ? real(c, 'o') : c)), ...over,
}));
const settle = s => {
  let ns = s;
  while (ns.stack.length) ns = duelReducer(ns, { type: 'RESOLVE_STACK' });
  return ns;
};
const cast = (s, id, tgt) => settle(duelReducer({ ...s, p: { ...s.p, hand: [real(id)], mana: { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 } } },
  { type: 'CAST_SPELL', who: 'p', iid: id, tgt, xVal: 1 }));
const VESUVAN = 'vesuvan_doppelganger';
const mine = (s, iid = VESUVAN) => s.p.bf.find(c => c.iid === iid);
const copyOf = (id, more = []) => cast(board(more, [id]), VESUVAN, id);
const become = (s, id) => duelReducer(
  duelReducer({ ...s, phase: PHASE.UNTAP, active: 'p', p: { ...s.p, mana: {} }, o: { ...s.o, bf: [real(id, 'o')] } }, { type: 'ADVANCE_PHASE' }),
  { type: 'RESOLVE_TRIGGER_TARGET', iid: id });

describe('@engine Scenario: Kird Ape', () => {
  it.each([[[], [1, 1]], [['forest'], [2, 3]], [['taiga'], [2, 3]], [['mountain'], [1, 1]]])('with %j', (lands, size) => {
    const s = board(['kird_ape', ...lands], ['forest']);
    expect([getPow(mine(s, 'kird_ape'), s), getTou(mine(s, 'kird_ape'), s)]).toEqual(size);
  });
});

describe('@engine Scenario: a copy has everything that is printed on the card', () => {
  // Everything but the color. Creatures with a printed toughness of 0 or * are left out, because most of them
  // would die at once on this board. Commander Greven would be the only creature that he could
  // sacrifice, Rathi Dragon has too few Mountains, and Wild Wurm may return to the hand.
  // A copy of Dark Hatchling or Bone Shredder isn't black, so its own trigger destroys it.
  // A copy of Tethered Griffin is sacrificed, because there is no enchantment. Spined Fluke has to be
  // sacrificed itself, Body Snatcher is exiled without a card to discard, and Sleeper Agent changes sides.
  const creatures = ALL_CARDS.filter(c => c.type.includes('Creature') && typeof c.toughness === 'number' && c.toughness > 0 && ![VESUVAN, 'commander_greven_il_vec', 'rathi_dragon', 'wild_wurm', 'dark_hatchling', 'bone_shredder', 'tethered_griffin', 'spined_fluke', 'body_snatcher', 'sleeper_agent', 'covetous_dragon', 'emperor_crocodile'].includes(c.id));
  it(`for each of ${creatures.length} creatures`, () => {
    const missing = creatures.flatMap(({ id }) => {
      // The second Swamp is for the copy of Mold Demon.
      const s = copyOf(id, ['island', 'forest', 'plains', 'swamp', 'mountain', real('swamp', 'p', { iid: 'swamp-2' })]);
      const copy = mine(s);
      if (!copy) return [`${id}: gone`];
      const { color: _, triggeredAbilities = [], ...printed } = getCardById(id);
      expect(copy.triggeredAbilities.map(a => a.id)).toEqual([...triggeredAbilities.map(a => a.id), 'vesuvan_doppelganger_upkeep_recopy']);
      return Object.keys(printed).filter(key => JSON.stringify(copy[key]) !== JSON.stringify(printed[key])).map(key => `${id}: ${key}`);
    });
    expect(missing).toEqual([]);
  });

  it.each([VESUVAN, 'clone'])('%s copies a creature with protection from blue, which it doesn\'t target', id => {
    const s = cast(board([], [real('hill_giant', 'o', { protection: ['blue'] })]), id, 'hill_giant');
    expect(mine(s, id)?.name).toBe('Hill Giant');
  });

  it('a blue spell that targets still can\'t aim at one', () => {
    const s = cast(board([], [real('hill_giant', 'o', { protection: ['blue'] })]), 'unsummon', 'hill_giant');
    expect(s.o.bf.map(c => c.id)).toEqual(['hill_giant']);
  });

  it('protection: a black creature can\'t block a copy of White Knight, and Terror can\'t destroy it', () => {
    const s = copyOf('white_knight');
    const bear = { ...real('scathe_zombies', 'o') };
    expect(canBlockDuel(bear, mine(s), [bear], s)).toBe(false);
    expect(mine(cast(s, 'terror', VESUVAN))).toBeTruthy();
    const plain = copyOf('grizzly_bears');
    expect(mine(cast(plain, 'terror', VESUVAN))).toBeUndefined();
  });

  it('a triggered ability: Hypnotic Specter makes the enemy discard', () => {
    const start = copyOf('hypnotic_specter');
    let s = { ...start, phase: PHASE.COMBAT_ATTACKERS, active: 'p', o: { ...start.o, bf: [], hand: [real('swamp', 'o')] },
      p: { ...start.p, bf: start.p.bf.map(c => ({ ...c, summoningSick: false })) } };
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: VESUVAN });
    while (s.phase !== PHASE.COMBAT_END) s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    expect([s.o.life, s.o.hand.length]).toEqual([start.o.life - 2, 0]);
  });

  it('enters with counters, but gets none when it becomes the same later', () => {
    expect(mine(copyOf('triskelion')).counters).toEqual({ P1P1: 3 });
    expect(mine(become(copyOf('hill_giant'), 'triskelion')).counters).toEqual({});
  });

  it('Copy Artifact: enters tapped as Nevinyrral\'s Disk, with its ability', () => {
    const s = cast(board([], ['nevinyrral_disk']), 'copy_artifact', 'nevinyrral_disk');
    expect(mine(s, 'copy_artifact')).toMatchObject({ tapped: true, name: "Nevinyrral's Disk", type: 'Artifact Enchantment', activated: { effect: 'armageddonDisk' } });
  });

  it('Dance of Many: the token has the copied abilities too, and still belongs to its Dance', () => {
    const s = cast(board([], ['hypnotic_specter']), 'dance_of_many', 'hypnotic_specter');
    const token = s.p.bf.find(c => c.isToken);
    expect(token.triggeredAbilities.map(a => a.id)).toEqual(['specter_discard', 'dance_of_many_token_leaves']);
    expect(mine(s, 'dance_of_many').linkedTokenIid).toBe(token.iid);
  });
});

describe('@engine Scenario: a copy has nothing of what it was before', () => {
  it('loses protection, triggers and rules of its old form, and keeps the wound and the ability to change', () => {
    const start = copyOf('white_knight');
    const s = become({ ...start, p: { ...start.p, bf: [{ ...mine(start), damage: 1, counters: { P1P1: 1 } }] } }, 'hypnotic_specter');
    expect(mine(s)).toMatchObject({ name: 'Hypnotic Specter', color: 'U', damage: 1, counters: { P1P1: 1 } });
    expect(['protection' in mine(s), hasKw(mine(s), 'FIRST_STRIKE', s), hasKw(mine(s), 'FLYING', s)]).toEqual([false, false, true]);
    const again = become(s, 'grizzly_bears');
    expect(mine(again).triggeredAbilities.map(a => a.id)).toEqual(['vesuvan_doppelganger_upkeep_recopy']);
  });

  it('is not sacrificed for the Islands that only its old form needed', () => {
    const s = become(copyOf('sea_serpent', ['island']), 'hill_giant');
    const dry = settle(duelReducer({ ...s, stack: [], p: { ...s.p, bf: [mine(s)] } }, { type: 'ADVANCE_PHASE' }));
    expect(mine(dry)?.name).toBe('Hill Giant');
  });

  it('gives up the words that Sleight of Mind had changed', () => {
    let s = copyOf('white_knight');
    s = { ...s, p: { ...s.p, bf: [{ ...mine(s), protection: ['red'], printedWords: { protection: ['black'], text: 'old' } }] } };
    expect(['printedWords' in mine(become(s, 'hill_giant')), 'protection' in mine(become(s, 'hill_giant'))]).toEqual([false, false]);
  });
});
