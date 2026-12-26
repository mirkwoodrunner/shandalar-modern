/**
 * @module-tag engine
 */
// tests/scenarios/copies-enter-and-die-as-cards-do.test.js
// What a creature does as it enters, its copy does too. A copy that leaves the battlefield is its own card
// again. Clone goes the same way as the other copies, and tokens and copies can be copied.

import { describe, it, expect } from 'vitest';
import { duelReducer, getPow, getTou, hasKw, makeTokenInstance, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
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
  return ns;
};
const RICH = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
const cast = (s, id, tgt, who = 'p') => settle(duelReducer({ ...s, [who]: { ...s[who], hand: [real(id, who)], mana: RICH } },
  { type: 'CAST_SPELL', who, iid: id, tgt, xVal: 1 }));
const choose = (s, optionId) => settle(duelReducer(s, { type: 'RESOLVE_CHOICE', optionId }));
const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);
const size = (s, iid) => [getPow(find(s, iid), s), getTou(find(s, iid), s)];
const buried = (s, who = 'p') => s[who].gy.map(c => c.id);
const swamps = n => Array.from({ length: n }, (_, i) => real('swamp', 'p', { iid: `swamp-${i}` }));
/** To the player's next upkeep, where Doppelganger asks for a target. */
const upkeep = s => duelReducer({ ...s, phase: PHASE.UNTAP, active: 'p' }, { type: 'ADVANCE_PHASE' });
const become = (s, id) => duelReducer(upkeep(s), { type: 'RESOLVE_TRIGGER_TARGET', iid: id });

/** The enemy's Primal Clay, in the form that it took as it entered. */
const enemyClay = (form, s = board([])) => {
  const theirs = cast({ ...s, active: 'o' }, 'primal_clay', undefined, 'o');
  return { ...choose(theirs, form), active: 'p' };
};

const CLONE = 'clone';
const VESUVAN = 'vesuvan_doppelganger';
const COPIERS = [CLONE, VESUVAN];

describe.each(COPIERS)('@engine Scenario: %s does what the creature does as it enters', copier => {
  it('Hazezon Tamar: Sand Warriors in the next upkeep, for each land its controller has', () => {
    let s = cast(board(swamps(3), ['hazezon_tamar']), copier, 'hazezon_tamar');
    expect(find(s, copier).name).toBe('Hazezon Tamar');
    s = upkeep(s);
    const warriors = s.p.bf.filter(c => c.tokenId === 'sand_warrior');
    expect(warriors.length).toBe(3);
    // They go when the copy does.
    if (s.pendingTriggerTarget) s = duelReducer(s, { type: 'RESOLVE_TRIGGER_TARGET', iid: null });
    s = cast({ ...s, phase: PHASE.MAIN_1 }, 'swords_to_plowshares', copier);
    expect([s.p.exile.map(c => c.id), s.p.bf.some(c => c.tokenId)]).toEqual([[copier], false]);
  });

  it('Mold Demon: two Swamps, or it is sacrificed', () => {
    const paid = cast(board(swamps(3), ['mold_demon']), copier, 'mold_demon');
    expect([size(paid, copier), paid.p.bf.filter(c => c.id === 'swamp').length]).toEqual([[6, 6], 1]);
    let poor = cast(board(swamps(1), ['mold_demon']), copier, 'mold_demon');
    expect([find(poor, copier), buried(poor)]).toEqual([undefined, [copier]]);
    // The next permanent still arrives.
    poor = cast(poor, 'grizzly_bears');
    expect(find(poor, 'grizzly_bears')).toBeTruthy();
  });

  it('Primal Clay: its controller picks a form for it', () => {
    const asked = cast(enemyClay('wall'), copier, 'primal_clay');
    expect(asked.pendingChoice).toMatchObject({ kind: 'primalClayChoice', controller: 'p' });
    expect(size(choose(asked, 'vanilla'), copier)).toEqual([3, 3]);
  });

  it('Primal Clay: it keeps the wings of the one it copies', () => {
    const clay = enemyClay('flying');
    expect(size(clay, 'primal_clay')).toEqual([2, 2]);
    const s = choose(cast(clay, copier, 'primal_clay'), 'wall');
    expect([size(s, copier), hasKw(find(s, copier), 'FLYING', s), hasKw(find(s, copier), 'DEFENDER', s), find(s, copier).subtype])
      .toEqual([[1, 6], true, true, 'Shapeshifter Wall']);
  });

  it('Shapeshifter: a number of its own', () => {
    const s = cast(board([], [real('shapeshifter', 'o', { chosenNumber: 6 })]), copier, 'shapeshifter');
    expect(s.pendingChoice).toMatchObject({ kind: 'numberChoice', controller: 'p' });
    expect([size(choose(s, '3'), copier), size(s, 'shapeshifter')]).toEqual([[3, 4], [6, 1]]);
    expect(s.p.bf.length).toBe(1);
  });

  it('Triskelion: three counters', () => {
    expect(size(cast(board([], ['triskelion']), copier, 'triskelion'), copier)).toEqual([4, 4]);
  });

  it('a token, and not as a token', () => {
    const wasp = { ...makeTokenInstance('wasp', 'o'), iid: 'wasp', eotBuffs: [] };
    let s = cast(board([], [wasp]), copier, 'wasp');
    expect(find(s, copier)).toMatchObject({ name: 'Wasp', tokenId: 'wasp' });
    expect([size(s, copier), !!find(s, copier).isToken]).toEqual([[1, 1], false]);
    s = cast(s, 'unsummon', copier);
    expect(s.p.hand.map(c => c.id)).toEqual([copier]);
  });

  it('nothing to copy: it dies as itself', () => {
    const s = cast(board([]), copier);
    expect([s.p.bf, buried(s)]).toEqual([[], [copier]]);
  });
});

describe('@engine Scenario: other copies as they enter', () => {
  it('Dance of Many: the token does it too', () => {
    const paid = cast(board(swamps(2), ['mold_demon']), 'dance_of_many', 'mold_demon');
    expect([paid.p.bf.map(c => c.name).sort(), buried(paid)]).toEqual([['Dance of Many', 'Mold Demon'], ['swamp', 'swamp']]);
    const poor = cast(board([], ['mold_demon']), 'dance_of_many', 'mold_demon');
    expect([poor.p.bf.map(c => c.name), buried(poor)]).toEqual([[], ['dance_of_many']]); // The token is gone, so it is sacrificed.
    const clay = choose(cast(enemyClay('vanilla'), 'dance_of_many', 'primal_clay'), 'flying');
    expect(size(clay, clay.p.bf.find(c => c.isToken).iid)).toEqual([2, 2]);
  });

  it('Copy Artifact: Primal Clay\'s form, and it stays an enchantment', () => {
    const s = choose(cast(enemyClay('vanilla'), 'copy_artifact', 'primal_clay'), 'vanilla');
    expect([size(s, 'copy_artifact'), find(s, 'copy_artifact').type]).toEqual([[3, 3], 'Artifact Creature Enchantment']);
  });

  it('a Doppelganger that changes later doesn\'t enter, so it does none of it', () => {
    const start = cast(board([], ['hill_giant']), VESUVAN, 'hill_giant');
    const next = id => become({ ...start, o: { ...start.o, bf: [real(id, 'o')] } }, id);
    expect(size(next('mold_demon'), VESUVAN)).toEqual([6, 6]);
    expect(next('hazezon_tamar').pendingUpkeepTokens ?? []).toEqual([]);
  });

  it('a Doppelganger that becomes a Primal Clay on the battlefield has the form of that one', () => {
    const start = cast(board([], ['hill_giant']), VESUVAN, 'hill_giant');
    const clay = enemyClay('flying', { ...start, o: { ...start.o, bf: [] } });
    const s = become(clay, 'primal_clay');
    expect([size(s, VESUVAN), hasKw(find(s, VESUVAN), 'FLYING', s), s.pendingChoice]).toEqual([[2, 2], true, null]);
    const giant = become({ ...s, o: { ...s.o, bf: [real('hill_giant', 'o')] } }, 'hill_giant');
    expect([size(giant, VESUVAN), hasKw(find(giant, VESUVAN), 'FLYING', giant)]).toEqual([[3, 3], false]);
  });

  it('a Doppelganger that is a Shapeshifter is asked for a form and for a number in its upkeep', () => {
    const start = choose(cast(board([], ['shapeshifter']), VESUVAN, 'shapeshifter'), '2');
    let s = upkeep(start);
    expect([s.pendingTriggerTarget?.sourceCardId, s.pendingChoice?.sourceCardId]).toEqual([VESUVAN, VESUVAN]);
    s = duelReducer(choose(s, '4'), { type: 'RESOLVE_TRIGGER_TARGET', iid: null });
    expect([size(s, VESUVAN), s.pendingTriggerTarget, s.pendingChoice]).toEqual([[4, 3], null, null]);
  });
});

describe('@engine Scenario: a copy of a copy', () => {
  it('Clone of a Doppelganger is blue and can change too', () => {
    const s = cast(cast(board([], ['hill_giant']), VESUVAN, 'hill_giant'), CLONE, VESUVAN);
    expect(find(s, CLONE)).toMatchObject({ name: 'Hill Giant', color: 'U' });
    expect(find(s, CLONE).triggeredAbilities.map(a => a.id)).toEqual(['vesuvan_doppelganger_upkeep_recopy']);
  });

  it('Clone copies the card: no counters, Auras, lord\'s gifts or tapping', () => {
    const giant = real('hill_giant', 'o', { tapped: true, damage: 1, counters: { P1P1: 2 }, regenerating: true, colorEff: 'B' });
    const s = cast(board([], [giant]), CLONE, 'hill_giant');
    expect(find(s, CLONE)).toMatchObject({ tapped: false, damage: 0, counters: {}, enchantments: [], color: 'R' });
    expect([size(s, CLONE), find(s, CLONE).regenerating, find(s, CLONE).colorEff ?? 'R']).toEqual([[3, 3], undefined, 'R']);
  });

  it('a Doppelganger that copies itself still asks only once in each upkeep', () => {
    const s = become(cast(board([], ['hill_giant']), VESUVAN, 'hill_giant'), VESUVAN);
    expect(find(s, VESUVAN).triggeredAbilities.length).toBe(1);
  });

  it('a token of a size of its own keeps that size', () => {
    const spawn = { ...makeTokenInstance('spawn_of_azar', 'o'), iid: 'spawn', eotBuffs: [], power: 3, toughness: 2, copyValues: { power: 3, toughness: 2 } };
    expect(size(cast(board([], [spawn]), CLONE, 'spawn'), CLONE)).toEqual([3, 2]);
  });
});

describe('@engine Scenario: a copy that leaves the battlefield is its own card', () => {
  const MOVES = [['terror', 'gy'], ['swords_to_plowshares', 'exile'], ['unsummon', 'hand']];
  const cases = COPIERS.flatMap(c => MOVES.map(m => [c, ...m]));
  it.each(cases)('%s after %s, in %s', (copier, spell, zone) => {
    const s = cast(cast(board([], ['hill_giant']), copier, 'hill_giant'), spell, copier);
    expect(s.p[zone].filter(c => c.iid === copier).map(c => [c.id, c.power, c.color, c.ownCard])).toEqual([[copier, 0, 'U', undefined]]);
  });

  it('Copy Artifact, destroyed', () => {
    const s = cast(cast(board([], ['juggernaut']), 'copy_artifact', 'juggernaut'), 'shatter', 'copy_artifact');
    expect(s.p.gy.find(c => c.iid === 'copy_artifact')).toMatchObject({ id: 'copy_artifact', type: 'Enchantment' });
  });

  it('what the copied creature does as it dies still happens', () => {
    const s = cast(cast(board([], ['onulet']), CLONE, 'onulet'), 'lightning_bolt', CLONE);
    expect([s.p.life, buried(s)]).toEqual([22, [CLONE, 'lightning_bolt']]);
  });

  it('it can be cast again, as a copy of something else', () => {
    let s = cast(cast(board([], ['hill_giant', 'grizzly_bears']), CLONE, 'hill_giant'), 'unsummon', CLONE);
    s = settle(duelReducer({ ...s, p: { ...s.p, mana: RICH } }, { type: 'CAST_SPELL', who: 'p', iid: CLONE, tgt: 'grizzly_bears', xVal: 1 }));
    expect(find(s, CLONE).name).toBe('Grizzly Bears');
  });

  it('phased out by Oubliette it stays a copy', () => {
    let s = cast(cast(board([], ['hill_giant']), CLONE, 'hill_giant'), 'oubliette', CLONE);
    expect(find(s, CLONE)).toBeUndefined();
    s = cast(s, 'disenchant', 'oubliette');
    expect(find(s, CLONE)).toMatchObject({ name: 'Hill Giant', tapped: true });
    expect([s.pendingChoice, buried(cast(s, 'terror', CLONE)).includes(CLONE)]).toEqual([null, true]);
  });
});

describe('@engine Scenario: a copy that returns from the graveyard', () => {
  const withDead = (id, o, who = 'p') => {
    const s = board([], o);
    return { ...s, [who]: { ...s[who], gy: [real(id, who)] } };
  };
  it.each(COPIERS)('%s copies again, the biggest creature first in the list', copier => {
    const asked = cast(withDead(copier, ['grizzly_bears', 'hill_giant']), 'animate_dead', copier);
    expect(asked.pendingChoice).toMatchObject({ kind: 'enterAsCopy', controller: 'p' });
    expect(asked.pendingChoice.options.map(o => o.id)).toEqual(['hill_giant', 'grizzly_bears', 'NONE']);
    const s = choose(asked, 'grizzly_bears');
    expect([find(s, copier).name, s.p.bf.filter(c => c.iid === copier).length]).toEqual(['Grizzly Bears', 1]);
    expect(buried(cast(s, 'terror', copier))).toContain(copier);
  });

  it('a creature with something to do as it enters does it', () => {
    const s = choose(cast(withDead(CLONE, ['mold_demon']), 'animate_dead', CLONE), 'mold_demon');
    expect([find(s, CLONE), buried(s).includes(CLONE), !!s.skipEtbPush]).toEqual([undefined, true, false]);
  });

  it.each([['choosing nothing', ['hill_giant']], ['with nothing to copy', []]])('%s, it dies', (_, o) => {
    let s = cast(withDead(CLONE, o), 'animate_dead', CLONE);
    if (s.pendingChoice) s = choose(s, 'NONE');
    expect([find(s, CLONE), buried(s).includes(CLONE)]).toEqual([undefined, true]);
  });
});
