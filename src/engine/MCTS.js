// src/engine/MCTS.js
// Monte Carlo rollout-based move evaluation for the AI.
// ENGINE_CONTRACT_SPEC.md S5/S7: reads GameState only, all transitions via duelReducer.

/*
 * MCTS INTEGRATION AUDIT — 2026-05-23
 * ====================================
 *
 * A1 — CALL SITE INVENTORY
 * -------------------------
 * getBestMove:
 *   AI.js:603  planMain   budgetMs=600  candidateMoves=2 [{type:'PLAN',...}] entries
 *              Guard: only called when primaryActions.length > 0 && altActions.length > 0.
 *              CRITICAL: 'PLAN' is not a valid duelReducer action type — duelReducer returns
 *              state unchanged (default: return s). Both candidates produce identical next-
 *              states, so all rollouts compare equivalent positions. MCTS output here is
 *              statistically meaningless. Noted; not fixed (out of scope for Part B).
 *
 *   AI.js:693  planAttack budgetMs=400  candidateMoves=2 [{DECLARE_ATTACKER},{ADVANCE_PHASE}]
 *              Both are valid duelReducer action types. This call site is correct.
 *              candidateMoves is always 2 elements (never empty at this site).
 *
 * scoreMoves:  internal only — called by getBestMove (MCTS.js, formerly line 158).
 * rollout:     internal only — called by scoreMoves.
 *
 * A2 — ACTION TYPE MISMATCH CHECK
 * ---------------------------------
 * CAST_SPELL IS a valid duelReducer action type (DuelCore.js:1747-1807). No mismatch
 * for MCTS rollouts. PLAY_CARD is NOT a valid duelReducer action type — it is an
 * AI-internal plan format converted to DuelCore actions in aiDecide() at the UI adapter
 * layer. duelReducer's default case (return s) silently ignores PLAY_CARD.
 * Conclusion: policyMainAction correctly continues using CAST_SPELL.
 *
 * A3 — MANA TAP GAP (FIXED — TD-003)
 * -------------------------------------
 * CAST_SPELL reads from s[w].mana (the mana pool) and does NOT auto-tap lands.
 * burnMana() (called in advPhase at every phase boundary) clears the mana pool
 * regardless of ruleset.manaBurn.
 * FIX: policyMainAction now builds `available` mana = pool + untapped-land production
 * to correctly filter castable spells. stepOnce calls computeTaps() to dispatch exact-
 * cost TAP_LAND actions before each CAST_SPELL, then drains the stack via RESOLVE_STACK.
 * Speed tradeoff: one cast per main phase (no multi-cast loop), tgt:null (no targeted-
 * spell fidelity in rollout), immediate RESOLVE_STACK (no in-rollout opponent responses).
 * Exact-cost tapping is required: burnMana fires at every phase boundary; over-tapping
 * would burn the active player in live games (manaBurn off in unit tests -- invisible).
 *
 * A4 — PRIORITY WINDOW INTERACTION
 * ----------------------------------
 * ADVANCE_PHASE is silently blocked (returns s unchanged) when priorityWindow: true.
 * If priorityWindow is true in the rollout start state, stepOnce loops forever
 * (s.turn never changes; depthLimit condition never fires — latent infinite-loop risk).
 * At all current call sites, MCTS is invoked during the AI's own turn where
 * priorityWindow is false. stepOnce never dispatches OPEN_PRIORITY_WINDOW.
 * Conclusion: rollouts are immune to priority window blocking in practice.
 *
 * CLOSED 2026-09-18. The latent risk this note described stopped being latent once
 * DuelCore gained pendingCleanupDiscard (SYSTEMS.md S29), which blocks ADVANCE_PHASE
 * the same way and IS reachable inside a rollout -- it hung AI.sim.test.js and any
 * live AI turn whose rollout reached a CLEANUP with 'p' over hand size. stepOnce now
 * resolves that prompt, and rollout() carries an absolute step cap so no
 * ADVANCE_PHASE-blocking state can spin the loop again. See the Bug Fix Log in
 * docs/MECHANICS_INDEX.md.
 *
 * A5 — evaluateBoard NAME COLLISION
 * -----------------------------------
 * AI.js has a private (non-exported) evaluateBoard(state) at line 47.
 * MCTS.js introduces a private (non-exported) evaluateBoard(s, who) below.
 * Different module scopes, different signatures. No import shadows either symbol.
 * No conflict.
 */

import {
  duelReducer,
  isLand, isCre, isInst,
  getBF, canPay, parseMana, getPow, getTou, canBlockDuel,
} from './DuelCore.js';
import { PHASE } from './phases.js';

// --- BOARD EVALUATION ---------------------------------------------------------

function evaluateBoard(s, who) {
  const me = s[who];
  const opp = who === 'o' ? s.p : s.o;

  const myCreatures = me.bf.filter(isCre);
  const oppCreatures = opp.bf.filter(isCre);

  const creatureScore = (creatures, state) =>
    creatures.reduce((sum, c) => {
      const p = getPow(c, state);
      const t = getTou(c, state);
      const flying = (c.keywords || []).includes('flying') ? 1.4 : 1.0;
      const trample = (c.keywords || []).includes('trample') ? 1.1 : 1.0;
      return sum + (p * flying * trample) + (t * 0.3);
    }, 0);

  const myBoard  = creatureScore(myCreatures, s);
  const oppBoard = creatureScore(oppCreatures, s);

  const manaScore = (player) => {
    const pool = Object.values(player.mana || {}).reduce((a, b) => a + b, 0);
    const lands = player.bf.filter(c => isLand(c) && !c.tapped).length;
    return pool + lands;
  };

  const score =
    (me.life - opp.life) * 1.5 +
    (myBoard - oppBoard) * 2.0 +
    (me.hand.length - opp.hand.length) * 1.2 +
    (manaScore(me) - manaScore(opp)) * 0.5;

  return score;
}

// --- ROLLOUT POLICIES ---------------------------------------------------------

export function policyMainAction(s) {
  const active = s.active;
  const hand = s[active].hand;

  if (s.landsPlayed < 1) {
    const land = hand.find(isLand);
    if (land) return { type: 'PLAY_LAND', who: active, iid: land.iid };
  }

  const stackEmpty = !s.stack || s.stack.length === 0;

  // Build available mana: pool + what untapped lands could produce.
  const available = { ...s[active].mana };
  for (const c of s[active].bf) {
    if (isLand(c) && !c.tapped) {
      const color = c.produces[0];
      available[color] = (available[color] || 0) + 1;
    }
  }

  const castable = hand.filter(c => {
    if (isLand(c)) return false;
    if (!canPay(available, c.cost)) return false;
    if (!isInst(c) && !stackEmpty) return false;
    return true;
  });

  if (!castable.length) return null;

  castable.sort((a, b) => {
    const cmc = (cost) => {
      if (!cost) return 0;
      return Object.values(cost).reduce((sum, v) => sum + (typeof v === 'number' ? v : 1), 0);
    };
    return cmc(b.cost) - cmc(a.cost);
  });

  const best = castable[0];
  return { type: 'CAST_SPELL', who: active, iid: best.iid, tgt: null, xVal: 1 };
}

function policyAttack(s) {
  const active = s.active;
  const candidates = s[active].bf.filter(c => isCre(c) && !c.tapped && !c.summoningSick);
  const defender = active === 'p' ? 'o' : 'p';
  const defCreatures = s[defender].bf.filter(isCre);

  return candidates
    .filter(att => {
      const ap = getPow(att, s);
      const at = getTou(att, s);
      const hasFlying = (att.keywords || []).includes('flying');

      const oppFlyers = defCreatures.filter(b => (b.keywords || []).includes('flying'));
      if (hasFlying && oppFlyers.length === 0) return true;

      const blockers = defCreatures.filter(b => canBlockDuel(b, att, defCreatures));
      if (!blockers.length) return true;

      const bestBlocker = blockers.reduce((best, b) =>
        getPow(b, s) > getPow(best, s) ? b : best
      );
      const bt = getTou(bestBlocker, s);

      return ap >= bt;
    })
    .map(c => ({ type: 'DECLARE_ATTACKER', iid: c.iid }));
}

function randomBlock(s) {
  const active = s.active;
  const defender = active === 'p' ? 'o' : 'p';
  const defLife = s[defender].life;

  const totalAttPower = (s.attackers || []).reduce((sum, attId) => {
    const att = getBF(s, attId);
    return sum + (att ? getPow(att, s) : 0);
  }, 0);

  const lifeAtRisk = defLife <= totalAttPower;
  const defBf = s[defender].bf.filter(c => isCre(c) && !c.tapped && !c.attacking);
  const usedBlockers = new Set();
  const blockActions = [];

  for (const attId of (s.attackers || [])) {
    const att = getBF(s, attId);
    if (!att) continue;
    const ap = getPow(att, s);
    const at = getTou(att, s);

    const legal = defBf.filter(b => !usedBlockers.has(b.iid) && canBlockDuel(b, att, defBf));
    if (!legal.length) continue;

    let chosen = null;
    for (const bl of legal) {
      const bp = getPow(bl, s);
      const bt = getTou(bl, s);
      if (bp >= at && bt > ap) {
        chosen = bl;
        break;
      }
    }

    if (!chosen && lifeAtRisk) chosen = legal[0];

    if (chosen) {
      usedBlockers.add(chosen.iid);
      blockActions.push({ type: 'DECLARE_BLOCKER', blId: chosen.iid, attId });
    }
  }

  return blockActions;
}

// Returns ordered TAP_LAND actions to pay card.cost exactly, or null if impossible.
function computeTaps(card, s, who) {
  const r = parseMana(card.cost);
  const untapped = s[who].bf.filter(c => isLand(c) && !c.tapped);
  const used = new Set();
  const taps = [];

  for (const color of ['W', 'U', 'B', 'R', 'G', 'C']) {
    for (let i = 0; i < r[color]; i++) {
      const land = untapped.find(l => !used.has(l.iid) && l.produces[0] === color);
      if (!land) return null;
      taps.push({ type: 'TAP_LAND', who, iid: land.iid, mana: color });
      used.add(land.iid);
    }
  }

  for (let i = 0; i < r.generic; i++) {
    const land = untapped.find(l => !used.has(l.iid));
    if (!land) return null;
    taps.push({ type: 'TAP_LAND', who, iid: land.iid, mana: land.produces[0] });
    used.add(land.iid);
  }

  return taps;
}

export function stepOnce(s) {
  // A rollout must answer the human player's CLEANUP hand-size prompt itself.
  // DuelCore raises pendingCleanupDiscard for 'p' at CLEANUP (SYSTEMS.md S29)
  // and then silently refuses ADVANCE_PHASE until RESOLVE_CLEANUP_DISCARD
  // arrives. Nothing inside a rollout supplies that action, so without this the
  // turn counter never moves and the rollout loop below spins forever. Use the
  // same deterministic "discard the last N" policy DuelCore applies on the AI's
  // own side of that branch.
  if (s.pendingCleanupDiscard) {
    const { controller, count } = s.pendingCleanupDiscard;
    const iids = s[controller].hand.slice(-count).map(c => c.iid);
    s = duelReducer(s, { type: 'RESOLVE_CLEANUP_DISCARD', iids });
  }

  // The same goes for how combat damage is divided. Without shares it is the usual division.
  while (s.pendingChoice?.recipients) s = duelReducer(s, { type: 'RESOLVE_CHOICE' });

  const { phase } = s;

  if (phase === PHASE.MAIN_1 || phase === PHASE.MAIN_2) {
    const decision = policyMainAction(s);
    if (!decision) return duelReducer(s, { type: 'ADVANCE_PHASE' });

    if (decision.type === 'PLAY_LAND') {
      s = duelReducer(s, decision);
      return duelReducer(s, { type: 'ADVANCE_PHASE' });
    }

    // decision.type === 'CAST_SPELL'
    const card = s[s.active].hand.find(c => c.iid === decision.iid);
    const taps = card ? computeTaps(card, s, s.active) : null;
    // Safety: policyMainAction filter should prevent this, but guard anyway.
    if (!taps) return duelReducer(s, { type: 'ADVANCE_PHASE' });

    for (const t of taps) s = duelReducer(s, t);
    s = duelReducer(s, decision);

    let guard = 0;
    while ((s.stack?.length ?? 0) > 0 && guard++ < 16) {
      s = duelReducer(s, { type: 'RESOLVE_STACK' });
    }
    return duelReducer(s, { type: 'ADVANCE_PHASE' });
  }

  if (phase === PHASE.COMBAT_ATTACKERS) {
    const attacks = policyAttack(s);
    for (const a of attacks) s = duelReducer(s, a);
    return duelReducer(s, { type: 'ADVANCE_PHASE' });
  }

  if (phase === PHASE.COMBAT_BLOCKERS) {
    const blocks = randomBlock(s);
    for (const a of blocks) s = duelReducer(s, a);
    return duelReducer(s, { type: 'ADVANCE_PHASE' });
  }

  return duelReducer(s, { type: 'ADVANCE_PHASE' });
}

// --- PUBLIC API ---------------------------------------------------------------

// A copy to play out. Its triggers resolve at once, because a rollout only empties the stack after its own
// spells. Whatever is on the stack already resolves first.
function copyToPlay(state) {
  let s = JSON.parse(JSON.stringify(state));
  if (!s.ruleset?.triggersOnStack) return s;
  s.ruleset.triggersOnStack = false;
  for (let guard = 0; s.stack.length > 0 && guard < 16; guard++) s = duelReducer(s, { type: 'RESOLVE_STACK' });
  return s;
}

export function rollout(state, depthLimit = 20) {
  let s = copyToPlay(state);
  const startTurn = s.turn;

  // Absolute step bound. Every stepOnce advances at most one phase and a turn is
  // 14 phases, so depthLimit turns cost at most depthLimit * 14 steps -- this cap
  // is roughly 3x that and is never reached by a progressing game. It exists
  // because DuelCore's ADVANCE_PHASE returns the state unchanged while ANY
  // pending decision is open (pendingUpkeepChoice, pendingConditionalCounter,
  // pendingSphereTrigger, pendingCleanupDiscard, pendingLampPicks,
  // pendingMarufPicks, pendingRiverDivide/Sides) and a rollout can only answer
  // the cleanup-discard one. Any other such state must degrade to the heuristic
  // evaluation below, not hang the caller.
  const stepCap = depthLimit * 40;
  let steps = 0;

  try {
    while (!s.over && (s.turn - startTurn) < depthLimit && steps++ < stepCap) {
      s = stepOnce(s);
    }
  } catch {
    // State became unresolvable; fall through to heuristic
  }

  const oScore = evaluateBoard(s, 'o');
  const pScore = evaluateBoard(s, 'p');
  return s.over?.winner ?? (oScore >= pScore ? 'o' : 'p');
}

let _testIterCap = null;
export function setMCTSIterCap(n) { _testIterCap = n; }

export function scoreMoves(state, candidateMoves, budgetMs = 800) {
  if (!candidateMoves.length) return [];

  const C = Math.SQRT2;
  const minIterations = 3;

  const stats = candidateMoves.map(candidate => {
    // If the caller has already pre-simulated the resulting state (e.g. planMain
    // virtual states), use that directly. Otherwise derive it via duelReducer.
    // This avoids the PLAN pseudo-action bug (TD-002) while keeping the planAttack
    // call site unchanged (it passes real action types with no nextState field).
    const next = candidate.nextState
      ? copyToPlay(candidate.nextState)
      : duelReducer(copyToPlay(state), candidate.action);
    return { ...candidate, next, wins: 0, iterations: 0, winRate: 0 };
  });

  for (const entry of stats) {
    for (let i = 0; i < minIterations; i++) {
      if (rollout(entry.next) === 'o') entry.wins++;
      entry.iterations++;
    }
    entry.winRate = entry.wins / entry.iterations;
  }

  const iterBudget = _testIterCap !== null ? _testIterCap : Infinity;
  const useTimeBudget = _testIterCap === null;
  let extraIter = 0;
  const start = Date.now();
  while (extraIter < iterBudget && (!useTimeBudget || Date.now() - start < budgetMs)) {
    const totalN = stats.reduce((sum, e) => sum + e.iterations, 0);

    const best = stats.reduce((best, e) => {
      const ucb = e.winRate + C * Math.sqrt(Math.log(totalN + 1) / e.iterations);
      const bestUcb = best.winRate + C * Math.sqrt(Math.log(totalN + 1) / best.iterations);
      return ucb > bestUcb ? e : best;
    });

    if (rollout(best.next) === 'o') best.wins++;
    best.iterations++;
    best.winRate = best.wins / best.iterations;
    extraIter++;
  }

  return stats
    .map(({ next: _next, ...rest }) => rest)
    .sort((a, b) => b.winRate - a.winRate);
}

export function getBestMove(state, candidateMoves, budgetMs = 800) {
  if (!candidateMoves.length) return null;
  const scored = scoreMoves(state, candidateMoves, budgetMs);
  return scored[0] ?? null;
}
