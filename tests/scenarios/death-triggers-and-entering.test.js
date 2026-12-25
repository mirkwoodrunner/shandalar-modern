/**
 * @module-tag engine
 */
// tests/scenarios/death-triggers-and-entering.test.js
// "When this creature dies" happens however the creature gets into the graveyard: by damage, destroyed by a
// spell or sacrificed. Until 2026-12-25 only damage and toughness counted. Also: what a creature does as it
// enters, when it wasn't cast, and Kismet for copies.

import { describe, it, expect } from 'vitest';
import { duelReducer, getPow, getTou, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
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
  return ns;
};
const RICH = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
const cast = (s, id, tgt, more = {}) => settle(duelReducer({ ...s, p: { ...s.p, hand: [real(id)], mana: RICH } },
  { type: 'CAST_SPELL', who: 'p', iid: id, tgt, xVal: 1, ...more }));
const choose = (s, optionId) => settle(duelReducer(s, { type: 'RESOLVE_CHOICE', optionId }));
const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);
const size = (s, iid) => [getPow(find(s, iid), s), getTou(find(s, iid), s)];
const buried = (s, who = 'p') => s[who].gy.map(c => c.id);
const birds = s => (s.pendingEndStepTokens ?? []).length;
const swamps = n => Array.from({ length: n }, (_, i) => real('swamp', 'p', { iid: `swamp-${i}` }));

describe.each([['at once', s => s], ['on the stack', onStack]])('@engine Scenario: "when this creature dies", %s', (_, rules) => {
  it.each(['lightning_bolt', 'shatter', 'wrath_of_god', 'nevinyrral_disk'])('Onulet and %s: 2 life, once', spell => {
    const s = rules(board(['onulet']));
    const after = spell === 'nevinyrral_disk'
      ? settle(duelReducer({ ...s, p: { ...s.p, mana: RICH, bf: [...s.p.bf, real(spell)] } }, { type: 'ACTIVATE_ABILITY', who: 'p', iid: spell }))
      : cast(s, spell, 'onulet');
    expect([after.p.life, buried(after).includes('onulet')]).toEqual([22, true]);
  });

  it('Rukh Egg and Terror: a bird is due, one', () => {
    expect(birds(cast(rules(board([], ['rukh_egg'])), 'terror', 'rukh_egg'))).toBe(1);
  });

  it('Rukh Egg as the cost of Sacrifice', () => {
    const s = cast(rules(board(['rukh_egg'])), 'sacrifice', undefined, { additionalCostIid: 'rukh_egg' });
    expect([birds(s), buried(s).includes('rukh_egg')]).toEqual([1, true]);
  });

  it('Cyclopean Mummy, destroyed: exiled', () => {
    const s = cast(rules(board([], ['cyclopean_mummy'])), 'wrath_of_god');
    expect([buried(s, 'o'), s.o.exile.map(c => c.id)]).toEqual([[], ['cyclopean_mummy']]);
  });

  it('Personal Incarnation, destroyed: half of its owner\'s life', () => {
    expect(cast(rules(board([], ['personal_incarnation'])), 'terror', 'personal_incarnation').o.life).toBe(10);
  });

  it('Abu Ja\'far, destroyed while it blocks: takes the attacker with it', () => {
    const s = rules(board([real('hill_giant', 'p', { attacking: true, tapped: true })], [real('abu_jasfar', 'o', { blocking: 'hill_giant' })],
      { phase: PHASE.COMBAT_BLOCKERS, attackers: ['hill_giant'] }));
    const after = cast(s, 'terror', 'abu_jasfar');
    expect([buried(after, 'o'), buried(after).includes('hill_giant')]).toEqual([['abu_jasfar'], true]);
  });

  it('Soul Net: once for each creature that Wrath of God destroys', () => {
    let s = cast(rules(board(['soul_net', 'grizzly_bears'], ['hill_giant'])), 'wrath_of_god');
    const start = s.p.life;
    let asked = 0;
    while (s.pendingChoice || s.stack.length) {
      if (s.pendingChoice) { asked++; s = { ...s, p: { ...s.p, mana: RICH } }; s = duelReducer(s, { type: 'RESOLVE_CHOICE', optionId: 'pay' }); }
      else s = duelReducer(s, { type: 'RESOLVE_STACK' });
    }
    expect([asked, s.p.life - start]).toEqual([2, 2]);
  });

  it('Soul Net and Balance: both questions are asked', () => {
    let s = cast(rules(board(['soul_net', 'grizzly_bears', 'hill_giant', 'gray_ogre'], ['craw_wurm'])), 'balance');
    const kinds = [];
    while (s.pendingChoice || s.stack.length) {
      if (!s.pendingChoice) { s = duelReducer(s, { type: 'RESOLVE_STACK' }); continue; }
      kinds.push(s.pendingChoice.kind);
      s = duelReducer({ ...s, p: { ...s.p, mana: RICH } }, { type: 'RESOLVE_CHOICE', optionId: s.pendingChoice.options[0].id });
    }
    expect([kinds.filter(k => k === 'balanceSacrifice').length, kinds.length, s.p.bf.filter(c => c.type === 'Creature').length, s.triggerQueue.length])
      .toEqual([2, 4, 1, 0]);
  });

  it('a creature that is exiled doesn\'t die', () => {
    expect(cast(rules(board(['onulet'])), 'swords_to_plowshares', 'onulet').p.life).toBe(22); // Its power, not its ability.
    expect(birds(cast(rules(board([], ['rukh_egg'])), 'swords_to_plowshares', 'rukh_egg'))).toBe(0);
    const burnt = cast(rules(board([], [real('rukh_egg', 'o', { exileOnDeathThisTurn: true })])), 'lightning_bolt', 'rukh_egg');
    expect([birds(burnt), burnt.o.exile.map(c => c.id)]).toEqual([0, ['rukh_egg']]);
  });

  it('nor does one that returns to hand, or an artifact that isn\'t a creature', () => {
    expect(birds(cast(rules(board([], ['rukh_egg'])), 'unsummon', 'rukh_egg'))).toBe(0);
    expect(cast(rules(board(['soul_net'], ['sol_ring'])), 'shatter', 'sol_ring').pendingChoice).toBeNull();
  });
});

describe('@engine Scenario: a creature enters without being cast', () => {
  const back = (id, p = []) => {
    const s = board(p);
    return cast({ ...s, p: { ...s.p, gy: [real(id)] } }, 'animate_dead', id);
  };

  it('Primal Clay: its controller picks a form', () => {
    const asked = back('primal_clay');
    expect(asked.pendingChoice).toMatchObject({ kind: 'primalClayChoice', controller: 'p' });
    expect(size(choose(asked, 'flying'), 'primal_clay')).toEqual([2, 2]);
  });

  it('Primal Clay: its old form is gone', () => {
    const wall = choose(cast(board([]), 'primal_clay'), 'wall');
    const dead = cast(wall, 'shatter', 'primal_clay');
    expect(dead.p.gy.find(c => c.id === 'primal_clay')).toMatchObject({ power: 0, toughness: 0, keywords: [], subtype: 'Shapeshifter' });
    const s = choose(cast(dead, 'animate_dead', 'primal_clay'), 'vanilla');
    expect([size(s, 'primal_clay'), find(s, 'primal_clay').subtype]).toEqual([[3, 3], 'Shapeshifter']);
  });

  it('Shapeshifter: a new number', () => {
    const asked = back('shapeshifter');
    expect(asked.pendingChoice).toMatchObject({ kind: 'numberChoice', controller: 'p' });
    expect(size(choose(asked, '5'), 'shapeshifter')).toEqual([5, 2]);
    const dead = cast(choose(asked, '5'), 'shatter', 'shapeshifter');
    expect('chosenNumber' in dead.p.gy.find(c => c.id === 'shapeshifter')).toBe(false);
  });

  it('Mold Demon: two Swamps, or it is sacrificed', () => {
    const paid = back('mold_demon', swamps(3));
    expect([size(paid, 'mold_demon'), paid.p.bf.filter(c => c.id === 'swamp').length]).toEqual([[6, 6], 1]);
    const poor = back('mold_demon', swamps(1));
    expect([find(poor, 'mold_demon'), buried(poor).filter(id => id === 'mold_demon').length, !!poor.skipEtbPush]).toEqual([undefined, 1, false]);
    expect(find(cast(poor, 'grizzly_bears'), 'grizzly_bears')).toBeTruthy();
  });

  it('Hazezon Tamar: Sand Warriors in the next upkeep', () => {
    expect(back('hazezon_tamar', swamps(2)).pendingUpkeepTokens).toMatchObject([{ tokenId: 'sand_warrior', count: 2, controller: 'p' }]);
  });

  it('phasing in is not entering: Oubliette gives Primal Clay and Shapeshifter back as they were', () => {
    for (const [id, answer, was] of [['primal_clay', 'wall', [1, 6]], ['shapeshifter', '5', [5, 2]]]) {
      const phased = cast(choose(cast(board([]), id), answer), 'oubliette', id);
      expect(find(phased, id)).toBeUndefined();
      const s = cast(phased, 'disenchant', 'oubliette');
      expect([size(s, id), s.pendingChoice]).toEqual([was, null]);
    }
  });
});

describe('@engine Scenario: Kismet', () => {
  it.each([['clone', true], ['vesuvan_doppelganger', true], ['grizzly_bears', true]])('%s enters tapped', (id, tapped) => {
    const s = cast(board([], ['kismet', 'hill_giant']), id, id === 'grizzly_bears' ? undefined : 'hill_giant');
    expect(find(s, id).tapped).toBe(tapped);
  });

  it('Copy Artifact and the token of Dance of Many do too, but nothing with a Kismet of your own', () => {
    expect(find(cast(board([], ['kismet', 'sol_ring']), 'copy_artifact', 'sol_ring'), 'copy_artifact').tapped).toBe(true);
    expect(cast(board([], ['kismet', 'hill_giant']), 'dance_of_many', 'hill_giant').p.bf.find(c => c.isToken).tapped).toBe(true);
    expect(find(cast(board(['kismet'], ['hill_giant']), 'clone', 'hill_giant'), 'clone').tapped).toBe(false);
  });
});
