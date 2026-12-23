/**
 * @module-tag engine
 */
// The duel as a player meets it: what gets asked, what gets offered, and what
// the host is told happened.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeCreature, makeLand, makeSpell } from '../../engine/__tests__/_factory.js';
import { ARCHETYPES } from '../../data/cards.js';
import { createDuelHost } from '../duelHost.js';
import { createDuelFlow } from '../duelFlow.js';

let host;
let flow;
const SETUP = { seed: 7, playerArchetype: 'RED_BURN', opponent: 'WHITE_WEENIE' };

const parse = json => JSON.parse(json);
const act = action => parse(flow.act(JSON.stringify(action)));
/** Plays on until the duel asks something. Returns that step with every event since. */
function untilAsked() {
  const events = [];
  for (;;) {
    const step = parse(flow.next());
    events.push(...step.events);
    if (step.waiting) return { ...step, events };
  }
}
/** Puts the duel in a set position, the way the sandbox does. */
function position({ p = {}, o = {}, ...rest }) {
  const s = host.current();
  host.apply({
    type: 'DEBUG_SET_ACTIVE',
    patch: { ...rest, p: { ...s.p, ...p }, o: { ...s.o, ...o } },
  });
}
const mine = (iid, over = {}) => makeCreature(iid, { controller: 'p', summoningSick: false, ...over });
const theirs = (iid, over = {}) => makeCreature(iid, { controller: 'o', summoningSick: false, ...over });
const mountains = n => Array.from({ length: n }, (_, i) =>
  makeLand(`m${i}`, { controller: 'p', name: 'Mountain', subtype: 'Basic Mountain', produces: ['R'], tapped: false }));
const bolt = makeSpell('bolt', { name: 'Lightning Bolt', type: 'Instant', color: 'R', cost: 'R', cmc: 1, effect: 'damage3' });

beforeEach(() => {
  host = createDuelHost();
  flow = createDuelFlow(host);
  flow.begin(JSON.stringify(SETUP));
  untilAsked();
  act({ type: 'keep' });
});
afterEach(() => host.end());

describe('@engine Duel flow', () => {
  it('asks about the opening hand first, then the main phase', () => {
    flow.begin(JSON.stringify(SETUP));
    expect(untilAsked().waiting.kind).toBe('mulligan');
    expect(act({ type: 'mulligan' }).events.filter(e => e.type === 'draw').length).toBeGreaterThan(0);
    untilAsked();
    act({ type: 'keep' });
    expect(untilAsked().waiting.kind).toBe('main');
  });

  it('refuses a deck with cards it cannot offer', () => {
    expect(() => flow.begin(JSON.stringify({ ...SETUP, playerDeck: ARCHETYPES.BLUE_CONTROL.deck })))
      .toThrow(/aren't supported yet/);
  });

  it("never shows the opponent's hand", () => {
    const { view } = untilAsked();
    expect(view.opponent.hand.every(c => typeof c === 'string')).toBe(true);
  });

  it('pays for a spell by tapping only the lands it needs', () => {
    position({ p: { hand: [bolt], bf: mountains(3) }, o: { hand: [] } });
    const { waiting } = untilAsked();
    expect(waiting.playable).toEqual([{ iid: 'bolt', kind: 'spell', targets: ['o', 'p'], maxX: null }]);
    const { events } = act({ type: 'play', iid: 'bolt', target: 'o' });
    expect(events.find(e => e.type === 'tap').iids).toHaveLength(1);
    const after = untilAsked();
    expect(after.events).toContainEqual(expect.objectContaining({ type: 'hit', source: 'bolt', target: 'o', amount: 3 }));
    expect(after.view.opponent.life).toBe(17);
  });

  it('shows the damage on a creature the spell killed', () => {
    position({ p: { hand: [bolt], bf: mountains(1) }, o: { hand: [], bf: [theirs('bear', { power: 2, toughness: 2 })] } });
    untilAsked();
    act({ type: 'play', iid: 'bolt', target: 'bear' });
    const { events } = untilAsked();
    expect(events).toContainEqual(expect.objectContaining({ type: 'hit', target: 'bear', amount: 3 }));
    expect(events).toContainEqual({ type: 'leave', left: [{ iid: 'bear', who: 'o', to: 'gy' }] });
  });

  it('offers X up to what the lands can pay, and holds the player to it', () => {
    const fireball = makeSpell('ball', { name: 'Fireball', type: 'Sorcery', color: 'R', cost: 'XR', cmc: 1, effect: 'damageX' });
    position({ p: { hand: [fireball], bf: mountains(4) }, o: { hand: [] } });
    expect(untilAsked().waiting.playable[0].maxX).toBe(3);
    expect(() => act({ type: 'play', iid: 'ball', target: 'o', x: 4 })).toThrow(/X must be/);
    act({ type: 'play', iid: 'ball', target: 'o', x: 3 });
    expect(untilAsked().view.opponent.life).toBe(17);
  });

  it('has the AI block when the player attacks', () => {
    position({ p: { hand: [], bf: [mine('small', { power: 2, toughness: 2 })] }, o: { hand: [], bf: [theirs('big', { power: 6, toughness: 6 })] } });
    expect(untilAsked().waiting.canAttack).toBe(true);
    act({ type: 'toCombat' });
    expect(untilAsked().waiting).toEqual({ kind: 'attack', attackers: ['small'] });
    act({ type: 'attack', iids: ['small'] });
    const { events, view } = untilAsked();
    expect(events).toContainEqual({ type: 'block', blocks: { big: 'small' } });
    expect(events.filter(e => e.type === 'hit').map(e => [e.source, e.target]).sort()).toEqual([['big', 'small'], ['small', 'big']]);
    expect(view.opponent.life).toBe(20);
  });

  it('asks for blocks only when a creature could block, and reports unblocked damage by attacker', () => {
    const attack = { active: 'o', phase: 'COMBAT_ATTACKERS', attackers: [], blockers: {} };
    position({ ...attack, p: { hand: [], bf: [mine('guard')] }, o: { hand: [], bf: [theirs('ogre', { power: 5, toughness: 5 })] } });
    const asked = untilAsked();
    expect(asked.waiting).toEqual({ kind: 'block', blocks: { guard: ['ogre'] } });
    act({ type: 'block', blocks: {} });
    const { events, view } = untilAsked();
    expect(events).toContainEqual(expect.objectContaining({ type: 'hit', source: 'ogre', target: 'p', amount: 5, combat: true }));
    expect(view.you.life).toBe(15);
  });

  it('offers a pump after blocks and shows the creature growing', () => {
    const dragon = mine('dragon', { name: 'Shivan Dragon', color: 'R', power: 5, toughness: 5, keywords: ['FLYING'], activated: { cost: 'R', effect: 'pumpPower' } });
    position({ p: { hand: [], bf: [dragon, ...mountains(2)] }, o: { hand: [], bf: [] } });
    untilAsked();
    act({ type: 'toCombat' });
    untilAsked();
    act({ type: 'attack', iids: ['dragon'] });
    expect(untilAsked().waiting).toEqual({ kind: 'reply', playable: [{ iid: 'dragon', kind: 'ability' }] });
    act({ type: 'play', iid: 'dragon' });
    const pumped = untilAsked();
    expect(pumped.events).toContainEqual(expect.objectContaining({ type: 'stats', iid: 'dragon', power: 6, up: true }));
    act({ type: 'pass' });
    expect(untilAsked().view.opponent.life).toBe(14);
  });

  it('refuses an action nothing asked for', () => {
    untilAsked();
    expect(() => act({ type: 'block', blocks: {} })).toThrow(/Nothing is asking/);
  });
});
