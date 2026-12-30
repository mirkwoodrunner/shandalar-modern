// src/session/duelHost.js
// Framework-free duel host: the non-React counterpart of useDuel.js.
//
// It holds the current GameState and passes GameActions to DuelCore. It obeys
// the same limits as useDuel.js (docs/ENGINE_CONTRACT_SPEC.md S6): it resolves
// no rules, never edits GameState itself, and never bypasses duelReducer.
//
// Everything crosses the boundary as a string, number or boolean, so a host in
// another language never holds a live reference into the engine.

import { duelReducer, buildDuelState } from '../engine/DuelCore.js';
import { aiDecide } from '../engine/AI.js';
import { setMCTSIterCap } from '../engine/MCTS.js';
import { RULESETS } from '../data/rulesets.js';
import { ARCHETYPES, getCardById } from '../data/cards.js';
import { installSeededRandom } from './seededRandom.js';

// The web build limits the AI's search by wall-clock time, so the same position
// can play differently on a slower machine. A fixed count keeps a seeded duel
// repeatable everywhere.
export const DEFAULT_AI_ITERATIONS = 20;

/** FNV-1a over the serialized state. Equal fingerprints mean equal game states. */
export function fingerprint(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The opening state of this duel. Every shuffle comes from Math.random, so install the setup's seed first. */
function openingOf(setup) {
  if (!ARCHETYPES[setup.opponent]) throw new Error(`Unknown opponent: ${setup.opponent}`);
  const deck = setup.playerDeck ?? ARCHETYPES[setup.playerArchetype]?.deck;
  if (!deck) throw new Error(`Unknown player deck: ${setup.playerArchetype}`);
  const ruleset = RULESETS[setup.ruleset ?? 'CLASSIC'];
  if (!ruleset) throw new Error(`Unknown ruleset: ${setup.ruleset}`);
  const { hand = [] } = setup;
  const unknown = hand.find(id => !getCardById(id));
  if (unknown) throw new Error(`Unknown card: ${unknown}`);
  const opening = buildDuelState(
    // Every trigger can be seen and answered here. The web duel resolves them at once.
    deck, setup.opponent, { ...ruleset, triggersOnStack: true }, setup.life, setup.castleMod ?? null,
    setup.ante === true, setup.opponentLife ?? null, setup.binderIds ?? [],
    // Cards from the deck fill the hand up, if there is still room beside the chosen ones.
    (setup.handBonus ?? 0) - Math.min(ruleset.startingHandSize, hand.length), setup.dungeonMod ?? null,
  );
  return [['p', hand], ['o', setup.foeHand ?? []]].reduce((s, [who, cardIds]) => (cardIds.length ? duelReducer(s, { type: 'SANDBOX_FORCE_HAND', who, cardIds }) : s), opening);
}

/** The card each side will stake in this duel, before it is played: { yours, theirs }, as card ids. */
export function stakesOf(setup) {
  const restore = installSeededRandom(setup.seed);
  try {
    const { anteP, anteO } = openingOf(setup);
    return { yours: anteP?.id ?? null, theirs: anteO?.id ?? null };
  } finally { restore(); }
}

export function createDuelHost() {
  let state = null;
  let restoreRandom = null;

  const current = () => {
    if (!state) throw new Error('No duel has been started.');
    return state;
  };

  return {
    /** The live state, for other src/session code only. Read it, never change it. */
    current,

    /** Applies one GameAction and returns the new state. For other src/session code only. */
    apply(action) {
      state = duelReducer(current(), action);
      return state;
    },

    /**
     * Starts a duel and returns the opening state as JSON.
     * Setup: { seed, opponent, playerDeck | playerArchetype, ruleset?, life?,
     *          opponentLife?, castleMod?, dungeonMod?, ante?, binderIds?, handBonus?, hand?, foeHand?, aiIterations? }
     * dungeonMod: the id of a dungeon's rule, see DUNGEON_MODIFIERS.
     * hand, foeHand: card ids the player or the opponent starts with, on top of their deck. Only the sandbox uses them.
     */
    start(setupJson) {
      const setup = JSON.parse(setupJson);
      if (!Number.isInteger(setup.seed)) throw new Error('Duel setup needs an integer seed.');
      this.end();
      restoreRandom = installSeededRandom(setup.seed);
      setMCTSIterCap(setup.aiIterations ?? DEFAULT_AI_ITERATIONS);
      state = openingOf(setup);
      return JSON.stringify(state);
    },

    /** Applies one GameAction and returns the new state as JSON. */
    dispatch(actionJson) {
      return JSON.stringify(this.apply(JSON.parse(actionJson)));
    },

    /** The AI's plan for this position, as a JSON array of actions. Changes nothing. */
    planAi: () => JSON.stringify(aiDecide(current())),

    state: () => JSON.stringify(current()),
    fingerprint: () => fingerprint(JSON.stringify(current())),
    isOver: () => Boolean(current().over),

    /** Drops the duel and puts Math.random and the AI's search limit back. */
    end() {
      if (restoreRandom) {
        restoreRandom();
        setMCTSIterCap(null);
      }
      restoreRandom = null;
      state = null;
    },
  };
}
