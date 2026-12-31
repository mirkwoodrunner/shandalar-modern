/**
 * Playtest fixes: Moxes tap by hand, priority can be held, Mana Short has a stop
 * in the opponent's upkeep, and the AI waits with Wrath of God.
 *
 * @module-tag engine
 */

import { describe, it, expect } from 'vitest';
import { createDuelHost } from '../../src/session/duelHost.js';
import { createDuelFlow } from '../../src/session/duelFlow.js';
import { getCardById } from '../../src/data/cards.js';
import { aiDecide } from '../../src/engine/AI.js';

const card = (id, controller = 'p', iid = id) => ({
  ...getCardById(id), iid, controller, tapped: false, summoningSick: false, counters: {}, enchantments: [], eotBuffs: [],
});

/** A duel past the mulligan, with the given cards on each side. */
function duel({ hand = [], bf = [], foeBf = [], foeHand = [], phase = 'MAIN_1', active = 'p' }) {
  const host = createDuelHost();
  const flow = createDuelFlow(host);
  const next = () => { for (;;) { const step = JSON.parse(flow.next()); if (step.waiting) return step; } };
  const act = action => { flow.act(JSON.stringify(action)); return next(); };
  flow.begin(JSON.stringify({ seed: 7, playerArchetype: 'BLUE_TEMPO', opponent: 'GOBLIN_RAIDER' }));
  next();
  act({ type: 'keep' });
  const s = host.current();
  host.apply({ type: 'DEBUG_SET_ACTIVE', patch: {
    phase, active, stack: [],
    p: { ...s.p, hand: hand.map(id => card(id)), bf: bf.map((id, i) => card(id, 'p', `${id}${i}`)) },
    o: { ...s.o, hand: foeHand.map(id => card(id, 'o')), bf: foeBf.map((id, i) => card(id, 'o', `o_${id}${i}`)) },
  } });
  return { host, act, next };
}

describe('playtest fixes', () => {
  it('lets a Mox be tapped by hand', () => {
    const { next, act, host } = duel({ bf: ['mox_emerald'] });
    expect(next().waiting.taps).toEqual(['mox_emerald0']);
    act({ type: 'tap', iid: 'mox_emerald0' });
    expect(host.current().p.mana.G).toBe(1);
  });

  it('holds priority, so that the player can add to their own spell', () => {
    const { act } = duel({ hand: ['grizzly_bears', 'giant_growth'], bf: ['forest', 'forest', 'forest'], foeBf: ['grizzly_bears'] });
    const held = act({ type: 'play', iid: 'grizzly_bears', hold: true });
    expect(held.waiting).toMatchObject({ kind: 'reply', held: true });
    expect(held.view.stack).toHaveLength(1);
    expect(held.waiting.playable.map(o => o.iid)).toContain('giant_growth');
    expect(act({ type: 'pass' }).view.stack).toHaveLength(0);
  });

  it('lets a held spell be targeted', () => {
    const { host, act } = duel({ hand: ['giant_growth', 'negate'], bf: ['grizzly_bears', 'forest', 'island'] });
    act({ type: 'play', iid: 'giant_growth', target: 'grizzly_bears0', hold: true });
    const step = act({ type: 'play', iid: 'negate', target: 'giant_growth', hold: false });
    expect(step.waiting?.kind).toBeDefined();
    for (let s = step, i = 0; i < 6 && (s.view.stack.length || s.waiting.kind === 'choice'); i++) {
      s = act(s.waiting.kind === 'choice' ? { type: 'choose', id: s.waiting.options[0].id } : { type: 'pass' });
    }
    // +3/+3 with the first sign changed is -3/+3.
    const bears = host.current().p.bf.find(c => c.iid === 'grizzly_bears0');
    expect(bears.eotBuffs).toMatchObject([{ power: -3, toughness: 3 }]);
  });

  it("stops in the opponent's upkeep for Mana Short", () => {
    const { next } = duel({ hand: ['mana_short'], bf: ['island', 'island', 'island'], foeBf: ['mountain'], phase: 'UPKEEP', active: 'o' });
    const step = next();
    expect(step.view.phase).toBe('UPKEEP');
    expect(step.waiting.kind).toBe('reply');
  });

  it('asks on the battlefield what untaps under Smoke, each copy by itself', () => {
    const { host, next, act } = duel({ bf: ['savannah_lions', 'savannah_lions', 'savannah_lions', 'smoke'], phase: 'CLEANUP', active: 'o' });
    const { p } = host.current();
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { p: { ...p, bf: p.bf.map(c => ({ ...c, tapped: c.id === 'savannah_lions' })) } } });
    const { waiting } = next();
    expect(waiting).toMatchObject({ kind: 'choice', onTable: true });
    expect(waiting.options.map(o => o.id)).toEqual(['savannah_lions0', 'savannah_lions1', 'savannah_lions2']);
    act({ type: 'choose', id: 'savannah_lions1' });
    expect(host.current().p.bf.filter(c => !c.tapped).map(c => c.iid)).toEqual(['savannah_lions1', 'smoke3']);
  });

  it('asks on the battlefield whenever the cards are there, and in a list otherwise', () => {
    const { next, act } = duel({ bf: ['savannah_lions', 'savannah_lions', 'the_abyss'], phase: 'CLEANUP', active: 'o' });
    expect(next().waiting).toMatchObject({ kind: 'choice', onTable: true, options: [{ id: 'savannah_lions0' }, { id: 'savannah_lions1' }] });
    expect(act({ type: 'choose', id: 'savannah_lions1' }).view.battlefield.map(c => c.iid)).toEqual(['savannah_lions0', 'the_abyss2']);
    const lotus = duel({ bf: ['black_lotus'] });
    const colors = lotus.act({ type: 'play', iid: 'black_lotus0' }).waiting;
    expect([colors.kind, colors.onTable]).toEqual(['choice', undefined]);
  });

  it('says beforehand what a spell taps, for each X', () => {
    const bf = ['mountain', 'forest', 'mox_ruby', 'mountain', 'island'];
    const casts = [['grizzly_bears', {}, 0], ['fireball', { target: 'o', x: 1 }, 0], ['fireball', { target: 'o', x: 3 }, 2]];
    for (const [id, how, at] of casts) {
      const { host, next, act } = duel({ hand: [id], bf });
      const { pays } = next().waiting.playable.find(o => o.iid === id);
      act({ type: 'play', iid: id, ...how });
      expect(pays[at].length).toBeGreaterThan(1);
      expect(host.current().p.bf.filter(c => c.tapped).map(c => c.iid).sort()).toEqual([...pays[at]].sort());
    }
  });

  it('keeps Wrath of God back until it gains enough', () => {
    const casts = foe => {
      const { host } = duel({ foeHand: ['wrath_of_god'], foeBf: ['plains', 'plains', 'plains', 'plains'], bf: foe, active: 'o' });
      return aiDecide(host.current()).some(a => a.type === 'CAST_SPELL');
    };
    expect(casts(['grizzly_bears'])).toBe(false);
    expect(casts(['serra_angel', 'grizzly_bears'])).toBe(true);
  });
});
