/**
 * @module-tag engine
 */
// tests/scenarios/upkeep-and-draw-step.test.js
// Whose upkeep it is, and what happens in the draw step. Found on 2026-12-25: Juzam Djinn, Serendib Efreet, Lord of the
// Pit, Ivory Tower, Sylvan Library and Howling Mine did their part in both players' upkeeps, and Karma hurt its own side.

import { describe, it, expect } from 'vitest';
import { duelReducer, getPow, hasKw, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller = 'p', over = {}) => ({
  ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, attacking: false, blocking: null,
  damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const cards = (list, controller) => list.map(c => (typeof c === 'string' ? real(c, controller) : c));
const many = (id, n, controller, name) => Array.from({ length: n }, (_, i) => real(id, controller, { iid: `${controller}${name}${i}` }));
/** `active` is about to begin a phase. Both have a hand of six and nine cards to draw. */
const board = ({ p = [], o = [], active = 'p', phase = PHASE.UNTAP, stack = false, lib = 'forest', ...over }) => {
  const s = makeState({ pBf: cards(p, 'p'), oBf: cards(o, 'o'), active, phase, turn: 6, ...over });
  const zones = w => ({ hand: many('hill_giant', 6, w, 'h'), lib: many(lib, 9, w, 'l') });
  return recomputeTypeEffects({ ...s, p: { ...s.p, ...zones('p') }, o: { ...s.o, ...zones('o') }, ruleset: { ...s.ruleset, triggersOnStack: stack } });
};
const next = s => {
  let ns = duelReducer(s, { type: 'ADVANCE_PHASE' });
  while (ns.stack.length && !ns.pendingChoice && !ns.pendingUpkeepChoice) ns = duelReducer(ns, { type: 'RESOLVE_STACK' });
  return ns;
};
const lives = s => [s.p.life, s.o.life];
const hands = s => [s.p.hand.length, s.o.hand.length];
const ids = list => list.map(c => c.id);

describe.each([['at once', false], ['on the stack', true]])('@engine Scenario: whose upkeep it is, triggers %s', (_, stack) => {
  /** What the player's own upkeep and the opponent's do to both life totals. */
  const upkeeps = setup => ['p', 'o'].map(active => lives(next(board({ ...setup, active, stack }))));

  it.each([['juzam_djinn'], ['serendib_efreet']])('%s hurts its controller in their own upkeep only', id => {
    expect(upkeeps({ p: [id] })).toEqual([[19, 20], [20, 20]]);
  });
  it('Lord of the Pit is hungry once a round', () => {
    expect(upkeeps({ p: ['lord_of_the_pit'] })).toEqual([[13, 20], [20, 20]]);
  });
  it('Ivory Tower pays once a round', () => {
    expect(upkeeps({ p: ['ivory_tower'] })).toEqual([[22, 20], [20, 20]]);
  });
  it('Karma hurts the player whose upkeep it is, for their own Swamps', () => {
    expect(upkeeps({ p: ['karma', 'swamp'], o: many('swamp', 3, 'o', 'x') })).toEqual([[19, 20], [20, 17]]);
  });
  it('Power Surge counts the lands left untapped, not the tapped ones', () => {
    const o = [...many('forest', 3, 'o', 'x'), real('swamp', 'o', { tapped: true })];
    expect(lives(next(next(board({ p: ['power_surge'], o, active: 'p', phase: PHASE.CLEANUP, stack }))))).toEqual([20, 17]);
  });
});

describe('@engine Scenario: Lord of the Pit and Erhnam Djinn ask', () => {
  it('Lord of the Pit: the player chooses what it devours', () => {
    const s = next(board({ p: ['lord_of_the_pit', 'hill_giant', 'scryb_sprites'] }));
    expect([s.pendingUpkeepChoice.handlerKey, s.p.bf.length]).toEqual(['lordsUpkeep', 3]);
    expect(ids(duelReducer(s, { type: 'UPKEEP_CHOICE_RESOLVE', choice: 'scryb_sprites' }).p.bf)).toEqual(['lord_of_the_pit', 'hill_giant']);
  });
  it('Lord of the Pit: the AI gives up its smallest creature', () => {
    expect(ids(next(board({ o: ['lord_of_the_pit', 'hill_giant', 'scryb_sprites'], active: 'o' })).o.bf)).toEqual(['lord_of_the_pit', 'hill_giant']);
  });

  const walks = (s, iid) => hasKw([...s.p.bf, ...s.o.bf].find(c => c.iid === iid), 'FORESTWALK', s);
  it("Erhnam Djinn: a creature that isn't a Wall has forestwalk until the next upkeep of the Djinn's controller", () => {
    const asked = next(board({ p: ['erhnam_djinn'], o: ['hill_giant', 'grizzly_bears', 'wall_of_wood'] }));
    expect(asked.pendingUpkeepChoice.handlerKey).toBe('erhnamsUpkeep');
    let s = duelReducer(asked, { type: 'UPKEEP_CHOICE_RESOLVE', choice: 'hill_giant' });
    const seen = [walks(s, 'hill_giant')];
    while (s.active === 'p') s = next(s);
    while (s.phase !== PHASE.MAIN_1) s = next(s);
    seen.push(walks(s, 'hill_giant'));
    s = next({ ...s, active: 'p', phase: PHASE.UNTAP });
    seen.push(walks(s, 'hill_giant'));
    expect(seen).toEqual([true, true, false]);
  });
  it('Erhnam Djinn: the AI helps the smallest creature, and leaves Walls alone', () => {
    const s = next(board({ o: ['erhnam_djinn'], p: ['hill_giant', 'grizzly_bears', 'wall_of_wood'], active: 'o' }));
    expect(['hill_giant', 'grizzly_bears', 'wall_of_wood'].map(iid => walks(s, iid))).toEqual([false, true, false]);
  });
});

describe('@engine Scenario: the draw step', () => {
  const drawStep = setup => next(board({ phase: PHASE.UPKEEP, ...setup }));

  it('Howling Mine: the player whose turn it is draws one more for each untapped one', () => {
    const mine = (iid, over) => real('howling_mine', 'p', { iid, ...over });
    expect(['p', 'o'].map(active => hands(drawStep({ p: [mine('a')], active })))).toEqual([[8, 6], [6, 8]]);
    expect(hands(drawStep({ p: [mine('a'), mine('b'), mine('c', { tapped: true })] }))).toEqual([9, 6]);
    expect(hands(next(board({ p: ['howling_mine'] })))).toEqual([6, 6]);
  });

  describe('Sylvan Library', () => {
    const choose = (s, optionId) => duelReducer(s, { type: 'RESOLVE_CHOICE', optionId });
    const asked = drawStep({ p: ['sylvan_library'] });
    const offered = choose(asked, 'DRAW');

    it('is optional', () => {
      expect(asked.pendingChoice.options.map(o => o.id)).toEqual(['DRAW', 'NO']);
      const s = choose(asked, 'NO');
      expect([hands(s), s.pendingChoice]).toEqual([[7, 6], null]);
    });
    it('puts back two of the three cards drawn, the last one on top', () => {
      expect(offered.pendingChoice.options.map(o => o.id)).toEqual(['pl0', 'pl1', 'pl2', 'PAY']);
      const s = choose(choose(offered, 'pl2'), 'pl0');
      expect([hands(s), s.p.lib.slice(0, 3).map(c => c.iid), s.p.life, s.pendingChoice]).toEqual([[7, 6], ['pl0', 'pl2', 'pl3'], 20, null]);
    });
    it('or takes 4 life for each', () => {
      const s = choose(choose(offered, 'PAY'), 'PAY');
      expect([hands(s), s.p.life]).toEqual([[9, 6], 12]);
      const poor = { ...offered, p: { ...offered.p, life: 7 } };
      expect(choose(poor, 'PAY').pendingChoice.options.map(o => o.id)).toEqual(['pl0', 'pl1', 'pl2']);
    });
    it('stays quiet in the turn of the opponent', () => {
      const s = drawStep({ p: ['sylvan_library'], active: 'o' });
      expect([hands(s), s.pendingChoice]).toEqual([[6, 7], null]);
    });
    it('the AI keeps the best card, and never pays', () => {
      const s = board({ o: ['sylvan_library', ...many('forest', 5, 'o', 'x')], active: 'o', phase: PHASE.UPKEEP });
      const lib = [real('forest', 'o', { iid: 'l1' }), real('craw_wurm', 'o'), real('scryb_sprites', 'o'), ...s.o.lib];
      const after = next({ ...s, o: { ...s.o, lib } });
      expect([after.o.hand.at(-1).id, ids(after.o.lib.slice(0, 2)), after.o.life]).toEqual(['craw_wurm', ['scryb_sprites', 'forest'], 20]);
    });
  });
});

it('@engine Scenario: Gabriel Angelfire keeps what it chose through the turn of the opponent', () => {
  const buffs = [{ keywords: ['FLYING'], until: 'p' }, { power: 1 }];
  const s = board({ p: [real('gabriel_angelfire', 'p', { eotBuffs: buffs })], active: 'p', phase: PHASE.END });
  const after = next({ ...s, p: { ...s.p, hand: [] } });
  const [gabriel] = after.p.bf;
  expect([hasKw(gabriel, 'FLYING', after), getPow(gabriel, after)]).toEqual([true, 4]);
});

describe('@engine Scenario: the end of the turn and the untap step', () => {
  it('damage wears off in the cleanup step, on both sides, together with what lasts until end of turn', () => {
    const hurt = (id, w) => real(id, w, { damage: 3, eotBuffs: [{ power: 3, toughness: 3 }] });
    const s = board({ p: [hurt('grizzly_bears', 'p')], o: [hurt('hill_giant', 'o')], active: 'p', phase: PHASE.END });
    const after = next({ ...s, p: { ...s.p, hand: [] } });
    expect([...after.p.bf, ...after.o.bf].map(c => [c.id, c.damage, c.eotBuffs])).toEqual([['grizzly_bears', 0, []], ['hill_giant', 0, []]]);
  });

  const untap = (list, w) => next(board({ [w]: list, active: w === 'p' ? 'o' : 'p', phase: PHASE.CLEANUP }));
  const tapped = (id, w, iid = id) => real(id, w, { tapped: true, iid });
  const free = (s, w) => s[w].bf.filter(c => !c.tapped).map(c => c.iid);

  it('Winter Orb: an untapped land does not count as the one that untaps', () => {
    expect(free(untap(['winter_orb', real('plains', 'p'), tapped('forest', 'p', 'a'), tapped('forest', 'p', 'b')], 'p'), 'p')).toEqual(['winter_orb', 'plains', 'a']);
  });
  it('Winter Orb: the player chooses between different lands', () => {
    const s = untap(['winter_orb', tapped('forest', 'p'), tapped('swamp', 'p')], 'p');
    expect([s.pendingUpkeepChoice.iids, free(s, 'p')]).toEqual([['forest', 'swamp'], ['winter_orb']]);
    expect(free(duelReducer(s, { type: 'UPKEEP_CHOICE_RESOLVE', choice: 'swamp' }), 'p')).toEqual(['winter_orb', 'swamp']);
  });
  it('Smoke: the AI untaps its strongest creature, and everything else as usual', () => {
    expect(free(untap(['smoke', tapped('scryb_sprites', 'o'), tapped('craw_wurm', 'o'), tapped('forest', 'o')], 'o'), 'o')).toEqual(['smoke', 'craw_wurm', 'forest']);
  });
  it('Damping Field: artifact creatures count as well', () => {
    expect(free(untap(['damping_field', tapped('ornithopter', 'o'), tapped('su_chi', 'o'), tapped('sol_ring', 'o')], 'o'), 'o')).toEqual(['damping_field', 'su_chi']);
  });
});
