// src/session/parityGames.js
// Fixed, seeded games that prove a host runs the engine correctly.
//
// Node plays them and records the final fingerprints. Any other host (the Godot
// build's V8) plays the same games and must land on the same fingerprints.

import { ARCHETYPES } from '../data/cards.js';

export const PARITY_MAX_STEPS = 400;

/** One game against every AI deck of Classic, and two of Spectral Chaos with cards of every color. */
export const PARITY_GAMES = Object.keys(ARCHETYPES).filter(id => !ARCHETYPES[id].set || ['SC_MACHINES', 'SC_FIVE_COLOR_BOMB'].includes(id)).map((opponent, i) => ({
  seed: i + 1,
  playerArchetype: opponent === 'BOSS_RED' ? 'BOSS_RED' : 'GREEN_STOMPY',
  opponent,
}));

/**
 * Advances a hosted duel by one step: the AI acts, then the phase advances.
 * Same driving loop as src/engine/__tests__/AI.sim.test.js. The player side has
 * no AI, so its end-of-turn discard prompt is answered with its last cards.
 * Nobody answers a trigger, so what is on the stack resolves first.
 * Returns true once the game is over.
 */
export function parityStep(host) {
  const acts = JSON.parse(host.planAi());
  if (acts.length > 0) host.dispatch(JSON.stringify({ type: 'AI_ACTS', acts }));

  const { pendingCleanupDiscard: discard, ...state } = JSON.parse(host.state());
  if (discard) {
    const iids = state[discard.controller].hand.slice(-discard.count).map(c => c.iid);
    host.dispatch(JSON.stringify({ type: 'RESOLVE_CLEANUP_DISCARD', iids }));
  }
  if (host.isOver()) return true;
  const type = state.stack.length ? 'RESOLVE_STACK' : 'ADVANCE_PHASE';
  host.dispatch(JSON.stringify({ type }));
  return host.isOver();
}

export function playParityGame(host, game) {
  host.start(JSON.stringify(game));
  let steps = 0;
  let over = false;
  while (!over && steps < PARITY_MAX_STEPS) {
    over = parityStep(host);
    steps++;
  }
  return { ...game, steps, over, fingerprint: host.fingerprint() };
}
