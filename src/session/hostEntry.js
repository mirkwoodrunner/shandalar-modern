// src/session/hostEntry.js
// Bundle entry for non-web hosts. scripts/godot-bundle.mjs builds it into
// godot/generated/engine.bundle.js. The web app never imports it.

import { createDuelHost } from './duelHost.js';
import { createDuelFlow } from './duelFlow.js';
import { deckFaces, deckList } from './duelView.js';
import { PARITY_GAMES, PARITY_MAX_STEPS, parityStep, playParityGame } from './parityGames.js';

const duel = createDuelHost();
const flow = createDuelFlow(duel);

globalThis.Shandalar = {
  start: json => duel.start(json),
  dispatch: json => duel.dispatch(json),
  planAi: () => duel.planAi(),
  state: () => duel.state(),
  fingerprint: () => duel.fingerprint(),
  isOver: () => duel.isOver(),
  end: () => duel.end(),
  deckFaces: json => JSON.stringify(deckFaces(JSON.parse(json))),
  deckList: () => JSON.stringify(deckList()),
  // A played duel: begin, then next until it waits, then act.
  begin: json => flow.begin(json),
  next: () => flow.next(),
  act: json => flow.act(json),
  parityStep: () => parityStep(duel),
  // Used by the bundle script, in Node, to record the expected results.
  recordParity: () => JSON.stringify({
    maxSteps: PARITY_MAX_STEPS,
    games: PARITY_GAMES.map(game => playParityGame(duel, game)),
  }),
};
