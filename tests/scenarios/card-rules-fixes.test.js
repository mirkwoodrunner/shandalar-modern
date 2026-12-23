/**
 * @module-tag engine
 */
// tests/scenarios/card-rules-fixes.test.js
// Fireball, Orcish Artillery, Animate Dead, Power Sink, Mana Vault and Birds of
// Paradise, each against its printed text. Then the AI's Black Lotus and Fellwar Stone.

import { describe, it, expect } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { aiDecide, buildTapActions } from '../../src/engine/AI.js';
import { getCardById } from '../../src/data/cards.js';
import { makeState, makeCreature, makeLand, makeSpell, makeStackItem } from '../../src/engine/__tests__/_factory.js';

const real = (id, iid, controller, over = {}) => ({
  ...makeCreature(iid, { controller, summoningSick: false, tapped: false }), ...getCardById(id), iid, controller, ...over,
});
const mana = over => ({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, ...over });
const withMana = (s, who, over) => ({ ...s, [who]: { ...s[who], mana: mana(over) } });
const giant = over => makeCreature('giant', { controller: 'o', power: 3, toughness: 3, ...over });
const run = (s, ...actions) => actions.reduce(duelReducer, s);
const cast = (iid, tgt, xVal) => ({ type: 'CAST_SPELL', who: 'p', iid, tgt, ...(xVal != null && { xVal }) });
const RESOLVE = { type: 'RESOLVE_STACK' };

describe('@engine Scenario: Fireball', () => {
  const start = () => withMana(makeState({ pHand: [real('fireball', 'ball', 'p')], oBf: [giant()] }), 'p', { R: 4 });

  it('kills the creature it is aimed at and leaves its controller alone', () => {
    const s = run(start(), cast('ball', 'giant', 3), RESOLVE);
    expect(s.o.gy.map(c => c.iid)).toEqual(['giant']);
    expect(s.o.life).toBe(20);
  });

  it('still hits a player', () => {
    expect(run(start(), cast('ball', 'o', 3), RESOLVE).o.life).toBe(17);
    expect(run(start(), cast('ball', 'p', 3), RESOLVE).p.life).toBe(17);
  });

  it('does nothing if the creature is gone, instead of hitting the player', () => {
    const s = run(start(), cast('ball', 'giant', 3));
    const gone = { ...s, o: { ...s.o, bf: [] } };
    expect(run(gone, RESOLVE).o.life).toBe(20);
  });
});

describe('@engine Scenario: Orcish Artillery', () => {
  const start = over => makeState({ pBf: [real('orcish_artillery', 'orc', 'p')], oBf: [giant({ toughness: 2, ...over })] });
  const fire = tgt => ({ type: 'ACTIVATE_ABILITY', who: 'p', iid: 'orc', tgt });

  it('deals 2 to a creature and 3 to its controller', () => {
    const s = run(start(), fire('giant'), RESOLVE);
    expect(s.o.gy.map(c => c.iid)).toEqual(['giant']);
    expect([s.p.life, s.o.life]).toEqual([17, 20]);
  });

  it('deals 2 to a player and 3 to its controller', () => {
    const s = run(start(), fire('o'), RESOLVE);
    expect([s.p.life, s.o.life]).toEqual([17, 18]);
  });
});

describe('@engine Scenario: Animate Dead', () => {
  const dead = (iid, controller) => makeCreature(iid, { controller, name: iid });
  const start = () => {
    const s = withMana(makeState({ pHand: [real('animate_dead', 'animate', 'p')] }), 'p', { B: 2 });
    return { ...s, p: { ...s.p, gy: [dead('mine', 'p')] }, o: { ...s.o, gy: [dead('first', 'o'), dead('last', 'o')] } };
  };
  const raised = s => s.p.bf.filter(c => c.type === 'Creature').map(c => c.iid);

  it.each(['mine', 'first', 'last'])('returns the chosen creature: %s', iid => {
    expect(raised(run(start(), cast('animate', iid), RESOLVE))).toEqual([iid]);
  });

  it('picks by itself only when nobody chose', () => {
    expect(raised(run(start(), cast('animate', null), RESOLVE))).toEqual(['last']);
  });

  it('returns nothing if the chosen creature left the graveyard', () => {
    const s = run(start(), cast('animate', 'first'));
    const gone = { ...s, o: { ...s.o, gy: s.o.gy.filter(c => c.iid !== 'first') } };
    expect(raised(run(gone, RESOLVE))).toEqual([]);
  });
});

describe('@engine Scenario: Power Sink', () => {
  const bear = makeStackItem(makeSpell('bear', { name: 'Bear', type: 'Creature', cmc: 2 }), 'o');
  const start = (pool, theirs) => withMana(withMana({
    ...makeState({ pHand: [real('power_sink', 'sink', 'p')], oBf: [makeLand('forest', { controller: 'o', tapped: false })] }), stack: [bear],
  }, 'p', pool), 'o', theirs);

  it('makes the caster pay for X, and asks the other player for that much', () => {
    const s = run(start({ U: 4 }, { G: 2 }), cast('sink', bear.id, 3), RESOLVE);
    expect(s.p.mana.U).toBe(0);
    expect(s.pendingConditionalCounter).toMatchObject({ cost: 3, canPay: false });
  });

  it('counters the spell, taps the lands and drains the mana of a player who does not pay', () => {
    const s = run(start({ U: 4 }, { G: 2 }), cast('sink', bear.id, 3), RESOLVE, { type: 'CONDITIONAL_COUNTER_CHOICE', paid: false });
    expect(s.stack).toEqual([]);
    expect(s.o.gy.map(c => c.iid)).toEqual(['bear']);
    expect(s.o.bf[0].tapped).toBe(true);
    expect(s.o.mana.G).toBe(0);
  });

  it('can be cast for U alone, asking for nothing', () => {
    const s = run(start({ U: 1 }, { G: 2 }), cast('sink', bear.id, 1), RESOLVE);
    expect(s.pendingConditionalCounter).toMatchObject({ cost: 0, canPay: true });
  });

  it('has the AI put all its mana into X', () => {
    const islands = [1, 2, 3, 4].map(n => makeLand(`island${n}`, { controller: 'o', produces: ['U'], tapped: false }));
    const dragon = makeStackItem(makeSpell('dragon', { name: 'Dragon', type: 'Creature', cmc: 6 }), 'p');
    const s = { ...makeState({ oHand: [real('power_sink', 'sink', 'o')], oBf: islands }), stack: [dragon], priorityWindow: true };
    const actions = aiDecide(s);
    expect(actions.filter(a => a.type === 'TAP_LAND')).toHaveLength(4);
    const done = run(s, ...actions.filter(a => ['SET_X', 'TAP_LAND', 'CAST_SPELL'].includes(a.type)), RESOLVE);
    expect(done.pendingConditionalCounter).toMatchObject({ targetCaster: 'p', cost: 3, canPay: false });
  });
});

describe('@engine Scenario: Mana Vault', () => {
  it('gives three colorless mana', () => {
    const s = makeState({ pBf: [real('mana_vault', 'vault', 'p')] });
    expect(run(s, { type: 'TAP_ART_MANA', who: 'p', iid: 'vault' }).p.mana.C).toBe(3);
  });
});

const land = (iid, color, controller = 'o') => makeLand(iid, { controller, produces: [color], tapped: false });
/** Has the AI pay a cost, for real. */
const pay = (oBf, cost, pBf = []) => {
  const s = makeState({ oBf, pBf });
  const { tapActions, affordable } = buildTapActions(s, cost);
  expect(affordable).toBe(true);
  return { tapActions, after: run(s, ...tapActions) };
};

describe('@engine Scenario: Birds of Paradise in the AI\'s hands', () => {
  it('gives the mana the AI planned on', () => {
    const { after } = pay([real('birds_of_paradise', 'bird', 'o'), land('f', 'G')], '1G');
    expect(Object.values(after.o.mana).reduce((a, b) => a + b, 0)).toBe(2);
  });

  it('makes the color the lands cannot', () => {
    const { after } = pay([real('birds_of_paradise', 'bird', 'o'), land('f', 'G')], 'GU');
    expect(after.o.mana).toMatchObject({ G: 1, U: 1 });
  });
});

describe('@engine Scenario: Black Lotus in the AI\'s hands', () => {
  const lotus = () => real('black_lotus', 'lotus', 'o');

  it('is sacrificed for three mana of the color the spell needs', () => {
    const { after } = pay([lotus(), land('m', 'R')], '1RRR');
    expect(after.o.mana.R).toBe(4);
    expect(after.o.gy.map(c => c.iid)).toEqual(['lotus']);
    expect(after.o.bf.map(c => c.iid)).toEqual(['m']);
  });

  it('stays in play while other sources can pay', () => {
    const { tapActions } = pay([lotus(), land('m1', 'R'), land('m2', 'R')], '1R');
    expect(tapActions.map(a => a.iid).sort()).toEqual(['m1', 'm2']);
  });

  it('spares the lands it makes unnecessary, so less mana burns', () => {
    const { tapActions, after } = pay([lotus(), land('m1', 'R'), land('m2', 'R'), land('m3', 'R')], '3R');
    expect(tapActions).toHaveLength(2);
    expect(Object.values(after.o.mana).reduce((a, b) => a + b, 0)).toBe(4);
  });

  it('is not sacrificed for a spell it still could not pay for', () => {
    const s = makeState({ oBf: [lotus()] });
    const { tapActions, affordable } = buildTapActions(s, 'RU');
    expect(affordable).toBe(false);
    expect(tapActions).toEqual([]);
  });

  it('lets the AI cast its spell', () => {
    const giant = real('hill_giant', 'hill', 'o');
    const s = makeState({ active: 'o', oHand: [giant], oBf: [lotus(), land('m', 'R')] });
    const done = run(s, ...aiDecide(s).filter(a => a.type !== 'PASS_PRIORITY'));
    expect([...done.stack.map(i => i.card.iid), ...done.o.bf.map(c => c.iid)]).toContain('hill');
  });
});

describe('@engine Scenario: Fellwar Stone', () => {
  it('gives the AI a color your lands could make', () => {
    const { after } = pay([real('fellwar_stone', 'stone', 'o')], 'G', [land('f', 'G', 'p')]);
    expect(after.o.mana.G).toBe(1);
  });

  it('gives the player the same when tapped for mana', () => {
    const s = makeState({ pBf: [real('fellwar_stone', 'stone', 'p')], oBf: [land('i', 'U')] });
    expect(run(s, { type: 'TAP_ART_MANA', who: 'p', iid: 'stone' }).p.mana.U).toBe(1);
  });
});
