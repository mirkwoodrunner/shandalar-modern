// src/session/hostEntry.js
// Bundle entry for non-web hosts. scripts/godot-bundle.mjs builds it into
// godot/generated/engine.bundle.js. The web app never imports it.

import { createDuelHost } from './duelHost.js';
import { createDuelFlow } from './duelFlow.js';
import { deckFaces, deckList } from './duelView.js';
import { createAscent } from './ascent.js';
import { createCampaign } from './campaign.js';
import { createSandbox } from './sandbox.js';
import { PARITY_GAMES, PARITY_MAX_STEPS, parityStep, playParityGame } from './parityGames.js';

const duel = createDuelHost();
const flow = createDuelFlow(duel);
const campaign = createCampaign();
const ascent = createAscent();
/** The one of the two that the player is on. */
let journey = campaign;
const modeOf = json => (JSON.parse(json).mode === 'ascent' ? ascent : campaign);
const sandbox = createSandbox();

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
  // A journey: start it, let time pass, answer its windows, and bring back duel results.
  // With the mode 'ascent' in the setup or the save it is an Ascent, which has travel in the place of passTime.
  startJourney: json => { journey = modeOf(json); return journey.start(json); },
  saveJourney: () => journey.save(),
  resumeJourney: text => { journey = modeOf(text); return journey.resume(text); },
  travel: id => ascent.travel(id),
  passTime: (slices, json) => campaign.pass(slices, json),
  choose: id => journey.choose(id),
  openPage: id => journey.open(id),
  finishDuel: json => journey.finishDuel(json),
  // The sandbox's windows lead to a duel to begin.
  openSandbox: cards => sandbox.open(cards),
  chooseSandbox: id => sandbox.choose(id),
  parityStep: () => parityStep(duel),
  // Used by the bundle script, in Node, to record the expected results.
  recordParity: () => JSON.stringify({
    maxSteps: PARITY_MAX_STEPS,
    games: PARITY_GAMES.map(game => playParityGame(duel, game)),
  }),
};
