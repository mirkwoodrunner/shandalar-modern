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

import { aiDecide, chooseBandingDamageOrder, chooseLegendRuleKeep } from '../engine/AI.js';
import {
  applyCostTax, canBlockDuel, canPay, getBF, hasKw, isCre, isInst, isLand, parseMana,
} from '../engine/DuelCore.js';
import { PHASE, SORCERY_SPEED_PHASES } from '../engine/phases.js';
import { KEYWORDS } from '../data/keywords.js';
import { duelEvents, duelView } from './duelView.js';

/**
 * What the player picks for each effect this flow can offer. Only the effects
 * in the first playable deck are here. A deck with anything else is refused at
 * the start instead of getting stuck halfway through a duel.
 *
 * damageX is the opponent only because that is all DuelCore's Fireball supports.
 */
const SPELL_TARGETS = {
  damage3: 'any',
  disintegrate: 'any',
  damage5: 'player',
  damageX: 'opponent',
  earthquake: 'none',
};
const PERMANENT_EFFECTS = new Set([undefined, 'lordEffect']);
const ABILITY_EFFECTS = new Set(['pumpPower', 'gainFlying']);

// Phases with a stop for replies when nothing is on the stack.
const REPLY_PHASES = new Set([PHASE.COMBAT_AFTER_ATTACKERS, PHASE.COMBAT_AFTER_BLOCKERS, PHASE.END]);
const DECLARE_PHASES = new Set([PHASE.COMBAT_ATTACKERS, PHASE.COMBAT_BLOCKERS, PHASE.COMBAT_DAMAGE]);
const MAX_STEPS = 200;

const hasX = card => /X/.test(card.cost ?? '');

export function unsupportedCards(cards) {
  return [...new Set(cards.filter(card => {
    if (isLand(card)) return false;
    if (card.activated && !ABILITY_EFFECTS.has(card.activated.effect)) return true;
    if (card.activatedAbilities || card.additionalCost) return true;
    return isCre(card) ? !PERMANENT_EFFECTS.has(card.effect) : !(card.effect in SPELL_TARGETS);
  }).map(card => card.name))];
}

export function createDuelFlow(host) {
  let events = [];
  let endingTurn = false;
  let mulliganOpen = false;

  const state = () => host.current();

  function apply(action) {
    const before = state();
    const after = host.apply(action);
    if (after !== before) events.push(...duelEvents(before, after));
    return after !== before;
  }

  function result(waiting) {
    const out = JSON.stringify({ events: mergeAttacks(events), view: duelView(state()), waiting });
    events = [];
    return out;
  }

  // -- Paying ------------------------------------------------------------------

  const untappedLands = () => state().p.bf.filter(c => isLand(c) && !c.tapped);
  const colorsOf = land => land.produces ?? ['C'];

  /** Untapped lands that pay this cost on top of the mana already in the pool, or null. */
  function landsFor(cost, xVal = 0) {
    const need = parseMana(cost);
    const pool = { ...state().p.mana };
    // Spend the least flexible lands first.
    const free = untappedLands().sort((a, b) => colorsOf(a).length - colorsOf(b).length);
    const chosen = [];
    const take = (index, color) => chosen.push({ iid: free.splice(index, 1)[0].iid, mana: color });
    for (const color of ['W', 'U', 'B', 'R', 'G', 'C']) {
      for (let i = 0; i < need[color]; i++) {
        if (pool[color] > 0) { pool[color]--; continue; }
        const index = free.findIndex(land => colorsOf(land).includes(color));
        if (index < 0) return null;
        take(index, color);
      }
    }
    const floating = Object.values(pool).reduce((a, b) => a + b, 0);
    for (let i = need.generic + xVal - floating; i > 0; i--) {
      if (!free.length) return null;
      take(0, colorsOf(free[0])[0]);
    }
    return chosen;
  }

  function pay(cost, xVal = 0) {
    const lands = landsFor(cost, xVal);
    if (!lands) throw new Error('Not enough mana.');
    for (const { iid, mana } of lands) apply({ type: 'TAP_LAND', who: 'p', iid, mana });
    if (!canPay(state().p.mana, cost, xVal)) throw new Error('Not enough mana.');
  }

  // -- What the player can do ----------------------------------------------------

  function targetsFor(card) {
    const kind = SPELL_TARGETS[card.effect];
    if (kind === 'player') return ['o', 'p'];
    if (kind === 'opponent') return ['o'];
    if (kind !== 'any') return null;
    const s = state();
    const colors = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
    const isProtected = c => [c.protection ?? []].flat().includes(colors[card.color]);
    return ['o', 'p', ...[...s.o.bf, ...s.p.bf].filter(c => isCre(c) && !isProtected(c)).map(c => c.iid)];
  }

  function playable() {
    const s = state();
    if (s.over || DECLARE_PHASES.has(s.phase)) return [];
    const sorcerySpeed = s.active === 'p' && SORCERY_SPEED_PHASES.includes(s.phase) && !s.stack.length;
    const options = [];
    for (const card of s.p.hand) {
      if (isLand(card)) {
        if (sorcerySpeed && s.landsPlayed < 1) options.push({ iid: card.iid, kind: 'land' });
        continue;
      }
      if (!sorcerySpeed && !isInst(card)) continue;
      const cost = applyCostTax(card.cost, card, s);
      if (!landsFor(cost)) continue;
      let maxX = null;
      if (hasX(card)) {
        maxX = 0;
        while (landsFor(cost, maxX + 1)) maxX++;
        if (maxX < 1) continue;
      }
      options.push({ iid: card.iid, kind: 'spell', targets: targetsFor(card), maxX });
    }
    for (const card of s.p.bf) {
      if (card.activated && landsFor(applyCostTax(card.activated.cost, card, s, true))) {
        options.push({ iid: card.iid, kind: 'ability' });
      }
    }
    return options;
  }

  const attackers = () => state().p.bf
    .filter(c => isCre(c) && !c.tapped && !hasKw(c, KEYWORDS.DEFENDER.id, state())
      && (!c.summoningSick || hasKw(c, KEYWORDS.HASTE.id, state())))
    .map(c => c.iid);

  function blocks() {
    const s = state();
    const incoming = s.attackers.map(iid => getBF(s, iid)).filter(Boolean);
    return Object.fromEntries(s.p.bf.filter(isCre)
      .map(bl => [bl.iid, incoming.filter(at => canBlockDuel(bl, at, s.p.bf, s)).map(at => at.iid)])
      .filter(([, can]) => can.length));
  }

  /** Is anything on top of the stack worth stopping the player for? */
  function worthReply() {
    const s = state();
    const top = s.stack[s.stack.length - 1];
    if (top) {
      // The player's own spells just resolve. No card in this deck does more in
      // reply to a creature spell than it does once the creature has landed.
      if (top.caster === 'p' || (isCre(top.card) && !top.isAbility)) return false;
    } else if (s.active === 'p' && s.phase !== PHASE.COMBAT_AFTER_BLOCKERS) {
      return false;
    } else if (s.phase === PHASE.END && !s.p.hand.some(isInst)) {
      return false;
    }
    return playable().length > 0;
  }

  // -- The AI --------------------------------------------------------------------

  /** Plays the AI's plan up to its first spell. Returns false if it had nothing to do. */
  function aiActs() {
    let acted = false;
    for (const act of aiDecide(state())) {
      if (act.type === 'MULLIGAN' || act.type === 'PASS_PRIORITY' || act.type === 'RESOLVE_STACK') continue;
      acted = apply(act) || acted;
      // The rest of the plan assumed the spell resolved. Plan again once it has.
      if (state().stack.length) break;
    }
    return acted;
  }

  function aiChoice() {
    const choice = state().pendingChoice;
    if (choice?.controller !== 'o') return false;
    const optionId = choice.kind === 'legendRuleChoice'
      ? chooseLegendRuleKeep(choice, state())
      : /DamageOrder$/.test(choice.kind ?? '') ? chooseBandingDamageOrder(choice, state()) : choice.options[0].id;
    apply({ type: 'RESOLVE_CHOICE', optionId });
    return true;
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
    if (s.pendingCleanupDiscard?.controller === 'p') return { kind: 'discard', count: s.pendingCleanupDiscard.count };
    if (aiChoice()) return null;
    const blocked = Object.keys(s).find(key => key.startsWith('pending') && !Array.isArray(s[key]) && s[key]);
    if (blocked) throw new Error(`This duel needs a choice that isn't supported yet: ${blocked}.`);

    if (s.priorityWindow) {
      // The AI always speaks first. Anything it does reopens the window.
      if (s.priorityPasser !== 'o') {
        if (s.active === 'p' || s.stack.length) {
          if (aiActs()) { if (!state().priorityWindow) openWindow(); return null; }
        }
        apply({ type: 'PASS_PRIORITY', who: 'o' });
        return null;
      }
      if (worthReply()) return { kind: 'reply', playable: playable() };
      closeWindow();
      return null;
    }
    if (s.stack.length) { openWindow(); return null; }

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
      if (option.kind === 'land') return apply({ type: 'PLAY_LAND', who: 'p', iid });
      if (option.kind === 'ability') {
        const card = getBF(state(), iid);
        pay(applyCostTax(card.activated.cost, card, state(), true));
        return apply({ type: 'ACTIVATE_ABILITY', who: 'p', iid, tgt: null });
      }
      if (option.targets && !option.targets.includes(target)) throw new Error('That target is not legal.');
      if (option.maxX !== null && !(x >= 1 && x <= option.maxX)) throw new Error(`X must be from 1 to ${option.maxX}.`);
      const card = state().p.hand.find(c => c.iid === iid);
      pay(applyCostTax(card.cost, card, state()), x);
      const cast = apply({ type: 'CAST_SPELL', who: 'p', iid, tgt: target, ...(option.maxX !== null && { xVal: x }) });
      if (!state().stack.some(i => i.card.iid === iid)) throw new Error(`The rules engine refused ${card.name}.`);
      return cast;
    },
    toCombat() {
      while (state().phase !== PHASE.COMBAT_ATTACKERS) apply({ type: 'ADVANCE_PHASE' });
    },
    attack({ iids }) {
      const able = attackers();
      if (iids.some(iid => !able.includes(iid))) throw new Error("That creature can't attack.");
      for (const iid of iids) apply({ type: 'DECLARE_ATTACKER', iid });
      apply({ type: 'ADVANCE_PHASE' });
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
    block: ['block'],
    reply: ['play', 'pass'],
    discard: ['discard'],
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
