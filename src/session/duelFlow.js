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

import {
  aiDecide, buildTapActions, chooseBandingDamageOrder, chooseGYCardReturn, chooseLegendRuleKeep,
} from '../engine/AI.js';
import {
  applyCostTax, canBlockDuel, canPay, getBF, hasKw, isCre, isInst, isLand,
} from '../engine/DuelCore.js';
import { PHASE, SORCERY_SPEED_PHASES } from '../engine/phases.js';
import { KEYWORDS } from '../data/keywords.js';
import { abilityOf, spellTargets, unsupportedCards, usefulAtEnd, waitsForBlocks } from './cardSupport.js';
import { duelEvents, duelView, faceOf } from './duelView.js';
import { planPayment, tapActions } from './mana.js';

// Phases with a stop for replies when nothing is on the stack.
// Tapping something down in the opponent's upkeep is what Icy Manipulator is for.
const REPLY_PHASES = new Set([PHASE.UPKEEP, PHASE.COMBAT_AFTER_ATTACKERS, PHASE.COMBAT_AFTER_BLOCKERS, PHASE.END]);
const DECLARE_PHASES = new Set([PHASE.COMBAT_ATTACKERS, PHASE.COMBAT_BLOCKERS, PHASE.COMBAT_DAMAGE]);
const MAX_STEPS = 200;

const hasX = card => /X/.test(card.cost ?? '');

const COLOR_NAMES = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };

/**
 * What the engine asks during the player's upkeep, by its handlerKey: the choices as
 * [id, label, card]. With a cost, the first choice is paying it. Without one, `only` says
 * which choices are open. A lone way out is taken without asking.
 */
const UPKEEP = {
  forceOfNatureUpkeep: () => ({
    title: 'Force of Nature wants its due', cost: 'GGGG', options: [['PAY_GGGG'], ['TAKE_DAMAGE', 'Take 8 damage']],
  }),
  payToUntapSelf: ({ cardName, untapCost }) => ({
    title: `Untap ${cardName}?`, cost: untapCost, options: [['PAY'], ['DECLINE', 'Leave it tapped']],
  }),
  primordialOozeUpkeep: ({ payCost }) => ({
    title: 'Primordial Ooze grows', cost: payCost, options: [['PAY'], ['DECLINE', `Tap it and take ${payCost} damage`]],
  }),
  rohgahhUpkeep: () => ({
    title: 'Rohgahh wants his due', cost: 'RRR', options: [['PAY'], ['DECLINE', 'Lose him and his kobolds']],
  }),
  elderSpawnUpkeep: (_, { bf }) => ({
    title: 'Elder Spawn wants an Island',
    options: [['SACRIFICE_ISLAND', 'Sacrifice an Island'], ['DECLINE', 'Sacrifice it and take 6 damage']],
    only: id => id === 'DECLINE' || bf.some(c => isLand(c) && c.subtype?.includes('Island')),
  }),
  serendibDjinnUpkeep: (_, { bf }) => ({
    title: 'Sacrifice a land. An Island costs you 3 life.', options: bf.filter(isLand).map(c => [c.iid, c.name, c]),
  }),
  erosionUpkeep: ({ iid }, { bf }) => ({
    title: `Erosion eats at ${bf.find(c => c.iid === iid)?.name ?? 'your land'}`, cost: '1',
    options: [['PAY_1'], ['PAY_1_LIFE', 'Pay 1 life'], ['DECLINE', 'Lose the land']],
  }),
  curseArtifactUpkeep: ({ iid }, { bf }) => ({
    title: `${bf.find(c => c.iid === iid)?.name ?? 'Your artifact'} is cursed`,
    options: [['SACRIFICE', 'Sacrifice it'], ['DECLINE', 'Take 2 damage']],
  }),
  powerLeakPrompt: () => ({ title: 'Power Leak drains you', cost: '2', options: [['PAY'], ['DECLINE', 'Take 2 damage']] }),
  wormsOfTheEarthUpkeep: (_, { bf }) => ({
    title: 'Be rid of Worms of the Earth?',
    options: [['SAC_LANDS', 'Sacrifice two lands'], ['TAKE_DAMAGE', 'Take 5 damage'], ['DECLINE', 'Leave it']],
    only: id => id !== 'SAC_LANDS' || bf.filter(isLand).length >= 2,
  }),
  gabrielAngelfireUpkeep: () => ({
    title: 'Gabriel Angelfire gains',
    options: [['flying', 'Flying'], ['first_strike', 'First strike'], ['trample', 'Trample'], ['rampage_3', 'Rampage 3']],
  }),
  seasonOfTheWitchUpkeep: (_, { life }) => ({
    title: 'Keep Season of the Witch?', options: [['PAY_LIFE', 'Pay 2 life'], ['DECLINE', 'Sacrifice it']],
    only: id => id === 'DECLINE' || life > 2,
  }),
};

export function createDuelFlow(host) {
  let events = [];
  let endingTurn = false;
  let mulliganOpen = false;
  // The player's attackers are declared, and some could still band together.
  let banding = false;

  const state = () => host.current();

  function apply(action) {
    const before = state();
    const after = host.apply(action);
    // A refused action still writes to the log. That is not the duel moving on.
    const moved = Object.keys(after).some(key => key !== 'log' && after[key] !== before[key]);
    if (moved) events.push(...duelEvents(before, after));
    return moved;
  }

  function result(waiting) {
    const out = JSON.stringify({ events: mergeAttacks(events), view: duelView(state()), waiting });
    events = [];
    return out;
  }

  // -- Paying ------------------------------------------------------------------

  const affords = (cost, xVal = 0, exceptIid = null) => planPayment(state(), cost, xVal, exceptIid) !== null;

  function pay(cost, xVal = 0, exceptIid = null) {
    const sources = planPayment(state(), cost, xVal, exceptIid);
    if (!sources) throw new Error('Not enough mana.');
    for (const action of sources.flatMap(tapActions)) apply(action);
    if (!canPay(state().p.mana, cost, xVal)) throw new Error('Not enough mana.');
  }

  // -- What the player can do ----------------------------------------------------

  function playable() {
    const s = state();
    if (s.over || DECLARE_PHASES.has(s.phase)) return [];
    const sorcerySpeed = s.active === 'p' && SORCERY_SPEED_PHASES.includes(s.phase) && !s.stack.length;
    const landsAllowed = (s.landsPlayed < 1 || s.p.bf.some(c => c.id === 'fastbond'))
      && ![...s.p.bf, ...s.o.bf].some(c => c.id === 'worms_of_the_earth');
    // Xylos allows the player one spell each turn.
    const locked = s.castleMod?.name === 'Tidal Lock' && s.spellsThisTurn >= 1;
    const options = [];
    for (const card of s.p.hand) {
      if (isLand(card)) {
        if (sorcerySpeed && landsAllowed) options.push({ iid: card.iid, kind: 'land' });
        continue;
      }
      if (locked || (!sorcerySpeed && !isInst(card))) continue;
      const cost = applyCostTax(card.cost, card, s);
      let targets = spellTargets(card, s);
      if (targets?.length === 0 || !affords(cost)) continue;
      let maxX = null;
      if (hasX(card)) {
        maxX = 0;
        while (affords(cost, maxX + 1)) maxX++;
        if (maxX < 1) continue;
      }
      if (card.id === 'spell_blast') {
        // X is the target's mana value, so nothing is left to choose.
        targets = targets.filter(iid => s.stack.some(i => i.card.iid === iid && i.card.cmc >= 1 && i.card.cmc <= maxX));
        if (!targets.length) continue;
        maxX = null;
      }
      options.push({ iid: card.iid, kind: 'spell', targets, maxX });
    }
    for (const card of s.p.bf) {
      const ability = abilityOf(card, s, sorcerySpeed);
      if (!ability) continue;
      const cost = applyCostTax(ability.cost, card, s, true);
      let maxX = null;
      if (ability.mostX != null) {
        maxX = 0;
        while (maxX < ability.mostX && affords(cost, maxX + 1, card.iid)) maxX++;
        if (maxX < 1) continue;
      }
      if (affords(cost, 0, card.iid)) {
        options.push({ iid: card.iid, kind: ability.mana ? 'mana' : 'ability', targets: ability.targets, ...(maxX && { maxX }) });
      }
    }
    return options;
  }

  const attackers = () => state().p.bf
    .filter(c => isCre(c) && !c.tapped && !hasKw(c, KEYWORDS.DEFENDER.id, state())
      && (!c.summoningSick || hasKw(c, KEYWORDS.HASTE.id, state())))
    .map(c => c.iid);

  /** Attackers that could still form a band, as { attackers, banding }, or null if none can. */
  function bandable() {
    const s = state();
    const free = s.attackers.map(iid => getBF(s, iid)).filter(c => c && !c.bandId);
    const able = free.filter(c => hasKw(c, KEYWORDS.BANDING.id, s));
    return able.length && free.length > 1 ? { attackers: free.map(c => c.iid), banding: able.map(c => c.iid) } : null;
  }

  function blocks() {
    const s = state();
    const incoming = s.attackers.map(iid => getBF(s, iid)).filter(Boolean);
    return Object.fromEntries(s.p.bf.filter(isCre)
      .map(bl => [bl.iid, incoming.filter(at => canBlockDuel(bl, at, s.p.bf, s)).map(at => at.iid)])
      .filter(([, can]) => can.length));
  }

  /** Is there anything here worth stopping the player for? */
  function worthReply() {
    const s = state();
    const top = s.stack[s.stack.length - 1];
    // The player's own spells just resolve.
    if (top?.caster === 'p') return false;
    // Clockwork Beast can only be wound up in its controller's upkeep.
    if (!top && s.active === 'p' && s.phase === PHASE.UPKEEP) return playable().some(o => getBF(s, o.iid)?.activated?.effect === 'rewindSelf');
    if (!top && s.active === 'p' && s.phase !== PHASE.COMBAT_AFTER_BLOCKERS) return false;
    const options = playable().filter(o => o.kind !== 'mana');
    // Most answers do no more to a creature spell than they do once it has landed. Counterspells do.
    if (top && isCre(top.card) && !top.isAbility) return options.some(o => o.targets?.includes(top.card.iid));
    if (!top && s.phase === PHASE.UPKEEP) return options.some(o => getBF(s, o.iid)?.activated?.effect === 'tapTarget');
    if (!top && s.phase === PHASE.END) return options.some(o => o.kind === 'spell' || usefulAtEnd(getBF(s, o.iid)));
    // Pumping before the blocks would only spend the mana early.
    if (!top && s.phase === PHASE.COMBAT_AFTER_ATTACKERS) {
      return options.some(o => !waitsForBlocks(getBF(s, o.iid) ?? s.p.hand.find(c => c.iid === o.iid)));
    }
    return options.length > 0;
  }

  // -- The AI --------------------------------------------------------------------

  /** Plays the AI's plan up to its first spell or ability. Returns false if it had nothing to do. */
  function aiActs() {
    let acted = false;
    const pending = state().stack.length;
    for (const act of aiDecide(state())) {
      if (['MULLIGAN', 'PASS_PRIORITY', 'RESOLVE_STACK'].includes(act.type)) continue;
      acted = apply(act) || acted;
      // The rest of the plan assumed this resolved. Plan again once it has.
      if (state().stack.length > pending) break;
    }
    return acted && (state().stack.length > pending || !pending);
  }

  /** The same scale the web duel uses to pick what the AI searches for. */
  function searchValue(card) {
    if (isCre(card)) return ((card.power || 0) + (card.toughness || 0)) * 0.15 + (card.cmc ? 0.1 / card.cmc : 0);
    return { counter: 0.85, destroy: 0.8, tutor: 0.75, damage5: 0.7, draw3: 0.65, damage3: 0.55 }[card.effect]
      ?? (card.type.includes('Artifact') ? Math.min(1, (card.cmc ?? 0) * 0.12) : 0.4);
  }

  /** Answers whatever the engine is asking the AI. Returns false if it is asking nothing. */
  function aiChoice() {
    const s = state();
    if (s.pendingConditionalCounter?.targetCaster === 'o') {
      const { cost, costColor, canPay: paid } = s.pendingConditionalCounter;
      const { tapActions: taps, affordable } = buildTapActions(s, costColor ?? String(cost));
      if (!paid && affordable) taps.forEach(apply);
      return apply({ type: 'CONDITIONAL_COUNTER_CHOICE', paid: paid || affordable });
    }
    if (s.pendingTutor?.caster === 'o') {
      const found = searchable(s.pendingTutor);
      if (!found.length) return apply({ type: 'DECLINE_TUTOR' });
      const best = found.reduce((a, b) => (searchValue(b) > searchValue(a) ? b : a));
      return apply({ type: 'CHOOSE_TUTOR', iid: best.iid });
    }
    const choice = s.pendingChoice;
    if (choice?.controller !== 'o') return false;
    const pick = choice.kind === 'legendRuleChoice' ? chooseLegendRuleKeep
      : choice.kind === 'gyCardChoice' ? chooseGYCardReturn
        : /DamageOrder$/.test(choice.kind) ? chooseBandingDamageOrder : () => choice.options[0].id;
    return apply({ type: 'RESOLVE_CHOICE', optionId: pick(choice, s) });
  }

  // -- Choices the engine asks the player for -----------------------------------------

  const searchable = ({ filter, shuffledLib }) => shuffledLib.filter(c => filter === 'any'
    || c.type.toLowerCase().includes(filter));

  /**
   * What the engine is asking the player, as { title, options, answer }, or null.
   * An option with a card is shown as that card.
   */
  function playerChoice() {
    const s = state();
    const option = (id, label, card) => ({ id, label, ...(card && { card: faceOf(card, s) }) });
    const colors = Object.entries(COLOR_NAMES).map(([id, label]) => option(id, label));

    if (s.pendingLotus) {
      return { title: 'Three mana of which color?', options: colors, answer: color => apply({ type: 'CHOOSE_LOTUS_COLOR', color }) };
    }
    if (s.pendingConditionalCounter?.targetCaster === 'p') {
      const { cardName, cost, costColor } = s.pendingConditionalCounter;
      const price = costColor ?? String(cost);
      const settle = paid => apply({ type: 'CONDITIONAL_COUNTER_CHOICE', paid });
      if (cost === 0) return { answer: () => settle(true) };
      if (!affords(price)) return { answer: () => settle(false) };
      return {
        title: `${cardName} will counter your spell`,
        options: [option('pay', `Pay ${price}`), option('no', "Don't pay")],
        answer(id) { if (id === 'pay') pay(price); settle(id === 'pay'); },
      };
    }
    if (s.pendingTutor?.caster === 'p' && !s.pendingTutor._transmuteMode) {
      const found = searchable(s.pendingTutor);
      if (!found.length) return { answer: () => apply({ type: 'DECLINE_TUTOR' }) };
      const order = c => `${isLand(c) ? 1 : 0}${c.name}`;
      return {
        title: 'Choose a card from your library',
        options: [...found].sort((a, b) => order(a).localeCompare(order(b))).map(c => option(c.iid, c.name, c)),
        answer: iid => apply({ type: 'CHOOSE_TUTOR', iid }),
      };
    }
    if (s.pendingChoice?.controller === 'p') {
      const { kind, options, prompt } = s.pendingChoice;
      if (options.length === 1) return { answer: () => apply({ type: 'RESOLVE_CHOICE', optionId: options[0].id }) };
      const cards = new Map([...s.p.bf, ...s.p.gy].map(c => [c.iid, c]));
      const names = iids => iids.map(iid => getBF(s, iid)?.name ?? '?').join(', then ');
      return {
        title: prompt ? prompt : kind === 'legendRuleChoice' ? 'Keep which one?' : /DamageOrder$/.test(kind) ? 'Deal damage in which order?' : 'Choose one',
        options: options.map(o => option(o.id, o.label ?? names(o.order ?? []), cards.get(o.id))),
        answer: optionId => apply({ type: 'RESOLVE_CHOICE', optionId }),
      };
    }
    if (s.pendingUpkeepChoice?.handlerKey in UPKEEP) return upkeepChoice(s.pendingUpkeepChoice, option);
    return null;
  }

  function upkeepChoice(choice, option) {
    const settle = id => apply({ type: 'UPKEEP_CHOICE_RESOLVE', choice: id });
    const { title, cost, options, only = () => true } = UPKEEP[choice.handlerKey](choice, state().p);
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
    apply({ type: state().stack.length ? 'RESOLVE_STACK' : 'ADVANCE_PHASE' });
  }

  function leavePhase() {
    const s = state();
    const aiMayReply = s.o.hand.some(isInst) || s.o.bf.some(c => c.activated);
    if (REPLY_PHASES.has(s.phase) && (aiMayReply || worthReply())) openWindow();
    else apply({ type: 'ADVANCE_PHASE' });
  }

  /** One automatic step. Returns what the player is being asked, or null if the duel can go on. */
  function step() {
    const s = state();
    if (s.over) return { kind: 'over' };
    if (mulliganOpen) return { kind: 'mulligan' };
    if (s.pendingCleanupDiscard?.controller === 'p') {
      return { kind: 'discard', count: s.pendingCleanupDiscard.count, title: s.pendingCleanupDiscard.sourceName ?? '' };
    }
    if (aiChoice()) return null;
    const choice = playerChoice();
    if (choice?.options) return { kind: 'choice', title: choice.title, options: choice.options };
    if (choice) { choice.answer(); return null; }
    const blocked = Object.keys(s).find(key => key.startsWith('pending') && !Array.isArray(s[key]) && s[key]);
    if (blocked) throw new Error(`This duel needs a choice that isn't supported yet: ${blocked}.`);

    if (s.priorityWindow) {
      // The AI always speaks first. Anything it does reopens the window. It
      // answers the player, never itself, or it would repeat an ability forever.
      if (s.priorityPasser !== 'o') {
        const top = s.stack[s.stack.length - 1];
        if ((top ? top.caster : s.active) === 'p' && aiActs()) {
          if (!state().priorityWindow) openWindow();
          return null;
        }
        apply({ type: 'PASS_PRIORITY', who: 'o' });
        return null;
      }
      if (worthReply()) {
        const blocksNext = !s.stack.length && s.active === 'o' && s.phase === PHASE.COMBAT_AFTER_ATTACKERS && Object.keys(blocks()).length > 0;
        return { kind: 'reply', playable: playable(), ...(blocksNext && { blocksNext }) };
      }
      closeWindow();
      return null;
    }
    if (s.stack.length) { openWindow(); return null; }

    if (banding) return { kind: 'band', ...bandable() };
    if (s.active === 'p') {
      if (SORCERY_SPEED_PHASES.includes(s.phase) && !endingTurn) {
        return { kind: 'main', playable: playable(), canAttack: s.phase === PHASE.MAIN_1 && attackers().length > 0 };
      }
      if (s.phase === PHASE.COMBAT_ATTACKERS && !endingTurn && attackers().length) {
        return { kind: 'attack', attackers: attackers() };
      }
      if (s.phase === PHASE.COMBAT_BLOCKERS) aiActs();
      leavePhase();
      return null;
    }
    if (s.phase === PHASE.COMBAT_BLOCKERS) {
      const possible = blocks();
      if (Object.keys(possible).length) return { kind: 'block', blocks: possible };
    } else if (aiActs() && state().stack.length) {
      return null;
    }
    leavePhase();
    return null;
  }

  const ACTIONS = {
    keep() { mulliganOpen = false; },
    mulligan() {
      apply({ type: 'MULLIGAN', who: 'p' });
      mulliganOpen = state().p.hand.length > 0;
    },
    play({ iid, target = null, x = 0 }) {
      const option = playable().find(o => o.iid === iid);
      if (!option) throw new Error("That can't be played now.");
      if (option.kind === 'land') {
        if (!apply({ type: 'PLAY_LAND', who: 'p', iid })) throw new Error('The rules engine refused the land.');
        return true;
      }
      if (option.targets && !option.targets.includes(target)) throw new Error('That target is not legal.');
      if (option.kind !== 'spell') {
        const card = getBF(state(), iid);
        const { cost, self, abilityId } = abilityOf(card, state(), true);
        const xVal = option.maxX == null ? 0 : x;
        if (option.maxX != null && !(x >= 1 && x <= option.maxX)) throw new Error(`X must be from 1 to ${option.maxX}.`);
        pay(applyCostTax(cost, card, state(), true), xVal, iid);
        const used = option.kind === 'mana' && card.activated.effect === 'addMana'
          ? apply({ type: 'TAP_ART_MANA', who: 'p', iid })
          : apply({ type: 'ACTIVATE_ABILITY', who: 'p', iid, tgt: self ? iid : target, ...(abilityId && { abilityId }), ...(xVal && { xVal }) });
        if (!used && !state().over) throw new Error(`The rules engine refused ${card.name}.`);
        return used;
      }
      if (option.maxX != null && !(x >= 1 && x <= option.maxX)) throw new Error(`X must be from 1 to ${option.maxX}.`);
      const card = state().p.hand.find(c => c.iid === iid);
      const spell = state().stack.find(i => i.card.iid === target);
      const aimed = spell?.id ?? target;
      if (card.id === 'spell_blast') x = spell.card.cmc;
      pay(applyCostTax(card.cost, card, state()), x);
      const cast = apply({ type: 'CAST_SPELL', who: 'p', iid, tgt: aimed, ...(hasX(card) && { xVal: x }) });
      // Paying can kill, with Manabarbs in play.
      if (!state().stack.some(i => i.card.iid === iid) && !state().over) throw new Error(`The rules engine refused ${card.name}.`);
      return cast;
    },
    choose({ id }) {
      const { options, answer } = playerChoice();
      if (!options.some(o => o.id === id)) throw new Error("That isn't one of the choices.");
      answer(id);
    },
    toCombat() {
      // Stops early if unspent mana burns the player out on the way.
      while (state().phase !== PHASE.COMBAT_ATTACKERS && apply({ type: 'ADVANCE_PHASE' }));
    },
    attack({ iids }) {
      const able = attackers();
      if (iids.some(iid => !able.includes(iid))) throw new Error("That creature can't attack.");
      for (const iid of iids) apply({ type: 'DECLARE_ATTACKER', iid });
      banding = bandable() !== null;
      if (!banding) apply({ type: 'ADVANCE_PHASE' });
    },
    /** One band at a time. An empty list means the player wants no more of them. */
    band({ iids }) {
      if (iids.length) {
        const { attackers: free, banding: able } = bandable();
        if (iids.length < 2 || iids.some(iid => !free.includes(iid)) || iids.filter(iid => !able.includes(iid)).length > 1) {
          throw new Error('A band is two or more attackers, and only one of them may lack banding.');
        }
        if (!apply({ type: 'FORM_BAND', iids })) throw new Error('The rules engine refused the band.');
      }
      banding = iids.length > 0 && bandable() !== null;
      if (!banding) apply({ type: 'ADVANCE_PHASE' });
    },
    block({ blocks: chosen }) {
      const able = blocks();
      for (const [blId, attId] of Object.entries(chosen)) {
        if (!able[blId]?.includes(attId)) throw new Error("That creature can't block it.");
        apply({ type: 'DECLARE_BLOCKER', blId, attId });
      }
      apply({ type: 'ADVANCE_PHASE' });
    },
    discard({ iids }) { apply({ type: 'RESOLVE_CLEANUP_DISCARD', iids }); },
    pass() { closeWindow(); },
    endTurn() { endingTurn = true; leavePhase(); },
  };

  // Which actions answer which question.
  const ANSWERS = {
    mulligan: ['keep', 'mulligan'],
    main: ['play', 'toCombat', 'endTurn'],
    attack: ['attack'],
    band: ['band'],
    block: ['block'],
    reply: ['play', 'pass'],
    discard: ['discard'],
    choice: ['choose'],
    over: [],
  };

  /** What the duel is waiting for, without moving it on. Only valid once next() has said it is waiting. */
  let waiting = null;

  return {
    begin(setupJson) {
      host.start(setupJson);
      const unsupported = unsupportedCards([...state().p.lib, ...state().p.hand]);
      if (unsupported.length) throw new Error(`This deck has cards that aren't supported yet: ${unsupported.join(', ')}.`);
      events = [];
      endingTurn = false;
      banding = false;
      mulliganOpen = true;
      waiting = null;
      // The AI decides on its opening hand now, while DuelCore still allows it.
      const redraw = aiDecide(state()).some(a => a.type === 'MULLIGAN');
      host.apply({ type: redraw ? 'MULLIGAN' : 'MULLIGAN_KEEP', who: 'o' });
      return result(null);
    },

    /** Plays on until something happens worth showing, or the player has to choose. */
    next() {
      for (let i = 0; i < MAX_STEPS; i++) {
        if (state().active === 'o') endingTurn = false;
        waiting = step();
        if (waiting || events.length) return result(waiting);
      }
      throw new Error(`The duel stopped moving in ${state().phase}.`);
    },

    act(actionJson) {
      const { type, ...choice } = JSON.parse(actionJson);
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
