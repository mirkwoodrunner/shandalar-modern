// src/engine/core/turn.js
// Advancing the turn, and what happens in each step.
// Part of DuelCore: see docs/DUELCORE_SPLIT_PLAN.md. Code outside src/engine imports from DuelCore.js.

import { everyone, hasColor, hasKw, homeLand, homeMissing, isArt, isCre, isInst, isLand, isLandOf, isLegendary, isSort } from './cardTypes.js';
import { numberOn, rewritten } from './numbers.js';
import { burnMana, canBlockDuel, changeControl, checkDeath, checkLegendRule, checkWinConditions, destroyPermanent, discardCard, dlog, drawD, endBorrowing, getBF, getPow, getTou, hurt, isProtectedFromSource, manaSurge, performDraws, recomputeTypeEffects, shackle, tapPermanent, zMove } from './state.js';
import { COLOR_WORDS, altered, askLater, attackBan, attackPriceOf, duelReducer, flipFor, foeOf, heldByDefender, ordersNow, outOfCombat, pickRandom, randomColor, reduceAction, underInvasion,whenBlocksAreFinal, whenCombatEnds, whenImprisonedActs } from '../DuelCore.js';
import { basicTypeOf, isMad } from './lands.js';
import { createPendingChoice, delayedSource, emitEvent, processTriggerQueue, tawnosCoffinReturn, trigger, triggerDamage } from './triggers.js';
import { PHASE, PHASE_SEQUENCE } from '../phases.js';
import { allBlocks, blocksOf, finishCombatDamagePostSteps, isBlocked, resolveCombat } from './combat.js';
import KEYWORDS from '../../data/keywords.js';
import { TOKEN_DB } from '../../data/tokens.js';
import { queueUpkeepChoice, upkeepAbilities } from './upkeep.js';
import { getCardById } from '../../data/cards.js';
import { canPay, payMana } from './mana.js';

// Is there a permanent that is something else for a while? See becomeCreature.
export const changesType = state => [...state.p.bf, ...state.o.bf].some(c => c.eotBuffs?.some(b => b.layerDef?.layer === 4 || b.layerDef?.layer === 5 || b.layerDef?.addAbility));

export const tappedVaultOf = (state, who) => state[who].bf.find(x => x.id === "time_vault" && x.tapped);

// Old Man of the Sea has a reason to stay tapped only while he holds a creature. So do Thalakos Dreamsower and Coffin Queen.
export const holdsNobody = (state, c) => (["oldManSteal", "stealLegend", "preach"].includes(c.activated?.effect) || ["thalakos_dreamsower", "coffin_queen"].includes(c.id))
  && ![...state.p.bf, ...state.o.bf].some(x => x.controlGrant?.grantorIid === c.iid || x.lockedByIid === c.iid || x.raisedBy?.iid === c.iid);

/** Does this Weakstone or Lucky Number keep the creature from untapping? "unless they have power and/or toughness equal to X" */
export const sleepsBy = (state, src, c) => isCre(c) && (src.sleepers === "all" || (getPow(c, state) !== (src.chosenNumber ?? 0) && getTou(c, state) !== (src.chosenNumber ?? 0)));

/** Is this creature in the grip of a Python, or the Python that holds it? SIMPLIFICATION: each Python has its own prey. */
export const isPrey = (state, c) => (Boolean(c.preyOf && c.counters?.STRANGLE) && Boolean(getBF(state, c.preyOf)) && !getBF(state, c.preyOf).abilitiesLost)
  || (Boolean(c.strangles) && !c.abilitiesLost && everyone(state).some(x => x.preyOf === c.iid && x.counters?.STRANGLE));

/** This player's maximum hand size. */
export function maxHandSize(state, who) {
  // Library of Leng: "You have no maximum hand size." See docs/MECHANICS_INDEX.md.
  if (state[who].bf.some(c => c.id === 'library_of_leng' || (c.noMaxHandSize && !c.abilitiesLost))) return Infinity;
  // Cursed Rack: "The chosen player's maximum hand size is four."
  const racked = state[foeOf(who)].bf.some(c => c.id === 'cursed_rack');
  // Recycle: "Your maximum hand size is two."
  const own = state[who].bf.find(c => c.handSizeSet !== undefined && !c.abilitiesLost);
  // Solar Flare: "Each player's maximum hand size is increased by three."
  return Math.max(0, (own ? own.handSizeSet : racked ? 4 : state.ruleset.maxHandSize) + everyone(state).reduce((sum, c) => sum + (c.abilitiesLost || !c.moreHandSize ? 0 : numberOn(c, 2, c.moreHandSize)), 0));
}

// The draw of the draw step, or Island Sanctuary's protection instead of it.
// Graveyard Waltz asks before it. `waltz` is true if they draw after all, and null if they exiled a card instead.
export function drawForTurn(state, who, skip, waltz) {
  const source = waltz === undefined && !skip && !state.turnState.waltzed && everyone(state).find(c => c.id === "graveyard_waltz" && !c.abilitiesLost);
  if (source && state[who].gy.some(c => isInst(c) || isSort(c))) return askLater(state, 'waltz', { source, who });
  let ns = waltz === null ? { ...state, turnState: { ...state.turnState, waltzed: true } } : skip
    ? dlog({ ...state, [who]: { ...state[who], islandSanctuaryProtected: true } }, `${who} skips their draw (Island Sanctuary) -- protected until their next turn.`, "effect")
    : drawD(state, who);
  // Howling Mine: "At the beginning of each player's draw step, if this artifact is untapped, that player draws an additional card."
  for (const mine of [...ns.p.bf, ...ns.o.bf].filter(c => c.drawStep === "howlingMine" && !c.tapped && !c.abilitiesLost)) {
    ns = drawD(dlog(ns, `${mine.name}: ${who} draws an additional card.`, "draw"), who);
  }
  // Grafted Skullcap: "At the beginning of your draw step, draw an additional card."
  for (const cap of ns[who].bf.filter(c => c.drawStep === "skullcap" && !c.abilitiesLost)) ns = drawD(dlog(ns, `${cap.name}: ${who} draws an additional card.`, "draw"), who);
  ns = offerSylvan(ns, who, state[who].hand.map(c => c.iid),ns[who].bf.filter(c => c.drawStep === "sylvanLibrary").length);
  // SBE: check deck-out
  const drawWin = checkWinConditions(ns);
  return drawWin && !ns.over ? { ...ns, over: { winner: drawWin.winner, reason: drawWin.reason } } : ns;
}

// Sylvan Library: "At the beginning of your draw step, you may draw two additional cards. If you do, choose two cards
// in your hand drawn this turn. For each of those cards, pay 4 life or put the card on top of your library."
// `before` is the hand before this draw step, so cards drawn earlier in the turn don't count (SIMPLIFICATION).
// `left` libraries are still to come. The AI always draws, and never pays.
export function offerSylvan(state, who, before, left) {
  if (!left || state.over) return state;
  if (state.pendingChoice) return askLater(state, 'sylvan', { who, before, left }); // Chains of Mephistopheles is asking.
  const library = state[who].bf.find(c => c.drawStep === "sylvanLibrary");
  if (who === "o") return performDraws(state, who, numberOn(library, 0, 2), [{ id: "sylvanReturn", before, left: left - 1, toReturn: numberOn(library, 1, 2) }]);
  return createPendingChoice(state, {
    kind: 'sylvanDraw', controller: who, before, left: left - 1, sourceCardId: state[who].bf.find(c => c.drawStep === "sylvanLibrary")?.iid,
    prompt: 'Sylvan Library: you may draw two more cards',
    options: [{ id: 'DRAW', label: `Draw ${numberOn(library, 0, 2)}. Then put ${numberOn(library, 1, 2)} back, or pay ${numberOn(library, 2, 4)} life for each` }, { id: 'NO', label: 'No' }],
  });
}

export function sylvanReturn(state, who, { before, left, toReturn }) {
  const drawn = state[who].hand.filter(c => !before.includes(c.iid));
  if (!toReturn || !drawn.length || state.over) return offerSylvan(state, who, before, left);
  if (who === "o") {
    // It keeps a land while it is short of them, and otherwise the biggest spell that it can cast soon.
    const lands = state.o.bf.filter(isLand).length;
    const worth = c => (isLand(c) ? (lands < 4 ? 20 : 0) : c.cmc <= lands + 1 ? 5 + c.cmc : 1);
    const back = [...drawn].sort((a, b) => worth(a) - worth(b))[0];
    return sylvanReturn(putOnLibrary(state, who, back), who, { before, left, toReturn: toReturn - 1 });
  }
  const price = numberOn(state[who].bf.find(c => c.drawStep === "sylvanLibrary"), 2, 4);
  return createPendingChoice(state, {
    kind: 'sylvanReturn', controller: who, before, left, toReturn,
    prompt: `Sylvan Library: put a card back (${toReturn} to go)`,
    options: [
      ...drawn.map(c => ({ id: c.iid, label: c.name })),
      ...(state[who].life >= price ? [{ id: 'PAY', label: `Pay ${price} life instead` }] : []),
    ],
  });
}

/**
 * Ertai's Meddling: "At the beginning of each of that player's upkeeps, if that card is exiled, remove a delay counter
 * from it. If the card has no delay counters on it, the player puts it onto the stack as a copy of the original spell."
 */
function meddledReturn(state) {
  return (state.meddled ?? []).reduce((ns, held) => {
    const { item } = held;
    const who = item.caster;
    const owner = item.card.owner ?? who;
    if (who !== ns.active) return ns;
    const others = ns.meddled.filter(m => m !== held);
    if (!ns[owner].exile.some(c => c.iid === item.card.iid)) return { ...ns, meddled: others };
    if (held.left > 1) return { ...ns, meddled: ns.meddled.map(m => (m === held ? { ...m, left: m.left - 1 } : m)) };
    const back = { ...ns, meddled: others, [owner]: { ...ns[owner], exile: ns[owner].exile.filter(c => c.iid !== item.card.iid) } };
    return dlog({ ...back, stack: [...back.stack, item], priorityWindow: true, priorityPasser: null }, `${item.card.name} returns to the stack.`, 'effect');
  }, state);
}

export function putOnLibrary(state, who, card) {
  const ns = { ...state, [who]: { ...state[who], hand: state[who].hand.filter(c => c.iid !== card.iid), lib: [card, ...state[who].lib] } };
  return dlog(ns, `${who} puts a card on top of their library.`, "effect");
}

export function recolorAtRandom(state, iid) {
  const card = getBF(state, iid);
  if (!card) return state;
  const [color] = randomColor();
  const w = card.controller;
  const ns = recomputeTypeEffects({ ...state, [w]: { ...state[w], bf: state[w].bf.map(c => c.iid === iid ? { ...c, color } : c) } });
  return dlog(ns, `${card.name} becomes ${COLOR_WORDS[color]}.`, "effect");
}

export function skipDrawToFast(state, who) {
  const life = numberOn(state[who].bf.find(c => c.name === "Fasting"), 1, 2);
  return dlog(hurt(state, who, -life, "Fasting"), `${who} skips their draw (Fasting) -- gains ${life} life.`, "effect");
}

// Power Struggle: the player whose upkeep it is gives a random artifact, creature or
// land for a random permanent of the opponent's that shares one of those types with it.
export const EXCHANGED_KINDS = [isArt, isCre, isLand];

export const exchangeable = (state, who, source) => state[who].bf.filter(c => EXCHANGED_KINDS.some(is => is(c)) && !isProtectedFromSource(c, source, state));

export function exchangeAtRandom(state, source) {
  const who = state.active;
  const other = who === "p" ? "o" : "p";
  const given = pickRandom(exchangeable(state, who, source));
  const taken = given && pickRandom(exchangeable(state, other, source).filter(c => EXCHANGED_KINDS.some(is => is(c) && is(given))));
  if (!taken) return dlog(state, `${source.name}: there is nothing to exchange.`, "effect");
  const ns = changeControl(changeControl(state, given.iid, other), taken.iid, who);
  return checkLegendRule(recomputeTypeEffects(dlog(ns, `${source.name}: ${who} exchanges ${given.name} for ${taken.name}.`, "effect")));
}

// Mijae Djinn: "Whenever this creature attacks, flip a coin. If you lose the flip,
// remove this creature from combat and tap it."
/** Mogg Flunkies: "This creature can't attack or block alone." One of them, where it is the only creature to do so: its iid, or null. */
export function loneOf(state, iids) {
  const [only, ...others] = new Set(iids);
  const c = only && !others.length ? getBF(state, only) : null;
  return c?.needsCompany && !c.abilitiesLost ? c.iid : null;
}
/** Whoever attacks or blocks alone and can't goes back as the declaration ends, as if it had never been declared. */
function withoutLoners(state) {
  if (state.phase === PHASE.COMBAT_ATTACKERS) {
    const iid = loneOf(state, state.attackers ?? []);
    if (!iid) return state;
    const back = altered(outOfCombat(state, iid), iid, c => ({ tapped: c.tapped && hasKw(c, KEYWORDS.VIGILANCE.id, state), attackedThisTurn: undefined }));
    return dlog({ ...back, turnState: { ...back.turnState, attackedThisCombat: back.turnState.attackedThisCombat?.filter(id => id !== iid) } }, `${getBF(state, iid).name} can't attack alone.`, 'rule');
  }
  if (state.phase !== PHASE.COMBAT_BLOCKERS) return state;
  const iid = loneOf(state, Object.keys(state.blockers ?? {}));
  return iid ? dlog(outOfCombat(state, iid), `${getBF(state, iid).name} can't block alone.`, 'rule') : state;
}

export function flipForAttackers(state) {
  let ns = state;
  for (const iid of state.attackers) {
    const c = getBF(ns, iid);
    if (!c?.flipsToAttack) continue;
    let won;
    [ns, won] = flipFor(ns, c.controller, c.name);
    if (won) { ns = dlog(ns, `${c.name} wins the flip and attacks.`, "effect"); continue; }
    ns = tapPermanent(ns, c.controller, iid);
    ns = {
      ...ns, attackers: ns.attackers.filter(id => id !== iid),
      [c.controller]: { ...ns[c.controller], bf: ns[c.controller].bf.map(x => x.iid === iid ? { ...x, attacking: false, bandId: null } : x) },
    };
    ns = dlog(ns, `${c.name} loses the flip and is removed from combat.`, "effect");
  }
  return ns;
}

// --- PHASE ADVANCEMENT -------------------------------------------------------

export const PHASE_SEQ = PHASE_SEQUENCE;

export const PHASE_LBL = {
  [PHASE.UNTAP]:                  "Untap",
  [PHASE.UPKEEP]:                 "Upkeep",
  [PHASE.DRAW]:                   "Draw",
  [PHASE.MAIN_1]:                 "Main 1",
  [PHASE.COMBAT_BEGIN]:           "Cbt Begin",
  [PHASE.COMBAT_ATTACKERS]:       "Attackers",
  [PHASE.COMBAT_AFTER_ATTACKERS]: "After Atk",
  [PHASE.COMBAT_BLOCKERS]:        "Blockers",
  [PHASE.COMBAT_AFTER_BLOCKERS]:  "After Blk",
  [PHASE.COMBAT_DAMAGE]:          "Combat",
  [PHASE.COMBAT_END]:             "Cbt End",
  [PHASE.MAIN_2]:                 "Main 2",
  [PHASE.END]:                    "End",
  [PHASE.CLEANUP]:                "Cleanup",
};

export const COMBAT_PHASES = [
  PHASE.COMBAT_BEGIN,
  PHASE.COMBAT_ATTACKERS,
  PHASE.COMBAT_AFTER_ATTACKERS,
  PHASE.COMBAT_BLOCKERS,
  PHASE.COMBAT_AFTER_BLOCKERS,
  PHASE.COMBAT_DAMAGE,
  PHASE.COMBAT_END,
];

/** Defensive Maneuvers: who has to block and doesn't yet blocks the weakest attacker that it can. */
/** Magnetic Web: the creatures with magnet counters that are attacking. */
const magnetAttackers = state => (everyone(state).some(c => c.id === 'magnetic_web' && !c.abilitiesLost) ? state.attackers.filter(iid => getBF(state, iid)?.counters?.MAGNET > 0) : []);
export const forcedBlocks = state => (state.phase !== PHASE.COMBAT_BLOCKERS ? state
  : state[foeOf(state.active)].bf.filter(c => (underInvasion(state) || c.mustBlock ||(c.blocksIfAble && !c.abilitiesLost) || (c.counters?.MAGNET > 0 && magnetAttackers(state).length)) && isCre(c) && !blocksOf(state, c.iid).length).reduce((s, c) => {
    // Provoke and Watchdog: any attacker will do. Trumpeting Armodon, Crashing Boars and Magnetic Web name theirs.
    const pulled = c.counters?.MAGNET > 0 ? magnetAttackers(s) : [];
    const wanted = at => (pulled.length ? pulled.includes(at.iid) : typeof c.mustBlock !== 'string' || at.iid === c.mustBlock);
    const [foe] = s.attackers.map(iid => getBF(s, iid)).filter(at => at && wanted(at) && canBlockDuel(c, at, s[c.controller].bf, s)).sort((a, b) => getPow(a, s) - getPow(b, s));
    return foe ? reduceAction(dlog(s, `${c.name} has to block ${foe.name}.`, "combat"), { type: "DECLARE_BLOCKER", blId: c.iid, attId: foe.iid }) : s;
  }, state));

/**
 * Lemming: "If you declare attackers, Lemming attacks if able. If you declare blockers, Lemming blocks if able."
 * An ordinary declaration judges whether it is able to, and it never has to pay for it. It blocks the weakest attacker that it can.
 */
export function lemmingsJoin(state) {
  const attacks = state.phase === PHASE.COMBAT_ATTACKERS && state.attackers.length > 0;
  const fighters = state.phase === PHASE.COMBAT_BLOCKERS ? Object.keys(state.blockers ?? {}).map(iid => getBF(state, iid)?.controller) : [];
  let ns = state;
  const magnets = attacks && magnetAttackers(state).length; // Magnetic Web: the others attack too.
  for (const c of everyone(state).filter(x => ((x.joinsFights && !x.abilitiesLost) || (magnets && x.counters?.MAGNET > 0 && x.controller === state.active)) && !x.tapped)) {
    let joined = ns;
    if (attacks && c.controller === ns.active && !ns.attackers.includes(c.iid) && !c.enchantments?.some(e => e.mod?.cantAttackUnlessPay)) {
      joined = duelReducer(ns, { type: "DECLARE_ATTACKER", iid: c.iid });
      if (!joined.attackers.includes(c.iid)) continue;
    } else if (fighters.includes(c.controller) && !(c.iid in ns.blockers)) {
      const foe = ns.attackers.map(iid => getBF(ns, iid)).filter(at => at && canBlockDuel(c, at, ns[c.controller].bf, ns)).sort((a, b) => getPow(a, ns) - getPow(b, ns))[0];
      if (foe) joined = duelReducer(ns, { type: "DECLARE_BLOCKER", blId: c.iid, attId: foe.iid });
      if (!(c.iid in joined.blockers)) continue;
    } else continue;
    ns = dlog(joined, `${c.name} joins in.`, "effect");
  }
  return ns;
}

export function advPhase(s) {
if (s.stack && s.stack.length > 0) return s;
// The second combat damage step, after both could act since the first one. The phase stays.
if (s.turnState?.betweenStrikes) {
  const after = resolveCombat(s);
  return after.pendingChoice ? after : finishCombatDamagePostSteps(after);
}
s = withoutLoners(s);
const idx = PHASE_SEQ.indexOf(s.phase);
let next = PHASE_SEQ[(idx + 1) % PHASE_SEQ.length];

// Issue B14: skip AFTER_ATTACKERS, BLOCKERS, and AFTER_BLOCKERS when no attackers declared.
if (
  (next === PHASE.COMBAT_AFTER_ATTACKERS ||
   next === PHASE.COMBAT_BLOCKERS ||
   next === PHASE.COMBAT_AFTER_BLOCKERS) &&
  (!s.attackers || s.attackers.length === 0)
) {
  next = PHASE.MAIN_2;
}

const turnChange = next === PHASE.UNTAP;
// Time Vault: ask before the turn begins. The turn waits for the answer.
if (turnChange && !s.timeVaultAnswer) {
  const comingUp = ["p","o"].find(w => s[w].extraTurns > 0) ?? (s.active === "p" ? "o" : "p");
  const vault = comingUp === "p" && !s.p.skipTurns && tappedVaultOf(s, "p");
  if (vault) {
    return createPendingChoice(s, {
      kind: 'timeVaultSkip', controller: 'p', sourceCardId: vault.iid,
      prompt: 'Time Vault: you may skip your turn to untap it',
      options: [{ id: 'TAKE', label: 'Take the turn' }, { id: 'SKIP', label: 'Skip the turn and untap Time Vault' }],
    });
  }
}
let ns = { ...s, phase: next };

// Mana burns at every phase boundary (Classic rule per GDD Bug B6)
for (const w of ["p","o"]) ns = burnMana(ns, w, ns.ruleset);

// ON_COMBAT_BEGIN: fires once on the transition into PHASE.COMBAT_BEGIN --
// same unscoped-per-turn-cycle idiom as ON_END_STEP/ON_UPKEEP_START above.
// Battering Ram ("at the beginning of combat on your turn, this creature
// gains banding until end of combat").
if (next === PHASE.COMBAT_BEGIN) {
  ns = emitEvent(ns, { type: 'ON_COMBAT_BEGIN', payload: { activePlayer: ns.active } });
  ns = processTriggerQueue(ns);
  for (const johan of ns[ns.active].bf.filter(c => c.id === "johan" && !c.tapped && !c.abilitiesLost)) {
    ns = trigger(ns, { card: johan, controller: ns.active, run: 'johan', event: 'ON_COMBAT_BEGIN' }, { iid: johan.iid });
  }
}

// ON_ATTACKS_DECLARED: fires once when leaving COMBAT_ATTACKERS with at least one
// attacker committed -- the same boundary the B14 skip logic above uses to count
// declared attackers (s.attackers, pre-transition).
if (s.phase === PHASE.COMBAT_ATTACKERS && s.attackers && s.attackers.length > 0) {
  // Viashino Bey: "If this creature attacks, all creatures you control attack if able."
  if (s.attackers.some(iid => getBF(ns, iid)?.leadsCharge && !getBF(ns, iid).abilitiesLost)) {
    for (const c of ns[s.active].bf.filter(x => isCre(x) && !ns.attackers.includes(x.iid) && !attackPriceOf(ns, x))) {
      ns = duelReducer({ ...ns, phase: PHASE.COMBAT_ATTACKERS }, { type: "DECLARE_ATTACKER", iid: c.iid });
    }
  }
  // Okk: "This creature can't attack unless a creature with greater power also attacks."
  for (const iid of [...ns.attackers]) {
    const small = getBF(ns, iid);
    if (!small?.needsBigger || small.abilitiesLost || ns.attackers.some(id => id !== iid && getPow(getBF(ns, id), ns) > getPow(small, ns))) continue;
    ns = dlog(altered({ ...ns, attackers: ns.attackers.filter(id => id !== iid) }, iid, () => ({ attacking: false, tapped: false })), `${small.name} can't attack without a creature with greater power.`, 'rule');
  }
  s = { ...s, attackers: ns.attackers, [s.active]: ns[s.active] };
  ns = emitEvent(ns, { type: 'ON_ATTACKS_DECLARED', payload: { attackerIids: [...s.attackers], attackingPlayer: s.active, activePlayer: s.active } });
  // Caltrops: "Whenever a creature attacks", once for each one.
  for (const cardId of s.attackers) ns = emitEvent(ns, { type: 'ON_CREATURE_ATTACKS', payload: { cardId, attackingPlayer: s.active, activePlayer: s.active } });
  ns = processTriggerQueue(ns);
  for (const iid of s.attackers) {
    const att = getBF(s, iid);
    if (att?.tapped && !hasKw(att, KEYWORDS.VIGILANCE.id, s)) ns = shackle(ns, iid);
    ns = whenImprisonedActs(ns, iid);
  }
}

// Issue B11: auto-declare MUST_ATTACK creatures as attackers at start of declare-attackers step.
if (next === PHASE.COMBAT_ATTACKERS) {
  const activeWho = ns.active;
  // Snapshot eligibility before auto-declaring so we can distinguish "couldn't attack" from "chose not to" post-combat.
  const eligibleIids = ns[activeWho].bf
    .filter(c => c.keywords?.includes(KEYWORDS.MUST_ATTACK.id) && !c.tapped && !c.summoningSick && !attackBan(ns, c) && !attackPriceOf(ns, c))
    .map(c => c.iid);
  ns = { ...ns, turnState: { ...ns.turnState, mustAttackEligible: eligibleIids } };
  ns[activeWho].bf.forEach(c => {
    const mustAttack = c.keywords?.includes(KEYWORDS.MUST_ATTACK.id);
    if (mustAttack && !c.tapped && !c.summoningSick && !ns.attackers.includes(c.iid) && !attackBan(ns, c) && !attackPriceOf(ns, c)) {
      ns = {
        ...ns,
        attackers: [...ns.attackers, c.iid],
        turnState: { ...ns.turnState, attackedThisCombat: [...ns.turnState.attackedThisCombat, c.iid] },
        [activeWho]: {
          ...ns[activeWho],
          bf: ns[activeWho].bf.map(x => x.iid === c.iid
            ? { ...x, tapped: !hasKw(x, KEYWORDS.VIGILANCE.id, ns), attacking: true, mustAttack: true }
            : x
          ),
        },
      };
    }
  });
  // Frenzy: "All creatures attack each turn if able." Madness says that of its creature.
  const frenzied = everyone(ns).some(c => c.allAttack && !c.abilitiesLost);
  if (frenzied || ns[activeWho].bf.some(isMad)) {
    ns = { ...ns, [activeWho]: { ...ns[activeWho], bf: ns[activeWho].bf.map(c => ((frenzied || isMad(c)) && isCre(c) && !c.tapped && (!c.summoningSick || hasKw(c, KEYWORDS.HASTE.id, ns))
      && !heldByDefender(ns, c) && !attackBan(ns, c) ? { ...c, mustAttack: true } : c)) } };
  }
  // Oracle en-Vec: "the chosen creatures attack if able."
  for (const c of ordersNow(ns).flatMap(o => o.iids).map(iid => getBF(ns, iid)).filter(x => x?.controller === activeWho && !x.tapped && (!x.summoningSick || hasKw(x, KEYWORDS.HASTE.id, ns)))) {
    ns = altered(ns, c.iid, () => ({ mustAttack: true }));
  }
  // The victims of Nettling Imp and Siren's Call attack if they are able to, which an ordinary declaration
  // judges. Nobody has to pay a cost for it.
  for (const c of ns[activeWho].bf) {
    if (!c.mustAttack || ns.attackers.includes(c.iid) || c.attackCostSacLands || attackPriceOf(ns, c) || c.enchantments?.some(e => e.mod?.cantAttackUnlessPay)) continue;
    ns = duelReducer(ns, { type: "DECLARE_ATTACKER", iid: c.iid });
  }
}

if (s.phase === PHASE.COMBAT_ATTACKERS) ns = flipForAttackers(ns);
// High Treason: the traitor's controller picks blockers first.
if (next === PHASE.COMBAT_BLOCKERS) ns = (ns.turnState.traitors ?? []).reduce((acc, iid) => askLater(acc, 'betrayed', { iid }), ns);

// Rampage N: "whenever this creature becomes blocked, it gets +N/+N until
// end of turn for each creature blocking it beyond the first." Computed
// once, generically, when blocks lock in leaving COMBAT_BLOCKERS -- same
// keyword-driven-inline-scan idiom as the MUST_ATTACK auto-declare block
// above, not a named per-card trigger (every Rampage creature uses identical
// math, parameterized only by its `rampage` value). Static on Chromium,
// Marhault Elsdragon, Hunding Gjornersen; temporary (via eotBuffs) on
// Gabriel Angelfire -- see gabrielAngelfireUpkeep below. hasKw() (not a raw
// keywords-array check) is required here specifically so Gabriel's
// eotBuffs-granted Rampage is detected, same as any static Rampage card.
if (s.phase === PHASE.COMBAT_BLOCKERS) {
  // Elder Land Wurm: "When this creature blocks, it loses defender." It has it back in any other zone.
  for (const w of ["p", "o"]) {
    if (!ns[w].bf.some(c => c.losesDefenderOnBlock && c.iid in s.blockers)) continue;
    ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => c.losesDefenderOnBlock && c.iid in s.blockers
      ? { ...c, keywords: c.keywords.filter(kw => kw !== KEYWORDS.DEFENDER.id), printedWords: { keywords: c.keywords, ...c.printedWords } } : c) } };
  }
  // Giant Badger, Wall of Dust and Murk Dwellers trigger once blocks are final, before the damage.
  const blocking = new Set();
  const becameBlocked = new Set();
  // Okk: "This creature can't block unless a creature with greater power also blocks."
  for (const blId of Object.keys(s.blockers ?? {})) {
    const small = getBF(ns, blId);
    if (!small?.needsBigger || small.abilitiesLost || Object.keys(s.blockers).some(id => id !== blId && getBF(ns, id) && getPow(getBF(ns, id), ns) > getPow(small, ns))) continue;
    const { [blId]: _, ...rest } = ns.blockers;
    ns = dlog(altered({ ...ns, blockers: rest }, blId, () => ({ blocking: null })), `${small.name} can't block without a creature with greater power.`, 'rule');
    s = { ...s, blockers: rest, [small.controller]: ns[small.controller] };
  }
  // Phyrexian Colossus: "This creature can't be blocked except by three or more creatures."
  for (const id of s.attackers ?? []) {
    const big = getBF(ns, id);
    const on = Object.keys(s.blockers ?? {}).filter(blId => s.blockers[blId] === id);
    if (!big?.minBlockers || big.abilitiesLost || !on.length || on.length >= big.minBlockers) continue;
    const rest = Object.fromEntries(Object.entries(s.blockers).filter(([, attId]) => attId !== id));
    ns = on.reduce((acc, blId) => altered(acc, blId, () => ({ blocking: null })), dlog({ ...ns, blockers: rest }, `${big.name} can't be blocked by fewer than ${big.minBlockers} creatures.`, 'rule'));
    s = { ...s, blockers: rest, p: ns.p, o: ns.o };
  }
  for (const [blId, attId] of allBlocks(s)) {
    const bl = getBF(ns, blId);
    const att = getBF(ns, attId);
    // `first`: "Whenever this creature blocks" triggers once, however many creatures it blocks.
    if (bl && att) ns = emitEvent(ns, { type: 'ON_BLOCK', payload: { blockerId: blId, attackerId: attId, first: !blocking.has(blId), firstBlock: !becameBlocked.has(attId), who: bl.controller } });
    blocking.add(blId);
    becameBlocked.add(attId);
    if (bl?.onBlock === 'grow') {
      ns = trigger(ns, { card: bl, controller: bl.controller, run: 'grow' }, { iid: blId, buff: { power: 2, toughness: 2 }, message: `${bl.name} gets +2/+2 until end of turn.` });
    } else if (bl?.onBlock === 'banBlockedAttacker' && att) {
      ns = trigger(ns, { card: bl, controller: bl.controller, run: 'banAttack' }, { iid: attId, name: bl.name });
    }
  }
  // Dauthi Mindripper: "Whenever this creature attacks and isn't blocked"
  for (const attId of (s.attackers || [])) if (getBF(ns, attId) && !isBlocked(ns, attId)) ns = emitEvent(ns, { type: 'ON_UNBLOCKED', payload: { attackerId: attId } });
  ns = whenBlocksAreFinal(processTriggerQueue(ns));
  for (const attId of (s.attackers || [])) {
    const att = getBF(ns, attId);
    if (att?.onUnblocked === 'grow' && !isBlocked(ns, attId)) {
      ns = trigger(ns, { card: att, controller: att.controller, run: 'grow' }, { iid: attId, buff: { power: 2, scope: 'combat' }, message: `${att.name} gets +2/+0 until end of combat.` });
    }
    // Floral Spuzzem: "Whenever this creature attacks and isn't blocked, you may destroy target artifact ..."
    if (att?.id === 'floral_spuzzem' && !att.abilitiesLost && !isBlocked(ns, attId)) ns = trigger(ns, { card: att, controller: att.controller, run: 'spuzzem' }, { iid: attId });
    if (!att || !hasKw(att, KEYWORDS.RAMPAGE.id, ns)) continue;
    const blockerCount = allBlocks(s).filter(([, a]) => a === attId).length;
    if (blockerCount < 2) continue;
    const rampageN = (att.eotBuffs || []).find(b => typeof b.rampageBonus === 'number')?.rampageBonus ?? att.rampage ?? 0;
    if (!rampageN) continue;
    const bonus = rampageN * (blockerCount - 1);
    ns = trigger(ns, { card: att, controller: att.controller, run: 'grow', text: `Rampage ${rampageN}: +${bonus}/+${bonus} until end of turn, because ${blockerCount} creatures block it.` },
      { iid: attId, buff: { power: bonus, toughness: bonus }, message: `${att.name}'s Rampage ${rampageN} triggers: +${bonus}/+${bonus} until end of turn (blocked by ${blockerCount}).` });
  }
}

if (next === PHASE.COMBAT_END) {
  for (const iid of (ns.turnState.venomTargets ?? [])) {
    const who = ['p','o'].find(w => ns[w].bf.some(c => c.iid === iid));
    if (who) {
      const vic = ns[who].bf.find(c => c.iid === iid);
      ns = trigger(ns, { card: vic, controller: who, run: 'venom', text: "Venom destroys it at end of combat." }, { iid });
    }
  }
  ns = { ...ns, turnState: { ...ns.turnState, venomTargets: [] } };
  // End-of-combat delayed destroy: Abomination/Infernal Medusa/Cockatrice
  // ("destroy that creature at end of combat"), keyed off combat role rather
  // than a specific card -- populated by resolveCombat/DECLARE_BLOCKER when the
  // condition fires. Same idiom as venomTargets above (generalized to a
  // reusable field since three cards in this batch need the identical shape).
  // Adapted from Card-Forge/forge (a/abomination.txt, i/infernal_medusa.txt,
  // c/cockatrice.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  for (const iid of (ns.turnState.endOfCombatDestroy ?? [])) {
    const who = ['p','o'].find(w => ns[w].bf.some(c => c.iid === iid));
    if (who) {
      const c = ns[who].bf.find(x => x.iid === iid);
      ns = trigger(ns, { card: c, controller: who, run: 'destroy', text: "It is destroyed at end of combat, because of the creature it fought." },
        { iid, message: `${c.name} destroyed at end of combat.` });
    }
  }
  ns = { ...ns, turnState: { ...ns.turnState, endOfCombatDestroy: [] } };
  // Wall of Tears, Contempt
  for (const c of (ns.turnState.endOfCombatBounce ?? []).map(iid => getBF(ns, iid)).filter(Boolean)) {
    ns = trigger(ns, { card: c, controller: c.controller, run: 'returnToHand', text: "It returns to its owner's hand at end of combat." }, { iid: c.iid });
  }
  ns = { ...ns, turnState: { ...ns.turnState, endOfCombatBounce: [] } };
  ns = whenCombatEnds(ns);
  // Clockwork Beast: "At end of combat, if this creature attacked or blocked this
  // combat, remove a +1/+0 counter from it."
  for (const w of ['p', 'o']) {
    for (const c of ns[w].bf.filter(x => x.unwindsAfterCombat && x.counters?.P1P0 > 0
      && ns.turnState.foughtIids?.includes(x.iid))) {
      ns = trigger(ns, { card: c, controller: w, run: 'unwind', event: 'ON_COMBAT_END' }, { iid: c.iid });
    }
  }
  ns = { ...ns, turnState: { ...ns.turnState, foughtIids: [] } };
  // scope: 'combat' eotBuffs expire here rather than lingering to CLEANUP's
  // normal until-end-of-turn wipe -- Battering Ram's "gains banding until end
  // of combat" grant is narrower than the standard eotBuff lifetime. Default
  // (unscoped) eotBuffs are untouched and still expire at CLEANUP as before.
  // Adapted from Card-Forge/forge (b/battering_ram.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const changedBack = changesType(ns);
  for (const w of ['p', 'o']) {
    ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => c.eotBuffs?.some(b => b.scope === 'combat')
      ? { ...c, eotBuffs: c.eotBuffs.filter(b => b.scope !== 'combat') }
      : c) } };
  }
  if (changedBack) ns = recomputeTypeEffects(ns); // Jade Statue
  // End-of-combat delayed self-sacrifice: Time Elemental ("at end of combat,
  // sacrifice it and it deals 5 damage to you").
  // Adapted from Card-Forge/forge (t/time_elemental.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  for (const iid of (ns.turnState.endOfCombatSacrifice ?? [])) {
    const who = ['p','o'].find(w => ns[w].bf.some(c => c.iid === iid));
    if (who) {
      const c = ns[who].bf.find(x => x.iid === iid);
      ns = trigger(ns, { card: c, controller: who, run: 'sacrificeAndHurt', event: 'ON_COMBAT_END', targets: [who] }, { source: c, who, amount: 5 });
    }
  }
  ns = { ...ns, turnState: { ...ns.turnState, endOfCombatSacrifice: [] } };
  // Raging River: strip the pile assignments and side selections at end of combat.
  for (const w of ['p', 'o']) {
    ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c =>
      (c.riverSide || c.riverPile) ? { ...c, riverSide: undefined, riverPile: undefined } : c
    ) } };
  }
  // Reset the latch for the next combat (if it exists).
  ns = { ...ns, turnState: { ...ns.turnState, riverAppliedThisCombat: false } };
  ns = processTriggerQueue(ns);
  ns = checkDeath(ns);
}

// Beginning-of-end-step delayed effects: Rakalite returns to hand, Xenic
// Poltergeist's animated artifact reverts.
if (next === PHASE.END) {
  // Oracle en-Vec: "destroy each of the chosen creatures that didn't attack this turn." See destroyIfIdleAtEnd below.
  const done = ordersNow(ns);
  for (const iid of done.flatMap(o => o.iids)) ns = altered(ns, iid, () => ({ destroyIfIdleAtEnd: true }));
  if (done.length) ns = { ...ns, orders: ns.orders.filter(o => !done.includes(o)) };
  for (const w of ['p', 'o']) {
    for (const c of [...ns[w].bf].filter(x => x.returnToHandNextEnd)) {
      ns = trigger(ns, { card: c, controller: w, run: 'returnToHand', text: "It returns to its owner's hand at the beginning of the end step." }, { iid: c.iid });
    }
    for (const c of ns[w].bf.filter(x => x.standsInFor)) {
      ns = trigger(ns, { card: c, controller: w, run: 'standDown', text: "It is sacrificed at the beginning of the end step, and the creature it stands in for returns." }, { iid: c.iid });
    }
    // Corpse Dance: "Exile it at the beginning of the next end step."
    for (const c of ns[w].bf.filter(x => x.exileAtNextEnd)) {
      ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x => x.iid === c.iid ? { ...x, exileAtNextEnd: undefined } : x) } };
      ns = trigger(ns, { card: c, controller: w, run: 'exile', text: "It is exiled at the beginning of the end step." }, { iid: c.iid, message: `${c.name} is exiled.` });
    }
    // Apprentice Necromancer: "At the beginning of the next end step, sacrifice it."
    for (const c of ns[w].bf.filter(x => x.sacrificeAtNextEnd)) {
      ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x => x.iid === c.iid ? { ...x, sacrificeAtNextEnd: undefined } : x) } };
      ns = trigger(ns, { card: c, controller: w, run: 'sacrifice', text: "It is sacrificed at the beginning of the end step." }, { iid: c.iid, message: `${c.name} is sacrificed.` });
    }
    // Glyph of Destruction: "destroy it at the beginning of the next end step."
    for (const c of [...ns[w].bf].filter(x => x.destroyAtNextEnd)) {
      ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x => x.iid === c.iid ? { ...x, destroyAtNextEnd: false } : x) } };
      ns = trigger(ns, { card: c, controller: w, run: 'destroy', text: "It is destroyed at the beginning of the end step." },
        { iid: c.iid, message: `${c.name} is destroyed (delayed trigger).` });
    }
    // Nettling Imp: "Destroy it at the beginning of the next end step if it didn't attack this turn."
    for (const c of ns[w].bf.filter(x => x.destroyIfIdleAtEnd)) {
      ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x => x.iid === c.iid ? { ...x, destroyIfIdleAtEnd: undefined } : x) } };
      if (ns.turnState.attackedThisCombat?.includes(c.iid) || hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, ns)) continue;
      ns = trigger(ns, { card: c, controller: w, run: 'destroy', text: "It is destroyed, because it didn't attack this turn." },
        { iid: c.iid, message: `${c.name} is destroyed for not attacking.` });
    }
    // Berserk: "At the beginning of the next end step, destroy that creature if
    // it attacked this turn."
    for (const c of [...ns[w].bf].filter(x => x.berserked)) {
      ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x => x.iid === c.iid ? { ...x, berserked: false } : x) } };
      if (!ns.turnState.attackedThisCombat?.includes(c.iid)) continue;
      ns = trigger(ns, { card: c, controller: w, run: 'berserkEnds', text: "Berserk destroys it, because it attacked this turn." }, { iid: c.iid });
    }
  }
  // Infinite Authority: "At the beginning of the next end step, if that creature was destroyed this way, put a +1/+1
  // counter on the first creature."
  for (const { hostIid, card } of ns.turnState.authorityWon ?? []) {
    if (getBF(ns, hostIid)) ns = trigger(ns, { card, controller: card.controller, run: 'addCounter' }, { iid: hostIid, kind: 'P1P1' });
  }
  ns = { ...ns, turnState: { ...ns.turnState, authorityWon: undefined } };
  // Rukh Egg: "create a 4/4 red Bird creature token with flying at the
  // beginning of the next end step." Rukh Egg itself is already dead by the
  // time this runs, so the pending token is queued state-side (see
  // queueEndStepToken in resolveTriggeredEffect) rather than living on the card.
  // Adapted from Card-Forge/forge (r/rukh_egg.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  for (const pending of (ns.pendingEndStepTokens ?? [])) {
    const tokenDef = TOKEN_DB.find(t => t.tokenId === pending.tokenId);
    ns = trigger(ns, { card: delayedSource(ns, 'rukh_egg'), controller: pending.controller, run: 'createTokens' },
      { ...pending, message: `Creates ${pending.count}x ${tokenDef?.name ?? 'token'} (delayed trigger).` });
  }
  ns = { ...ns, pendingEndStepTokens: [] };
  // ON_END_STEP: unscoped, like ON_UPKEEP_START -- fires once per turn cycle for
  // the turn's active player (this engine has a single END phase per turn, not a
  // separate end step per player). Khabál Ghoul.
  // Lifeline: "return the first card to the battlefield ... at the beginning of the next end step."
  for (const iid of ns.turnState.lifelines ?? []) {
    const owner = ['p', 'o'].find(x => ns[x].gy.some(c => c.iid === iid));
    if (owner) ns = zMove(dlog(ns, `Lifeline returns ${ns[owner].gy.find(c => c.iid === iid).name}.`, 'effect'), iid, owner, owner, 'bf');
  }
  ns = { ...ns, turnState: { ...ns.turnState, lifelines: undefined } };
  ns = emitEvent(ns, { type: 'ON_END_STEP', payload: { activePlayer: ns.active } });
  ns = processTriggerQueue(ns);
  // Voodoo Doll: "At the beginning of your end step, if this artifact is
  // untapped, destroy this artifact and it deals damage to you equal to the
  // number of pin counters on it."
  for (const c of [...ns[ns.active].bf].filter(x => x.id === "voodoo_doll" && !x.tapped)) {
    ns = trigger(ns, { card: c, controller: ns.active, run: 'voodooDoll', event: 'ON_END_STEP', targets: [ns.active] }, { source: c, who: ns.active });
  }
  // Hot Potato: "At the beginning of your end step, target opponent gains control of Hot Potato and puts a charge counter on it."
  for (const c of ns[ns.active].bf.filter(x => x.passedOn && !x.abilitiesLost)) {
    ns = trigger(ns, { card: c, controller: ns.active, run: 'passOn', event: 'ON_END_STEP' }, { iid: c.iid });
  }
}

if (next === PHASE.COMBAT_DAMAGE) {
ns = resolveCombat(ns);
// A choice of how to divide damage is pending (see getNextDamageChoice
// in resolveCombat) -- combat hasn't actually resolved yet. Stay here; once
// RESOLVE_CHOICE answers it, that handler re-invokes resolveCombat and runs
// finishCombatDamagePostSteps itself once combat truly finishes.
if (ns.pendingChoice) return ns;
return finishCombatDamagePostSteps(ns);
}

if (turnChange) {
// So does Tangle Kelp, at whether the creature attacked.
const attacked = c => Boolean(ns.turnState.attackedThisCombat?.includes(c.iid));
if (ns[ns.active].bf.some(c => Boolean(c.attackedLastTurn) !== attacked(c))) {
  ns = { ...ns, [ns.active]: { ...ns[ns.active], bf: ns[ns.active].bf.map(c => ({ ...c, attackedLastTurn: attacked(c) || undefined })) } };
}
// Arboria looks back at each player's last turn.
if (Boolean(ns[ns.active].busyLastTurn) !== Boolean(ns.turnState.didSomething)) {
  ns = { ...ns, [ns.active]: { ...ns[ns.active], busyLastTurn: Boolean(ns.turnState.didSomething) } };
}
const whoExtra = ["p","o"].find(w => ns[w].extraTurns > 0);
if (whoExtra) {
ns = { ...ns, [whoExtra]: { ...ns[whoExtra], extraTurns: ns[whoExtra].extraTurns - 1 } };
ns = dlog(ns, `${whoExtra} takes an extra turn!`, "info");
} else {
const nx = ns.active === "p" ? "o" : "p";
ns = { ...ns, active: nx };
ns = dlog(ns, `-- Turn ${ns.turn + 1} — ${nx} --`, "phase");
}
ns = { ...ns, turn: ns.turn + 1, landsPlayed: 0, attackers: [], blockers: {}, ...(ns.alsoBlocks && { alsoBlocks: {} }), spellsThisTurn: 0,
  turnState: { ...ns.turnState, muted: undefined, voids: undefined, noEvasion: undefined, traitors: undefined, stayBlocked: undefined, waltzed: undefined, lifeDoubled: undefined, sorceries: undefined, martyrs: undefined, drewInDrawStep: undefined, creatureHits: undefined, shrieks: undefined, killers: undefined, fights: undefined, lastBlocks: undefined, glyphsOfLife: undefined, glyphsOfDoom: undefined, authority: undefined, didSomething: undefined, noAttacks: undefined, tabernacleSettled: undefined, damageTakers: undefined, instantsCast: undefined, spellsCast: undefined, muck: undefined, carpets: undefined, undamped: undefined, fell: undefined, falter: undefined, hurtWho: undefined, discardedValue: undefined, rods: undefined, manaExplosions: undefined, tappedBasics: undefined, lastAttackers: [], sengirDamagedIids: [], powerSurgeUntappedCount: 0, attackedThisCombat: [], mustAttackEligible: [], venomTargets: [], combatDamageShares: {}, bandOf: {} } };
// Meditate: "You skip your next turn."
while (ns[ns.active].skipTurns > 0) {
  const who = ns.active;
  ns = dlog({ ...ns, active: foeOf(who), turn: ns.turn + 1, [who]: { ...ns[who], skipTurns: ns[who].skipTurns - 1 } }, `${who} skips their turn.`, "effect");
}
// Time Vault: "If you would begin your turn while this artifact is tapped,
// you may skip that turn instead. If you do, untap this artifact."
// The player was asked at the top of advPhase. The AI always skips.
// Adapted from Card-Forge/forge (t/time_vault.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
{
  const tappedVault = tappedVaultOf(ns, ns.active);
  const skips = ns.active === "o" || ns.timeVaultAnswer === "SKIP";
  ns = { ...ns, timeVaultAnswer: undefined };
  if (tappedVault && skips) {
    ns = { ...ns, [ns.active]: { ...ns[ns.active], bf: ns[ns.active].bf.map(x => x.iid === tappedVault.iid ? { ...x, tapped: false } : x) } };
    ns = dlog(ns, `${ns.active} skips their turn (Time Vault) -- Time Vault untaps.`, "effect");
    const nx2 = ns.active === "p" ? "o" : "p";
    ns = { ...ns, active: nx2, turn: ns.turn + 1 };
  }
}
// Island Sanctuary: protection lasts "until your next turn" -- cleared once
// that player's own turn comes back around.
if (ns[ns.active].islandSanctuaryProtected) {
  ns = { ...ns, [ns.active]: { ...ns[ns.active], islandSanctuaryProtected: false } };
}
// So does what keeps a Firestorm Phoenix from being cast again.
if (ns[ns.active].grounded) ns = { ...ns, [ns.active]: { ...ns[ns.active], grounded: undefined } };
{
const allBF_s = [...ns.p.bf, ...ns.o.bf];
// Power Surge: snapshot untapped land count before untapping (SYSTEMS.md S20, Option A)
const powerSurgeOnField = ns[ns.active].bf.some(c => c.name === "Power Surge") ||
                          ns[ns.active === "p" ? "o" : "p"].bf.some(c => c.name === "Power Surge");
if (powerSurgeOnField) {
  ns = { ...ns, turnState: { ...ns.turnState, powerSurgeUntappedCount: ns[ns.active].bf.filter(c => isLand(c) && !c.tapped).length } };
}
// Manaddiction counts the "different types of tapped basic lands they controlled at the beginning of that turn".
if (allBF_s.some(x => x.upkeep === "manaddictionUpkeep")) {
  const tapped = ns[ns.active].bf.filter(c => c.tapped);
  ns = { ...ns, turnState: { ...ns.turnState, tappedBasics: new Set(tapped.map(basicTypeOf).filter(Boolean)).size } };
}
const meekstoneOut = allBF_s.some(x => x.id === "meekstone" || (x.keepsStrongTapped && !x.abilitiesLost)); // Marble Titan
const winterOrbOut = allBF_s.some(x => x.id === "winter_orb" && !x.tapped);
const smokeOut     = allBF_s.some(x => x.id === "smoke");
// Damping Field: "Players can't untap more than one artifact during their untap
// steps." Same per-turn-counter idiom as winterOrbOut (lands) / smokeOut (creatures).
// Adapted from Card-Forge/forge (d/damping_field.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
const dampingFieldOut = allBF_s.some(x => x.id === "damping_field");
// Magnetic Mountain: "Blue creatures don't untap during their controllers'
// untap steps." Adapted from Card-Forge/forge (m/magnetic_mountain.txt),
// GPL-3.0. See THIRD_PARTY_NOTICES.md.
const magneticMountainOut = allBF_s.some(x => x.id === "magnetic_mountain");
// Arena of the Ancients: "Legendary creatures don't untap during their controllers' untap steps."
const arenaOut = allBF_s.some(x => x.id === "arena_of_the_ancients");
const alarmOut = allBF_s.some(x => x.creaturesSleep && !x.abilitiesLost); // Intruder Alarm
// Stasis: "Players skip their untap steps." Gates the entire per-active-player
// untap bf.map below -- untapping, summoning-sickness-clear, and damage-clear
// are conflated into a single step in this engine (existing untap-step
// simplification, not new here), so skipping the map skips all three at once.
const stasisOut = allBF_s.some(x => x.id === "stasis");
// Ashnod's Battle Gear / Tawnos's Weaponry: "You may choose not to untap this
// during your untap step." Only relevant while tapped with an active
// while-tapped bonus in play (whileTappedPump) -- no reason to skip untapping
// otherwise. Computed from the pre-untap bf snapshot so the .map() below stays
// a pure per-card transform.
// optionalUntapAlways (Phyrexian Gremlins): same "you may choose not to untap"
// idiom as whileTappedPump (Ashnod's Battle Gear/Tawnos's Weaponry) but with no
// P/T-pump precondition -- the creature just always may decline.
// Adapted from Card-Forge/forge (p/phyrexian_gremlins.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
// Giant Turtle: "This creature can't attack if it attacked during your last turn."
ns = { ...ns, [ns.active]: { ...ns[ns.active], bf: ns[ns.active].bf.map(c => c.restsAfterAttacking
  ? { ...c, resting: Boolean(c.attackedThisTurn), attackedThisTurn: false } : c.upkeep === "fidgetUpkeep" ? { ...c, beganTurnUntapped: !c.tapped } : c) } };
if (stasisOut) {
  ns = dlog(ns, `Stasis: ${ns.active} skips their untap step.`, "effect");
} else {
const optionalUntapTargets = ns[ns.active].bf.filter(c => c.optionalUntap && c.tapped && (c.whileTappedPump || c.optionalUntapAlways) && !holdsNobody(ns, c));
// Tawnos's Coffin: snapshot pre-untap tapped state for cards this map is
// about to process, so a tapped -> untapped transition within this same
// automatic pass can be detected below (insertion point 1 of 2 -- see
// docs/ENGINE_CONTRACT_SPEC.md -- Tawnos's Coffin Exile/Return). Scoped to
// id === 'tawnos_coffin' with exiledCreatureIid set; inert for every other
// permanent.
const sleepers = everyone(ns).filter(c => c.sleepers && !c.abilitiesLost);
// Choke: "Islands don't untap during their controllers' untap steps."
const choked = everyone(ns).filter(c => c.holdsLands && !c.abilitiesLost).map(c => c.holdsLands);
const preUntapCoffins = ns[ns.active].bf.filter(c => c.id === 'tawnos_coffin' && c.tapped && c.exiledCreatureIid);
const tappedBefore = ns[ns.active].bf.filter(c => c.tapped).map(c => c.iid);
ns = { ...ns, [ns.active]: { ...ns[ns.active], bf: ns[ns.active].bf.map(c => {
const base = { ...c, summoningSick:false };
// Island Fish Jasconius / Leviathan / Time Vault / Mana Vault / Basalt Monolith: "doesn't untap during your
// untap step" -- only untaps via an explicit pay-cost action (payToUntapSelf
// upkeep case, or Time Vault's extra-turn ability), never automatically here.
// Adapted from Card-Forge/forge (i/island_fish_jasconius.txt, l/leviathan.txt,
// t/time_vault.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
// Venarian Gold / Cocoon: same "doesn't untap normally" shape, but gated by a
// counter instead of a static flag -- Venarian Gold checks the creature's own
// SLEEP counter, Cocoon checks its attached Aura's own PUPA counter (counters
// on the Aura record itself, not the creature -- see the Cocoon ETB block in
// the "enchantCreature" case above).
// Glyph of Delusion, and Tangle Kelp on a creature that attacked during its controller's last turn.
// Drought holds an Island until something else untaps it.
if (c.parched) return { ...base, parched: c.tapped || undefined };
if (choked.some(type => isLandOf(c, type))) return base;
// Back to Basics: "Nonbasic lands don't untap during their controllers' untap steps."
if (isLand(c) && !c.subtype?.includes('Basic') && allBF_s.some(x => x.locksNonbasics && !x.abilitiesLost)) return base;
if (c.skipNextUntap && !isCre(c)) return { ...base, skipNextUntap: false }; // Cinder Marsh
if (c.counters?.GLYPH > 0 || (c.attackedLastTurn && c.enchantments?.some(e => e.mod?.tangled))) return base;
if (c.doesNotUntapNormally || (c.counters?.SLEEP || 0) > 0 || c.enchantments?.some(e => e.name === "Cocoon" && (e.counters?.PUPA || 0) > 0)) return base;
if (c.holdsIids?.some(iid => getBF(ns, iid)?.controller === c.controller) && !c.abilitiesLost) return base; // Thief of Baghdad
if (isCre(c)) {
// Barl's Cage: skip this creature's untap once, then clear the flag.
if (c.skipNextUntap) return { ...base, skipNextUntap: false };
if (c.lockedByIid && getBF(ns, c.lockedByIid)?.tapped) return base; // Thalakos Dreamsower
if (c.lockedWhileThere && getBF(ns, c.lockedWhileThere)) return base; // Somnophore
// Telekinesis: doesn't untap during its controller's next two untap steps.
if (c.untapStepsSkipRemaining > 0) return { ...base, untapStepsSkipRemaining: c.untapStepsSkipRemaining - 1 };
if (meekstoneOut && getPow(c, ns) >= 3) return base;
if (magneticMountainOut && hasColor(c, "U")) return base;
if (arenaOut && isLegendary(c)) return base;
if (alarmOut) return base;
// Walking Dream: "doesn't untap during your untap step if an opponent controls two or more creatures."
if (c.sleepsAgainst && !c.abilitiesLost && ns[foeOf(c.controller)].bf.filter(isCre).length >= c.sleepsAgainst) return base;
// Paralyze: doesn't untap here, only when its controller pays {4} in the upkeep (auraUpkeep)
if (c.paralyzed || c.counters?.PARALYSIS > 0 || c.enchantments?.some(e => e.mod?.paralyzed || e.mod?.staysTapped)) return base; // staysTapped: Shackles
// Weakstone, Lucky Number, Python and its prey
if (sleepers.some(src => sleepsBy(ns, src, c)) || isPrey(ns, c)) return base;
if (c.optionalUntap && c.optionalUntapAlways && !holdsNobody(ns, c)) return base; // stays tapped; choice queued below
return { ...base, tapped:false };
}
if (c.optionalUntap && c.tapped && (c.whileTappedPump || c.optionalUntapAlways)) return base; // stays tapped; choice queued below
// Phyrexian Gremlins: locked artifact doesn't untap while the locking
// creature remains tapped.
if (c.lockedByIid) {
  const locker = [...ns.p.bf, ...ns.o.bf].find(x => x.iid === c.lockedByIid);
  if (locker && locker.tapped) return base;
}
return { ...base, tapped:false };
}) } };
// Winter Orb, Smoke and Damping Field: no more than one land, creature or artifact untaps. The player chooses which,
// if that makes a difference. The AI takes its strongest creature, and otherwise what cost the most.
// How many may untap: one, unless the card's number has been changed.
const limitOf = (id, printed = 1) => Math.min(...allBF_s.filter(x => x.id === id).map(x => numberOn(x, 0, printed)));
// Static Orb: "As long as this artifact is untapped, players can't untap more than two permanents during their untap steps."
const staticOrbOut = allBF_s.some(x => x.id === "static_orb" && !x.tapped && !x.abilitiesLost);
const untapLimits = [staticOrbOut && ["Static Orb", () => true, limitOf("static_orb", 2)], winterOrbOut && ["Winter Orb", isLand, 1],smokeOut && ["Smoke", isCre, limitOf("smoke")], dampingFieldOut && ["Damping Field", isArt, limitOf("damping_field")]].filter(Boolean);
const wasTapped = new Set(tappedBefore);
// Storage Matrix: "each player chooses artifact, creature, or land during their untap step." Only that type untaps.
if (allBF_s.some(x => x.storageMatrix && !x.tapped && !x.abilitiesLost)) {
  const w = ns.active;
  const freed = ns[w].bf.filter(c => !c.tapped && wasTapped.has(c.iid));
  const types = { artifact: isArt, creature: isCre, land: isLand };
  const worth = c => 1 + (isCre(c) ? getPow(c, ns) + getTou(c, ns) : c.cmc ?? 0);
  const [best] = Object.values(types).map(is => ({ is, sum: freed.filter(is).reduce((sum, c) => sum + worth(c), 0) })).sort((a, b) => b.sum - a.sum);
  // The player is asked if it makes a difference. Everything waits, tapped, for the answer. The AI takes what is worth most.
  const asks = w === "p" && freed.some(c => !Object.values(types).every(is => is(c) === is(freed[0])));
  const stays = new Set(freed.filter(c => asks || !best.is(c)).map(c => c.iid));
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => (stays.has(c.iid) ? { ...c, tapped: true } : c)) } };
  // What Winter Orb and its like allow of the chosen type.
  const caps = Object.fromEntries(Object.entries(types).map(([type, is]) => [type, Math.min(...untapLimits.filter(([name, limited]) => limited === is || name === "Static Orb").map(l => l[2]))]));
  if (asks) ns = queueUpkeepChoice(ns, { cardName: "Storage Matrix", handlerKey: "matrix", iids: freed.map(c => c.iid), caps });
}
for (const [cardName, limited, limit] of untapLimits) {
  const w = ns.active;
  const freed = ns[w].bf.filter(c => limited(c) && !c.tapped && wasTapped.has(c.iid));
  if (freed.length <= limit) continue;
  const looksOf = c => [c.name, c.enchantments?.length ? c.iid : '', isCre(c) ? c.iid : ''].join();
  const choices = freed.filter((c, i) => freed.findIndex(x => looksOf(x) === looksOf(c)) === i);
  const worth = c => (isCre(c) ? getPow(c, ns) + getTou(c, ns) : c.cmc ?? 0);
  const asks = w === "p" && choices.length > 1;
  const best = new Set(asks ? [] : [...freed].sort((a, b) => worth(b) - worth(a)).slice(0, limit).map(c => c.iid));
  const stays = new Set(freed.map(c => c.iid).filter(iid => !best.has(iid)));
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => (wasTapped.has(c.iid) ? { ...c, tapped: c.tapped || stays.has(c.iid) } : c)) } };
  if (asks) ns = queueUpkeepChoice(ns, { cardName, handlerKey: "untapOne", iids: freed.map(c => c.iid), left: limit });
}
// Tawnos's Coffin: insertion point 1 of 2 -- if the automatic pass above
// untapped a coffin that has an exiled creature on file, return it now. See
// docs/ENGINE_CONTRACT_SPEC.md -- Tawnos's Coffin Exile/Return.
for (const coffin of preUntapCoffins) {
  const afterCoffin = ns[ns.active].bf.find(c => c.iid === coffin.iid);
  if (afterCoffin && !afterCoffin.tapped) {
    ns = tawnosCoffinReturn(ns, afterCoffin);
  }
}
if (ns.active === 'p') {
  for (const t of optionalUntapTargets) {
    ns = queueUpkeepChoice(ns, { cardName: t.name, handlerKey: 'optionalUntap', iid: t.iid });
  }
}
// Opponent auto-decide: keep the bonus (decline to untap), handled implicitly
// above by leaving it tapped -- no per-player yes/no UI exists for a
// non-player controller (same convention as Brainwash/Hasran Ogress elsewhere
// in this file). Since the ability was activated in the first place because
// the bonus is worth having, staying tapped is assumed the better line.
}
}
}

if (next === PHASE.UPKEEP) {
// "Until your next upkeep" is over.
const lapses = b => b.until === ns.active;
for (const w of ["p", "o"]) {
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => {
    const { until, ...before } = c.animatedFrom ?? {}; // Xenic Poltergeist
    const back = until === ns.active ? { ...c, ...before, animatedFrom: undefined } : c;
    return back.eotBuffs?.some(lapses) ? { ...back, eotBuffs: back.eotBuffs.filter(b => !lapses(b)) } : back;
  }) } };
}
ns = emitEvent(ns, { type: 'ON_UPKEEP_START', payload: { activePlayer: ns.active } });
ns = processTriggerQueue(ns);
ns = meddledReturn(ns);
// Hazezon Tamar: "create X Sand Warrior tokens at the beginning of your next
// upkeep." Drained here (filtered to the entering player's own upkeep, not
// every upkeep) rather than PHASE.END like Rukh Egg's pendingEndStepTokens,
// since Hazezon's delayed trigger is upkeep-scoped, not end-step-scoped.
const hazezonPending = (ns.pendingUpkeepTokens || []).filter(p => p.controller === ns.active);
if (hazezonPending.length) {
  for (const pending of hazezonPending) {
    ns = trigger(ns, { card: delayedSource(ns, 'hazezon_tamar'), controller: pending.controller, run: 'createTokens' },
      { ...pending, message: `Creates ${pending.count}x Sand Warrior token(s) (Hazezon Tamar, delayed trigger).` });
  }
  ns = { ...ns, pendingUpkeepTokens: (ns.pendingUpkeepTokens || []).filter(p => p.controller !== ns.active) };
}
// Giant Slug: "choose a basic land type. This creature gains landwalk of the
// chosen type until the end of that turn." Drained here like Hazezon Tamar's
// pendingUpkeepTokens above -- filtered to the correct player's own upkeep.
// Presents a basicLandTypeChoice (same request shape as Phantasmal Terrain)
// rather than auto-picking, since the choice is the player's; RESOLVE_CHOICE's
// grantsLandwalkEOT branch applies the eotBuffs keyword grant once answered.
// Adapted from Card-Forge/forge (g/giant_slug.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
const giantSlugPending = (ns.pendingUpkeepLandwalk || []).filter(p => p.controller === ns.active);
if (giantSlugPending.length) {
  for (const pending of giantSlugPending) {
    const slug = ns[pending.controller].bf.find(c => c.iid === pending.sourceIid);
    if (!slug) continue;
    ns = createPendingChoice(ns, {
      sourceCardId: pending.sourceIid,
      controller: pending.controller,
      kind: 'basicLandTypeChoice',
      targetIid: pending.sourceIid,
      grantsLandwalkEOT: true,
      options: [
        { id: 'Plains', label: 'Plains' },
        { id: 'Island', label: 'Island' },
        { id: 'Swamp', label: 'Swamp' },
        { id: 'Mountain', label: 'Mountain' },
        { id: 'Forest', label: 'Forest' },
      ],
    });
  }
  ns = { ...ns, pendingUpkeepLandwalk: (ns.pendingUpkeepLandwalk || []).filter(p => p.controller !== ns.active) };
}
// Bog Orcs: "... until the beginning of your next upkeep."
const drained = everyone(ns).filter(c => c.swampFor?.includes(ns.active));
if (drained.length) ns = recomputeTypeEffects(drained.reduce((s, c) => altered(s, c.iid, x => ({ swampFor: x.swampFor.filter(w => w !== ns.active) })), ns));
// Distracting Imp: "Return that card to the battlefield under its owner's control at the beginning of your next upkeep."
for (const w of ["p", "o"]) {
  for (const c of (ns[w].exile ?? []).filter(x => x.backInUpkeepOf === ns.active)) {
    ns = trigger(ns, { card: c, controller: ns.active, run: 'comeBack', text: "It returns to the battlefield (Distracting Imp)." }, { iid: c.iid, owner: w });
  }
}
ns = upkeepAbilities(ns);
}
return enterPhase(ns, next);
}

// The rest of what happens on entering a phase. advPhase has done everything up to the upkeep abilities.
export function enterPhase(ns, next) {
// Eladamri's Vineyard: "At the beginning of each player's first main phase".
if (next === PHASE.MAIN_1) ns = emitEvent(manaSurge(ns), { type: 'ON_FIRST_MAIN', payload: { activePlayer: ns.active } });
if (next === PHASE.MAIN_2) ns = emitEvent(ns, { type: 'ON_SECOND_MAIN', payload: { activePlayer: ns.active } }); // Carpet of Flowers
if ((next === PHASE.MAIN_1 || next === PHASE.MAIN_2) && ns[ns.active].drainedMana?.length) {
  const who = ns.active;
  const { drainedMana } = ns[who];
  ns = { ...ns, [who]: { ...ns[who], drainedMana: undefined } };
  for (const { source, amount } of drainedMana) {
    ns = trigger(ns, { card: source, controller: who, run: 'drainedMana', text: "At the beginning of your next main phase, add {C} for the mana value of the spell that this countered." }, { who, source, amount });
  }
}
if (next === PHASE.UPKEEP) {
// Nether Shadow: "At the beginning of your upkeep, if this card is in your
// graveyard with three or more creature cards above it, you may put this card
// onto the battlefield." Checked separately from the switch above (that loop
// only scans the battlefield) since this card acts from the graveyard.
// "Above it" = added to the graveyard after it (higher array index, since new
// discards are pushed to the end). SIMPLIFICATION: auto-returns when eligible
// -- no "you may" UI decision, matching other such upkeep effects' convention.
// Adapted from Card-Forge/forge (n/nether_shadow.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
for (const w of ["p","o"]) {
  if (w !== ns.active) continue;
  const gy = ns[w].gy;
  const idx = gy.findIndex(x => x.id === "nether_shadow");
  if (idx >= 0 && gy.slice(idx + 1).filter(isCre).length >= 3) {
    ns = trigger(ns, { card: gy[idx], controller: w, run: 'netherShadow' }, { who: w, iid: gy[idx].iid });
  }
}
for (const eve of (ns[ns.active].exile ?? []).filter(c => c.counters?.SCREAM > 0)) {
  ns = trigger(ns, { card: eve, controller: ns.active, run: 'scream', event: 'ON_UPKEEP_START' }, { who: ns.active, iid: eve.iid });
}
if (ns.fogActive) ns = { ...ns, fogActive: false };
// Power Struggle, after the upkeep costs of whoever controlled each permanent until now.
for (const struggle of [...ns.p.bf, ...ns.o.bf].filter(c => c.id === "power_struggle")) {
  ns = trigger(ns, { card: struggle, controller: struggle.controller, run: 'exchangeAtRandom' }, { source: struggle });
}
// The rule of some dungeons (docs/SYSTEMS.md S9.5) is one more of them, on nobody's side. It keeps quiet if it can do nothing.
if (ns.dungeonMod === "POWER_STRUGGLE") {
  const rule = { ...getCardById("power_struggle"), iid: "dungeon_rule", controller: ns.active };
  if (EXCHANGED_KINDS.some(is => exchangeable(ns, "p", rule).some(is) && exchangeable(ns, "o", rule).some(is))) {
    const others = ns.triggerQueue.length;
    ns = trigger(ns, { card: rule, controller: ns.active, run: 'exchangeAtRandom' }, { source: rule });
    // At the bottom of the stack, so that it resolves last.
    ns = { ...ns, triggerQueue: [...ns.triggerQueue.slice(others), ...ns.triggerQueue.slice(0, others)] };
  }
}
}

if (next === PHASE.DRAW) {
// Mana Vault: "At the beginning of your draw step, if this artifact is tapped,
// it deals 1 damage to you."
for (const vault of ns[ns.active].bf.filter(c => c.id === "mana_vault" && c.tapped)) {
  ns = triggerDamage(ns, vault, ns.active, ns.active, 1, { event: 'ON_DRAW_STEP' });
}
// Shylock's Mazer: "you lose life equal to the number of charge counters on" it.
for (const mazer of ns[ns.active].bf.filter(c => c.chargesLife && c.counters?.CHARGE > 0 && !c.abilitiesLost)) {
  ns = trigger(ns, { card: mazer, controller: ns.active, run: 'loseLife', event: 'ON_DRAW_STEP', targets: [ns.active] }, { who: ns.active, amount: mazer.counters.CHARGE, name: mazer.name });
}
// Armageddon Clock: "At the beginning of your draw step, this artifact deals damage equal
// to the number of doom counters on it to each player."
for (const clock of ns[ns.active].bf.filter(c => c.id === "armageddon_clock" && c.counters?.DOOM > 0)) {
  ns = trigger(ns, { card: clock, controller: ns.active, run: 'hurtPlayers', event: 'ON_DRAW_STEP', targets: ["p", "o"] }, { source: clock, amount: clock.counters.DOOM });
}
// Nafs Asp: "...that player loses 1 life at the beginning of their next draw
// step unless they pay {1} before that draw step." SIMPLIFICATION: auto-pays
// when affordable (same convention as other such "unless you pay" effects).
// Adapted from Card-Forge/forge (n/nafs_asp.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (ns[ns.active].pendingDrainAtNextDraw > 0) {
  const n = ns[ns.active].pendingDrainAtNextDraw;
  for (let i = 0; i < n; i++) {
    if (canPay(ns[ns.active].mana, "1")) {
      ns = { ...ns, [ns.active]: { ...ns[ns.active], mana: payMana(ns[ns.active].mana, "1") } };
    } else {
      ns = trigger(ns, { card: delayedSource(ns, 'nafs_asp'), controller: ns.active === "p" ? "o" : "p", run: 'loseLife', targets: [ns.active], text: "Its bite costs you 1 life at the beginning of your draw step." },
        { who: ns.active, amount: 1, name: "Nafs Asp" });
    }
  }
  ns = { ...ns, [ns.active]: { ...ns[ns.active], pendingDrainAtNextDraw: 0 } };
}
if (!(ns.turn === 1 && !ns.ruleset.drawOnFirstTurn && ns.active === "p")) {
  // Island Sanctuary: "If you would draw a card during your draw step, instead
  // you may skip that draw. If you do, until your next turn, you can't be
  // attacked except by creatures with flying and/or islandwalk."
  // The player is asked. The AI always skips.
  // Adapted from Card-Forge/forge (i/island_sanctuary.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const sanctuary = ns[ns.active].bf.find(c => c.name === "Island Sanctuary");
  const skips = ns[ns.active].bf.find(c => c.skipsDraw && !c.abilitiesLost); // Recycle
  if (ns[ns.active].skipNextDraw) { // Fatigue
    ns = dlog({ ...ns, [ns.active]: { ...ns[ns.active], skipNextDraw: undefined } }, `${ns.active} skips the draw step.`, "effect");
  } else if (skips) {
    ns = dlog(ns, `${skips.name}: ${ns.active} skips the draw step.`, "effect");
  } else if (sanctuary && ns.active === 'p') {
    ns = createPendingChoice(ns, {
      kind: 'islandSanctuaryDraw', controller: 'p', sourceCardId: sanctuary.iid,
      prompt: 'Island Sanctuary: you may skip your draw',
      options: [
        { id: 'SKIP', label: 'Skip it. Until your next turn, only flying and islandwalking creatures can attack you' },
        { id: 'DRAW', label: 'Draw a card' },
      ],
    });
  } else if (sanctuary) {
    ns = drawForTurn(ns, ns.active, true);
  } else if (ns.active === "p" && ns.p.bf.some(c => c.name === "Fasting")) {
    // Fasting: "If you would begin your draw step, you may skip that step
    // instead. If you do, you gain 2 life." The player is asked. The AI always skips.
    // Drawing destroys it (see performDraws).
    ns = createPendingChoice(ns, {
      kind: 'fastingDraw', controller: 'p', sourceCardId: ns.p.bf.find(c => c.name === "Fasting").iid,
      prompt: 'Fasting: you may skip your draw',
      options: [
        { id: 'SKIP', label: 'Skip it and gain 2 life' },
        { id: 'DRAW', label: 'Draw a card and lose Fasting' },
      ],
    });
  } else if (ns[ns.active].bf.some(c => c.name === "Fasting")) {
    ns = skipDrawToFast(ns, ns.active);
  } else {
    ns = drawForTurn(ns, ns.active, false);
  }
}
// Equilibrium: "At the beginning of each player's draw step, that player draws X+1-Y cards".
for (const scales of everyone(ns).filter(c => c.id === "equilibrium_spectral" && !c.abilitiesLost)) {
  ns = trigger(ns, { card: scales, controller: scales.controller, run: 'fillHand', event: 'ON_DRAW_STEP', targets: [ns.active] }, { source: scales, who: ns.active });
}
}

if (next === PHASE.CLEANUP) {
// Ghost-state tripwire: lamp pick or river division should never reach CLEANUP.
if (ns.pendingLampPicks?.length) {
  console.error('[DuelCore] CLEANUP: lamp pick still pending -- force clearing');
  ns = { ...ns, pendingLampPicks: [] };
}
if (ns.pendingMarufPicks?.length) {
  console.error('[DuelCore] CLEANUP: maruf pick still pending -- force clearing');
  ns = { ...ns, pendingMarufPicks: [] };
}
if (ns.pendingRiverDivide || ns.pendingRiverSides) {
  console.error('[DuelCore] CLEANUP: river division/siding still pending -- force clearing');
  ns = { ...ns, pendingRiverDivide: null, pendingRiverSides: null };
}
ns = { ...ns, manaTapSnapshot: null, additionalCostSnapshot: null, turnState: { ...ns.turnState, damageLog: [], playersHurt: undefined, damageTakenThisTurn: {}, damageBySourceType: {}, damageShields: { p: [], o: [] }, reflections: undefined, boosts: undefined, ardorDraws: undefined, filteredDamagePrevention: { p: [], o: [] }, creatureDamageShields: {}, landDestructionShields: {}, creaturesDiedThisTurn: [], sacrificedIids: [], activatedOnceIids: [], activationCounts: {} } };
const ac = ns.active;
const effectiveMax = maxHandSize(ns, ac);
// AI ('o') keeps the auto-discard (planEnd in AI.js treats this as fully
// delegated to DuelCore). The human ('p') instead gets a pendingCleanupDiscard
// prompt -- see docs/SYSTEMS.md Section 29 -- so ADVANCE_PHASE stalls at
// CLEANUP until RESOLVE_CLEANUP_DISCARD supplies which cards to lose.
if (ac === 'o') {
while (ns[ac].hand.length > effectiveMax) {
const disc = ns[ac].hand[ns[ac].hand.length - 1];
ns = discardCard(ns, ac, disc.iid, { cause: 'gameRule' });
}
} else {
const overBy = ns.p.hand.length - effectiveMax;
if (overBy > 0) ns = { ...ns, pendingCleanupDiscard: { controller: 'p', count: overBy } };
}
// All damage wears off, on both sides, as all EOT buffs expire (CR 514.2). SYSTEMS.md S3.1
const changedBack = changesType(ns);
for (const w of ["p","o"]) {
// Those with `until` last until that player's next upkeep (Erhnam Djinn, Gabriel Angelfire).
ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => c.damage || c.eotBuffs?.length
  ? { ...c, damage: 0, ...(c.eotBuffs && { eotBuffs: c.eotBuffs.filter(b => b.until) }) } : c) } };
}
if (changedBack) ns = recomputeTypeEffects(ns); // Mishra's Factory
ns = endBorrowing(ns);
// Cunning goes once damage has worn off. Interdict and what was paid for Volrath's Curse last until end of turn.
for (const c of everyone(ns).filter(x => x.goesAtCleanup)) ns = zMove(dlog(ns, `${c.controller} sacrifices ${c.name}.`, "effect"), c.iid, c.controller, c.owner ?? c.controller, "gy");
// Waylay: "Exile them at the beginning of the next cleanup step."
for (const c of everyone(ns).filter(x => x.exileAtCleanup)) ns = zMove(dlog(ns, `${c.name} is exiled.`, "effect"), c.iid, c.controller, c.owner ?? c.controller, "exile");
for (const c of everyone(ns).filter(x => x.hushed || x.ignoredCurses)) ns = altered(ns, c.iid, () => ({ hushed: undefined, ignoredCurses: undefined }));
for (const w of ["p","o"]) if (ns[w].northStar) ns = { ...ns, [w]: { ...ns[w], northStar: undefined } };
// Emblems: endOfTurn-duration emblems expire at cleanup (Titania's Song's
// "until end of turn" tail). permanent-duration emblems (Cyclopean Tomb) are
// untouched here -- they persist for the rest of the game by design.
let emblemsExpired = false;
for (const w of ["p","o"]) {
const before = ns[w].emblems ?? [];
const after = before.filter(e => e.duration !== 'endOfTurn');
if (after.length !== before.length) emblemsExpired = true;
ns = { ...ns, [w]: { ...ns[w], emblems: after } };
}
// An expired emblem may have been the only thing keeping a permanent's baked
// typeEff/subtypeEff current (Titania's Song's emblem-sourced Creature type,
// via layers.js collectEffects 14b) -- unlike a battlefield permanent leaving
// play (which always routes through zMove's own recomputeTypeEffects call),
// removing an emblem from state.emblems is not a zone move, so it needs its
// own explicit rebake here.
if (emblemsExpired) ns = recomputeTypeEffects(ns);
// Hurr Jackal: "can't be regenerated" restriction only lasts the turn it's activated.
for (const w of ["p","o"]) {
ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => c.cantRegenerateThisTurn ? { ...c, cantRegenerateThisTurn: false } : c) } };
}
// Whim of Volrath: the text goes back to what it was. SIMPLIFICATION: another change to it in the same turn is undone too.
for (const c of everyone(ns).filter(x => x.wordsBefore)) ns = recomputeTypeEffects(rewritten(ns, { ...getBF(ns, c.iid), ...c.wordsBefore, wordsBefore: undefined }));
// Clear mustAttack flags at end of turn
for (const w of ["p","o"]) {
ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => c.mustAttack || c.mustBlock ? { ...c, mustAttack: false, ...(c.mustBlock && { mustBlock: undefined }) } : c) } };
}
// Clear Wall of Wonder's "can attack despite defender" flag at end of turn
for (const w of ["p","o"]) {
ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => c.canAttackDespiteDefender ? { ...c, canAttackDespiteDefender: false } : c) } };
}
// Clear Ydwen Efreet's "can't block this turn" flag at end of turn
for (const w of ["p","o"]) {
ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => c.cantBlockThisTurn ? { ...c, cantBlockThisTurn: false } : c) } };
}
// Clear Blaze of Glory's "can block any number of creatures" flag at end of turn
for (const w of ["p","o"]) {
ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => c.blocksAllAttackers ? { ...c, blocksAllAttackers: false } : c) } };
}
// Clear channelActive and damageShield at end of turn
for (const w of ["p","o"]) {
  if (ns[w].channelActive) ns = { ...ns, [w]: { ...ns[w], channelActive: false }};
  if (ns[w].multichannel !== undefined) ns = { ...ns, [w]: { ...ns[w], multichannel: undefined }};
  if (ns[w].deepWater) ns = { ...ns, [w]: { ...ns[w], deepWater: false }};
  if (ns[w].swapsWhiteAndRed) ns = { ...ns, [w]: { ...ns[w], swapsWhiteAndRed: undefined }};
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => (c.growingShield ? { ...c, growingShield: undefined } : c)).map(c => (c.damageShield || c.preventCombatDamageDealt || c.preventAllDamageToThisTurn || c.preventAllDamageByThisTurn || c.cantPreventOrRedirectDamage || c.exileOnDeathThisTurn) ? { ...c, damageShield: 0, preventCombatDamageDealt: false, preventAllDamageToThisTurn: false, preventAllDamageByThisTurn: false, cantPreventOrRedirectDamage: false, exileOnDeathThisTurn: false } : c) } };
  // Player-level "prevent the next N damage this turn" shield (Alabaster Potion,
  // Conservator, etc.) and Forcefield's identity-scoped combat shield both expire
  // unconditionally at end of turn, whether or not they were consumed.
  if (ns[w].damageShield || ns[w].combatDamageShield) ns = { ...ns, [w]: { ...ns[w], damageShield: 0, combatDamageShield: null } };
  // Guardian Angel: clear temporary abilities granted this turn
  ns = { ...ns, [w]: { ...ns[w], tempAbilities: [] } };
  // Aladdin's Lamp / Ring of Ma'ruf: clear unused charges ("this turn" scoping)
  ns = { ...ns, [w]: { ...ns[w], lampCharges: [], marufCharges: 0 } };
}
// Siren's Call: destroy non-Wall creatures the active player didn't attack with
// this turn (creatures the effect targeted at cast time -- excludes anything
// that entered after, per oracle text's "controlled continuously" clause).
if (ns.pendingSirenSweep) {
  const { activePlayer, eligibleIids } = ns.pendingSirenSweep;
  const toDestroy = ns[activePlayer].bf.filter(c =>
    eligibleIids.includes(c.iid) && isCre(c) && !c.subtype?.includes("Wall") && !ns.turnState.attackedThisCombat.includes(c.iid)
  );
  for (const c of toDestroy) ns = destroyPermanent(ns, c, null, null);
  if (toDestroy.length) ns = dlog(ns, `Siren's Call: destroys ${toDestroy.length} creature(s) that didn't attack.`, "effect");
  ns = { ...ns, pendingSirenSweep: null };
}
// Season of the Witch: "At the beginning of the end step, destroy all
// untapped creatures that didn't attack this turn, except for creatures that
// couldn't attack." Same placement/shape as Siren's Call's sweep above (this
// engine settles combat-derived state like turnState.attackedThisCombat by
// the time CLEANUP runs). SIMPLIFICATION: "couldn't attack" is limited to
// summoning sickness and Wall subtype (the two most common real causes), not
// every possible static "can't attack" effect (Moat, Brainwash, ...).
if ([...ns.p.bf, ...ns.o.bf].some(x => x.name === "Season of the Witch")) {
  for (const w2 of ['p', 'o']) {
    const toDestroySotw = ns[w2].bf.filter(c =>
      isCre(c) && !c.tapped && !c.summoningSick && !c.subtype?.includes("Wall") && !ns.turnState.attackedThisCombat.includes(c.iid)
    );
    for (const c of toDestroySotw) ns = destroyPermanent(ns, c, null, null);
    if (toDestroySotw.length) ns = dlog(ns, `Season of the Witch destroys ${toDestroySotw.length} creature(s) that didn't attack.`, "effect");
  }
}
// Pestilence: at the beginning of the end step, if no creatures are on the
// battlefield (either side, any color), its controller sacrifices it.
const anyCreatures = [...ns.p.bf, ...ns.o.bf].some(c => isCre(c));
if (!anyCreatures) {
  for (const w of ["p","o"]) {
    for (const pest of [...ns[w].bf].filter(x => x.id === "pestilence")) {
      ns = zMove(ns, pest.iid, w, w, "gy");
      ns = dlog(ns, "Pestilence: no creatures on the battlefield -- sacrificed.", "effect");
    }
    // Drop of Honey: "When there are no creatures on the battlefield, sacrifice
    // this enchantment." Same condition as Pestilence above.
    // Adapted from Card-Forge/forge (d/drop_of_honey.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    for (const doh of [...ns[w].bf].filter(x => x.id === "drop_of_honey")) {
      ns = zMove(ns, doh.iid, w, w, "gy");
      ns = dlog(ns, "Drop of Honey: no creatures on the battlefield -- sacrificed.", "effect");
    }
  }
}
// Goblins of the Flarg: "When you control a Dwarf, sacrifice this creature."
// SIMPLIFICATION: no generic "whenever a condition becomes true" watcher exists;
// checked once per end step rather than the instant it becomes true.
// Adapted from Card-Forge/forge (g/goblins_of_the_flarg.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
for (const w of ["p","o"]) {
  for (const g of [...ns[w].bf].filter(x => x.id === "goblins_of_the_flarg")) {
    if (ns[w].bf.some(x => x.iid !== g.iid && x.subtype?.includes("Dwarf"))) {
      ns = zMove(ns, g.iid, w, w, "gy");
      ns = dlog(ns, "Goblins of the Flarg: sacrificed (controls a Dwarf).", "effect");
    }
  }
}
// Merchant Ship / Island Fish Jasconius / Leviathan: "When you control no
// Islands, sacrifice this creature." Same SIMPLIFICATION as above.
// Adapted from Card-Forge/forge (m/merchant_ship.txt, i/island_fish_jasconius.txt,
// l/leviathan.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
for (const w of ["p","o"]) {
  for (const c of [...ns[w].bf].filter(x => x.sacrificeIfNoIslands)) {
    if (!ns[w].bf.some(x => isLandOf(x, "Island"))) {
      ns = trigger(ns, { card: c, controller: w, run: 'sacrifice', text: "When you control no Islands, sacrifice this creature." },
        { iid: c.iid, message: `${c.name}: sacrificed (controls no Islands).` });
    }
  }
  // The other half of landhome. Same SIMPLIFICATION.
  for (const [c, home] of ns[w].bf.filter(isCre).map(x => [x, homeMissing(x, ns[w].bf, ns)]).filter(([, kind]) => kind)) {
    ns = trigger(ns, { card: c, controller: w, run: 'sacrifice', text: `When you control no ${homeLand(home)}, sacrifice this creature.` },
      { iid: c.iid, message: `${c.name}: sacrificed (${w} controls no ${homeLand(home)}).` });
  }
}
// Serendib Djinn: "When you control no lands, sacrifice this creature."
// Parallel to the Merchant Ship/Island Fish Jasconius/Leviathan
// sacrificeIfNoIslands loop above (same SIMPLIFICATION -- checked once per
// end step), but keyed on lands generally instead of Islands specifically --
// a separate flag (sacrificeIfNoLands) rather than overloading
// sacrificeIfNoIslands for two different conditions.
// Adapted from Card-Forge/forge (s/serendib_djinn.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
for (const w of ["p","o"]) {
  for (const c of [...ns[w].bf].filter(x => x.sacrificeIfNoLands)) {
    if (!ns[w].bf.some(isLand)) {
      ns = zMove(ns, c.iid, w, w, "gy");
      ns = dlog(ns, `${c.name}: sacrificed (controls no lands).`, "effect");
    }
  }
}
// Jihad: "When the chosen player controls no nontoken permanents of the chosen
// color, sacrifice this enchantment." No token tracking exists in this engine
// (every permanent is treated as nontoken, matching the existing Beasts of
// Bogardan SIMPLIFICATION in layers.js).
// Adapted from Card-Forge/forge (j/jihad.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
for (const w of ["p","o"]) {
  for (const j of [...ns[w].bf].filter(x => x.id === "jihad" && x.chosenColor && x.chosenPlayer)) {
    if (!ns[j.chosenPlayer].bf.some(x => hasColor(x, j.chosenColor))) {
      ns = zMove(ns, j.iid, w, w, "gy");
      ns = dlog(ns, "Jihad: sacrificed (chosen player controls no permanent of the chosen color).", "effect");
    }
  }
}
// Castle Inferno modifier. In an Ascent it spares the mage, who has much less life there than the player (SYSTEMS.md S35.1).
if (ns.castleMod?.name === "Inferno") { ns = hurt(ns, "p", 1, "Inferno"); if (!ns.castleMod.sparesMage) ns = hurt(ns, "o", 1, "Inferno"); }
}

return ns;
}
