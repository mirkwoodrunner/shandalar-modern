/**
 * @module-tag engine
 */
// src/engine/__tests__/AI.sim.test.js
// Headless AI-vs-AI simulation tests.
// Detects infinite loops, illegal terminal states, and non-determinism.

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { duelReducer, buildDuelState } from '../DuelCore.js';
import { aiDecide } from '../AI.js';
import { setMCTSIterCap } from '../MCTS.js';
// NOTE: getAIPlan (re-exported for reference) returns high-level AITurnPlan actions
// (PLAY_CARD, ATTACK, BLOCK) that duelReducer does not handle natively. aiDecide()
// wraps getAIPlan() and translates its output to DuelCore-native actions
// (PLAY_LAND, CAST_SPELL, DECLARE_ATTACKER, etc.). The sim uses aiDecide directly.
import { getAIPlan } from '../AI.js'; // eslint-disable-line no-unused-vars
import { RULESETS } from '../../data/rulesets.js';
import { ARCHETYPES } from '../../data/cards.js';
import { createSeededRandom } from '../../session/seededRandom.js';

// --- Sim helper --------------------------------------------------------------

/**
 * Runs a full AI-vs-AI game to completion (state.over !== null).
 * The AI plan (via aiDecide) drives both turns; on each step the current
 * phase's actions are applied then the phase is advanced exactly once.
 *
 * Only 'o' has an AI profile; 'p' passes every turn by doing nothing.
 * This is sufficient for termination because 'o' attacks 'p' to 0 life.
 *
 * @param {object} initialState - from buildDuelState or a hand-crafted state
 * @param {number} maxSteps     - safety cap (default 2000)
 * @returns {{ finalState, steps, terminated }}
 */
function runSimGame(initialState, maxSteps = 2000) {
  let state = initialState;
  let steps = 0;

  while (!state.over && steps < maxSteps) {
    const acts = aiDecide(state);
    if (acts.length > 0) {
      state = duelReducer(state, { type: 'AI_ACTS', acts });
    }
    // Nobody answers what the AI activated, so it resolves, as in both duel loops.
    while (state.stack.length && !state.over) state = duelReducer(state, { type: 'RESOLVE_STACK' });
    // 'p' has no AI profile driving it here, but CLEANUP now prompts the
    // human player for which cards to discard (pendingCleanupDiscard, see
    // docs/SYSTEMS.md Section 29) instead of auto-discarding -- nothing
    // else in this headless loop resolves that prompt, so auto-resolve it
    // with the same "discard the last N cards" policy the engine used to
    // apply automatically, keeping this sim's own hand-size handling
    // deterministic and unblocking ADVANCE_PHASE.
    if (state.pendingCleanupDiscard) {
      const { controller, count } = state.pendingCleanupDiscard;
      const iids = state[controller].hand.slice(-count).map(c => c.iid);
      state = duelReducer(state, { type: 'RESOLVE_CLEANUP_DISCARD', iids });
    }
    if (!state.over) {
      state = duelReducer(state, { type: 'ADVANCE_PHASE' });
    }
    steps++;
  }

  return { finalState: state, steps, terminated: !!state.over };
}

// --- Tests -------------------------------------------------------------------

describe('@engine-ai-1 AI simulation — game termination', () => {
  // Fix MCTS to a deterministic iteration count so tests are not sensitive to
  // wall-clock variance between runs. Production uses the time-budget path.
  beforeAll(() => setMCTSIterCap(20));
  afterAll(() => setMCTSIterCap(null));

  // Build a single canonical state once. BOSS_RED uses the KARAG AI profile
  // (aggression 1.0, greedySpells 1.0) which makes every decision deterministic:
  // it always attacks with all eligible creatures and always casts affordable spells.
  const initialState = buildDuelState(
    ARCHETYPES.BOSS_RED.deck,
    'BOSS_RED',
    RULESETS.CLASSIC,
  );

  // MCTS runs for up to 600 ms per planMain call; a full game may trigger it
  // several times. Give each test 30 s (single run) or 60 s (double run).
  it('terminates within the step cap', () => {
    const clone = JSON.parse(JSON.stringify(initialState));
    const { terminated, steps } = runSimGame(clone);

    expect(terminated).toBe(true);
    expect(steps).toBeLessThan(2000);
  }, 30000);

  it('produces a valid winner', () => {
    const clone = JSON.parse(JSON.stringify(initialState));
    const { finalState } = runSimGame(clone);

    expect(['p', 'o']).toContain(finalState.over.winner);
  }, 30000);

  it('has a defined phase string at end of game', () => {
    const clone = JSON.parse(JSON.stringify(initialState));
    const { finalState } = runSimGame(clone);

    expect(typeof finalState.phase).toBe('string');
    expect(finalState.phase.length).toBeGreaterThan(0);
  }, 30000);

  it('preserves finite life totals', () => {
    const clone = JSON.parse(JSON.stringify(initialState));
    const { finalState } = runSimGame(clone);

    expect(Number.isFinite(finalState.p.life)).toBe(true);
    expect(Number.isFinite(finalState.o.life)).toBe(true);
  }, 30000);

  it('is deterministic given the same initial state and seed', () => {
    // Cards and the AI use random numbers, so both games need the same ones, as in a real duel (duelHost.js).
    const seeded = game => {
      const random = vi.spyOn(Math, 'random').mockImplementation(createSeededRandom(7));
      try { return runSimGame(game); } finally { random.mockRestore(); }
    };
    const clone1 = JSON.parse(JSON.stringify(initialState));
    const clone2 = JSON.parse(JSON.stringify(initialState));

    const run1 = seeded(clone1);
    const run2 = seeded(clone2);

    expect(run1.finalState.over.winner).toBe(run2.finalState.over.winner);
    expect(run1.steps).toBe(run2.steps);
  }, 60000);
});
