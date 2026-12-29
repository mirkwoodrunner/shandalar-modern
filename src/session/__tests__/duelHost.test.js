/**
 * @module-tag engine
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createDuelHost } from '../duelHost.js';
import { PARITY_GAMES, parityStep } from '../parityGames.js';
import { ARCHETYPES } from '../../data/cards.js';

const SETUP = { seed: 7, playerArchetype: 'GREEN_STOMPY', opponent: 'WHITE_WEENIE' };
const hosts = [];
const newHost = () => { const h = createDuelHost(); hosts.push(h); return h; };

describe('@engine duel host (non-React)', () => {
  const realRandom = Math.random;
  afterEach(() => { hosts.splice(0).reverse().forEach(h => h.end()); });

  const play = (setup, steps) => {
    const host = newHost();
    host.start(JSON.stringify(setup));
    for (let i = 0; i < steps && !parityStep(host); i++);
    const print = host.fingerprint();
    host.end();
    return print;
  };

  it('plays the same duel twice from the same seed', () => {
    expect(play(SETUP, 60)).toBe(play(SETUP, 60));
  });

  it('plays a different duel from a different seed', () => {
    expect(play(SETUP, 1)).not.toBe(play({ ...SETUP, seed: 8 }, 1));
  });

  it('puts Math.random back when the duel ends', () => {
    const host = newHost();
    host.start(JSON.stringify(SETUP));
    host.start(JSON.stringify(SETUP));
    expect(Math.random).not.toBe(realRandom);
    host.end();
    expect(Math.random).toBe(realRandom);
  });

  it('changes state only through dispatched actions', () => {
    const host = newHost();
    const opening = host.start(JSON.stringify(SETUP));
    host.planAi();
    expect(host.state()).toBe(opening);
    const next = JSON.parse(host.dispatch(JSON.stringify({ type: 'ADVANCE_PHASE' })));
    expect(next.phase).not.toBe(JSON.parse(opening).phase);
  });

  it('passes overworld life, opponent life, ante and binder through to the engine', () => {
    const state = JSON.parse(newHost().start(JSON.stringify({
      ...SETUP, life: 13, opponentLife: 9, ante: true, binderIds: ['black_lotus'],
    })));
    expect([state.p.life, state.o.life]).toEqual([13, 9]);
    expect(state.anteP && state.anteO).toBeTruthy();
    expect(state.p.binderIds).toEqual(['black_lotus']);
  });

  it.each([
    ['no seed', { ...SETUP, seed: undefined }, /seed/],
    ['unknown opponent', { ...SETUP, opponent: 'NOPE' }, /Unknown opponent/],
    ['unknown player deck', { ...SETUP, playerArchetype: 'NOPE' }, /Unknown player deck/],
    ['unknown ruleset', { ...SETUP, ruleset: 'NOPE' }, /Unknown ruleset/],
  ])('refuses a setup with %s', (_, setup, message) => {
    expect(() => newHost().start(JSON.stringify(setup))).toThrow(message);
  });

  it('refuses to act before a duel starts', () => {
    expect(() => newHost().planAi()).toThrow(/No duel/);
  });

  it('has one parity game for every AI deck of Classic', () => {
    expect(PARITY_GAMES.map(g => g.opponent)).toEqual(expect.arrayContaining(Object.keys(ARCHETYPES).filter(key => !ARCHETYPES[key].set)));
  });
});
