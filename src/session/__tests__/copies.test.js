/**
 * @module-tag engine
 */
// Copies in the Godot duel, where triggers go on the stack: what the player is asked, and what still
// happens when a copy is gone. The rules are in tests/scenarios/copies-enter-and-die-as-cards-do.test.js.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CARD_DB } from '../../data/cards.js';
import { createDuelFlow } from '../duelFlow.js';
import { createDuelHost } from '../duelHost.js';

let host;
let flow;

const card = (id, controller, over = {}) => ({
  ...CARD_DB.find(c => c.id === id), iid: id, controller, tapped: false, summoningSick: false, damage: 0,
  counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const act = action => JSON.parse(flow.act(JSON.stringify(action)));
function untilAsked() {
  for (;;) {
    const step = JSON.parse(flow.next());
    if (step.waiting) return { ...step.waiting, view: step.view };
  }
}
const lands = (id, n, who) => Array.from({ length: n }, (_, i) => card(id, who, { iid: `${id}-${i}` }));
function start({ p = {}, o = {} }) {
  const s = host.current();
  const side = (w, { bf = [], hand = [], gy = [] }) => {
    const cards = ids => ids.flat().map(c => (typeof c === 'string' ? card(c, w) : c));
    return { ...s[w], bf: cards(bf), hand: cards(hand), gy: cards(gy), life: 20 };
  };
  host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'MAIN_1', active: 'p', turn: 5, landsPlayed: 0, p: side('p', p), o: side('o', o) } });
  return untilAsked();
}
const now = () => host.current();
const inPlay = iid => [...now().p.bf, ...now().o.bf].find(c => c.iid === iid);

beforeEach(() => {
  host = createDuelHost();
  flow = createDuelFlow(host);
  flow.begin(JSON.stringify({ seed: 7, playerArchetype: 'RED_BURN', opponent: 'WHITE_WEENIE' }));
  untilAsked();
  act({ type: 'keep' });
});
afterEach(() => host.end());

describe('@engine Copies in the Godot duel', () => {
  it('Clone of a Primal Clay: the player picks a form', () => {
    const clay = card('primal_clay', 'o', { power: 3, toughness: 3, copyValues: { power: 3, toughness: 3 } });
    start({ p: { bf: [lands('island', 4, 'p')], hand: ['clone'] }, o: { bf: [clay] } });
    act({ type: 'play', iid: 'clone', target: 'primal_clay' });
    const asked = untilAsked();
    expect([asked.kind, asked.title, asked.options.map(o => o.id)]).toEqual(['choice', 'Primal Clay', ['vanilla', 'flying', 'wall']]);
    act({ type: 'choose', id: 'wall' });
    untilAsked();
    expect(inPlay('clone')).toMatchObject({ name: 'Primal Clay', power: 1, toughness: 6 });
  });

  it('Animate Dead on a Clone: the player picks what it copies', () => {
    start({ p: { bf: [lands('swamp', 2, 'p')], hand: ['animate_dead'], gy: ['clone'] }, o: { bf: ['grizzly_bears', 'hill_giant'] } });
    act({ type: 'play', iid: 'animate_dead', target: 'clone' });
    const asked = untilAsked();
    expect([asked.title, asked.options.map(o => o.label)]).toEqual(['Clone: you may choose a permanent to copy', ['Hill Giant', 'Grizzly Bears', 'Nothing']]);
    act({ type: 'choose', id: 'grizzly_bears' });
    untilAsked();
    expect(inPlay('clone')).toMatchObject({ name: 'Grizzly Bears', controller: 'p' });
  });

  it('the enemy picks the biggest', () => {
    start({ p: { bf: ['grizzly_bears', 'hill_giant'] }, o: { bf: [lands('swamp', 2, 'o')], hand: ['animate_dead'], gy: ['clone'] } });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { active: 'o', phase: 'MAIN_1' } });
    for (const n of [0, 1]) host.apply({ type: 'TAP_LAND', who: 'o', iid: `swamp-${n}`, mana: 'B' });
    host.apply({ type: 'CAST_SPELL', who: 'o', iid: 'animate_dead', tgt: 'clone', xVal: 0 });
    host.apply({ type: 'RESOLVE_STACK' });
    expect(now().pendingChoice).toMatchObject({ kind: 'enterAsCopy', controller: 'o' });
    untilAsked();
    expect(inPlay('clone')).toMatchObject({ name: 'Hill Giant', controller: 'o' });
  });

  it('a Clone of Onulet dies: its controller gains 2 life, and Clone is in the graveyard', () => {
    start({ p: { bf: [lands('island', 4, 'p'), 'mountain'], hand: ['clone', 'lightning_bolt'] }, o: { bf: ['onulet'] } });
    act({ type: 'play', iid: 'clone', target: 'onulet' });
    untilAsked();
    act({ type: 'play', iid: 'lightning_bolt', target: 'clone' });
    const { view } = untilAsked();
    expect([now().p.life, view.you.graveyard.map(c => c.id)]).toEqual([22, ['clone', 'lightning_bolt']]);
  });

  it('a Clone of Hazezon Tamar leaves: its Sand Warriors go', () => {
    start({ p: { bf: [lands('island', 4, 'p'), 'plains'], hand: ['clone', 'swords_to_plowshares'] }, o: { bf: ['hazezon_tamar'] } });
    act({ type: 'play', iid: 'clone', target: 'hazezon_tamar' });
    untilAsked();
    expect(now().pendingUpkeepTokens).toMatchObject([{ count: 5, controller: 'p', sourceIid: 'clone' }]);
    const warrior = { iid: 'sand', tokenId: 'sand_warrior', name: 'Sand Warrior', type: 'Creature', power: 1, toughness: 1, keywords: [],
      isToken: true, sourceIid: 'clone', controller: 'p', counters: {}, enchantments: [], eotBuffs: [], damage: 0 };
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { p: { ...now().p, bf: [...now().p.bf, warrior] } } });
    act({ type: 'play', iid: 'swords_to_plowshares', target: 'clone' });
    untilAsked();
    expect([inPlay('sand'), now().p.exile.map(c => c.id)]).toEqual([undefined, ['clone']]);
  });
});
