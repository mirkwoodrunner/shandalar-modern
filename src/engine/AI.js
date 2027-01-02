// src/engine/AI.js
// AI decision generator — produces GameAction objects for DuelCore to execute.
// Per design spec S3 and SYSTEMS.md S6.
//
// STRICT CONSTRAINTS (ENGINE_CONTRACT_SPEC.md S5):
//   ✓ May read GameState snapshots
//   ✓ May generate valid GameAction objects
//   ✗ CANNOT mutate GameState
//   ✗ CANNOT simulate combat results directly
//   ✗ CANNOT bypass DuelCore validation
//   ✗ CANNOT make async calls or access the network
//
// Tier 5 adds curve-fitting and multi-plan evaluation. MCTS may be consulted
// for high-aggression profiles (aggression >= 0.9). All evaluation uses virtual
// state — DuelCore remains the sole mutator.

import { ARCHETYPES, getCardById } from '../data/cards.js';
import KEYWORDS from '../data/keywords.js';
import { selfPumpOf } from '../data/cardScripts.js';
import {
  isLand, isLandOf, isCre, isInst, isSort, isArt, isEnch, isPerm,
  hasColor, getBF, getPow, getTou, canBlockDuel, isHushed, isMad, attackPriceOf, paidAttackers, mostBlocks, getEffectiveBlockers, isBlocked,
  parseMana, reflectedColor, burnsOf, canPayToAttack, heldByDefender, landBan, landDrops, xLimitsOf, xSymbols, hasKw, isProtectedFromSource, isUsedUp, landColors, makesNoMana, manaPerTap,
  applyCostTax, xToPay, spellTaxes, castableNow, isBottled, isOneTooMany, CAN_COUNTER, attackBan, bandGroups, fightersAllowed, canBeTarget, willRegenerate,
  manaFor, dolphinHelp, halfPairs, makesHalf, moonGift,isTraitor, loneOf, raised, lentCards, fixedXOf, isTimeFor, takesNoDamage, canPay, payMana, isColorBlind, payersOf, tapPain, invertedColors, explosionOf, numberOn, withBuyback,
} from './DuelCore.js';
import { PHASE } from './phases.js';
import { getBestMove } from './MCTS.js';
import * as cards from './aiCards.js';

// --- OPPONENT PROFILES --------------------------------------------------------
// Pure data ? no logic. Weights range 0.0?1.0.

const AI_PROFILES = {
  GENERIC:  { aggression: 0.5, greedySpells: 0.5, removalPriority: 0.5 },
  DELENIA:  { aggression: 0.3, greedySpells: 0.4, removalPriority: 0.8 }, // White: defensive
  XYLOS:    { aggression: 0.2, greedySpells: 0.3, removalPriority: 0.9 }, // Blue: control
  MORTIS:   { aggression: 0.6, greedySpells: 0.7, removalPriority: 1.0 }, // Black: ruthless
  KARAG:    { aggression: 1.0, greedySpells: 1.0, removalPriority: 0.3 }, // Red: pure aggro
  SYLVARA:  { aggression: 0.7, greedySpells: 0.6, removalPriority: 0.5 }, // Green: ramp/stomp
  ARZAKON:  { aggression: 0.8, greedySpells: 0.8, removalPriority: 1.0 }, // Final boss: optimal
};

// --- BOARD EVALUATION ---------------------------------------------------------

// Creature valuation algorithm adapted from Card-Forge/forge
// (forge-ai/src/main/java/forge/ai/CreatureEvaluator.java), GPL-3.0.
// See THIRD_PARTY_NOTICES.md.
//
// Ported subset only -- Shandalar's Alpha/Beta pool doesn't implement most of
// Forge's later mechanics (energy, detain, goad, stun/fade/time counters,
// paired/soulbond, encode, cumulative upkeep/echo), so those branches are
// omitted rather than stubbed. See docs/SYSTEMS.md for the ported list.
export function evaluateCreatureValue(c, state) {
  if (!c) return 0;
  let value = 80;
  value += 20; // Shandalar has no token concept -- every creature counts as "non-token".

  const power = getPow(c, state);
  const toughness = getTou(c, state);

  value += power * 15;
  value += toughness * 10;
  value += (c.cmc || 0) * 5;

  // Evasion keywords ported: Shandalar's keyword set has FLYING/MENACE/FEAR
  // but not horsemanship/intimidate/skulk.
  if (hasKw(c, KEYWORDS.FLYING.id, state)) value += power * 10;
  if (hasKw(c, KEYWORDS.FEAR.id, state)) value += power * 6;
  if (hasKw(c, KEYWORDS.SHADOW.id, state)) value += power * 8; // It gets through, but it can't guard either.
  if (hasKw(c, KEYWORDS.MENACE.id, state)) value += power * 4;

  if (power > 0) {
    if (hasKw(c, KEYWORDS.DOUBLE_STRIKE.id, state)) {
      value += 10 + (power * 15);
    } else if (hasKw(c, KEYWORDS.FIRST_STRIKE.id, state)) {
      value += 10 + (power * 5);
    }
    if (hasKw(c, KEYWORDS.DEATHTOUCH.id, state)) value += 25;
    if (hasKw(c, KEYWORDS.LIFELINK.id, state)) value += power * 10;
    if (power > 1 && hasKw(c, KEYWORDS.TRAMPLE.id, state)) value += (power - 1) * 5;
    if (hasKw(c, KEYWORDS.VIGILANCE.id, state)) value += (power * 5) + (toughness * 5);
  }

  // Defensive keywords
  if (hasKw(c, KEYWORDS.REACH.id, state) && !hasKw(c, KEYWORDS.FLYING.id, state)) value += 5;

  // Protection
  if (hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, state)) {
    value += 70;
  }
  if (hasKw(c, KEYWORDS.HEXPROOF.id, state)) {
    value += 35;
  } else if (hasKw(c, KEYWORDS.SHROUD.id, state)) {
    value += 30;
  }
  if (hasKw(c, KEYWORDS.PROTECTION.id, state)) value += 20;

  // Bad keywords
  if (hasKw(c, KEYWORDS.DEFENDER.id, state)) value -= (power * 9) + 40;

  if (!c.tapped) value += 1;

  // Ball Lightning is sacrificed at the end of the turn: it is worth one attack.
  if (c.triggeredAbilities?.some(t => t.trigger?.event === 'ON_END_STEP' && t.effect?.type === 'sacrificeSelf')) value = Math.min(value, power * 12);

  // Pacifism: it is out of the fight, so there is little to win by helping or killing it.
  return cards.isIdle(c) ? value * 0.3 : value;
}

function sumCreaturePower(creatures, state) {
  return creatures.filter(isCre).reduce((sum, c) => sum + evaluateCreatureValue(c, state), 0);
}

// Higher score = better position for the AI opponent.
export function evaluateBoard(state) {
  const myPower    = sumCreaturePower(state.o.bf, state);
  const theirPower = sumCreaturePower(state.p.bf, state);
  const lifeDelta  = state.o.life - state.p.life;
  const cardDelta  = state.o.hand.length - state.p.hand.length;
  return (myPower * 2) + lifeDelta + (cardDelta * 1.5) - (theirPower * 1.5);
}

// Score a spell's situational value in [0, 1].
// Returns 1 = high value, 0 = no value. Profile weights still modulate.
function scoreSpellValue(card, state, profile) {
  const e = card.effect;

  // Burn / direct damage to opponent: scales with damage vs life.
  if (e === 'damage3' || e === 'damage5' || e === 'damage1' || e === 'damage2' ||
      e === 'psionicBlast' || e === 'damageX' || e === 'disintegrate' ||
      e === 'chainLightning' || e === 'drainLife') {
    const dmg = e === 'damage1' ? 1
              : e === 'damage2' ? 2
              : e === 'damage3' ? 3
              : e === 'damage5' ? 5
              : e === 'psionicBlast' ? 4
              : card.fixedX ?? 3; // X spells, drainLife: assume X=3 baseline
    if (dmg >= state.p.life) return 1.0;             // lethal: always cast
    if (state.p.life <= 6) return 0.9;               // close to lethal
    return Math.min(1.0, dmg / 8);                   // proportional otherwise
  }

  // Card draw: more valuable when hand is empty.
  if (e === 'draw3' || e === 'draw1' || e === 'drawX') {
    const handDeficit = Math.max(0, 5 - state.o.hand.length);
    return 0.4 + (handDeficit * 0.1);
  }

  // Life gain: only valuable when low life.
  if (e === 'gainLife3' || e === 'gainLife6' || e === 'gainLifeX' ||
      e === 'gainLife1' || e === 'gainLife2') {
    if (state.o.life <= 5) return 0.9;
    if (state.o.life <= 10) return 0.5;
    return 0.1;
  }

  // Tutor / regrowth: always reasonable.
  if (e === 'tutor' || e === 'regrowth' || e === 'regrowthCreature') return 0.7;

  // Default: neutral.
  return 0.5;
}

// Threat score for an opposing creature. Higher = more dangerous.
export function scoreThreat(creature, state) {
  const pow = getPow(creature, state);
  const tou = getTou(creature, state);
  const kws = creature.keywords || [];
  let score = pow * 2 + tou;

  if (kws.includes(KEYWORDS.FLYING.id))    score += 3;
  if (kws.includes(KEYWORDS.TRAMPLE.id))   score += 2;
  if (kws.includes(KEYWORDS.LIFELINK.id))  score += 3;
  if (kws.includes(KEYWORDS.DEATHTOUCH.id))score += 4;
  if (kws.includes(KEYWORDS.FIRST_STRIKE.id)) score += 2;

  // Tapped creatures are less of an immediate threat.
  if (creature.tapped) score -= 2;

  // Summoning sick creatures threaten next turn, not this turn.
  if (creature.summoningSick && !creature.keywords?.includes(KEYWORDS.HASTE.id)) score -= 1;

  // One with Pacifism threatens nobody.
  return cards.isIdle(creature) ? score * 0.3 : score;
}

// Pick the opposing land most worth destroying. Priority:
//   1. Nonbasic lands (utility/dual lands cost more to replace and often
//      enable specific strategies -- denying them hurts more than a basic).
//   2. Among basics, the color the player has the fewest sources of
//      (denial pushes them toward color screw rather than just card disadvantage).
//   3. Fallback: any tapped land (already used this turn, "free" tempo loss).
//   4. Fallback: any land at all.
// Returns null if the player controls no lands.
export function selectLandToDestroy(state) {
  const lands = state.p.bf.filter(isLand);
  if (!lands.length) return null;

  const isBasic = (l) => l.subtype?.startsWith('Basic ');
  const nonbasics = lands.filter(l => !isBasic(l));
  if (nonbasics.length) {
    return nonbasics.reduce((a, b) => (a.tapped && !b.tapped ? a : b));
  }

  const colorCounts = {};
  for (const l of lands) {
    const c = l.produces?.[0] || 'C';
    colorCounts[c] = (colorCounts[c] || 0) + 1;
  }
  const scarcest = lands.reduce((a, b) => {
    const ca = colorCounts[a.produces?.[0] || 'C'];
    const cb = colorCounts[b.produces?.[0] || 'C'];
    return cb < ca ? b : a;
  });
  return scarcest;
}

// --- MANA SIMULATION HELPERS --------------------------------------------------
// The mana abilities TAP_ART_MANA can pay out.
const MANA_EFFECTS = new Set(['addMana', 'addManaAny', 'addMana3Any', 'addManaReflected']);
const isManaSource = (c, state) => !isLand(c) && !c.tapped && !c.abilitiesLost && !isMad(c) && !isHushed(c) && !(isCre(c) && c.summoningSick) && MANA_EFFECTS.has(c.activated?.effect) && isTimeFor(c.activated, state, 'o');

// What tapping this source gives. `color` is the one asked for, where there is a choice.
function manaFrom(card, state, color = 'C') {
  switch (card.activated.effect) {
    case 'addManaAny': return color;
    case 'addMana3Any': return color.repeat(3);
    case 'addManaReflected': return reflectedColor(state, 'o');
    default: return manaFor(card, state) + 'C'.repeat(dolphinHelp(card, state) + moonGift(card, card.activated, state));
  }
}

// The mana that Mana Flare, Wild Growth, Wildfire and Gauntlet of Might add when the AI taps this land for `mana`.
const extraFrom = (land, mana, state) => [...state.p.bf, ...state.o.bf].filter(c => c.id === 'mana_flare').map(() => mana).join('')
  + (land.enchantments ?? []).map(e => (e.mod?.wildGrowth ? 'G' : e.mod?.anyExtra ? mana : e.mod?.extraMana ?? '')).join('')
  + (isLandOf(land, 'Forest') ? [...state.p.bf, ...state.o.bf].filter(c => c.blooms && !c.abilitiesLost).map(() => 'G').join('') : '')
  + (isLandOf(land, 'Mountain') ? [...state.p.bf, ...state.o.bf].filter(c => c.id === 'gauntlet_of_might').map(() => 'R').join('') : '')
  + explosionOf(land, state); // Mana Explosion

// The colors of mana that this land of the AI makes, and all the mana from tapping it for one of them. None from Diamond
// Valley, three from Mishra's Workshop, and as much as City of Shadows has counters.
const colorsOf = (land, state) => (invertedColors(land, state) || land.bleached ||land.landTypeOverride || state.o.deepWater || state.o.swapsWhiteAndRed || state.o.bf.some(c => c.swapsWhiteAndBlack) || land.enchantments?.some(e => e.mod?.makesInstead || e.mod?.makesAny) ? landColors({ ...land, controller: 'o' }, state) : land.produces ?? []);
// `color` is two letters for Dale and Moor, if they make two different ones.
function landTaps(land, color, state) {
  const own = makesNoMana(land) || makesHalf(land) ? '' : color.length > 1 ? color : color.repeat(manaPerTap(land, state));
  return own && own + extraFrom(land, color[0], state);
}

/** All the mana the AI gets for tapping this land. */
export const landMana = (land, state) => landTaps(land, colorsOf(land, state)[0] || 'C', state);

// Compute how much mana the AI can access (current pool + untapped lands).

export function computeAvailableMana(state) {
  const pool = { ...state.o.mana };
  for (const c of state.o.bf) {
    if (isLand(c) && !c.tapped) {
      for (const ch of landMana(c, state)) pool[ch] = (pool[ch] || 0) + 1;
    }
    if (isManaSource(c, state)) {
      for (const ch of manaFrom(c, state)) {
        if ('WUBRGC'.includes(ch)) pool[ch] = (pool[ch] || 0) + 1;
      }
    }
  }
  pool.C = (pool.C || 0) + halfPairs(state, 'o').length;
  return pool;
}

// A Black Lotus is worth three mana. Don't spend it on a spell that needs less.
const MIN_COST_FOR_LOTUS = 3;

// Build TAP_LAND / TAP_ART_MANA actions to cover the cost of a spell.
// Returns { tapActions, affordable } where tapActions is the DuelCore action list.
export function buildTapActions(state, cost) {
  let best = planTaps(state, cost);
  if (best.affordable) {
    // Leave out each artifact or creature that only adds mana nobody needs. It would burn.
    const skip = new Set();
    for (const { iid } of best.tapActions.filter(a => a.type === 'TAP_ART_MANA')) {
      const without = planTaps(state, cost, new Set([...skip, iid]));
      if (!without.affordable || without.spare >= best.spare) continue;
      skip.add(iid);
      best = without;
    }
    return { tapActions: best.tapActions, affordable: true };
  }

  // Sacrifice a Black Lotus, for the color that leaves the most other sources untapped.
  const lotus = state.o.bf.find(x => isManaSource(x, state) && x.activated.effect === 'addMana3Any');
  if (lotus && Object.values(parseMana(cost)).reduce((a, v) => a + v, 0) >= MIN_COST_FOR_LOTUS) {
    const plans = ['W','U','B','R','G'].map(mana => {
      const after = { ...state, o: { ...state.o,
        bf: state.o.bf.filter(x => x !== lotus),
        mana: { ...state.o.mana, [mana]: (state.o.mana[mana] || 0) + 3 },
      } };
      const rest = buildTapActions(after, cost);
      return { ...rest, tapActions: [{ type: 'TAP_ART_MANA', who: 'o', iid: lotus.iid, mana }, ...rest.tapActions] };
    }).filter(plan => plan.affordable);
    if (plans.length) return plans.reduce((a, b) => (b.tapActions.length < a.tapActions.length ? b : a));
  }
  return { tapActions: best.tapActions, affordable: false };
}

// One way to pay without Black Lotus or anything in `skip`. `spare` is the mana left over.
function planTaps(state, cost, skip = new Set()) {
  const req = parseMana(cost);
  const vPool = { ...state.o.mana };
  const tapActions = [];
  const tappedIids = new Set();

  const vCanPay = () => canPay(vPool, cost);
  // Under Color Blindness, blue, red and green are one color.
  const blind = isColorBlind(state);
  const have = cl => payersOf(cl, blind).reduce((sum, c) => sum + (vPool[c] || 0), 0);
  const owed = cl => payersOf(cl, blind).reduce((sum, c) => sum + (req[c] || 0), 0);
  const madeFor = (land, cl) => payersOf(cl, blind).find(c => colorsOf(land, state).includes(c));

  // Tap artifact mana sources first. Black Lotus waits until nothing else can pay.
  const sources = state.o.bf.filter(x => isManaSource(x, state) && x.activated.effect !== 'addMana3Any' && !skip.has(x.iid));
  // Ancient Tomb hurts, so it comes last.
  const lands = state.o.bf.filter(x => isLand(x) && !x.tapped && landMana(x, state)).sort((a, b) => (a.tapDamage ?? (a.restsAfterMana ? 0.5 : 0)) - (b.tapDamage ?? (b.restsAfterMana ? 0.5 : 0)));
  // A source of any color (Birds of Paradise) makes the missing color that the
  // fewest other untapped permanents could make.
  const colorForAny = () => {
    const missing = ['W','U','B','R','G'].filter(cl => req[cl] && have(cl) < owed(cl));
    const others = cl => lands.filter(x => madeFor(x, cl)).length
      + sources.filter(x => x.activated.mana?.includes(cl) && !tappedIids.has(x.iid)).length;
    return missing.length ? missing.reduce((a, b) => (others(b) < others(a) ? b : a)) : 'G';
  };
  for (const c of sources) {
    if (vCanPay()) break;
    const any = c.activated.effect === 'addManaAny' ? colorForAny() : null;
    tapActions.push({ type: 'TAP_ART_MANA', who: 'o', iid: c.iid, ...(any && { mana: any }) });
    tappedIids.add(c.iid);
    for (const ch of manaFrom(c, state, any ?? undefined)) if ('WUBRGC'.includes(ch)) vPool[ch] = (vPool[ch] || 0) + 1;
  }

  if (!vCanPay()) {
    const neededColors = ['W','U','B','R','G'].filter(cl => (req[cl] || 0) > 0);
    for (const cl of neededColors) {
      for (const l of lands.filter(x => !tappedIids.has(x.iid) && madeFor(x, cl))) {
        if (have(cl) >= owed(cl)) break;
        tappedIids.add(l.iid);
        // Dale and Moor: the other half goes to another color that is still missing, if there is one.
        const other = l.mixes && manaPerTap(l, state) === 2 && have(cl) + 1 >= owed(cl)
          && neededColors.find(x => x !== cl && have(x) < owed(x) && colorsOf(l, state).includes(x));
        const made = other ? madeFor(l, cl) + other : madeFor(l, cl);
        tapActions.push({ type: 'TAP_LAND', who: 'o', iid: l.iid, mana: made });
        for (const ch of landTaps(l, made, state)) vPool[ch] = (vPool[ch] || 0) + 1;
      }
    }
    for (const l of lands.filter(x => !tappedIids.has(x.iid))) {
      if (vCanPay()) break;
      const m = colorsOf(l, state)[0] || 'C';
      tappedIids.add(l.iid);
      tapActions.push({ type: 'TAP_LAND', who: 'o', iid: l.iid, mana: m });
      for (const ch of landTaps(l, m, state)) vPool[ch] = (vPool[ch] || 0) + 1;
    }
  }
  // Undiscovered Country and Mox Diamond: two of them for one mana of a color that is still missing.
  for (const { cards: pair, color } of halfPairs(state, 'o', c => skip.has(c.iid))) {
    if (vCanPay()) break;
    const mana = color ?? colorForAny();
    for (const c of pair) tapActions.push({ type: isLand(c) ? 'TAP_LAND' : 'TAP_ART_MANA', who: 'o', iid: c.iid, mana });
    vPool[mana] = (vPool[mana] || 0) + 1;
  }

  const total = pool => Object.values(pool).reduce((a, v) => a + v, 0);
  // A payment that would kill its payer is no payment.
  const pain = tapPain(state, 'o', tapActions.map(a => a.iid), Object.fromEntries(tapActions.map(a => [a.iid, a.mana])));
  return { tapActions, affordable: vCanPay() && (!pain || pain < state.o.life), spare: total(vPool) - total(req) };
}

// Clergy of the Holy Nimbus regenerates whatever happens to it, until somebody pays to stop that.
const outlasts = (c, state) => (Boolean(c.alwaysRegenerates) && willRegenerate(c, state)) || takesNoDamage(c);

// --- ARTIFACTS AND ENCHANTMENTS -----------------------------------------------
// The AI casts one of these only with a rule for it, here or in aiCards.js. Anything else stays in hand.

export const canTarget = (c, source, state) => canBeTarget(c, source, state, !getBF(state, source.iid))
  && !hasKw(c, KEYWORDS.SHROUD.id, state)
  && !(c.controller === 'p' && hasKw(c, KEYWORDS.HEXPROOF.id, state));

export const bestBy = (list, value) => (list.length ? list.reduce((a, b) => (value(b) > value(a) ? b : a)) : null);

export const toughnessLeft = (c, state) => getTou(c, state) - (c.damage || 0);

// What a board is worth to a sweeper. Lands survive all of them.
function sweptValue(cards, state) {
  return cards.filter(c => !isLand(c))
    .reduce((sum, c) => sum + (isCre(c) ? evaluateCreatureValue(c, state) : 30 + 15 * (c.cmc || 0)), 0);
}

// What each of these sorceries destroys, on both sides.
const SWEEPS = { wrathAll: isCre, destroyAllEnchantments: isEnch };

// About two small creatures, or one big one.
const WORTH_A_WRATH = 220;

// Spells to keep in hand during a main phase: pump spells, which wait for combat
// (pumpTarget), and sweepers that wouldn't gain the AI enough.
function heldInMain(card, state) {
  if (card.effect === 'pumpCreature') return true;
  const hits = SWEEPS[card.effect];
  if (!hits) return false;
  const gain = sweptValue(state.p.bf.filter(hits), state) - sweptValue(state.o.bf.filter(hits), state);
  // Half its life on the table against it: any gain will do. Otherwise it waits for one worth the card.
  const pressed = totalPower(state.p.bf.filter(isCre), state) * 2 >= state.o.life;
  return gain <= 0 || (hits === isCre && gain < WORTH_A_WRATH && !pressed);
}

// Ball Lightning is gone at the end of the turn. It is a spell for one attack, and never a blocker.
const isFleeting = c => Boolean(c.exileAtNextEnd || c.triggeredAbilities?.some(t => t.trigger.event === 'ON_END_STEP' && t.effect.type === 'sacrificeSelf'));

// Whether such an attack does something now: at least half of its damage gets through, or it kills.
function strikesNow(card, state, phase) {
  if (phase !== PHASE.MAIN_1 || state.active !== 'o' || attackBan(state, card) || cards.arrivesTapped(card, state)) return false;
  const able = state.p.bf.filter(b => isCre(b) && !b.tapped && canBlockDuel(b, card, state.p.bf, state));
  const power = getPow(card, state);
  const past = able.some(b => hasKw(b, KEYWORDS.FIRST_STRIKE.id, state) && getPow(b, state) >= getTou(card, state)) ? 0
    : power - Math.max(0, ...able.map(b => toughnessLeft(b, state)));
  return past * 2 >= power || past >= state.p.life;
}

const isManaArtifact = c => isArt(c) && !isCre(c) && MANA_EFFECTS.has(c.activated?.effect)
  && ['T', 'T,sac'].includes(c.activated.cost);

// Artifacts whose ability planPaidAbility knows how to use, best use of mana first.
// By card, because others with the same effect cost life or have narrower targets.
const PAID_ABILITIES = new Set(['icy_manipulator', 'jayemdae_tome', 'disrupting_scepter', 'rod_of_ruin']);

// Targets for casting an artifact or enchantment now, or null to keep it in hand.
function permanentTargets(card, state) {
  if (isManaArtifact(card)) return [];
  const mine = state.o.bf.filter(isCre);
  const theirs = state.p.bf.filter(isCre);

  switch (card.effect) {
    case 'globalPump': {
      const withIt = { ...state, o: { ...state.o, bf: [...state.o.bf, { ...card, controller: 'o' }] } };
      return evaluateBoard(withIt) > evaluateBoard(state) ? [] : null;
    }
    case 'enchantCreature': {
      const { power = 0, toughness = 0, ...rest } = card.mod || {};
      if (Object.keys(rest).length || power < 0 || toughness < 0 || power + toughness === 0) return cards.permanentTargets(card, state);
      // A plain boost.
      // Not for one that can't fight, such as with Pacifism.
      const best = bestBy(mine.filter(c => !c.cantBeTargetOfAuraSpells && canTarget(c, card, state) && !cards.isIdle(c)),
        c => evaluateCreatureValue(c, state));
      return best && [best.iid];
    }
    case 'stealCreature': {
      // Convert Creature costs {G} every turn.
      if (card.upkeep === 'sacrificeUnless_G' && !state.o.bf.some(c => isLand(c) && landColors(c, state).includes('G'))) return null;
      const best = bestBy(theirs.filter(c => !c.cantBeTargetOfAuraSpells && canTarget(c, card, state)),
        c => scoreThreat(c, state));
      return best && scoreThreat(best, state) >= 5 ? [best.iid] : null;
    }
    case 'reanimate': {
      const best = bestBy([...state.o.gy, ...state.p.gy].filter(isCre), c => evaluateCreatureValue(c, state));
      return best && [best.iid];
    }
    default:
  }

  if (PAID_ABILITIES.has(card.id)) return [];
  switch (card.activated?.effect) {
    case 'armageddonDisk':
      return theirs.length && sweptValue(theirs, state) >= sweptValue(state.o.bf, state) ? [] : null;
    case 'pestilence':
      return theirs.length && (state.o.life > state.p.life || sweptValue(theirs, state) >= sweptValue(mine, state)) ? [] : null;
    default:
      return cards.permanentTargets(card, state);
  }
}

// The mana in an ability's cost: "3,T" -> "3".
const manaCostOf = card => card.activated.cost.split(',').filter(part => part !== 'T' && part !== 'sac').join('');

function activation(card, targets, state) {
  if (card.abilitiesLost) return null;
  const { tapActions, affordable } = buildTapActions(state, manaCostOf(card));
  return affordable ? { type: 'ACTIVATE_ABILITY', sourceId: card.iid, targets, _tapActions: tapActions } : null;
}

// Nevinyrral's Disk and Pestilence, or null. Planned before spells, so the AI
// doesn't cast creatures into its own sweep.
function planSweep(state) {
  // The Disk enters tapped, so the turn it was cast is too soon.
  const disk = state.o.bf.find(c => c.activated?.effect === 'armageddonDisk' && !c.tapped && !c.summoningSick);
  if (disk && sweptValue(state.p.bf, state) > sweptValue(state.o.bf, state) + 100) {
    const fire = activation(disk, [], state);
    if (fire) return fire;
  }

  const pestilence = state.o.bf.find(c => c.activated?.effect === 'pestilence');
  if (!pestilence) return null;
  const dying = (side, n) => sweptValue(state[side].bf.filter(c => isCre(c) && toughnessLeft(c, state) <= n
    && !isProtectedFromSource(c, pestilence, state)), state);
  for (let n = 1; n < state.o.life && buildTapActions(state, manaCostOf(pestilence).repeat(n)).affordable; n++) {
    const wins = state.p.life <= n;
    const pays = state.o.life - n >= 5 && dying('p', n) - dying('o', n) > 60 * n;
    // One at a time. The next plan sees the damage and carries on.
    if (wins || pays) return activation(pestilence, [], state);
  }
  return null;
}

const COUNTER_EFFECTS = new Set(['counter', 'counterCreature', 'powerSink', 'manaDrain', 'counterInstant', 'undo']);

// How many counterspells in hand the AI could pay for.
const canCounter = state => state.o.hand.filter(c => COUNTER_EFFECTS.has(c.effect) && castableNow(c, state, 'o') && buildTapActions(state, c.cost.replace(/X/gi, '')).affordable).length;

// Mana for a counterspell in hand is better kept.
export function keepsCounterMana(state, tapActions) {
  const spent = new Set(tapActions.map(a => a.iid));
  return canCounter({ ...state, o: { ...state.o, bf: state.o.bf.filter(c => !spent.has(c.iid)) } }) === canCounter(state);
}

// One use of a PAID_ABILITIES artifact, or untapping Basalt Monolith, with the mana that spells left over. Or null.
function planPaidAbility(state, phase) {
  const theirs = state.p.bf.filter(isCre);
  const targetsFor = {
    icy_manipulator(card) {
      // Clears the way for an attack.
      const attacker = state.o.bf.some(c => isCre(c) && !c.tapped && !c.summoningSick && getPow(c, state) > 0);
      if (phase !== PHASE.MAIN_1 || !attacker) return null;
      const best = bestBy(theirs.filter(c => !c.tapped && canTarget(c, card, state)), c => evaluateCreatureValue(c, state));
      return best && [best.iid];
    },
    jayemdae_tome: () => (state.o.hand.length < 7 && state.o.lib.length > 5 ? ['o'] : null),
    disrupting_scepter: () => (state.p.hand.length ? ['p'] : null),
    rod_of_ruin(card) {
      const best = bestBy(theirs.filter(c => toughnessLeft(c, state) === 1 && canTarget(c, card, state)), c => scoreThreat(c, state));
      return [best ? best.iid : 'p'];
    },
  };

  for (const id of PAID_ABILITIES) {
    for (const card of state.o.bf.filter(c => c.id === id && !c.tapped)) {
      const targets = targetsFor[id](card);
      const use = targets && activation(card, targets, state);
      if (use && keepsCounterMana(state, use._tapActions)) return use;
    }
  }

  // Basalt Monolith: "{3}: Untap this artifact." Three mana kept for a later turn.
  // Not paid with a card that is used up, or stays tapped, itself.
  const monolith = state.o.bf.find(c => c.tapped && c.activatedAbilities?.some(a => a.effect === 'payToUntapSelf'));
  if (!monolith) return null;
  const { id, cost } = monolith.activatedAbilities.find(a => a.effect === 'payToUntapSelf');
  const payers = state.o.bf.filter(c => !c.doesNotUntapNormally && c.activated?.effect !== 'addMana3Any');
  const { tapActions, affordable } = buildTapActions({ ...state, o: { ...state.o, bf: payers } }, String(cost.generic));
  if (!affordable) return null;
  const spent = new Set(tapActions.map(a => a.iid));
  const after = { ...state, o: { ...state.o,
    bf: state.o.bf.filter(c => !spent.has(c.iid)).map(c => (c === monolith ? { ...c, tapped: false } : c)) } };
  if (canCounter(after) < canCounter(state)) return null;
  return { type: 'ACTIVATE_ABILITY', sourceId: monolith.iid, abilityId: id, targets: [], _tapActions: tapActions };
}

// --- ACTIVATED ABILITIES ------------------------------------------------------

function planActivatedAbilities(state, profile) {
  const actions = [];

  for (const c of state.o.bf) {
    if (c.tapped) continue;

    // Triskelion-style ping: spend a +1/+1 counter to deal 1 damage.
    if (c.activated?.effect === 'triskelionPing' && (c.counters?.P1P1 || 0) > 0) {
      // Target the smallest threat we can outright kill, else opponent face.
      const killable = state.p.bf.filter(t =>
        isCre(t) && getTou(t, state) - (t.damage || 0) === 1
      );
      if (killable.length) {
        const tgt = killable.reduce((a, b) => scoreThreat(b, state) > scoreThreat(a, state) ? b : a);
        actions.push({ type: 'ACTIVATE_ABILITY', sourceId: c.iid, targets: [tgt.iid] });
        continue;
      }
      // Fire face only if low player life — otherwise hold counters.
      if (state.p.life <= 5) {
        actions.push({ type: 'ACTIVATE_ABILITY', sourceId: c.iid, targets: ['p'] });
      }
    }

    // Strip Mine: {T}, Sacrifice this land: Destroy target land.
    // Only fire if there's an opposing land worth blowing up -- don't burn
    // a land drop for nothing.
    if (c.activated?.effect === 'destroyTargetLand' && c.activated.cost?.includes('sac') && isLand(c)) {
      const land = selectLandToDestroy(state);
      if (land) {
        actions.push({ type: 'ACTIVATE_ABILITY', sourceId: c.iid, targets: [land.iid] });
      }
      continue;
    }

    // Demonic Hordes: {T}: Destroy target land (upkeep sac-a-land-of-choice
    // drawback is handled separately by its upkeep hook, not here).
    if (c.activated?.effect === 'destroyTargetLand' && !c.activated.cost?.includes('sac') && !isLand(c)) {
      const land = isReady(c, state) && selectLandToDestroy(state);
      if (land) {
        actions.push({ type: 'ACTIVATE_ABILITY', sourceId: c.iid, targets: [land.iid] });
      }
      continue;
    }
  }

  return actions;
}

// --- PHASE PLANNERS -----------------------------------------------------------
//
// Planner single-responsibility helpers (Tier 4 extraction, Tier 5 augmented):
//
// selectPlayableCards(state, phase) -> { card, effectiveCost, xVal, effectiveCmc }[]
//   Pure filter: which cards in AI hand could legally be cast right now?
//   Considers timing (sorcery vs instant speed), cast restrictions, and mana ceiling.
//   Does NOT evaluate strategic value, except that artifacts and enchantments
//   need a rule in permanentTargets that wants them cast now. Order is determined by selectBestCurve.
//
// selectBestCurve(candidates, manaBudget) -> candidates[]
//   Greedy mana-fit: picks the combination that maximises mana spent without
//   exceeding the budget. Descending-CMC greedy pass augmented with up to three
//   "drop the biggest" alternatives.
//
// selectTarget(card, state, profile, xVal) -> string[] | null
//   Per-effect target selection. Returns null if no valid target or if the
//   effect should not be cast in the current board state.
//
// evaluateAndCast(playable, spellTargets, virtualState, profile)
//   -> { actions, newVirtualState } | null
//   Applies the score gate, builds tap actions, and emits the PLAY_CARD spec action.
//   Returns null if the card should be skipped (score too low or unaffordable).
//
// applyVirtualPlay(virtualState, action) -> virtualState
//   Approximate virtual-state update for scoring. Creatures enter sick, removal
//   removes targets. Does NOT replicate full effect resolution.
//
// scoreTurnPlan(plan, baseState) -> number
//   Simulates each PLAY_CARD in a plan against baseState and returns evaluateBoard score.
//
// planMain(state, profile, phase) -> AITurnPlan
//   Coordinator: channel top-up → land play → two candidate plans (greedy and tempo)
//   → score/MCTS selection → activated abilities → PASS_PRIORITY.

// --- CARD SELECTION HELPERS ---------------------------------------------------

// Returns an array of { card, effectiveCost, xVal, effectiveCmc } for cards the AI could legally cast.
// Does not consider strategic value — only legality and affordability ceiling.
// Order is determined by selectBestCurve to maximise mana utilisation.
// `wanted` leaves out what the AI would only keep in hand, so it takes no mana from the rest.
export function selectPlayableCards(state, phase, wanted = null) {
  const totalManaCeiling = Object.values(computeAvailableMana(state))
    .reduce((s, v) => s + v, 0);

  const stackEmpty = !state.stack?.length;
  const candidates = [];

  for (const card of state.o.hand) {
    if (isLand(card)) {
      // Lands handled separately by caller.
      continue;
    }

    const isSorceryOk = (isCre(card) || isSort(card)) && stackEmpty;
    const isInstantOk = isInst(card);
    const isPermanentOk = isPerm(card) && !isCre(card) && stackEmpty && permanentTargets(card, state) !== null;
    if (!isSorceryOk && !isInstantOk && !isPermanentOk) continue;
    if (!isPerm(card) && heldInMain(card, state)) continue;
    if (isFleeting(card) && !strikesNow(card, state, phase)) continue;

    if (card.castRestriction === 'beforeCombatDamage') {
      if (!BEFORE_COMBAT_DAMAGE_PHASES.has(phase)) continue;
    }

    if (!castableNow(card, state, 'o')) continue;

    const paid = withX(card, state, totalManaCeiling);
    if (paid && paid.effectiveCmc <= totalManaCeiling && (!wanted || wanted(card, paid.xVal))) candidates.push({ card, ...paid });
  }

  // Hesitation counters the next spell, so it gets the cheapest one.
  if (wanted && candidates.length > 1 && [...state.o.bf, ...state.p.bf].some(c => c.id === 'hesitation')) return [candidates.reduce((a, b) => (b.effectiveCmc < a.effectiveCmc ? b : a))];

  // With the player about to break through, what helps on the table goes before what helps later.
  const urgent = wanted && isPressed(state) ? candidates.filter(c => helpsNow(c.card, state)) : [];
  if (!wanted) return selectBestCurve(candidates, totalManaCeiling);
  const chosen = selectBestCards(urgent, totalManaCeiling, state);
  const left = totalManaCeiling - chosen.reduce((s, c) => s + c.effectiveCmc, 0);
  return [...chosen, ...selectBestCards(candidates.filter(c => !urgent.includes(c)), left, state)];
}

/** What a creature is worth on the table, including what it can do besides fighting. */
export const presence = (c, state) => evaluateCreatureValue(c, state) + (c.effect === 'lordEffect' ? 40 : 0)
  + (/^(destroy|damage|draw|tap|setPT|discard)/.test(c.activated?.effect ?? '') ? 40 : c.activated || c.triggered ? 10 : 0);

// How good it is to cast this now: the mana it uses, and what it is.
function castWorth({ card, effectiveCmc }, state) {
  const mana = effectiveCmc * 10;
  if (isCre(card)) return mana + presence(card, state) / 6;
  if (isManaArtifact(card)) return mana + (state.o.bf.filter(isLand).length < 6 ? 25 : 0);
  if (HELPS_NOW.has(card.effect)) return mana + 15;
  if (burnDamage(card, 1)) return mana + (/X/.test(card.cost) ? 5 : 10);
  return mana + 8;
}

// The cards worth most together that this much mana pays for, best first.
function selectBestCards(candidates, budget, state) {
  const all = candidates.map(c => ({ c, worth: castWorth(c, state) })).sort((a, b) => b.worth - a.worth).slice(0, 10);
  let best = { worth: 0, chosen: [] };
  // Together, and in their colors: mana for a green card isn't set aside without a green source.
  const payable = chosen => buildTapActions(state, chosen.map(c => dearer(c.effectiveCost, c.ransom)).reduce(cards.addCosts, '')).affordable;
  const pick = (i, left, worth, chosen) => {
    if (chosen.length && !payable(chosen)) return;
    if (worth > best.worth) best = { worth, chosen };
    for (let k = i; k < all.length; k++) {
      if (all[k].c.effectiveCmc <= left) pick(k + 1, left - all[k].c.effectiveCmc, worth + all[k].worth, [...chosen, all[k].c]);
    }
  };
  pick(0, budget, 0, []);
  return best.chosen;
}

/** The damage that gets past these blockers if each stops the strongest attacker it can. */
function damagePast(attackers, blockers, blockerSide, state) {
  const free = [...blockers];
  return [...attackers].sort((a, b) => getPow(b, state) - getPow(a, state)).reduce((sum, att) => {
    const able = free.filter(b => canBlockDuel(b, att, blockerSide, state));
    if (!able.length) return sum + Math.max(0, getPow(att, state));
    // The one that could stop the fewest others.
    const reach = b => attackers.filter(a => canBlockDuel(b, a, blockerSide, state)).length;
    free.splice(free.indexOf(able.reduce((a, b) => (reach(b) < reach(a) ? b : a))), 1);
    return sum;
  }, 0);
}

// What the player can hit with next turn, when everything of theirs has untapped.
const comingAttackers = state => state.p.bf.filter(c => isCre(c) && getPow(c, state) > 0 && !hasKw(c, KEYWORDS.DEFENDER.id, state)
  && !(c.enchantments ?? []).some(e => e.mod?.paralyzed) && !(c.tapped && c.counters?.PARALYSIS)
  && !c.counters?.RUIN && !(c.counters?.BRICK >= getPow(c, state)));
/** The damage of the player's next attack if only these creatures of the AI can block. */
const danger = (blockers, state) => damagePast(comingAttackers(state), blockers, state.o.bf, state);
const isPressed = state => danger(state.o.bf.filter(c => isCre(c) && !c.tapped), state) * 2 >= state.o.life;
const HELPS_NOW = new Set(['destroy', 'exileCreature', 'bounce', 'destroyTapped', 'wrathAll', 'addMana']);
const helpsNow = (card, state) => (isCre(card) && !isFleeting(card)) || HELPS_NOW.has(card.effect) || Boolean(burnDamage(card, 1))
  || (isManaArtifact(card) && card.cmc <= 1) || (isEnch(card) && /enchant creature/i.test(card.text ?? '') && comingAttackers(state).length > 0);

const manaCount = cost => Object.values(parseMana(cost)).reduce((s, v) => s + v, 0);
const dearer = (cost, by) => (by ? cost.replace(/^\d*/, n => String(Number(n) + by)) : cost);
// What Nether Void and its like want for this spell while it is on the stack. Infinity if nothing saves it.
const ransomFor = (card, xVal, state) => spellTaxes(state, { card, xVal }).reduce((sum, t) => sum + (t.cost ?? Infinity), 0);

// What the AI would pay for a card, with as much X as it wants to and can. Null if that is none. `ransom` is
// the mana it needs to have left after that.
function withX(card, state, ceiling) {
  if (card.ways && !card.way) {
    // Plasma Balls: the kicker that does the most, of those that the AI can pay.
    const way = cards.bestWay(card, state, kick => buildTapActions(state, applyCostTax(card.cost + kick, card, state)).affordable);
    const paid = way && withX({ ...card, way, cost: card.cost + (way.kick ?? '') }, state, ceiling);
    return paid && { ...paid, card: { ...card, way } };
  }
  if (card.multikicker && !card.way) {
    // Swarm and Army Ants: as often as the mana allows.
    for (let n = 8; n >= 0; n--) {
      const way = { kick: card.multikicker.repeat(n) };
      const paid = withX({ ...card, way, cost: card.cost + way.kick }, state, ceiling);
      if (paid && paid.effectiveCmc <= ceiling && (!n || buildTapActions(state, paid.effectiveCost).affordable)) return { ...paid, card: { ...card, way } };
    }
    return null;
  }
  const taxed = applyCostTax(card.cost, card, state);
  if (!/X/i.test(taxed)) {
    const ransom = ransomFor(card, null, state);
    if (ransom && (ransom === Infinity || !buildTapActions(state, dearer(taxed, ransom)).affordable)) return null;
    return { effectiveCost: taxed, xVal: null, effectiveCmc: manaCount(taxed) + ransom, ransom };
  }
  const { generic, ...colors } = parseMana(taxed.replace(/X/gi, ''));
  const baseManaNeeded = Object.values(colors).reduce((s, v) => s + v, generic);
  const letters = Object.entries(colors).map(([color, n]) => color.repeat(n)).join('');
  // What can pay for X if its text limits that, as far as the AI has it. A part of these can be paid too.
  const symbols = xLimitsOf(card) ? xSymbols(card, Math.max(0, ceiling - baseManaNeeded), more => buildTapActions(state, `${generic}${letters}${more}`).affordable) : null;
  const costWith = symbols !== null ? x => `${generic}${letters}${symbols.slice(0, xToPay(card, state, x))}` : x => `${generic + xToPay(card, state, x)}${letters}`;
  const ransom = x => ransomFor(card, x, state);
  if (ransom(1) === Infinity) return null;
  const fixed = fixedXOf(card, state, 'o');
  if (fixed !== null) {
    const effectiveCmc = baseManaNeeded + xToPay(card, state, fixed) + ransom(fixed);
    return effectiveCmc <= ceiling && buildTapActions(state, dearer(costWith(fixed), ransom(fixed))).affordable ? { effectiveCost: costWith(fixed), xVal: fixed, effectiveCmc, ransom: ransom(fixed) } : null;
  }
  let xVal = 0;
  while (xToPay(card, state, xVal + 1) <= (symbols?.length ?? ceiling - baseManaNeeded)) xVal++;
  while (xVal > 0 && !buildTapActions(state, dearer(costWith(xVal), ransom(xVal))).affordable) xVal--;
  if (xVal > 0) xVal = cards.chooseX(card, state, xVal);
  return xVal < 1 ? null : { effectiveCost: costWith(xVal), xVal, effectiveCmc: baseManaNeeded + xToPay(card, state, xVal) + ransom(xVal), ransom: ransom(xVal) };
}

// Greedy mana-fit: picks the combination of candidates that maximises mana spent
// without exceeding the budget. Runs a greedy descending pass then checks up to
// three "drop the largest" alternatives. O(n^2) but n is bounded by hand size.
export function selectBestCurve(candidates, manaBudget) {
  const sorted = [...candidates].sort((a, b) => b.effectiveCmc - a.effectiveCmc);
  const greedy = [];
  let remaining = manaBudget;
  for (const c of sorted) {
    if (c.effectiveCmc <= remaining) {
      greedy.push(c);
      remaining -= c.effectiveCmc;
    }
  }
  const greedyCost = greedy.reduce((s, c) => s + c.effectiveCmc, 0);

  if (sorted.length > 1) {
    for (let dropIdx = 0; dropIdx < Math.min(sorted.length, 3); dropIdx++) {
      const without = sorted.filter((_, i) => i !== dropIdx);
      const alt = [];
      let altRem = manaBudget;
      for (const c of without) {
        if (c.effectiveCmc <= altRem) {
          alt.push(c);
          altRem -= c.effectiveCmc;
        }
      }
      const altCost = alt.reduce((s, c) => s + c.effectiveCmc, 0);
      if (altCost > greedyCost) {
        return alt;
      }
    }
  }

  return greedy;
}

// The damage a burn spell does. Lava Axe is not here, since it can only hit a player.
export const burnDamage = (card, xVal) => ({
  damage1: numberOn(card, 0, 1), damage2: 2, damage3: numberOn(card, 0, 3), psionicBlast: numberOn(card, 0, 4), damageX: numberOn(card, 0, card.fixedX) ?? xVal ?? 3, disintegrate: xVal ?? 3, drainLife: xVal ?? 3,
  // A card script that can burn anything.
  script: card.aim === 'any' ? (n => (n === 'x' || n === 'share' ? xVal ?? 3 : n?.plus ?? n))(card.steps?.find(s => s.op === 'damage')?.amount) : undefined,
})[card.effect];
/** The damage that this spell on the stack is about to deal to one of its targets, or undefined if it isn't burn. */
export const burnOn = (item, iid) => (item.shares ? item.shares[iid] : item.card.effect === 'burnEach' ? burnsOf(item.card, item.xVal, item.kicked)[item.targets.indexOf(iid)] : burnDamage(item.card, item.xVal));

// Where to aim burn: at a player it nearly kills, else at the best creature worth
// killing, else at the player.
function burnTarget(card, state, xVal) {
  const damage = burnDamage(card, xVal);
  if (state.p.life <= Math.max(6, damage)) return 'p';
  const worthIt = c => {
    const needs = getTou(c, state) - (c.damage || 0);
    // An X spell takes all the mana, so it isn't for a creature that needs far less.
    if (needs > damage || (/X/.test(card.cost) && damage > needs + 2)) return false;
    return getPow(c, state) >= 2 || c.effect === 'lordEffect' || Boolean(c.activated);
  };
  const targets = state.p.bf.filter(c => isCre(c) && canTarget(c, card, state) && (card.burnsForGood ? !takesNoDamage(c) : !outlasts(c, state)) && worthIt(c));
  return targets.length ? targets.reduce((a, b) => (scoreThreat(b, state) > scoreThreat(a, state) ? b : a)).iid : 'p';
}

// Returns target array for a spell, or null if no valid target / shouldn't cast.
function selectTarget(card, state, profile, xVal = null) {
  if (isPerm(card) && !isCre(card)) return permanentTargets(card, state);

  const isCounter = card.effect === 'counter' || card.effect === 'counterCreature';
  if (isCounter) {
    const top = state.stack[state.stack.length - 1];
    if (!top || top.caster !== 'p') return null;
    if (card.effect === 'counterCreature' && !isCre(top.card)) return null;
    if (card.id === 'spell_blast') {
      const xv = xVal ?? 1;
      const hit = state.stack.filter(i => i.caster === 'p' && i.card.cmc === xv);
      if (!hit.length) return null;
      return [hit[hit.length - 1].id];
    }
    return [top.id];
  }
  if (card.effect === 'powerSink') {
    const top = state.stack[state.stack.length - 1];
    if (!top || top.caster !== 'p') return null;
    return [top.id];
  }

  const isRemoval = ['destroy','exileCreature','bounce','destroyTapped',
    'destroyArtifact','destroyArtifactGainCMC','destroyArtOrEnch'].includes(card.effect);
  if (isRemoval) {
    // Shatter and Disenchant say what they can hit, creature or not.
    const legal = { destroyArtifact: isArt, destroyArtifactGainCMC: isArt, destroyArtOrEnch: c => isArt(c) || isEnch(c) }[card.effect] ?? isCre;
    let threats = state.p.bf.filter(c => legal(c) && canTarget(c, card, state)
      && (/^(exile|bounce)/.test(card.effect) || /can't be regenerated/i.test(card.text ?? '') || !outlasts(c, state)));

    // Respect card restrictions so the AI never selects an illegal target.
    if (card.restriction === 'nonArtifactNonBlack') {
      threats = threats.filter(t => !hasColor(t, 'B') && !isArt(t));
    } else if (card.restriction === 'nonBlack') {
      threats = threats.filter(t => !hasColor(t, 'B'));
    }

    // destroyTapped: only tapped creatures are legal targets.
    if (card.effect === 'destroyTapped') {
      threats = threats.filter(t => t.tapped);
    }

    if (!threats.length) return null;
    // What isn't a creature has no fight to score, so its mana value stands in.
    const ability = c => (isCre(c) ? Math.max(0, presence(c, state) - evaluateCreatureValue(c, state)) / 10 : 0);
    const worth = c => (isCre(c) ? scoreThreat(c, state) + ability(c) : c.cmc ?? 0);
    const target = threats.reduce((a, b) => worth(a) >= worth(b) ? a : b);
    const targetScore = worth(target);
    // A small creature isn't worth a removal spell that something bigger may need soon.
    const kills = isCre(target) && ['destroy', 'exileCreature'].includes(card.effect);
    const minThreatForRemoval = card.cmc >= 4 || (kills && !isPressed(state)) ? 5 : 2;
    if (targetScore < minThreatForRemoval && state.p.life > 8) return null;
    return [target.iid];
  }

  if (burnDamage(card, xVal)) return [burnTarget(card, state, xVal)];

  if (card.effect === 'regrowthCreature' || card.effect === 'reanimateOwn') {
    if (!state.o.gy.some(isCre)) return null;
    return [];
  }

  // Regrowth targets a specific card in the caster's own graveyard at cast time.
  // Bail if graveyard is empty (nothing to recover).
  if (card.effect === 'regrowth') {
    if (!state.o.gy.length) return null;
    return [state.o.gy[state.o.gy.length - 1].iid];
  }

  if (card.effect === 'destroyTargetLand') {
    const land = selectLandToDestroy(state);
    if (!land) return null;
    return [land.iid];
  }

  const known = cards.spellTargets(card, state, xVal);
  if (known !== undefined) return known;

  // Nightmare without a Swamp, or Magpie without an artifact, would die at once.
  // So would Mystic Spirit without an enchantment.
  if (isCre(card) && (card.layerDef?.toughnessFn || card.grows || ['magpie', 'jaccartel'].includes(card.id))) {
    const arrived = { ...card, controller: 'o', counters: { ...card.etbCounters } };
    if (getTou(arrived, { ...state, o: { ...state.o, hand: state.o.hand.filter(c => c.iid !== card.iid), bf: [...state.o.bf, arrived] } }) <= 0) return null;
  }
  // Rathi Dragon would be sacrificed without its Mountains.
  const unless = card.triggeredAbilities?.flatMap(t => t.effect.steps ?? []).find(s => s.op === 'sacrificeUnless');
  if (unless && state.o.bf.filter(c => isLandOf(c, unless.land)).length < unless.amount) return null;
  // Greater Demon eats a creature each turn, and shouldn't have to begin with itself.
  if (card.upkeep === 'greatTollUpkeep' && !state.o.bf.some(isCre)) return null;
  // The Meemies hurt everybody each turn, so not when that would kill the AI first.
  if (card.upkeep === 'meemiesUpkeep' && state.o.life <= 3 * card.upkeepDamage && state.o.life <= state.p.life) return null;

  const targetsSelf = ['draw3','draw1','drawX','gainLife3','gainLifeX','gainLife1',
    'gainLife2','gainLife6','tutor'].includes(card.effect);
  const targetsOpp = ['damage5','chainLightning','ping'].includes(card.effect);
  const tgt = targetsSelf ? 'o' : targetsOpp ? 'p' : null;
  if (tgt) return [tgt];
  // An aimed spell that nobody taught it would do nothing without a target.
  return !isCre(card) && /\btarget (?!player|opponent)/i.test(card.text ?? '') ? null : [];
}

// Decide whether to cast a playable card and emit the action.
// Returns { actions, newVirtualState } or null if cast was skipped.
function evaluateAndCast(playable, spellTargets, virtualState, profile) {
  const { card, effectiveCost, xVal, ransom } = playable;

  // Score-based skip check (preserves Tier 2 behavior).
  const score = scoreSpellValue(card, virtualState, profile);
  if (score * profile.greedySpells < 0.10) {
    // Removal and counters bypass the score gate — they have their own gating in selectTarget.
    const isRemoval = ['destroy','exileCreature','bounce','destroyTapped',
      'destroyArtifact','destroyArtOrEnch'].includes(card.effect);
    const isCounter = card.effect === 'counter' || card.effect === 'counterCreature';
    if (!isRemoval && !isCounter) return null;
  }

  const { tapActions, affordable } = buildTapActions(virtualState, effectiveCost);
  if (!affordable || (ransom && !buildTapActions(virtualState, dearer(effectiveCost, ransom)).affordable)) return null;

  let nextVirtual = virtualState;

  // Track mana produced by tapping sources into a running pool.
  const vManaAfterTap = { ...virtualState.o.mana };

  for (const ta of tapActions) {
    if (ta.type === 'TAP_LAND') {
      nextVirtual = {
        ...nextVirtual,
        o: {
          ...nextVirtual.o,
          bf: nextVirtual.o.bf.map(c => c.iid === ta.iid ? { ...c, tapped: true } : c),
        },
      };
      // Credit the mana this land produced.
      const color = ta.mana || 'C';
      for (const ch of landTaps(getBF(virtualState, ta.iid), color, virtualState)) vManaAfterTap[ch] = (vManaAfterTap[ch] || 0) + 1;
    } else if (ta.type === 'TAP_ART_MANA') {
      const src = nextVirtual.o.bf.find(c => c.iid === ta.iid);
      nextVirtual = {
        ...nextVirtual,
        o: {
          ...nextVirtual.o,
          bf: nextVirtual.o.bf.map(c => c.iid === ta.iid ? { ...c, tapped: true } : c),
        },
      };
      // Credit each mana character this artifact produces.
      if (src) {
        for (const ch of manaFrom(src, virtualState, ta.mana)) {
          if ('WUBRGC'.includes(ch)) vManaAfterTap[ch] = (vManaAfterTap[ch] || 0) + 1;
        }
      }
    }
  }

  // What the taps will cost in life counts against the next spell of this plan.
  const pain = tapPain(virtualState, 'o', tapActions.map(a => a.iid), Object.fromEntries(tapActions.map(a => [a.iid, a.mana])));
  if (pain) nextVirtual = { ...nextVirtual, o: { ...nextVirtual.o, life: nextVirtual.o.life - pain } };

  // Deduct the spell's cost from the virtual pool so subsequent spells in
  // this planning loop see the correct remaining mana.
  const req = parseMana(effectiveCost);
  const poolAfterCast = { ...vManaAfterTap };
  for (const color of ['W', 'U', 'B', 'R', 'G', 'C']) {
    poolAfterCast[color] = Math.max(0, (poolAfterCast[color] || 0) - (req[color] || 0));
  }
  // Deduct generic cost from whatever colored mana remains (greedy, mirrors buildTapActions).
  let generic = req.generic || 0;
  for (const color of ['W', 'U', 'B', 'R', 'G', 'C']) {
    if (generic <= 0) break;
    const spend = Math.min(generic, poolAfterCast[color] || 0);
    poolAfterCast[color] = (poolAfterCast[color] || 0) - spend;
    generic -= spend;
  }
  if (isColorBlind(virtualState)) Object.assign(poolAfterCast, payMana(vManaAfterTap, effectiveCost));

  // Credit mana produced by this spell (e.g. Dark Ritual) into the pool so
  // subsequent spells in the planning loop see the extra mana as available.
  if (card.effect === 'addMana' && Array.isArray(card.mana)) {
    for (const ch of card.mana) {
      if ('WUBRGC'.includes(ch)) poolAfterCast[ch] = (poolAfterCast[ch] || 0) + 1;
    }
  }

  // The next burn spell in this plan needs another target.
  const burned = burnDamage(card, xVal) || card.effect === 'burnEach' ? spellTargets : [];

  nextVirtual = {
    ...nextVirtual,
    p: { ...nextVirtual.p, bf: nextVirtual.p.bf.filter(c => !burned.includes(c.iid)) },
    o: { ...nextVirtual.o, mana: poolAfterCast },
  };

  // Gate mana-producing spells: only cast if at least one additional spell
  // becomes affordable in the post-cast virtual state.
  if (card.effect === 'addMana') {
    const postCastPlayable = selectPlayableCards(nextVirtual, 'MAIN');
    const hasFollowUp = postCastPlayable.some(p => {
      if (p.card.effect === 'addMana') return false;
      const { affordable } = buildTapActions(nextVirtual, p.effectiveCost);
      return affordable;
    });
    if (!hasFollowUp) return null;
  }

  return {
    actions: [{
      type: 'PLAY_CARD',
      cardId: card.iid,
      targets: spellTargets,
      _tapActions: tapActions,
      _xVal: xVal,
      ...(card.multikicker && card.way?.kick && { _kicked: card.way.kick }),
    }],
    newVirtualState: nextVirtual,
  };
}

// --- TURN PLAN EVALUATION -----------------------------------------------------

// Apply a single PLAY_CARD action to a virtual state for scoring purposes only.
// Returns a new virtual state. Does NOT replicate full effect resolution — only
// approximate board impact (creatures enter, mana spent, life paid, hand reduced).
// This is a scoring heuristic, not a true simulator. See ENGINE_CONTRACT_SPEC known limitations.
function applyVirtualPlay(virtualState, action) {
  if (action.type !== 'PLAY_CARD') return virtualState;
  const card = virtualState.o.hand.find(c => c.iid === action.cardId);
  if (!card) return virtualState;

  let ns = {
    ...virtualState,
    o: {
      ...virtualState.o,
      hand: virtualState.o.hand.filter(c => c.iid !== action.cardId),
    },
  };

  if (isLand(card)) {
    ns = { ...ns, o: { ...ns.o, bf: [...ns.o.bf, { ...card, tapped: false }] } };
    return ns;
  }

  if (isCre(card)) {
    // Creature enters tapped+sick for scoring purposes (approximates next-turn impact).
    ns = { ...ns, o: { ...ns.o, bf: [...ns.o.bf, { ...card, tapped: false, summoningSick: true }] } };
  }

  // For removal, approximate the target's removal from the opponent's board.
  if (action.targets?.length && typeof action.targets[0] === 'string' &&
      action.targets[0] !== 'p' && action.targets[0] !== 'o') {
    const targetIid = action.targets[0];
    ns = {
      ...ns,
      p: { ...ns.p, bf: ns.p.bf.filter(c => c.iid !== targetIid) },
    };
  }

  // Credit mana-producing spells (e.g. Dark Ritual) into the virtual pool
  // so downstream scoring and planning see the mana as available.
  if (card.effect === 'addMana' && Array.isArray(card.mana)) {
    const newPool = { ...ns.o.mana };
    for (const ch of card.mana) {
      if ('WUBRGC'.includes(ch)) newPool[ch] = (newPool[ch] || 0) + 1;
    }
    ns = { ...ns, o: { ...ns.o, mana: newPool } };
  }

  return ns;
}

// Score a candidate plan by simulating each PLAY_CARD against virtualState
// and calling evaluateBoard on the resulting position.
function scoreTurnPlan(plan, baseState) {
  let virtual = baseState;
  for (const action of plan.actions) {
    if (action.type === 'PLAY_CARD') {
      virtual = applyVirtualPlay(virtual, action);
    }
  }
  return evaluateBoard(virtual);
}

function passPlan(phase) {
  return { phase, actions: [{ type: 'PASS_PRIORITY' }] };
}

// Winding up a Clockwork Beast taps it and takes the turn's mana, so it has to be worth it.
const WORTH_REWINDING = 3;

function planUpkeep(state, profile) {
  for (const beast of state.stack?.length ? [] : state.o.bf.filter(c => c.activated?.effect === 'rewindSelf' && !c.abilitiesLost && isReady(c, state))) {
    const missing = beast.etbCounters.P1P0 - (beast.counters?.P1P0 || 0);
    for (let x = missing; x >= WORTH_REWINDING; x--) {
      const { tapActions, affordable } = buildTapActions(state, String(x));
      if (affordable) return { phase: PHASE.UPKEEP, actions: [{ type: 'ACTIVATE_ABILITY', sourceId: beast.iid, xVal: x, targets: [], _tapActions: tapActions }] };
    }
  }
  const ability = cards.planAbility(state);
  if (ability) return { phase: PHASE.UPKEEP, actions: [ability] };
  return passPlan(PHASE.UPKEEP);
}

const BEFORE_COMBAT_DAMAGE_PHASES = new Set([
  'COMBAT_ATTACKERS', 'COMBAT_AFTER_ATTACKERS',
  'COMBAT_BLOCKERS',  'COMBAT_AFTER_BLOCKERS',
]);

// Cards in hand that the AI would cast now if it had the mana. Not X spells, which are never out of reach by much.
const outOfReach = (state, profile) => (state.stack?.length ? [] : state.o.hand.filter(c => !isLand(c) && c.cmc >= 3 && !/X/i.test(c.cost)
  && !isInst(c) && !heldInMain(c, state) && !buildTapActions(state, applyCostTax(c.cost, c, state)).affordable && selectTarget(c, state, profile) !== null));

function planMain(state, profile, phase) {
  const actions = [];
  let virtualState = state;

  // 1. Channel: top up colorless mana if it would let us cast a big spell.
  if (state.o.channelActive && state.o.life > 2) {
    const sorted = [...state.o.hand].filter(c => !isLand(c)).sort((a, b) => b.cmc - a.cmc);
    const bestSpell = sorted[0];
    if (bestSpell) {
      const { affordable } = buildTapActions(state, bestSpell.cost);
      if (!affordable) {
        const availMana = computeAvailableMana(state);
        const totalMana = Object.values(availMana).reduce((s, v) => s + v, 0);
        const shortfall = Math.max(0, bestSpell.cmc - totalMana);
        const channelCount = Math.min(shortfall, state.o.life - 2);
        for (let i = 0; i < channelCount; i++) {
          actions.push({ type: 'USE_CHANNEL', who: 'o' });
        }
        if (channelCount > 0) {
          virtualState = {
            ...state,
            o: {
              ...state.o,
              mana: { ...state.o.mana, C: (state.o.mana.C || 0) + channelCount },
              life: state.o.life - channelCount,
            },
          };
        }
      }
    }
  }

  // Multichannel: the mana that is missing for the biggest card it is enough for.
  if (state.o.multichannel !== undefined && !state.stack?.length) {
    for (const card of [...state.o.hand].filter(c => !isLand(c) && !/X/i.test(c.cost ?? '')).sort((a, b) => b.cmc - a.cmc)) {
      const mana = cards.lifeMana(state, card, state.o.multichannel);
      if (!mana || selectTarget(card, state, profile) === null) continue;
      actions.push(...[...mana].map(color => ({ type: 'USE_CHANNEL', who: 'o', color })));
      const pool = { ...state.o.mana };
      for (const color of mana) pool[color] = (pool[color] || 0) + 1;
      virtualState = { ...state, o: { ...state.o, mana: pool, multichannel: state.o.multichannel + mana.length } };
      break;
    }
  }

  // 2. Play a land if we have one and haven't played one this turn.
  // After queuing the land play, mirror it into virtualState so downstream mana
  // calculations see the new land and can cast spells on the same turn.
  // A land that gives no mana can wait for one that does.
  const landsInHand = state.o.hand.filter(c => isLand(c) && !isBottled(c, state) && !isOneTooMany(c, state, 'o'));
  // Dale and Moor let no other land follow them, so they come last.
  const land = landsInHand.find(c => !c.noMana && !c.noLandPlays) ?? landsInHand.find(c => !c.noMana) ?? landsInHand[0];
  if (land && state.landsPlayed < landDrops(state, 'o') && !landBan(state)) {
    actions.push({ type: 'PLAY_CARD', cardId: land.iid, targets: [], isLand: true });
    virtualState = {
      ...virtualState,
      o: {
        ...virtualState.o,
        hand: virtualState.o.hand.filter(h => h.iid !== land.iid),
        bf: [...virtualState.o.bf, { ...land, tapped: cards.arrivesTapped(land, virtualState), summoningSick: false }],
      },
      landsPlayed: state.landsPlayed + 1,
    };
  }

  const sweep = planSweep(virtualState);
  if (sweep) return { phase, actions: [...actions, sweep, { type: 'PASS_PRIORITY' }] };

  // Mana artifacts that make more than they cost go first (Moxes, Black Lotus,
  // Sol Ring, Mana Vault), so the rest of the turn can use them.
  if (!state.stack?.length) {
    const quick = virtualState.o.hand
      .filter(c => isManaArtifact(c) && manaFrom(c, virtualState).length > c.cmc)
      .sort((a, b) => a.cmc - b.cmc);
    for (const card of quick) {
      const cast = evaluateAndCast({ card, effectiveCost: card.cost, xVal: null }, [], virtualState, profile);
      if (!cast) continue;
      actions.push(...cast.actions);
      const { o } = cast.newVirtualState;
      virtualState = { ...cast.newVirtualState, o: { ...o,
        hand: o.hand.filter(c => c.iid !== card.iid),
        bf: [...o.bf, { ...card, controller: 'o', tapped: cards.arrivesTapped(card, virtualState) }],
      } };
    }
  }

  // Illusionary Mask: a creature that would otherwise be cast for all to see. The rest follows once it is there.
  const masked = cards.planMask(virtualState);
  if (masked) return { phase, actions: [...actions, masked, { type: 'PASS_PRIORITY' }] };

  // Extra mana from Apprentice Wizard and the like, if there is a card out of reach that it pays for.
  const boost = cards.planBoost(virtualState, outOfReach(virtualState, profile));
  if (boost?.waits) return { phase, actions: [...actions, boost.action, { type: 'PASS_PRIORITY' }] };
  if (boost) {
    const paid = { card: boost.card, effectiveCost: applyCostTax(boost.card.cost, boost.card, virtualState), xVal: null };
    const targets = selectTarget(boost.card, boost.after, profile);
    const cast = targets && evaluateAndCast(paid, targets, boost.after, profile);
    if (cast) return { phase, actions: [...actions, boost.action, ...cast.actions, { type: 'PASS_PRIORITY' }] };
  }

  // 3. Generate primary plan (greedy curve fit via selectBestCurve).
  // After any addMana spell resolves, re-select playable cards from the updated
  // virtual state so that ramp-unlocked follow-ups enter the iteration.
  const wanted = (card, xVal) => selectTarget(card, virtualState, profile, xVal) !== null;
  const primaryPlayable = selectPlayableCards(virtualState, phase, wanted);
  const primaryActions = [];
  let primaryVirtual = virtualState;
  const primaryTried = new Set();
  let pi = 0;
  while (pi < primaryPlayable.length) {
    const entry = primaryPlayable[pi++];
    if (primaryTried.has(entry.card.iid)) continue;
    primaryTried.add(entry.card.iid);
    const targets = selectTarget(entry.card, primaryVirtual, profile, entry.xVal);
    if (targets === null) continue;
    const result = evaluateAndCast(entry, targets, primaryVirtual, profile);
    if (!result) continue;
    primaryActions.push(...result.actions);
    primaryVirtual = result.newVirtualState;
    // Ramp spell resolved: re-query playable cards so newly-affordable spells
    // are added to the candidate list for this planning pass.
    if (entry.card.effect === 'addMana') {
      for (const newEntry of selectPlayableCards(primaryVirtual, phase)) {
        if (!primaryTried.has(newEntry.card.iid)) primaryPlayable.push(newEntry);
      }
    }
  }

  // 4. Generate alternative plan: cast cheapest-first (tempo curve) using the same
  // candidate set returned by selectBestCurve, but ordered lowest-CMC first.
  // Same ramp re-selection logic applied here.
  const altPlayable = [...primaryPlayable.slice(0, primaryPlayable.length)]
    .sort((a, b) => a.effectiveCmc - b.effectiveCmc);
  const altActions = [];
  let altVirtual = virtualState;
  const altTried = new Set();
  let ai = 0;
  while (ai < altPlayable.length) {
    const entry = altPlayable[ai++];
    if (altTried.has(entry.card.iid)) continue;
    altTried.add(entry.card.iid);
    const targets = selectTarget(entry.card, altVirtual, profile, entry.xVal);
    if (targets === null) continue;
    const result = evaluateAndCast(entry, targets, altVirtual, profile);
    if (!result) continue;
    altActions.push(...result.actions);
    altVirtual = result.newVirtualState;
    if (entry.card.effect === 'addMana') {
      for (const newEntry of selectPlayableCards(altVirtual, phase)) {
        if (!altTried.has(newEntry.card.iid)) altPlayable.push(newEntry);
      }
    }
  }

  // 5. Choose between the two plans.
  // High-aggression profiles (>= 0.9, currently KARAG) use MCTS for plan selection.
  // All other profiles fall back to evaluateBoard score comparison.
  let chosenActions;
  let chosenVirtual;

  if (profile.aggression >= 0.9 && primaryActions.length > 0 && altActions.length > 0) {
    // Pass pre-simulated virtual states as nextState so scoreMoves/MCTS starts
    // rollouts from the correct post-plan position (TD-002 fix).
    // action field is kept as a no-op sentinel so the candidate shape is consistent
    // with the planAttack call site; scoreMoves ignores it when nextState is present.
    const candidates = [
      { action: { type: 'ADVANCE_PHASE' }, nextState: primaryVirtual, label: 'primary' },
      { action: { type: 'ADVANCE_PHASE' }, nextState: altVirtual,     label: 'alt' },
    ];
    const best = getBestMove(virtualState, candidates, 600);
    if (best == null) {
      // MCTS returned nothing (unknown PLAN type or empty rollout); fall back to scoring.
      const primaryScore = scoreTurnPlan({ actions: primaryActions }, virtualState);
      const altScore    = scoreTurnPlan({ actions: altActions },    virtualState);
      chosenActions = primaryScore >= altScore ? primaryActions : altActions;
      chosenVirtual = primaryScore >= altScore ? primaryVirtual : altVirtual;
    } else if (best.label === 'alt') {
      chosenActions = altActions;
      chosenVirtual = altVirtual;
    } else {
      chosenActions = primaryActions;
      chosenVirtual = primaryVirtual;
    }
  } else {
    const primaryScore = scoreTurnPlan({ actions: primaryActions }, virtualState);
    const altScore    = scoreTurnPlan({ actions: altActions },    virtualState);
    chosenActions = primaryScore >= altScore ? primaryActions : altActions;
    chosenVirtual = primaryScore >= altScore ? primaryVirtual : altVirtual;
  }

  for (const a of chosenActions) actions.push(a);

  // 6. Activated abilities (Tier 2).
  const activated = planActivatedAbilities(chosenVirtual, profile);
  for (const a of activated) actions.push(a);
  const ability = planTapper(chosenVirtual) ?? planTakeOff(chosenVirtual, phase) ?? cards.planAbility(chosenVirtual) ?? planPaidAbility(chosenVirtual, phase);
  if (ability) actions.push(ability);
  // With nothing else to do, a card that is of no use now is cycled.
  const cycle = !actions.length && cards.planCycle(chosenVirtual);
  if (cycle) actions.push(cycle);

  actions.push({ type: 'PASS_PRIORITY' });
  return { phase, actions };
}

// --- BANDING (CR 702.22) -------------------------------------------------
// AI.js remains strictly read-only: this only ever returns a FORM_BAND
// action for planAttack to append to its plan, it never mutates state.

// Same aggression tier planAttack already uses for other risky/tactical
// judgment calls (the MCR-evaluated risky-attack branch below).
const BAND_AGGRESSION_THRESHOLD = 0.8;
// Banding is only a clear win for the attacker when there's a lower-value
// creature worth sacrificing (it can take all of the damage, 702.22k) to
// protect a higher-value one -- an evenly-matched pair gains nothing and
// eats the 702.22h downside (one block now stops the whole group) for free.
const BAND_VALUE_GAP_RATIO = 0.6;

const isMuchLess = (a, b, state) => evaluateCreatureValue(a, state) + 40 <= evaluateCreatureValue(b, state);

// Whether `best` should attack in a band with `leader`, who takes all of a blocker's damage (CR 702.22k): something
// could block `best` and kill it. Whoever blocks one of them faces both, so it has to die from that, or else the
// leader would be lost for nothing.
function shelters(leader, best, state) {
  if (leader === best || !isMuchLess(leader, best, state)) return false;
  const foes = state.p.bf.filter(b => isCre(b) && !b.tapped && [leader, best].some(c => canBlockDuel(b, c, state.p.bf, state)));
  const hits = [leader, best].map(c => b => (isProtectedFromSource(b, c, state) ? 0 : getPow(c, state)));
  return foes.some(b => canBlockDuel(b, best, state.p.bf, state) && foreseeFight(best, b, state).attDies)
    && foes.every(b => getPow(b, state) < toughnessLeft(leader, state) || hits.reduce((sum, hit) => sum + hit(b), 0) >= toughnessLeft(b, state));
}

// Whether `leader` can take `best` into a band: with banding, or if they are two of a kind that band with each other.
const canLead = (leader, best, state) => hasKw(leader, KEYWORDS.BANDING.id, state) || bandGroups([leader, best], state).some(g => g.all.length === 2);

/** Who should get banding before the attack to protect the best attacker, or null if nobody needs it. `may`: who can get it. */
export function bandLeader(attackers, state, may = () => true) {
  if (attackers.some(c => hasKw(c, KEYWORDS.BANDING.id, state))) return null;
  const best = bestBy(attackers, c => evaluateCreatureValue(c, state));
  return leastValuable(attackers.filter(c => may(c) && c.effect !== 'lordEffect' && shelters(c, best, state)), state);
}

// getBandFormationAction: decides whether the AI's already-declared attacker
// set contains a CR 702.22c-legal, value-justified band to form, and if so
// returns the FORM_BAND action for it (or null). Pure function -- reads
// `state` and the attackerIds planAttack already committed to, mutates
// nothing.
function getBandFormationAction(state, profile, attackerIds) {
  if (attackerIds.length < 2) return null;

  const attackers = attackerIds.map(iid => getBF(state, iid)).filter(Boolean);
  if (profile.aggression < BAND_AGGRESSION_THRESHOLD) return null;
  const bandingMembers = attackers.filter(c => hasKw(c, KEYWORDS.BANDING.id, state));
  // CR 702.22c again: any number of a kind, if one of them has "bands with other" of that kind.
  const pack = bandingMembers.length ? null : bestBy(bandGroups(attackers, state), g => g.all.length);
  if (!bandingMembers.length && !pack) return null;

  const nonBandingMembers = attackers.filter(c => !hasKw(c, KEYWORDS.BANDING.id, state));

  // CR 702.22c: at least one member must have banding, at most one may lack it.
  let eligible;
  if (pack) {
    eligible = pack.all;
  } else if (bandingMembers.length >= 2) {
    eligible = bandingMembers;
  } else if (nonBandingMembers.length >= 1) {
    // Only one banding attacker -- pair it with the highest-value non-banding
    // attacker (the one most worth protecting via the 702.22k choice).
    const bestPartner = nonBandingMembers.reduce((best, c) =>
      evaluateCreatureValue(c, state) > evaluateCreatureValue(best, state) ? c : best
    );
    eligible = [bandingMembers[0], bestPartner];
  } else {
    return null; // lone banding attacker, nobody to band with
  }

  const values = eligible.map(c => evaluateCreatureValue(c, state));
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  if (lo >= hi * BAND_VALUE_GAP_RATIO) return null; // evenly matched -- skip

  return { type: 'FORM_BAND', iids: eligible.map(c => c.iid) };
}

// How the AI divides `damage` from `source` among creatures of its own when it may choose, as { shares, lost }: all on
// one that survives it or dies anyway, or so that nobody dies, or else all on the least valuable.
export function spreadDamage(damage, creatures, source, state) {
  const planned = c => Object.values(state.turnState?.combatDamageShares ?? {}).reduce((sum, shares) => sum + (shares[c.iid] ?? 0), 0);
  const needs = c => toughnessLeft(c, state) - planned(c);
  const allOn = one => Object.fromEntries(creatures.map(c => [c.iid, c === one ? damage : 0]));
  const taker = creatures.find(c => needs(c) <= 0 || needs(c) > damage || c.regenerating
    || hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, state) || isProtectedFromSource(c, source, state));
  if (taker) return { shares: allOn(taker), lost: 0 };
  if (creatures.reduce((sum, c) => sum + needs(c) - 1, 0) >= damage) {
    let left = damage;
    return { shares: Object.fromEntries(creatures.map(c => {
      const share = Math.min(left, needs(c) - 1);
      left -= share;
      return [c.iid, share];
    })), lost: 0 };
  }
  const least = leastValuable(creatures, state);
  return { shares: allOn(least), lost: evaluateCreatureValue(least, state) };
}

// Kills what is worth the most to the player. The last creature takes what is left over.
function focusDamage(damage, creatures, source, state) {
  const killsOf = (list, left) => {
    if (!list.length) return { iids: [], killed: 0 };
    const [next, ...rest] = list;
    const without = killsOf(rest, left);
    const needs = Math.max(0, toughnessLeft(next, state));
    if (needs > left || isProtectedFromSource(next, source, state)) return without;
    const after = killsOf(rest, left - needs);
    const killed = after.killed + evaluateCreatureValue(next, state);
    return killed > without.killed ? { iids: [next.iid, ...after.iids], killed } : without;
  };
  const { iids } = killsOf(creatures, damage);
  let left = damage;
  const shares = Object.fromEntries(creatures.map(x => {
    const share = iids.includes(x.iid) ? Math.max(0, toughnessLeft(x, state)) : 0;
    left -= share;
    return [x.iid, share];
  }));
  shares[iids[0] ?? creatures[0].iid] += left;
  return { shares };
}

// chooseBandingDamageOrder: the shares of each creature when the AI divides
// combat damage (askDivision in DuelCore.js), with banding or for any creature
// that fights several. If the player can take some of it, there is enough to
// kill every blocker, and the usual division does that and tramples over.
export function chooseBandingDamageOrder(choice, state) {
  if (choice.recipients.some(r => r.player)) return choice.options[0].shares;
  const creatures = choice.recipients.map(({ iid }) => getBF(state, iid));
  const divide = creatures[0].controller === 'o' ? spreadDamage : focusDamage;
  return divide(choice.damage, creatures, getBF(state, choice.sourceCardId), state).shares;
}


// chooseDiscardToLibrary: answers Library of Leng's discardToLibraryChoice.
// Same cost-conscious convention as the rest of this file -- keep the card
// over a random draw only when it's a cheap nonland the AI can recast soon
// (cmc at most the AI's own land count); otherwise let it go to the
// graveyard. The card is looked up by choice.cardIid in the AI's own
// graveyard (this choice is only ever offered to the discarding player).
export function chooseDiscardToLibrary(choice, state) {
  const card = state.o.gy.find(c => c.iid === choice.cardIid);
  if (!card) return 'graveyard';
  if (isLand(card)) return 'graveyard';
  const landCount = state.o.bf.filter(isLand).length;
  return card.cmc <= landCount ? 'library' : 'graveyard';
}

// chooseCopyTarget: answers Chain Lightning's copyOffer, for an AI that can pay. The mana is worth it: its
// opponent's best creature that the copy kills, or else its opponent.
export function chooseCopyTarget(choice, state) {
  const damage = burnDamage(choice.spell.card);
  const killable = choice.options.map(o => getBF(state, o.id))
    .filter(c => c?.controller === 'p' && canTarget(c, choice.spell.card, state) && toughnessLeft(c, state) <= damage);
  const best = bestBy(killable, c => evaluateCreatureValue(c, state));
  return state.p.life > damage && best ? best.iid : 'p';
}

// chooseLegendRuleKeep: answers CR 704.5j's legendRuleChoice. Keeps whichever
// same-named legendary copy has more invested value -- counters, attached
// Auras, and damage-adjusted toughness (a copy sitting on marked damage is
// worth less than an undamaged one) -- falling back to the first option
// deterministically when nothing distinguishes them. Fully DETERMINISTIC --
// same inputs, same pick; no RNG (same policy-function convention as
// chooseDiscardToLibrary/chooseMarufFetch above).
export function chooseLegendRuleKeep(choice, state) {
  const options = choice?.options || [];
  if (!options.length) return null;
  const investedValue = (iid) => {
    const c = getBF(state, iid);
    if (!c) return -Infinity;
    const counterTotal = Object.values(c.counters || {}).reduce((a, b) => a + b, 0);
    const auraCount = (c.enchantments || []).length;
    const damageAdjustedToughness = getTou(c, state) - (c.damage || 0);
    return counterTotal * 10 + auraCount * 10 + damageAdjustedToughness;
  };
  return options.reduce((best, o) => (investedValue(o.id) > investedValue(best.id) ? o : best), options[0]).id;
}

// chooseMarufFetch: answers Ring of Ma'ruf's pendingMarufPicks for the AI.
// Picks from the pseudo-binder (an id-string list, not instances): prefer the
// highest-cmc nonland the AI could plausibly cast (cmc at most its battlefield
// land count), else the lowest-cmc nonland, else the first id. Fully
// DETERMINISTIC -- same inputs, same pick; no RNG (same policy-function
// convention as chooseDiscardToLibrary above).
export function chooseMarufFetch(binderIds, state) {
  if (!binderIds || !binderIds.length) return null;
  const cards = binderIds.map(id => getCardById(id)).filter(Boolean);
  const nonLands = cards.filter(c => !isLand(c));
  if (!nonLands.length) return binderIds[0];
  const landCount = state.o.bf.filter(isLand).length;
  const castable = nonLands.filter(c => (c.cmc || 0) <= landCount);
  if (castable.length) {
    // Highest cmc castable; reduce keeps the earlier card on ties (deterministic).
    return castable.reduce((a, b) => ((b.cmc || 0) > (a.cmc || 0) ? b : a)).id;
  }
  // Nothing castable yet: cheapest nonland, soonest to become playable.
  return nonLands.reduce((a, b) => ((b.cmc || 0) < (a.cmc || 0) ? b : a)).id;
}

// chooseGYCardReturn: answers Regrowth/Adun Oakenshield's gyCardChoice. Prefers
// the highest-value creature by evaluateCreatureValue (the richest heuristic
// available); for Regrowth's any-card case a candidate that isn't a creature
// falls back to cmc-based scoring, scaled to roughly the same range as
// evaluateCreatureValue's output so a high-impact noncreature can still beat a
// weak creature. Fully DETERMINISTIC -- same inputs, same pick; no RNG (same
// policy-function convention as chooseLegendRuleKeep/chooseMarufFetch above).
export function chooseGYCardReturn(choice, state) {
  const options = choice?.options || [];
  if (!options.length) return null;
  const controller = choice.controller;
  const scoreOf = (iid) => {
    const c = state[controller]?.gy.find(g => g.iid === iid);
    if (!c) return -Infinity;
    return isCre(c) ? evaluateCreatureValue(c, state) : (c.cmc || 0) * 15;
  };
  return options.reduce((best, o) => (scoreOf(o.id) > scoreOf(best.id) ? o : best), options[0]).id;
}

// What happens if `blocker` blocks `att`, counting first strike, protection and
// damage already taken. attPower is what the blocker faces, which is more than att's own
// power when att is in a band.
function foreseeFight(att, blocker, state, attPower = getPow(att, state)) {
  const kills = (power, victim) => power > 0 && power >= getTou(victim, state) - (victim.damage || 0) && !outlasts(victim, state);
  // No Quarter: the one with less power is destroyed before there is any damage.
  const gap = getPow(att, state) - getPow(blocker, state);
  const weaker = gap > 0 ? blocker : att;
  if (gap && [...state.p.bf, ...state.o.bf].some(c => c.id === 'no_quarter') && !willRegenerate(weaker, state)) return { attDies: weaker === att, blockerDies: weaker === blocker };
  const attKills = kills(raised(state, null, attPower), blocker) && !isProtectedFromSource(blocker, att, state);
  const blockerKills = kills(raised(state, null, getPow(blocker, state)), att) && !isProtectedFromSource(att, blocker, state);
  const attFirst = hasKw(att, KEYWORDS.FIRST_STRIKE.id, state);
  const blockerFirst = hasKw(blocker, KEYWORDS.FIRST_STRIKE.id, state);
  const attDies = blockerKills && !(attKills && attFirst && !blockerFirst);
  const blockerDies = attKills && !(blockerKills && blockerFirst && !attFirst);
  // Frumious Bandersnatch takes whoever fought it along.
  const bursts = (dead, other) => dead.deathBurst >= getTou(other, state) - (other.damage || 0) && !outlasts(other, state);
  return { attDies: attDies || (blockerDies && bursts(blocker, att)), blockerDies: blockerDies || (attDies && bursts(att, blocker)) };
}

export const totalPower = (creatures, state) => creatures.reduce((sum, c) => sum + getPow(c, state), 0);

export const combats = state => (state.attackers || []).map(iid => getBF(state, iid)).filter(Boolean)
  // High Treason: a traitor doesn't hurt the player that it was sent against, so it counts as blocked.
  .map(att => ({ att, blockers: getEffectiveBlockers(state, att.iid), blocked: isBlocked(state, att.iid) || isTraitor(state, att.iid) }));

// The AI's creatures that fight in this combat. Allies are the other creatures blocking the same attacker.
export const ownFights = state => combats(state).filter(f => f.blockers.length).flatMap(({ att, blockers }) => (state.active === 'o'
  ? [{ c: att, foes: blockers, allies: [] }]
  : blockers.map(c => ({ c, foes: [att], allies: blockers.filter(b => b !== c) }))));

// foreseeFight for `c`, as the blocker, with each creature that it fights.
export const foreseeCombat = (c, foes, allies, state) => foes.map(foe => ({
  foe, ...foreseeFight({ ...foe, damage: (foe.damage || 0) + raised(state, null, totalPower(allies, state)) }, c, state, totalPower(foes, state)),
}));

// The best creature that c kills, less c itself if it dies.
export function combatOutcome(c, foes, allies, state) {
  const results = foreseeCombat(c, foes, allies, state);
  const kills = results.filter(r => r.attDies).map(r => evaluateCreatureValue(r.foe, state));
  return Math.max(0, ...kills) - (results.some(r => r.blockerDies) ? evaluateCreatureValue(c, state) : 0);
}

// --- CREATURE ABILITIES -------------------------------------------------------

export const isReady = (c, state) => !c.tapped && (!isCre(c) || !c.summoningSick || hasKw(c, KEYWORDS.HASTE.id, state));

// Damage that a creature deals by tapping, to the target and to its controller.
const SHOTS = { ping: { damage: 1, own: 0 }, orcishArtillery: { damage: 2, own: 3 } };
// What a creature destroys by tapping.
const ASSASSINS = { destroyTapped: c => c.tapped, destroyIslandwalker: (c, state) => hasKw(c, KEYWORDS.ISLANDWALK.id, state) };

// Better at home than in an attack, which would tap it.
const worksByTapping = c => c.activated?.cost === 'T' && (c.activated.effect in SHOTS || c.activated.effect in ASSASSINS);

// Prodigal Sorcerer, Orcish Artillery, Royal Assassin and the like, or null. They kill the best creature that they
// can. Damage that doesn't hurt the AI goes to the player at the end of the player's turn.
function planTapper(state) {
  for (const source of state.o.bf.filter(c => worksByTapping(c) && isReady(c, state))) {
    const { effect } = source.activated;
    const { damage, own } = SHOTS[effect] ?? { damage: 0, own: 0 };
    const at = target => ({ type: 'ACTIVATE_ABILITY', sourceId: source.iid, targets: [target], _tapActions: [] });
    if (damage && state.p.life <= damage && state.o.life > own) return at('p');
    const falls = c => (damage ? damage >= toughnessLeft(c, state) + (c.damageShield || 0) : ASSASSINS[effect](c, state));
    const best = bestBy(state.p.bf.filter(c => isCre(c) && falls(c) && canTarget(c, source, state) && !c.regenerating
      && !hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, state)), c => evaluateCreatureValue(c, state));
    if (best && (!own || (state.o.life > own + 5 && scoreThreat(best, state) >= 2))) return at(best.iid);
    if (damage && !own && state.active === 'p' && state.phase === PHASE.END) return at('p');
  }
  // Witch Hunter can only hurt the player.
  if (state.p.life <= 1 || (state.active === 'p' && state.phase === PHASE.END)) {
    for (const source of state.o.bf.filter(c => isReady(c, state))) {
      const ability = source.activatedAbilities?.find(ab => ab.effect === 'pingPlayer');
      if (ability) return { type: 'ACTIVATE_ABILITY', sourceId: source.iid, abilityId: ability.id, targets: ['p'], _tapActions: [] };
    }
  }
  return null;
}

// What one use of a pump ability gives to its creature, or to the creature that its Aura enchants.
const PUMPS = {
  pumpPower: { power: 1 }, pumpPower2: { power: 2 }, nalathniDragonPump: { power: 1 }, pumpPowerEOT: { power: 1 }, pumpHostPower: { power: 1 },
  pumpToughness: { toughness: 1 }, pumpHostToughness: { toughness: 1 },
  pumpSelf: { power: 1, toughness: 1 }, pumpSelfEOT: { power: 1, toughness: 1 }, pumpHostPP: { power: 1, toughness: 1 },
};
// Dragon Whelp and Nalathni Dragon are sacrificed after the fourth time.
const SAFE_DRAGON_PUMPS = 3;

// The cost of using an ability `n` times: "2" twice is "4", "R" twice is "RR".
function costTimes(cost, n) {
  const { generic, ...colors } = parseMana(cost);
  return `${generic * n || ''}${Object.entries(colors).map(([color, count]) => color.repeat(count * n)).join('')}`;
}

// Firebreathing and its like, once blocks are final: on an unblocked attacker with all the mana there is, or on
// a creature whose fight improves with what the AI can pay. One use at a time. The next plan carries on.
function planPump(state) {
  if (state.phase !== PHASE.COMBAT_AFTER_BLOCKERS || state.stack?.length || state.fogActive) return null;
  const fights = ownFights(state);
  const unblocked = state.active === 'o' ? combats(state).filter(f => !f.blocked).map(f => f.att) : [];
  const lethal = totalPower(unblocked, state) >= state.p.life;

  // El Timtor's Charm, Felice of Many Colors and Viscous Blob have several, each with its own numbers.
  const pumps = state.o.bf.flatMap(source => [source.activated, ...(source.activatedAbilities ?? []).filter(a => a.by || a.boost || (selfPumpOf(a) && !a.price && !a.life && !a.cost && !a.sorceryOnly))].filter(Boolean).map(ability => ({ source, ability })));
  for (const { source, ability } of pumps) {
    const own = ability !== source.activated;
    let pump = ability.by ?? ability.boost ?? selfPumpOf(ability) ?? PUMPS[ability.effect];
    // Spike Soldier: a +1/+1 counter for +2/+2.
    if (ability.removes === 'P1P1' && pump) pump = { power: (pump.power ?? 0) - 1, toughness: (pump.toughness ?? 0) - 1 };
    const cost = own ? ability.mana ?? '' : ability.cost;
    if (!pump || /[T,X]|sac|counter/.test(cost) || isUsedUp(source, ability, state)) continue;
    const host = /Host/.test(ability.effect) ? state.o.bf.find(c => c.enchantments?.some(e => e.iid === source.iid)) : source;
    if (!host) continue;

    const used = state.turnState.activationCounts?.[source.iid] ?? 0;
    const allowed = ability.effect === 'nalathniDragonPump' ? SAFE_DRAGON_PUMPS - used : ability.removes ? source.counters?.[ability.removes] ?? 0
      : ability.onceEachTurn ? 1 : ability.usesEachTurn ? ability.usesEachTurn - state.turnState.activatedOnceIids.filter(iid => iid === source.iid).length
        // A pump that costs toughness stops before it kills its own creature.
        : pump.toughness < 0 ? Math.floor((toughnessLeft(host, state) - 1) / -pump.toughness) : Infinity;
    const canPay = n => {
      const { tapActions, affordable } = buildTapActions(state, costTimes(cost, n));
      return affordable && keepsCounterMana(state, tapActions);
    };
    let most = 0;
    while (most < Math.min(allowed, 20) && canPay(most + 1)) most++;
    if (!most) continue;

    const times = n => ({ ...host, eotBuffs: [...(host.eotBuffs || []), { power: (pump.power ?? 0) * n, toughness: (pump.toughness ?? 0) * n }] });
    const fight = fights.find(f => f.c.iid === host.iid);
    const pays = fight
      ? combatOutcome(times(most), fight.foes, fight.allies, state) > combatOutcome(host, fight.foes, fight.allies, state)
      : pump.power > 0 && !lethal && unblocked.some(c => c.iid === host.iid)
        // A counter is only spent on the last damage.
        && (ability.removes !== 'P1P1' || totalPower(unblocked, state) + pump.power * most >= state.p.life);
    if (pays && own) return { type: 'ACTIVATE_ABILITY', sourceId: source.iid, abilityId: ability.id, targets: [], _tapActions: buildTapActions(state, cost).tapActions };
    if (pays) return activation(source, [], state);
  }
  return null;
}

// Goblin Balloon Brigade: over blockers that couldn't stop it in the air. Null if there is nothing to gain.
function planTakeOff(state, phase) {
  if (phase !== PHASE.MAIN_1) return null;
  const blockers = state.p.bf.filter(c => isCre(c) && !c.tapped);
  const stops = c => blockers.some(b => canBlockDuel(b, c, state.p.bf, state));
  const flier = state.o.bf.find(c => c.activated?.effect === 'gainFlying' && isReady(c, state) && getPow(c, state) > 0 && stops(c)
    && !stops({ ...c, eotBuffs: [...(c.eotBuffs || []), { keywords: [KEYWORDS.FLYING.id] }] }));
  return flier ? activation(flier, [], state) : null;
}

// Where to cast Berserk, once blocks are final: on the AI's attacker if that wins the duel, or on a good attacker of
// the player, which dies at the end of the turn, if the AI can take the damage. Null to keep it.
function berserkTarget(card, state) {
  if (state.phase !== PHASE.COMBAT_AFTER_BLOCKERS || state.stack?.length || state.fogActive) return null;
  const fights = combats(state);
  const unblockedPower = totalPower(fights.filter(f => !f.blocked).map(f => f.att), state);
  // It has trample then.
  const getsThrough = ({ att, blockers, blocked }) => (blocked
    ? unblockedPower + Math.max(0, 2 * getPow(att, state) - blockers.reduce((sum, b) => sum + toughnessLeft(b, state), 0))
    : unblockedPower + getPow(att, state));
  const legal = fights.filter(f => canTarget(f.att, card, state));
  if (state.active === 'o') {
    const winner = unblockedPower < state.p.life && legal.find(f => getsThrough(f) >= state.p.life);
    return winner ? [winner.att.iid] : null;
  }
  const best = bestBy(legal.filter(f => scoreThreat(f.att, state) >= 5 && state.o.life - getsThrough(f) >= 5), f => evaluateCreatureValue(f.att, state));
  return best && [best.att.iid];
}

// --- REGENERATION -------------------------------------------------------------

// What a regeneration ability takes off its creature instead of mana.
const REGENERATION_COUNTERS = { scavengingGhoulRegen: 'CORPSE', matrixRegen: 'MATRIX' };

const isRegeneration = effect => /^regenerate/.test(effect ?? '') || effect in REGENERATION_COUNTERS;

// The first way the AI has to regenerate `c`, as a planned action, or null. Its creature's own abilities
// come first, then other permanents, then Death Ward.
function planRegenerationOf(c, state) {
  if (c.cantRegenerateThisTurn) return null;
  const pay = (cost, action) => {
    const { tapActions, affordable } = buildTapActions(state, cost);
    return affordable ? { ...action, _tapActions: tapActions } : null;
  };
  const use = (source, cost, more) => pay(cost, { type: 'ACTIVATE_ABILITY', sourceId: source.iid, targets: [c.iid], ...more });

  for (const ability of [c.activated, c.lordAbilityGiven]) {
    const counter = REGENERATION_COUNTERS[ability?.effect];
    if (ability?.effect !== 'regenerate' && !(c.counters?.[counter] > 0)) continue;
    const plan = use(c, counter ? '' : ability.cost, ability === c.lordAbilityGiven ? { abilityId: ability.id } : {});
    if (plan) return plan;
  }
  for (const source of state.o.bf) {
    const ready = !source.tapped && !(isCre(source) && source.summoningSick);
    const onLand = source.activatedAbilities?.find(a => a.effect === 'regenerateElephant');
    const plan = source.activated?.effect === 'regenerateHost' && c.enchantments?.some(e => e.iid === source.iid)
      ? use(source, source.activated.cost)
      : source.activated?.effect === 'regenerateTarget' && ready && canTarget(c, source, state)
        ? use(source, manaCostOf(source))
        : onLand && ready && (c.subtypeEff ?? c.subtype ?? '').includes('Elephant') ? use(source, '', { abilityId: onLand.id }) : null;
    if (plan) return plan;
  }
  const ward = state.o.hand.find(x => x.effect === 'regenerateTarget' && isInst(x) && castableNow(x, state, 'o') && canTarget(c, x, state));
  return ward ? pay(ward.cost, { type: 'PLAY_CARD', cardId: ward.iid, targets: [c.iid], _xVal: null }) : null;
}

// Counts on regeneration while planning attacks and blocks, without spending the same mana twice.
function regenerationPlanner(state) {
  let left = state;
  return {
    canSave: c => planRegenerationOf(getBF(left, c.iid), left) !== null,
    promise(c) { left = afterAction(left, planRegenerationOf(getBF(left, c.iid), left)); },
  };
}

// `state` once the AI has tapped, spent or used what `action` needs.
function afterAction(state, action) {
  const source = getBF(state, action.sourceId);
  const used = new Set(action._tapActions.map(a => a.iid));
  if (source?.activated?.cost?.includes('T') || action.abilityId === 'elephant_graveyard_regenerate') used.add(source.iid);
  const counter = REGENERATION_COUNTERS[source?.activated?.effect];
  return { ...state, o: { ...state.o,
    hand: state.o.hand.filter(c => c.iid !== action.cardId),
    bf: state.o.bf.map(c => (used.has(c.iid) ? { ...c, tapped: true }
      : counter && c === source ? { ...c, counters: { ...c.counters, [counter]: c.counters[counter] - 1 } } : c)),
  } };
}

// What a spell or ability of the player does to every creature that `on` finds.
const SWEEPING_DAMAGE = {
  earthquake: { on: (c, state) => !hasKw(c, KEYWORDS.FLYING.id, state), amount: item => item.xVal },
  hurricane: { on: (c, state) => hasKw(c, KEYWORDS.FLYING.id, state), amount: item => item.xVal },
  damage1FlyersAndPlayers: { on: (c, state) => hasKw(c, KEYWORDS.FLYING.id, state), amount: () => 1 },
  damageAttackers1: { on: c => c.attacking, amount: item => numberOn(item.card, 0, 1) },
  pestilence: { on: () => true, amount: () => 1 },
  inferno6: { on: () => true, amount: item => numberOn(item.card, 0, 6) },
  deathshriek: { on: () => true, amount: item => numberOn(item.card, 0, 2) },
  vileIncantation: { on: () => true, amount: item => item.xVal },
  shockWave: { on: () => true, amount: item => item.xVal },
};
const DESTROYED_BY_SWEEP = {
  armageddonDisk: () => true,
  destroyAllBlack: c => hasColor(c, 'B'),
};

// Whether `c` is destroyed when `item` resolves, in a way that regeneration helps against.
function isKilledBy(item, c, state) {
  const { effect, text = '' } = item.card;
  if (DESTROYED_BY_SWEEP[effect]?.(c)) return true;
  const sweep = SWEEPING_DAMAGE[effect];
  const aimed = item.targets.includes(c.iid);
  if (aimed && /^destroy(?!.*Aura)/.test(effect)) return !/can't be regenerated/i.test(text);
  const damage = sweep ? (sweep.on(c, state) ? sweep.amount(item) : 0)
    : aimed && effect !== 'disintegrate' && !item.card.burnsForGood ? burnOn(item, c.iid) ?? (/[pP]ing$/.test(effect) ? 1 : Number(/^(?:damage|pingCombatant)(\d)/.exec(effect)?.[1] ?? 0)) : 0;
  return damage > 0 && damage >= toughnessLeft(c, state) + (c.damageShield || 0) && !isProtectedFromSource(c, item.card, state);
}

// Regenerates the most valuable creature that is about to be destroyed: by what the player has just cast or
// used, or by the fight it is in. Null if there is none, or nothing to regenerate it with.
function planRegeneration(state) {
  const item = state.stack?.[state.stack.length - 1];
  // Its own ability has to resolve first.
  if (item?.caster === 'o' && isRegeneration(item.card.effect)) return null;
  const threat = item?.caster === 'p' ? item : null;
  const inCombat = state.phase === PHASE.COMBAT_AFTER_BLOCKERS && !state.fogActive ? ownFights(state) : [];
  const isDoomed = c => (threat && isKilledBy(threat, c, state))
    || inCombat.some(f => f.c.iid === c.iid && foreseeCombat(c, f.foes, f.allies, state).some(r => r.blockerDies));
  const plans = state.o.bf.filter(c => isCre(c) && !c.regenerating && !hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, state) && isDoomed(c))
    .map(c => ({ value: evaluateCreatureValue(c, state), action: planRegenerationOf(c, state) }))
    .filter(p => p.action);
  return bestBy(plans, p => p.value)?.action ?? null;
}

// The creature to cast a pump spell on now, or null to keep the spell. Only once
// blocks are final: to finish the player off, or where it turns a fight around most.
function pumpTarget(card, state) {
  if (state.phase !== PHASE.COMBAT_AFTER_BLOCKERS || state.stack?.length || state.fogActive) return null;
  // Righteousness is for a blocking creature.
  if (card.id === 'righteousness' && state.active === 'o') return null;

  if (state.active === 'o') {
    const unblocked = combats(state).filter(f => !f.blocked).map(f => f.att);
    if (totalPower(unblocked, state) >= state.p.life) return null;
    const hitter = unblocked.find(c => canTarget(c, card, state));
    if (hitter && totalPower(unblocked, state) + card.mod.power >= state.p.life) return [hitter.iid];
  }

  const outcome = (c, foes, allies) => combatOutcome(c, foes, allies, state);
  const gains = ownFights(state)
    .filter(({ c }) => canTarget(c, card, state))
    .map(({ c, foes, allies }) => {
      const pumped = { ...c, eotBuffs: [...(c.eotBuffs || []), card.mod] };
      return { iid: c.iid, gain: outcome(pumped, foes, allies) - outcome(c, foes, allies) };
    });
  const best = bestBy(gains, g => g.gain);
  return best?.gain > 0 ? [best.iid] : null;
}

// The creature the AI misses least. A lord is worth more than its own body.
const leastValuable = (creatures, state) => creatures.reduce((worst, c) => {
  const worth = x => evaluateCreatureValue(x, state) + (x.effect === 'lordEffect' ? 100 : 0);
  return !worst || worth(c) < worth(worst) ? c : worst;
}, null);

// Takes attackers out of the list until the player's next attack wouldn't kill the AI. If it can't
// be stopped anyway, everyone may go.
function keepBlockersHome(attackerIds, state) {
  const staying = ids => state.o.bf.filter(c => isCre(c) && !c.tapped && !isFleeting(c) && (!ids.includes(c.iid) || hasKw(c, KEYWORDS.VIGILANCE.id, state)));
  // A little to spare, for a burn spell or a pump.
  const safe = Math.min(state.o.life, Math.max(1, state.o.life - 2));
  const threat = ids => danger(staying(ids), state);
  if (threat([]) >= state.o.life) return;
  // Trading hits is fine for whoever finishes first. Three turns ahead is as far as it looks.
  const untapped = state.p.bf.filter(c => isCre(c) && !c.tapped);
  const turns = (life, damage) => (damage > 0 ? Math.ceil(life / damage) : Infinity);
  const losesRace = ids => {
    const theirs = turns(state.o.life, threat(ids));
    return theirs <= 3 && theirs < turns(state.p.life, damagePast(ids.map(iid => getBF(state, iid)), untapped, state.p.bf, state));
  };
  let going = [...attackerIds];
  const couldStay = () => going.filter(iid => !isFleeting(getBF(state, iid)));
  while (couldStay().length && (threat(going) >= safe || (losesRace(going) && threat(going) > threat([])))) {
    const options = couldStay().map(iid => ({ iid, left: threat(going.filter(id => id !== iid)), power: getPow(getBF(state, iid), state) }));
    const best = options.reduce((a, b) => (b.left < a.left || (b.left === a.left && b.power < a.power) ? b : a));
    going = going.filter(id => id !== best.iid);
  }
  attackerIds.splice(0, attackerIds.length, ...going);
}

// The other reasons for which the engine refuses an attacker.
const staysHome = (c, state) => heldByDefender(state, c)
  || Boolean(c.resting) || c.cantAttackTurn >= state.turn || !canPayToAttack(state, c) || Boolean(c.enchantments?.some(e => e.mod?.cantAttack || e.mod?.cantAttackUnlessPay))
  || (!hasKw(c, KEYWORDS.FLYING.id, state) && [...state.p.bf, ...state.o.bf].some(x => x.name === 'Moat'));

/** Whether the mana that is open can give this creature more power, by its own ability. */
function canPumpPower(c, state) {
  return [c.activated, ...(c.activatedAbilities ?? [])].some(ability => {
    if (!ability || /Host/.test(ability.effect)) return false;
    const own = ability.by ?? ability.boost;
    const cost = own ? ability.mana ?? '' : ability.cost;
    return (own ?? selfPumpOf(ability) ?? PUMPS[ability.effect])?.power > 0
      && !/[T,X]|sac|counter/.test(cost) && !isUsedUp(c, ability, state) && buildTapActions(state, cost).affordable;
  });
}

function planAttack(state, profile) {
  // Dandan can only attack a player with an Island. The engine would refuse it, and the sums below would be wrong.
  const candidates = state.o.bf.filter(c => isCre(c) && isReady(c, state)
    && (!c.attackRequiresDefenderLand || state.p.bf.some(l => isLandOf(l, c.attackRequiresDefenderLand)))
    && !attackBan(state, c) && !staysHome(c, state));
  if (!candidates.length) return passPlan(PHASE.COMBAT_ATTACKERS);

  const attackerIds = [];
  const defenders = state.p.bf.filter(c => isCre(c) && !c.tapped);
  const blockersOf = att => defenders.filter(b => canBlockDuel(b, att, state.p.bf, state));
  // Nothing to gain with 0 power, except for a card like Merchant Ship, or one like Pit Imp that can pay for some.
  const strongestFirst = (a, b) => getPow(b, state) - getPow(a, state);
  let able = candidates.filter(c => getPow(c, state) > 0 || c.unblockedAttackGainLife || canPumpPower(c, state));
  // Caverns of Despair: no more than two on either side.
  // Propaganda: as many as it can pay for.
  const most = Math.min(fightersAllowed(state), able.some(c => attackPriceOf(state, c)) ? paidAttackers(state, [...able].sort(strongestFirst)).length : Infinity);
  if (able.length > most) able = [...able].sort(strongestFirst).slice(0, most);

  // Each blocker stops one attacker. If what is left still kills, everyone goes.
  const stoppable = able.filter(c => blockersOf(c).length)
    .sort(strongestFirst).slice(0, Math.min(defenders.length, most));
  const through = raised(state, null, able.filter(c => !stoppable.includes(c)).reduce((sum, c) => sum + getPow(c, state), 0));
  const allOut = through >= state.p.life;
  const regeneration = regenerationPlanner(state);
  // Royal Assassin kills an attacker each turn, since attacking taps it.
  const assassin = state.p.bf.some(c => c.activated?.effect === 'destroyTapped' && !c.tapped && !c.summoningSick);

  for (const att of able) {
    if (assassin && !allOut && !isFleeting(att) && !hasKw(att, KEYWORDS.VIGILANCE.id, state) && through * 2 < state.p.life) continue;
    if (!allOut && worksByTapping(att) && getPow(att, state) < 2) continue;
    const blockers = blockersOf(att);
    if (allOut || !blockers.length || isFleeting(att)) {
      attackerIds.push(att.iid);
      continue;
    }
    let fights = blockers.map(b => foreseeFight(att, b, state));
    if (fights.some(f => f.attDies) && regeneration.canSave(att)) {
      regeneration.promise(att);
      fights = fights.map(f => ({ ...f, attDies: false }));
    }
    // Not worth it: a blocker kills it and lives. A lord stays home even for a trade.
    if (fights.some(f => f.attDies && (!f.blockerDies || att.effect === 'lordEffect'))) continue;

    // Every fight that it would lose is at least an even trade.
    const evenTrade = blockers.every((b, i) => !fights[i].attDies || evaluateCreatureValue(b, state) >= evaluateCreatureValue(att, state));
    if (profile.aggression >= 1.0 || evenTrade) {
      attackerIds.push(att.iid);
    } else if (profile.aggression >= 0.8) {
      // High aggression profiles use MCR for risky attacks.
      const candidateMoves = [
        { action: { type: 'DECLARE_ATTACKER', iid: att.iid }, label: `attack_${att.iid}` },
        { action: { type: 'ADVANCE_PHASE' }, label: 'pass' },
      ];
      const best = getBestMove(state, candidateMoves, 400);
      if (best?.label?.startsWith('attack')) attackerIds.push(att.iid);
    } else if (Math.random() < profile.aggression) {
      attackerIds.push(att.iid);
    }
  }

  // Somebody with banding goes with the best attacker to protect it, and neither goes without the other.
  const best = bestBy(able, c => evaluateCreatureValue(c, state));
  const leader = allOut ? null : leastValuable(able.filter(c => c !== best && canLead(c, best, state) && shelters(c, best, state)), state);
  const pair = leader ? [leader.iid, best.iid] : [];
  const together = () => pair.length > 0 && pair.every(iid => attackerIds.includes(iid));
  const added = pair.filter(iid => !attackerIds.includes(iid));
  attackerIds.push(...added);
  if (!allOut) keepBlockersHome(attackerIds, state);
  if (!together()) attackerIds.splice(0, attackerIds.length, ...attackerIds.filter(iid => !added.includes(iid)));
  // A Lemming goes along with any other attacker. If it would only die, a small attack isn't worth that.
  const lemmings = able.filter(c => c.joinsFights && !attackerIds.includes(c.iid));
  const doomed = lemmings.filter(c => blockersOf(c).some(b => { const fight = foreseeFight(c, b, state); return fight.attDies && !fight.blockerDies; }));
  if (!allOut && doomed.length && totalPower(attackerIds.map(iid => getBF(state, iid)), state) < 3 * doomed.length) return passPlan(PHASE.COMBAT_ATTACKERS);
  if (attackerIds.length) attackerIds.push(...lemmings.map(c => c.iid).slice(0, Math.max(0, most - attackerIds.length)));
  // Mogg Flunkies don't attack alone.
  if (!attackerIds.length || loneOf(state, attackerIds)) return passPlan(PHASE.COMBAT_ATTACKERS);

  const actions = [{ type: 'ATTACK', attackerIds, defenderId: 'player' }];
  const bandAction = together() ? { type: 'FORM_BAND', iids: pair } : getBandFormationAction(state, profile, attackerIds);
  if (bandAction) actions.push(bandAction);
  actions.push({ type: 'PASS_PRIORITY' });

  return {
    phase: PHASE.COMBAT_ATTACKERS,
    actions,
  };
}

// getBandRiskPower: the damage a blocker actually risks taking by blocking
// `att`. CR 702.22h means blocking one band member counts as blocking every
// member of its band, so the blocker is exposed to the whole band's combined
// power, not just att's own -- this is distinct from att's own getPow(),
// which still governs how much damage att itself deals to the *player* if
// left unblocked (band membership doesn't change that).
function getBandRiskPower(att, state) {
  if (!att?.bandId) return getPow(att, state);
  const members = (state.attackers || [])
    .map(id => getBF(state, id))
    .filter(c => c && c.bandId === att.bandId);
  return members.reduce((sum, c) => sum + getPow(c, state), 0);
}

function planBlock(state, profile, shy = null) {
  const incomingAttackerIds = (state.attackers || []).filter(iid => !isTraitor(state, iid));
  if (!incomingAttackerIds.length) return passPlan(PHASE.COMBAT_BLOCKERS);

  const available = state.o.bf.filter(c => isCre(c) && !c.tapped && !c.attacking && c.iid !== shy);
  const blockActions = [];
  const alreadyBlocking = new Set();

  // Lure: all able blockers must block the lure attacker first.
  const lureAttId = incomingAttackerIds.find(id => {
    const att = getBF(state, id);
    return att?.enchantments?.some(e => e.mod?.keywords?.includes("LURE"));
  });
  if (lureAttId) {
    const lureAtt = getBF(state, lureAttId);
    for (const bl of available) {
      if (!alreadyBlocking.has(bl.iid) && canBlockDuel(bl, lureAtt, state.o.bf, state)) {
        alreadyBlocking.add(bl.iid);
        blockActions.push({ type: 'BLOCK', blockerId: bl.iid, attackerId: lureAttId });
      }
    }
  }

  // Marble Priest: "All Walls able to block Marble Priest do so." Same
  // simplification as the existing Lure heuristic just above -- AI-only
  // (the AI defender is biased to commit its Walls), not a hard rule
  // enforced against a human defender declining to block. Matches this
  // codebase's existing precedent for Lure itself.
  const marblePriestAttId = incomingAttackerIds.find(id => {
    const att = getBF(state, id);
    return att?.mustBeBlockedByWalls;
  });
  if (marblePriestAttId) {
    const mpAtt = getBF(state, marblePriestAttId);
    for (const bl of available) {
      if (!alreadyBlocking.has(bl.iid) && bl.subtype?.includes('Wall') && canBlockDuel(bl, mpAtt, state.o.bf, state)) {
        alreadyBlocking.add(bl.iid);
        blockActions.push({ type: 'BLOCK', blockerId: bl.iid, attackerId: marblePriestAttId });
      }
    }
  }

  // foreseeFight, but a blocker that the AI can regenerate lives.
  const regeneration = regenerationPlanner(state);
  const foresee = (att, b) => {
    const fight = foreseeFight(att, b, state, getBandRiskPower(att, state));
    const saved = fight.blockerDies && regeneration.canSave(b);
    return { ...fight, saved, blockerDies: fight.blockerDies && !saved };
  };

  // Aggregate lethal check: sum unblocked damage and force chumps if needed.
  const totalIncoming = incomingAttackerIds.reduce((sum, id) => {
    const att = getBF(state, id);
    return att ? sum + getPow(att, state) : sum;
  }, 0);

  const isLethal = totalIncoming >= state.o.life;
  const forcedChumps = new Set();

  if (isLethal) {
    // Sort attackers by power descending; chump the biggest first.
    const sortedAttackers = [...incomingAttackerIds]
      .map(id => getBF(state, id))
      .filter(Boolean)
      .sort((a, b) => getPow(b, state) - getPow(a, state));

    let remainingDamage = totalIncoming;
    const availableChumps = [...available];

    for (const att of sortedAttackers) {
      if (remainingDamage < state.o.life) break;
      const able = availableChumps.filter(b =>
        !alreadyBlocking.has(b.iid) && canBlockDuel(b, att, state.o.bf, state)
      );
      const surviving = able.filter(b => !foresee(att, b).blockerDies);
      const chump = leastValuable(surviving.length ? surviving : able, state);
      if (!chump) continue;
      if (foresee(att, chump).saved) regeneration.promise(chump);
      alreadyBlocking.add(chump.iid);
      forcedChumps.add(`${chump.iid}|${att.iid}`);
      blockActions.push({ type: 'BLOCK', blockerId: chump.iid, attackerId: att.iid });
      remainingDamage -= getPow(att, state);
      const idx = availableChumps.indexOf(chump);
      if (idx >= 0) availableChumps.splice(idx, 1);
    }
  }

  // What gets through if nobody else blocks. Goes down with each block below.
  const blocked = new Set(blockActions.map(b => b.attackerId));
  let unblockedDamage = incomingAttackerIds
    .filter(id => !blocked.has(id))
    .reduce((sum, id) => sum + (getBF(state, id) ? getPow(getBF(state, id), state) : 0), 0);

  for (const attId of incomingAttackerIds) {
    const att = getBF(state, attId);
    if (!att) continue;

    const ap = getPow(att, state);
    const valid = available.filter(b =>
      !alreadyBlocking.has(b.iid) && canBlockDuel(b, att, state.o.bf, state)
    );

    if (!valid.length) continue;

    // Priority: kill it and live > live > trade for something as good > chump when life is low
    const fight = b => foresee(att, b);
    const winning = valid.filter(b => fight(b).attDies && !fight(b).blockerDies);
    const surviving = valid.filter(b => !fight(b).blockerDies);
    // Passive profiles accept small hits rather than lose a creature over them.
    const chumpThreshold = profile.aggression >= 0.6 ? 2 : 3;
    const trading = valid.filter(b => ap >= chumpThreshold && fight(b).attDies && b.effect !== 'lordEffect'
      && evaluateCreatureValue(b, state) <= evaluateCreatureValue(att, state));

    // Only give a creature away when the damage would leave the AI in danger.
    const inDanger = !blocked.has(attId) && state.o.life - raised(state, null, unblockedDamage) <= 4 && ap >= chumpThreshold;

    const chosen = leastValuable(winning, state) || leastValuable(surviving, state)
      || leastValuable(trading, state) || (inDanger ? leastValuable(valid, state) : null);
    if (chosen) {
      if (fight(chosen).saved) regeneration.promise(chosen);
      alreadyBlocking.add(chosen.iid);
      blockActions.push({ type: 'BLOCK', blockerId: chosen.iid, attackerId: attId });
      if (!blocked.has(attId)) unblockedDamage -= ap;
      blocked.add(attId);
    }
  }

  // Two together for an attacker that neither could kill alone, if at most the lesser one dies for it.
  for (const attId of incomingAttackerIds) {
    const att = getBF(state, attId);
    if (!att || blocked.has(attId) || att.bandId || getPow(att, state) < 2) continue;
    const free = available.filter(b => !alreadyBlocking.has(b.iid) && b.effect !== 'lordEffect' && getPow(b, state) > 0
      && canBlockDuel(b, att, state.o.bf, state) && !isProtectedFromSource(att, b, state));
    const needed = getTou(att, state) - (att.damage || 0);
    const pairs = free.flatMap((a, i) => free.slice(i + 1).map(b => [a, b])).filter(pair => {
      if (totalPower(pair, state) < needed) return false;
      const soft = pair.filter(b => foresee(att, b).blockerDies);
      const both = pair.reduce((sum, b) => sum + getTou(b, state) - (b.damage || 0), 0);
      return !soft.length || (getPow(att, state) < both
        && Math.max(...soft.map(b => evaluateCreatureValue(b, state))) <= evaluateCreatureValue(att, state));
    });
    if (!pairs.length) continue;
    const cost = pair => pair.reduce((sum, b) => sum + evaluateCreatureValue(b, state), 0);
    for (const b of pairs.reduce((a, c) => (cost(c) < cost(a) ? c : a))) {
      alreadyBlocking.add(b.iid);
      blockActions.push({ type: 'BLOCK', blockerId: b.iid, attackerId: attId });
    }
    unblockedDamage -= getPow(att, state);
    blocked.add(attId);
  }

  // Two-Headed Giant of Foriys takes on a second attacker if it survives both, or if the AI is in danger. Three-Headed Cyclops also a third.
  for (const giant of available.filter(c => alreadyBlocking.has(c.iid)).flatMap(c => Array(mostBlocks(c, state) - 1).fill(c))) {
    const risk = blockActions.filter(b => b.blockerId === giant.iid).reduce((sum, b) => sum + getBandRiskPower(getBF(state, b.attackerId), state), 0);
    const inDanger = state.o.life - raised(state, null, unblockedDamage) <= 4;
    const second = bestBy(incomingAttackerIds.filter(id => !blocked.has(id)).map(id => getBF(state, id)).filter(att => att
      && canBlockDuel(giant, att, state.o.bf, state)
      && (inDanger || !foreseeFight(att, giant, state, risk + getBandRiskPower(att, state)).blockerDies)), att => getPow(att, state));
    if (!second) continue;
    blockActions.push({ type: 'BLOCK', blockerId: giant.iid, attackerId: second.iid });
    blocked.add(second.iid);
    unblockedDamage -= getPow(second, state);
  }

  if (!blockActions.length) return passPlan(PHASE.COMBAT_BLOCKERS);

  // A Lemming blocks with the others, so the AI picks the fight that suits it best.
  for (const lemming of available.filter(c => c.joinsFights && !alreadyBlocking.has(c.iid))) {
    const foe = bestBy(incomingAttackerIds.map(id => getBF(state, id)).filter(att => att && canBlockDuel(lemming, att, state.o.bf, state)), att => combatOutcome(lemming, [att], [], state));
    if (foe) blockActions.push({ type: 'BLOCK', blockerId: lemming.iid, attackerId: foe.iid });
  }

  // Caverns of Despair again. What keeps the AI alive was planned first.
  const allowed = [...new Set(blockActions.map(b => b.blockerId))].slice(0, fightersAllowed(state));
  // Mogg Flunkies don't block alone, so somebody else has to.
  const lone = loneOf(state, allowed);
  if (lone) return planBlock(state, profile, lone);
  return {
    phase: PHASE.COMBAT_BLOCKERS,
    actions: [...blockActions.filter(b => allowed.includes(b.blockerId)), { type: 'PASS_PRIORITY' }],
  };
}

function planEnd(state, profile) {
  // If AI is over hand size, discard lowest CMC card.
  // DuelCore handles discard-to-hand-size in CLEANUP.
  // Necrologia: "Cast this spell only during your end step."
  const last = state.stack?.length ? null : state.o.hand.find(c => c.castOnly === 'ownEndStep' && castableNow(c, state, 'o') && cards.spellTargets(c, state));
  const { affordable, tapActions } = last ? buildTapActions(state, applyCostTax(last.cost, last, state)) : {};
  if (affordable) return { phase: PHASE.END, actions: [{ type: 'PLAY_CARD', cardId: last.iid, targets: [], _tapActions: tapActions, _xVal: null }, { type: 'PASS_PRIORITY' }] };
  return passPlan(PHASE.END);
}

// --- INSTANT-SPEED RESPONSE PLANNER ------------------------------------------
// Called when AI has priority during the player's turn or in response to a
// player spell. Evaluates counterspells against whatever the opponent just cast a spell.
// Only considers instant-speed cards. Counters and reactive removal.

function planInstantResponse(state, profile) {
  const ability = planRegeneration(state) ?? planTapper(state) ?? planPump(state) ?? cards.planAbility(state);
  if (ability) return { phase: state.phase, actions: [ability, { type: 'PASS_PRIORITY', who: 'o' }] };

  const instants = state.o.hand.filter(c => isInst(c));
  if (!instants.length) return passPlan(state.phase);

  let virtualState = state;
  const stackTop = state.stack && state.stack.length
    ? state.stack[state.stack.length - 1]
    : null;
  // A counterspell does nothing to an ability or a trigger.
  const opponentSpellOnStack = stackTop && stackTop.caster === 'p' && !stackTop.isAbility;

  const actions = [];

  for (const card of instants) {
    const paid = castableNow(card, state, 'o')
      ? withX(card, virtualState, Object.values(computeAvailableMana(virtualState)).reduce((s, v) => s + v, 0)) : null;
    // A counterspell with an X works that out for itself.
    if (!paid && !/X/i.test(card.cost)) continue;

    let spellTargets = null;
    // Flash Counter, Mana Drain, Avoid Fate and Rust. The last one is for abilities.
    if (card.effect in CAN_COUNTER) {
      if (stackTop?.caster !== 'p' || !CAN_COUNTER[card.effect](stackTop, state, 'o')) continue;
      const saves = stackTop.targets?.some(t => state.o.bf.some(c => c.iid === t && (isCre(c) || c.cmc >= 2)));
      if (!saves && !stackTop.isAbility && profile.greedySpells < 0.7 && stackTop.card.cmc + (isCre(stackTop.card) ? 2 : 0) < 3) continue;
      spellTargets = [stackTop.id];
    }
    const isCounter = card.effect === 'counter' || card.effect === 'counterCreature' ||
                      card.effect === 'counterBlack' || card.effect === 'counterGreen' ||
                      card.effect === 'counterWhite' || card.effect === 'powerSink' ||
                      card.effect === 'destroyBlueOrCounter' || card.effect === 'destroyRedOrCounter';

    if (isCounter) {
      if (!opponentSpellOnStack) continue;
      if (card.effect === 'counterBlack' && !hasColor(stackTop.card, 'B')) continue;
      if (card.effect === 'counterGreen' && !hasColor(stackTop.card, 'G')) continue;
      if (card.effect === 'counterWhite' && !hasColor(stackTop.card, 'W')) continue;
      if (card.effect === 'counterCreature' && !isCre(stackTop.card)) continue;

      const spellThreat = stackTop.card.cmc + (isCre(stackTop.card) ? 2 : 0) +
                          (stackTop.card.effect?.startsWith('damage') ? 3 : 0) +
                          (stackTop.card.effect === 'wrathAll' ? 10 : 0);
      if (spellThreat < 3 && profile.greedySpells < 0.7) continue;
      if (card.effect === 'destroyRedOrCounter') {
        const redSpell = state.stack.filter(i => i.caster === 'p' && !i.isAbility && hasColor(i.card, 'R'));
        if (redSpell.length) {
          spellTargets = [redSpell[redSpell.length - 1].id];
        } else {
          const redPerm = state.p.bf.filter(i => hasColor(i, 'R'));
          if (!redPerm.length) continue;
          const target = redPerm.reduce((a, b) => scoreThreat(b, state) > scoreThreat(a, state) ? b : a);
          spellTargets = [target.iid];
        }
      } else if (card.effect === 'destroyBlueOrCounter') {
        const blueSpell = state.stack.filter(i => i.caster === 'p' && !i.isAbility && hasColor(i.card, 'U'));
        if (blueSpell.length) {
          spellTargets = [blueSpell[blueSpell.length - 1].id];
        } else {
          const bluePerm = state.p.bf.filter(i => hasColor(i, 'U'));
          if (!bluePerm.length) continue;
          const target = bluePerm.reduce((a, b) => scoreThreat(b, state) > scoreThreat(a, state) ? b : a);
          spellTargets = [target.iid];
        }
      } else {
        // Generic counter: target top opponent spell.
        spellTargets = [stackTop.id];
      }
    }

    // Instant-speed removal during opponent's attack.
    const isRemoval = ['destroy','exileCreature','bounce','destroyTapped'].includes(card.effect);
    if (spellTargets === null && isRemoval && state.phase === 'COMBAT_BLOCKERS') {
      const attackingThreats = state.p.bf.filter(c => isCre(c) && c.attacking);
      if (!attackingThreats.length) continue;
      const target = attackingThreats.reduce((a, b) =>
        scoreThreat(a, state) >= scoreThreat(b, state) ? a : b
      );
      spellTargets = [target.iid];
    }

    // Instant burn at face for lethal only.
    const isBurn = ['damage3','damage5','damage1','damage2','damageX','psionicBlast','disintegrate'].includes(card.effect);
    if (spellTargets === null && isBurn) {
      const dmg = card.effect === 'damage1' ? 1
                : card.effect === 'damage2' ? 2
                : card.effect === 'damage3' ? 3
                : card.effect === 'damage5' ? 5
                : card.effect === 'psionicBlast' ? 4
                : 3;
      if (dmg >= state.p.life) {
        spellTargets = ['p'];
      } else {
        continue; // hold burn for our own turn unless lethal
      }
    }

    // Fog: cast if AI is about to take significant damage.
    if (spellTargets === null && card.effect === 'fog') {
      const incoming = state.attackers?.reduce((sum, id) => {
        const att = getBF(state, id);
        return att ? sum + getPow(att, state) : sum;
      }, 0) || 0;
      if (incoming < 4 && state.o.life > 8) continue;
      spellTargets = [];
    }

    // Blaze of Glory: defensive consolidation. Cast on the AI's own
    // highest-toughness untapped, non-attacking creature when facing 2+
    // attackers -- one creature absorbs everything instead of the AI
    // spreading (or losing) several blockers. This is the card's primary
    // real-world use case. The attacker-side "force a chump to overextend"
    // use is intentionally out of scope here (see completion summary).
    if (spellTargets === null && card.effect === 'blazeOfGlory') {
      const incomingCount = (state.attackers || []).length;
      if (incomingCount < 2) continue;
      const candidates = state.o.bf.filter(c => isCre(c) && !c.tapped && !c.attacking);
      if (!candidates.length) continue;
      const target = candidates.reduce((a, b) => getTou(b, state) > getTou(a, state) ? b : a);
      spellTargets = [target.iid];
    }

    if (spellTargets === null && card.effect === 'pumpCreature') spellTargets = pumpTarget(card, state);
    if (spellTargets === null && card.effect === 'berserk') spellTargets = berserkTarget(card, state);

    // Power Sink: put everything into X, so the player has as much as possible to pay.
    let cost = paid && paid.xVal === null ? paid.effectiveCost : card.cost;
    let xVal = null;
    if (spellTargets === null) {
      spellTargets = (paid && cards.spellTargets(card, virtualState, paid.xVal)) ?? null;
      if (spellTargets) ({ effectiveCost: cost, xVal } = paid);
    }
    if (spellTargets === null) continue;

    if (card.effect === 'powerSink') {
      xVal = Object.values(computeAvailableMana(virtualState)).reduce((s, v) => s + v, 0) - 1;
      if (xVal < 1) continue;
      cost = `${xVal}U`;
    }
    // Its X has to be the mana value of the spell.
    if (card.id === 'spell_blast') {
      xVal = stackTop.card.cmc;
      if (xVal < 1) continue;
      cost = `${xVal}U`;
    }

    const { tapActions, affordable } = buildTapActions(virtualState, cost);
    if (!affordable) continue;

    for (const ta of tapActions) {
      if (ta.type === 'TAP_LAND' || ta.type === 'TAP_ART_MANA') {
        virtualState = {
          ...virtualState,
          o: {
            ...virtualState.o,
            bf: virtualState.o.bf.map(c => c.iid === ta.iid ? { ...c, tapped: true } : c),
          },
        };
      }
    }

    actions.push({ type: 'PLAY_CARD', cardId: card.iid, targets: spellTargets, _tapActions: tapActions, _xVal: xVal });
    // One instant per priority window — re-evaluate on the next tick.
    break;
  }

  actions.push({ type: 'PASS_PRIORITY', who: 'o' });
  return { phase: state.phase, actions };
}

/**
 * Buyback: how the AI pays for this spell of its plan with it, as { tapActions, fuel, xVal }. Null if it can't, if that isn't worth
 * it, or if another spell of the plan needs the mana.
 */
function buyingBack(card, action, plan, state) {
  const played = plan.actions.filter(a => a.type === 'PLAY_CARD').map(a => state.o.hand.find(c => c.iid === a.cardId)).filter(Boolean);
  const fuel = cards.buybackFuel(card, state);
  if (!fuel || played.some(c => c !== card && !isLand(c))) return null;
  const land = played.find(isLand);
  const table = land ? { ...state, o: { ...state.o, bf: [...state.o.bf, { ...land, controller: 'o', tapped: Boolean(land.entersTapped) }] } } : state;
  const mana = Object.values(computeAvailableMana(table)).reduce((sum, n) => sum + n, 0);
  const paid = withX({ ...card, cost: withBuyback(card, table) }, table, mana);
  if (!paid) return null;
  // Fanning the Flames: a smaller X has to do the same, or still hurt the player.
  const aim = getBF(state, action.targets?.[0]);
  if (paid.xVal !== null && (aim ? paid.xVal < getTou(aim, state) - (aim.damage || 0) : paid.xVal < 2 || action._xVal >= state.p.life)) return null;
  const { tapActions, affordable } = buildTapActions(table, paid.effectiveCost);
  return affordable ? { tapActions, fuel, xVal: paid.xVal } : null;
}

/** Numerical Hack or Negate on a spell of the AI's own, before it resolves. */
function planOwnSpell(state) {
  for (const card of state.o.hand.filter(c => isInst(c) && c.textChange && castableNow(c, state, 'o'))) {
    const targets = cards.spellTargets(card, state);
    const { tapActions, affordable } = targets ? buildTapActions(state, applyCostTax(card.cost, card, state)) : {};
    if (affordable) return { phase: state.phase, actions: [{ type: 'PLAY_CARD', cardId: card.iid, targets, _tapActions: tapActions, _xVal: null }, { type: 'PASS_PRIORITY', who: 'o' }] };
  }
  return passPlan(state.phase);
}

// --- MULLIGAN DECISION --------------------------------------------------------

function shouldMulligan(state) {
  if (state.o.mulliganDecided) return false;
  // Only legal at the very start of the AI's first opportunity.
  if (state.turn !== 1) return false;
  if (state.o.bf.length > 0) return false;
  if (state.landsPlayed > 0) return false;
  if ((state.o.mulls || 0) >= 2) return false;

  const handSize = state.o.hand.length;
  if (handSize < 5) return false; // never mulligan to 4 or below

  const landCount = state.o.hand.filter(isLand).length;
  if (landCount <= 1) return true;
  if (landCount >= handSize - 1) return true; // 6 of 7, or 5 of 6
  return false;
}

// --- MAIN ENTRY POINT ---------------------------------------------------------

/**
 * Evaluate the current GameState and return a structured AITurnPlan.
 * Pure, synchronous, deterministic given the same state + RNG seed.
 *
 * @param {object} gameState - Read-only GameState snapshot
 * @param {string} phase     - Current PHASE constant
 * @returns {AITurnPlan}     - { phase, actions: GameAction[] }
 */
export function getAIPlan(gameState, phase) {
  const profileId = gameState.oppArch?.profileId || gameState.oppArch?.id || 'GENERIC';
  const profile = AI_PROFILES[profileId] ?? AI_PROFILES.GENERIC;

  // Its own spell is next to resolve. All it does then is change the numbers in that.
  const next = gameState.stack?.[gameState.stack.length - 1];
  if (gameState.priorityWindow && next?.caster === 'o' && !next.isAbility) return planOwnSpell(gameState);

  // Instant-speed response: priority window open during the player's turn, or a spell or ability of the player to answer.
  if (gameState.priorityWindow && (gameState.active === 'p' || gameState.stack?.[gameState.stack.length - 1]?.caster === 'p')) {
    return planInstantResponse(gameState, profile);
  }

  switch (phase) {
    case PHASE.UPKEEP:                  return planUpkeep(gameState, profile);
    case PHASE.MAIN_1:                  return planMain(gameState, profile, PHASE.MAIN_1);
    case PHASE.COMBAT_ATTACKERS:        return planAttack(gameState, profile);
    case PHASE.COMBAT_AFTER_ATTACKERS:  return planInstantResponse(gameState, profile);
    case PHASE.COMBAT_BLOCKERS:         return planBlock(gameState, profile);
    case PHASE.COMBAT_AFTER_BLOCKERS:   return planInstantResponse(gameState, profile);
    case PHASE.MAIN_2:                  return planMain(gameState, profile, PHASE.MAIN_2);
    case PHASE.END:                     return planEnd(gameState, profile);
    default:                            return passPlan(phase);
  }
}

// --- VALIDATE PLAN ------------------------------------------------------------
// Before translating to DuelCore actions, validate each spec action.
// Invalid actions are skipped with a console warning ? never crash.

function validateAction(action, state) {
  if (action.type === 'PLAY_CARD') {
    const card = state.o.hand.find(c => c.iid === action.cardId);
    if (!card) {
      console.warn(`[AI] PLAY_CARD: card ${action.cardId} not in hand.`);
      return false;
    }
  }
  if (action.type === 'ATTACK') {
    for (const iid of action.attackerIds || []) {
      const c = state.o.bf.find(x => x.iid === iid);
      if (!c || !isCre(c) || !isReady(c, state)) {
        console.warn(`[AI] ATTACK: invalid attacker ${iid}.`);
        return false;
      }
    }
  }
  return true;
}

// --- COMPATIBILITY ADAPTER ----------------------------------------------------
// Converts AITurnPlan spec-format actions ? DuelCore reducer action objects.
// Called by DuelScreen.jsx via applyAiActions().

/**
 * Evaluate the current GameState and return DuelCore-compatible action array.
 * This is the interface consumed by the existing UI (DuelScreen ? applyAiActions).
 *
 * @param {object} state - Current GameState (read-only snapshot)
 * @returns {object[]}   - Array of DuelCore GameAction objects
 */
export function aiDecide(table) {
  // What Brainwash or Graveyard Waltz lets the AI play from exile is as good as in its hand. DuelCore finds it there.
  const lent = table.phase === PHASE.CLEANUP ? [] : lentCards(table, 'o');
  const state = lent.length ? { ...table, o: { ...table.o, hand: [...table.o.hand, ...lent.map(c => ({ ...c, controller: 'o' }))] } } : table;
  if (shouldMulligan(state)) {
    return [{ type: 'MULLIGAN', who: 'o' }];
  }

  const plan = getAIPlan(state, state.phase);

  // Contract: planner output must have phase and actions[].
  if (!plan || !Array.isArray(plan.actions)) {
    console.error('[AI] getAIPlan returned malformed plan:', plan);
    return [];
  }

  const dcActions = [];

  for (const action of plan.actions) {
    if (!validateAction(action, state)) continue;

    switch (action.type) {
      case 'PLAY_CARD': {
        const card = state.o.hand.find(c => c.iid === action.cardId);
        if (!card) break;

        if (isLand(card)) {
          dcActions.push({ type: 'PLAY_LAND', who: 'o', iid: card.iid });
        } else {
          const tapActions = action._tapActions;
          if (!tapActions) {
            console.error(`[AI] PLAY_CARD missing _tapActions for ${card.name}. Planner bug.`);
            break;
          }
          const bought = card.buyback ? buyingBack(card, action, plan, state) : null;
          const xVal = bought?.xVal ?? action._xVal;
          if (xVal != null) dcActions.push({ type: 'SET_X', val: xVal });
          dcActions.push(...(bought?.tapActions ?? tapActions));
          const tgt = action.targets?.[0] || null;
          dcActions.push({ type: 'CAST_SPELL', who: 'o', iid: card.iid, tgt, xVal: xVal ?? null, ...(bought && { buyback: bought.fuel }),...(action._kicked && { kicked: action._kicked }), ...cards.castExtras(card, action.targets, state, xVal) });
          // Emit RESOLVE_STACK for all spells under stack-based ruleset.
          if (state.ruleset?.stackType !== 'batch') {
            dcActions.push({ type: 'RESOLVE_STACK' });
          }
        }
        break;
      }

      case 'ATTACK': {
        for (const iid of action.attackerIds || []) {
          dcActions.push({ type: 'DECLARE_ATTACKER', iid });
        }
        break;
      }

      case 'BLOCK': {
        dcActions.push({ type: 'DECLARE_BLOCKER', blId: action.blockerId, attId: action.attackerId });
        break;
      }

      case 'USE_CHANNEL':
        dcActions.push(action);
        break;

      case 'FORM_BAND': {
        // Already a raw DuelCore action (see getBandFormationAction) -- pass through.
        dcActions.push({ type: 'FORM_BAND', iids: action.iids });
        break;
      }

      case 'CYCLE': {
        dcActions.push(...(action._tapActions ?? []), { type: 'CYCLE', who: 'o', iid: action.sourceId });
        break;
      }

      case 'ACTIVATE_ABILITY': {
        dcActions.push(...(action._tapActions ?? []));
        dcActions.push({ type: 'ACTIVATE_ABILITY', who: 'o', iid: action.sourceId, tgt: action.targets?.[0] || null,
          ...(action.abilityId && { abilityId: action.abilityId }), ...(action.xVal && { xVal: action.xVal }), ...action._extra });
        break;
      }

      case 'PASS_PRIORITY':
        // For instant-speed (priority window open), emit to DuelCore to close the window.
        // For phase-end passes (no window), DuelScreen handles phase advance.
        if (state.priorityWindow) {
          dcActions.push({ type: 'PASS_PRIORITY', who: 'o' });
        }
        break;

      default:
        console.warn(`[AI] Unknown action type: ${action.type}`);
    }
  }

  return dcActions;
}

// --- GUARDIAN ANGEL TEMP ABILITIES -----------------------------------------------

// AI plan for activating Guardian Angel temporary damage prevention abilities.
// Evaluates which temp abilities to activate based on threat assessment.
export function planGuardianAngelTempAbilities(state, profile) {
  if (!state.p.tempAbilities || state.p.tempAbilities.length === 0) {
    return { actions: [] };
  }

  const actions = [];
  const totalMana = Object.values(state.p.mana).reduce((a, v) => a + v, 0);

  // Conservative profile: activate if facing lethal threat in combat
  if (profile.aggression < 0.5) {
    const incomingDamage = (state.o.attackers ?? []).reduce((sum, atkId) => {
      const atk = state.o.bf.find(c => c.iid === atkId);
      return sum + (getPow(atk, state) || 0);
    }, 0);
    if (incomingDamage >= state.p.life && totalMana >= (state.p.tempAbilities[0]?.cost?.length ?? 1)) {
      for (const temp of state.p.tempAbilities) {
        const costLen = temp.cost?.length ?? 1;
        if (totalMana >= costLen) {
          actions.push({ type: 'ACTIVATE_TEMP_ABILITY', tempId: temp.id });
          break;
        }
      }
    }
  } else if (profile.aggression >= 0.8) {
    // Aggressive profile: proactive shield if any blockers present
    if ((state.o.bf.length ?? 0) > 0 && totalMana > 0) {
      const temp = state.p.tempAbilities[0];
      if (temp && totalMana >= (temp.cost?.length ?? 1)) {
        actions.push({ type: 'ACTIVATE_TEMP_ABILITY', tempId: temp.id });
      }
    }
  }

  return { phase: PHASE.MAIN_1, actions };
}

// --- ALADDIN'S LAMP PICKING --------------------------------------------------

// AI choice for Aladdin's Lamp: picks a card from the shown pool.
export function chooseLampPick(pendingPick, state, profile) {
  if (!pendingPick || !pendingPick.cardIids) {
    return null;
  }

  const cardsShown = pendingPick.cardIids.map(iid => {
    const cardInLib = state.p.lib.find(c => c.iid === iid);
    return cardInLib || { iid, name: 'Unknown', cost: '0' };
  });

  // Greedy profile: pick the lowest-cost spell, or highest-cost if all lands
  const nonLands = cardsShown.filter(c => !isLand(c));
  if (nonLands.length > 0) {
    const byMana = nonLands.sort((a, b) => {
      const aCMC = a.cmc || parseMana(a.cost || '0').generic || 0;
      const bCMC = b.cmc || parseMana(b.cost || '0').generic || 0;
      return aCMC - bCMC;
    });
    return profile.greedySpells >= 0.7 ? byMana[0].iid : byMana[byMana.length - 1].iid;
  }

  // All lands: pick randomly
  return cardsShown[Math.floor(Math.random() * cardsShown.length)].iid;
}

// --- RAGING RIVER PILE DIVISION -----------------------------------------------

// AI choice for Raging River: divides non-flying defenders into left/right piles.
export function chooseRiverDivide(nonFlyerIids, state, profile) {
  if (!nonFlyerIids || nonFlyerIids.length === 0) {
    return { leftIids: [], rightIids: [] };
  }

  // The engine lists everything without flying, lands too. Only what can block is worth dividing. The rest has to be
  // in a pile as well, but it doesn't matter in which.
  const canGuard = c => isCre(c) && !c.tapped;
  const listed = nonFlyerIids.map(iid => state.o.bf.find(c => c.iid === iid)).filter(Boolean);
  const nonFlyers = listed.filter(canGuard);
  const others = listed.filter(c => !canGuard(c)).map(c => c.iid);

  // Conservative profile: try to split strong blockers across both piles
  if (profile.aggression < 0.5) {
    const byStat = nonFlyers.sort((a, b) => {
      const aVal = evaluateCreatureValue(a, state);
      const bVal = evaluateCreatureValue(b, state);
      return bVal - aVal;
    });
    const mid = Math.ceil(byStat.length / 2);
    return {
      leftIids: [...byStat.slice(0, mid).map(c => c.iid), ...others],
      rightIids: byStat.slice(mid).map(c => c.iid),
    };
  }

  // Aggressive profile: stack weakest in one pile
  const byVal = nonFlyers.sort((a, b) => {
    const aVal = evaluateCreatureValue(a, state);
    const bVal = evaluateCreatureValue(b, state);
    return aVal - bVal;
  });
  const weakCount = Math.floor(byVal.length / 2);
  return {
    leftIids: [...byVal.slice(0, weakCount).map(c => c.iid), ...others],
    rightIids: byVal.slice(weakCount).map(c => c.iid),
  };
}

// --- RAGING RIVER SIDE SELECTION ---------------------------------------------

// AI choice for Raging River: selects which piles attackers can be blocked by. It tries every way to split the
// attackers, supposes that the player blocks well, and takes the one that kills, or else the one that costs it the least.
export function chooseRiverSides(attackerIids, state) {
  const POINT = 15; // What a point of damage is worth, as in evaluateCreatureValue.
  const TRIED = 8;  // So many attackers can go every way. In a larger attack the weakest take the emptier side.
  const attackers = (attackerIids ?? []).map(iid => state.o.bf.find(c => c.iid === iid)).filter(Boolean)
    .sort((a, b) => getPow(b, state) - getPow(a, state));
  const defenders = state.p.bf.filter(c => isCre(c) && !c.tapped);
  const most = fightersAllowed(state);

  // Who can block whom, and what the player gains by it. The attackers have no side yet, so canBlockDuel leaves the
  // river out. A flying blocker crosses it, and one without a pile can't block at all.
  const blocks = attackers.flatMap((att, i) => defenders.filter(b => canBlockDuel(b, att, state.p.bf, state)).map(b => {
    const fight = foreseeFight(att, b, state);
    const stopped = Math.max(0, getPow(att, state));
    const trade = (fight.attDies ? evaluateCreatureValue(att, state) : 0) - (fight.blockerDies ? evaluateCreatureValue(b, state) : 0);
    return { i, blocker: b.iid, stopped, gain: trade + stopped * POINT, pile: hasKw(b, KEYWORDS.FLYING.id, state) ? 'both' : b.riverPile };
  }));
  // Of two blocks as good, the one by a creature that can't cross.
  const crosses = b => Number(b.pile === 'both');
  const byDamage = [...blocks].sort((a, b) => b.stopped - a.stopped || crosses(a) - crosses(b));
  const byGain = blocks.filter(b => b.gain > 0).sort((a, b) => b.gain - a.gain || crosses(a) - crosses(b));
  // Each blocker stops one attacker, and one blocker is enough for that. The best block goes first.
  const best = (list, sides, worth) => {
    const [blocked, busy] = [new Set(), new Set()];
    let sum = 0;
    for (const b of list) {
      if (busy.size >= most) break;
      if (blocked.has(b.i) || busy.has(b.blocker) || (b.pile !== 'both' && b.pile !== sides[b.i])) continue;
      blocked.add(b.i);
      busy.add(b.blocker);
      sum += b[worth];
    }
    return sum;
  };

  const inPile = side => defenders.filter(b => b.riverPile === side).length;
  const emptier = inPile('right') < inPile('left') ? 'right' : 'left';
  const power = attackers.reduce((sum, att) => sum + Math.max(0, getPow(att, state)), 0);
  let chosen = null;
  for (let way = 0; way < 2 ** Math.min(TRIED, attackers.length); way++) {
    const sides = attackers.map((_, i) => (i < TRIED && (way >> i) % 2 ? (emptier === 'left' ? 'right' : 'left') : emptier));
    const kills = power - best(byDamage, sides, 'stopped') >= state.p.life;
    const cost = best(byGain, sides, 'gain');
    if (!chosen || (kills && !chosen.kills) || (kills === chosen.kills && cost < chosen.cost)) chosen = { sides, kills, cost };
  }
  return Object.fromEntries(attackers.map((att, i) => [att.iid, chosen.sides[i]]));
}

export default { getAIPlan, aiDecide, AI_PROFILES };
