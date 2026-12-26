/**
 * @module-tag engine
 */
// Two-Headed Giant of Foriys: "This creature can block an additional creature each combat."

import { describe, it, expect } from 'vitest';
import { makeState } from '../../src/engine/__tests__/_factory.js';
import { allBlocks, blocksOf, canBlockTwo, duelReducer, isBlocked, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { aiDecide } from '../../src/engine/AI.js';
import { PHASE } from '../../src/engine/phases.js';
import { getCardById } from '../../src/data/cards.js';

const GIANT = 'two_headed_giant_of_foriys';
const real = (id, controller, over = {}) => ({
  ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, attacking: false, blocking: null,
  damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
/** These attack `defender`, who has the Giant and is asked for blocks. Each is a card id, or [id, changes]. */
const attackOn = (defender, attackers, others = [], giant = {}, life = 20) => {
  const attacker = defender === 'p' ? 'o' : 'p';
  const make = (list, who, over) => list.map(c => (Array.isArray(c) ? real(c[0], who, { iid: c[0], ...c[1], ...over }) : real(c, who, over)));
  const attacking = make(attackers, attacker, { attacking: true, tapped: true });
  const defending = [real(GIANT, defender, giant), ...make(others, defender)];
  const s = makeState(defender === 'p' ? { pBf: defending, oBf: attacking } : { pBf: attacking, oBf: defending });
  return recomputeTypeEffects({ ...s, active: attacker, phase: PHASE.COMBAT_BLOCKERS, attackers: attacking.map(c => c.iid), blockers: {},
    [defender]: { ...s[defender], life } });
};
const block = (s, ...pairs) => pairs.reduce((ns, [blId, attId]) => duelReducer(ns, { type: 'DECLARE_BLOCKER', blId, attId }), s);
const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);
/** Answers with the order that puts `first` first. */
const finish = (s, first) => {
  let ns = s;
  for (let i = 0; ns.phase !== PHASE.MAIN_2 && i < 40; i++) {
    if (ns.pendingChoice) ns = duelReducer(ns, { type: 'RESOLVE_CHOICE', optionId: (ns.pendingChoice.options.find(o => o.order?.[0] === first) ?? ns.pendingChoice.options[0]).id });
    else if (ns.stack.length) ns = duelReducer(ns, { type: 'RESOLVE_STACK' });
    else ns = duelReducer({ ...ns, priorityWindow: false }, { type: 'ADVANCE_PHASE' });
  }
  return ns;
};

describe('@engine Scenario: Two-Headed Giant of Foriys', () => {
  it('blocks two attackers, and nothing gets through', () => {
    const s = block(attackOn('p', ['gray_ogre', 'grizzly_bears']), [GIANT, 'gray_ogre'], [GIANT, 'grizzly_bears']);
    expect(blocksOf(s, GIANT)).toEqual(['gray_ogre', 'grizzly_bears']);
    expect(['gray_ogre', 'grizzly_bears'].map(iid => isBlocked(s, iid))).toEqual([true, true]);
    const after = finish(s);
    expect([after.p.life, find(after, 'gray_ogre'), find(after, 'grizzly_bears'), find(after, GIANT)]).toEqual([20, undefined, undefined, undefined]);
  });

  it.each(['hill_giant', 'gray_ogre'])('its controller chooses to kill the %s first', first => {
    const s = block(attackOn('p', ['hill_giant', 'gray_ogre'], [], { toughness: 9 }), [GIANT, 'hill_giant'], [GIANT, 'gray_ogre']);
    const after = finish({ ...s, p: { ...s.p, bf: s.p.bf.map(c => ({ ...c, power: 3 })) } }, first);
    expect(find(after, first)).toBeUndefined();
    expect(after.o.bf).toHaveLength(1);
  });

  it('deals all of its damage, the rest to the last one', () => {
    const s = block(attackOn('p', ['grizzly_bears', ['gray_ogre', { toughness: 9 }]], [], { power: 7, toughness: 9 }), [GIANT, 'grizzly_bears'], [GIANT, 'gray_ogre']);
    const damaged = duelReducer({ ...s, phase: PHASE.COMBAT_AFTER_BLOCKERS }, { type: 'ADVANCE_PHASE' });
    const answered = damaged.pendingChoice ? duelReducer(damaged, { type: 'RESOLVE_CHOICE', optionId: damaged.pendingChoice.options.find(o => o.order[0] === 'grizzly_bears').id }) : damaged;
    expect([find(answered, 'grizzly_bears'), find(answered, 'gray_ogre').damage]).toEqual([undefined, 5]);
  });

  it('blocks no third one: that takes the place of the second', () => {
    const s = block(attackOn('p', ['hill_giant', 'gray_ogre', 'grizzly_bears']), [GIANT, 'hill_giant'], [GIANT, 'gray_ogre'], [GIANT, 'grizzly_bears']);
    expect(blocksOf(s, GIANT)).toEqual(['hill_giant', 'grizzly_bears']);
    expect(finish(s).p.life).toBe(18);
  });

  it('a block can be taken back, either of the two', () => {
    const s = block(attackOn('p', ['gray_ogre', 'grizzly_bears']), [GIANT, 'gray_ogre'], [GIANT, 'grizzly_bears']);
    const taken = iid => block(s, [GIANT, iid]);
    expect([blocksOf(taken('gray_ogre'), GIANT), find(taken('gray_ogre'), GIANT).blocking]).toEqual([['grizzly_bears'], 'grizzly_bears']);
    expect(blocksOf(taken('grizzly_bears'), GIANT)).toEqual(['gray_ogre']);
    const none = block(s, [GIANT, 'gray_ogre'], [GIANT, 'grizzly_bears']);
    expect([allBlocks(none), find(none, GIANT).blocking]).toEqual([[], null]);
  });

  it("any other creature, and a Giant without its abilities, blocks one", () => {
    const s = block(attackOn('p', ['gray_ogre', 'grizzly_bears'], ['craw_wurm']), ['craw_wurm', 'gray_ogre'], ['craw_wurm', 'grizzly_bears']);
    expect(blocksOf(s, 'craw_wurm')).toEqual(['grizzly_bears']);
    expect([canBlockTwo(getCardById(GIANT)), canBlockTwo({ ...getCardById(GIANT), abilitiesLost: true })]).toEqual([true, false]);
  });

  it('both stay blocked when it is gone', () => {
    const s = block(attackOn('p', ['gray_ogre', 'grizzly_bears']), [GIANT, 'gray_ogre'], [GIANT, 'grizzly_bears']);
    expect(finish({ ...s, p: { ...s.p, bf: [] } }).p.life).toBe(20);
  });

  it('counts for the Rampage of the second one', () => {
    const s = block(attackOn('p', ['gray_ogre', ['craw_wurm', { keywords: ['RAMPAGE'], rampage: 2, toughness: 9 }]], ['hill_giant']),
      ['hill_giant', 'craw_wurm'], [GIANT, 'gray_ogre'], [GIANT, 'craw_wurm']);
    const after = duelReducer({ ...s, priorityWindow: false }, { type: 'ADVANCE_PHASE' });
    expect(find(after, 'craw_wurm').eotBuffs).toContainEqual(expect.objectContaining({ power: 2, toughness: 2 }));
  });

  it("Abu Ja'far takes it along as the second one", () => {
    const after = finish(block(attackOn('p', ['gray_ogre', 'abu_jasfar'], [], { toughness: 9 }), [GIANT, 'gray_ogre'], [GIANT, 'abu_jasfar']));
    expect([find(after, 'abu_jasfar'), find(after, GIANT)]).toEqual([undefined, undefined]);
  });

  it('starts the next combat without blocks', () => {
    const after = finish(block(attackOn('p', ['gray_ogre', 'grizzly_bears'], [], { toughness: 9 }), [GIANT, 'gray_ogre'], [GIANT, 'grizzly_bears']));
    expect([allBlocks(after), find(after, GIANT).blocking]).toEqual([[], null]);
  });

  describe('the AI', () => {
    const blocks = s => aiDecide(s).filter(a => a.type === 'DECLARE_BLOCKER').map(a => [a.blId, a.attId]);
    it('blocks two when the Giant survives both', () => {
      const s = attackOn('o', ['grizzly_bears', ['llanowar_elves', { summoningSick: false }]]);
      expect(blocks(s).sort()).toEqual([[GIANT, 'grizzly_bears'], [GIANT, 'llanowar_elves']]);
      expect(blocksOf(block(s, ...blocks(s)), GIANT)).toHaveLength(2);
    });
    it('blocks one when two would kill it', () => {
      expect(blocks(attackOn('o', ['hill_giant', 'gray_ogre']))).toHaveLength(1);
    });
    it('blocks two all the same when its life is in danger', () => {
      expect(blocks(attackOn('o', ['hill_giant', 'gray_ogre'], [], {}, 4))).toHaveLength(2);
    });
    it('leaves the second one to a creature that already blocks it', () => {
      const all = blocks(attackOn('o', ['grizzly_bears', 'llanowar_elves'], ['craw_wurm']));
      expect(new Set(all.map(([, attId]) => attId)).size).toBe(all.length);
    });
  });
});
