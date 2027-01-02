// src/session/duelFlow.js
// Runs a duel from the player's seat: the non-React counterpart of the turn and
// priority logic in useDuelController.ts.
//
// The host calls next() until the result says the duel is waiting for the
// player, then act() with what the player chose. Each result carries the events
// to animate and the position they lead to.
//
// It decides only when to ask and what to offer. DuelCore still judges every
// action, and an action it refuses is reported as an error, never worked around.
//
// Differences from the web controller, both deliberate:
// - Lands are tapped automatically to pay a cost, and the duel only stops for a
//   reply when the player can make one.
// - The AI is asked to declare blocks on the player's turn.

import AI, {
  aiDecide, buildTapActions, chooseBandingDamageOrder, chooseCopyTarget, chooseGYCardReturn, chooseLegendRuleKeep, chooseRiverDivide, chooseRiverSides, evaluateCreatureValue,
} from '../engine/AI.js';
import { canSpare, chooseOption, commandPlan, freeCastPlan, hallsPlan, invasionBlocks,transmutePlan } from '../engine/aiCards.js';
import {
  DISCARDS_FOR_X, hallsCards, underInvasion,loneOf, auraNumber, numberOn, lentCards, abyssTargets, applyCostTax, cyclingCost, hackChoices, hackPlaces, attackBan, heldByDefender, landBan, bandGroups, canBlockDuel, mostBlocks, canPay, castableNow, colorWordsOf, disguised, fixedXOf, erhnamTargets, getPow, fightersAllowed, getBF, hasColor, hasKw, kudzuHosts, isArt, isBottled, isCre, isLand, isLandOf, isOneTooMany, attackPriceOf, castsLikeInstant, mirrorCost, paidAttackers, pitVictims, burnsOf, buybackMana, canPayToAttack, landDrops, withBuyback, xLimitsOf, xSymbols, xToPay,
} from '../engine/DuelCore.js';
import { PHASE, SORCERY_SPEED_PHASES } from '../engine/phases.js';
import { ALL_CARDS } from '../data/cards.js';
import { KEYWORDS } from '../data/keywords.js';
import {
  BASIC_TYPES, usableInGraveyard, abilitiesOf, aimsAtStack, angelsOnCall, basicTypesOf, commandTargets, EXTRA_COSTS, TWO_TARGETS, landwalksOf, mostXOf, otherLandwalks, sacrificesFor, spellMoments, spellTargets,
  stakeOf, unsupportedCards, worthStopping,
} from './cardSupport.js';
import { duelLog, turnHeading } from './duelLog.js';
import { duelEvents, duelView, faceOf, zonesOf } from './duelView.js';
import { abilityMana, planPayment, sourcesOf, tapActions } from './mana.js';

// Phases in which the AI may act with nothing on the stack. The player gets a stop wherever a card is worth one.
const REPLY_PHASES = new Set([PHASE.UPKEEP, PHASE.COMBAT_AFTER_ATTACKERS, PHASE.COMBAT_AFTER_BLOCKERS, PHASE.END]);
const DECLARE_PHASES = new Set([PHASE.COMBAT_ATTACKERS, PHASE.COMBAT_BLOCKERS, PHASE.COMBAT_DAMAGE]);
// DuelCore lets nobody tap for mana in these.
const NO_TAPPING = new Set([PHASE.COMBAT_ATTACKERS, PHASE.COMBAT_BLOCKERS]);
// Where the player can get priority with nothing on the stack, apart from their own main phases.
const STOPS = new Set([PHASE.UPKEEP, PHASE.DRAW, PHASE.MAIN_1, PHASE.COMBAT_BEGIN, PHASE.COMBAT_AFTER_ATTACKERS, PHASE.COMBAT_AFTER_BLOCKERS, PHASE.COMBAT_DAMAGE, PHASE.COMBAT_END, PHASE.MAIN_2, PHASE.END]);
const MAX_STEPS = 200;

const hasX = card => /X/.test(card.cost ?? '');

// What the engine keeps for later in the turn. Nobody has to answer it.
const DELAYED = new Set(['pendingSirenSweep']);

const NUMBER_TITLES = {
  mindBombDiscard: 'Choose how many cards to discard. You take 1 less damage for each',
  shapeshifterChoose: 'Choose its power. Its toughness is 7 minus that',
  tetravusCreateTokens: 'Choose how many +1/+1 counters to remove to create Tetravites',
  tetravusExileTokens: 'Choose how many Tetravites to exile to put +1/+1 counters on Tetravus',
};

/** Cards whose X is the mana value of what they aim at. */
const X_IS_MANA_VALUE = new Set(['spell_blast', 'detonate']);

const COLOR_NAMES = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
// Buttons that choose mana show its symbols.
const symbols = mana => [...mana].map(c => `{${c}}`).join('');

/**
 * What the engine asks during the player's upkeep, by its handlerKey: the choices as
 * [id, label, card]. With a cost, the first choice is paying it. Without one, `only` says
 * which choices are open. A lone way out is taken without asking, and an empty list settles
 * for whatever the engine does then.
 */
const UPKEEP = {
  forceOfNatureUpkeep: () => ({
    title: 'Force of Nature: you may pay its upkeep cost', cost: 'GGGG', options: [['PAY_GGGG'], ['TAKE_DAMAGE', 'Take 8 damage']],
  }),
  payToUntapSelf: ({ cardName, untapCost }) => ({
    title: `You may untap ${cardName}`, cost: untapCost, options: [['PAY'], ['DECLINE', 'Leave it tapped']],
  }),
  primordialOozeUpkeep: ({ payCost }) => ({
    title: 'Primordial Ooze: you may pay its upkeep cost', cost: payCost, options: [['PAY'], ['DECLINE', `Tap it and take ${payCost} damage`]],
  }),
  rohgahhUpkeep: () => ({
    title: 'Rohgahh: you may pay his upkeep cost', cost: 'RRR', options: [['PAY'], ['DECLINE', 'Tap him and his Kobolds, and your opponent gains control of them']],
  }),
  elderSpawnUpkeep: (_, { bf }) => ({
    title: 'Elder Spawn: you may sacrifice an Island',
    options: [['SACRIFICE_ISLAND', 'Sacrifice an Island'], ['DECLINE', 'Sacrifice Elder Spawn and take 6 damage']],
    only: id => id === 'DECLINE' || bf.some(c => isLandOf(c, 'Island')),
  }),
  serendibDjinnUpkeep: (_, { bf }) => ({
    title: 'Serendib Djinn: choose a land to sacrifice. An Island means 3 damage to you', options: bf.filter(isLand).map(c => [c.iid, c.name, c]),
  }),
  erosionUpkeep: ({ iid }, { bf }, _, s) => ({
    title: `Erosion: pay for ${bf.find(c => c.iid === iid)?.name ?? 'your land'}`, cost: '1',
    options: [['PAY_1'], ['PAY_1_LIFE', `Pay ${auraNumber(getBF(s, iid), 'Erosion', 0, 1)} life`], ['DECLINE', 'Let it be destroyed']],
  }),
  curseArtifactUpkeep: ({ iid }, { bf }, _, s) => ({
    title: `Curse Artifact: you may sacrifice ${bf.find(c => c.iid === iid)?.name ?? 'the artifact'}`,
    options: [['SACRIFICE', 'Sacrifice it'], ['DECLINE', `Take ${auraNumber(getBF(s, iid), 'Curse Artifact', 0, 2)} damage`]],
  }),
  optionalUntap: ({ cardName }) => ({ title: `You may untap ${cardName}`, options: [['UNTAP', 'Untap it'], ['DECLINE', 'Keep it tapped']] }),
  energyFluxUpkeep: ({ cardName }) => ({
    title: `Energy Flux: you may pay for ${cardName}`, cost: '2', options: [['PAY'], ['DECLINE', 'Sacrifice it']],
  }),
  tabernacleUpkeep: ({ cardName, upkeepCost }) => ({
    title: `The Tabernacle: you may pay for ${cardName}`, cost: upkeepCost, options: [['PAY'], ['DECLINE', 'Let it be destroyed']],
  }),
  farmsteadUpkeep: ({ iid }, _, __, s) => ({ title: `Farmstead: you may pay to gain ${auraNumber(getBF(s, iid), 'Farmstead', 0, 1)} life`, cost: 'WW', options: [['PAY'], ['DECLINE', 'No']] }),
  cosmicHorrorUpkeep: () => ({
    title: 'Cosmic Horror: you may pay its upkeep cost', cost: '3BBB', options: [['PAY'], ['DECLINE', 'Let it be destroyed and take 7 damage']],
  }),
  sacrificeUnlessPaid: ({ cardName, upkeepCost, echo }) => ({
    title: `${cardName}: you may pay ${echo ? 'its echo cost' : 'the upkeep cost'}`, cost: upkeepCost, options: [['PAY'], ['DECLINE', 'Sacrifice it']],
  }),
  demonicHordesUpkeep: () => ({
    title: 'Demonic Hordes: you may pay their upkeep cost', cost: 'BBB', options: [['PAY'], ['DECLINE', 'Tap them and sacrifice a land of your opponent\'s choice']],
  }),
  abyssUpkeep: ({ iid }, _, __, s) => ({
    title: 'The Abyss: choose one of your creatures to be destroyed', options: abyssTargets(s, getBF(s, iid)).map(c => [c.iid, c.name, c]),
  }),
  matrix: () => ({
    title: 'Storage Matrix: choose which type untaps', options: [['artifact', 'Artifacts'], ['creature', 'Creatures'], ['land', 'Lands']],
  }),
  untapOne: ({ cardName, iids, left = 1 }, { bf }) => ({
    title: `${cardName}: choose one to untap${left > 1 ? ` (${left} to go)` : ''}`, options: bf.filter(c => iids.includes(c.iid)).map(c => [c.iid, c.name, c]),
  }),
  lordsUpkeep: ({ iid }, _, __, s) => ({
    title: 'Lord of the Pit: choose a creature to sacrifice', options: pitVictims(s, iid).map(c => [c.iid, c.name, c]),
  }),
  erhnamsUpkeep: ({ iid }, _, __, s) => ({
    title: 'Erhnam Djinn: choose a creature to gain forestwalk',
    options: getBF(s, iid) ? erhnamTargets(s, getBF(s, iid)).map(c => [c.iid, c.name, c]) : [],
  }),
  chooseOpponentsLand: ({ cardName }, _, { bf }) => ({
    title: `${cardName}: choose a land for your opponent to sacrifice`, options: bf.filter(isLand).map(c => [c.iid, c.name, c]),
  }),
  kudzuSpread: ({ cardName, iid }, me, them, s) => (getBF(s, iid)?.spreadsTo ? {
    title: `${cardName}: choose a land to attach it to`, options: kudzuHosts(s, getBF(s, iid)).map(c => [c.iid, c.name, c]),
  } : {
    title: `${cardName}: choose a land to attach it to`,
    options: [...them.bf.filter(isLand).map(c => [c.iid, `Theirs: ${c.name}`, c]), ...me.bf.filter(isLand).map(c => [c.iid, `Yours: ${c.name}`, c]), ['NONE', 'None']],
  }),
  sunkenCityUpkeep: () => ({ title: 'Sunken City: you may pay the upkeep cost', cost: 'UU', options: [['PAY'], ['DECLINE', 'Sacrifice it']] }),
  sacIslandsToUntapSelf: ({ cardName }, { bf }) => ({
    title: `You may untap ${cardName}`, options: [['PAY', 'Sacrifice two Islands'], ['DECLINE', 'Keep it tapped']],
    only: id => id === 'DECLINE' || islands(bf) >= 2,
  }),
  yawgmothDemonUpkeep: ({ iid }, { bf }) => ({
    title: 'Yawgmoth Demon: you may sacrifice an artifact',
    options: [['SACRIFICE', `Sacrifice ${bf.find(c => isArt(c) && c.iid !== iid)?.name}`], ['DECLINE', 'Tap it and take 2 damage']],
    only: id => id === 'DECLINE' || bf.some(c => isArt(c) && c.iid !== iid),
  }),
  mishrasWarMachineUpkeep: (_, { hand }) => ({
    title: "Mishra's War Machine: you may discard a card",
    options: [['DISCARD', `Discard ${hand[hand.length - 1]?.name}`], ['DECLINE', 'Tap it and take 3 damage']],
    only: id => id === 'DECLINE' || hand.length > 0,
  }),
  livingArtifactUpkeep: ({ iid }, _, __, s) => ({
    title: `Living Artifact: you may remove a vitality counter to gain ${numberOn(getBF(s, iid), 0, 1)} life`, options: [['PAY', `Gain ${numberOn(getBF(s, iid), 0, 1)} life`], ['DECLINE', 'Keep the counter']],
  }),
  manaVortexUpkeep: (_, { bf }) => ({ title: 'Mana Vortex: choose a land to sacrifice', options: bf.filter(isLand).map(c => [c.iid, c.name, c]) }),
  safeHavenUpkeep: () => ({
    title: 'You may sacrifice Safe Haven', options: [['SACRIFICE', 'Sacrifice it and return the exiled creatures'], ['DECLINE', 'Not yet']],
  }),
  psychicAllergyUpkeep: ({ iid }, { bf }, _, s) => ({
    title: 'Psychic Allergy: you may sacrifice Islands to keep it', options: [['SACRIFICE_ISLANDS', `Sacrifice ${numberOn(getBF(s, iid), 0, 2)} Islands`], ['DECLINE', 'Sacrifice it']],
    only: id => id === 'DECLINE' || islands(bf) >= numberOn(getBF(s, iid), 0, 2),
  }),
  // These only lead to the question that matters, which the engine asks next.
  tetravusRemoveCountersPrompt: () => ({ options: [] }),
  tetravusExileTokensPrompt: () => ({ options: [] }),
  powerLeakPrompt: ({ iid }, _, __, s) => {
    const leak = auraNumber(getBF(s, iid), 'Power Leak', 0, 2);
    return { title: 'Power Leak: you may pay to prevent the damage', cost: String(leak), options: [['PAY'], ['DECLINE', `Take ${leak} damage`]] };
  },
  wormsOfTheEarthUpkeep: ({ iid }, { bf }, _, s) => ({
    title: 'You may destroy Worms of the Earth',
    options: [['SAC_LANDS', `Sacrifice ${numberOn(getBF(s, iid), 0, 2)} lands`], ['TAKE_DAMAGE', `Take ${numberOn(getBF(s, iid), 1, 5)} damage`], ['DECLINE', 'No']],
    only: id => id !== 'SAC_LANDS' || bf.filter(isLand).length >= numberOn(getBF(s, iid), 0, 2),
  }),
  gabrielAngelfireUpkeep: () => ({
    title: 'Gabriel Angelfire: choose an ability to gain',
    options: [['flying', 'Flying'], ['first_strike', 'First strike'], ['trample', 'Trample'], ['rampage_3', 'Rampage 3']],
  }),
  seasonOfTheWitchUpkeep: ({ iid }, { life }, _, s) => ({
    title: 'Season of the Witch: you may pay life to keep it', options: [['PAY_LIFE', `Pay ${numberOn(getBF(s, iid), 0, 2)} life`], ['DECLINE', 'Sacrifice it']],
    only: id => id === 'DECLINE' || life > numberOn(getBF(s, iid), 0, 2),
  }),
};

const islands = bf => bf.filter(c => isLandOf(c, 'Island')).length;

// "P1P1" is a +1/+1 counter, and "AGE" an age counter.
const counterName = kind => (/^[PM]\d/.test(kind) ? kind.replace(/P(?=\d)/g, '+').replace(/M(?=\d)/g, '-').replace(/(\d)(?=[+-])/, '$1/') : kind.toLowerCase());

export function createDuelFlow(host) {
  let events = [];
  // The turn the player has said they are done with. An extra turn after it is a new one.
  let endedTurn = null;
  let mulliganOpen = false;
  // The player's attackers are declared, and some could still band together.
  let banding = false;
  // Something this flow needs to know before it goes on, as { title, options, answer }. The engine isn't asking.
  let asking = null;
  // Channel is on, and the player has said how much life to spend.
  let channeled = false;
  // The player taps their own mana, as their last play said.
  let manualMana = false;
  // The player keeps priority after what they played, to add to it before the opponent gets a turn (CR 117.3c).
  let holding = false;
  // Something has resolved and more waits below it, so there is a new round of priority (CR 117.3b).
  let round = false;
  // The player has handed over what they held. Unless the opponent adds to it, the top of the stack resolves.
  let passed = false;
  // Something waits for the player to tap its cost, as { name, cost, xVal, except, done }.
  let paying = null;
  // The player tapped by hand since anything else happened, so it can be taken back.
  let untappable = false;
  // What the AI gave up for Transmute Artifact.
  let transmuted = null;
  // Auto-pass is off: the player gets priority even where nothing they have is worth a stop.
  let everyStep = false;
  // The turn in which the player passed until their own next turn.
  let passedIn = null;
  // Which side of the Raging River each attacker takes, while the player decides.
  let riverSides = {};
  // And the pile of each of their own creatures, when the AI attacks.
  let riverPiles = {};
  // The moments at which the player has answered about Guardian Angel.
  let angelsAsked = new Set();
  // The player has given up. DuelCore knows nothing of that, so its state stays as it was.
  let gaveUp = false;
  // What the duel log calls each card, as it was when it was last in play.
  let cards = new Map();

  const state = () => host.current();
  const endingTurn = () => endedTurn === state().turn;
  /** The player wants no priority before their next turn. They still choose blockers and answer what is asked of them. */
  const passingTurn = () => passedIn !== null && (state().active !== 'p' || state().turn === passedIn);

  function apply(action) {
    const before = state();
    const after = host.apply(action);
    // A refused action still writes to the log. That is not the duel moving on.
    const moved = Object.keys(after).some(key => key !== 'log' && after[key] !== before[key]);
    if (!moved) return false;
    // A Black Lotus or Lotus Petal can be taken back like a tap.
    const gave = after.manaTapSnapshot?.pSacrificed;
    if (!action.type.startsWith('TAP_')) untappable = Boolean(gave) && gave !== before.manaTapSnapshot?.pSacrificed;
    // Triggers alone are no reason to stop, because several of them often wait together. But the first of them after a
    // permanent has entered is: the player can answer it with that permanent on the battlefield.
    if (action.type === 'RESOLVE_STACK') {
      const top = before.stack[before.stack.length - 1];
      const entered = top && !top.isAbility && getBF(after, top.card.iid);
      round = entered ? after.stack.length > 0 : after.stack.some(i => !i.trigger);
      passed = false;
    }
    else if (after.stack.length > before.stack.length) round = passed = false;
    if (after.outerGame !== before.outerGame) { changeGame(before, after); return true; }
    const searched = before.pendingTutor && !after.pendingTutor;
    events.push(...duelEvents(before, after).map(e => (searched && e.type === 'draw' && e.from === 'lib' ? { ...e, searched } : e)));
    remember();
    return true;
  }

  /** Shahrazad: the duel gives way to one within it, or goes on after that. Only what happens in the outer one is shown. */
  function changeGame(before, after) {
    endedTurn = passedIn = null;
    banding = false;
    const starts = after.outerGame && after.outerGame.outerGame === before.outerGame;
    if (starts) {
      const { outerGame } = after;
      events.push(...duelEvents(before, { ...outerGame, log: after.log }), { type: 'subgame' }, { type: 'turn', who: after.active, turn: after.turn });
    } else {
      events.push({ type: 'subgame', winner: after.subgameWinner }, ...duelEvents({ ...before.outerGame, log: before.log }, after));
    }
    remember();
  }

  function remember() {
    for (const [iid, { who, zone, card }] of zonesOf(state())) {
      if (zone === 'bf' || zone === 'stack' || !cards.has(iid)) cards.set(iid, { name: card.name, who, creature: isCre(card) });
    }
  }

  function result(waiting, before = []) {
    const shown = mergeAttacks(events);
    const view = duelView(state());
    const log = [...before, ...duelLog(shown, cards, gaveUp ? null : state().over)];
    events = [];
    const passing = !waiting && (endingTurn() || passingTurn());
    return JSON.stringify({ events: shown, view: gaveUp ? { ...view, winner: 'o' } : view, waiting, log, ...(passing && { passing }) });
  }

  // -- Paying ------------------------------------------------------------------

  // Thran Turbine: while a spell is being paid for, its mana isn't there to pay with.
  let casting = false;
  const purse = () => {
    const s = state();
    const held = casting ? Math.min(s.p.noSpellMana ?? 0, s.p.mana.C) : 0;
    return held ? { ...s, p: { ...s.p, mana: { ...s.p.mana, C: s.p.mana.C - held } } } : s;
  };
  function forSpell(run, on = true) {
    const was = casting;
    casting = on;
    try { return run(); } finally { casting = was; }
  }

  const affords = (cost, xVal = 0, exceptIid = null) => planPayment(purse(), cost, xVal, exceptIid) !== null;

  function pay(cost, xVal = 0, exceptIid = null) {
    const sources = planPayment(purse(), cost, xVal, exceptIid);
    if (!sources) throw new Error('Not enough mana.');
    for (const action of sources.flatMap(tapActions)) apply(action);
    if (!canPay(purse().p.mana, cost, xVal)) throw new Error('Not enough mana.');
  }

  /** Pays at once, or waits for the player to tap for it, and then does what was paid for. */
  function payThen(name, cost, xVal, except, done) {
    const spell = casting;
    const settle = () => { forSpell(() => pay(cost, xVal, except), spell); done(); };
    if (manualMana && planPayment(purse(), cost, xVal, except)?.length) paying = { name, cost, xVal, except, spell, done: settle };
    else settle();
  }

  // -- Tapping by hand -----------------------------------------------------------

  // A Mox or a mana creature, which gives its mana for tapping and can do nothing else.
  const plainSource = s => s.kind === 'addMana' && !s.useful;
  /** What the player could tap for mana now. Sources that cost more than the tap are among the things to play. */
  const handSources = () => (NO_TAPPING.has(state().phase) || (!paying && DECLARE_PHASES.has(state().phase)) ? []
    : sourcesOf(state(), paying?.except).filter(s => s.kind === 'land' || s.kind === 'half' || plainSource(s)));
  const canUntap = () => untappable && Boolean(state().manaTapSnapshot) && !state().stack.length;
  /** What a question says about tapping, if anything. */
  function tapping() {
    const taps = handSources().map(s => s.iid);
    return { ...(taps.length && { taps }), ...(canUntap() && { canUntap: true }) };
  }

  function tapByHand(source, mana) {
    const fresh = !state().manaTapSnapshot;
    for (const action of tapActions({ ...source, mana })) apply(action);
    if (fresh) untappable = true;
  }

  // -- What the player can do ----------------------------------------------------

  /** The most X can be, up to a limit. */
  function mostX(cost, limit, exceptIid = null, xMana = undefined, priceOfX = x => x) {
    let x = 0;
    while (x < limit && affords(...withX(cost, priceOfX(x + 1), xMana), exceptIid)) x++;
    return x;
  }

  /** A cost and its X, as planPayment takes them. Goblin Polka Band's X is all red mana, Drain Life's all black. */
  const withX = (cost, x, xMana) => (xMana ? [cost.replace('X', '') + xMana.repeat(x), 0] : [cost, x]);

  const manaValue = iid => (state().stack.find(i => i.card.iid === iid)?.card ?? getBF(state(), iid))?.cmc ?? 0;

  /** What a spell costs now. North Star's any color is only for what can't be paid without it. */
  function spellCost(card, kick = '') {
    const s = state();
    const own = applyCostTax(card.cost + kick, card, { ...s, p: { ...s.p, northStar: undefined } });
    return !s.p.northStar || affords(own, hasX(card) ? 1 : 0) ? own : applyCostTax(card.cost + kick, card, s);
  }

  /** A spell's cost with this much mana for its X, as planPayment takes them. Fewer symbols than that if its text limits what can pay for X. */
  function spellWithX(card, cost, due) {
    if (!xLimitsOf(card)) return [cost, due];
    const plain = cost.replace('X', '');
    return [plain + xSymbols(card, due, symbols => affords(plain + symbols)), 0];
  }

  /** The most X can be for this spell, up to a limit. */
  function mostXFor(card, cost, limit) {
    const price = x => xToPay(card, state(), x);
    if (!xLimitsOf(card)) return mostX(cost, limit, null, undefined, price);
    const plain = cost.replace('X', '');
    const payable = spellWithX(card, cost, 99)[0].length - plain.length;
    let x = 0;
    while (x < limit && price(x + 1) <= payable) x++;
    return x;
  }

  /** What casting this would tap, one list for each X from 1 on. Nothing if that depends on the target. */
  function paysFor(card, cost, maxX, fixedX) {
    if (X_IS_MANA_VALUE.has(card.id) || card.effect === 'semaphore') return null;
    const plan = x => planPayment(state(), ...spellWithX(card, cost, xToPay(card, state(), x)));
    const taps = x => (plan(x) ?? []).flatMap(p => p.iids?.map(c => c.iid) ?? p.iid);
    return { pays: maxX ? Array.from({ length: maxX }, (_, i) => taps(i + 1)) : [taps(fixedX ?? 0)] };
  }

  const spellOption = card => forSpell(() => offerSpell(card, purse()));
  function offerSpell(card, s) {
    const cost = spellCost(card);
    let targets = spellTargets(card, s);
    // Semaphore: what is tapped to pay for it can't be chosen.
    if (card.effect === 'semaphore') targets = targets.filter(iid => signalsWith(iid, targets, cost).length > 0);
    // Dream Halls: a card can be discarded instead of the mana cost. Then X is 0.
    const halls = hallsCards(s, 'p', card).length > 0 && affords(spellCost({ ...card, cost: '0' }));
    if (targets?.length === 0 || (!affords(cost) && !halls)) return null;
    let maxX = null;
    const fixedX = fixedXOf(card, s, 'p');
    if (halls && !affords(cost)) return { iid: card.iid, kind: 'spell', targets, maxX, ...(card.asks && { ask: card.asks[0].replace(/^c/, 'C') }), ...paysFor(card, spellCost({ ...card, cost: '0' }), null, null), uses: [{ card, effect: card.effect, moments: spellMoments(card), targets }] };
    if (fixedX !== null) {
      if (!affords(cost, xToPay(card, s, fixedX))) return null;
    } else if (hasX(card)) {
      maxX = mostXFor(card, cost, mostXOf(card, s));
      if (maxX < 1 && !halls) return null;
    } else if (card.additionalCost?.type === 'payLifeX') maxX = s.p.life - 1; // Hatred
    if (X_IS_MANA_VALUE.has(card.id)) {
      // Nothing is left to choose.
      targets = targets.filter(iid => manaValue(iid) >= 1 && manaValue(iid) <= maxX);
      if (!targets.length) return null;
      maxX = null;
    }
    return { iid: card.iid, kind: 'spell', targets, maxX, ...(card.asks && { ask: card.asks[0].replace(/^c/, 'C') }), ...paysFor(card, cost, maxX, fixedX), uses: [{ card, effect: card.effect, moments: spellMoments(card), targets }] };
  }

  /** A card in hand that can be cycled now, whether or not it can also be played. */
  function withCycling(card, played, s) {
    const cost = card.cycling && cyclingCost(card, 'p', s);
    const plan = cost === undefined || cost === '' ? null : planPayment(s, cost, 0, null);
    if (!plan) return played;
    return { iid: card.iid, kind: 'cycle', targets: null, uses: played?.uses ?? [], cycle: { card, cost, played },
      pays: played?.pays ?? [plan.flatMap(p => p.iids?.map(c => c.iid) ?? p.iid)] };
  }

  /** What Semaphore could choose together with this permanent. */
  const signalsWith = (iid, targets, cost) => targets.filter(id => id !== iid && affords(cost, 0, [iid, id]));

  /** The X that Reflecting Mirror needs for this spell. */
  const mirrorOf = iid => mirrorCost(state().stack.find(i => i.card.iid === iid));

  /** Illusionary Mask: what a creature card costs face down, and the ones that the player can pay for. */
  const maskCost = card => { const down = disguised(card); return applyCostTax(down.cost, down, state()); };
  const maskable = () => state().p.hand.filter(c => isCre(c) && castableNow(c, state(), 'p') && affords(maskCost(c)));

  function abilityOption(card, s, sorcerySpeed) {
    const uses = [];
    for (const ability of abilitiesOf(card, s, sorcerySpeed)) {
      if (ability.effect === 'maskCreature' && !maskable().length) continue;
      // Bronze Tablet takes what the opponent owns, not what they have stolen.
      if (ability.effect === 'bronzeTabletExchange' && !(ability.targets = ability.targets.filter(iid => !owned.has(iid))).length) continue;
      // Nothing is left to choose about its X.
      if (ability.effect === 'reflectSpell' && !(ability.targets = ability.targets.filter(iid => affords('X', mirrorOf(iid), card.iid))).length) continue;
      if (ability.costAt && !(ability.targets = ability.targets.filter(iid => affords(applyCostTax(ability.costAt[iid], card, s, true), 0, card.iid))).length) continue;
      const cost = applyCostTax(ability.cost, card, s, true);
      const maxX = ability.mostX == null ? null : mostX(cost, ability.mostX, card.iid, ability.xMana);
      if (maxX !== 0 && affords(cost, 0, card.iid)) uses.push({ ...ability, card, cost, maxX });
    }
    if (!uses.length) return null;
    const targets = uses.some(u => u.targets) ? [...new Set(uses.flatMap(u => u.targets ?? []))] : null;
    // With several abilities, X is asked for once the player has picked one of them. See activate.
    const { maxX } = uses.length === 1 ? uses[0] : {};
    return { iid: card.iid, kind: uses.every(u => u.mana) ? 'mana' : 'ability', targets, ...(maxX && { maxX }), uses };
  }

  /** Everything the player could play now, each with what it would do: its `uses`, more than one if the card has a choice. */
  function options() {
    const s = state();
    // A trigger that combat damage set off can be answered, and first strike damage can be followed up.
    const answering = s.phase === PHASE.COMBAT_DAMAGE && (s.stack.length > 0 || s.turnState.betweenStrikes);
    if (s.over || (DECLARE_PHASES.has(s.phase) && !answering)) return [];
    const sorcerySpeed = s.active === 'p' && SORCERY_SPEED_PHASES.includes(s.phase) && !s.stack.length;
    const landsAllowed = (s.landsPlayed < landDrops(s, 'p') || s.p.bf.some(c => c.id === 'fastbond')) && !landBan(s);
    // Xylos allows the player one spell each turn.
    const locked = s.castleMod?.name === 'Tidal Lock' && s.spellsThisTurn >= 1;
    const found = [];
    const played = card => {
      if (!isLand(card)) return !locked && (sorcerySpeed || castsLikeInstant(card, s, 'p')) ? spellOption(card, s) : null;
      return sorcerySpeed && landsAllowed && !isBottled(card, s) && !isOneTooMany(card, s, 'p') ? { iid: card.iid, kind: 'land', uses: [] } : null;
    };
    for (const card of s.p.hand) found.push(withCycling(card, played(card), s));
    for (const card of lentCards(s, 'p')) found.push(played({ ...card, controller: 'p' }));
    for (const card of [...s.p.bf, ...s.o.bf.filter(c => c.activated?.anyPlayer || c.activatedAbilities?.some(ab => ab.anyPlayer || ab.hostControllerOnly))]) found.push(abilityOption(card, s, sorcerySpeed));
    // Mana Beetle
    for (const card of s.p.gy.filter(c => c.graveMana)) found.push({ iid: card.iid, kind: 'mana', targets: null, uses: [{ card, effect: 'graveMana', cost: '', self: false, mana: true, moments: '' }] });
    // Carrionette
    for (const card of s.p.gy.filter(usableInGraveyard)) found.push(abilityOption({ ...card, controller: 'p' }, s, sorcerySpeed));
    return found.filter(Boolean);
  }

  /** The same, as the host sees it. */
  const playable = () => options().map(({ uses: _, cycle: __, ...option }) => option);

  /** Would the engine let this creature attack? */
  function canAttack(c) {
    const s = state();
    if (!isCre(c) || c.tapped || (c.summoningSick && !hasKw(c, KEYWORDS.HASTE.id, s))) return false;
    if (heldByDefender(s, c)) return false;
    if (c.resting || c.cantAttackTurn >= s.turn || c.enchantments?.some(e => e.mod?.cantAttack || e.mod?.cantAttackUnlessPay)) return false;
    if (attackBan(s, c) || !canPayToAttack(s, c)) return false;
    if ([...s.p.bf, ...s.o.bf].some(x => x.name === 'Moat') && !hasKw(c, KEYWORDS.FLYING.id, s)) return false;
    const controls = (w, subtype) => s[w].bf.filter(l => (subtype ? isLandOf(l, subtype) : isLand(l))).length;
    if (c.attackRequiresDefenderLand && !controls('o', c.attackRequiresDefenderLand)) return false;
    return !c.attackCostSacLands || controls('p', c.attackCostSacLands.subtype) >= c.attackCostSacLands.count;
  }

  /** Caverns of Despair: how many creatures may attack or block, if there is a limit. */
  const most = () => (fightersAllowed(state()) < Infinity ? { most: fightersAllowed(state()) } : {});
  /** The same for attackers. Propaganda: no more than the player can pay for. `price` is what each one costs, if anything. */
  function mostAttackers() {
    const s = state();
    const able = attackers().map(iid => getBF(s, iid));
    const prices = able.map(c => attackPriceOf(s, c));
    if (!prices.some(Boolean)) return most();
    return { most: Math.min(fightersAllowed(s), paidAttackers(s, [...able].sort((a, b) => attackPriceOf(s, a).length - attackPriceOf(s, b).length)).length), ...(prices.every(p => p === prices[0]) && { price: prices[0] }) };
  }

  /** Mogg Flunkies can't attack if nobody else can. */
  function attackers() {
    const able = state().p.bf.filter(canAttack).map(c => c.iid);
    return loneOf(state(), able) ? [] : able;
  }
  /** Which of these can't attack or block alone. */
  const notAlone = iids => {
    const shy = iids.filter(iid => loneOf(state(), [iid]));
    return shy.length ? { notAlone: shy } : {};
  };

  /** Jade Statue is no creature until the fight has begun. */
  const couldJoin = () => state().p.bf.some(c => c.activated?.effect === 'jadeStatue' && !c.tapped && !c.summoningSick && affords(abilityMana(c.activated.cost)));

  /** Attackers that could still form a band, as { attackers, banding }, or null if none can. */
  function bandable() {
    const s = state();
    const free = s.attackers.map(iid => getBF(s, iid)).filter(c => c && !c.bandId);
    const able = free.filter(c => hasKw(c, KEYWORDS.BANDING.id, s));
    // "Bands with other": any number of a kind, if one of the `able` is among them.
    const groups = bandGroups(free, s).map(g => ({ all: g.all.map(c => c.iid), able: g.able.map(c => c.iid) }));
    if (!groups.length && !(able.length && free.length > 1)) return null;
    return { attackers: free.map(c => c.iid), banding: able.map(c => c.iid), ...(groups.length && { groups }) };
  }

  function blocks() {
    const s = state();
    const incoming = s.attackers.map(iid => getBF(s, iid)).filter(Boolean);
    // Invasion Plans: the attacking player chooses the blocks, so on the player's turn the blockers are the opponent's.
    const side = underInvasion(s) && s.active === 'p' ? s.o : s.p;
    const able = Object.fromEntries(side.bf.filter(isCre)
      .map(bl => [bl.iid, incoming.filter(at => canBlockDuel(bl, at, side.bf, s)).map(at => at.iid)])
      .filter(([, can]) => can.length));
    return loneOf(s, Object.keys(able)) ? {} : able;
  }

  /** Whether the player could add anything to the stack. */
  const canAdd = () => options().some(({ uses }) => uses.some(use => !use.mana));

  /** With auto-pass off, the player gets priority in each step, and for everything that the opponent puts on the stack. */
  function stopsHere() {
    const { stack, active, phase } = state();
    if (!everyStep) return false;
    if (stack.length) return stack[stack.length - 1].caster === 'o';
    return STOPS.has(phase) && !endingTurn() && !(active === 'p' && SORCERY_SPEED_PHASES.includes(phase));
  }

  /** Is there anything here worth stopping the player for? */
  function worthReply() {
    const s = state();
    if (passingTurn()) return false;
    if (stopsHere()) return true;
    if (endingTurn() && s.phase === PHASE.COMBAT_BEGIN) return false;
    const top = s.stack[s.stack.length - 1];
    // Most answers do no more to a creature spell than they do once it has landed. Counterspells do.
    const landing = top && top.caster === 'o' && !top.isAbility && isCre(top.card) ? top.card.iid : null;
    return options().some(({ uses }) => uses.some(use => !use.mana
      && (!landing || use.targets?.includes(landing)) && worthStopping(use, s)));
  }

  /** Guardian Angel's offer to prevent more damage, if it could help and there is mana for it. Once each moment. */
  function angelAsks() {
    const s = state();
    const most = mostX('', 20);
    if (!most || endingTurn()) return false;
    const moment = a => [s.turn, s.phase, s.stack[s.stack.length - 1]?.id, a.id].join();
    const angel = angelsOnCall(s).find(a => !angelsAsked.has(moment(a)));
    if (!angel) return false;
    const ward = angel.targetPlayer ? 'you' : getBF(s, angel.targetIid).name;
    return () => ask(
      `Guardian Angel: you may prevent more damage to ${ward}`,
      Array.from({ length: most + 1 }, (_, n) => option(String(n), n ? `Pay ${n} to prevent ${n}` : 'No')),
      n => {
        angelsAsked.add(moment(angel));
        if (n !== '0') pay(n);
        for (let i = 0; i < Number(n); i++) apply({ type: 'ACTIVATE_TEMP_ABILITY', who: 'p', tempId: angel.id });
      },
    );
  }

  // -- The AI --------------------------------------------------------------------

  /** Plays the AI's plan up to its first spell or ability. Returns false if it had nothing to do. */
  function aiActs() {
    let acted = false;
    const pending = state().stack.length;
    for (const act of aiDecide(state())) {
      if (['MULLIGAN', 'PASS_PRIORITY', 'RESOLVE_STACK'].includes(act.type)) continue;
      // Invasion Plans: the attacker chooses the blocks, so the AI's own as it defends don't count.
      if (act.type === 'DECLARE_BLOCKER' && underInvasion(state())) continue;
      acted = apply(act) || acted;
      // The rest of the plan assumed this resolved. Plan again once it has.
      if (state().stack.length > pending) break;
    }
    // Dream Halls: what the AI can't pay for, it may cast by discarding a card.
    const halls = !pending && state().stack.length === 0 ? hallsPlan(state()) : null;
    if (halls) acted = apply(halls) || acted;
    return acted &&(state().stack.length > pending || !pending);
  }

  /** The same scale the web duel uses to pick what the AI searches for. */
  function searchValue(card) {
    if (isCre(card)) return ((card.power || 0) + (card.toughness || 0)) * 0.15 + (card.cmc ? 0.1 / card.cmc : 0);
    return { counter: 0.85, destroy: 0.8, tutor: 0.75, damage5: 0.7, draw3: 0.65, damage3: 0.55 }[card.effect]
      ?? (card.type.includes('Artifact') ? Math.min(1, (card.cmc ?? 0) * 0.12) : 0.4);
  }

  /** What an option costs in mana: one of Soul Net and its like, or one with a `price`. It comes out of the pool when the choice is made. */
  const priceOf = o => o.price ?? (o.effect?.type?.startsWith('payGeneric') ? String(o.effect.cost) : null);

  /** Answers whatever the engine is asking the AI. Returns false if it is asking nothing. */
  function aiChoice() {
    const s = state();
    if (s.pendingConditionalCounter?.targetCaster === 'o') {
      const { cost, costColor, price, canPay: paid } = s.pendingConditionalCounter;
      const { tapActions: taps, affordable } = buildTapActions(s, price ?? costColor ?? String(cost));
      if (!paid && affordable) taps.forEach(apply);
      return apply({ type: 'CONDITIONAL_COUNTER_CHOICE', paid: paid || affordable });
    }
    if (s.pendingTransmuteSacrifice?.caster === 'o') {
      const plan = transmutePlan(s);
      transmuted = plan?.from;
      return apply(plan ? { type: 'CONFIRM_TRANSMUTE_SACRIFICE', iid: plan.from.iid } : { type: 'DECLINE_TRANSMUTE_SACRIFICE' });
    }
    if (s.pendingTutor?.caster === 'o' && s.pendingTutor._transmuteMode) {
      const plan = transmutePlan(s, transmuted);
      return apply(plan ? { type: 'CHOOSE_TUTOR_TRANSMUTE', iid: plan.to.iid } : { type: 'DECLINE_TUTOR' });
    }
    if (s.pendingTransmutePay?.caster === 'o') {
      const { tapActions: taps, affordable } = buildTapActions(s, String(s.pendingTransmutePay.required));
      if (affordable) taps.forEach(apply);
      return apply({ type: affordable ? 'CONFIRM_TRANSMUTE_PAY' : 'DECLINE_TRANSMUTE_PAY' });
    }
    if (s.pendingTutor?.caster === 'o') {
      const found = searchable(s.pendingTutor);
      if (!found.length) return apply({ type: 'DECLINE_TUTOR' });
      const best = found.reduce((a, b) => (searchValue(b) > searchValue(a) ? b : a));
      return apply({ type: 'CHOOSE_TUTOR', iid: best.iid });
    }
    if (s.pendingRiverDivide?.defender === 'o') {
      return apply({ type: 'RIVER_DIVIDE', who: 'o', ...chooseRiverDivide(s.pendingRiverDivide.nonFlyerIids, s, AI.AI_PROFILES.GENERIC) });
    }
    if (s.pendingRiverSides?.chooser === 'o') {
      return apply({ type: 'RIVER_SIDES', who: 'o', sides: chooseRiverSides(s.pendingRiverSides.attackerIids, s, AI.AI_PROFILES.GENERIC) });
    }
    if (s.pendingTriggerTarget?.controller === 'o') {
      // Vesuvan Doppelganger becomes something better, or stays as it is.
      const self = getBF(s, s.pendingTriggerTarget.sourceCardId);
      const worth = c => (c ? evaluateCreatureValue(c, s) : 0);
      const best = [...s.o.bf, ...s.p.bf].filter(isCre).reduce((a, b) => (worth(b) > worth(a) ? b : a), self);
      return apply({ type: 'RESOLVE_TRIGGER_TARGET', iid: best && best !== self ? best.iid : null });
    }
    const choice = s.pendingChoice;
    if (choice?.controller !== 'o') return false;
    if (choice.kind === 'copyOffer') {
      const { tapActions: taps, affordable } = buildTapActions(s, choice.spell.card.copyFor);
      if (affordable) taps.forEach(apply);
      return apply({ type: 'RESOLVE_CHOICE', optionId: affordable ? chooseCopyTarget(choice, s) : 'NO' });
    }
    if (choice.kind === 'command') return apply({ type: 'RESOLVE_CHOICE', ...commandPlan(choice, s, card => spellTargets(card, s)) });
    if (choice.kind === 'freeCast') {
      const { taps, ...answer } = freeCastPlan(choice, s, card => commandTargets(card, { ...s, pendingChoice: null }));
      taps.forEach(apply);
      return apply({ type: 'RESOLVE_CHOICE', ...answer });
    }
    // The AI weighs these itself, and the engine takes the price from the pool.
    if (['toll', 'ransom', 'fadeAway', 'payForScript'].includes(choice.kind)) {
      const optionId = chooseOption(choice, s);
      const price = priceOf(choice.options.find(o => o.id === optionId));
      if (price) buildTapActions(s, price).tapActions.forEach(apply);
      return apply({ type: 'RESOLVE_CHOICE', optionId });
    }
    // Soul Net, Hasran Ogress and their like: the engine takes the price from the pool.
    const priced = choice.options.find(priceOf);
    if (priced) {
      const { tapActions: taps, affordable } = buildTapActions(s, priceOf(priced));
      // A point of life isn't worth the mana that something in its hand needs this turn.
      const pays = affordable && (s.active === 'p' || priced.effect?.type !== 'payGenericGainLife' || canSpare(s, priced.effect.cost));
      if (pays) taps.forEach(apply);
      return apply({ type: 'RESOLVE_CHOICE', optionId: (pays ? priced : choice.options.find(o => !priceOf(o))).id });
    }
    if (choice.recipients) return apply({ type: 'RESOLVE_CHOICE', shares: chooseBandingDamageOrder(choice, s) });
    const pick = choice.kind === 'legendRuleChoice' ? chooseLegendRuleKeep
      : choice.kind === 'gyCardChoice' ? chooseGYCardReturn : chooseOption;
    return apply({ type: 'RESOLVE_CHOICE', optionId: pick(choice, s) });
  }

  // -- Choices the engine asks the player for -----------------------------------------

  const searchable = ({ filter, shuffledLib }) => shuffledLib.filter(c => filter === 'any'
    || c.type.toLowerCase().includes(filter));

  /** A library as its owner looks through it: the lands last, and the rest by name, so it doesn't tell how the library was stacked. */
  const inOrder = cards => [...cards].sort((a, b) => Number(isLand(a)) - Number(isLand(b)) || a.name.localeCompare(b.name));

  /** An option with a card is shown as that card. */
  const option = (id, label, card) => ({ id, label, ...(card && { card: faceOf(card, state()) }) });
  const cardOption = card => option(card.iid, card.name, card);
  /** A target as a choice. Two of the same card are told apart by whose they are and what they wear. */
  function targetOption(id) {
    if (id === 'p' || id === 'o') return option(id, id === 'p' ? 'You' : 'Your opponent');
    const s = state();
    const card = getBF(s, id);
    if (!card) return cardOption([...s.stack.map(i => i.card), ...s.p.gy, ...s.o.gy].find(c => c.iid === id));
    const auras = (card.enchantments ?? []).map(e => e.name).filter(Boolean).join(' and ');
    return option(id, `${card.name}${auras && ` with ${auras}`}${card.controller === 'p' ? ' (yours)' : ''}`, card);
  }

  /** Puts a question of this flow's own to the player. It comes before anything the engine asks. */
  function ask(title, choices, answer) { asking = { title, options: choices, answer }; }

  /** The player's part in a card that a Raging River or Transmute Artifact, for example, has started. */
  function cardChoice(s) {
    if (s.pendingDamageShieldChoice?.caster === 'p') {
      const { shieldSourceName, pool } = s.pendingDamageShieldChoice;
      const settle = iid => apply({ type: 'RESOLVE_DAMAGE_SHIELD_CHOICE', iid });
      if (pool.length === 1) return { answer: () => settle(pool[0].iid) };
      // What is about to deal damage comes first. A permanent whose ability is on the stack is in the pool twice.
      const threat = c => (s.attackers.includes(c.iid) || s.stack.some(i => i.card.iid === c.iid) ? 0 : c.controller === 'o' ? 1 : 2);
      return {
        title: `${shieldSourceName}: choose a source`,
        options: pool.filter((c, i) => pool.findIndex(other => other.iid === c.iid) === i).sort((a, b) => threat(a) - threat(b)).map(cardOption), answer: settle,
      };
    }
    if (s.pendingTriggerTarget?.controller === 'p') {
      const { sourceCardId } = s.pendingTriggerTarget;
      const others = [...s.o.bf, ...s.p.bf].filter(c => isCre(c) && c.iid !== sourceCardId);
      const settle = iid => apply({ type: 'RESOLVE_TRIGGER_TARGET', iid });
      if (!others.length) return { answer: () => settle(null) };
      return {
        title: `${getBF(s, sourceCardId)?.name}: choose a creature to copy`,
        options: [option('', "Don't copy anything"), ...others.map(cardOption)], answer: iid => settle(iid || null),
      };
    }
    if (s.pendingLampPicks?.[0]?.who === 'p') {
      const { cardIids } = s.pendingLampPicks[0];
      return {
        title: "Aladdin's Lamp: choose a card to draw", options: s.p.lib.filter(c => cardIids.includes(c.iid)).map(cardOption),
        answer: iid => apply({ type: 'LAMP_PICK', iid }),
      };
    }
    if (s.pendingMarufPicks?.[0]?.who === 'p') {
      const owned = ALL_CARDS.filter(c => s.p.binderIds.includes(c.id));
      return {
        title: "Ring of Ma'ruf: choose a card to put into your hand", options: owned.map(c => cardOption({ ...c, iid: c.id })),
        answer: id => apply({ type: 'MARUF_PICK', id }),
      };
    }
    if (s.pendingRiverDivide?.defender === 'p') {
      // The engine lists everything without flying. Only creatures can block, so nothing else is worth a question.
      const { nonFlyerIids } = s.pendingRiverDivide;
      const creatures = nonFlyerIids.filter(iid => isCre(getBF(s, iid)));
      const divide = () => {
        const inPile = side => nonFlyerIids.filter(iid => (riverPiles[iid] ?? 'left') === side);
        const piles = { leftIids: inPile('left'), rightIids: inPile('right') };
        riverPiles = {};
        apply({ type: 'RIVER_DIVIDE', who: 'p', ...piles });
      };
      const iid = creatures.find(id => !riverPiles[id]);
      if (!iid) return { answer: divide };
      const pile = side => creatures.filter(id => riverPiles[id] === side).map(id => getBF(s, id).name).join(', ') || 'no creatures';
      return {
        title: `Raging River: choose a pile for ${getBF(s, iid).name}`,
        options: [option('left', `Left pile, with ${pile('left')}`), option('right', `Right pile, with ${pile('right')}`)],
        answer(side) {
          riverPiles[iid] = side;
          if (creatures.every(id => riverPiles[id])) divide();
        },
      };
    }
    if (s.pendingRiverSides?.chooser === 'p') {
      const { attackerIids } = s.pendingRiverSides;
      const iid = attackerIids.find(id => !riverSides[id]);
      const pile = side => s.o.bf.filter(c => isCre(c) && c.riverPile === side).map(c => c.name).join(', ') || 'no creatures';
      return {
        title: `Raging River: choose the side on which ${getBF(s, iid)?.name} attacks`,
        options: [option('left', `Left, against ${pile('left')}`), option('right', `Right, against ${pile('right')}`)],
        answer(side) {
          riverSides[iid] = side;
          if (attackerIids.some(id => !riverSides[id])) return;
          apply({ type: 'RIVER_SIDES', who: 'p', sides: riverSides });
          riverSides = {};
        },
      };
    }
    if (s.pendingAnteExchange?.caster === 'p') {
      return {
        title: 'Darkpact: you may choose a card to take back from the ante', options: [...s.pendingAnteExchange.cards.map(cardOption), option('', 'None')],
        answer: iid => apply(iid ? { type: 'RESOLVE_ANTE_EXCHANGE', iid } : { type: 'DECLINE_ANTE_EXCHANGE' }),
      };
    }
    if (s.pendingTransmuteSacrifice?.caster === 'p') {
      const decline = () => apply({ type: 'DECLINE_TRANSMUTE_SACRIFICE' });
      const artifacts = s.p.bf.filter(isArt);
      if (!artifacts.length || !s.p.lib.some(isArt)) return { answer: decline };
      return {
        title: 'Transmute Artifact: choose an artifact to sacrifice', options: [...artifacts.map(cardOption), option('', 'None')],
        answer: iid => (iid ? apply({ type: 'CONFIRM_TRANSMUTE_SACRIFICE', iid }) : decline()),
      };
    }
    if (s.pendingTutor?.caster === 'p' && s.pendingTutor._transmuteMode) {
      const { shuffledLib, _sacrificedCmc: paid } = s.pendingTutor;
      return {
        title: `Transmute Artifact: choose an artifact card. Above mana value ${paid}, you pay the difference`,
        options: [...inOrder(shuffledLib.filter(isArt)).map(cardOption), option('', 'None')], others: inOrder(shuffledLib.filter(c => !isArt(c))),
        answer: iid => apply(iid ? { type: 'CHOOSE_TUTOR_TRANSMUTE', iid } : { type: 'DECLINE_TUTOR' }),
      };
    }
    if (s.pendingTransmutePay?.caster === 'p') {
      const { tutored, required } = s.pendingTransmutePay;
      const price = String(required);
      const decline = () => apply({ type: 'DECLINE_TRANSMUTE_PAY' });
      if (!affords(price)) return { answer: decline };
      return {
        title: `You may put ${tutored.name} onto the battlefield`,
        options: [option('pay', `Pay ${price}`), option('no', 'Put it in your graveyard')],
        answer(id) { if (id === 'no') decline(); else { pay(price); apply({ type: 'CONFIRM_TRANSMUTE_PAY' }); } },
      };
    }
    // Multichannel: one mana at a time, until the player has enough of it.
    if (s.p.multichannel !== undefined && !channeled && (!s.p.multichannel || s.p.life > 2)) {
      return {
        title: s.p.multichannel ? 'Multichannel: you may pay 2 life to add another mana' : 'Multichannel: choose the mana to add for free',
        options: [...Object.keys(COLOR_NAMES).map(id => option(id, symbols(id))), option('none', s.p.multichannel ? 'Done' : 'None')],
        answer(id) { if (id === 'none') channeled = true; else apply({ type: 'USE_CHANNEL', who: 'p', color: id }); },
      };
    }
    if (s.p.channelActive && !channeled && s.p.life > 1) {
      return {
        title: 'Channel: choose how much life to pay for mana',
        options: Array.from({ length: s.p.life }, (_, n) => option(String(n), n ? `${n} life` : 'None')),
        answer(n) { channeled = true; channel(Number(n)); },
      };
    }
    return null;
  }

  /** One life at a time is how the engine takes it. The player sees it go at once. */
  function channel(times) {
    const before = state();
    for (let i = 0; i < times && !state().over; i++) host.apply({ type: 'USE_CHANNEL', who: 'p' });
    events.push(...duelEvents(before, state()).filter(e => e.type !== 'hit'));
  }

  /** What the engine is asking the player, as { title, options, answer }, or null. */
  function playerChoice() {
    const s = state();
    const colors = Object.entries(COLOR_NAMES).map(([id, label]) => option(id, label));

    if (s.pendingLotus) {
      return { title: 'Choose a color for the three mana', options: Object.keys(COLOR_NAMES).map(id => option(id, symbols(id.repeat(3)))), answer: color => apply({ type: 'CHOOSE_LOTUS_COLOR', color }) };
    }
    if (s.pendingConditionalCounter?.targetCaster === 'p') {
      const { cardName, cost, costColor, price = costColor ?? String(cost) } = s.pendingConditionalCounter;
      const settle = paid => apply({ type: 'CONDITIONAL_COUNTER_CHOICE', paid });
      if (cost === 0) return { answer: () => settle(true) };
      if (!affords(price)) return { answer: () => settle(false) };
      return {
        title: `${cardName}: pay, or your spell is countered`,
        options: [option('pay', `Pay ${price}`), option('no', "Don't pay")],
        answer(id) { if (id === 'pay') pay(price); settle(id === 'pay'); },
      };
    }
    if (s.pendingTutor?.caster === 'p' && !s.pendingTutor._transmuteMode) {
      const found = searchable(s.pendingTutor);
      const others = inOrder(s.pendingTutor.shuffledLib.filter(c => !found.includes(c)));
      if (!found.length) return { title: 'No such card in your library', options: [option('', 'Done')], others, answer: () => apply({ type: 'DECLINE_TUTOR' }) };
      return { title: 'Choose a card from your library', options: inOrder(found).map(cardOption), others, answer: iid => apply({ type: 'CHOOSE_TUTOR', iid }) };
    }
    if (s.pendingChoice?.controller === 'p') {
      const { kind, prompt } = s.pendingChoice;
      const options = s.pendingChoice.options.filter(o => !priceOf(o) || (!NO_TAPPING.has(s.phase) && affords(priceOf(o))));
      const settle = optionId => {
        const price = priceOf(options.find(o => o.id === optionId));
        if (price) pay(price);
        apply({ type: 'RESOLVE_CHOICE', optionId });
      };
      if (kind === 'command') return wordOfCommand(s, options);
      if (kind === 'freeCast') return freeCast(s, options);
      if (kind === 'pipe') return newTarget(s, options);
      // A land that is searched for is shown, even if there is only one kind left.
      if (options.length === 1 && kind !== 'searchLand' && kind !== 'look') return { answer: () => settle(options[0].id) };
      // Whoever searches their library sees all of it.
      const searches = ['searchLand', 'intuition', 'exileLands'].includes(kind);
      const shown = searches ? [...inOrder(s.p.lib.filter(c => options.some(o => o.id === c.iid))).map(c => options.find(o => o.id === c.iid)), ...options.filter(o => o.id === 'ALL' || o.id === 'NONE')] : options;
      const cards = new Map([...s.p.bf, ...s.o.bf, ...s.p.hand, ...s.o.hand, ...s.p.gy, ...s.o.gy, ...s.p.lib, ...s.o.lib].map(c => [c.iid, c]));
      if (s.pendingChoice.handlerKey === 'mindBombDiscard') return mindBomb(options);
      return {
        title: prompt ?? choiceTitle(s.pendingChoice),
        options: shown.map(o => option(o.id, (o.label ?? '').replace(/[{}]/g, ''), cards.get(o.id))),
        ...(searches && { others: inOrder(s.p.lib.filter(c => !options.some(o => o.id === c.iid) && !s.pendingChoice.picks?.includes(c.iid))) }),
        ...(kind === 'foretell' && { others: s.o.lib.slice(0, 1) }),
        ...(s.pendingChoice.search && { search: true }),
        answer: settle,
      };
    }
    if (s.pendingUpkeepChoice?.handlerKey === 'magneticMountainPrompt') return magneticMountain(s);
    if (s.pendingUpkeepChoice?.handlerKey in UPKEEP) return upkeepChoice(s.pendingUpkeepChoice);
    return cardChoice(s);
  }

  /** The player plays a card of the opponent's hand for them, and aims it. */
  function wordOfCommand(s, options) {
    const inHand = id => s.o.hand.find(c => c.iid === id);
    return {
      title: s.pendingChoice.prompt, options: options.map(o => option(o.id, o.label, inHand(o.id))),
      answer(id) {
        const settle = tgt => apply({ type: 'RESOLVE_CHOICE', optionId: id, ...(tgt && { tgt: aimedAt(tgt, inHand(id).effect, false) }) });
        const targets = options.find(o => o.id === id).unable || isLand(inHand(id)) ? null : commandTargets(inHand(id), s);
        if (targets?.length) ask(`${inHand(id).name}: choose a target`, targets.map(targetOption), settle);
        else settle(null);
      },
    };
  }

  /** Pipe: the new targets that the spell could have been cast with. */
  function newTarget(s, options) {
    const { card, caster } = s.stack.find(i => i.id === s.pendingChoice.itemId);
    const fair = caster === 'p' ? spellTargets(card, s) : commandTargets(card, s);
    const aim = o => { const id = o.id.slice(o.id.indexOf(':') + 1); return s.stack.find(i => i.id === id)?.card.iid ?? id; };
    const legal = options.filter(o => fair?.includes(aim(o)));
    return { title: s.pendingChoice.prompt, options: (legal.length ? legal : options).map(o => ({ ...targetOption(aim(o)), id: o.id })), answer: optionId => apply({ type: 'RESOLVE_CHOICE', optionId }) };
  }

  /** Unnatural Selection: the player casts the top card of their library for free, and may pay for X. */
  function freeCast(s, options) {
    const card = s.p.lib.find(c => c.iid === s.pendingChoice.iid);
    const targets = spellTargets(card, s);
    const settle = (x, tgt, tgt2) => {
      if (x) pay(...spellWithX(card, '', xToPay(card, state(), x)));
      apply({ type: 'RESOLVE_CHOICE', optionId: 'PLAY', ...(tgt && { tgt: aimedAt(tgt, card.effect, false) }), ...(tgt2 && { tgt2 }), ...(hasX(card) && { xVal: x }) });
    };
    // Without a target it can't be played, and the engine puts it into the graveyard.
    if (targets?.length === 0) return { answer: () => settle(0) };
    const aim = x => {
      if (!targets) return settle(x);
      return ask(`${card.name}: choose a target`, targets.map(targetOption), tgt => (TWO_TARGETS.has(card.effect)
        ? ask(`${card.name}: choose another target`, targets.filter(id => id !== tgt).map(targetOption), tgt2 => settle(x, tgt, tgt2)) : settle(x, tgt)));
    };
    return {
      title: s.pendingChoice.prompt, options: options.map(o => option(o.id, o.label, o.id === 'PLAY' ? card : undefined)),
      answer(id) {
        if (id !== 'PLAY') return apply({ type: 'RESOLVE_CHOICE', optionId: id });
        const most = hasX(card) ? mostXFor(card, 'X', Math.min(20, mostXOf(card, state()))) : 0;
        return most ? ask(`${card.name}: choose a value for X`, Array.from({ length: most + 1 }, (_, n) => option(String(n), String(n))), n => aim(Number(n))) : aim(0);
      },
    };
  }

  function choiceTitle({ kind, handlerKey, sourceCardId }) {
    if (NUMBER_TITLES[handlerKey]) return NUMBER_TITLES[handlerKey];
    if (/colorChoice/i.test(kind)) return 'Choose a color';
    if (kind === 'legendRuleChoice') return 'Choose one to keep';
    const { p, o } = state();
    return [...p.bf, ...o.bf, ...p.gy].find(c => c.iid === sourceCardId)?.name ?? 'Choose one';
  }

  /** The engine takes the last cards in hand, so say which those are. */
  function mindBomb(numbers) {
    const { hand } = state().p;
    return {
      title: NUMBER_TITLES.mindBombDiscard,
      options: numbers.map(({ id }) => option(id, Number(id) ? hand.slice(-Number(id)).map(c => c.name).join(', ') : 'None')),
      answer: optionId => apply({ type: 'RESOLVE_CHOICE', optionId }),
    };
  }

  /** The engine counts the mana in the pool to work out how much was paid. */
  const settleNumber = (n = Infinity) => {
    const choice = state().pendingChoice;
    if (choice?.kind === 'numberChoice') apply({ type: 'RESOLVE_CHOICE', optionId: String(Math.min(n, choice.options.length - 1)) });
  };

  function magneticMountain(s) {
    const tapped = s.p.bf.filter(c => isCre(c) && c.tapped && hasColor(c, 'U')).length;
    let most = 0;
    while (most < tapped && affords(String(4 * (most + 1)))) most++;
    const settle = n => {
      if (n) pay(String(4 * n));
      apply({ type: 'UPKEEP_CHOICE_RESOLVE', choice: 'PAY' });
      settleNumber(n);
    };
    if (!most) return { answer: () => settle(0) };
    return {
      title: 'Magnetic Mountain: choose how many blue creatures to untap',
      options: Array.from({ length: most + 1 }, (_, n) => option(String(n), n ? `${n} for ${4 * n} mana` : 'None')),
      answer: n => settle(Number(n)),
    };
  }

  function upkeepChoice(choice) {
    const settle = id => {
      apply({ type: 'UPKEEP_CHOICE_RESOLVE', choice: id });
      if (choice.handlerKey === 'powerLeakPrompt') settleNumber();
    };
    const { title, cost, options, only = () => true } = UPKEEP[choice.handlerKey](choice, state().p, state().o, state());
    const price = cost && affords(cost) ? [[options[0][0], `Pay ${cost}`]] : [];
    const open = cost ? [...price, ...options.slice(1)] : options.filter(([id]) => only(id));
    if (!open.length) return { answer: () => settle(null) };
    if (open.length === 1 && options.length > 1) return { answer: () => settle(open[0][0]) };
    return {
      title,
      options: open.map(([id, label, card]) => option(id, label, card)),
      answer(id) { if (cost && id === options[0][0]) pay(cost); settle(id); },
    };
  }

  // -- Stepping ------------------------------------------------------------------

  function openWindow() { apply({ type: 'OPEN_PRIORITY_WINDOW' }); }

  /** Both players have passed: resolve what is on the stack, or move on. */
  function closeWindow() {
    apply({ type: 'PASS_PRIORITY', who: 'o' });
    apply({ type: 'PASS_PRIORITY', who: 'p' });
    const { stack } = state();
    const top = stack[stack.length - 1];
    if (top?.caster === 'p' && top.card.effect === 'forkSpell' && aimCopy(top)) return;
    const looked = reveals(top);
    const { whims } = state();
    apply({ type: top ? 'RESOLVE_STACK' : 'ADVANCE_PHASE' });
    if (looked?.cards.length) ask(looked.title, looked.cards.map(cardOption), () => {});
    // Faerie Dragon and Whimsy: what luck made of them. Any answer closes it.
    if (top && state().whims !== whims && state().whims.length) {
      const on = who => ({ p: ' on you', o: ' on your opponent' }[who] ?? (who ? ` on ${who}` : ''));
      ask(`${top.card.name} was played at random`, state().whims.map((whim, i) => option(String(i), whim.as + on(whim.on))), () => {});
    }
  }

  /** Fork resolves: asks where its copy goes, if it could go anywhere else. Returns false if not. */
  function aimCopy(fork) {
    const s = state();
    const original = s.stack.find(i => i.id === fork.targets[0]);
    if (!original?.targets.length) return false;
    const { effect } = original.card;
    const others = (spellTargets({ ...original.card, controller: 'p', color: 'R' }, { ...s, stack: s.stack.filter(i => i !== fork) }) ?? [])
      .filter(id => !original.targets.includes(aimedAt(id, effect, false)));
    if (!others.length) return false;
    ask(`Choose a target for the copy of ${original.card.name}`, [option('same', 'Keep the same target'), ...others.map(targetOption)],
      id => apply({ type: 'RESOLVE_STACK', ...(id !== 'same' && { copyTgt: aimedAt(id, effect, false) }) }));
    return true;
  }

  /** What this lets the player look at, if anything. The engine only writes it to its log. Any answer closes it. */
  function reveals(item) {
    if (item?.caster !== 'p' || !['revealHand', 'scryTop5Reveal'].includes(item.card.effect)) return null;
    const who = item.targets[0] ?? 'o';
    const whose = who === 'p' ? 'Your' : "Your opponent's";
    return item.card.effect === 'revealHand'
      ? { title: `${whose} hand`, cards: state()[who].hand }
      : { title: `The top cards of ${whose === 'Your' ? 'your' : "your opponent's"} library, in order`, cards: state()[who].lib.slice(0, 5) };
  }

  function leavePhase() {
    const s = state();
    const aiMayReply = s.o.hand.some(c => castsLikeInstant(c, s, 'o')) || s.o.bf.some(c => c.activated || c.activatedAbilities);
    if (((REPLY_PHASES.has(s.phase) || s.turnState.betweenStrikes) && aiMayReply) || worthReply() || angelAsks()) openWindow();
    else apply({ type: 'ADVANCE_PHASE' });
  }

  /**
   * Puts a choice to the player. Permanents are picked on the battlefield, where it shows which copy wears what.
   * One other answer, such as "None", gets a button. With more of them it takes a list.
   */
  function choiceStep({ title, options, others = [], search }) {
    const s = state();
    const cards = options.filter(o => o.card);
    const onTable = cards.length > 0 && options.length - cards.length < 2 && cards.every(o => getBF(s, o.id));
    return { kind: 'choice', title, options, ...(search && { search }), ...(onTable && { onTable }), ...(others.length && { others: others.map(c => faceOf(c, s)) }) };
  }

  /** One automatic step. Returns what the player is being asked, or null if the duel can go on. */
  function step() {
    const s = state();
    if (s.over) return { kind: 'over' };
    if (mulliganOpen) return { kind: 'mulligan' };
    if (!s.p.channelActive && s.p.multichannel === undefined) channeled = false;
    if (!passingTurn()) passedIn = null;
    if (asking) return choiceStep(asking);
    if (s.pendingCleanupDiscard?.controller === 'p') {
      return { kind: 'discard', count: s.pendingCleanupDiscard.count, title: s.pendingCleanupDiscard.sourceName ?? '' };
    }
    if (aiChoice()) return null;
    if (s.pendingChoice?.recipients) {
      const { sourceCardId: source, damage, recipients, options } = s.pendingChoice;
      // The usual division kills what it can. Among the player's own creatures nobody would start with that.
      const start = getBF(s, recipients[0].iid).controller === 'o' ? options[0].shares : null;
      return { kind: 'damage', source, damage, recipients, start };
    }
    const choice = playerChoice();
    if (choice?.options) return choiceStep(choice);
    if (choice) { choice.answer(); return null; }
    if (paying) {
      const { name, cost, xVal, except, done } = paying;
      if (planPayment(forSpell(purse, paying.spell), cost, xVal, except)?.length === 0) { paying = null; done(); return null; }
      const shown = cost.replace('X', '') + (xVal || '');
      return { kind: 'pay', title: `Tap mana for ${name}: ${shown.replace(/[{}]/g, '')}`, playable: playable().filter(o => o.kind === 'mana'), ...tapping() };
    }
    const blocked = Object.keys(s).find(key => key.startsWith('pending') && !DELAYED.has(key) && !Array.isArray(s[key]) && s[key]);
    if (blocked) throw new Error(`This duel needs a choice that isn't supported yet: ${blocked}.`);

    if (holding && s.priorityWindow && s.stack.length) return { kind: 'reply', playable: playable(), ...tapping(), ...(round ? { round } : { held: true }) };
    if (s.priorityWindow) {
      // The AI always speaks first. Anything it does reopens the window. It
      // answers the player. For a spell of its own it can only change the numbers
      // in it: an answer to its own abilities would repeat them forever.
      if (s.priorityPasser !== 'o') {
        const top = s.stack[s.stack.length - 1];
        if (((top ? top.caster : s.active) === 'p' || (top && !top.isAbility)) && aiActs()) {
          if (!asking && !state().priorityWindow) openWindow();
          return null;
        }
        apply({ type: 'PASS_PRIORITY', who: 'o' });
        return null;
      }
      const angel = angelAsks();
      if (angel) { angel(); return null; }
      const again = round && s.stack.length > 0 && canAdd() && !passingTurn();
      if (!passed && (again || worthReply())) {
        const blocksNext = !s.stack.length && s.active === 'o' && s.phase === PHASE.COMBAT_AFTER_ATTACKERS && Object.keys(blocks()).length > 0;
        return { kind: 'reply', playable: playable(), ...tapping(), ...(blocksNext && { blocksNext }), ...(again && { round }), ...((s.active === 'o' || endingTurn()) && { canPassTurn: true }) };
      }
      closeWindow();
      return null;
    }
    // Mana taken without casting anything can leave a trigger waiting. Opening the window puts it on the stack.
    if (s.stack.length || (s.triggerQueue.length && !banding)) {
      openWindow();
      // A castle or dungeon of silence lets nobody answer.
      if (!state().priorityWindow) apply({ type: 'RESOLVE_STACK' });
      // On their own turn the player is the first to get priority.
      else if (round && s.active === 'p' && canAdd() && !passingTurn()) holding = true;
      return null;
    }
    if (banding) return { kind: 'band', ...bandable() };
    if (s.active === 'p') {
      if (SORCERY_SPEED_PHASES.includes(s.phase) && !endingTurn()) {
        return { kind: 'main', playable: playable(), ...tapping(), canAttack: s.phase === PHASE.MAIN_1 && (attackers().length > 0 || couldJoin()) };
      }
      if (s.phase === PHASE.COMBAT_ATTACKERS && !endingTurn() && attackers().length) {
        return { kind: 'attack', attackers: attackers(), ...mostAttackers(), ...notAlone(attackers()) };
      }
      if (s.phase === PHASE.COMBAT_BLOCKERS && underInvasion(s) && Object.keys(blocks()).length) return { kind: 'block', blocks: blocks() };
      if (s.phase === PHASE.COMBAT_BLOCKERS) aiActs();
      leavePhase();
      return null;
    }
    if (s.phase === PHASE.COMBAT_BLOCKERS && underInvasion(s)) {
      for (const act of invasionBlocks(s)) apply(act);
    } else if (s.phase === PHASE.COMBAT_BLOCKERS) {
      const possible = blocks();
      const several = Object.fromEntries(Object.keys(possible).map(iid => [iid, Math.min(possible[iid].length, mostBlocks(getBF(s, iid), s))]).filter(([, n]) => n > 1));
      if (Object.keys(possible).length) return { kind: 'block', blocks: possible, ...(Object.keys(several).length && { several }), ...most(), ...notAlone(Object.keys(possible)) };
    } else if (aiActs() && (asking || state().stack.length)) {
      return null;
    }
    leavePhase();
    return null;
  }

  // -- Playing something ------------------------------------------------------------

  const CANCEL = { id: 'cancel', label: 'Cancel' };

  /** Attacks with these creatures. First the player picks the lands that Exalted Dragon or Leviathan costs, if there is a choice. */
  function sendOut(iids, paid) {
    const s = state();
    for (const c of iids.map(iid => getBF(s, iid)).filter(a => a.attackCostSacLands)) {
      const { count, subtype } = c.attackCostSacLands;
      const given = paid[c.iid] ?? [];
      if (given.length === count) continue;
      const taken = Object.values(paid).flat();
      const lands = s.p.bf.filter(l => (subtype ? isLandOf(l, subtype) : isLand(l)) && !taken.includes(l.iid));
      // Too few are left for another one: it stays home.
      if (lands.length < count - given.length) return sendOut(iids.filter(iid => iid !== c.iid), { ...paid, [c.iid]: [] });
      if (lands.length === count - given.length) return sendOut(iids, { ...paid, [c.iid]: [...given, ...lands.map(l => l.iid)] });
      return ask(`${c.name}: choose a land to sacrifice`, [...lands.map(cardOption), CANCEL], id => { if (id !== 'cancel') sendOut(iids, { ...paid, [c.iid]: [...given, id] }); });
    }
    for (const iid of iids) apply({ type: 'DECLARE_ATTACKER', iid, ...(paid[iid] && { lands: paid[iid] }) });
    banding = bandable() !== null;
    if (!banding) apply({ type: 'ADVANCE_PHASE' });
  }

  /** What Buyback asks for, in words. */
  function buybackPrice({ buyback }) {
    const { life, random, land, cards } = buyback;
    return [life && `pay ${life} life`, random && 'discard a card at random', land && 'sacrifice a land', cards && 'discard two cards'].filter(Boolean).join(', ')
      || `pay ${buybackMana({ buyback }, state()).replace(/\d+|[WUBRG]/g, '{$&}') || '{0}'}`;
  }

  /** Hosts name what is on the stack by its card. DuelCore wants the stack item, unless it is the permanent that is meant. */
  function aimedAt(target, use, ability, thing) {
    const s = state();
    if (getBF(s, target) && !aimsAtStack(use, ability, thing)) return target;
    return s.stack.findLast(i => i.card.iid === target)?.id ?? target;
  }

  /** Asks whatever else this ability needs to know, and then uses it. */
  function activate(use, target, x, known = {}) {
    const { card, self, abilityId, effect, xMana } = use;
    let { cost } = use;
    const pick = (title, choices, answer) => ask(title, [...choices, CANCEL], id => { if (id !== 'cancel') activate(use, target, x, { ...known, ...answer(id) }); });
    const priced = iid => applyCostTax(use.costWith[iid], card, state(), true);
    const lost = sacrificesFor(card, state(), target, use)?.filter(c => !use.costWith || affords(priced(c.iid), 0, card.iid));
    const giveUp = /^(card|creatureCard|landCard)/.test(use.price) ? 'discard' : /^untapped/.test(use.price) ? 'tap' : use.price === 'creatureCounter' ? 'remove a +1/+1 counter from' : /^(exile|graveyard)/.test(use.price) ? 'exile' : 'sacrifice';
    if (lost && !known.sacIid) return pick(use.price === 'cardOnTop' ? `${card.name}: choose a card to put on top of your library` : `${card.name}: choose ${['discard', 'exile'].includes(giveUp) ? 'a card' : aKind(lost)} to ${giveUp}`, lost.map(cardOption), sacIid => ({ sacIid }));
    if (['twoCreatures', 'untappedCreatures'].includes(use.price) && !known.sacIid2) return pick(`${card.name}: now choose another one`, lost.filter(c => c.iid !== known.sacIid).map(cardOption), sacIid2 => ({ sacIid2 }));
    if (use.costWith) cost = priced(known.sacIid);
    if (use.costAt) cost = applyCostTax(use.costAt[target], card, state(), true);
    const act = abilityId === 'second' ? card.secondAbility : card.activated;
    if (effect === 'paidMana' && act.mana === 'any' && !known.chosenColor) {
      const kinds = [...Object.keys(COLOR_NAMES), ...(act.orColorless ? ['C'] : [])];
      return pick('Choose a color for the mana', kinds.map(id => option(id, symbols(id))), chosenColor => ({ chosenColor }));
    }
    if (effect === 'twoMana' && !known.chosenColor) {
      return pick(`${card.name}: choose the mana to add`, ['BB', 'BR', 'RR'].map(id => option(id, symbols(id))), chosenColor => ({ chosenColor }));
    }
    if (use.makes?.of && !known.chosenColor) {
      const { n, of, same } = use.makes;
      const { soFar = '' } = known;
      return pick(same ? `${card.name}: choose a color for the ${n} mana` : `${card.name}: choose a color of mana (${soFar.length + 1} of ${n})`, [...of].map(id => option(id, symbols(same ? id.repeat(n) : id))),
        id => (same || soFar.length + 1 === n ? { chosenColor: same ? id : soFar + id } : { soFar: soFar + id }));
    }
    if (effect === 'batteryMana' && card.counters?.CHARGE > 0 && !known.xVal) {
      const amounts = Array.from({ length: card.counters.CHARGE + 1 }, (_, n) => option(String(n + 1), card.batteryColor.repeat(n + 1)));
      return pick(`${card.name}: choose how much mana`, amounts, n => ({ xVal: Number(n) }));
    }
    if (effect === 'maskCreature') {
      if (!known.handIid) return pick(`${card.name}: choose a creature to cast face down`, maskable().map(cardOption), handIid => ({ handIid }));
      cost = maskCost(state().p.hand.find(c => c.iid === known.handIid));
    }
    if (use.maxX && !x) {
      const amounts = Array.from({ length: use.maxX }, (_, n) => option(String(n + 1), String(n + 1)));
      return ask(`${card.name}: choose a value for X`, [...amounts, CANCEL], n => { if (n !== 'cancel') activate(use, target, Number(n), known); });
    }
    if (effect === 'swapPowers' && !known.tgt2) {
      return pick(`${card.name}: choose a creature to switch powers with`, use.targets.filter(iid => iid !== target).map(targetOption), tgt2 => ({ tgt2 }));
    }
    if (effect === 'returnTwo' && !known.tgt2) {
      return pick(`${card.name}: choose another one to return`, use.targets.filter(iid => iid !== target).map(targetOption), tgt2 => ({ tgt2 }));
    }
    if (effect === 'reflectSpell') x = mirrorOf(target);
    if (effect === 'swordOfTheAges' && !known.enough) {
      const { sacIids = [] } = known;
      const left = state().p.bf.filter(c => isCre(c) && !sacIids.includes(c.iid));
      const power = sacIids.reduce((sum, iid) => sum + getPow(getBF(state(), iid), state()), 0);
      if (left.length) {
        return pick(`${card.name}: choose a creature to sacrifice (${power} damage so far)`, [...left.map(cardOption), ...(sacIids.length ? [option('done', 'Done')] : [])],
          id => (id === 'done' ? { enough: true } : { sacIids: [...sacIids, id] }));
      }
    }
    const { enough: _, soFar: __, ...paid } = known;
    const go = () => {
      const used = effect === 'addMana'
        ? apply({ type: 'TAP_ART_MANA', who: 'p', iid: card.iid })
        : apply({
          type: 'ACTIVATE_ABILITY', who: 'p', iid: card.iid, tgt: self ? card.iid : aimedAt(target, effect, true, use),
          ...(abilityId && { abilityId }), ...((x || effect === 'reflectSpell') && { xVal: x }), ...paid,
        });
      if (!used && !state().over) throw new Error(`The rules engine refused ${card.name}.`);
    };
    if (use.mana) { pay(...withX(cost, x, xMana), card.iid); go(); }
    else payThen(card.name, ...withX(cost, x, xMana), card.iid, go);
  }

  /** What these permanents all are, for a prompt. */
  const aKind = cards => (cards.every(isCre) ? 'a creature' : cards.every(isLand) ? 'a land' : cards.every(isArt) ? 'an artifact' : 'a permanent');

  /** Asks whatever else this spell needs to know, one question at a time, and then casts it. */
  function prepareSpell(card, target, x, known = {}) {
    forSpell(() => askSpell(card, target, x, known));
  }
  function askSpell(card, target, x, known) {
    const again = more => prepareSpell(card, target, x, { ...known, ...more });
    const pick = (title, choices, answer) => ask(title, [...choices, CANCEL], id => { if (id !== 'cancel') again(answer(id)); });
    const boughtCost = card.buyback && spellCost({ ...card, cost: withBuyback(card, state()) });
    // Dream Halls. The mana cost goes, but not a buyback cost.
    const cost = known.halls ? spellCost({ ...card, cost: known.buyback ? withBuyback({ ...card, cost: '0' }, state()) : '0' })
      : known.buyback ? boughtCost : spellCost(card, known.kicked ?? '');
    if (X_IS_MANA_VALUE.has(card.id)) x = manaValue(target);
    x = known.halls ? 0 : fixedXOf(card, state(), 'p') ?? x;

    const inHalls = known.halls === undefined ? hallsCards(state(), 'p', card) : [];
    if (inHalls.length) {
      const inFull = affords(...spellWithX(card, cost, hasX(card) ? xToPay(card, state(), x) : 0));
      return pick(`${card.name}: you may discard a card instead of paying its mana cost`, [...(inFull ? [option('pay', 'Pay the mana cost')] : []), ...inHalls.map(cardOption)], id => ({ halls: id === 'pay' ? null : id }));
    }

    if (card.additionalCost?.type in DISCARDS_FOR_X) {
      const { discards = [] } = known;
      const left = EXTRA_COSTS[card.additionalCost.type](state()).filter(c => !discards.includes(c.iid));
      if (discards.length < x) return pick(`${card.name}: choose a ${card.additionalCost.type === 'discardLandsX' ? 'land' : 'creature'} card to discard${x > 1 ? ` (${x - discards.length} to go)` : ''}`, left.map(cardOption), iid => ({ discards: [...discards, iid] }));
    } else if (card.additionalCost?.type === 'discardCardsX') {
      const { discards = [] } = known;
      const left = state().p.hand.filter(c => c.iid !== card.iid && !discards.includes(c.iid));
      if (discards.length < x) return pick(`${card.name}: choose a card to discard${x > 1 ? ` (${x - discards.length} to go)` : ''}`, left.map(cardOption), iid => ({ discards: [...discards, iid] }));
    } else if (card.additionalCost && !['discardRandom', 'payLifeX'].includes(card.additionalCost.type) && !known.additionalCostIid) {
      const fits = EXTRA_COSTS[card.additionalCost.type](state());
      return pick(card.additionalCost.type === 'exileCreature' ? `${card.name}: choose a creature card to exile from your graveyard` : `${card.name}: choose a ${card.additionalCost.type === 'sacrificeLand' ? 'land' : card.additionalCost.type === 'sacrificeArtifact' ? 'artifact' : 'creature'} to sacrifice`, fits.map(cardOption), additionalCostIid => ({ additionalCostIid }));
    }
    if (card.buyback && known.buyback === undefined) {
      const { life = 0, random = 0, land = 0, cards = 0 } = card.buyback;
      const able = state().p.life > life && state().p.hand.length > random + cards && state().p.bf.filter(isLand).length >= land
        && affords(...spellWithX(card, boughtCost, hasX(card) ? xToPay(card, state(), x) : 0));
      if (!able) return again({ buyback: null });
      return pick(`${card.name}: you may pay the buyback cost`,
        [option('pay', `With buyback: ${buybackPrice(card)}`), option('no', 'Without buyback')], id => ({ buyback: id === 'pay' ? [] : null }));
    }
    if (known.buyback && known.buyback.length < (card.buyback.land ?? 0) + (card.buyback.cards ?? 0)) {
      const from = card.buyback.land ? state().p.bf.filter(isLand) : state().p.hand.filter(c => c.iid !== card.iid && !known.buyback.includes(c.iid));
      return pick(`${card.name}: ${card.buyback.land ? 'choose a land to sacrifice' : known.buyback.length ? 'choose another card to discard' : 'choose a card to discard'}`,
        from.map(cardOption), iid => ({ buyback: [...known.buyback, iid] }));
    }
    if (card.effect === 'colorLace' && !card.laceColor && !known.toColor) {
      return pick(`${card.name}: choose a color`, Object.entries(COLOR_NAMES).map(([id, label]) => option(id, label)), toColor => ({ toColor }));
    }
    if (card.effect === 'textSwapLandtype') {
      const name = kw => KEYWORDS[kw].name;
      const walks = landwalksOf(getBF(state(), target));
      if (!known.fromKw && walks.length === 1) return again({ fromKw: walks[0] });
      if (!known.fromKw) return pick('Choose a word to change', walks.map(kw => option(kw, name(kw))), fromKw => ({ fromKw }));
      if (!known.toKw) return pick(`${name(known.fromKw)} becomes`, otherLandwalks(known.fromKw).map(kw => option(kw, name(kw))), toKw => ({ toKw }));
    }
    if (card.effect === 'textSwapColor') {
      const words = colorWordsOf(getBF(state(), target));
      const { fromColor } = known;
      if (!fromColor && words.length === 1) return again({ fromColor: words[0] });
      if (!fromColor) return pick('Choose a color word to change', words.map(c => option(c, COLOR_NAMES[c])), id => ({ fromColor: id }));
      const others = Object.keys(COLOR_NAMES).filter(c => c !== fromColor);
      if (!known.toColor) return pick(`${COLOR_NAMES[fromColor]} becomes`, others.map(c => option(c, COLOR_NAMES[c])), id => ({ toColor: id }));
    }
    if (card.effect === 'colorHack') {
      const aim = getBF(state(), target) ?? state().stack.find(i => i.card.iid === target)?.card;
      const places = hackPlaces(aim, card.textChange);
      const place = places.length === 1 ? places[0] : places.find(p => p.id === known.place);
      if (!place) return pick(`${card.name}: choose what to change on ${aim.name}`, places.map(p => option(p.id, p.label)), id => ({ place: id }));
      // A sign or a number can only become one thing.
      if (!known.hack && place.kind === 'number') return again({ hack: { place: place.id, to: place.to } });
      const name = to => (place.kind === 'land' ? to : place.kind === 'color' ? COLOR_NAMES[to] : `{${to}}`);
      if (!known.hack) return pick(`${place.label} becomes`, hackChoices(place).map(to => option(to, name(to))), to => ({ hack: { place: place.id, to } }));
    }
    if (card.effect === 'magicMarker' && !known.mark) {
      const marks = Object.entries(getBF(state(), target).counters).filter(([, n]) => n > 0).flatMap(([kind, n]) => [-2, -1, 1, 2].filter(by => n >= -by)
        .map(by => ({ id: `${kind}${by}`, mark: { kind, by }, label: `${by < 0 ? 'Remove' : 'Add'} ${Math.abs(by)} ${counterName(kind)} counter${Math.abs(by) > 1 ? 's' : ''}` })));
      return pick(`${card.name} on ${getBF(state(), target).name}`, marks.map(m => option(m.id, m.label)), id => ({ mark: marks.find(m => m.id === id).mark }));
    }
    if (card.multikicker && known.kicked === undefined) {
      let most = 0;
      while (most < 20 && affords(spellCost(card, card.multikicker.repeat(most + 1)))) most++;
      if (!most) return again({ kicked: null });
      return pick(`${card.name}: choose how many times to pay the kicker cost`, Array.from({ length: most + 1 }, (_, n) => option(String(n), n ? `${n}` : 'No kicker')), id => ({ kicked: card.multikicker.repeat(Number(id)) || null }));
    }
    if (card.ways && known.kicked === undefined) {
      const able = card.ways.filter(w => affords(spellCost(card, w.kick)) && spellTargets(card, state()).length >= w.burns.length);
      if (able.length === 1) return again({ kicked: able[0].kick ?? null });
      return pick(`${card.name}: you may pay an additional cost`, able.map(w => option(w.kick ?? 'plain', w.label)), id => ({ kicked: id === 'plain' ? null : id }));
    }
    if (card.effect === 'burnEach') {
      const aimed = [target, ...(known.moreTgts ?? [])];
      const next = burnsOf(card, x, known.kicked)[aimed.length];
      if (next !== undefined) {
        const others = spellTargets(card, state()).filter(id => !aimed.includes(id));
        return pick(`${card.name}: choose another target for ${next} damage`, others.map(targetOption), id => ({ moreTgts: [...(known.moreTgts ?? []), id] }));
      }
    }
    if (card.effect === 'alterLand' && !known.hack) {
      const types = basicTypesOf(getBF(state(), target));
      if (types.length === 1) return again({ hack: { from: types[0] } });
      return pick(`${card.name}: choose a land type to change`, types.map(type => option(type, type)), from => ({ hack: { from } }));
    }
    // Rolling Thunder: how much damage each target gets, until all of it is divided.
    // Elven Rite shares out two counters the same way.
    if (card.dividesX || card.divides) {
      const { given = [], next = target } = known;
      const left = (card.divides ?? x) - given.length;
      const [one, many] = card.divides ? ['counter', 'counters'] : ['damage', 'damage'];
      const others = spellTargets(card, state()).filter(id => id !== next && !given.includes(id));
      if (next && (left === 1 || !others.length)) return again({ given: [...given, ...Array(left).fill(next)], next: null });
      if (next) {
        return pick(`${card.name}: choose how ${card.divides ? 'many counters go on' : 'much damage is dealt to'} ${targetOption(next).label}`, Array.from({ length: left }, (_, i) => option(String(i + 1), `${i + 1} ${i ? many : one}`)),
          n => ({ given: [...given, ...Array(Number(n)).fill(next)], next: null }));
      }
      if (left) return pick(`${card.name}: choose another target (${left} ${left > 1 ? many : one} to go)`, others.map(targetOption), id => ({ next: id }));
      const { given: _, next: __, ...rest } = known;
      return cast(card, target, x, cost, { ...rest, moreTgts: given.slice(1) });
    }
    if (card.moreTargets) {
      const aimed = [target, ...(known.moreTgts ?? [])];
      const upTo = card.moreTargets - aimed.length; // Reckless Spite has two, Tidal Surge up to three.
      const left = card.moreTargets === 'X' ? x - aimed.length : upTo >= 0 ? upTo : Infinity;
      const others = spellTargets(card, state()).filter(id => !aimed.includes(id) && id !== known.additionalCostIid && (!card.samePlayer || getBF(state(), id).controller === getBF(state(), target).controller) && (!known.hack || basicTypesOf(getBF(state(), id)).includes(known.hack.from)));
      if (left > 0 && !others.length && left < Infinity) x = aimed.length; // Fewer lands of this type than of another.
      const kind = { alterLand: 'land', destroyThenSacrifice: 'enchantment' }[card.effect] ?? (/^ownBuried/.test(card.aim) ? 'creature card' : card.aim === 'land' ? 'land' : 'creature');
      if (left > 0 && others.length && !known.enough) {
        const done = left === Infinity || (upTo >= 0 && !card.exactTargets) ? [option('done', 'Done')] : [];
        return pick(`${card.name}: ${card.asks?.[aimed.length] ?? `choose another target ${kind}${left === Infinity ? '' : ` (${left} to go)`}`}`, [...done, ...others.map(targetOption)],
          id => (id === 'done' ? { enough: true } : { moreTgts: [...(known.moreTgts ?? []), id] }));
      }
    }
    if (card.effect === 'alterLand' && !known.hack.to) {
      const { from } = known.hack;
      return pick(`${from} becomes`, BASIC_TYPES.filter(type => type !== from).map(type => option(type, type)), to => ({ hack: { from, to } }));
    }
    if (TWO_TARGETS.has(card.effect) && !known.tgt2) {
      const title = { semaphore: 'choose another target permanent', fusion: 'choose another target creature of the same player' }[card.effect];
      const others = spellTargets(card, state()).filter(id => id !== target && (card.effect !== 'fusion' || getBF(state(), id).controller === getBF(state(), target).controller));
      return pick(title ? `${card.name}: ${title}` : `${card.name}: choose another ${card.effect === 'ashesToAshes' ? 'creature' : 'artifact'} to exile`, (card.effect === 'semaphore' ? signalsWith(target, others, cost) : others).map(targetOption), tgt2 => ({ tgt2 }));
    }
    cast(card, target, x, cost, known);
  }

  function cast(card, target, x, cost, { enough: _, place: __, ...extra }) {
    const tgt = aimedAt(target, card.effect, false, card);
    const [full, rest] = spellWithX(card, cost, xToPay(card, state(), x));
    payThen(card.name, full, rest, card.effect === 'semaphore' ? [target, extra.tgt2] : null, () => {
      apply({ type: 'CAST_SPELL', who: 'p', iid: card.iid, tgt, ...((hasX(card) || card.additionalCost?.type === 'payLifeX') && { xVal: x }), ...extra });
      // Paying can kill, with Manabarbs in play.
      if (!state().stack.some(i => i.card.iid === card.iid) && !state().over) throw new Error(`The rules engine refused ${card.name}.`);
    });
  }

  /** A card with cycling: the player picks what to do with it, and then what it is aimed at. */
  function playOrCycle({ card, cost, played }) {
    const cycle = () => payThen(card.name, cost, 0, null, () => { apply({ type: 'CYCLE', who: 'p', iid: card.iid }); });
    const choose = (id, target) => {
      if (id === 'cycle') cycle();
      else if (id !== 'play') return;
      else if (played.kind === 'land') apply({ type: 'PLAY_LAND', who: 'p', iid: card.iid });
      else if (played.targets && target === undefined) {
        ask(`${card.name}: choose a target`, [...played.targets.map(targetOption), CANCEL], t => { if (t !== 'cancel') choose('play', t); });
      } else prepareSpell(played.uses[0].card, target ?? null, 0);
    };
    ask(`${card.name}: choose one`, [
      ...(played ? [option('play', played.kind === 'land' ? 'Play the land' : 'Cast it')] : []),
      option('cycle', `Cycle {${cost}}: draw a card`), CANCEL,
    ], id => choose(id));
  }

  const ACTIONS = {
    keep() { mulliganOpen = false; },
    mulligan() {
      apply({ type: 'MULLIGAN', who: 'p' });
      mulliganOpen = state().p.hand.length > 0;
    },
    play({ iid, target = null, x = 0, manual = false, hold = false }) {
      manualMana = manual;
      holding = hold;
      const chosen = options().find(o => o.iid === iid);
      if (!chosen) throw new Error("You can't play that right now.");
      if (chosen.kind === 'land') {
        if (!apply({ type: 'PLAY_LAND', who: 'p', iid })) throw new Error('The rules engine refused the land.');
        return;
      }
      if (chosen.cycle) { playOrCycle(chosen.cycle); return; }
      if (chosen.targets && !chosen.targets.includes(target)) throw new Error('That target is not legal.');
      if (chosen.maxX != null && !(x >= 1 && x <= chosen.maxX)) throw new Error(`X must be from 1 to ${chosen.maxX}.`);
      const uses = chosen.uses.filter(use => !use.targets || use.targets.includes(target));
      const go = chosen.kind === 'spell'
        ? () => prepareSpell(uses[0].card, target, x)
        : use => activate(use, target, chosen.maxX == null ? 0 : x);
      if (uses.length === 1) go(uses[0]);
      else ask(`${uses[0].card.name}: choose one`, [...uses.map((use, i) => option(String(i), use.label)), CANCEL], i => { if (uses[i]) go(uses[i]); });
    },
    /** Taps a land for mana without playing anything. */
    tap({ iid }) {
      const source = handSources().find(s => s.iid === iid);
      if (!source) throw new Error("That can't be tapped for mana.");
      const manas = [...new Set(source.yields.map(y => (source.mixes ? y.slice(0, 2).join('') : y[0])))];
      if (manas.length === 1) { tapByHand(source, manas[0]); return; }
      ask(`${getBF(state(), iid).name}: choose the mana to add`, [...manas.map(mana => option(mana, symbols(mana))), CANCEL],
        mana => { if (mana !== 'cancel') tapByHand(source, mana); });
    },
    /** Takes back what was tapped by hand. */
    untap() {
      if (!canUntap()) throw new Error("There is nothing to untap.");
      apply({ type: 'UNDO_MANA_TAPS' });
    },
    /** Never mind what was to be paid for. */
    cancel() {
      paying = null;
      if (canUntap()) apply({ type: 'UNDO_MANA_TAPS' });
    },
    choose({ id }) {
      const question = asking ?? playerChoice();
      if (!question.options.some(o => o.id === id)) throw new Error("That isn't one of the choices.");
      asking = null;
      question.answer(id);
    },
    toCombat() {
      // Stops early for a trigger, or if unspent mana burns the player out on the way.
      const arrived = () => state().phase === PHASE.COMBAT_ATTACKERS || (state().phase === PHASE.COMBAT_BEGIN && worthReply());
      while (!arrived() && !state().stack.length && apply({ type: 'ADVANCE_PHASE' }));
    },
    attack({ iids }) {
      const able = attackers();
      if (iids.some(iid => !able.includes(iid))) throw new Error("That creature can't attack.");
      if (loneOf(state(), iids)) throw new Error("That creature can't attack alone.");
      if (iids.length > fightersAllowed(state())) throw new Error('No more than two creatures can attack.');
      if (paidAttackers(state(), iids.map(iid => getBF(state(), iid))).length < iids.length) throw new Error("You can't pay for that many attackers.");
      sendOut(iids, {});
    },
    /** One band at a time. An empty list means the player wants no more of them. */
    band({ iids }) {
      if (iids.length) {
        const { attackers: free, banding: able, groups = [] } = bandable();
        const alike = groups.some(g => iids.every(iid => g.all.includes(iid)) && iids.some(iid => g.able.includes(iid)));
        if (iids.length < 2 || iids.some(iid => !free.includes(iid)) || (!alike && iids.filter(iid => !able.includes(iid)).length > 1)) {
          throw new Error('A band is two or more attackers, and only one of them may lack banding.');
        }
        if (!apply({ type: 'FORM_BAND', iids })) throw new Error('The rules engine refused the band.');
      }
      banding = iids.length > 0 && bandable() !== null;
      if (!banding) apply({ type: 'ADVANCE_PHASE' });
    },
    block({ blocks: chosen }) {
      const able = blocks();
      if (loneOf(state(), Object.keys(chosen))) throw new Error("That creature can't block alone.");
      if (Object.keys(chosen).length > fightersAllowed(state())) throw new Error('No more than two creatures can block.');
      for (const [blId, attIds] of Object.entries(chosen).map(([iid, at]) => [iid, [at].flat()])) {
        if (!attIds.every(attId => able[blId]?.includes(attId))) throw new Error("That creature can't block it.");
        if (attIds.length > mostBlocks(getBF(state(), blId), state()) || new Set(attIds).size < attIds.length) throw new Error("That creature can't block that many.");
        for (const attId of attIds) apply({ type: 'DECLARE_BLOCKER', blId, attId });
      }
      apply({ type: 'ADVANCE_PHASE' });
    },
    /** How much combat damage each creature takes, by iid. */
    divide({ shares }) {
      if (!apply({ type: 'RESOLVE_CHOICE', shares })) throw new Error('All of the damage has to be divided, and only among these creatures.');
    },
    discard({ iids }) { apply({ type: 'RESOLVE_CLEANUP_DISCARD', iids }); },
    // Passing while holding hands over to the opponent. Nothing resolves yet.
    pass() {
      round = false;
      if (holding) { holding = false; passed = true; } else closeWindow();
    },
    /** No more priority until the player's next turn. */
    passTurn() {
      passedIn = state().turn;
      ACTIONS.pass();
    },
    endTurn() { endedTurn = state().turn; leavePhase(); },
  };

  // Which actions answer which question.
  const ANSWERS = {
    mulligan: ['keep', 'mulligan'],
    main: ['play', 'tap', 'untap', 'toCombat', 'endTurn'],
    attack: ['attack'],
    band: ['band'],
    damage: ['divide'],
    block: ['block'],
    reply: ['play', 'tap', 'untap', 'pass', 'passTurn'],
    pay: ['play', 'tap', 'cancel'],
    discard: ['discard'],
    choice: ['choose'],
    over: [],
  };

  /** The cards the player owns, by iid. DuelCore only knows who controls a card. */
  let owned = new Set();

  /** What the duel is waiting for, without moving it on. Only valid once next() has said it is waiting. */
  let waiting = null;

  return {
    begin(setupJson) {
      host.start(setupJson);
      const deck = [...state().p.lib, ...state().p.hand, ...stakeOf(state(), 'p')];
      const unsupported = unsupportedCards(deck, state().anteEnabled);
      owned = new Set(deck.map(c => c.iid));
      if (unsupported.length) throw new Error(`This deck has cards that aren't supported yet: ${unsupported.join(', ')}.`);
      events = [];
      endedTurn = null;
      banding = false;
      asking = null;
      paying = null;
      untappable = false;
      channeled = false;
      everyStep = false;
      passedIn = null;
      riverSides = {};
      riverPiles = {};
      angelsAsked = new Set();
      gaveUp = false;
      cards = new Map();
      // Nobody would trade in a hand they put together themselves.
      mulliganOpen = !JSON.parse(setupJson).hand;
      waiting = null;
      // The AI decides on its opening hand now, while DuelCore still allows it.
      const redraw = aiDecide(state()).some(a => a.type === 'MULLIGAN');
      host.apply({ type: redraw ? 'MULLIGAN' : 'MULLIGAN_KEEP', who: 'o' });
      remember();
      const stakes = ['p', 'o'].flatMap(who => stakeOf(state(), who).map(card => ({ type: 'ante', who, card })));
      return result(null, [...duelLog(stakes, cards), turnHeading(state().turn, state().active)]);
    },

    /** Plays on until something happens worth showing, or the player has to choose. */
    next() {
      if (gaveUp) return result({ kind: 'over' });
      for (let i = 0; i < MAX_STEPS; i++) {
        waiting = step();
        if (waiting || events.length) return result(waiting);
      }
      throw new Error(`The duel stopped moving in ${state().phase}.`);
    },

    act(actionJson) {
      const { type, everyStep: each, ...choice } = JSON.parse(actionJson);
      // The setting for auto-pass, as it is now.
      if (each !== undefined) everyStep = each === true;
      // The one thing a player may do at any time.
      if (type === 'forfeit') {
        if (gaveUp || state().over) throw new Error('This duel is over.');
        gaveUp = true;
        waiting = null;
        events.push({ type: 'over', winner: 'o' });
        return result({ kind: 'over' }, [{ who: 'p', text: 'You concede.' }]);
      }
      if (gaveUp) throw new Error('This duel is over.');
      // "Stop passing": priority comes back as usual from here on.
      if (type === 'keepPriority') {
        endedTurn = passedIn = null;
        return result(null);
      }
      if (!waiting || !ANSWERS[waiting.kind].includes(type)) throw new Error(`Nothing is asking for ${type}.`);
      ACTIONS[type](choice);
      waiting = null;
      return result(null);
    },
  };
}

/** Attackers are declared one at a time but should step forward together. */
function mergeAttacks(list) {
  const merged = [];
  for (const event of list) {
    const last = merged[merged.length - 1];
    if (last && event.type === last.type && ['attack', 'tap'].includes(event.type)) last.iids.push(...event.iids);
    else if (last && event.type === 'block' && last.type === 'block') Object.assign(last.blocks, event.blocks);
    else merged.push(event.iids ? { ...event, iids: [...event.iids] } : event);
  }
  return merged;
}
