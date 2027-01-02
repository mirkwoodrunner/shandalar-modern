// src/engine/aiCards.js
// What the AI knows about cards that need more than "cast it when there is mana".
// Read-only like AI.js: every function here looks at a GameState and answers a question.
//
// Rules are by kind of card wherever possible: an Aura is worth what it changes on the
// creature, a card that hits both players is cast when it hits the player harder, a trick
// waits for the moment it turns a fight around.
//
//   permanentTargets(card, state)      where to cast an artifact or enchantment, null to keep it
//   spellTargets(card, state, xVal)    the same for spells, undefined if there is no rule
//   chooseX(card, state, most)         how much X to pay
//   castExtras(card, targets, state)   what else CAST_SPELL has to know
//   planAbility(state)                 one use of an ability, or null
//   planMask(state)                    a creature cast face down with Illusionary Mask, or null
//   planBoost(state, wanted)           extra mana for a card that is out of reach, or null
//   chooseOption(choice, state)        answers to modal choices
//   freeCastPlan(choice, state, aims)  how Unnatural Selection casts its card
//   commandPlan(choice, state, aims)   which of the player's cards Word of Command plays, and at what

import KEYWORDS from '../data/keywords.js';
import { cyclingCost,
  isLand, isLandOf, isCre, isArt, isEnch, isInst, hasColor, getBF, getPow, getTou, hasKw, canBlockDuel, applyCostTax,
  ABILITY_PRICES, heldByDefender, isProtectedFromSource, isUsedUp, mostBlocks, colorWordsOf, landColors, isLegendary, isChaotic, isColorless, chaosHarm, foesOf, payersFor, CAN_COUNTER, counterColorOf, blockedByWall, willRegenerate,
  blocksOf, canReflect, castableNow, hallsCards,payMana, numberOn, disguised, duelReducer,hasBandsWithOther, playCommanded, eurekaFits, isRevealed, mirrorCost, mostToEnter, newHostsFor, partnersFor, swapsFor, topIsRevealed,
  isSort, raised, retargets, curseOn, isHushed, auraOn, xToPay, meldedOf, tradedPlaces, waitsInLine, TRIBUTES, gearOf, hasRod, twinsOf, abilityManaWith, burnsOf, dearestArtifacts, recomputeTypeEffects, floats, fuelIn, hasKilled, inCombat, isAnt, isMad, isTimeFor, ownsIt, sizeFrom, spiteOf, takesNoDamage, hackPlaces, hackChoices, changeNumber, eveningFalls, rewritten, manaMade, parseMana, withBuyback,
} from './DuelCore.js';
import { getCardById } from '../data/cards.js';
import { PRINTED_IN } from '../data/printedIn.js';
import { PHASE } from './phases.js';
import {
  evaluateCreatureValue, evaluateBoard, presence, buildTapActions, scoreThreat, selectLandToDestroy, canTarget, bestBy, toughnessLeft, isReady,
  landMana, computeAvailableMana, bandLeader, spreadDamage, combats, ownFights, totalPower, combatOutcome, foreseeCombat, burnDamage, burnOn, keepsCounterMana,
} from './AI.js';

// --- LOOKING AT THE TABLE -----------------------------------------------------

const top = state => state.stack?.[state.stack.length - 1];
const quiet = state => !state.stack?.length;
const value = (c, state) => evaluateCreatureValue(c, state);
// A creature by its value, anything else by its cost on a similar scale.
const worthOf = (c, state) => (isCre(c) ? value(c, state) : isLand(c) ? 60 : 30 + 15 * (c.cmc || 0));
const creatures = (state, who) => state[who].bf.filter(isCre);
const count = (state, who, is) => state[who].bf.filter(is).length;
/** Whether a card that the AI plays enters tapped: by its own text, or because the player has Kismet. */
export const arrivesTapped = (card, state) => Boolean(card.entersTapped)
  || ((isLand(card) || isArt(card) || isCre(card)) && state.p.bf.some(c => c.name === 'Kismet'));
const inPlay = (state, who, id) => state[who].bf.some(c => c.id === id);
const withBuff = (c, buff) => ({ ...c, eotBuffs: [...(c.eotBuffs || []), buff] });
const without = keywords => ({ enterTs: Number.MAX_SAFE_INTEGER, layerDef: { layer: 6, removeKeywords: keywords } });
const isOfType = (c, type) => (c.subtypeEff ?? c.subtype ?? '').split(' ').includes(type);
const flies = (c, state) => hasKw(c, KEYWORDS.FLYING.id, state);

const ownMain = state => state.active === 'o' && quiet(state) && (state.phase === PHASE.MAIN_1 || state.phase === PHASE.MAIN_2);
const beforeAttack = state => state.active === 'o' && quiet(state) && state.phase === PHASE.MAIN_1;
const theirPhase = (state, phase) => state.active === 'p' && quiet(state) && state.phase === phase;
const blocksMade = state => quiet(state) && state.phase === PHASE.COMBAT_AFTER_BLOCKERS && !state.fogActive;
// Mana left over at the end of the player's turn is mana for free.
// So is Thran Turbine's mana in the AI's own upkeep, which nothing else can use.
const spareMana = state => theirPhase(state, PHASE.END)
  || (Boolean(state.o.noSpellMana) && state.active === 'o' && quiet(state) && state.phase === PHASE.UPKEEP);
/** Whether the AI can pay this much on top of everything in its hand that it could cast now. Iron Star asks for {1} right after a spell. */
export function canSpare(state, more) {
  const wanted = state.o.hand.filter(c => !isLand(c) && buildTapActions(state, applyCostTax(c.cost, c, state)).affordable);
  if (wanted.some(c => /X/.test(c.cost ?? ''))) return false;
  // The most it could cast together, which is not every card it could cast alone.
  const together = wanted.map(c => c.cmc ?? 0).sort((a, b) => b - a)
    .reduce((sum, cmc) => (buildTapActions(state, String(sum + cmc)).affordable ? sum + cmc : sum), 0);
  return buildTapActions(state, String(together + more)).affordable;
}

// What could attack this turn.
const attackers = state => creatures(state, 'o').filter(c => isReady(c, state) && getPow(c, state) > 0 && !heldByDefender(state, c));
const blockable = (c, state) => creatures(state, 'p').some(b => canBlockDuel(b, c, state.p.bf, state));

const blocked = (state, att) => combats(state).some(f => f.att.iid === att.iid && f.blockers.length > 0);
const unblocked = state => combats(state).filter(f => !f.blocked).map(f => f.att);
// Hidden Retreat and Penance take care of whatever this source would deal.
const isStopped = (c, state) => [...(state.turnState?.muted ?? []), ...(state.turnState?.voids ?? [])].some(e => e.iid === c.iid);
const isShielded = (c, state) => isStopped(c, state) || [...(state.turnState?.damageShields?.o ?? []), ...(state.turnState?.reflections ?? [])].some(e => e.chosenSourceIid === c.iid);

// Damage that is about to hit the AI: by unblocked attackers, or by a spell on the stack.
function incoming(state) {
  if (state.active === 'p' && blocksMade(state)) {
    return unblocked(state).filter(c => !isShielded(c, state) && !c.preventCombatDamageDealt).map(c => ({ source: c, damage: raised(state, c.iid, getPow(c, state)) }));
  }
  const item = top(state);
  if (item?.caster !== 'p' || !item.targets?.includes('o') || isShielded(item.card, state)) return [];
  return [{ source: item.card, damage: raised(state, null, burnOn(item, 'o') ?? (item.card.effect === 'damage5' ? numberOn(item.card, 0, 5) : 0)) }];
}
// The AI has attacked, and the player hasn't blocked yet.
const raiding = state => state.active === 'o' && quiet(state) && state.phase === PHASE.COMBAT_AFTER_ATTACKERS;
const raiders = state => (raiding(state) ? creatures(state, 'o').filter(c => state.attackers.includes(c.iid)) : []);
const total = hits => hits.reduce((sum, h) => sum + h.damage, 0);

/** En-Kor: how much of its next damage this creature passes on already. */
const passesOn = (c, state) => (c.eotBuffs ?? []).filter(b => b.passTo && getBF(state, b.passTo)).length;

// The AI's creatures that are about to die from damage, each with the damage that must be prevented.
function dying(state) {
  const item = top(state);
  if (item) {
    const damageTo = c => (item.caster === 'p' && item.targets?.includes(c.iid) ? raised(state, null, burnOn(item, c.iid) ?? 0) : 0);
    return creatures(state, 'o').filter(c => damageTo(c) && !isProtectedFromSource(c, item.card, state) && !isRedirected(c, item.card, state))
      .map(c => ({ c, missing: damageTo(c) - toughnessLeft(c, state) - (c.damageShield || 0) - passesOn(c, state) + 1 })).filter(d => d.missing > 0);
  }
  if (!blocksMade(state)) return [];
  return ownFights(state).filter(f => !f.c.regenerating && foreseeCombat(f.c, f.foes, f.allies, state).some(r => r.blockerDies))
    .map(f => ({ c: f.c, foes: f.foes.filter(foe => !isRedirected(f.c, foe, state)) }))
    .map(f => ({ ...f, missing: raised(state, null, totalPower(f.foes, state)) - toughnessLeft(f.c, state) - (f.c.damageShield || 0) - passesOn(f.c, state) + 1 })).filter(d => d.missing > 0);
}
// Jade Monolith takes this creature's damage to `c` already.
const isRedirected = (c, foe, state) => foe.preventCombatDamageDealt || isStopped(foe, state) || Boolean(state.turnState?.creatureDamageShields?.[c.iid]?.some(e => ['redirect', 'burst', 'guard'].includes(e.mode) && e.chosenSourceIid === foe.iid));

// --- AURAS ON CREATURES -------------------------------------------------------

const MIN_AURA_GAIN = 25;

// What an Aura does that its power, toughness and keywords don't show. `own` is what it is worth on
// one of the AI's creatures, `foe` on one of the player's.
/** Whether it can neither attack nor block, such as with Pacifism. */
export const isIdle = c => Boolean(curseOn(c)) || ['cantAttack', 'cantBlock'].every(ban => c.enchantments?.some(e => e.mod?.[ban]));

const AURAS = {
  // Red Auras of Urza's block.
  destructive_urge: { own: () => 35 },
  mark_of_fury: { own: c => (c.summoningSick ? 30 : 0) },
  incendiary: { own: () => 20 },
  // Black Auras of Urza's block. Damage to a Linked creature goes to its controller.
  twisted_experiment: { own: c => (c.toughness >= 2 ? 35 : 0), foe: (c, state) => (toughnessLeft(c, state) <= 1 ? value(c, state) : 0) },
  vampiric_embrace: { own: () => 55 },
  treacherous_link: { foe: (c, state) => value(c, state) * 0.3 },
  festering_wound: { foe: () => 30 },
  dying_wail: { foe: () => 30 },
  sigil_of_sleep: { own: c => (c.activated ? 40 : 30) },
  // One of theirs that has to fight, or one of the AI's own that will.
  private_research: { own: () => 25 },
  disappear: { foe: (c, state) => value(c, state) * 0.5 },
  // -- Urza's block --
  slow_motion: { foe: (c, state) => value(c, state) * 0.4 },
  cessation: { foe: (c, state) => (getPow(c, state) >= 2 ? value(c, state) * 0.6 : 0) },
  sluggishness: { foe: (c, state) => (c.tapped ? 0 : value(c, state) * 0.4) },
  fiery_mantle: { own: (c, state) => (sourcesOf('R', state) ? 30 + 6 * sourcesOf('R', state) : 0) },
  fortitude: { own: c => (c.toughness >= 2 ? 30 : 0) },
  momentum: { own: () => 45 },
  archery_training: { own: c => (c.activated ? 10 : 45) },
  // A creature that can tap for a point of damage.
  hermetic_study: { own: c => (c.activated ? 0 : 60) },
  // Its own creature gets bigger with red or white mana, and a small one of the player's dies with black.
  // Two damage every turn, from whoever would do less in a fight.
  forbidden_knowledge: { own: c => (c.activated ? 0 : 70 - 6 * Math.max(0, c.power ?? 0)) },
  // It wears the player's creature down, or lets one of its own fight and then guard.
  hyperactivity: {
    own: (c, state) => (toughnessLeft(c, state) > 2 ? 8 * getPow(c, state) : 0),
    foe: (c, state) => (toughnessLeft(c, state) <= 2 && !takesNoDamage(c) ? value(c, state) * 0.6 : 0),
  },
  el_timtors_charm: {
    own: (c, state) => (sourcesOf('R', state) ? 35 : 0) + (sourcesOf('W', state) ? 25 : 0),
    foe: (c, state) => (sourcesOf('B', state) >= getTou(c, state) ? value(c, state) * 0.8 : 0),
  },
  virus: { foe: (c, state) => (c.counters?.VIRUS ? 0 : value(c, state) * (toughnessLeft(c, state) <= 2 ? 0.9 : 0.5)) },
  paralyze: { foe: (c, state) => (c.paralyzed || c.counters?.PARALYSIS || c.enchantments?.some(e => e.mod?.paralyzed) ? 0 : value(c, state) * 0.7) },
  // -- Tempest --
  // Its creature picks off flyers.
  dizzying_gaze: { own: (c, state) => (creatures(state, 'p').some(x => flies(x, state)) ? 60 : 20) },
  paroxysm: { foe: (c, state) => value(c, state) * 0.4 },
  // It makes an attacker stronger, and kills whoever has 1 toughness left at home.
  tahngarths_rage: {
    own: (c, state) => (isIdle(c) || isOfType(c, 'Wall') || toughnessLeft(c, state) < 2 ? 0 : 45),
    foe: (c, state) => (toughnessLeft(c, state) <= 1 && !takesNoDamage(c) ? value(c, state) * 0.9 : 0),
  },
  endless_scream: { own: (c, state) => (isOfType(c, 'Wall') || isIdle(c) ? 0 : blockable(c, state) ? 35 : 80) },
  spinal_graft: { own: c => (isIdle(c) ? 0 : 55) },
  flickering_ward: { own: (c, state) => (state.p.bf.some(x => isCre(x) && !isColorless(x)) ? value(c, state) * 0.3 : 0) },
  // For one that would rather stay at home.
  samite_blessing: { own: (c, state) => (c.activated || isOfType(c, 'Wall') || creatures(state, 'o').length < 2 ? 0 : 50 - 8 * getPow(c, state)) },
  frog_tongue: { own: (c, state) => (hasKw(c, KEYWORDS.REACH.id, state) || flies(c, state) ? 26 : 40) },
  curiosity: { own: (c, state) => (getPow(c, state) < 1 || isOfType(c, 'Wall') ? 0 : blockable(c, state) ? 28 : 75) },
  bequeathal: { own: (c, state) => 40 - value(c, state) / 25 },
  predatory_hunger: { own: (c, state) => (isOfType(c, 'Wall') ? 0 : 35 + value(c, state) / 10) },
  sadistic_glee: { own: (c, state) => (isOfType(c, 'Wall') ? 0 : 35 + value(c, state) / 10) },
  maniacal_rage: { own: (c, state) => (attackers(state).includes(c) ? 45 + 5 * getPow(c, state) : 0) },
  // Cunning lasts for one fight, so it is for an attacker, like Unstable Mutation.
  cunning: { own: (c, state) => (beforeAttack(state) && attackers(state).includes(c) ? (blockable(c, state) ? -30 : 20) : -200) },
  contempt: { foe: (c, state) => (getPow(c, state) >= 2 && !hasKw(c, KEYWORDS.DEFENDER.id, state) ? value(c, state) * 0.35 : 0) },
  volraths_curse: { foe: (c, state) => (curseOn(c) ? 0 : value(c, state) * 0.1) }, // On top of what the creature loses.
  pacifism: { foe: () => 0 }, // What it is worth shows in the creature's value.
  // Only a tapped creature is held.
  shackles: { foe: (c, state) => (c.tapped && !c.enchantments?.some(e => e.mod?.staysTapped || e.mod?.paralyzed) ? value(c, state) * 0.7 : 0) },
  crown_of_flames: { own: (c, state) => (blockable(c, state) ? 30 : 55) },
  // For one that gets through, or to finish off one of the player's.
  flowstone_blade: { own: (c, state) => (blockable(c, state) || toughnessLeft(c, state) < 2 ? 0 : 35), foe: (c, state) => (sourcesOf('R', state) > toughnessLeft(c, state) ? value(c, state) * 0.8 : 0) },
  spirit_shackle: { foe: (c, state) => (getPow(c, state) > 0 ? value(c, state) * 0.4 : 0) },
  creature_bond: { foe: (c, state) => (getTou(c, state) >= 3 ? 10 + 8 * getTou(c, state) : 0) },
  backfire: { foe: (c, state) => (getPow(c, state) >= 2 ? 18 * getPow(c, state) : 0) },
  // On an enemy it takes back every point of damage. On its own creature it gains life with each hit.
  spirit_link: {
    own: (c, state) => (attackers(state).includes(c) ? (blockable(c, state) ? 10 : 18) * getPow(c, state) : 0),
    foe: (c, state) => (getPow(c, state) >= 2 ? 17 * getPow(c, state) : 0),
  },
  ...Object.fromEntries(['regeneration', 'resummon'].map(id => [id, { own: (c, state) => (c.activated || c.lordAbilityGiven ? 0 : value(c, state) * 0.35) }])),
  // A quick boost that wears off, so for one that can use it at once.
  unstable_mutation: { own: (c, state) => (beforeAttack(state) && attackers(state).includes(c) ? (blockable(c, state) ? -30 : 20) : -100) },
  firebreathing: { own: (c, state) => (blockable(c, state) ? 30 : 55) },
  ...Object.fromEntries(['blessing', 'supernatural_power'].map(id => [id, { own: (c, state) => (blockable(c, state) ? 40 : 60) }])),
  // Power for toughness: for one that gets through, or to finish off one of the player's.
  enrage_spectral: { own: (c, state) => (blockable(c, state) || toughnessLeft(c, state) < 2 ? 0 : 45), foe: (c, state) => (toughnessLeft(c, state) === 1 ? value(c, state) * 0.8 : 0) },
  // Best on a creature that stays out of danger. It isn't needed before life runs out.
  vicarious_entity: { own: (c, state) => (state.o.life <= 6 ? 40 + 5 * getTou(c, state) : 0) },
  // It shrinks each time that it untaps, so whoever is small dies, and the others think twice before they attack.
  // Two damage, and the wings.
  air_turbulence: { foe: (c, state) => (flies(c, state) && !takesNoDamage(c) && toughnessLeft(c, state) <= 2 ? value(c, state) * 0.7 : 0) },
  injury: { foe: (c, state) => value(c, state) * ({ 1: 0.7, 2: 0.4 }[toughnessLeft(c, state)] ?? 0.25) },
  // It kills the smallest, and stops what works by tapping. Whoever is weak has to attack into the AI's creatures.
  madness: { foe: (c, state) => (toughnessLeft(c, state) === 1 && !willRegenerate(c, state) ? value(c, state) * 0.8
    : /(^|,)T(,|$)/.test(c.activated?.cost ?? '') || c.activatedAbilities?.some(a => a.cost?.tap) ? value(c, state) * 0.5
      : getPow(c, state) <= 1 && creatures(state, 'o').length > 1 ? value(c, state) * 0.3 : 0) },
  // It costs more every turn, so sooner or later it takes the creature.
  illusion: { foe: (c, state) => (c.enchantments?.some(e => e.mod?.toll) ? 0 : value(c, state) * 0.6) },
  // The player's best creature is out of the duel then.
  sanctuary: { foe: (c, state) => (takesNoDamage(c) ? 0 : value(c, state) * 0.1) }, // On top of what the creature loses.
  pages_ward: { own: (c, state) => (state.p.bf.some(x => isCre(x) && !isColorless(x)) ? value(c, state) * 0.35 : 0) },
  medical_training: { own: (c, state) => (!c.activated && count(state, 'o', x => isLand(x) && landColors(x, state).includes('G')) >= 2 ? 45 : 0) },
  instill_energy: { own: (c, state) => (c.activated?.cost?.includes('T') ? 60 : 12 * getPow(c, state) + 10) },
  eternal_warrior: { own: (c, state) => 5 * getPow(c, state) },
  lure: { own: (c, state) => (creatures(state, 'o').length > 1 && creatures(state, 'p').length > 1 ? 10 * toughnessLeft(c, state) : 0) },
  anti_magic_aura: { own: (c, state) => (c.enchantments?.length ? 0 : value(c, state) * 0.3) },
  spectral_cloak: { own: (c, state) => value(c, state) * 0.25 },
  infinite_authority: { own: (c, state) => (getTou(c, state) >= 3 ? 50 : 20) },
  tangle_kelp: { foe: (c, state) => (getPow(c, state) >= 2 && !hasKw(c, KEYWORDS.DEFENDER.id, state) ? value(c, state) * 0.4 : 0) },
  puppet_master: { own: (c, state) => (c.isToken ? 0 : value(c, state) * 0.3) },
  // Black, it is safe from Terror and the like.
  dream_coat: { own: (c, state) => (hasColor(c, 'B') ? 0 : value(c, state) * 0.25) },
  imprison: { foe: (c, state) => (c.activated?.cost?.includes('T') || getPow(c, state) >= 3 ? value(c, state) * 0.5 : 0) },
  wanderlust: { foe: (c, state) => 80 - scoreThreat(c, state) },
  // They are worth something against the color, and nothing without it.
  ...Object.fromEntries(['W', 'U', 'B', 'R', 'G'].map((color, i) => [['white', 'blue', 'black', 'red', 'green'][i] + '_ward', {
    own: (c, state) => (state.p.bf.some(x => hasColor(x, color) || landColors(x, state)?.includes?.(color)) ? value(c, state) * 0.3 : 0),
  }])),
};

function creatureAura(card, state) {
  const special = AURAS[card.id];
  const { power = 0, toughness = 0, keywords, protection, removeKeywords, aspectOfWolf, per, cantBeBlocked, lends } = card.mod ?? {};
  if (!special && !power && !toughness && !keywords && !protection && !removeKeywords && !aspectOfWolf && !per && !cantBeBlocked && !lends) return null;
  const record = { iid: card.iid, name: card.name, mod: card.mod, controller: 'o', enterTs: state.layerClock ?? 0 };

  const gainOn = c => {
    const side = c.controller === 'o' ? 'own' : 'foe';
    // Pacifism: nothing helps one that can't fight, and it does the AI no harm.
    if (isIdle(c)) return 0;
    // The other side of a one-sided Aura is no use, and a second copy rarely is.
    if (special && !special[side]) return 0;
    if (!power && !toughness && c.enchantments?.some(e => e.name === card.name)) return 0;
    const worn = { ...c, enchantments: [...(c.enchantments || []), record] };
    const after = toughnessLeft(worn, state) <= 0 ? 0 : value(worn, state);
    // Getting past the player's blockers is worth more than the keyword shows.
    const evades = side === 'own' && blockable(c, state) && !blockable(worn, state) ? 12 * getPow(worn, state) : 0;
    const change = after - value(c, state) + evades;
    return (side === 'own' ? change : -change) + (special?.[side]?.(c, state) ?? 0);
  };
  const hosts = [...state.o.bf, ...state.p.bf].filter(c => isCre(c) && !c.cantBeTargetOfAuraSpells && !c.cantBeEnchanted
    && !c.enchantments?.some(e => e.mod?.noOtherAuras) && canTarget(c, card, state)
    && (!card.mod?.enchantWallOnly || (c.subtype?.includes('Wall') && getPow(c, state) > 0))
    && (!card.mod?.enchantOwnOnly || c.controller === 'o'));
  // Animate Wall only takes something away, which the value of the creature counts already.
  const best = bestBy(hosts, gainOn);
  return best && gainOn(best) >= MIN_AURA_GAIN ? [best.iid] : null;
}

// --- AURAS ON EVERYTHING ELSE -------------------------------------------------

const isEnchanted = (state, c, name) => c.enchantments?.some(e => e.name === name)
  || [...state.o.bf, ...state.p.bf].some(a => a.name === name && (a.enchantedLandIid === c.iid || a.enchantedArtifactIid === c.iid));

function hosts(card, state, who, is) {
  return state[who].bf.filter(c => is(c) && !c.cantBeEnchanted && canTarget(c, card, state) && !isEnchanted(state, c, card.name)
    && !c.enchantments?.some(e => e.mod?.noOtherAuras));
}

// The land that hurts the player most to lose, or to have spoiled.
const theirLand = (card, state, is = () => true) => {
  const lands = hosts(card, state, 'p', c => isLand(c) && is(c));
  return lands.length ? [selectLandToDestroy({ ...state, p: { ...state.p, bf: lands } }).iid] : null;
};
const first = c => c && [c.iid];

const genericOf = c => Number(/(?:^|,)(\d+)/.exec(c.activated?.cost ?? '')?.[1] ?? 0);
const goblins = (state, who) => creatures(state, who).filter(c => isOfType(c, 'Goblin')).length;
function goblinHill(card, state) {
  return goblins(state, 'o') > goblins(state, 'p')
    ? first(hosts(card, state, 'o', c => isLandOf(c, 'Mountain') && c.subtype?.includes('Basic') && !c.landTypeOverride)[0]) : null;
}

const OTHER_AURAS = {
  // Green Auras of Urza's block.
  fertile_ground: (card, state) => first(hosts(card, state, 'o', isLand).find(c => !c.enchantments?.length)),
  spreading_algae: (card, state) => theirLand(card, state, c => isLandOf(c, 'Swamp')),
  pattern_of_rebirth: (card, state) => first(bestBy(hosts(card, state, 'o', isCre), c => -value(c, state))),
  venomous_fangs: (card, state) => first(bestOf(hosts(card, state, 'o', isCre), state)),
  // Its creature takes one of the player's with it when it dies.
  chime_of_night: (card, state) => (creatures(state, 'p').some(c => !hasColor(c, 'B'))
    ? first(bestBy([...hosts(card, state, 'o', isCre), ...hosts(card, state, 'p', isCre)], c => -value(c, state))) : null),
  // Its creature then costs its owner its price again every upkeep.
  pendrell_flux: (card, state) => first(bestBy(hosts(card, state, 'p', isCre), c => c.cmc ?? 0)),
  // Pariah is best on a creature of theirs, which then takes their opponent's damage.
  pariah: (card, state) => first(hosts(card, state, 'p', isCre).sort((a, b) => toughnessLeft(b, state) - toughnessLeft(a, state))[0])
    ?? first(hosts(card, state, 'o', isCre).sort((a, b) => toughnessLeft(b, state) - toughnessLeft(a, state))[0]),
  power_taint: (card, state) => first(hosts(card, state, 'p', isEnch)[0]),
  // A land of theirs that makes something else than Islands.
  lingering_mirage: (card, state) => theirLand(card, state, c => !(c.subtype ?? '').includes('Island')),
  // Confiscate takes the best thing that isn't a land.
  confiscate: (card, state) => first(bestBy(state.p.bf.filter(c => !isLand(c) && worthOf(c, state) >= 60 && canTarget(c, card, state)), c => worthOf(c, state))),
  // Parasitic Bond hurts the controller of what it is on.
  parasitic_bond: (card, state) => first(bestOf(creatures(state, 'p').filter(c => canTarget(c, card, state)), state)),
  blight: (card, state) => theirLand(card, state),
  blight_spectral: (card, state) => theirLand(card, state),
  psychic_venom: (card, state) => theirLand(card, state),
  petteys_hex: (card, state) => theirLand(card, state),
  cursed_land: (card, state) => theirLand(card, state),
  evil_presence: (card, state) => theirLand(card, state, c => !isLandOf(c, 'Swamp')),
  phantasmal_terrain: (card, state) => theirLand(card, state),
  phantasmal_terrain_spectral: (card, state) => theirLand(card, state),
  wild_growth: (card, state) => first(hosts(card, state, 'o', isLand).find(c => !c.enchantments?.length)),
  wildfire_spectral: (card, state) => first(hosts(card, state, 'o', isLand).find(c => !c.enchantments?.length)),
  overgrowth: (card, state) => first(hosts(card, state, 'o', isLand).find(c => !c.enchantments?.length)),
  blessed_land: (card, state) => first(hosts(card, state, 'o', isLand).find(c => !c.enchantments?.length)),
  oasis_spectral: (card, state) => first(hosts(card, state, 'o', isLand).find(c => !c.enchantments?.length)),
  // Two blue mana from one land, for a deck that has a use for them.
  // Best on a Plains, which gets the better ability.
  forbidden_lore_spectral: (card, state) => first(bestBy(hosts(card, state, 'o', c => isLand(c) && !c.enchantments?.length), c => (isLandOf(c, 'Plains') ? 2 : 0) + (c.tapped ? 0 : 1))),
  // Any color, for a deck of two or more.
  spectral_growth: (card, state) => first(bestBy(hosts(card, state, 'o', c => isLand(c) && !c.enchantments?.length), c => (c.tapped ? 1 : 0))),
  waterfall: (card, state) => (count(state, 'o', isLand) >= 3 && [...state.o.hand, ...state.o.lib].some(c => /U/.test(c.cost ?? ''))
    ? first(bestBy(hosts(card, state, 'o', c => isLand(c) && !c.enchantments?.length), c => (landColors(c, state).includes('U') ? 2 : 0) + (c.tapped ? 1 : 0))) : null),
  living_artifact: (card, state) => first(hosts(card, state, 'o', isArt)[0]),
  warp_artifact: (card, state) => first(hosts(card, state, 'p', isArt)[0]),
  feedback: (card, state) => first(hosts(card, state, 'p', isEnch)[0]),
  power_leak: (card, state) => first(hosts(card, state, 'p', isEnch)[0]),
  animate_artifact: (card, state) => first(bestBy(hosts(card, state, 'o', c => isArt(c) && !isCre(c) && c.cmc >= 3), c => c.cmc)),
  // What works for whoever has it. An Aura stays where it is, so that wouldn't change much.
  convert_enchantment: (card, state) => first(bestBy(hosts(card, state, 'p', c => isEnch(c) && !isCre(c) && !c.subtype?.includes('Aura') && c.cmc >= 2), c => worthOf(c, state))),
  steal_enchantment: (card, state) => OTHER_AURAS.convert_enchantment(card, state),
  convert_land: (card, state) => theirLand(card, state),
  steal_artifact: (card, state) => first(bestBy(hosts(card, state, 'p', c => isArt(c) && c.cmc >= 1), c => worthOf(c, state))),
  // On what costs the most mana to use.
  power_artifact: (card, state) => first(bestBy(hosts(card, state, 'o', c => isArt(c) && genericOf(c) >= 2), genericOf)),
  equinox: (card, state) => (count(state, 'o', isLand) >= 4 ? first(hosts(card, state, 'o', c => isLand(c) && c.subtype?.includes('Basic') && !c.enchantments?.length)[0]) : null),
  goblin_caves: goblinHill,
  goblin_shrine: goblinHill,
  copy_artifact: (card, state) => first(bestBy([...state.p.bf, ...state.o.bf].filter(c => isArt(c) && c.cmc >= 2), c => worthOf(c, state))),
};

// --- PERMANENTS THAT WORK FOR BOTH SIDES, OR ONLY SOMETIMES -------------------

const lifeLead = state => state.o.life - state.p.life;
const strong = (state, who) => creatures(state, who).filter(c => getPow(c, state) >= 3).length;
const landsOf = (state, who, type) => count(state, who, c => isLandOf(c, type));
const colored = (state, who, color) => count(state, who, c => hasColor(c, color));
// All lands of a type become 1/1 creatures. Good for whoever has more of them, bad next to big blockers.
const awakens = type => state => landsOf(state, 'o', type) >= 3 && landsOf(state, 'o', type) >= landsOf(state, 'p', type) + creatures(state, 'p').length;
// The lands that the AI could do without: all but four, and none that a card in its hand needs.
const landsOver = state => Math.max(0, count(state, 'o', isLand) - Math.max(4, ...state.o.hand.map(c => c.cmc ?? 0)));
const sourcesOf = (color, state) => count(state, 'o', c => isLand(c) && landColors(c, state).includes(color));
const facing = (state, color) => state.p.bf.some(c => hasColor(c, color) || (isLand(c) && (c.produces ?? []).includes(color)));

// The black creatures that this much less toughness kills.
const dyingOf = (state, less, who) => creatures(state, who).filter(c => hasColor(c, 'B') && toughnessLeft(c, state) <= less);
// A creature worth paying life for.
const WORTH_LIFE = 180;
const richLands = state => state.o.bf.filter(c => isLand(c) && c.produces?.length && landMana(c, state).length > 1);

const theirWalkers = (state, walk) => creatures(state, 'p').some(c => hasKw(c, walk, state)) && landsOf(state, 'o', LANDWALKS[walk]) > 0;
const walkers = (state, who) => creatures(state, who).filter(c => c.landwalkChaotic || c.landwalkLegendary || c.landwalkType || Object.keys(LANDWALKS).some(kw => hasKw(c, kw, state))).length;
const walled = state => c => (c.subtypeEff ?? c.subtype ?? '').split(' ').includes('Wall') && hasKw(c, KEYWORDS.DEFENDER.id, state);
const inHand = (state, is) => state.o.hand.filter(is).length;
/** How many cards of this player have a color that their lands make, of those that have one. */
const inColor = (state, who) => {
  const made = new Set(state[who].bf.filter(isLand).flatMap(c => landColors(c, state)));
  return [...state[who].bf, ...(who === 'o' ? state.o.hand : state.p.gy)].filter(c => !isLand(c) && c.color && [...c.color].every(color => made.has(color))).length;
};
/** The table with this card of the AI on it. */
const withCard = (id, state) => recomputeTypeEffects({ ...state, o: { ...state.o, bf: [...state.o.bf, { ...getCardById(id), iid: `${id}_wanted`, controller: 'o', enterTs: (state.layerClock ?? 0) + 1, counters: {} }] } });
/** Is the AI at least this much better off with a card that changes all creatures? One without toughness is worth nothing. */
const betterWith = (id, least) => state => {
  const lead = s => ['o', 'p'].map(who => creatures(s, who).filter(c => toughnessLeft(c, s) > 0).reduce((sum, c) => sum + value(c, s), 0)).reduce((own, theirs) => own - theirs);
  return lead(withCard(id, state)) - lead(state) >= least;
};
/** Earth Stone and its like help both players. */
const stone = color => state => inHand(state, c => !isLand(c) && hasColor(c, color)) >= 1 && colored(state, 'o', color) + inHand(state, c => hasColor(c, color)) >= colored(state, 'p', color);
const powerOf = (state, who, is = () => true) => totalPower(creatures(state, who).filter(is), state);
const hasTapAbility = c => isCre(c) && [c.activated, c.lordAbilityGiven, ...(c.activatedAbilities ?? [])].some(a => (typeof a?.cost === 'string' ? a.cost.split(',').includes('T') : a?.cost?.tap));
/** Who wears this piece of Paxin's Equipment best: the higher, the better. */
const FITS = {
  // Whoever can best be spared from the fight
  paxins_gauntlets: (c, state) => 1000 - value(c, state),
  paxins_winged_boots: (c, state) => (flies(c, state) ? 0 : 10 * getPow(c, state)) + value(c, state) / 100,
  paxins_helm: (c, state) => 10 * getPow(c, state) + value(c, state) / 100,
  paxins_sword: (c, state) => value(c, state) + (flies(c, state) || gearOf(state, c.iid).some(g => g.equip.onlyWallsBlock || g.equip.keywords) ? 60 : 0),
};
const fits = (gear, c, state) => (FITS[gear.id] ?? value)(c, state) - (hasKw(c, KEYWORDS.DEFENDER.id, state) ? 500 : 0);
const canWear = state => creatures(state, 'o').some(c => !isOfType(c, 'Wall') && !hasKw(c, KEYWORDS.DEFENDER.id, state));
/** What this player would give up for a card in TRIBUTES: what is worth the least to them. */
const tribute = (card, state, who) => {
  const { is, due } = TRIBUTES[card.id];
  const all = state[who].bf.filter(is).sort((a, b) => givenUp(a, state) - givenUp(b, state));
  return all.slice(0, due(all.length));
};
// Lands beyond the sixth are easy to spare, and tapped ones a little more than the others.
const givenUp = (c, state) => worthOf(c, state) - (isLand(c) && state[c.controller].bf.filter(isLand).length > 6 ? 40 : 0) - (c.tapped ? 5 : 0);
/** Which creatures of the player's this many points of damage kill, as { c, needs }, the best deal first. */
function landfallPlan(card, state, budget) {
  const prey = creatures(state, 'p').filter(c => canTarget(c, card, state) && !takesNoDamage(c) && !willRegenerate(c, state) && toughnessLeft(c, state) > 0)
    .map(c => ({ c, needs: toughnessLeft(c, state), worth: value(c, state) / toughnessLeft(c, state) })).filter(p => p.worth >= 45).sort((a, b) => b.worth - a.worth);
  let left = budget;
  return prey.filter(p => p.needs <= left && ((left -= p.needs), true));
}
/** How much better off the AI is if only creatures of this size untap. */
const luckOf = (state, x) => ['o', 'p'].map(who => creatures(state, who).filter(c => getPow(c, state) === x || getTou(c, state) === x).reduce((sum, c) => sum + value(c, state), 0)
  - creatures(state, who).reduce((sum, c) => sum + value(c, state), 0)).reduce((own, theirs) => own - theirs);
// -- The hard cards of Spectral Chaos --
/** What each Aura does for the creature that it is on: { iid, host, good }. */
const aurasWorn = state => [...state.o.bf, ...state.p.bf].filter(isCre).flatMap(host => (host.enchantments ?? []).filter(e => e.iid && !e.mod?.raisedHost)
  .map(e => ({ iid: e.iid, host, by: e.controller, control: Boolean(e.mod?.givesControl), good: value(host, state) - value({ ...host, enchantments: host.enchantments.filter(x => x !== e) }, state) })));
/** Manipulation: where among `hosts` this Aura does the most for the AI, as { to, gain }. */
function rearranged(state, iid, hosts = null) {
  const { host, good, control } = aurasWorn(state).find(a => a.iid === iid) ?? {};
  if (!host || control) return { gain: 0 };
  const near = hosts ?? newHostsFor(state, iid).filter(c => c.controller === host.controller);
  // The AI's best and the player's worst creature get what helps, and the other way round for what harms.
  const wantsBest = good > 0 === (host.controller === 'o');
  const to = bestBy(near, c => (wantsBest ? 1 : -1) * value(c, state));
  if (!to) return { gain: 0 };
  const change = value(host, state) - value(to, state);
  return { to: to.iid, gain: good > 0 ? (host.controller === 'o' ? -0.2 : 0.3) * change : (host.controller === 'o' ? 0.6 : -0.6) * change };
}
/** The player's creatures that would die in vain if they had to attack this turn, and hurt the AI too little to matter. */
function lured(state, without = null) {
  const guards = creatures(state, 'o').filter(c => !c.tapped && c.iid !== without);
  const sent = creatures(state, 'p').filter(c => !c.tapped);
  const lost = sent.filter(a => value(a, state) >= 45 && guards.some(b => canBlockDuel(b, a, state.o.bf, state) && getPow(b, state) >= toughnessLeft(a, state) && !willRegenerate(a, state)));
  return lost.length <= guards.length && totalPower(lost, state) < state.o.life ? lost : [];
}
/** The player's creatures that would lose to whichever attacker they block. */
const drawnIn = state => creatures(state, 'p').filter(c => !c.tapped && raiders(state).length > 0 && raiders(state).every(a => combatOutcome(c, [a], [], state) <= -45));
/** Fusion: the two creatures of one player that it should meld, as { pair, gain }. The player's best two do half as much as one. */
function fusionPlan(card, state) {
  const plans = ['o', 'p'].flatMap(who => {
    const [a, b, c] = creatures(state, who).filter(x => canTarget(x, card, state) && !x.fusedWith).sort((x, y) => value(y, state) - value(x, state));
    return [[a, b], [a, c]].filter(([, y]) => y).map(([x, y]) => {
      const more = value(meldedOf(x, y), state) - value(x, state) - value(y, state);
      return { pair: [x.iid, y.iid], gain: who === 'o' ? more : -more };
    });
  });
  return bestBy(plans, p => p.gain);
}
/** Stunt Double: the player's creature in a fight that one from the AI's hand would lose, as { iid, stand, gain }. Then neither comes back. */
function standInPlan(card, state, only = null) {
  if (!blocksMade(state)) return null;
  const plans = ownFights(state).flatMap(({ c, foes }) => foes.filter(f => (!only || f.iid === only) && canTarget(f, card, state)).flatMap(f => state.o.hand.filter(isCre)
    .filter(x => (x.toughness ?? 0) > 0 && x.toughness <= getPow(c, state) && !/regenerat/i.test(x.text ?? ''))
    .map(x => ({ iid: f.iid, stand: x.iid, gain: value(f, state) - value(x, state) - Math.max(0, combatOutcome(c, [f], [], state)) }))));
  return bestBy(plans, p => p.gain);
}
/** Polymorph: what turns into what, as { iid, to, gain }. The best creature of the player's becomes a land, or a spare land of the AI's the best creature. */
function polymorphPlan(card, state, only = null) {
  const table = [...state.o.bf, ...state.p.bf].filter(c => c.id && !c.subtype?.includes('Aura') && c.effect !== 'polymorph');
  // The most and the least that anything could turn into.
  const byWorth = table.map(c => ({ c, worth: worthOf({ ...c, enchantments: [], counters: {} }, state) })).sort((a, b) => b.worth - a.worth).map(x => x.c);
  const models = c => (c.controller === 'o' ? byWorth : [...byWorth].reverse()).filter(m => m !== c).slice(0, 1);
  const plans = table.filter(c => (!only || c.iid === only) && canTarget(c, card, state) && !(isLand(c) && c.controller === 'o' && count(state, 'o', isLand) < 6)).flatMap(c => models(c)
    .map(m => ({ iid: c.iid, to: m.iid, gain: (c.controller === 'o' ? 1 : -1) * (worthOf({ ...m, enchantments: c.enchantments, counters: c.counters }, state) - worthOf(c, state)) })));
  return bestBy(plans, p => p.gain);
}
/** Pipe: what the AI gains if this spell is aimed at something else, as { id, gain }. It tries every option. */
function pipePlan(state, item, options = retargets(state, item)) {
  const after = targets => {
    const stack = [...state.stack.slice(0, state.stack.indexOf(item)), { ...item, targets }];
    return standing(duelReducer({ ...state, stack, pendingChoice: null }, { type: 'RESOLVE_STACK' }));
  };
  const now = after(item.targets);
  return bestBy(options.map(({ id }) => {
    const [place, ...to] = id.split(':');
    return { id, gain: after(item.targets.map((t, i) => (i === Number(place) ? to.join(':') : t))) - now };
  }), p => p.gain);
}
/** Graveyard Waltz: the best spell in the AI's graveyard that it can cast this turn and has a use for. */
const encore = (state, ids) => {
  const later = { ...state, phase: PHASE.MAIN_1, pendingChoice: null, stack: [] };
  return bestBy(state.o.gy.filter(c => (isInst(c) || isSort(c)) && (!ids || ids.includes(c.iid)) && !/X/.test(c.cost ?? '') && spellTargets(c, later) !== null
    && buildTapActions(later, applyCostTax(c.cost, c, later)).affordable), c => c.cmc);
};
const isKnight = c => isOfType(c, 'Knight');
const isTiny = c => isCre(c) && c.power <= 1 && c.toughness <= 1 && !c.variableSize && !/X/.test(c.cost ?? '');
const legends = (state, who) => creatures(state, who).filter(isLegendary).length;

/** The AI's creatures that would be better off back in its hand: something of the player's is on them. */
const cursed = state => creatures(state, 'o').filter(c => !c.owner && !c.isToken && c.enchantments?.some(e => e.controller === 'p'));

/** How many pairs of creatures of one side share a type, which is what Coat of Arms adds up. */
const sharedTypes = (state, who) => creatures(state, who).reduce((sum, c) => sum + creatures(state, who).filter(x => x !== c && (x.subtype ?? '').split(' ').some(t => t && c.subtype?.split(' ').includes(t))).length, 0);

// When to cast each of these. `true` is for cards that are good at any time.
const WHEN = {
  claws_of_gix: true,
  temporal_aperture: true,
  // The four of Urza's block that needed a decision.
  abundance: true,
  defensive_formation: true,
  scrying_glass: true,
  telepathy: true,
  // Artifacts of Urza's block
  barrins_codex: true, caltrops: true, lotus_blossom: true, thran_turbine: true, urzas_armor: true, urzas_incubator: true,
  angels_trumpet: state => creatures(state, 'p').length >= creatures(state, 'o').length,
  crawlspace: state => creatures(state, 'p').length >= 3,
  damping_engine: state => state.p.bf.length > state.o.bf.length + 1,
  defense_grid: state => state.p.hand.length >= state.o.hand.length,
  grafted_skullcap: state => state.o.hand.length <= 1,
  iron_maiden: state => state.p.hand.length >= 6,
  lifeline: state => creatures(state, 'o').length > creatures(state, 'p').length,
  noetic_scales: state => creatures(state, 'p').length > creatures(state, 'o').length && state.o.hand.length >= 3,
  scrapheap: state => state.o.bf.some(c => isArt(c) || isEnch(c)),
  smokestack: state => state.o.bf.length >= state.p.bf.length + 2,
  storage_matrix: state => count(state, 'p', c => c.tapped) > count(state, 'o', c => c.tapped),
  thran_lens: state => state.p.bf.some(c => c.color) || state.p.hand.length >= 3,
  umbilicus: state => count(state, 'o', isLand) >= count(state, 'p', isLand),
  wheel_of_torture: state => state.p.hand.length <= 2,
  // Green cards of Urza's block
  exploration: true, multanis_presence: true, sporogenesis: true,
  carpet_of_flowers: state => state.p.bf.some(c => isLandOf(c, 'Island')),
  compost: state => state.p.bf.some(c => hasColor(c, 'B')),
  crosswinds: state => creatures(state, 'p').filter(c => flies(c, state)).length > creatures(state, 'o').filter(c => flies(c, state)).length,
  defense_of_the_heart: true,
  emperor_crocodile: state => creatures(state, 'o').length > 0,
  endless_wurm: state => state.o.bf.some(isEnch),
  fecundity: state => creatures(state, 'o').length >= creatures(state, 'p').length,
  greener_pastures: state => count(state, 'o', isLand) > count(state, 'p', isLand),
  vernal_bloom: state => count(state, 'o', c => isLandOf(c, 'Forest')) > count(state, 'p', c => isLandOf(c, 'Forest')),
  // Red cards of Urza's block
  goblin_festival: true, pyromancy: true,
  antagonism: state => creatures(state, 'o').length >= creatures(state, 'p').length,
  bulwark: state => state.o.hand.length > state.p.hand.length,
  covetous_dragon: state => state.o.bf.some(isArt),
  impatience: state => state.o.hand.length <= state.p.hand.length,
  impending_disaster: state => count(state, 'p', isLand) > count(state, 'o', isLand),
  repercussion: state => creatures(state, 'p').length >= creatures(state, 'o').length,
  rivalry: state => count(state, 'p', isLand) > count(state, 'o', isLand),
  scald: state => state.p.bf.some(c => isLandOf(c, 'Island')),
  sneak_attack: state => state.o.hand.some(c => isCre(c) && (c.cmc ?? 0) >= 5),
  sulfuric_vapors: state => state.o.hand.some(c => hasColor(c, 'R') && (isInst(c) || isSort(c))),
  // Black cards of Urza's block
  phyrexian_reclamation: true, subversion: true,
  bereavement: state => state.p.bf.some(c => isCre(c) && hasColor(c, 'G')),
  body_snatcher: state => state.o.hand.some(c => isCre(c) && c.id !== 'body_snatcher'),
  brink_of_madness: state => state.o.hand.length <= 2,
  carnival_of_souls: state => state.o.life >= 12 && state.o.hand.filter(isCre).length >= 2,
  contamination: state => creatures(state, 'o').length > 0 && count(state, 'p', c => isLand(c) && !isLandOf(c, 'Swamp')) >= 2,
  diabolic_servitude: state => state.o.gy.some(isCre),
  engineered_plague: state => creatures(state, 'p').some(c => c.subtype),
  no_mercy: state => creatures(state, 'p').length > 0,
  no_rest_for_the_wicked: state => creatures(state, 'o').length >= 2,
  oppression: state => state.o.hand.length <= state.p.hand.length,
  planar_void: state => state.p.gy.length > state.o.gy.length + 2,
  reclusive_wight: state => state.o.bf.every(isLand),
  spined_fluke: state => creatures(state, 'o').some(c => value(c, state) <= 60),
  tainted_aether: state => state.o.hand.filter(isCre).length <= 1 && state.p.hand.length > 0,
  yawgmoths_edict: state => state.p.bf.some(c => hasColor(c, 'W')),
  // Blue cards of Urza's block
  arcane_laboratory: true, energy_field: true, attunement: true, delusions_of_mediocrity: true, douse: true, mental_discipline: true, second_chance: true,
  aura_flux: state => count(state, 'p', isEnch) > count(state, 'o', isEnch),
  back_to_basics: state => { const own = who => count(state, who, c => isLand(c) && !c.subtype?.includes('Basic')); return own('p') > own('o'); },
  opposition: state => creatures(state, 'o').length >= 2,
  ...Object.fromEntries([
    'discordant_dirge', 'lilting_refrain', 'midsummer_revel', 'recantation', 'rumbling_crescendo', 'serras_hymn', 'serras_liturgy', 'torch_song', 'vile_requiem', 'war_dance',
    'hidden_ancients', 'hidden_gibbons', 'hidden_guerrillas', 'hidden_herd', 'hidden_predators', 'hidden_spider', 'hidden_stag', 'lurking_jackals', 'lurking_skirge',
    'opal_acrolith', 'opal_archangel', 'opal_avenger', 'opal_caryatid', 'opal_champion', 'opal_gargoyle', 'opal_titan', 'veil_of_birds', 'veiled_apparition', 'veiled_crocodile', 'veiled_sentry',
  ].map(id => [id, true])),
  veiled_serpent: true, ring_of_gix: true, urzas_blueprints: true,
  angelic_chorus: state => creatures(state, 'o').length > 0,
  martyrs_cause: state => creatures(state, 'o').length >= 2,
  opalescence: state => count(state, 'o', isEnch) > count(state, 'p', isEnch),
  planar_collapse: state => creatures(state, 'p').length - creatures(state, 'o').length >= 2,
  remembrance: state => creatures(state, 'o').length > 0,
  sanctimony: state => state.p.bf.some(c => isLand(c) && (c.subtype ?? '').includes('Mountain')),
  worship: state => creatures(state, 'o').length > 0,
  // Echo creatures that destroy something as they enter wait for a target of the player's.
  bone_shredder: state => creatures(state, 'p').some(c => !isArt(c) && !hasColor(c, 'B')),
  avalanche_riders: state => state.p.bf.some(isLand),
  keldon_vandals: state => state.p.bf.some(isArt) || !state.o.bf.some(isArt),
  crater_hellion: state => sweepGain(state, 4, () => true) >= 0,
  ...Object.fromEntries([['white', 'W'], ['blue', 'U'], ['black', 'B'], ['red', 'R'], ['green', 'G']].map(([name, color]) => [`rune_of_protection_${name}`, state => facing(state, color)])),
  rune_of_protection_artifacts: state => state.p.bf.some(isArt),
  rune_of_protection_lands: state => state.p.bf.some(c => isLand(c) && isCre(c)),
  thran_weaponry: state => creatures(state, 'o').length >= 2,
  fluctuator: state => state.o.hand.concat(state.o.lib).some(c => c.cycling),
  // Urza's block
  glorious_anthem: state => creatures(state, 'o').length >= 2, knighthood: state => creatures(state, 'o').length >= 2, levitation: state => creatures(state, 'o').length >= 2,
  absolute_law: state => creatures(state, 'p').some(c => hasColor(c, 'R')),
  absolute_grace: state => creatures(state, 'p').some(c => hasColor(c, 'B')),
  darkest_hour: state => state.o.bf.some(c => c.protection?.includes('black')),
  bedlam: state => totalPower(creatures(state, 'o'), state) > totalPower(creatures(state, 'p'), state),
  chimeric_staff: true, dragon_blood: true, braidwood_cup: true, braidwood_sextant: true, attrition: true, ghitu_war_cry: true, pit_trap: true,
  greater_good: true, aether_sting: true, lurking_evil: state => state.o.life >= 8,
  retaliation: state => creatures(state, 'o').length >= 2,
  // Oaths work for whoever is behind, so the AI casts one while that is the AI.
  oath_of_druids: state => creatures(state, 'p').length > creatures(state, 'o').length,
  oath_of_ghouls: state => state.o.gy.filter(isCre).length > state.p.gy.filter(isCre).length,
  oath_of_lieges: state => count(state, 'p', isLand) > count(state, 'o', isLand),
  oath_of_mages: state => state.p.life > state.o.life,
  oath_of_scholars: state => state.p.hand.length > state.o.hand.length,
  cursed_scroll: true,
  dream_halls: state => state.o.hand.filter(c => !isLand(c) && c.color).length >= 3,
  duplicity: state => state.o.hand.length <= 2,
  // The cards that needed a decision. Humility for the side that loses less by it, Invasion Plans for the side with more creatures.
  humility: state => totalPower(creatures(state, 'p'), state) - creatures(state, 'p').length > totalPower(creatures(state, 'o'), state) - creatures(state, 'o').length,
  invasion_plans: state => creatures(state, 'o').length >= creatures(state, 'p').length,
  aluren: state => state.o.hand.filter(c => isCre(c) && c.cmc <= 3).length >= 2,
  // Artifacts of Tempest
  bullwhip: true,
  coat_of_arms: state => sharedTypes(state, 'o') > sharedTypes(state, 'p'),
  cold_storage: true,
  echo_chamber: state => creatures(state, 'p').length > 0,
  ensnaring_bridge: state => totalPower(creatures(state, 'p'), state) > totalPower(creatures(state, 'o'), state),
  erratic_portal: true,
  essence_bottle: true,
  excavator: state => count(state, 'o', isLand) >= 4,
  grindstone: true,
  heartstone: state => creatures(state, 'o').some(c => c.activated || c.activatedAbilities),
  helm_of_possession: state => creatures(state, 'o').length > 0 && creatures(state, 'p').length > 0,
  hornet_cannon: true,
  jinxed_idol: state => creatures(state, 'o').length > 0 && state.o.life >= 8,
  jinxed_ring: state => creatures(state, 'o').length > 0 && state.o.life >= 8,
  magnetic_web: state => creatures(state, 'o').length > 0,
  mogg_cannon: state => creatures(state, 'o').length > 0,
  phyrexian_grimoire: state => state.o.gy.length >= 2,
  portcullis: state => creatures(state, 'o').length >= 2 && inHand(state, isCre) === 0,
  scroll_rack: true,
  spellbook: state => state.o.hand.length >= 6,
  sphere_of_resistance: state => count(state, 'o', isLand) > count(state, 'p', isLand),
  static_orb: state => creatures(state, 'o').length > creatures(state, 'p').length,
  torture_chamber: state => state.o.life >= 10 && creatures(state, 'p').length > 0,
  // Green cards of Tempest
  awakening: state => creatures(state, 'o').length > creatures(state, 'p').length + 1,
  broken_fall: state => creatures(state, 'o').length > 0,
  burgeoning: state => inHand(state, isLand) >= 2,
  eladamris_vineyard: state => state.o.hand.length > state.p.hand.length,
  manabond: state => inHand(state, isLand) >= 2 && inHand(state, c => !isLand(c)) <= 1,
  mirris_guile: true,
  natures_revolt: state => count(state, 'o', isLand) > count(state, 'p', isLand) && creatures(state, 'o').length >= creatures(state, 'p').length,
  recycle: state => state.o.hand.length <= 3 && state.o.life > 6,
  root_maze: state => count(state, 'p', isLand) <= 3 && count(state, 'o', isArt) <= count(state, 'p', isArt),
  song_of_serenity: state => powerOf(state, 'p', c => c.enchantments?.length) > powerOf(state, 'o', c => c.enchantments?.length),
  survival_of_the_fittest: state => [...state.o.hand, ...state.o.lib].filter(isCre).length >= 6,
  volraths_gardens: state => creatures(state, 'o').length >= 2,
  // Red cards of Tempest
  furnace_of_rath: state => state.o.life > totalPower(creatures(state, 'p'), state) * 2 && totalPower(creatures(state, 'o'), state) > totalPower(creatures(state, 'p'), state),
  hand_to_hand: state => !state.o.hand.some(isInst) && creatures(state, 'o').length > 0,
  heat_of_battle: state => creatures(state, 'o').length >= creatures(state, 'p').length,
  no_quarter: state => strong(state, 'o') > strong(state, 'p'),
  pandemonium: state => creatures(state, 'o').length >= creatures(state, 'p').length && [...state.o.hand, ...state.o.lib].filter(isCre).length >= 8,
  // Black cards of Tempest
  death_pits_of_rath: state => creatures(state, 'p').length > creatures(state, 'o').length,
  grave_pact: state => creatures(state, 'o').length > 0,
  mortuary: state => creatures(state, 'o').some(c => value(c, state) >= 130),
  recurring_nightmare: state => state.o.gy.some(isCre) && creatures(state, 'o').length > 0,
  sarcomancy: true,
  volraths_dungeon: state => state.o.hand.length >= 2,
  // Blue cards of Tempest
  equilibrium: state => [...state.o.hand, ...state.o.lib].filter(isCre).length >= 5,
  hesitation: state => inHand(state, c => !isLand(c)) <= 2, // It would counter the AI's own next spell too.
  intruder_alarm: state => strong(state, 'p') > strong(state, 'o'),
  legacys_allure: true,
  mana_breach: state => inHand(state, c => !isLand(c)) <= 2 && count(state, 'o', isLand) >= count(state, 'p', isLand),
  precognition: true,
  propaganda: true,
  // -- Tempest --
  ...Object.fromEntries([['pearl', 'W'], ['sapphire', 'U'], ['jet', 'B'], ['ruby', 'R'], ['emerald', 'G']].map(([gem, color]) => [`${gem}_medallion`, state => [...state.o.hand, ...state.o.lib].filter(c => hasColor(c, color)).length >= 4])),
  ...Object.fromEntries(['contemplation', 'convalescence', 'field_of_souls', 'megrim', 'onslaught', 'orims_prayer', 'thumbscrews'].map(id => [id, true])),
  ancient_runes: state => count(state, 'p', isArt) > count(state, 'o', isArt),
  bottomless_pit: state => state.p.hand.length > state.o.hand.length,
  chill: state => facing(state, 'R') && !facing({ p: state.o }, 'R'),
  circle_of_protection_shadow: state => creatures(state, 'p').some(c => hasKw(c, KEYWORDS.SHADOW.id, state)),
  dauthi_embrace: state => creatures(state, 'o').length > 0,
  phyrexian_splicer: state => creatures(state, 'o').length > 0 && creatures(state, 'p').some(c => flies(c, state) || hasKw(c, KEYWORDS.SHADOW.id, state)),
  choke: state => landsOf(state, 'p', 'Island') >= 2 && landsOf(state, 'p', 'Island') > landsOf(state, 'o', 'Island'),
  hannas_custody: state => count(state, 'o', isArt) >= 1 && count(state, 'o', isArt) >= count(state, 'p', isArt),
  havoc: state => facing(state, 'W'),
  insight: state => facing(state, 'G'),
  horn_of_greed: state => state.o.hand.length <= state.p.hand.length + 1,
  primal_rage: state => creatures(state, 'o').some(c => getPow(c, state) >= 3 && !hasKw(c, KEYWORDS.TRAMPLE.id, state)),
  spellshock: state => state.o.life > 8 && lifeLead(state) >= 0 && state.o.hand.length < state.p.hand.length,
  ...Object.fromEntries(['altar_of_dementia', 'goblin_bombardment', 'skyshaper', 'medicine_bag'].map(id => [id, state => state.o.bf.some(isCre)])),
  gerrards_battle_cry: state => creatures(state, 'o').length >= 2,
  tooth_and_claw: state => creatures(state, 'o').length >= 3,
  elven_palisade: state => landsOf(state, 'o', 'Forest') >= 3,
  tortured_existence: state => state.o.gy.some(isCre),
  ...Object.fromEntries(['null_brooch', 'amok', 'emmessi_tome', 'fools_tome', 'mind_over_matter', 'peace_of_mind', 'pegasus_refuge', 'seismic_assault', 'pursuit_of_knowledge', 'sacred_ground', 'safeguard', 'spirit_mirror'].map(id => [id, true])),
  high_ground: state => creatures(state, 'o').length >= 2,
  reconnaissance: state => creatures(state, 'o').length > 0,
  ...Object.fromEntries(['penance', 'hidden_retreat'].map(id => [id, state => facing(state, 'B') || facing(state, 'R')])),
  light_of_day: state => powerOf(state, 'p', c => hasColor(c, 'B')) > powerOf(state, 'o', c => hasColor(c, 'B')),
  rolling_stones: state => powerOf(state, 'o', walled(state)) > powerOf(state, 'p', walled(state)),
  // It keeps five lands, and stops whoever is behind from catching up.
  limited_resources: state => count(state, 'o', isLand) >= Math.min(5, count(state, 'p', isLand)),
  fevered_convulsions: state => sourcesOf('B', state) >= 2,
  puppet_strings: true,
  scalding_tongs: true,
  squees_toy: state => state.o.bf.some(isCre),
  storm_front: state => creatures(state, 'p').some(c => flies(c, state)),
  sword_of_the_chosen: state => creatures(state, 'o').some(isLegendary),
  treasure_trove: true,
  warmth: state => facing(state, 'R'),
  // -- The hard cards of Spectral Chaos --
  // Half a mana is worth nothing without another half.
  mox_diamond_spectral: state => count(state, 'o', c => c.halfMana) % 2 === 1 || state.o.hand.filter(c => c.halfMana).length > 1,
  // The player's hand has to wait for its first card, while the AI's is nearly empty.
  enqueue: state => state.p.hand.length >= 3 && state.o.hand.length <= 3,
  // A hand full of cards for a life that nothing threatens yet, or a last way out.
  elrics_oath: state => state.o.lib.length > state.o.life + 8 && state.o.life >= 7 && powerOf(state, 'p') <= 2 + count(state, 'o', isCre) && count(state, 'o', c => !c.isToken) >= 5,
  graveyard_waltz: state => count({ o: { bf: state.o.gy } }, 'o', c => isInst(c) || isSort(c)) > count({ p: { bf: state.p.gy } }, 'p', c => isInst(c) || isSort(c)),
  mirror: state => aurasWorn(state).reduce((sum, a) => sum + (a.host.controller === 'p' ? 1 : -1) * a.good, 0) >= 20,
  el_timtors_tiny_staff: state => aurasWorn(state).filter(a => a.by === 'p').length > aurasWorn(state).filter(a => a.by === 'o').length,
  moonstone: state => { const [own, foe] = ['o', 'p'].map(who => count(state, who, c => isArt(c) && (c.activated || c.activatedAbilities))); return own >= 2 && own > foe; },
  // -- Spectral Chaos: the cards that ask for a choice --
  paxins_gauntlets: state => creatures(state, 'o').length >= 2 && canWear(state),
  paxins_winged_boots: state => creatures(state, 'o').some(c => !flies(c, state) && getPow(c, state) >= 2 && !isOfType(c, 'Wall')),
  ...Object.fromEntries(['helm', 'armor', 'shield', 'sword'].map(piece => [`paxins_${piece}`, canWear])),
  empathy: state => state.o.life > 8 && (sourcesOf('W', state) >= 3 || lifeLead(state) >= 5),
  // Whoever has the tougher creatures strikes back harder.
  chain_reaction: state => state.p.bf.some(isCre) && Math.max(0, ...creatures(state, 'o').map(c => getTou(c, state))) >= Math.max(...creatures(state, 'p').map(c => getTou(c, state))),
  soulitude: state => count(state, 'p', isEnch) > count(state, 'o', isEnch) || (sourcesOf('G', state) > 0 && state.p.bf.some(isEnch)),
  lucky_number: true, // See chooseX.
  antiredundancy_coil: state => state.o.life > 8 && twinsOf(state, 'p').length > twinsOf(state, 'o').length,
  weakstone_spectral: state => powerOf(state, 'p') >= powerOf(state, 'o') + 3,
  hot_potato: state => state.o.life > 6,
  ruin: state => creatures(state, 'o').some(c => hasTapAbility(c) && getPow(c, state) <= 1),
  castle: state => creatures(state, 'o').length >= 2,
  fortified_area: state => count(state, 'o', c => c.subtype?.includes('Wall')) >= 1,
  orcish_oriflamme: state => creatures(state, 'o').length >= 2,
  greed: state => state.o.life >= 8,
  raging_river: state => creatures(state, 'o').length >= 2,
  howling_mine: state => state.o.hand.length <= state.p.hand.length + 1,
  ivory_tower: true,
  black_vise: state => state.p.hand.length >= 4 || state.turn <= 6,
  the_rack: true,
  dingus_egg: state => lifeLead(state) > -8,
  meekstone: state => strong(state, 'p') > strong(state, 'o'),
  smoke: state => creatures(state, 'p').length > creatures(state, 'o').length,
  mana_flare: state => state.o.hand.length >= Math.min(3, state.p.hand.length),
  manabarbs: state => lifeLead(state) >= 0 && state.o.life > 6,
  power_surge: state => lifeLead(state) >= 0 && state.o.life > 6,
  karma: state => landsOf(state, 'p', 'Swamp') > landsOf(state, 'o', 'Swamp'),
  lifetap: state => landsOf(state, 'p', 'Forest') >= 1,
  gloom: state => facing(state, 'W') && !facing({ p: state.o }, 'W'),
  conversion: state => landsOf(state, 'p', 'Mountain') >= 2 && landsOf(state, 'o', 'Mountain') === 0,
  energy_flux: state => count(state, 'p', isArt) > count(state, 'o', isArt),
  kismet: true,
  land_tax: true,
  library_of_leng: true,
  scroll_of_parchment: true,
  helm_of_disorder: true,
  helm_of_order: state => state.p.bf.some(isChaotic) || !inHand(state, isChaotic),
  order: state => state.p.bf.some(isChaotic),
  bad_karma: state => landsOf(state, 'p', 'Swamp') > landsOf(state, 'o', 'Swamp'),
  health: state => landsOf(state, 'o', 'Plains') >= 1,
  animate_walls: state => powerOf(state, 'o', walled(state)) > powerOf(state, 'p', walled(state)),
  // White is worth something to whoever is guarded from it, or whose creatures it slips past the player's protection.
  purification: state => state.p.bf.some(isCre) && (state.o.bf.some(c => c.damageShieldColors?.includes('W') || (isCre(c) && isProtectedFromSource(c, { color: 'W' }, state)))
    || creatures(state, 'o').some(c => !hasColor(c, 'W') && state.p.bf.some(b => isCre(b) && isProtectedFromSource(b, c, state)))),
  ...Object.fromEntries([['white', 'W'], ['blue', 'U'], ['black', 'B'], ['red', 'R'], ['green', 'G']].map(([name, color]) => [`${name}_damping_field`, state => facing(state, color) && state.o.life > 5])),
  mental_agility: state => state.o.hand.length <= state.p.hand.length + 2,
  // Everybody flies: good against what already did, because the AI's other creatures can block it then.
  updraft_spectral: state => powerOf(state, 'p', c => flies(c, state)) >= powerOf(state, 'o', c => flies(c, state)) + 2 && creatures(state, 'o').some(c => !flies(c, state)),
  // Twenty life for a card that is going to take them back, so only when there is no other way.
  illusions_of_grandeur_spectral: state => state.o.life <= 8,
  // Its own deck has to have small creatures left. In what order they come is none of its business.
  sultanic_ardor: state => inHand(state, isTiny) + state.o.lib.filter(isTiny).length >= 2,
  deadly_inflation: state => facing(state, 'G'),
  // It needs something to burn. See vileIncantation.
  vile_incantation: state => creatures(state, 'o').length >= 1,
  // It starts with -1/-1, so whoever has one toughness doesn't live to see the rest.
  lunacy: state => dyingOf(state, 1, 'o').length === 0 && (dyingOf(state, 1, 'p').length > 0 || colored(state, 'o', 'B') > colored(state, 'p', 'B')),
  white_doom: state => colored(state, 'p', 'W') > colored(state, 'o', 'W'),
  starvation: state => worthLost(state, c => isCre(c) && toughnessLeft(c, state) <= creatures(state, c.controller).length) >= 90,
  // Eleven cards for ten, with a library that can take it. It also wins against a small one.
  solar_flare: state => state.o.lib.length > 13 && (state.p.lib.length < 10 || (state.o.hand.length <= state.p.hand.length + 1 && state.o.lib.length >= 20)),
  // Good for whoever has the stronger creatures, because nobody can wait any more.
  frenzy: state => creatures(state, 'o').length > 0 && powerOf(state, 'o') >= powerOf(state, 'p') + 2,
  drought_spectral: state => landsOf(state, 'p', 'Island') >= 1,
  elvish_aura: state => facing(state, 'B') && creatures(state, 'o').some(c => !hasColor(c, 'B')),
  hanging_vines: state => powerOf(state, 'p', c => flies(c, state)) >= powerOf(state, 'o', c => flies(c, state)) + 2,
  incessant_tomtoms: state => facing(state, 'W') && colored(state, 'p', 'W') >= colored(state, 'o', 'W'),
  spirit_of_excalibur: state => creatures(state, 'o').filter(isKnight).length > creatures(state, 'p').filter(isKnight).length,
  homesickness: state => walkers(state, 'p') > walkers(state, 'o'),
  necropolis_of_azar: true,
  soul_net: true,
  island_sanctuary: state => state.o.life <= 6
    && totalPower(creatures(state, 'p').filter(c => !flies(c, state)), state) > totalPower(creatures(state, 'o'), state),
  // Nothing untaps anymore, so it is for whoever is ahead, with Islands left to keep it.
  stasis: state => evaluateBoard(state) > 60 && state.o.bf.filter(c => isLandOf(c, 'Island') && !c.tapped).length >= 4,
  living_lands: awakens('Forest'),
  kormus_bell: awakens('Swamp'),
  armageddon_clock: state => lifeLead(state) >= 2,
  // Swaps things at random, so it is for whoever has the worse ones.
  power_struggle: state => evaluateBoard(state) < -100,
  ...Object.fromEntries(['ivory_cup', 'crystal_rod', 'throne_of_bone', 'iron_star', 'wooden_sphere'].map(id => [id, true])),
  // Artifacts and enchantments with an ability that planAbility or planBoost uses.
  the_hive: true,
  aladdins_ring: true,
  aladdinss_ring: true,
  bottle_of_suleiman: state => state.o.life > 8,
  celestial_prism: true,
  conservator: true,
  helm_of_chatzuk: state => creatures(state, 'o').length >= 2,
  jade_monolith: state => state.o.life > 8 && creatures(state, 'o').some(c => value(c, state) >= WORTH_LIFE),
  // It pays only with lands that give more than one mana each.
  candelabra_of_tawnos: state => richLands(state).length >= 2,
  coral_helm: state => creatures(state, 'o').length >= 1,
  flying_carpet: state => creatures(state, 'o').length >= 1,
  tawnosss_wand: state => creatures(state, 'o').some(c => getPow(c, state) <= 2),
  tawnosss_weaponry: state => creatures(state, 'o').length >= 1,
  ...Object.fromEntries(['white', 'blue', 'black', 'red', 'green'].map(color => [`${color}_mana_battery`, true])),
  ...Object.fromEntries([['white', 'W'], ['blue', 'U'], ['black', 'B'], ['red', 'R'], ['green', 'G']]
    .map(([name, color]) => [`circle_of_protection_${name}`, state => facing(state, color) || state.o.hand.some(c => c.laceColor === color)])),
  crevasse: state => theirWalkers(state, 'MOUNTAINWALK'),
  deadfall: state => theirWalkers(state, 'FORESTWALK'),
  great_wall: state => theirWalkers(state, 'PLAINSWALK'),
  quagmire: state => theirWalkers(state, 'SWAMPWALK'),
  undertow: state => theirWalkers(state, 'ISLANDWALK'),
  presence_of_the_master: state => state.p.bf.some(isEnch) && inHand(state, isEnch) <= 1,
  // Whoever is ahead on the table needs no more spells.
  nether_void: state => evaluateBoard(state) > 60 && state.o.hand.length <= 3,
  in_the_eye_of_chaos: state => !inHand(state, isInst),
  concordant_crossroads: state => inHand(state, isCre) >= 2 || (inHand(state, isCre) >= 1 && evaluateBoard(state) > 0),
  gravity_sphere: state => powerOf(state, 'p', c => flies(c, state)) > powerOf(state, 'o', c => flies(c, state)),
  living_plane: state => count(state, 'o', isLand) >= 4 && count(state, 'o', isLand) >= count(state, 'p', isLand) + creatures(state, 'p').length,
  arboria: state => powerOf(state, 'p') > powerOf(state, 'o'),
  caverns_of_despair: state => creatures(state, 'p').length > Math.max(2, creatures(state, 'o').length),
  arena_of_the_ancients: state => legends(state, 'p') > legends(state, 'o'),
  cursed_rack: true,
  stone_calendar: state => inHand(state, c => !isLand(c)) >= 2,
  planar_gate: state => inHand(state, isCre) >= 1,
  mana_matrix: state => inHand(state, c => isInst(c) || isEnch(c)) >= 1,
  ankh_of_mishra: state => count(state, 'o', isLand) >= Math.min(4, count(state, 'p', isLand)) && lifeLead(state) > -5,
  underworld_dreams: true,
  dark_heart_of_the_wood: state => landsOf(state, 'o', 'Forest') >= 3,
  horror_of_horrors: state => landsOf(state, 'o', 'Swamp') >= 4 && creatures(state, 'o').some(c => hasColor(c, 'B')),
  ring_of_immortals: true,
  tormods_crypt: true,
  skull_of_orm: state => state.o.gy.some(isEnch),
  living_armor: state => creatures(state, 'o').some(c => c.cmc >= 2),
  standing_stones: true,
  tower_of_coireall: state => creatures(state, 'o').length > 0 && creatures(state, 'p').some(c => isOfType(c, 'Wall')),
  gaeas_touch: state => inHand(state, c => isLandOf(c, 'Forest')) >= 1,
  triassic_egg: true,
  runesword: state => creatures(state, 'o').length >= 1,
  // -- Cards of Spectral Chaos that change the rules for everybody --
  thought_stone: stone('U'),
  earth_stone: stone('R'),
  pure_stone: stone('W'),
  death_stone: stone('B'),
  life_stone: stone('G'),
  color_blindness: state => outOfColor(state).length > 0,
  punishment: state => { const colors = who => ['W', 'U', 'B', 'R', 'G'].filter(color => colored(state, who, color)).length; return colors('o') >= colors('p') && (colors('o') > colors('p') || lifeLead(state) >= 4); },
  manaddiction: true,
  // Both hands are full each turn, so it is for whoever has the longer library and the emptier hand.
  equilibrium_spectral: state => state.o.lib.length >= 20 && state.o.lib.length >= state.p.lib.length - 5 && state.o.hand.length <= state.p.hand.length + 1,
  mana_inversion: state => { const after = withCard('mana_inversion', state); return inColor(state, 'p') - inColor(after, 'p') > Math.max(0, inColor(state, 'o') - inColor(after, 'o')); },
  shift: betterWith('shift', 60),
  simplicity: betterWith('simplicity', 60),
  stream_of_consciousness: betterWith('stream_of_consciousness', 60),
  animate_lands: state => count(state, 'o', isLand) >= 4 && count(state, 'o', isLand) >= count(state, 'p', isLand) + creatures(state, 'p').length,
  // It comes for the AI's creatures too, so only with fewer to lose.
  acid_rain_spectral: state => worthLost(state, c => isCre(c) && toughnessLeft(c, state) <= 3) >= 60,
  // For whoever has the bigger creatures.
  ion_storm: state => {
    const strength = who => { const all = creatures(state, who); return all.length ? totalPower(all, state) / all.length : 0; };
    return strength('o') >= strength('p');
  },
  // -- Artifacts of Spectral Chaos --
  ...Object.fromEntries(['crystal_sceptre', 'iron_rose', 'ivory_chalice', 'crown_of_bone', 'ivy_sphere', 'soul_gate', 'rainbow_orb', 'mana_magnet', 'scroll_of_papyrus', 'lotus_petal',
    'annihilator_orb', 'the_hill', 'symbol_of_protection', 'symbol_of_pain'].map(id => [id, true])),
  // It lends three mana for four. See makeMana in planBoost.
  shylocks_mazer: state => count(state, 'o', isLand) >= 4,
  gymnasium: state => creatures(state, 'o').length >= 1,
  // Ten life for nothing, until something destroys it. Nobody destroys their own.
  holy_grail: false,
  mystical_runes: state => state.p.hand.length >= 5 && state.o.hand.length <= 5,
  wand_of_resurrection: state => count(state, 'o', isLand) >= 8,
  ring_of_unsummoning: state => cursed(state).length > 0,
  ring_of_undoing: state => cursed(state).length + state.p.bf.filter(c => ownsIt(c, 'o')).length > 0,
  jayellem_tome: state => state.o.hand.length <= state.p.hand.length + 1,
  time_bomb_spectral: state => powerOf(state, 'p') >= powerOf(state, 'o') || lifeLead(state) >= 5,
  symbol_of_power: state => worthLost(state, c => isCre(c) && toughnessLeft(c, state) <= 1) >= 40 || (creatures(state, 'o').length > creatures(state, 'p').length && creatures(state, 'o').every(c => toughnessLeft(c, state) > 1)),
  round_table: state => creatures(state, 'o').filter(isKnight).length > creatures(state, 'p').filter(isKnight).length,
  staff_of_odin: state => lifeLead(state) <= -5 && evaluateBoard(state) < -10,
  faded_circle_of_protection: state => state.p.bf.some(c => isColorless(c) && (isArt(c) || isCre(c))),
  circle_of_protection_artifacts: state => state.p.bf.some(isArt),
  // Petra Sphinx always names the right card then.
  field_of_dreams: state => inPlay(state, 'o', 'petra_sphinx') || state.o.hand.length <= 2,
  revelation: state => inPlay(state, 'o', 'nebuchadnezzar') || state.o.hand.length <= 2,
  lands_edge: state => inHand(state, isLand) >= 2,
  land_equilibrium: state => count(state, 'p', isLand) >= count(state, 'o', isLand),
  invoke_prejudice: state => ['W', 'U', 'B', 'R', 'G'].some(color => facing(state, color) && !creatures(state, 'o').some(c => hasColor(c, color))),
  chains_of_mephistopheles: state => !inHand(state, c => /^draw/.test(c.effect ?? '')),
  city_in_a_bottle: state => printedLead(state, 'arabianNights') >= 40,
  golgothian_sylex: state => printedLead(state, 'antiquities') >= 60,
  gauntlets_of_chaos: state => swapGain(state) >= 60,
  knowledge_vault: true,
  memory_crystal: state => state.o.hand.some(c => c.buyback?.mana),
  north_star: state => outOfColor(state).length > 0 && count(state, 'o', isLand) >= 6,
  pandoras_box: true,
  reflecting_mirror: true,
  sword_of_the_ages: state => creatures(state, 'o').length >= 2,
  chaos_orb: true,
  illusionary_mask: state => state.o.hand.some(c => hidesWell(c)),
  // Nobody wins, which only somebody who is about to lose would want.
  divine_intervention: state => lifeLead(state) <= -5 && evaluateBoard(state) < -10,
  wand_of_ith: true,
};
// A second one is worth the mana too.
const STACKS = new Set(['castle', 'orcish_oriflamme', 'howling_mine', 'black_vise', 'the_rack', 'dingus_egg', 'the_hive', 'aladdinss_ring',
  'tawnosss_weaponry', 'karma', 'underworld_dreams', 'ankh_of_mishra', 'triassic_egg', 'tormods_crypt', 'bottle_of_suleiman', 'white_mana_battery', 'blue_mana_battery', 'black_mana_battery', 'red_mana_battery', 'green_mana_battery']);

// What the player would lose more than the AI, if all permanents of a set were gone.
/** Illusionary Mask: a creature that has nothing to say until it fights, and is bigger than it looks. */
const hidesWell = c => isCre(c) && c.power >= 3 && c.toughness >= 2 && !/[.:]/.test(c.text ?? '');
const printedLead = (state, set) => worthLost(state, c => !c.isToken && PRINTED_IN[set].has(c.id));
/** Gauntlets of Chaos: the player's permanent that is worth the most more than what it can be had for. */
const bestSwap = state => bestBy(state.p.bf.map(c => ({ c, own: bestBy(swapsFor(state, c, 'o'), x => -worthOf(x, state)) })).filter(s => s.own),
  s => worthOf(s.c, state) - worthOf(s.own, state));
const swapGain = state => { const s = bestSwap(state); return s ? worthOf(s.c, state) - worthOf(s.own, state) : 0; };
// Cards that the AI has enough mana for, but not of the right colors.
const outOfColor = state => state.o.hand.filter(c => !isLand(c) && /[WUBRG]/.test(c.cost) && !/X/.test(c.cost)
  && !buildTapActions(state, applyCostTax(c.cost, c, state)).affordable && buildTapActions(state, String(c.cmc)).affordable);

/** Where to cast an artifact or enchantment that AI.js has no rule for. Null to keep it. */
export function permanentTargets(card, state) {
  if (OTHER_AURAS[card.id]) return OTHER_AURAS[card.id](card, state) || null;
  if (card.effect === 'enchantCreature') return /^Enchant (flying )?(creature|Wall)/im.test(card.text ?? '') ? creatureAura(card, state) : null;
  // Dance of Many and Oubliette aim at a creature as they enter.
  if (SPELLS[card.effect]) return spellTargets(card, state);
  const when = WHEN[card.id];
  if (!when || (!STACKS.has(card.id) && inPlay(state, 'o', card.id))) return null;
  return when === true || when(state) ? [] : null;
}

// --- TRICKS -------------------------------------------------------------------

/**
 * The best of the AI's creatures for a boost once blocks are final, or null: one that wins the duel, one whose
 * fight turns around, or an unblocked one if `hits` says that the extra damage is worth it.
 */
function trickTarget(card, state, buffOf, { hits = () => false, legal = () => true } = {}) {
  if (!blocksMade(state)) return null;
  const may = c => legal(c) && canTarget(c, card, state);
  if (state.active === 'o') {
    const through = unblocked(state);
    const power = totalPower(through, state);
    if (power >= state.p.life) return null;
    const extra = c => getPow(withBuff(c, buffOf(c)), state) - getPow(c, state);
    const best = bestBy(through.filter(may), extra);
    if (best && (power + extra(best) >= state.p.life || hits(extra(best)))) return [best.iid];
  }
  const gains = ownFights(state).filter(f => may(f.c)).map(({ c, foes, allies }) => ({
    iid: c.iid, gain: combatOutcome(withBuff(c, buffOf(c)), foes, allies, state) - combatOutcome(c, foes, allies, state),
  }));
  const best = bestBy(gains, g => g.gain);
  return best?.gain > 0 ? [best.iid] : null;
}

/** The AI's best attacker that the player can block now, and couldn't with this buff. */
function evasionTarget(card, state, buff, legal = () => true) {
  if (!beforeAttack(state)) return null;
  const tapsItself = isCre(card) && card.activated?.cost?.includes('T');
  const best = bestBy(attackers(state).filter(c => !(tapsItself && c.iid === card.iid) && legal(c) && canTarget(c, card, state)
    && blockable(c, state) && !blockable(withBuff(c, buff), state)), c => getPow(c, state));
  return best && (getPow(best, state) >= 2 || getPow(best, state) >= state.p.life) ? [best.iid] : null;
}

/** Tapping this clears the way for an attack, or keeps it out of the player's. */
function tapTarget(card, state, may = () => true) {
  const untapped = creatures(state, 'p').filter(c => !c.tapped && may(c) && canTarget(c, card, state));
  if (beforeAttack(state) && attackers(state).some(c => getPow(c, state) >= 2 && blockable(c, state))) {
    return first(bestBy(untapped, c => value(c, state)));
  }
  if (!theirPhase(state, PHASE.UPKEEP)) return null;
  return first(bestBy(untapped.filter(c => !c.summoningSick && getPow(c, state) >= 3), c => getPow(c, state)));
}

// What damage to every creature that `hits` finds, and to both players, is worth to the AI.
function sweepGain(state, damage, hits) {
  if (state.o.life <= damage) return -Infinity;
  if (state.p.life <= damage) return Infinity;
  if (state.o.life - damage < 5) return -Infinity;
  const lost = who => creatures(state, who).filter(c => hits(c) && toughnessLeft(c, state) <= damage).reduce((sum, c) => sum + value(c, state), 0);
  return lost('p') - lost('o');
}
const SWEEP = { earthquake: state => c => !flies(c, state), hurricane: state => c => flies(c, state), inferno6: () => () => true, shockWave: () => () => true };
const MIN_SWEEP_GAIN = 80;

const LANDWALKS = { PLAINSWALK: 'Plains', ISLANDWALK: 'Island', SWAMPWALK: 'Swamp', MOUNTAINWALK: 'Mountain', FORESTWALK: 'Forest' };
const walkOf = c => (c.keywords ?? []).find(kw => LANDWALKS[kw]);
const usefulWalk = state => Object.keys(LANDWALKS).find(kw => landsOf(state, 'p', LANDWALKS[kw]) > 0);

const theirColor = state => {
  const colors = ['W', 'U', 'B', 'R', 'G'];
  const n = color => colored(state, 'p', color) * 2 + state.p.bf.filter(c => isLand(c) && c.produces?.includes(color)).length;
  const best = bestBy(colors, n);
  return n(best) ? best : null;
};
// What Sleight of Mind is for: protection, or a Circle, against a color that the player doesn't play.
const misworded = (c, state) => (c.protection?.length || /^circle_of_protection/.test(c.id)) && colorWordsOf(c).length === 1
  && !facing(state, colorWordsOf(c)[0]) && theirColor(state);

/**
 * Transmute Artifact: which artifact to give up for which one from the library, or null if no trade is worth it.
 * `given` is the artifact that already went, and `cost` what else has to be paid.
 */
export function transmutePlan(state, given = null, cost = '') {
  const plans = [];
  for (const from of given ? [given] : state.o.bf.filter(isArt)) {
    const left = { ...state, o: { ...state.o, bf: state.o.bf.filter(c => c !== from) } };
    for (const to of state.o.lib.filter(isArt)) {
      const gain = worthOf(to, state) - worthOf(from, state);
      const more = Math.max(0, (to.cmc || 0) - (from.cmc || 0));
      if (gain >= 30 && buildTapActions(left, `${more || ''}${cost}`).affordable) plans.push({ from, to, gain });
    }
  }
  return bestBy(plans, p => p.gain) ?? null;
}

// Card scripts (data/cardScripts.js): what the AI does with one is read from its steps.
const SCRIPT_AIMS = { permanent: () => true, land: isLand, creature: isCre, artifact: isArt, enchantment: isEnch, flyer: (c, _, state) => isCre(c) && flies(c, state), legend: c => isCre(c) && isLegendary(c),
  grounded: (c, _, state) => isCre(c) && !flies(c, state), nonblack: c => isCre(c) && !hasColor(c, 'B'), foesNonblack: c => isCre(c) && c.controller === 'p' && !hasColor(c, 'B'), tappedCreature: c => isCre(c) && c.tapped,
  blocker: (c, _, state) => combats(state).some(f => f.blockers.some(b => b.iid === c.iid)), blockedCreature: (c, _, state) => blocked(state, c),
  thing: c => isArt(c) || isCre(c) || isLand(c), ownThing: c => c.controller === 'o' && (isArt(c) || isCre(c) || isLand(c)),
  attacker: (c, _, state) => combats(state).some(f => f.att.iid === c.iid), hurtCreature: c => isCre(c) && c.damage > 0,
  itsBlocker: (c, card, state) => combats(state).some(f => f.att.iid === card.iid && f.blockers.some(b => b.iid === c.iid)),
  nonbasicLand: c => isLand(c) && !c.subtype?.includes('Basic'),
  shadowed: (c, _, state) => isCre(c) && hasKw(c, KEYWORDS.SHADOW.id, state),
  inCombat: (c, _, state) => combats(state).some(f => f.att.iid === c.iid || f.blockers.some(b => b.iid === c.iid)),
  groundedAttacker: (c, _, state) => !flies(c, state) && combats(state).some(f => f.att.iid === c.iid),
  wall: c => isCre(c) && isOfType(c, 'Wall'),
  greenCreature: c => isCre(c) && hasColor(c, 'G'), whiteCreature: c => isCre(c) && hasColor(c, 'W'),
  artifactOrEnchantment: c => isArt(c) || isEnch(c), landOrNonblack: c => isLand(c) || (isCre(c) && !hasColor(c, 'B')),
  shadowAttacker: (c, _, state) => hasKw(c, KEYWORDS.SHADOW.id, state) && combats(state).some(f => f.att.iid === c.iid),
  firstStriker: (c, _, state) => isCre(c) && hasKw(c, KEYWORDS.FIRST_STRIKE.id, state), trampler: (c, _, state) => isCre(c) && hasKw(c, KEYWORDS.TRAMPLE.id, state),
  nonartifactNonblack: c => isCre(c) && !isArt(c) && !hasColor(c, 'B'), bigCreature: (c, _, state) => isCre(c) && getPow(c, state) >= 4,
  smallCreature: (c, _, state) => isCre(c) && getPow(c, state) <= 2,
  ownCreature: c => isCre(c) && c.controller === 'o', ownAttacker: c => isCre(c) && c.attacking && c.controller === 'o', reflection: c => isOfType(c, 'Reflection'), foesEnchantment: c => isEnch(c) && c.controller === 'p',
  artifactOrCreature: c => isArt(c) || isCre(c), nontokenCreature: c => isCre(c) && !c.isToken, allured: (c, card, state) => isCre(c) && getPow(c, state) <= (card.counters?.TREASURE ?? 0),
  bountied: c => isCre(c) && c.counters?.BOUNTY > 0, accompanied: (c, _, state) => isCre(c) && creatures(state, c.controller).length > 1,
  nontoken: c => !c.isToken,
  flyingAttacker: (c, _, state) => flies(c, state) && combats(state).some(f => f.att.iid === c.iid),
  fighter: (c, _, state) => combats(state).some(f => f.att.iid === c.iid || f.blockers.some(b => b.iid === c.iid)), foesCreature: c => isCre(c) && c.controller === 'p' };
const OWN_BURIED = { cheapBuriedCreature: c => isCre(c) && c.cmc <= 3, ownBuriedCard: () => true, ownBuriedCreature: isCre, ownBuriedArtifact: isArt, ownBuriedLand: isLand, ownBuriedInstant: isInst, ownBuriedSorcery: isSort };
const stepOf = (thing, op) => thing.steps.find(s => s.op === op);

// --- URZA'S BLOCK ---
// When the AI casts a spell of the block, and on what. Cards without a rule here go by the rules for every script.
const handColor = (state, color, card) => state.o.hand.filter(c => c.iid !== card.iid && !isLand(c) && hasColor(c, color)).length;
const theirSpell = state => { const t = top(state); return t?.caster === 'p' && !t.isAbility ? t : null; };
const untappedLands = (state, who) => state[who].bf.filter(c => isLand(c) && !c.tapped).length;
const cantPay = (state, n) => theirSpell(state) && n > 0 && untappedLands(state, 'p') + Object.values(state.p.mana).reduce((a, b) => a + b, 0) < n ? [theirSpell(state).id] : null;
const swampsOf = state => state.o.bf.filter(c => isLand(c) && (c.subtype ?? '').includes('Swamp')).length;
const burnFor = (card, state, n, players = true) => (n > 0 ? shoot(card, state, n, { players }) : null);
const shrinkFor = (card, state, n) => (n > 0 ? first(bestOf(creatures(state, 'p').filter(c => canTarget(c, card, state) && toughnessLeft(c, state) <= n), state)) : null);
const growFor = (card, state, n) => (n > 0 ? trickTarget(card, state, () => ({ power: n, toughness: n })) : null);
const purges = aim => (card, state) => (ownMain(state) || state.stack.length || spareMana(state) ? destroys(SCRIPT_AIMS[aim])(card, state)?.targets ?? null : null);
const SPENDS_FOR_MANA = new Set(['blood_vassal', 'skirge_familiar', 'phyrexian_tower']);
const theirsMinusOwn = (state, is) => count(state, 'p', is) - count(state, 'o', is);
// The white cards with a rule of their own.
const ownDoomed = (card, state) => creatures(state, 'o').filter(c => isDoomed(c, state) && canTarget(c, card, state));
/** A source of the player's that is about to hurt badly, for "a source of your choice": the ability is worth using. */
const heavyHit = state => incoming(state).some(h => h.damage >= 3) || total(incoming(state)) >= state.o.life;
// Untapped again after it has attacked, to block.
const untapsToBlock = (card, state) => (card.tapped && state.active === 'o' && state.phase === PHASE.MAIN_2 && quiet(state) ? {} : null);
const URZA_SPELLS = {
  // Green cards of Urza's block
  harmonic_convergence: (card, state) => (ownMain(state) && count(state, 'p', isEnch) > count(state, 'o', isEnch) ? [] : null),
  plow_under: (card, state) => {
    const lands = state.p.bf.filter(c => isLand(c) && canTarget(c, card, state));
    return ownMain(state) && lands.length >= 2 ? [...lands].sort((a, b) => a.tapped - b.tapped).slice(0, 2).map(c => c.iid) : null;
  },
  // Red cards of Urza's block
  falter: (card, state) => (beforeAttack(state) && attackers(state).length && creatures(state, 'p').some(c => !c.tapped && !flies(c, state)) ? [] : null),
  gamble: (card, state) => (ownMain(state) && state.o.hand.length <= 1 ? [] : null),
  goblin_offensive: (card, state, x) => (ownMain(state) && (x ?? 0) >= 3 ? [] : null),
  meltdown: (card, state, x) => {
    const lost = who => state[who].bf.filter(c => isArt(c) && (c.cmc ?? 0) <= (x ?? 0)).length;
    return ownMain(state) && lost('p') > lost('o') ? [] : null;
  },
  outmaneuver: (card, state, x) => {
    if (state.active !== 'o' || !blocksMade(state)) return null;
    const blocked = attackers(state).length ? [] : creatures(state, 'o').filter(c => c.attacking && Object.values(state.blockers ?? {}).includes(c.iid));
    return blocked.length && blocked.length <= (x ?? 1) && blocked.reduce((sum, c) => sum + getPow(c, state), 0) >= state.p.life ? blocked.map(c => c.iid) : null;
  },
  parch: (card, state) => {
    const blue = bestOf(creatures(state, 'p').filter(c => hasColor(c, 'U') && canTarget(c, card, state) && toughnessLeft(c, state) <= 4), state);
    return blue ? [blue.iid] : burnFor(card, state, 2);
  },
  trumpet_blast: (card, state) => (blocksMade(state) && state.active === 'o' && creatures(state, 'o').filter(c => c.attacking).length >= 2 ? [] : null),
  wake_of_destruction: (card, state) => (ownMain(state) && count(state, 'p', isLand) >= count(state, 'o', isLand) ? theirLand(card, state) : null),
  wildfire: (card, state) => (ownMain(state) && (theirsMinusOwn(state, isCre) >= 1 || theirsMinusOwn(state, isLand) >= 2) ? [] : null),
  fault_line: (card, state, x) => {
    const dies = who => creatures(state, who).filter(c => !flies(c, state) && toughnessLeft(c, state) <= (x ?? 0)).length;
    return ownMain(state) && (x ?? 0) > 0 && (x >= state.p.life ? state.o.life > x : state.o.life > x + 4 && dies('p') - dies('o') >= 2) ? [] : null;
  },
  // Black cards of Urza's block
  ostracize: (card, state) => (ownMain(state) && state.p.hand.length ? ['p'] : null),
  unnerve: (card, state) => (ownMain(state) && state.p.hand.length >= 2 ? [] : null),
  exhume: (card, state) => {
    const best = who => Math.max(0, ...state[who].gy.filter(isCre).map(c => c.cmc ?? 0));
    return ownMain(state) && best('o') > best('p') ? [] : null;
  },
  // Best with an empty hand of its own.
  ill_gotten_gains: (card, state) => (ownMain(state) && state.o.hand.length <= 2 && state.p.hand.length >= 2 ? [] : null),
  victimize: (card, state) => {
    const back = state.o.gy.filter(isCre).sort((a, b) => (b.cmc ?? 0) - (a.cmc ?? 0)).slice(0, 2);
    const fuel = weakest(state);
    return ownMain(state) && fuel && back.length === 2 && back[0].cmc + back[1].cmc > (fuel.cmc ?? 0) + 1 ? back.map(c => c.iid) : null;
  },
  bubbling_muck: (card, state) => {
    const lands = untappedLands(state, 'o');
    const swamps = count(state, 'o', c => isLandOf(c, 'Swamp') && !c.tapped);
    return ownMain(state) && state.o.hand.some(c => c.iid !== card.iid && !isLand(c) && c.cmc > lands - 1 && c.cmc <= lands - 1 + swamps) ? [] : null;
  },
  // Each side gives one up: worth it when the player's cheapest is worth more than the AI's.
  curfew: (card, state) => {
    const cheapest = who => Math.min(...creatures(state, who).map(c => value(c, state)));
    return ownMain(state) && creatures(state, 'p').length && (!creatures(state, 'o').length || cheapest('p') > cheapest('o')) ? [] : null;
  },
  exhaustion: (card, state) => (ownMain(state) && state.p.bf.filter(c => c.tapped && (isCre(c) || isLand(c))).length >= 2 ? ['p'] : null),
  fatigue: (card, state) => (ownMain(state) ? ['p'] : null),
  show_and_tell: (card, state) => (ownMain(state) && state.o.hand.some(c => c.iid !== card.iid && !isLand(c) && (c.cmc ?? 0) >= 4 && !buildTapActions(state, c.cost).affordable) ? [] : null),
  tinker: (card, state) => {
    const cheap = Math.min(...state.o.bf.filter(isArt).map(c => c.cmc ?? 0));
    return ownMain(state) && state.o.lib.some(c => isArt(c) && (c.cmc ?? 0) >= cheap + 2) ? [] : null;
  },
  tolarian_winds: (card, state) => (spareMana(state) && state.o.hand.filter(isLand).length >= 2 && count(state, 'o', isLand) >= 4 ? [] : null),
  // Their creatures out of the way before an attack.
  turnabout: (card, state) => (beforeAttack(state) && attackers(state).length && creatures(state, 'p').filter(c => !c.tapped).length >= 2 ? ['p'] : null),
  rescue: (card, state) => {
    const aimed = state.stack.length ? top(state) : null;
    const saved = state.o.bf.find(c => canTarget(c, card, state) && ((aimed?.caster === 'p' && aimed.targets?.includes(c.iid)) || (isCre(c) && isDoomed(c, state))));
    return saved ? [saved.iid] : null;
  },
  // Only Delusions of Mediocrity is worth giving away.
  donate: (card, state) => (ownMain(state) && inPlay(state, 'o', 'delusions_of_mediocrity') ? ['p'] : null),
  sunder: (card, state) => (ownMain(state) && theirsMinusOwn(state, isLand) >= 2 && creatures(state, 'o').length >= creatures(state, 'p').length ? [] : null),
  blessed_reversal: (card, state) => (state.active === 'p' && blocksMade(state) && state.attackers.length >= (state.o.life <= 8 ? 1 : 3) ? [] : null),
  // A creature that has attacked is untapped again, to block.
  burst_of_energy: (card, state) => (state.active === 'o' && state.phase === PHASE.MAIN_2 && quiet(state) ? first(bestOf(creatures(state, 'o').filter(c => c.tapped && canTarget(c, card, state)), state)) ?? null : null),
  catastrophe: (card, state) => (ownMain(state) && (theirsMinusOwn(state, isCre) >= 2 || theirsMinusOwn(state, isLand) >= 3) ? [] : null),
  // A creature does its entering once more.
  flicker: (card, state) => (ownMain(state) ? first(creatures(state, 'o').find(c => c.triggeredAbilities?.some(a => a.condition?.type === 'selfEnters') && canTarget(c, card, state))) ?? null : null),
  hope_and_glory: (card, state) => {
    const fighters = blocksMade(state) ? creatures(state, 'o').filter(c => canTarget(c, card, state) && combats(state).some(f => f.att.iid === c.iid || f.blockers.some(b => b.iid === c.iid))) : [];
    return fighters.length >= 2 && fighters.some(c => isDoomed(c, state) && toughnessLeft(c, state) + 1 > 0) ? [fighters[0].iid, fighters[1].iid] : null;
  },
  humble: (card, state) => {
    if (!blocksMade(state)) return null;
    const foes = creatures(state, 'p').filter(c => canTarget(c, card, state) && getPow(c, state) >= 3 && combats(state).some(f => f.att.iid === c.iid && f.blockers.length));
    return first(bestOf(foes, state)) ?? null;
  },
  path_of_peace: (card, state) => (ownMain(state) ? first(bestOf(creatures(state, 'p').filter(c => canTarget(c, card, state) && value(c, state) >= 60), state)) ?? null : null),
  planar_birth: (card, state) => {
    const basics = who => state[who].gy.filter(c => isLand(c) && c.subtype?.startsWith('Basic')).length;
    return ownMain(state) && basics('o') - basics('p') >= 2 ? [] : null;
  },
  redeem: (card, state) => {
    const saved = ownDoomed(card, state).slice(0, 2);
    return saved.length ? saved.map(c => c.iid) : null;
  },
  replenish: (card, state) => (ownMain(state) && state.o.gy.filter(isEnch).length ? [] : null),
  // Three blockers that weren't there.
  waylay: (card, state) => (state.active === 'p' && quiet(state) && state.phase === PHASE.COMBAT_AFTER_ATTACKERS && state.attackers.length ? [] : null),
  frantic_search: (card, state) => (ownMain(state) || spareMana(state) ? [] : null),
  rewind: (card, state) => (theirSpell(state) ? [theirSpell(state).id] : null),
  snap: purges('creature'),
  brand: (card, state) => (state.o.bf.concat(state.p.bf).some(c => c.owner === 'o' && c.controller === 'p') ? [] : null),
  clear: purges('enchantment'), scrap: purges('artifact'), lay_waste: (card, state) => (ownMain(state) ? theirLand(card, state) : null),
  expunge: purges('nonartifactNonblack'), swat: purges('smallCreature'), radiants_judgment: purges('bigCreature'),
  rescind: purges('creature'),
  hush: (card, state) => (ownMain(state) && theirsMinusOwn(state, isEnch) >= 1 ? [] : null),
  rebuild: (card, state) => (theirsMinusOwn(state, isArt) >= 2 ? [] : null),
  flame_jet: (card, state) => (ownMain(state) && (state.p.life <= 3 || spareMana(state) || state.o.hand.length >= 5) ? ['p'] : null),
  rejuvenate: (card, state) => (ownMain(state) && state.o.life <= 14 ? [] : null),
  rapid_decay: (card, state) => (state.p.gy.filter(isCre).length >= 2 && spareMana(state) ? ['p'] : null),
  repopulate: (card, state) => (state.o.gy.filter(isCre).length >= 4 && (spareMana(state) || state.o.lib.length <= 8) ? ['o'] : null),
  miscalculation: (card, state) => cantPay(state, 2),
  heat_ray: (card, state, x) => burnFor(card, state, x ?? 0),
  about_face: (card, state) => first(bestOf(creatures(state, 'p').filter(c => canTarget(c, card, state) && getPow(c, state) <= (c.damage ?? 0)), state)),
  acidic_soil: (card, state) => {
    const [theirs, ours] = [count(state, 'p', isLand), count(state, 'o', isLand)];
    return ownMain(state) && ((theirs >= state.p.life && ours < state.o.life) || theirs - ours >= 3) ? [] : null;
  },
  congregate: (card, state) => (state.o.life <= 12 && creatures(state, 'o').length + creatures(state, 'p').length >= 2 && (spareMana(state) || state.o.life <= 6) ? ['o'] : null),
  corrupt: (card, state) => (ownMain(state) ? burnFor(card, state, swampsOf(state)) : null),
  crop_rotation: (card, state) => (ownMain(state) && state.o.bf.some(c => isLand(c) && c.tapped) && state.o.lib.some(c => c.manaPer || c.activatedAbilities) && count(state, 'o', isLand) >= 3 ? [] : null),
  raze: (card, state) => (ownMain(state) && count(state, 'o', isLand) > count(state, 'p', isLand) && count(state, 'p', isLand) <= 4 ? theirLand(card, state) : null),
  reckless_abandon: (card, state) => {
    const fuel = weakest(state);
    const targets = fuel && burnFor(card, state, 4);
    return targets && (targets[0] === 'p' || value(creatures(state, 'p').find(c => c.iid === targets[0]), state) > value(fuel, state)) ? targets : null;
  },
  duress: (card, state) => (ownMain(state) && state.p.hand.length ? ['p'] : null),
  encroach: (card, state) => (ownMain(state) && state.p.hand.length >= 2 ? ['p'] : null),
  persecute: (card, state) => (ownMain(state) && state.p.hand.length >= 2 ? ['p'] : null),
  eradicate: purges('nonblack'), scour: purges('enchantment'), splinter: purges('artifact'), sowing_salt: purges('nonbasicLand'),
  quash: (card, state) => { const t = theirSpell(state); return t && (isInst(t.card) || isSort(t.card)) ? [t.id] : null; },
  scent_of_brine: (card, state) => cantPay(state, handColor(state, 'U', card)),
  scent_of_cinder: (card, state) => (ownMain(state) || spareMana(state) ? burnFor(card, state, handColor(state, 'R', card)) : null),
  scent_of_ivy: (card, state) => growFor(card, state, handColor(state, 'G', card)),
  scent_of_jasmine: (card, state) => (handColor(state, 'W', card) >= 2 && state.o.life <= 14 && (spareMana(state) || state.o.life <= 6) ? [] : null),
  scent_of_nightshade: (card, state) => shrinkFor(card, state, handColor(state, 'B', card)),
  rofelloss_gift: (card, state) => (ownMain(state) && state.o.gy.some(isEnch) && handColor(state, 'G', card) ? [] : null),
  landslide: (card, state) => (ownMain(state) && count(state, 'o', c => isLandOf(c, 'Mountain')) >= state.p.life ? ['p'] : null),
  last_ditch_effort: (card, state) => (creatures(state, 'o').length >= state.p.life ? ['p'] : null),
  reprocess: (card, state) => (ownMain(state) && count(state, 'o', isLand) >= 8 && state.o.hand.length <= 2 ? [] : null),
  gaeas_bounty: (card, state) => (ownMain(state) && state.o.lib.some(c => (c.subtype ?? '').includes('Forest')) ? [] : null),
  // Lands become mana for one big spell.
  rain_of_filth: (card, state) => {
    const lands = untappedLands(state, 'o');
    return ownMain(state) && state.o.hand.some(c => c.iid !== card.iid && !isLand(c) && c.cmc > lands && c.cmc <= 2 * lands - 1) ? [] : null;
  },
};

// Abilities of the block. A creature that can't be saved is what gets sacrificed.
const doomedFuel = (card, ability, state) => payersFor(card, ability, state, 'o').find(c => c.iid !== card.iid && isDoomed(c, state));
const withFuel = (targets, fuel) => (targets && fuel ? { targets, extra: { sacIid: fuel.iid }, urgent: true } : null);
// A land or a staff that attacks, if nothing untapped over there would kill it.
const comesAlive = (state, power, toughness) => beforeAttack(state) && !creatures(state, 'p').some(b => !b.tapped && getPow(b, state) >= toughness && getTou(b, state) > power);
const manLand = (power, toughness) => (card, state, ability) => (ability.id?.endsWith('_rise') ? (!isCre(card) && !card.tapped && comesAlive(state, power, toughness) ? {} : null) : undefined);
// The verse enchantments are sacrificed once they hold enough to be worth it, or when they are about to be lost.
const verses = card => card.counters?.VERSE ?? 0;
const ripe = (card, state, n) => verses(card) >= n || (verses(card) > 0 && isDoomed(card, state));
const theirCount = (state, is) => count(state, 'p', is);
const URZA_ABILITIES = {
  // Artifacts and lands of Urza's block
  barrins_codex: (card, state) => (spareMana(state) && (card.counters?.PAGE ?? 0) >= (isDoomed(card, state) ? 1 : 3) ? {} : null),
  brass_secretary: (card, state) => (isDoomed(card, state) || (spareMana(state) && state.o.hand.length === 0) ? {} : null),
  citanul_flute: () => null,
  // A permanent that is about to be lost anyway.
  claws_of_gix: (card, state, ability) => { const food = doomedFuel(card, ability, state); return food ? { extra: { sacIid: food.iid }, urgent: true } : null; },
  copper_gnomes: (card, state) => (spareMana(state) && state.o.hand.some(c => isArt(c) && (c.cmc ?? 0) >= 5) ? {} : null),
  crystal_chimes: (card, state) => (spareMana(state) && state.o.gy.filter(isEnch).length >= 2 ? {} : null),
  damping_engine: () => null,
  hopping_automaton: () => null,
  jhoiras_toolbox: () => null,
  metrognome: (card, state) => (spareMana(state) ? {} : null),
  mishras_helix: () => null,
  mobile_fort: () => null,
  phyrexian_colossus: (card, state) => (card.tapped && state.o.life >= 16 && ownMain(state) ? {} : null),
  phyrexian_processor: (card, state) => (spareMana(state) && (card.lifePaid ?? 0) > 0 ? {} : null),
  powder_keg: (card, state) => {
    const lost = who => state[who].bf.filter(c => (isArt(c) || isCre(c)) && (c.cmc ?? 0) === (card.counters?.FUSE ?? 0)).length;
    return lost('p') > lost('o') ? {} : null;
  },
  temporal_aperture: (card, state) => (ownMain(state) ? {} : null),
  thran_foundry: (card, state) => (state.o.lib.length <= 3 ? at(['o']) : null),
  voltaic_key: () => null,
  scrying_glass: (card, state) => (spareMana(state) && state.p.hand.length ? at(['p']) : null),
  whetstone: (card, state) => (spareMana(state) && state.p.lib.length < state.o.lib.length ? {} : null),
  karn_silver_golem: () => null,
  lotus_blossom: () => null,
  // Green cards of Urza's block
  argothian_elder: () => null,
  elvish_piper: (card, state) => (spareMana(state) && state.o.hand.some(c => isCre(c) && (c.cmc ?? 0) >= 4) ? {} : null),
  marker_beetles: (card, state) => (isDoomed(card, state) ? { urgent: true } : null),
  yavimaya_elder: (card, state) => (isDoomed(card, state) ? { urgent: true } : null),
  // Red cards of Urza's block
  goblin_festival: (card, state) => (spareMana(state) && state.p.life <= 3 ? at(['p']) : null),
  goblin_welder: () => null,
  molten_hydra: (card, state, ability) => {
    const counters = card.counters?.P1P1 ?? 0;
    if (ability.id?.endsWith('_burst')) return counters >= state.p.life || (counters && isDoomed(card, state)) ? at(burnFor(card, state, counters)) : null;
    return spareMana(state) ? {} : null;
  },
  pyromancy: (card, state) => (spareMana(state) && state.o.hand.length >= 3 ? at(['p']) : null),
  sneak_attack: (card, state) => (beforeAttack(state) && state.o.hand.some(c => isCre(c) && (c.power ?? 0) >= 4) ? {} : null),
  // The flip can cost the creature, so it is only for one that dies anyway.
  viashino_sandswimmer: (card, state) => (isDoomed(card, state) ? { urgent: true } : null),
  // Black cards of Urza's block
  apprentice_necromancer: (card, state) => {
    const back = bestBy(state.o.gy.filter(isCre), c => c.cmc ?? 0);
    return beforeAttack(state) && back && (back.power ?? 0) >= 3 ? at([back.iid]) : null;
  },
  carrion_beetles: (card, state) => (spareMana(state) && state.p.gy.some(isCre) ? at(['p']) : null),
  mana_leech: (card, state) => (theirPhase(state, PHASE.UPKEEP) ? at(first(state.p.bf.find(c => isLand(c) && !c.tapped && canTarget(c, card, state)))) : null),
  plague_dogs: (card, state) => (isDoomed(card, state) ? { urgent: true } : null),
  phyrexian_reclamation: (card, state) => {
    const back = bestBy(state.o.gy.filter(isCre), c => c.cmc ?? 0);
    return spareMana(state) && back && state.o.life > 8 ? at([back.iid]) : null;
  },
  no_rest_for_the_wicked: (card, state) => (spareMana(state) && state.o.gy.some(c => state.turnState.fell?.includes(c.iid)) ? {} : null),
  // Using it would give the player a 4/4.
  witch_engine: () => null,
  attunement: (card, state) => (spareMana(state) && state.o.hand.length <= 4 && state.o.lib.length > 12 ? {} : null),
  anthroplasm: (card, state, ability) => {
    if (!spareMana(state)) return null;
    for (let x = 12; x > (card.counters?.P1P1 ?? 0); x--) if (use(card, ability, state, { xVal: x }) !== null) return { xVal: x };
    return null;
  },
  barrin_master_wizard: (card, state, ability) => {
    const lands = payersFor(card, ability, state, 'o').filter(isLand);
    const prey = bestOf(creatures(state, 'p').filter(c => canTarget(c, card, state) && value(c, state) >= 100), state);
    return (ownMain(state) || spareMana(state)) && prey && count(state, 'o', isLand) >= 6 && lands.length ? { targets: [prey.iid], extra: { sacIid: lands[0].iid } } : null;
  },
  blizzard_elemental: (card, state) => untapsToBlock(card, state),
  vigilant_drake: (card, state) => untapsToBlock(card, state),
  fleeting_image: (card, state) => (isDoomed(card, state) ? { urgent: true } : null),
  wizard_mentor: (card, state) => {
    const saved = bestOf(ownDoomed(card, state).filter(c => c.iid !== card.iid), state);
    return saved ? { targets: [saved.iid], urgent: true } : null;
  },
  king_crab: (card, state) => (spareMana(state) ? at(first(bestOf(creatures(state, 'p').filter(c => hasColor(c, 'G') && canTarget(c, card, state)), state))) : null),
  temporal_adept: (card, state) => (spareMana(state) ? at(first(bestOf(creatures(state, 'p').filter(c => canTarget(c, card, state)), state))) : null),
  douse: (card, state) => { const spell = theirSpell(state); return spell && hasColor(spell.card, 'R') ? { targets: [spell.id], urgent: true } : null; },
  // The Aura sent home with their creature, or saved with the AI's own.
  disappear: (card, state) => {
    const host = [...state.p.bf, ...state.o.bf].find(c => c.enchantments?.some(e => e.iid === card.iid));
    if (!host) return null;
    if (host.controller === 'o') return isDoomed(host, state) ? { urgent: true } : null;
    return spareMana(state) || isDoomed(host, state) ? {} : null;
  },
  mental_discipline: (card, state, ability) => {
    const land = payersFor(card, ability, state, 'o').find(isLand);
    return spareMana(state) && land && count(state, 'o', isLand) >= 5 ? { extra: { sacIid: land.iid } } : null;
  },
  // Their best blocker before an attack, or their best attacker before it attacks.
  opposition: (card, state, ability) => {
    const fuel = payersFor(card, ability, state, 'o').sort((a, b) => value(a, state) - value(b, state))[0];
    const prey = (beforeAttack(state) || theirPhase(state, PHASE.MAIN_1)) && bestOf(creatures(state, 'p').filter(c => !c.tapped && canTarget(c, card, state)), state);
    return fuel && prey ? { targets: [prey.iid], extra: { sacIid: fuel.iid } } : null;
  },
  // Flying, first strike or trample, taken away when it decides the fight.
  walking_sponge: (card, state, ability) => {
    const keyword = stepOf(ability, 'loseKeyword').keyword;
    const inTheWay = keyword === 'FLYING' ? theirPhase(state, PHASE.COMBAT_AFTER_ATTACKERS) : blocksMade(state);
    const prey = inTheWay && bestOf(creatures(state, 'p').filter(c => hasKw(c, keyword, state) && (c.attacking || c.blocking != null) && canTarget(c, card, state)), state);
    return prey ? { targets: [prey.iid], urgent: true } : null;
  },
  morphling: (card, state, ability) => (stepOf(ability, 'untap') ? untapsToBlock(card, state) : undefined),
  martyrs_cause: (card, state, ability) => {
    const fuel = payersFor(card, ability, state, 'o').find(c => isDoomed(c, state));
    return fuel && heavyHit(state) ? { extra: { sacIid: fuel.iid }, urgent: true } : null;
  },
  sanctum_guardian: (card, state) => (heavyHit(state) || isDoomed(card, state) && incoming(state).length ? { urgent: true } : null),
  faith_healer: (card, state, ability) => {
    const fuel = payersFor(card, ability, state, 'o').find(c => isDoomed(c, state));
    return fuel ? { extra: { sacIid: fuel.iid }, urgent: true } : null;
  },
  field_surgeon: (card, state, ability) => {
    const saved = bestOf(savedByOne(state).filter(c => canTarget(c, card, state)), state);
    const fuel = saved && payersFor(card, ability, state, 'o')[0];
    return fuel ? { targets: [saved.iid], extra: { sacIid: fuel.iid }, urgent: true } : null;
  },
  soul_sculptor: (card, state) => (ownMain(state) ? at(first(bestOf(creatures(state, 'p').filter(c => canTarget(c, card, state) && value(c, state) >= 60), state))) : null),
  tragic_poet: (card, state) => (state.o.gy.some(isEnch) && (spareMana(state) || isDoomed(card, state)) ? at(first(state.o.gy.find(isEnch))) : null),
  discordant_dirge: (card, state) => (ownMain(state) && state.p.hand.length > 0 && ripe(card, state, Math.min(3, state.p.hand.length)) ? {} : null),
  lilting_refrain: (card, state) => at(cantPay(state, verses(card))),
  midsummer_revel: (card, state) => ((spareMana(state) && verses(card) >= 2) || (verses(card) > 0 && isDoomed(card, state)) ? {} : null),
  recantation: (card, state) => ((ownMain(state) || spareMana(state)) && theirCount(state, c => !isLand(c)) > 0 && ripe(card, state, 3) ? {} : null),
  rumbling_crescendo: (card, state) => (ownMain(state) && theirCount(state, isLand) > 0 && ripe(card, state, 3) ? {} : null),
  serras_hymn: (card, state) => (blocksMade(state) && ripe(card, state, 3) && state.blockers && Object.keys(state.blockers).length ? {} : null),
  serras_liturgy: (card, state) => ((ownMain(state) || spareMana(state)) && ripe(card, state, 1) && theirCount(state, c => isArt(c) || isEnch(c)) >= Math.min(2, verses(card)) ? {} : null),
  torch_song: (card, state) => (verses(card) >= state.p.life || ripe(card, state, 3) ? at(burnFor(card, state, verses(card))) : null),
  vile_requiem: (card, state) => (ownMain(state) && ripe(card, state, 2) && creatures(state, 'p').filter(c => !hasColor(c, 'B')).length >= Math.min(2, verses(card)) ? {} : null),
  war_dance: (card, state) => {
    const free = blocksMade(state) && state.active === 'o' && attackers(state).find(c => !Object.values(state.blockers ?? {}).includes(c.iid) && (verses(card) >= 3 || getPow(c, state) + verses(card) >= state.p.life));
    return free && verses(card) > 0 && canTarget(free, card, state) ? at([free.iid]) : null;
  },
  opal_acrolith: (card, state) => (isCre(card) && isDoomed(card, state) ? {} : null),
  palinchron: (card, state) => (isDoomed(card, state) ? {} : null),
  extruder: (card, state, ability) => {
    const fuel = payersFor(card, ability, state, 'o').find(c => c.iid !== card.iid && isDoomed(c, state));
    const best = fuel && bestOf(creatures(state, 'o').filter(c => c.iid !== fuel.iid), state);
    return best ? withFuel([best.iid], fuel) : null;
  },
  thran_weaponry: (card, state) => (ownMain(state) && creatures(state, 'o').length >= creatures(state, 'p').length + 2 ? {} : null),
  faerie_conclave: manLand(2, 1), forbidding_watchtower: manLand(1, 5), ghitu_encampment: manLand(2, 1), treetop_village: manLand(3, 3), spawning_pool: manLand(1, 1),
  chimeric_staff: (card, state) => {
    const x = untappedLands(state, 'o');
    return !isCre(card) && x >= 3 && comesAlive(state, x, x) ? { xVal: x } : null;
  },
  lurking_evil: (card, state) => (ownMain(state) && !isCre(card) && state.o.life >= 10 && !creatures(state, 'p').some(c => flies(c, state)) ? {} : null),
  braidwood_sextant: (card, state) => ((spareMana(state) || ownMain(state)) && state.o.lib.some(c => isLand(c) && c.subtype?.startsWith('Basic')) ? {} : null),
  brine_seer: (card, state) => at(cantPay(state, handColor(state, 'U', card))),
  cinder_seer: (card, state) => at(burnFor(card, state, handColor(state, 'R', card))),
  ivy_seer: (card, state) => at(growFor(card, state, handColor(state, 'G', card))),
  nightshade_seer: (card, state) => at(shrinkFor(card, state, handColor(state, 'B', card))),
  jasmine_seer: (card, state) => (handColor(state, 'W', card) && spareMana(state) ? {} : null),
  bloodshot_cyclops: (card, state, ability) => {
    const food = bestBy(payersFor(card, ability, state, 'o').filter(c => c.iid !== card.iid), c => getPow(c, state) - (isDoomed(c, state) ? 0 : value(c, state) / 100));
    const targets = food && burnFor(card, state, getPow(food, state));
    if (!targets) return null;
    const prey = creatures(state, 'p').find(c => c.iid === targets[0]);
    return !prey || isDoomed(food, state) || value(prey, state) > value(food, state) ? { targets, extra: { sacIid: food.iid } } : null;
  },
  greater_good: (card, state, ability) => {
    const food = doomedFuel(card, ability, state);
    return food && getPow(food, state) >= 2 ? { extra: { sacIid: food.iid }, urgent: true } : null;
  },
  phyrexian_broodlings: (card, state, ability) => { const food = doomedFuel(card, ability, state); return food ? { extra: { sacIid: food.iid }, urgent: true } : null; },
  phyrexian_plaguelord: (card, state, ability) => {
    const big = !ability.price;
    const targets = shrinkFor(card, state, big ? 4 : 1);
    if (!big) return withFuel(targets, doomedFuel(card, ability, state));
    return targets && (isDoomed(card, state) || value(creatures(state, 'p').find(c => c.iid === targets[0]), state) > value(card, state)) ? { targets } : null;
  },
};

/** Where to cast a scripted spell, null to keep it. A creature is always worth casting. */
function scriptSpell(card, state, x) {
  const artifact = artifactSpell(card, state);
  if (artifact !== undefined) return artifact;
  if (isCre(card)) return [];
  if (URZA_SPELLS[card.id]) return URZA_SPELLS[card.id](card, state, x) ?? null;
  const green = greenSpell(card, state);
  if (green !== undefined) return green;
  const white = whiteSpell(card, state, x);
  if (white !== undefined) return white;
  const blue = blueSpell(card, state, x);
  if (blue !== undefined) return blue;
  const black = blackSpell(card, state, x);
  if (black !== undefined) return black;
  const red = redSpell(card, state, x);
  if (red !== undefined) return red;
  // Reality Anchor: on an attacker that the AI could stop without shadow. It draws a card, so it is never wasted.
  if (stepOf(card, 'loseKeyword')) return groundWalker(card, state, [stepOf(card, 'loseKeyword').keyword]) ?? (spareMana(state) ? first(bestOf(creatures(state, 'p').filter(c => canTarget(c, card, state)), state)) : null) ?? null;
  if (card.additionalCost?.type === 'payLifeX') return hatred(card, state)?.targets ?? null;
  if (stepOf(card, 'grantKeyword')?.to?.whose === 'caster') return rally(card, state);
  if (LATER.some(op => stepOf(card, op))) return laterSpell(card, state);
  if (card.additionalCost || card.steps.some(s => OUTCOMES.includes(s.op) || s.to === 'caster' || s.to?.whose || s.to?.nonbasic || s.to?.bare || typeof s.amount === 'object' || COUNTED.includes(s.amount) || (s.op === 'pump' && s.to?.each))) return scriptPlan(card, state)?.targets ?? null;
  const damage = stepOf(card, 'damage');
  if (damage?.to?.each) {
    const { each, keyword } = damage.to;
    return each === 'creature' && sweepGain(state, damage.amount, c => !keyword || hasKw(c, keyword, state)) >= MIN_SWEEP_GAIN ? [] : null;
  }
  const swept = stepOf(card, 'destroy')?.to;
  if (swept?.each) {
    const lost = who => state[who].bf.filter(c => SCRIPT_AIMS[swept.each](c, card, state) && (!swept.color || hasColor(c, swept.color)) && (!swept.keyword || hasKw(c, swept.keyword, state))).reduce((sum, c) => sum + worthOf(c, state), 0);
    return lost('p') - lost('o') >= MIN_SWEEP_GAIN ? [] : null;
  }
  if (card.aim === 'player') {
    // Life is for a life total that needs it. Cards and turns are always welcome.
    const life = stepOf(card, 'gainLife');
    return life && state.o.life > 14 - (total(incoming(state)) > 0 ? 0 : 4) ? null : ['o'];
  }
  if (card.aim === 'land') {
    const land = selectLandToDestroy(state);
    return land ? [land.iid] : null;
  }
  // Disturbed Burial
  if (stepOf(card, 'regrow') && OWN_BURIED[card.aim]) return first(bestBy(state.o.gy.filter(OWN_BURIED[card.aim]), c => keepWorth(c, state) + (isCre(c) ? presence(c, state) / 100 : 0))) ?? null;
  if (card.aim) {
    if (damage) return shoot(card, state, damage.amount, { players: card.aim === 'any' });
    // Anoint
    const saved = stepOf(card, 'prevent') && dying(state).filter(d => d.missing <= stepOf(card, 'prevent').amount && canTarget(d.c, card, state));
    if (saved) return first(bestOf(saved.map(d => d.c), state)) ?? null;
    const buff = scriptBuff(card);
    // Seething Anger: on an attacker that nobody can block. Angelic Blessing can make it one.
    if (buff && isSort(card)) return evasionTarget(card, state, buff) ?? (beforeAttack(state) ? first(bestBy(attackers(state).filter(c => !blockable(c, state) && canTarget(c, card, state)), c => getPow(c, state))) : null) ?? null;
    if (buff) {
      // It gets a creature past the blockers or wins a fight. One that draws a card is never wasted at the end of the player's turn.
      const best = evasionTarget(card, state, buff) ?? trickTarget(card, state, () => buff);
      return best ?? (stepOf(card, 'draw') && spareMana(state) ? first(bestBy(creatures(state, 'o').filter(c => canTarget(c, card, state)), c => value(c, state))) : null) ?? null;
    }
    return destroys(SCRIPT_AIMS[card.aim])(card, state)?.targets ?? null;
  }
  // Whispers of the Muse and Reaping the Rewards: with mana to spare. Whispers waits for its buyback, if that isn't far off.
  if (card.buyback && isInst(card)) {
    const nearly = stepOf(card, 'draw') && count(state, 'o', isLand) >= 4 && !buildTapActions(state, applyCostTax(withBuyback(card, state), card, state)).affordable;
    return spareMana(state) && !nearly ? [] : null;
  }
  return [];
}

/** Buyback: the land or the cards that the AI gives up for it, none if it costs only mana or life, or null if it isn't worth that. */
export function buybackFuel(card, state) {
  const { life = 0, random = 0, land = 0, cards = 0 } = card.buyback;
  if (life && state.o.life - life < 8) return null;
  const least = (list, loss, n) => list.sort((a, b) => loss(a) - loss(b)).slice(0, n);
  if (land) {
    const lands = state.o.bf.filter(isLand);
    // Constant Mists keeps the AI alive. The others need lands to spare.
    return lands.length > (card.effect === 'fog' ? 1 : 4) ? least(lands, c => landColors(c, state).length - (c.tapped ? 1 : 0), 1).map(c => c.iid) : null;
  }
  const others = state.o.hand.filter(c => c.iid !== card.iid);
  if (others.length < random + cards) return null;
  const lost = least([...others], c => LESSER.hand(c, state), cards);
  return lost.reduce((sum, c) => sum + LESSER.hand(c, state), 0) <= 90 ? lost.map(c => c.iid) : null;
}

/** Hatred: once an attacker is unblocked, exactly as much life as wins the duel. Null if that isn't there. */
function hatred(card, state) {
  if (!blocksMade(state) || state.active !== 'o') return null;
  const through = unblocked(state).filter(c => canTarget(c, card, state));
  const xVal = Math.max(1, state.p.life - totalPower(unblocked(state), state));
  return through.length && xVal < state.o.life && state.p.life > totalPower(unblocked(state), state) ? { targets: [through[0].iid], xVal } : null;
}

/** A keyword for all of the AI's creatures. Its worth shows only in the attack, or the blocks, that come after it. */
function rally(card, state) {
  // Skyshaper: enough of them get past everybody who can block.
  if (stepOf(card, 'grantKeyword').keyword === KEYWORDS.FLYING.id) {
    const winged = attackers(state).filter(c => !blockable(withBuff(c, { keywords: [KEYWORDS.FLYING.id] }), state));
    return beforeAttack(state) && totalPower(winged, state) >= state.p.life ? [] : null;
  }
  const { power = 0 } = stepOf(card, 'pump') ?? {};
  const { keyword } = stepOf(card, 'grantKeyword');
  // Overrun: enough damage tramples over everybody who can block.
  if (keyword === KEYWORDS.TRAMPLE.id) {
    const sent = attackers(state);
    const stopped = creatures(state, 'p').filter(c => !c.tapped).reduce((sum, c) => sum + toughnessLeft(c, state), 0);
    return beforeAttack(state) && sent.length && totalPower(sent, state) + power * sent.length - stopped >= state.p.life ? [] : null;
  }
  // Crossbow Ambush: one of the player's attackers flies, and somebody could kill it.
  if (state.active !== 'p' || !quiet(state) || state.phase !== PHASE.COMBAT_AFTER_ATTACKERS) return null;
  const shot = combats(state).some(({ att }) => creatures(state, 'o').some(b => !b.tapped && getPow(b, state) >= toughnessLeft(att, state)
    && !canBlockDuel(b, att, state.o.bf, state) && canBlockDuel(withBuff(b, { keywords: [keyword] }), att, state.o.bf, state)));
  return shot ? [] : null;
}

// Steps whose worth shows on the table as soon as they have resolved. See scriptPlan.
const OUTCOMES = ['bounce', 'toLibraryTop', 'reanimate', 'loseLife', 'strikeItself'];
const COUNTED = ['sacrificedPower', 'sacrificedToughness', 'targetHand', 'targetValue'];
const MIN_SCRIPT_GAIN = 20;

/** What a scripted spell may be aimed at, as lists of targets. The best two or three go together. */
function scriptAims(card, state) {
  if (!card.aim) return [[]];
  if (OWN_BURIED[card.aim]) return state.o.gy.filter(OWN_BURIED[card.aim]).map(c => [c.iid]);
  if (card.aim === 'buriedCreature') return [...state.o.gy, ...state.p.gy].filter(isCre).map(c => [c.iid]);
  const players = card.aim === 'player' || card.aim === 'any' ? [['p']] : [];
  if (card.aim === 'player' || card.aim === 'opponent') return [['p']];
  const is = card.aim === 'any' ? isCre : SCRIPT_AIMS[card.aim];
  const prey = [...state.p.bf, ...state.o.bf].filter(c => is(c, card, state) && canTarget(c, card, state));
  if (!card.moreTargets) return [...players, ...prey.map(c => [c.iid])];
  const best = prey.filter(c => c.controller === 'p').sort((a, b) => worthOf(b, state) - worthOf(a, state)).slice(0, card.moreTargets);
  return best.length === card.moreTargets || (best.length && !card.exactTargets) ? [best.map(c => c.iid)] : [];
}

/** Tries out the spell with each target and each sacrifice, on the stack and the fight as they are: the best { targets, fuel, gain }, or null. */
function scriptPlan(card, state) {
  if (!(isInst(card) ? ownMain(state) || blocksMade(state) || spareMana(state) || state.stack.length : ownMain(state))) return null;
  const now = standing(played(state));
  const kind = card.additionalCost?.type;
  const fuels = kind === 'sacrificeCreature' ? creatures(state, 'o') : kind === 'sacrificeArtifact' ? state.o.bf.filter(isArt) : kind === 'discardRandom' ? state.o.hand.filter(c => c.iid !== card.iid).slice(0, 1) : [null];
  const plans = fuels.flatMap(fuel => scriptAims(card, state).filter(targets => !fuel || !targets.includes(fuel.iid)).map(targets => {
    const without = list => list.filter(c => c.iid !== card.iid && c.iid !== fuel?.iid);
    const item = { id: 'plan', card, caster: 'o', targets, xVal: 0, ...(fuel && { additionalCostPaid: { type: kind, card: fuel } }) };
    const cast = { ...state, stack: [...state.stack, item], o: { ...state.o, hand: without(state.o.hand), bf: without(state.o.bf) } };
    return { targets, fuel, gain: standing(played(cast)) - now };
  }));
  const best = bestBy(plans, p => p.gain);
  return best?.gain >= (card.buyback ? 1 : MIN_SCRIPT_GAIN) ? best : null;
}

// These pay off later, or ask somebody something first, so scriptPlan can't see what they are worth.
const LATER = ['animate', 'cantAttack', 'mustAttack', 'dance', 'sacrifice', 'searchLand', 'cantBlock', 'loot', 'tap', 'tapOrUntap', 'toLibraryTop', 'discard'];
function laterSpell(card, state) {
  const has = op => stepOf(card, op);
  // One that draws a card is never wasted at the end of the player's turn.
  const cantrip = prey => (has('draw') && spareMana(state) ? first(prey) : null);
  if (has('cantAttack')) return theirPhase(state, PHASE.UPKEEP) ? first(bestBy(creatures(state, 'p').filter(c => !c.tapped && !isIdle(c) && canTarget(c, card, state) && getPow(c, state) >= 3), c => getPow(c, state))) : null;
  // Imps' Taunt: on one that would run into a blocker and die, and take nobody with it.
  if (has('mustAttack')) {
    const runsInto = c => creatures(state, 'o').some(b => !b.tapped && canBlockDuel(b, c, state.o.bf, state) && getPow(b, state) >= toughnessLeft(c, state) && getPow(c, state) < toughnessLeft(b, state));
    return theirPhase(state, PHASE.UPKEEP) ? first(bestOf(creatures(state, 'p').filter(c => !c.tapped && !isIdle(c) && !hasKw(c, KEYWORDS.DEFENDER.id, state) && canTarget(c, card, state) && runsInto(c)), state)) : null;
  }
  // Corpse Dance: a creature for one attack.
  if (has('dance')) {
    const risen = state.o.gy.findLast(isCre);
    return risen && beforeAttack(state) && presence(risen, state) >= 100 && getPow(risen, state) >= 2 ? [] : null;
  }
  // Verdant Touch: a land to spare.
  if (has('animate')) return ownMain(state) && count(state, 'o', isLand) >= 5 ? first(state.o.bf.filter(c => isLand(c) && !isCre(c) && canTarget(c, card, state)).sort((a, b) => landColors(a, state).length - landColors(b, state).length)[0]) : null;
  if (has('sacrifice')) {
    const least = bestBy(creatures(state, 'p'), c => -value(c, state));
    return least && value(least, state) >= 45 ? ['p'] : null;
  }
  if (has('searchLand')) return ownMain(state) && state.o.lib.some(c => isLand(c) && c.subtype?.startsWith('Basic')) && (!card.additionalCost || count(state, 'o', isLand) >= 3) ? [] : null;
  if (has('discard')) return ownMain(state) && state.p.hand.length ? (card.aim ? ['p'] : []) : null;
  if (has('loot')) return ownMain(state) && state.o.lib.length > 6 ? [] : null;
  if (has('toLibraryTop') && card.aim === 'ownBuriedCard') {
    const best = spareMana(state) ? bestBy(state.o.gy.filter(isCre), c => presence(c, state)) : null;
    return best && presence(best, state) >= 100 ? [best.iid] : null;
  }
  if (has('toLibraryTop')) return ownMain(state) ? destroys(SCRIPT_AIMS[card.aim])(card, state)?.targets ?? null : null;
  const guards = creatures(state, 'p').filter(c => !c.tapped && canTarget(c, card, state) && SCRIPT_AIMS[card.aim](c, card, state));
  if (has('cantBlock') || card.moreTargets) {
    // With these out of the way, is there an attack that gets through?
    const cleared = guards.sort((a, b) => getTou(b, state) - getTou(a, state)).slice(0, card.moreTargets ?? 1);
    const left = creatures(state, 'p').filter(c => !c.tapped && !cleared.includes(c));
    const through = attackers(state).filter(a => !left.some(b => canBlockDuel(b, a, state.p.bf, state)));
    const power = totalPower(through, state);
    if (cleared.length && beforeAttack(state) && (power >= state.p.life || (power >= 4 && !attackers(state).some(a => !blockable(a, state))))) return cleared.map(c => c.iid);
    return cantrip(guards[0]);
  }
  return tapTarget(card, state) ?? cantrip(state.p.bf.find(c => SCRIPT_AIMS[card.aim](c, card, state) && !c.tapped && canTarget(c, card, state)));
}

/** What a script's boosts and keywords do to its target together, or null if it gives none. */
function scriptBuff(thing) {
  const given = thing.steps.filter(s => s.to === 'target' && (s.op === 'pump' || s.op === 'grantKeyword'));
  if (!given.length) return null;
  const sum = field => given.reduce((n, s) => n + (s[field] ?? 0), 0);
  return { power: sum('power'), toughness: sum('toughness'), keywords: given.flatMap(s => s.keyword ?? []) };
}

// How much more than itself a creature's victim has to be worth for it to give itself up.
const WORTH_A_CREATURE = 40;

// What the AI would give up for a use of an ability. The first few are enough to try.
const LESSER = { hand: (c, state) => (isCre(c) ? presence(c, state) : isLand(c) ? 20 : 10 * (c.cmc ?? 0) + 30), bf: (c, state) => worthOf(c, state), gy: (c, state) => presence(c, state) };
function abilityFuel(card, state, ability) {
  if (!ability.price) return [[]];
  const { from, two, random } = ABILITY_PRICES[ability.price];
  const able = payersFor(card, ability, state, 'o').sort((a, b) => LESSER[from](a, state) - LESSER[from](b, state));
  if (two) return able.length > 1 ? [able.slice(0, 2)] : [];
  if (random) return able.slice(0, 1).map(c => [c]);
  // One that is about to die costs nothing.
  const lost = able.filter(c => isDoomed(c, state));
  return [...new Set([...lost, ...able])].slice(0, 3).map(c => [c]);
}
const givesItselfUp = ability => (typeof ability.cost === 'string' ? ability.cost.split(',').includes('sac') : Boolean(ability.cost?.sac));
const aimedAt = targets => at(targets) ?? null; // null keeps it.
const tapsFor = ability => (typeof ability.cost === 'string' ? ability.cost.split(',').includes('T') : Boolean(ability.cost?.tap));

/** Shadow and en-Kor: the abilities that need a rule of their own. Undefined for any other, null to keep it. */
function shadowAbility(card, state, ability) {
  const does = op => stepOf(ability, op);
  if (does('passDamage')) {
    const hit = dying(state).find(d => d.c.iid === card.iid);
    if (!hit) return null;
    // What each of the others can still take, after its own fight and what was passed on to it before.
    const pledged = c => creatures(state, 'o').reduce((n, x) => n + (x.eotBuffs ?? []).filter(b => b.passTo === c.iid).length, 0);
    const room = c => toughnessLeft(c, state) - 1 - pledged(c) - totalPower(ownFights(state).find(f => f.c.iid === c.iid)?.foes ?? [], state);
    const helpers = creatures(state, 'o').filter(c => c.iid !== card.iid && room(c) > 0 && canTarget(c, card, state));
    return helpers.reduce((sum, c) => sum + room(c), 0) >= hit.missing ? { targets: [bestBy(helpers, room).iid], urgent: true } : null;
  }
  if (does('strikeInstead')) {
    const through = state.active === 'o' && blocksMade(state) ? unblocked(state) : [];
    if (!through.some(c => c.iid === card.iid) || totalPower(through, state) >= state.p.life || card.eotBuffs?.some(b => b.strikesInstead)) return null;
    return aimedAt(shoot(card, state, getPow(card, state), { players: false }));
  }
  if (does('outOfTheFight')) {
    const hits = state.active === 'p' && blocksMade(state) ? unblocked(state).filter(c => SCRIPT_AIMS[ability.aim](c, card, state) && !c.preventCombatDamageDealt && canTarget(c, card, state)) : [];
    return aimedAt(first(bestBy(hits, c => getPow(c, state))));
  }
  if (does('preventCombat')) {
    if (state.active !== 'p' || !blocksMade(state)) return null;
    const damage = total(incoming(state));
    return damage >= state.o.life || damage >= 6 || dying(state).some(d => value(d.c, state) >= 170) ? { urgent: true } : null;
  }
  const lost = does('loseKeyword');
  if (lost && does('thenAim')) {
    // Phyrexian Splicer: from one that attacks the AI, or from the player's best to one that gets past everybody with it.
    const caught = groundWalker(card, state, [lost.keyword]);
    if (caught) return aimedAt(caught);
    const from = bestBy(creatures(state, 'p').filter(c => SCRIPT_AIMS[ability.aim](c, card, state) && canTarget(c, card, state)), c => value(c, state));
    return from && evasionTarget(card, state, { keywords: [lost.keyword] }) ? aimedAt([from.iid]) : null;
  }
  const grant = does('grantKeyword');
  if (grant?.keyword !== KEYWORDS.SHADOW.id) return undefined;
  if (grant.to === 'target') return aimedAt(evasionTarget(card, state, { keywords: [grant.keyword] }));
  if (!evasionTarget(card, state, { keywords: [grant.keyword] }, c => c.iid === card.iid)) return null;
  if (!ability.price) return {};
  // Thalakos Drifters: for a land to spare, or to win.
  const fuel = abilityFuel(card, state, ability)[0]?.[0];
  return fuel && ((isLand(fuel) && count(state, 'o', isLand) >= 4) || getPow(card, state) >= state.p.life) ? { extra: { sacIid: fuel.iid } } : null;
}

/** The AI's creatures that it is about to lose, to the stack or in the fight: what is gone once that is over. */
function lostSoon(state) {
  if (!state.stack.length && !blocksMade(state)) return [];
  const left = new Set(played(state).o.bf.map(c => c.iid));
  return creatures(state, 'o').filter(c => !left.has(c.iid));
}
/** Scapegoat: the least of several that are lost anyway gives itself up, and the others get away. */
function scapegoatPlan(state) {
  const lost = lostSoon(state).sort((a, b) => keepsake(a, state) - keepsake(b, state));
  const saved = lost.slice(1).filter(c => !c.isToken);
  return saved.length && saved.reduce((sum, c) => sum + keepsake(c, state), 0) >= 90 ? { fuel: lost[0], saved } : null;
}
// A token is gone in the hand.
const keepsake = (c, state) => (c.isToken ? 0 : value(c, state));

/** Cataclysm: what each side would lose, if everybody keeps their best. */
function cataclysmGain(card, state) {
  const { kinds } = stepOf(card, 'keepOnly');
  const lost = who => {
    const kept = new Set();
    for (const kind of kinds) kept.add(bestBy(state[who].bf.filter(c => SCRIPT_AIMS[kind](c, card, state) && !kept.has(c)), c => worthOf(c, state)));
    return state[who].bf.filter(c => !kept.has(c)).reduce((sum, c) => sum + worthOf(c, state), 0);
  };
  return lost('p') - lost('o');
}

/** The source whose damage to the AI, or to this creature of its, is worth stopping: what is on the stack, or the strongest in the fight. */
function worstSource(state, c, fits = () => true) {
  const item = top(state);
  if (item) return item.caster === 'p' && fits(item.card) ? item.card : null;
  const foes = c ? dying(state).find(d => d.c.iid === c.iid)?.foes ?? [] : incoming(state).map(h => h.source);
  return bestBy(foes.filter(foe => fits(foe) && !isStopped(foe, state)), foe => getPow(foe, state)) ?? null;
}
/** Creatures that one shield saves: without their worst foe they live. */
const savedByOne = (state, fits = () => true) => dying(state).filter(({ c, missing }) => {
  const source = worstSource(state, c, fits);
  return source && (top(state) || getPow(source, state) >= missing);
}).map(d => d.c);

/** Knight of Dawn: the color that saves it or gets it past the blockers, or null. */
function wardAgainst(c, state) {
  const item = top(state);
  if (item) return item.caster === 'p' && item.targets?.includes(c.iid) && item.card.color ? item.card.color[0] : null;
  const hit = dying(state).find(d => d.c.iid === c.iid);
  const COLORS = [...'WUBRG'];
  if (hit) return COLORS.find(color => hit.foes.filter(foe => hasColor(foe, color)).reduce((sum, foe) => sum + getPow(foe, state), 0) >= hit.missing) ?? null;
  const guards = beforeAttack(state) && attackers(state).some(a => a.iid === c.iid) ? creatures(state, 'p').filter(b => canBlockDuel(b, c, state.p.bf, state)) : [];
  return guards.length ? COLORS.find(color => guards.every(b => hasColor(b, color))) ?? null : null;
}

/** The white spells of Tempest that need a rule of their own. Undefined for any other, null to keep it. */
function whiteSpell(card, state, x) {
  const does = op => stepOf(card, op);
  if (card.id === 'scapegoat') return scapegoatPlan(state)?.saved.map(c => c.iid) ?? null;
  if (does('keepOnly')) return isSort(card) ? (ownMain(state) && cataclysmGain(card, state) >= MIN_SWEEP_GAIN ? [] : null) : undefined;
  // Temper
  if (does('prevent')?.grows) return first(bestOf(dying(state).filter(d => d.missing <= x && canTarget(d.c, card, state)).map(d => d.c), state)) ?? null;
  // Kor Chant: the damage that would kill one of its creatures goes to one of the player's.
  if (does('thenAim')?.steps.some(s => s.op === 'chant')) {
    return creatures(state, 'p').some(c => canTarget(c, card, state)) ? first(bestOf(savedByOne(state).filter(c => canTarget(c, card, state)), state)) ?? null : null;
  }
  return undefined;
}

/** The white abilities of Tempest that need a rule of their own. Undefined for any other, null to keep it. */
function whiteAbility(card, state, ability) {
  const does = op => stepOf(ability, op);
  const fuel = () => ({ sacIid: abilityFuel(card, state, ability)[0][0].iid });
  if (does('stopFighting')) {
    if (state.active !== 'p' || !blocksMade(state)) return null;
    const hit = bestBy(incoming(state), h => h.damage);
    if (hit && (hit.damage >= 3 || total(incoming(state)) >= state.o.life) && canTarget(hit.source, card, state)) return { targets: [hit.source.iid], urgent: true };
    const saved = bestOf(savedByOne(state, foe => canTarget(foe, card, state)), state);
    return saved ? { targets: [worstSource(state, saved).iid], urgent: true } : null;
  }
  // Reconnaissance: an attacker that would only die.
  if (does('withdraw')) {
    const hopeless = state.active === 'o' && blocksMade(state) ? ownFights(state).filter(({ c, foes, allies }) => combatOutcome(c, foes, allies, state) < 0 && dying(state).some(d => d.c.iid === c.iid)) : [];
    return hopeless.length ? { targets: [bestOf(hopeless.map(f => f.c), state).iid], urgent: true } : null;
  }
  if (does('protect')) return wardAgainst(card, state) ? { urgent: true } : null;
  if (does('blockMore')) {
    if (!theirPhase(state, PHASE.COMBAT_AFTER_ATTACKERS) || card.tapped) return null;
    const most = mostBlocks(card, state) + 1;
    const comers = combats(state).map(f => f.att).filter(a => canBlockDuel(card, a, state.o.bf, state)).sort((a, b) => getPow(a, state) - getPow(b, state)).slice(0, most);
    return comers.length === most && totalPower(comers, state) < toughnessLeft(card, state) ? {} : null;
  }
  if (does('guard')?.to) {
    const saved = bestOf(savedByOne(state).filter(c => canTarget(c, card, state)), state);
    return saved ? { targets: [saved.iid], urgent: true } : null;
  }
  // Penance
  if (does('guard')) {
    const fits = c => does('guard').colors.some(color => hasColor(c, color));
    const hit = incoming(state).filter(h => fits(h.source)).some(h => h.damage >= 3 || total(incoming(state)) >= state.o.life);
    return hit || savedByOne(state, fits).some(c => value(c, state) >= 90) ? { extra: fuel(), urgent: true } : null;
  }
  // Hidden Retreat: it tries out what the spell does without its damage.
  if (does('mute')) {
    const spell = top(state);
    if (spell?.caster !== 'p' || spell.isAbility || !(isInst(spell.card) || isSort(spell.card)) || isStopped(spell.card, state)) return null;
    const quieted = { ...state, turnState: { ...state.turnState, muted: [{ iid: spell.card.iid }] } };
    return standing(played(quieted)) - standing(played(state)) >= 30 ? { targets: [spell.id], extra: fuel(), urgent: true } : null;
  }
  if (does('giveOrders')) return ownMain(state) && creatures(state, 'p').length && !state.orders?.some(o => o.who === 'p') ? { targets: ['p'] } : null;
  if (ability.removes === 'STUDY') return (ownMain(state) || spareMana(state)) && state.o.hand.length <= 4 && state.o.lib.length > 9 ? {} : null;
  if (does('digFor')) return isDoomed(card, state) || (spareMana(state) && state.o.lib.slice(0, -10).some(c => hasColor(c, 'W'))) ? { urgent: isDoomed(card, state) } : null;
  // Spirit Mirror: only one that the player has taken.
  if (ability.aim === 'reflection') return at(first(creatures(state, 'p').find(c => SCRIPT_AIMS.reflection(c)))) ?? null;
  return undefined;
}

/** Is this card of use to its owner now? Lands until there are five, and what they could cast soon. */
const isUseful = (c, state, who) => { const lands = count(state, who, isLand); return isLand(c) ? lands < 5 : c.cmc <= lands + 2; };

/** Mask of the Mimic: the creature to copy the name of, and the one to give up, or null. */
function mimicPlan(card, state) {
  const fuel = weakest(state);
  if (!fuel || !(ownMain(state) || isDoomed(fuel, state))) return null;
  const models = [...state.p.bf, ...state.o.bf].filter(c => isCre(c) && !c.isToken && c.iid !== fuel.iid && canTarget(c, card, state) && state.o.lib.some(x => x.name === c.name));
  const model = bestBy(models, c => presence(state.o.lib.find(x => x.name === c.name), state));
  return model && presence(state.o.lib.find(x => x.name === model.name), state) - (isDoomed(fuel, state) ? 0 : value(fuel, state)) >= 30 ? { fuel, targets: [model.iid] } : null;
}

/** Legerdemain: the player's best for the least of the AI's own that shares a type with it, or null. */
function swapPlan(card, state) {
  const prey = state.p.bf.filter(c => (isArt(c) || isCre(c)) && canTarget(c, card, state));
  const plans = prey.map(c => ({ c, own: bestBy(state.o.bf.filter(x => ((isArt(c) && isArt(x)) || (isCre(c) && isCre(x))) && canTarget(x, card, state)), x => -worthOf(x, state)) })).filter(p => p.own);
  const best = bestBy(plans, p => worthOf(p.c, state) - worthOf(p.own, state));
  return best && worthOf(best.c, state) - worthOf(best.own, state) >= 40 ? best : null;
}

/** Aether Tide: up to `most` of the player's best creatures, for the creature cards that the AI can best do without. */
function tidePlan(card, state, most) {
  const fuel = state.o.hand.filter(isCre).sort((a, b) => keepWorth(a, state) - keepWorth(b, state));
  const prey = creatures(state, 'p').filter(c => canTarget(c, card, state) && value(c, state) >= 90).sort((a, b) => value(b, state) - value(a, state));
  const n = Math.min(most, fuel.length, prey.length);
  // A card for a card that comes back is only worth it to win, or to stay alive.
  const rest = creatures(state, 'p').filter(c => !prey.slice(0, n).includes(c));
  const wins = beforeAttack(state) && totalPower(attackers(state).filter(a => !rest.some(b => canBlockDuel(b, a, state.p.bf, state))), state) >= state.p.life;
  const pressed = totalPower(creatures(state, 'p'), state) >= state.o.life;
  return n && ownMain(state) && (wins || pressed || prey.slice(0, n).every(c => c.isToken)) ? { targets: prey.slice(0, n).map(c => c.iid), fuel: fuel.slice(0, n) } : null;
}

/** The blue spells of Tempest that need a rule of their own. Undefined for any other, null to keep it. */
function blueSpell(card, state, x) {
  const does = op => stepOf(card, op);
  if (card.id === 'aether_tide') return tidePlan(card, state, x)?.targets ?? null;
  if (does('fetchSame')) return mimicPlan(card, state)?.targets ?? null;
  if (does('exchangeWith')) return first(swapPlan(card, state)?.c) ?? null;
  if (does('intuition')) return spareMana(state) && state.o.lib.length > 12 ? ['p'] : null;
  // Once it has all the lands that it needs.
  if (does('exileLands')) return ownMain(state) && count(state, 'o', isLand) >= 5 ? [] : null;
  // Two turns in a row for the player have to be safe.
  if (does('skipTurn')) return ownMain(state) && state.phase === PHASE.MAIN_2 && state.o.hand.length <= 3 && state.o.lib.length > 12 && 2 * totalPower(creatures(state, 'p'), state) < state.o.life - 4 ? [] : null;
  // Rebound: what hurts the AI, or what would do the player good.
  if (does('turnAround')) {
    const item = top(state);
    return item?.caster === 'p' && !item.isAbility && item.targets?.length === 1 && ['p', 'o'].includes(item.targets[0]) && item.card.aim !== 'opponent' && !/target opponent/i.test(item.card.text ?? '') ? [item.id] : null;
  }
  if (does('swapSides')) {
    // The attackers leave combat.
    if (theirPhase(state, PHASE.COMBAT_AFTER_ATTACKERS)) {
      const comes = combats(state).reduce((sum, f) => sum + getPow(f.att, state), 0);
      return comes >= Math.min(8, state.o.life) ? ['p'] : null;
    }
    // Or the player's creatures win the duel. Each of the AI's stops one of them.
    const sent = creatures(state, 'p').map(c => getPow(c, state)).sort((a, b) => b - a);
    return beforeAttack(state) && sent.slice(creatures(state, 'o').length).reduce((sum, n) => sum + n, 0) >= state.p.life ? ['p'] : null;
  }
  // Fade Away: the player has more creatures, and less mana to keep them.
  if (does('payOrSacrifice')) {
    const open = state.p.bf.filter(c => isLand(c) && !c.tapped).length;
    const left = count(state, 'o', c => isLand(c) && !c.tapped) - 3;
    return ownMain(state) && Math.max(0, creatures(state, 'p').length - open) - Math.max(0, creatures(state, 'o').length - Math.max(0, left)) >= 2 ? [] : null;
  }
  return undefined;
}

/** The blue abilities of Tempest that need a rule of their own. Undefined for any other, null to keep it. */
function blueAbility(card, state, ability) {
  const does = op => stepOf(ability, op);
  // Fylamarid: the only one that could block it becomes blue.
  if (does('recolor')) {
    const guards = beforeAttack(state) && attackers(state).some(c => c.iid === card.iid) ? creatures(state, 'p').filter(b => canBlockDuel(b, card, state.p.bf, state)) : [];
    return guards.length === 1 && canTarget(guards[0], card, state) ? { targets: [guards[0].iid] } : null;
  }
  if (does('gainControl')) {
    const lasts = does('gainControl').while;
    const prey = bestOf(creatures(state, 'p').filter(c => canTarget(c, card, state) && SCRIPT_AIMS[ability.aim](c, card, state) && (!lasts || c.enchantments?.length)), state);
    // Legacy's Allure waits for the best one, or for one that is good enough.
    const best = bestOf(creatures(state, 'p').filter(c => canTarget(c, card, state)), state);
    return prey && (ownMain(state) || spareMana(state) || isDoomed(card, state)) && value(prey, state) >= (lasts ? 30 : prey === best ? 90 : 160) ? { targets: [prey.iid] } : null;
  }
  // Tidal Warrior: an Island for the islandwalkers, or one color less in the player's turn.
  if (does('becomeLandType')) {
    const { land } = does('becomeLandType');
    const walks = Object.keys(LANDWALKS).find(kw => LANDWALKS[kw] === land);
    const able = state.p.bf.filter(c => isLand(c) && canTarget(c, card, state));
    if (beforeAttack(state) && !landsOf(state, 'p', land) && attackers(state).some(c => c.iid !== card.iid && hasKw(c, walks, state) && blockable(c, state))) return at(first(able[0])) ?? null;
    return theirPhase(state, PHASE.UPKEEP) ? at(first(able.find(c => !c.tapped && !isLandOf(c, land)))) ?? null : null;
  }
  if (does('turnAway')) {
    const item = top(state);
    return item?.caster === 'p' && SCRIPT_AIMS.creature(card) && item.targets?.length === 1 && item.targets[0] === card.iid && pipePlan(state, item) ? { targets: [item.id], urgent: true } : null;
  }
  // What is on top of a library tells the AI nothing that it could use.
  if (does('look')) return null;
  return undefined;
}

/** What is destroyed of each side if every creature of this type goes: how much better that is for the AI. */
const typeGain = (state, type) => creatures(state, 'p').filter(c => isOfType(c, type)).reduce((sum, c) => sum + value(c, state), 0)
  - creatures(state, 'o').filter(c => isOfType(c, type)).reduce((sum, c) => sum + value(c, state), 0);
const typesOf = cards => [...new Set(cards.flatMap(c => (c.subtypeEff ?? c.subtype ?? '').split(' ')))].filter(Boolean);
/** Abandon Hope: the cards that the AI can best do without, lands first once it has enough of them. */
const hopeFuel = (card, state) => state.o.hand.filter(c => c.iid !== card.iid && (isLand(c) ? count(state, 'o', isLand) >= 4 : LESSER.hand(c, state) <= 50))
  .sort((a, b) => LESSER.hand(a, state) - LESSER.hand(b, state));
/** Necrologia: cards up to a full hand, for the life that the AI can spare. */
const necroDraw = state => Math.min(state.o.life - 9, 8 - state.o.hand.length, state.o.lib.length - 5);

/** The black spells of Tempest that need a rule of their own. Undefined for any other, null to keep it. */
function blackSpell(card, state) {
  const does = op => stepOf(card, op);
  const prey = aim => creatures(state, 'p').filter(c => canTarget(c, card, state) && SCRIPT_AIMS[aim](c, card, state)).sort((a, b) => value(b, state) - value(a, state));
  if (card.castOnly === 'ownEndStep') return necroDraw(state) >= 3 ? [] : null;
  if (card.additionalCost?.type === 'discardCardsX') return ownMain(state) && state.p.hand.length && hopeFuel(card, state).length ? ['p'] : null;
  // The player's best for two counters on their least.
  if (does('cannibalize')) {
    const theirs = prey('creature');
    return ownMain(state) && theirs.length > 1 && value(theirs[0], state) >= 110 ? [theirs[0].iid, theirs[theirs.length - 1].iid] : null;
  }
  if (card.moreTargets === 2 && does('regrow')) {
    const best = state.o.gy.filter(isCre).sort((a, b) => presence(b, state) - presence(a, state)).slice(0, 2);
    return ownMain(state) && best.length === 2 ? best.map(c => c.iid) : null;
  }
  if (card.moreTargets === 'X' && does('destroy') && card.aim !== 'land') {
    const theirs = prey(card.aim);
    return ownMain(state) && theirs.length && (theirs.length > 1 || value(theirs[0], state) >= 90) ? theirs.map(c => c.iid) : null;
  }
  if (does('extinguish')) return ownMain(state) && typesOf(creatures(state, 'p')).some(type => typeGain(state, type) >= MIN_SWEEP_GAIN) ? [] : null;
  if (does('livingDeath')) {
    const gain = who => risen(state, who) - creatures(state, who).reduce((sum, c) => sum + value(c, state), 0);
    return ownMain(state) && gain('o') - gain('p') >= MIN_SWEEP_GAIN ? [] : null;
  }
  return undefined;
}

/** The black abilities of Tempest that need a rule of their own. Undefined for any other, null to keep it. */
function blackAbility(card, state, ability) {
  const does = op => stepOf(ability, op);
  const prey = () => creatures(state, 'p').filter(c => canTarget(c, card, state) && SCRIPT_AIMS[ability.aim](c, card, state)).sort((a, b) => value(b, state) - value(a, state));
  const calm = ownMain(state) || spareMana(state);
  // Bounty Hunter: the best one first, and it collects before it marks another.
  if (does('addCounters')?.counter === 'BOUNTY') {
    const [best] = calm && !creatures(state, 'p').some(c => c.counters?.BOUNTY > 0) ? prey() : [];
    return best ? { targets: [best.iid] } : null;
  }
  if (ability.aim === 'bountied') return calm && prey().length ? { targets: [prey()[0].iid] } : null;
  // Carrionette: it stays where it is if they pay, so it's worth a try with mana to spare. Otherwise only if they can't.
  if (does('ransom')) {
    const open = state.p.bf.filter(c => isLand(c) && !c.tapped).length;
    const [best] = spareMana(state) || (ownMain(state) && open < 2) ? prey() : [];
    return best && value(best, state) >= 80 ? { targets: [best.iid] } : null;
  }
  // Plaguebearer: the best one that it has the mana for.
  if (ability.twicePerValue) {
    for (const c of calm || blocksMade(state) ? prey().filter(b => value(b, state) >= 60) : []) {
      const wanted = { targets: [c.iid], price: applyCostTax(abilityManaWith(ability, null, state, { target: c }), card, state, true) };
      if (use(card, ability, state, wanted)) return wanted;
    }
    return null;
  }
  if (does('madden')) return SPELLS.sirensCall(card, state) ? {} : null;
  // Crovax
  const grant = does('grantKeyword');
  if (grant?.to === 'self' && grant.keyword === KEYWORDS.FLYING.id && !ability.price && !ability.life) {
    return evasionTarget(card, state, { keywords: [grant.keyword] }, c => c.iid === card.iid) ? {} : null;
  }
  // Volrath's Dungeon: five life to be rid of the player's, and lands to spare for the AI's own.
  if (ability.anyPlayer && does('destroy')?.to === 'self') return card.controller === 'p' && ownMain(state) && state.o.life >= 14 && state.o.hand.length ? {} : null;
  if (does('cardToTop')) {
    const spare = count(state, 'o', isLand) >= 4 && state.p.hand.length && state.o.hand.find(isLand);
    return spare ? { targets: ['p'], extra: { sacIid: spare.iid } } : null;
  }
  return undefined;
}

/** Rolling Thunder: X damage, as one target for each 1 of it. It kills what it can, and the rest hits the player. */
function thunderPlan(card, state, most) {
  const shotsFor = damage => Math.ceil(damage / raised(state, null, 1)); // Half as many with a Furnace of Rath.
  if (state.p.life <= raised(state, null, most)) return Array(shotsFor(state.p.life)).fill('p');
  let left = most;
  const shots = [];
  let worth = 0;
  for (const c of creatures(state, 'p').filter(b => canTarget(b, card, state) && !takesNoDamage(b) && !willRegenerate(b, state)).sort((a, b) => value(b, state) / toughnessLeft(b, state) - value(a, state) / toughnessLeft(a, state))) {
    const needs = shotsFor(toughnessLeft(c, state) + (c.damageShield || 0));
    if (needs > left || needs < 1) continue;
    left -= needs;
    worth += value(c, state);
    shots.push(...Array(needs).fill(c.iid));
  }
  return ownMain(state) && worth >= 150 ? shots : null;
}
/** Scorched Earth: the lands that the AI doesn't need, for the best of the player's. */
function scorchPlan(card, state, most) {
  const fuel = count(state, 'o', isLand) >= 4 ? state.o.hand.filter(c => isLand(c)) : [];
  const prey = state.p.bf.filter(c => isLand(c) && canTarget(c, card, state)).sort((a, b) => worthOf(b, state) - worthOf(a, state));
  const n = Math.min(most, fuel.length, prey.length);
  return n && ownMain(state) ? { targets: prey.slice(0, n).map(c => c.iid), fuel: fuel.slice(0, n) } : null;
}

// Of the value of a creature: what every one has, and what a 1/1 has on top of that.
const JUST_A_CREATURE = 100;
const GOBLIN_WORTH = 25;

/** The red spells of Tempest that need a rule of their own. Undefined for any other, null to keep it. */
function redSpell(card, state, x) {
  const does = op => stepOf(card, op);
  if (card.dividesX) return thunderPlan(card, state, x ?? 0);
  if (card.additionalCost?.type === 'discardLandsX') return scorchPlan(card, state, x ?? 0)?.targets ?? null;
  // Apocalypse
  if (does('exile')?.to?.each) {
    const all = who => state[who].bf.reduce((sum, c) => sum + worthOf(c, state), 0);
    const hand = state.o.hand.filter(c => c.iid !== card.iid).length;
    return ownMain(state) && all('p') - all('o') - 40 * hand >= 2 * MIN_SWEEP_GAIN ? [] : null;
  }
  // Blood Frenzy: 4 more damage wins the duel, or the player's best one fights for the last time.
  if (does('doom')) {
    if (!blocksMade(state)) return null;
    const through = unblocked(state).filter(c => canTarget(c, card, state));
    if (state.active === 'o' && through.length && raised(state, null, totalPower(unblocked(state), state) + 4) >= state.p.life) return [through[0].iid];
    const safe = c => state.active === 'o' || blocked(state, c) || state.o.life - total(incoming(state)) - raised(state, null, 4) >= 5;
    const best = bestOf(creatures(state, 'p').filter(c => SCRIPT_AIMS.fighter(c, card, state) && canTarget(c, card, state) && safe(c) && !willRegenerate(c, state)), state);
    return best && value(best, state) >= 170 ? [best.iid] : null;
  }
  // Deadshot: the player's own creature can be the one that shoots, and it stays tapped.
  if (does('deadshot')) {
    const all = [...creatures(state, 'o'), ...creatures(state, 'p')].filter(c => canTarget(c, card, state));
    const plans = all.flatMap(by => all.filter(c => c.controller === 'p' && c !== by && !takesNoDamage(c) && !willRegenerate(c, state) && raised(state, null, getPow(by, state)) >= toughnessLeft(c, state))
      .map(c => ({ targets: [by.iid, c.iid], gain: value(c, state) + (by.controller === 'p' ? (by.tapped ? 0 : 20) : by.tapped ? 0 : -10) })));
    const best = bestBy(plans, p => p.gain);
    return ownMain(state) && best?.gain >= 150 ? best.targets : null;
  }
  // Flame Wave: to win, or for what it kills.
  if (card.aim === 'player' && card.steps.some(s => s.op === 'damage' && s.to?.whose === 'target')) {
    const damage = raised(state, null, does('damage').amount);
    const killed = creatures(state, 'p').filter(c => !takesNoDamage(c) && !willRegenerate(c, state) && toughnessLeft(c, state) <= damage).reduce((sum, c) => sum + value(c, state), 0);
    return ownMain(state) && (state.p.life <= damage || killed >= 200) ? ['p'] : null;
  }
  // Mogg Infestation: big creatures of the player's become small ones, or small ones of the AI's become twice as many.
  if (does('infest')) {
    const shrinks = who => creatures(state, who).filter(c => !willRegenerate(c, state)).reduce((sum, c) => sum + value(c, state) - JUST_A_CREATURE - 2 * GOBLIN_WORTH, 0);
    const best = shrinks('p') >= -shrinks('o') ? { who: 'p', gain: shrinks('p') } : { who: 'o', gain: -shrinks('o') };
    return ownMain(state) && best.gain >= MIN_SWEEP_GAIN ? [best.who] : null;
  }
  // Fighting Chance: for attackers that would be lost.
  if (does('flipForBlockers')) return state.active === 'o' && blocksMade(state) && dying(state).reduce((sum, d) => sum + value(d.c, state), 0) >= 90 ? [] : null;
  return undefined;
}

/** The red abilities of Tempest that need a rule of their own. Undefined for any other, null to keep it. */
function redAbility(card, state, ability) {
  const does = op => stepOf(ability, op);
  const prey = is => bestOf(creatures(state, 'p').filter(c => canTarget(c, card, state) && is(c)), state);
  // Duct Crawler: when it can get rid of everybody who could block it.
  if (does('cantBlockSource')) {
    const guards = beforeAttack(state) && attackers(state).some(c => c.iid === card.iid) ? creatures(state, 'p').filter(b => canBlockDuel(b, card, state.p.bf, state)) : [];
    const able = guards.length && guards.every(c => canTarget(c, card, state)) && buildTapActions(state, String(2 * guards.length)).affordable;
    return able ? { targets: [guards[0].iid] } : null;
  }
  // Furnace Brood: for somebody who would get away.
  if (does('noRegeneration')) {
    const caught = blocksMade(state) ? combats(state).flatMap(f => [f.att, ...f.blockers]).filter(c => c.controller === 'p' && willRegenerate(c, state) && canTarget(c, card, state)) : [];
    const foes = c => combats(state).flatMap(f => (f.att.iid === c.iid ? f.blockers : f.blockers.some(b => b.iid === c.iid) ? [f.att] : []));
    return aimedAt(first(bestOf(caught.filter(c => raised(state, null, totalPower(foes(c), state)) >= toughnessLeft(c, state)), state)));
  }
  // Mogg Assassin: the player picks the AI's best, and each goes half of the time.
  if (does('assassinate')) {
    const best = prey(() => true);
    const risk = Math.max(0, ...creatures(state, 'o').map(c => value(c, state)));
    return best && (ownMain(state) || spareMana(state)) && value(best, state) >= Math.max(45, risk) ? { targets: [best.iid] } : null;
  }
  // Starke of Rath: the player gets Starke, and can turn him against the AI. Once he is lost anyway, that doesn't matter.
  if (does('destroyAndDefect')) {
    const best = bestBy(state.p.bf.filter(c => (isArt(c) || isCre(c)) && canTarget(c, card, state)), c => worthOf(c, state));
    const lost = isDoomed(card, state);
    const next = Math.max(0, ...state.o.bf.filter(c => (isArt(c) || isCre(c)) && c.iid !== card.iid).map(c => worthOf(c, state)));
    return best && (lost || ownMain(state)) && worthOf(best, state) >= (lost ? 45 : Math.max(170, next + 30)) ? { targets: [best.iid], urgent: lost } : null;
  }
  // Shard Phoenix
  if (ability.only === 'yourUpkeep') return {};
  const burst = does('damage');
  if (burst?.to?.each === 'grounded' && givesItselfUp(ability)) {
    const gain = sweepGain({ ...state, p: { ...state.p, life: 99 }, o: { ...state.o, life: 99 } }, raised(state, null, burst.amount), c => !flies(c, state));
    return (ownMain(state) || blocksMade(state)) && gain >= (isDoomed(card, state) ? 1 : 60) ? { urgent: true } : null;
  }
  return undefined;
}

/** The green spells of Tempest that need a rule of their own. Undefined for any other, null to keep it. */
function greenSpell(card, state) {
  const does = op => stepOf(card, op);
  // Elven Rite: both counters on the best creature of its own.
  if (card.divides) {
    const own = bestOf(creatures(state, 'o').filter(c => canTarget(c, card, state)), state);
    return ownMain(state) && own ? Array(card.divides).fill(own.iid) : null;
  }
  // Mulch
  if (does('sortTop')) return ownMain(state) && state.o.lib.length > 8 ? [] : null;
  // Reap: for what the player's black permanents let it take back.
  if (does('reap')) return spareMana(state) && count(state, 'p', c => hasColor(c, 'B')) && state.o.gy.some(c => !isLand(c)) ? [] : null;
  // Respite and Resuscitate, once the player's attack is about to hurt.
  if (does('preventCombat') && does('gainLife')) {
    const damage = total(incoming(state));
    return state.active === 'p' && blocksMade(state) && (damage >= state.o.life || damage >= 6 || dying(state).some(d => value(d.c, state) >= 170)) ? [] : null;
  }
  if (does('lend')) return blocksMade(state) && dying(state).some(d => value(d.c, state) >= 90) ? [] : null;
  // Provoke: the player's creature has to block one that it can't survive, and otherwise it is a card for spare mana.
  if (does('mustBlock')) {
    const prey = creatures(state, 'p').filter(c => canTarget(c, card, state));
    const lured = beforeAttack(state) ? prey.filter(c => attackers(state).some(a => canBlockDuel({ ...c, tapped: false }, a, state.p.bf, state) && getPow(a, state) >= toughnessLeft(c, state) && getPow(c, state) < toughnessLeft(a, state))) : [];
    return first(bestOf(lured, state)) ?? (spareMana(state) ? first(bestOf(prey, state)) : null) ?? null;
  }
  return undefined;
}

/** The green abilities of Tempest that need a rule of their own. Undefined for any other, null to keep it. */
function greenAbility(card, state, ability) {
  const does = op => stepOf(ability, op);
  const fuel = () => abilityFuel(card, state, ability)[0]?.[0];
  // Crazed Armodon dies at the end of the turn, so only for the last points or for a creature that is worth more.
  if (does('doom')) {
    if (!blocksMade(state)) return null;
    if (state.active === 'o' && unblocked(state).some(c => c.iid === card.iid)) return totalPower(unblocked(state), state) + 3 >= state.p.life ? {} : null;
    const fight = ownFights(state).find(f => f.c.iid === card.iid);
    const power = getPow(card, state);
    const prey = fight?.foes.find(f => toughnessLeft(f, state) > power && toughnessLeft(f, state) <= power + 3);
    return prey && value(prey, state) >= value(card, state) + WORTH_A_CREATURE ? {} : null;
  }
  // Hermit Druid
  if (does('digFor')?.find === 'basicLand') return spareMana(state) && state.o.lib.length > 10 ? {} : null;
  // Skyshroud Ranger: a land on top of the one of this turn.
  if (does('putLand')) {
    const lands = state.o.hand.filter(isLand).length;
    return ownMain(state) && (lands > 1 || (lands && state.landsPlayed)) ? {} : null;
  }
  // Survival of the Fittest: the creature card it can best do without, for a much better one.
  if (does('tutorCreature')) {
    const given = fuel();
    const best = Math.max(0, ...state.o.lib.filter(isCre).map(c => presence(c, state)));
    return given && (ownMain(state) || spareMana(state)) && best >= presence(given, state) + 60 ? { extra: { sacIid: given.iid } } : null;
  }
  // Trumpeting Armodon: a creature of the player's that it kills has to step in front of it.
  if (does('mustBlock')) {
    if (!(state.active === 'o' && state.phase === PHASE.COMBAT_AFTER_ATTACKERS && state.attackers.includes(card.iid))) return null;
    const prey = creatures(state, 'p').filter(c => !c.mustBlock && canTarget(c, card, state) && canBlockDuel(c, card, state.p.bf, state) && getPow(card, state) >= toughnessLeft(c, state) && getPow(c, state) < toughnessLeft(card, state));
    return aimedAt(first(bestOf(prey, state)));
  }
  // Volrath's Gardens: what it taps can't block, so only with nobody to block or little life left.
  if (ability.price === 'untappedCreature' && does('gainLife')) {
    const spare = fuel();
    return spare && ownMain(state) && state.phase === PHASE.MAIN_2 && (!creatures(state, 'p').length || state.o.life <= 8) ? { extra: { sacIid: spare.iid } } : null;
  }
  return undefined;
}

/** The artifacts, lands and multicolor cards of Tempest that are cast by a rule of their own. Undefined for any other, null to keep it. */
function artifactSpell(card, state) {
  // Ertai's Meddling: on the biggest spell of the player's.
  if (card.id === 'ertais_meddling') {
    const spell = bestBy(state.stack.filter(i => i.caster === 'p' && !i.isAbility), i => i.card.cmc || 0);
    return spell ? [[spell.id]] : [];
  }
  if (card.id === 'dracoplasm') return creatures(state, 'o').length ? [] : null; // With nothing to eat it dies.
  // Mox Diamond: with a land card that it can do without.
  if (card.id === 'mox_diamond') return state.o.hand.filter(isLand).length >= (state.landsPlayed ? 1 : 2) ? [] : null;
  if (card.id === 'volraths_laboratory') return [];
  if (stepOf(card, 'lobotomy')) return ownMain(state) && state.p.hand.length ? ['p'] : null;
  return undefined;
}

/** The abilities of those cards. Undefined for the ability of any other card, null to keep it. */
const ARTIFACT_ABILITIES = {
  cursed_scroll: (card, state) => (spareMana(state) && state.o.hand.length && state.o.hand.length <= 2
    ? aimedAt(first(bestOf(creatures(state, 'p').filter(c => toughnessLeft(c, state) <= 2 && canTarget(c, card, state)), state))) ?? { targets: ['p'] } : null),
  wood_sage: (card, state) => (spareMana(state) && state.o.lib.length > 12 ? {} : null),
  bullwhip: (card, state) => aimedAt(first(bestOf(creatures(state, 'p').filter(c => toughnessLeft(c, state) <= 1 && canTarget(c, card, state)), state))),
  // Cold Storage: takes in a creature that is about to die, and gives them all back at the end of the player's turn.
  cold_storage: (card, state, ability) => {
    if (stepOf(ability, 'unstash')) return state.o.exile.some(c => c.heldBy === card.iid) && state.active === 'p' && state.phase === PHASE.END ? {} : null;
    const saved = bestBy(dying(state).map(d => d.c).filter(c => !c.isToken && value(c, state) >= 120), c => value(c, state));
    return saved ? { targets: [saved.iid] } : null;
  },
  echo_chamber: (card, state) => (ownMain(state) && state.phase === PHASE.MAIN_1 ? {} : null),
  erratic_portal: (card, state) => (spareMana(state) ? aimedAt(first(bestOf(creatures(state, 'p').filter(c => canTarget(c, card, state)), state))) : null),
  essence_bottle: (card, state, ability) => {
    if (stepOf(ability, 'gainLife')) return card.counters?.ELIXIR >= 3 || (card.counters?.ELIXIR && state.o.life <= 5) ? {} : null;
    return spareMana(state) ? {} : null;
  },
  // Excavator: landwalk for the last points of damage.
  excavator: (card, state, ability) => {
    const land = payersFor(card, ability, state, 'o').find(l => state.p.bf.some(x => isLand(x) && x.subtype?.includes(l.subtype?.split(' ').at(-1))));
    const attacker = beforeAttack(state) && land && bestBy(attackers(state).filter(c => getPow(c, state) >= state.p.life && canTarget(c, card, state)), c => getPow(c, state));
    return attacker ? { targets: [attacker.iid], extra: { sacIid: land.iid } } : null;
  },
  flowstone_sculpture: (card, state, ability) => {
    const spare = state.o.hand.filter(isLand).length >= 2 && payersFor(card, ability, state, 'o').find(isLand);
    return spare && spareMana(state) ? { extra: { sacIid: spare.iid } } : null;
  },
  ghost_town: () => null,
  grindstone: (card, state) => (spareMana(state) ? { targets: ['p'] } : null),
  // Helm of Possession: the weakest creature for a much better one.
  helm_of_possession: (card, state, ability) => {
    const fodder = bestBy(payersFor(card, ability, state, 'o'), c => -value(c, state));
    const prize = bestOf(creatures(state, 'p').filter(c => canTarget(c, card, state)), state);
    return ownMain(state) && fodder && prize && value(prize, state) >= value(fodder, state) + WORTH_A_CREATURE ? { targets: [prize.iid], extra: { sacIid: fodder.iid } } : null;
  },
  hornet_cannon: (card, state) => (beforeAttack(state) || (state.active === 'p' && state.phase === PHASE.COMBAT_AFTER_ATTACKERS) ? {} : null),
  jinxed_idol: (card, state, ability) => givesAway(card, state, ability),
  jinxed_ring: (card, state, ability) => givesAway(card, state, ability),
  // Magnetic Web: magnets on its best attacker, and on a creature of the player's that would have to block it and die.
  magnetic_web: (card, state, ability) => {
    const free = who => creatures(state, who).filter(c => !c.counters?.MAGNET && canTarget(c, card, state));
    const puller = creatures(state, 'o').find(c => c.counters?.MAGNET);
    if (!puller) return ownMain(state) || spareMana(state) ? aimedAt(first(bestOf(free('o'), state))) : null;
    return aimedAt(first(bestOf(free('p').filter(c => getPow(puller, state) >= toughnessLeft(c, state) && getPow(c, state) < toughnessLeft(puller, state)), state)));
  },
  mogg_cannon: (card, state) => {
    const last = beforeAttack(state) && attackers(state).find(c => totalPower(attackers(state), state) + 1 >= state.p.life && canTarget(c, card, state));
    return last ? { targets: [last.iid] } : null;
  },
  phyrexian_grimoire: (card, state) => (spareMana(state) && state.o.gy.length ? {} : null),
  // Scroll Rack: trades away spare lands.
  scroll_rack: (card, state) => (spareMana(state) && state.o.hand.filter(isLand).length >= 2 && count(state, 'o', isLand) >= 4 ? {} : null),
  stalking_stones: (card, state) => (spareMana(state) && !isCre(card) && count(state, 'o', isLand) >= 7 ? {} : null),
  telethopter: (card, state, ability) => {
    const spare = payersFor(card, ability, state, 'o').find(c => c.iid !== card.iid && c.summoningSick);
    return spare && beforeAttack(state) && !hasKw(card, KEYWORDS.FLYING.id, state) && attackers(state).some(c => c.iid === card.iid) ? { extra: { sacIid: spare.iid } } : null;
  },
  torture_chamber: (card, state) => {
    const pain = card.counters?.PAIN ?? 0;
    const prey = pain ? bestOf(creatures(state, 'p').filter(c => toughnessLeft(c, state) <= pain && canTarget(c, card, state)), state) : null;
    return prey ? { targets: [prey.iid] } : null;
  },
  vhati_il_dal: (card, state) => {
    const hurtOne = creatures(state, 'p').filter(c => c.damage > 0);
    const standing = blocksMade(state) ? ownFights(state).flatMap(f => f.foes.filter(foe => getPow(f.c, state) >= 1 && getPow(f.c, state) < toughnessLeft(foe, state))) : [];
    return aimedAt(first(bestOf([...hurtOne, ...standing].filter(c => canTarget(c, card, state)), state)));
  },
  volraths_laboratory: (card, state) => (spareMana(state) ? {} : null),
};
/** Jinxed Idol and Jinxed Ring: hands it over for a creature that isn't worth much. */
const givesAway = (card, state, ability) => {
  const fodder = bestBy(payersFor(card, ability, state, 'o'), c => -value(c, state));
  return ownMain(state) && fodder && (value(fodder, state) < 120 || state.o.life <= 6) ? { extra: { sacIid: fodder.iid } } : null;
};

/** Spikes and others that live on their +1/+1 counters. Undefined if this is another kind of ability, null to keep it. */
function counterAbility(card, state, ability) {
  const does = op => stepOf(ability, op);
  const lost = isDoomed(card, state);
  const grows = does('addCounters')?.counter === 'P1P1' ? does('addCounters') : null;
  if (ability.price === 'creatureCounter') {
    const giver = payersFor(card, ability, state, 'o').find(c => c.iid !== card.iid && isDoomed(c, state));
    return giver && !lost ? { extra: { sacIid: giver.iid }, urgent: true } : null;
  }
  // Mindless Automaton: a land that isn't needed any more.
  if (grows?.to === 'self' && ability.price === 'card') {
    const spare = count(state, 'o', isLand) >= 5 && ownMain(state) && state.o.hand.find(isLand);
    return spare ? { extra: { sacIid: spare.iid } } : null;
  }
  if (ability.removes !== 'P1P1') return undefined;
  if (grows) {
    // What dies anyway leaves its counters to the best of the others. Otherwise one counter has to turn a fight around.
    const heirs = creatures(state, 'o').filter(c => c.iid !== card.iid && canTarget(c, card, state) && !isDoomed(c, state));
    if (lost) return heirs.length ? { targets: [bestBy(heirs, c => value(c, state)).iid], urgent: true } : null;
    return ownFights(state).some(f => f.c.iid === card.iid) ? null : aimedAt(trickTarget(card, state, () => ({ power: 1, toughness: 1 }), { legal: c => c.iid !== card.iid }));
  }
  if (does('gainLife')) return lost || (total(incoming(state)) >= state.o.life && total(incoming(state)) < state.o.life + 2 * card.counters.P1P1) ? { urgent: true } : null;
  if (does('draw')) return lost ? { urgent: true } : null;
  if (does('createToken')) {
    if (!ability.sorceryOnly) return lost ? { urgent: true } : null;
    // Thopter Squadron comes apart when something could catch it.
    return card.counters.P1P1 > 1 && creatures(state, 'p').some(b => canBlockDuel(b, card, state.p.bf, state) && getPow(b, state) >= toughnessLeft(card, state)) ? {} : null;
  }
  if (does('discard')) return state.p.hand.length && card.counters.P1P1 > 1 ? { targets: ['p'] } : null;
  if (does('damage')) return aimedAt(shoot(card, state, does('damage').amount, { players: false }));
  return does('regenerate') ? undefined : null;
}

const isDoomed = (c, state) => dying(state).some(d => d.c.iid === c.iid) || (top(state)?.caster === 'p' && Boolean(top(state).targets?.includes(c.iid)));

/** Tries out a use of a scripted ability with each target and each thing to give up. See scriptPlan. */
function abilityPlan(card, state, ability) {
  if (!(ownMain(state) || blocksMade(state) || spareMana(state) || state.stack.length)) return null;
  if (ability.life && state.o.life <= ability.life + 3) return null;
  const otherwise = played(state);
  const now = standing(otherwise);
  const has = op => stepOf(ability, op);
  // Selenia, Conviction, Wayward Soul: they leave only when they would be lost anyway. The better the card, the more that saves.
  const leaves = ['bounce', 'toLibraryTop'].some(op => has(op)?.to === 'self');
  if (leaves && otherwise.o.bf.some(c => c.iid === card.iid)) return null;
  const fuels = abilityFuel(card, state, ability);
  // Goblin Bombardment: enough of them at once win the duel.
  const damage = has('damage');
  if (damage && ability.price && (ability.aim === 'any' || ability.aim === 'player') && !ability.cost?.tap && !ability.mana
    && payersFor(card, ability, state, 'o').length * damage.amount >= state.p.life) return { targets: ['p'], extra: { sacIid: fuels[0][0].iid }, urgent: true };
  const plans = fuels.flatMap(fuel => scriptAims({ ...card, ...ability, moreTargets: undefined }, state).filter(targets => !fuel.some(c => targets.includes(c.iid))).map(targets => {
    const resting = ability.price && ABILITY_PRICES[ability.price].to === 'tapped' ? new Set(fuel.map(c => c.iid)) : new Set();
    const spent = new Set([...fuel.map(c => c.iid).filter(iid => !resting.has(iid)), ...(givesItselfUp(ability) ? [card.iid] : [])]);
    const without = list => list.filter(c => !spent.has(c.iid));
    const item = { id: 'plan', card: { ...card, effect: 'script', steps: ability.steps, aim: ability.aim }, caster: 'o', targets, xVal: 0, isAbility: true, ...(fuel[0] && { sacrificedCard: fuel[0] }) };
    const paid = { ...state, stack: [...state.stack, item], o: { ...state.o, life: state.o.life - (ability.life ?? 0), hand: without(state.o.hand),
      bf: without(state.o.bf).map(c => (c.iid !== card.iid ? (resting.has(c.iid) ? { ...c, tapped: true } : c)
        : { ...c, tapped: c.tapped || tapsFor(ability), ...(ability.removes && { counters: { ...c.counters, [ability.removes]: c.counters[ability.removes] - 1 } }) })) } };
    let gain = standing(played(paid)) - now;
    if (has('mill')) gain += targets[0] === 'p' ? 8 * Math.max(0, getPow(fuel[0] ?? card, state)) : 0;
    // A better card in hand than the one that it cost.
    if (has('regrow') && isCre(fuel[0] ?? {})) gain += (presence(state.o.gy.find(c => c.iid === targets[0]), state) - presence(fuel[0], state)) / 2;
    if (has('gainLife') && state.o.life <= 6) gain += 30;
    if (leaves) gain += worthOf(card, state) / 2;
    return { targets, fuel, gain };
  }));
  const best = bestBy(plans, p => p.gain);
  if (!(best?.gain >= MIN_SCRIPT_GAIN)) return null;
  return { targets: best.targets, extra: { ...(best.fuel[0] && { sacIid: best.fuel[0].iid }), ...(best.fuel[1] && { sacIid2: best.fuel[1].iid }) }, urgent: !ownMain(state) };
}

/**
 * Dream Halls: in its own main phase, the AI casts the biggest creature that it can't pay for, by discarding the
 * cheapest card that shares a color with it and is worth less.
 */
export function hallsPlan(state) {
  if (!ownMain(state)) return null;
  for (const card of state.o.hand.filter(isCre).sort((a, b) => b.cmc - a.cmc)) {
    const spare = hallsCards(state, 'o', card).filter(c => c.cmc < card.cmc).sort((a, b) => a.cmc - b.cmc)[0];
    if (spare && castableNow(card, state, 'o') && !buildTapActions(state, applyCostTax(card.cost, card, state)).affordable) return { type: 'CAST_SPELL', who: 'o', iid: card.iid, halls: spare.iid };
  }
  return null;
}

/**
 * Invasion Plans, when the AI attacks: it puts each creature of the player's on the attacker that loses the least by it,
 * one that survives the block first, and among those the smallest.
 */
export function invasionBlocks(state) {
  const incoming = state.attackers.map(iid => getBF(state, iid)).filter(Boolean);
  return creatures(state, 'p').map(bl => {
    const foe = bestBy(incoming.filter(at => canBlockDuel(bl, at, state.p.bf, state)),
      at => (getTou(at, state) > getPow(bl, state) ? 100 : 0) - getPow(at, state));
    return foe && { type: 'DECLARE_BLOCKER', blId: bl.iid, attId: foe.iid };
  }).filter(Boolean);
}

/** The Keepers. DuelCore only allows one while the player is ahead in what it looks at. */
function keeperAbility(card, state, ability) {
  if (stepOf(ability, 'destroy')) {
    const victim = bestBy(creatures(state, 'p').filter(c => !hasColor(c, 'B') && canTarget(c, card, state)), c => presence(c, state));
    return victim && (spareMana(state) || beforeAttack(state)) ? { targets: [victim.iid] } : null;
  }
  return spareMana(state) ? {} : null;
}

/**
 * The Licids: one that helps goes on the best of the AI's attackers, and one that harms on the best of the player's
 * creatures. It ends the effect to save the Licid from a spell that is aimed at its creature.
 */
function licidAbility(card, state, ability) {
  const host = [...state.p.bf, ...state.o.bf].find(c => c.enchantments?.some(e => e.iid === card.iid));
  if (stepOf(ability, 'unlicid')) return host && state.stack.some(i => i.caster === 'p' && i.targets?.includes(host.iid)) ? {} : null;
  if (stepOf(ability, 'regenerate')) return host?.controller === 'o' && dying(state).some(d => d.c.iid === host.iid) ? {} : null;
  const step = stepOf(ability, 'licid');
  if (!step) return null;
  const mod = step.mod ?? {};
  const best = (who, wanted = () => true) => bestBy(creatures(state, who).filter(c => c.iid !== card.iid && canTarget(c, card, state) && wanted(c)), c => presence(c, state));
  const keyword = mod.keywords?.[0];
  const harms = mod.cantAttack || mod.cantBlock || mod.givesControl || step.triggers;
  let target;
  if (mod.givesControl) target = best('p', c => presence(c, state) > presence(card, state));
  else if (mod.cantBlock) target = beforeAttack(state) && attackers(state).some(c => c.iid !== card.iid) ? best('p', c => !c.tapped) : null;
  else if (harms) target = best('p', c => !mod.cantAttack || getPow(c, state) >= 2);
  else if (keyword === 'HASTE') target = beforeAttack(state) ? best('o', c => c.summoningSick && getPow(c, state) >= 2 && !hasKw(c, 'HASTE', state)) : null;
  // What gives its creature an edge in combat goes on before the attack, on an attacker that is bigger than the Licid.
  else if (beforeAttack(state) || (step.abilities && spareMana(state))) {
    target = best('o', c => (step.abilities || attackers(state).includes(c)) && getPow(c, state) >= getPow(card, state) && (!keyword || !hasKw(c, keyword, state)));
  }
  const time = harms ? beforeAttack(state) || spareMana(state) : true;
  return target && time ? { targets: [target.iid] } : null;
}

/** One use of a scripted ability that is worth it now, or null. A pump of its own source is planPump's (AI.js). */
function scriptAbility(card, state, ability) {
  const does = op => stepOf(ability, op);
  const costsItself = givesItselfUp(ability);
  const urza = URZA_ABILITIES[card.id]?.(card, state, ability);
  if (urza !== undefined) return urza;
  if (card.id.startsWith('keeper_of_')) return keeperAbility(card, state, ability);
  if (does('licid') || does('unlicid') || card.licidForm) return licidAbility(card, state, ability);
  // Volrath's Shapeshifter: a creature in hand that is bigger than what it is now goes on top of the graveyard.
  if (ability.id === 'shifter_discard') return spareMana(state) && state.o.hand.some(c => isCre(c) && getPow(c, state) > getPow(card, state)) ? {} : null;
  if (ARTIFACT_ABILITIES[card.id]) return ARTIFACT_ABILITIES[card.id](card, state, ability);
  const green = greenAbility(card, state, ability); // Before white: Hermit Druid digs too.
  if (green !== undefined) return green;
  const white = whiteAbility(card, state, ability);
  if (white !== undefined) return white;
  const blue = blueAbility(card, state, ability);
  if (blue !== undefined) return blue;
  const black = blackAbility(card, state, ability);
  if (black !== undefined) return black;
  const red = redAbility(card, state, ability);
  if (red !== undefined) return red;
  const own = shadowAbility(card, state, ability) ?? (ability.removes || ability.price ? counterAbility(card, state, ability) : undefined);
  if (own !== undefined) return own || null;
  if (does('grantKeyword')?.to?.whose === 'caster') return rally({ ...card, steps: ability.steps }, state) && { targets: [] };
  // Marsh Lurker gets past everybody for the last points.
  if (does('grantKeyword')?.to === 'self' && ability.price) {
    const past = beforeAttack(state) && attackers(state).includes(card) && blockable(card, state) && !blockable(withBuff(card, { keywords: [does('grantKeyword').keyword] }), state);
    return past && getPow(card, state) >= state.p.life ? { extra: { sacIid: abilityFuel(card, state, ability)[0][0].iid } } : null;
  }
  if (ability.price && does('tapOrUntap')) {
    const targets = state.o.hand.length > 1 && tapTarget(card, state);
    return targets ? { targets, extra: { sacIid: abilityFuel(card, state, ability)[0][0].iid } } : null;
  }
  if (does('toLibraryTop') && ability.aim) {
    const best = spareMana(state) ? bestBy(state.o.gy.filter(isCre), c => presence(c, state)) : null;
    return best && presence(best, state) >= 100 ? { targets: [best.iid] } : null;
  }
  // Wasteland, once there are lands to spare.
  if (ability.aim === 'nonbasicLand') return count(state, 'o', isLand) >= 4 && ownMain(state) ? at(theirLand(card, state, c => SCRIPT_AIMS.nonbasicLand(c))) : null;
  // Mnemonic Sliver: a card for one that is lost anyway.
  if (costsItself && does('draw')) return isDoomed(card, state) ? { urgent: true } : null;
  if (does('loot') || (does('draw') && !ability.aim)) return spareMana(state) && state.o.lib.length > 5 ? {} : null;
  if (ability.price || ability.life || ability.steps.some(s => OUTCOMES.includes(s.op) || ['regrow', 'mill', 'regenerate'].includes(s.op) || s.to?.whose) || ['attacker', 'itsBlocker', 'hurtCreature', 'blocker', 'flyer', 'ownThing', 'player', 'shadowed'].includes(ability.aim) && !does('discard') && !does('tap')) return abilityPlan(card, state, ability);
  // Damage will kill it, or the player has aimed something at it: what it gives up for the ability is lost anyway.
  const aimed = costsItself && top(state)?.caster === 'p' && top(state).targets?.includes(card.iid);
  const doomed = aimed || dying(state).some(d => d.c.iid === card.iid);
  const damage = stepOf(ability, 'damage');
  if (damage) {
    const targets = shoot(card, state, damage.amount, { players: ability.aim === 'any' });
    if (!targets) return null;
    // One that costs the creature is held for a kill that is worth much more than it is, the last damage,
    // or when it is lost anyway. While it waits it keeps the player's small creatures in check.
    const prey = creatures(state, 'p').find(c => c.iid === targets[0]);
    const worthIt = !costsItself || doomed || (prey ? value(prey, state) >= value(card, state) + WORTH_A_CREATURE : state.p.life <= damage.amount);
    if (worthIt) return { targets, urgent: doomed };
    return null;
  }
  if (stepOf(ability, 'gainLife')) return !costsItself || doomed || total(incoming(state)) >= state.o.life ? { urgent: true } : null;
  // Giant Crab hides from what the player has aimed at it.
  const grant = stepOf(ability, 'grantKeyword');
  if (grant?.to === 'self') {
    const hides = grant.keyword === KEYWORDS.SHROUD.id && top(state)?.caster === 'p' && top(state).targets?.includes(card.iid) && !hasKw(card, grant.keyword, state);
    return hides ? { urgent: true } : null;
  }
  const buff = scriptBuff(ability);
  if (buff) {
    const best = trickTarget(card, state, () => buff, { legal: c => c.iid !== card.iid && SCRIPT_AIMS[ability.aim](c, card, state) });
    // Shield Mate gives itself up only for something better, or if it is lost anyway.
    return best && (!costsItself || doomed || value(creatures(state, 'o').find(c => c.iid === best[0]), state) > value(card, state)) ? { targets: best } : null;
  }
  if (stepOf(ability, 'pump')) return null;
  const prevent = stepOf(ability, 'prevent');
  if (prevent) return preventSome(card, state, prevent.amount);
  if (stepOf(ability, 'tap') || stepOf(ability, 'tapOrUntap')) return at(tapTarget(card, state, c => SCRIPT_AIMS[ability.aim](c, card, state)));
  // Mindwhip Sliver: only a small one, with others to go on with.
  if (stepOf(ability, 'discard')) return state.p.hand.length && (!costsItself || (value(card, state) <= 130 && creatures(state, 'o').length > creatures(state, 'p').length + 1)) ? { targets: ['p'] } : null;
  const shrinks = ability.aim === 'creature' && stepOf(ability, 'addCounters')?.counter === 'M1M1';
  if (shrinks) {
    // It kills at once if one counter is enough. With mana to spare it works on the best creature there is.
    const { amount } = stepOf(ability, 'addCounters');
    const prey = creatures(state, 'p').filter(c => canTarget(c, card, state));
    const best = bestBy(prey.filter(c => toughnessLeft(c, state) <= amount), c => value(c, state)) ?? (spareMana(state) ? bestBy(prey, c => value(c, state)) : null);
    return best ? { targets: [best.iid] } : null;
  }
  return !ability.aim && !costsItself && spareMana(state) ? {} : null;
}

const SPELLS = {
  script: scriptSpell,
  // In combat
  bloodLust: (card, state) => trickTarget(card, state, c => ({ power: 4, toughness: -Math.min(4, getTou(c, state) - 1) }), { hits: () => state.p.life <= 12 }),
  pumpXEOT: (card, state, x) => trickTarget(card, state, () => ({ power: x }), { hits: extra => extra >= 4 && state.p.life - extra <= 8 }),
  grantFlyingEOT: (card, state) => evasionTarget(card, state, { keywords: [KEYWORDS.FLYING.id] }),
  tapTarget: (card, state) => tapTarget(card, state),
  pumpAttackersEOT: (card, state) => (state.active === 'o' && blocksMade(state)
    && (totalPower(unblocked(state), state) + unblocked(state).length >= state.p.life
      || ownFights(state).reduce((sum, { c, foes, allies }) => sum + combatOutcome(withBuff(c, { power: 1, toughness: 1 }), foes, allies, state)
        - combatOutcome(c, foes, allies, state), 0) > 40) ? [] : null),
  globalDebuffPower2EOT(card, state) {
    if (state.active !== 'p' || !blocksMade(state)) return null;
    const saved = unblocked(state).reduce((sum, c) => sum + Math.min(2, getPow(c, state)), 0);
    return saved >= 4 || (saved && total(incoming(state)) >= state.o.life) || dying(state).some(d => d.missing <= 2) ? [] : null;
  },
  damageAttackers1(card, state) {
    if (state.active !== 'p' || !(blocksMade(state) || theirPhase(state, PHASE.COMBAT_AFTER_ATTACKERS))) return null;
    return combats(state).some(({ att }) => toughnessLeft(att, state) <= 1 && !isProtectedFromSource(att, card, state)) ? [] : null;
  },
  // Whoever has to attack into blockers that would kill it.
  sirensCall(card, state) {
    if (!theirPhase(state, PHASE.UPKEEP)) return null;
    const guards = creatures(state, 'o').filter(c => !c.tapped);
    const sent = creatures(state, 'p').filter(c => !c.summoningSick && !hasKw(c, KEYWORDS.DEFENDER.id, state));
    const lost = sent.filter(a => guards.some(b => canBlockDuel(b, a, state.o.bf, state) && getPow(b, state) >= toughnessLeft(a, state)));
    return lost.length && totalPower(sent, state) - totalPower(lost, state) < state.o.life - 5 ? [] : null;
  },
  fog: () => null, // planInstantResponse
  // Kept until it saves the AI, or until its life is low and there is mana to spare.
  gainLife3(card, state) {
    if (!isInst(card)) return undefined;
    const damage = total(incoming(state));
    return (damage >= state.o.life && damage < state.o.life + 3) || (spareMana(state) && state.o.life <= 8) ? ['o'] : null;
  },
  // Prevention
  chooseDamageShieldSource(card, state) {
    const hit = bestBy(incoming(state), h => h.damage);
    return hit && (hit.damage >= 4 || total(incoming(state)) >= state.o.life) ? [] : null;
  },
  // Back at the player, or at the creature that deals it. DuelCore picks the strongest one the same way.
  reflectDamage(card, state) {
    const item = top(state);
    if (item) {
      const hit = item.caster === 'p' && !isShielded(item.card, state) ? burnDamage(item.card, item.xVal) ?? 0 : 0;
      return hit >= 3 && item.targets?.some(t => t === 'o' || dying(state).some(d => d.c.iid === t)) ? [] : null;
    }
    if (state.active !== 'p' || !blocksMade(state)) return null;
    const f = bestBy(combats(state).filter(x => !isShielded(x.att, state)), x => getPow(x.att, state) + (x.blocked ? 0 : 1));
    if (!f) return null;
    const hit = getPow(f.att, state);
    const saved = f.blocked ? f.blockers.filter(b => dying(state).some(d => d.c.iid === b.iid)).reduce((sum, b) => sum + value(b, state), 0) : 12 * hit;
    const killed = hit >= toughnessLeft(f.att, state) && !willRegenerate(f.att, state) ? value(f.att, state) : 0;
    return hit > 0 && (saved + killed >= WORTH_LIFE || total(incoming(state)) >= state.o.life) ? [] : null;
  },
  // Three points of toughness for everybody, so it matters whose creatures were about to die.
  hardenAll(card, state) {
    if (top(state)) return dying(state).some(d => d.missing <= card.hardens && value(d.c, state) >= WORTH_LIFE) ? [] : null;
    if (!blocksMade(state)) return null;
    const hardened = changedCreatures(state, isCre, { power: 0, toughness: card.hardens });
    return combatScore(hardened) - combatScore(state) >= WORTH_LIFE ? [] : null;
  },
  // -- Blue cards of Spectral Chaos --
  psychicRipple(card, state) {
    const damage = 2 + count(state, 'p', isEnch);
    return state.p.life <= damage || (ownMain(state) && damage >= 3) ? ['p'] : null;
  },
  // Mana that the player can't use burns them. The AI's own creatures are untapped then.
  daydream(card, state) {
    if (!beforeAttack(state) || !state.ruleset?.manaBurn) return null;
    const [theirs, own] = ['p', 'o'].map(w => creatures(state, w).filter(c => c.tapped).length);
    return state.o.life > own && (state.p.life <= theirs || theirs - own >= 2) ? [] : null;
  },
  sayersInfluence: (card, state) => (ownMain(state) && state.p.lib.length > 1 ? ['p'] : null),
  greatFlood: (card, state) => (ownMain(state) && worthLost(state, c => isCre(c) && !floats(c, state)) >= 90 ? [] : null),
  sift(card, state) {
    const doomed = new Set(dearestArtifacts(state).map(c => c.iid));
    return ownMain(state) && worthLost(state, c => doomed.has(c.iid)) >= 50 ? [] : null;
  },
  // Mana for a card that is out of reach. See planBoost.
  manaExplosion: () => null,
  multichannel: () => null,
  dawnOfTheDead: (card, state) => (ownMain(state) && state.o.gy.filter(isCre).length - state.p.gy.filter(isCre).length >= 2 ? [] : null),
  healingPotion(card, state) {
    const saved = dying(state).find(d => d.missing <= 3 && value(d.c, state) >= 60 && canTarget(d.c, card, state));
    return saved ? [saved.c.iid] : state.o.life <= 10 && ownMain(state) ? [] : null;
  },
  copyChaos: (card, state) => first(bestBy([...state.o.bf, ...state.p.bf].filter(c => isChaotic(c) && c.id && !(isLegendary(c) && c.controller === 'o')
    && (isCre(c) ? value(c, state) >= 60 : !isLand(c) && enchantmentWish({ ...getCardById(c.id), ...c.copyValues, iid: card.iid, controller: 'o' }, state) !== null)), c => worthOf(c, state))),
  // Ten life and a card for each, so they have to be big.
  massResurrection(card, state) {
    const back = state.o.gy.filter(isCre);
    const power = back.reduce((sum, c) => sum + (c.power ?? 0), 0);
    return ownMain(state) && back.length && power >= 4 * back.length && powerOf(state, 'o') + power > powerOf(state, 'p') ? [] : null;
  },
  afterlife(card, state) {
    const rise = who => state[who].gy.filter(isCre).reduce((sum, c) => sum + presence(c, state), 0);
    return ownMain(state) && rise('o') - rise('p') + worthLost(state, isCre) >= 100 ? [] : null;
  },
  massUnsummon: (card, state) => (ownMain(state) && worthLost(state, isCre) >= 110 ? [] : null),
  // -- Black cards of Spectral Chaos --
  // Mana for something blue. See planBoost.
  cremation: () => null,
  // -- The hard cards of Spectral Chaos --
  changeling: (card, state) => bestCopy(state),
  mimic(card, state) {
    const best = bestBy([...state.o.bf, ...state.p.bf].filter(c => !isCre(c) && (isArt(c) || isLand(c))), c => (isArt(c) ? 10 : 0) + (c.cmc ?? 0));
    return best ? [best.iid] : [];
  },
  polymorph(card, state) {
    const plan = ownMain(state) || spareMana(state) ? polymorphPlan(card, state) : null;
    return plan?.gain >= 70 ? [plan.iid] : null;
  },
  fusion(card, state) {
    const plan = ownMain(state) ? fusionPlan(card, state) : null;
    return plan?.gain >= 40 ? plan.pair : null;
  },
  stuntDouble(card, state) {
    const plan = standInPlan(card, state);
    return plan?.gain >= 40 ? [plan.iid] : null;
  },
  // Whoever has the worse seat wants the other one.
  spectralChaos: (card, state) => (ownMain(state) && standing(tradedPlaces(state)) - standing(state) >= 150 ? [] : null),
  highTreason(card, state) {
    if (!theirPhase(state, PHASE.COMBAT_AFTER_ATTACKERS)) return null;
    const best = bestBy(combats(state).map(f => f.att).filter(c => canTarget(c, card, state)), c => getPow(c, state));
    return best && (getPow(best, state) >= 3 || getPow(best, state) >= state.p.life) ? [best.iid] : null;
  },
  // Saves a creature that would die in its fight: it leaves combat itself, or its only blocker does.
  battleSwap(card, state) {
    if (!blocksMade(state)) return null;
    const saved = dying(state).filter(d => value(d.c, state) >= 45 && (state.active === 'p' || (d.foes?.length === 1 && canTarget(d.foes[0], card, state)))).map(d => (state.active === 'p' ? d.c : d.foes[0]));
    return first(bestBy(saved, c => value(c, state)));
  },
  pipe(card, state) {
    const item = top(state);
    const plan = item?.caster === 'p' && !item.isAbility && retargets(state, item).length ? pipePlan(state, item) : null;
    return plan?.gain >= 60 ? [item.id] : null;
  },
  // The player taps a creature to attack with it, and a land for its mana.
  semaphore(card, state) {
    if (!ownMain(state)) return null;
    const [best, second] = state.p.bf.filter(c => !c.tapped && !hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, state) && (isLand(c) || hasTapAbility(c) || (isCre(c) && getPow(c, state) > 0 && !hasKw(c, KEYWORDS.VIGILANCE.id, state) && !hasKw(c, KEYWORDS.DEFENDER.id, state))))
      .sort((a, b) => worthOf(b, state) - worthOf(a, state));
    return second ? [best.iid, second.iid] : null;
  },
  maneuvers(card, state) {
    if (raiding(state)) return drawnIn(state).length ? [] : null;
    if (!theirPhase(state, PHASE.COMBAT_AFTER_ATTACKERS)) return null;
    const open = { ...state, turnState: { ...state.turnState, noEvasion: true } };
    const guards = creatures(state, 'o').filter(c => !c.tapped);
    return combats(state).some(({ att }) => !guards.some(b => canBlockDuel(b, att, state.o.bf, state)) && guards.some(b => canBlockDuel(b, att, state.o.bf, open) && combatOutcome(b, [att], [], open) >= 40)) ? [] : null;
  },
  rearrange: (card, state) => (ownMain(state) && aurasWorn(state).reduce((sum, a) => sum + Math.max(0, rearranged(state, a.iid).gain), 0) >= 40 ? [] : null),
  mindTwister(card, state) {
    if (!ownMain(state)) return null;
    const [own, foe] = ['o', 'p'].map(who => creatures(state, who).filter(c => !c.enchantments?.length));
    const worth = list => list.reduce((sum, c) => sum + value(c, state), 0);
    return own.length && foe.length && (worth([...own, ...foe]) * own.length) / (own.length + foe.length) - worth(own) >= 45 ? [] : null;
  },
  brainwash(card, state) {
    const best = ownMain(state) && bestBy(creatures(state, 'p').filter(c => canTarget(c, card, state)), c => value(c, state));
    return best && value(best, state) >= 60 ? [best.iid] : null;
  },
  unnaturalSelection: (card, state) => (state.o.lib.length && (ownMain(state) || spareMana(state)) ? [] : null),
  // -- The cards of Spectral Chaos that ask for a choice --
  tribute(card, state) {
    const lost = who => tribute(card, state, who).reduce((sum, c) => sum + givenUp(c, state) - (TRIBUTES[card.id].gainPower ? 6 * getPow(c, state) : 0), 0);
    return ownMain(state) && lost('p') - lost('o') >= 60 ? [] : null;
  },
  landfall: (card, state) => (ownMain(state) && landfallPlan(card, state, landsOver(state)).length ? [] : null),
  unrulySummons: (card, state) => (ownMain(state) ? [] : null),
  deathshriek: (card, state) => (ownMain(state) && worthLost(state, c => isCre(c) && !takesNoDamage(c) && toughnessLeft(c, state) <= 2 && !willRegenerate(c, state)) >= MIN_SWEEP_GAIN ? [] : null),
  satansReward: (card, state) => (ownMain(state) && worthLost(state, isCre) + 12 * (creatures(state, 'o').length - creatures(state, 'p').length) >= 90 ? [] : null),
  spontaneousCombustion: (card, state) => (ownMain(state) && worthLost(state, c => isCre(c) && !takesNoDamage(c) && getPow(c, state) >= Math.max(1, toughnessLeft(c, state))
    && !willRegenerate(c, state)) >= 90 ? [] : null),
  destroyAllArtifacts: (card, state) => (ownMain(state) && worthLost(state, isArt) >= 60 ? [] : null),
  // -- Red cards of Spectral Chaos --
  burnEach(card, state, x) {
    const plan = ownMain(state) ? burnPlan(card, state, burnsOf(card, x, card.way?.kick)) : null;
    return plan && plan.gain >= MIN_BURN_GAIN ? plan.targets : null;
  },
  energyBoost(card, state) {
    const by = count(state, 'o', c => isCre(c) && hasColor(c, 'R'));
    if (!by) return null;
    const boosted = c => state.turnState.boosts?.some(b => b.iid === c.iid);
    return trickTarget(card, state, () => ({ power: by }), { hits: extra => extra >= 3 && state.p.life - extra <= 8, legal: c => hasColor(c, 'R') && getPow(c, state) > 0 && !boosted(c) });
  },
  // Starburst, against burn: it saves a creature, and half of the damage goes to all of them.
  chooseDamageShieldSourceForTarget(card, state) {
    const item = top(state);
    if (item?.caster !== 'p' || isCre(item.card)) return null;
    const half = c => Math.floor(burnOn(item, c.iid) / 2);
    const plans = dying(state).filter(d => canTarget(d.c, card, state) && toughnessLeft(d.c, state) > half(d.c)).map(({ c }) => ({
      c, gain: value(c, state) + worthLost(state, x => isCre(x) && !takesNoDamage(x) && toughnessLeft(x, state) <= half(c)),
    }));
    const best = bestBy(plans, p => p.gain);
    return best?.gain >= 110 ? [best.c.iid] : null;
  },
  // -- Multicolor cards of Spectral Chaos --
  naturalDefenses(card, state) {
    const saved = bestOf(ownDying(state, c => canTarget(c, card, state)).filter(d => d.missing <= Math.max(0, getTou(d.c, state)) && value(d.c, state) >= 100).map(d => d.c), state);
    return first(saved) ?? (top(state) ? null : trickTarget(card, state, c => ({ power: 1, toughness: Math.max(0, getTou(c, state)) })));
  },
  rampageAttackers(card, state) {
    if (state.active !== 'o' || !blocksMade(state)) return null;
    const stronger = changedCreatures(state, c => c.attacking, { power: 1, keywords: [KEYWORDS.TRAMPLE.id] });
    return combatScore(stronger) - combatScore(state) >= 40 || unblocked(state).length >= 3 || totalPower(unblocked(stronger), stronger) >= state.p.life ? [] : null;
  },
  // Mana for something else. See planBoost.
  antimana: () => null,
  lifegeyser: (card, state) => (ownMain(state) && state.o.life <= 8 && lifeLead(state) < 0 ? [] : null),
  // It counts what each side can keep.
  totalRecall(card, state) {
    if (!ownMain(state)) return null;
    const more = (who, held) => Math.min(state[who].gy.length, Math.max(0, 8 - held));
    return more('o', state.o.hand.length - 1) - more('p', state.p.hand.length) >= 3 ? [] : null;
  },
  destroyEverything: (card, state) => (ownMain(state) && worthLost(state, () => true) >= 180 ? [] : null),
  returnEverything: (card, state) => (ownMain(state) && worthLost(state, () => true) >= 180 ? [] : null),
  resonance: (card, state, x) => (ownMain(state) && resonanceGain(state, x) >= MIN_SWEEP_GAIN ? [] : null),
  destroyThenSacrifice: (card, state, x) => (ownMain(state) ? fizzlePlan(card, state, x)?.targets ?? null : null),
  alterLand: (card, state, x) => (ownMain(state) ? alterPlan(card, state, x)?.targets ?? null : null),
  // Tempest: Auras of either side, and small flyers.
  tempest(card, state) {
    if (!quiet(state)) return null;
    const auras = [...creatures(state, 'p'), ...creatures(state, 'o')].flatMap(c => c.enchantments ?? []).map(e => [...state.p.bf, ...state.o.bf].find(c => c.iid === e.iid)).filter(Boolean)
      .reduce((sum, a) => sum + (a.controller === 'p' ? 1 : -1) * worthOf(a, state), 0);
    return auras + worthLost(state, c => isCre(c) && flies(c, state) && !takesNoDamage(c) && toughnessLeft(c, state) <= 1) >= 80 ? [] : null;
  },
  handOfAnubis: (card, state) => first(bestOf(ownDying(state, c => !c.isToken && value(c, state) >= 150 && canTarget(c, card, state)).map(d => d.c), state)),
  pumpAllBlack(card, state) {
    if (!blocksMade(state)) return null;
    return combatScore(changedCreatures(state, c => isCre(c) && hasColor(c, 'B'), { power: 2, toughness: 2 })) - combatScore(state) >= 60 ? [] : null;
  },
  // After the attack: what attacked can block again, and the player's lands stay tapped until they untap.
  massTwiddle: (card, state) => (ownMain(state) && state.phase === PHASE.MAIN_2 && creatures(state, 'p').length
    && powerOf(state, 'o', c => c.tapped) >= powerOf(state, 'o', c => !c.tapped) + 3 ? [] : null),
  imprisonCreature: (card, state) => first(bestBy(creatures(state, 'p').filter(c => scoreThreat(c, state) >= 4 && canTarget(c, card, state)), c => value(c, state))),
  copyEnchantment: (card, state) => first(bestBy(copiesWanted(card, state), c => worthOf(c, state))),
  // Only planBoost has a use for it.
  spectralShift: () => null,
  colorHack: (card, state) => first(bestHack(card, state)),
  // Some Enchanted Evening: when doubling every enchantment is good for the AI's side.
  doubleText: (card, state) => (ownMain(state) && !inPlay(state, 'o', card.id) && !inPlay(state, 'p', card.id)
    && boardLead(eveningFalls(withCard(card.id, state))) - boardLead(state) >= 30 ? [] : null),
  magicMarker: (card, state) => (ownMain(state) ? first(bestMark(card, state)) : null),
  // A body worth exiling, of those the one it would miss the least.
  phoenix: (card, state) => (sizeFrom(phoenixFuel(state) ?? { power: 0 }) >= 3 ? [] : null),
  alabasterPotionChoice: (card, state) => (state.o.life <= 10 && ownMain(state) ? ['o'] : null),
  guardianAngel: (card, state, x) => first(dying(state).find(d => d.missing <= x)?.c),

  // Both sides
  earthquake: (card, state, x) => (sweepGain(state, x, SWEEP.earthquake(state)) >= MIN_SWEEP_GAIN ? [] : null),
  hurricane: (card, state, x) => (sweepGain(state, x, SWEEP.hurricane(state)) >= MIN_SWEEP_GAIN ? [] : null),
  inferno6: (card, state) => (sweepGain(state, 6, SWEEP.inferno6()) >= MIN_SWEEP_GAIN ? [] : null),
  destroyAllLands(card, state) {
    const power = who => creatures(state, who).reduce((sum, c) => sum + value(c, state), 0);
    return power('o') >= power('p') + 80 && count(state, 'p', isLand) >= count(state, 'o', isLand) - 2 ? [] : null;
  },
  destroyPlains: (card, state) => (landsOf(state, 'p', 'Plains') > landsOf(state, 'o', 'Plains') + 1 ? [] : null),
  destroyIslands: (card, state) => (landsOf(state, 'p', 'Island') > landsOf(state, 'o', 'Island') + 1 ? [] : null),
  destroyForests: (card, state) => (landsOf(state, 'p', 'Forest') > landsOf(state, 'o', 'Forest') + 1 ? [] : null),
  balance(card, state) {
    const lead = 2 * (creatures(state, 'p').length - creatures(state, 'o').length) + state.p.hand.length - (state.o.hand.length - 1)
      + count(state, 'p', isLand) - count(state, 'o', isLand);
    return lead >= 2 ? [] : null;
  },
  timetwister: (card, state) => (state.o.hand.length - 1 <= state.p.hand.length ? [] : null),
  wheelOfFortune: (card, state) => (state.o.hand.length - 1 <= state.p.hand.length ? [] : null),
  // As many cards, but new ones. For a hand of lands and of what it can't pay for soon.
  windsOfChange(card, state) {
    const others = state.o.hand.filter(c => c.iid !== card.iid);
    const lands = count(state, 'o', isLand);
    const useless = others.filter(c => (isLand(c) ? lands >= 5 : c.cmc > lands + 1)).length;
    return others.length >= 2 && useless * 2 > others.length ? [] : null;
  },
  mindBomb: (card, state) => ((state.p.life <= 3 && state.o.life > 3) || (state.o.life > 10 && lifeLead(state) > 3) ? [] : null),
  callFromTheGrave: (card, state) => (state.o.life > 9 && [...state.o.gy, ...state.p.gy].some(isCre) ? [] : null),

  // At the player
  returnArtifacts: (card, state) => (state.p.bf.filter(isArt).reduce((sum, c) => sum + c.cmc, 0) >= 3 ? ['p'] : null),
  manaShort: (card, state) => (theirPhase(state, PHASE.UPKEEP) && count(state, 'p', c => isLand(c) && !c.tapped) >= 3 ? ['p'] : null),
  discardX: (card, state) => (state.p.hand.length ? [] : null),
  drawX: (card, state, x) => (state.o.lib.length > x + 3 && state.o.hand.length + x <= 9 ? ['o'] : null),
  winterBlastTapX: clearsTheWay,
  tapXCreatures: clearsTheWay,
  ashesToAshes(card, state) {
    const best = exiled(card, state);
    return state.o.life > 8 && best.length === 2 && scoreThreat(best[0], state) >= 4 ? [best[0].iid] : null;
  },
  destroyWall: (card, state) => first(bestBy(creatures(state, 'p').filter(c => c.subtype?.includes('Wall') && canTarget(c, card, state)), c => value(c, state))),
  detonate: (card, state, x) => first(bestBy(state.p.bf.filter(c => isArt(c) && c.cmc === x && canTarget(c, card, state)), c => worthOf(c, state))),

  // Copies of the best creature there is, on either side
  clone: (card, state) => bestCopy(state),
  vesuvanEtbCopy: (card, state) => bestCopy(state),
  // It costs {U}{U} every turn, so only for a creature worth that, and one at a time.
  danceOfManyCopy: (card, state) => (inPlay(state, 'o', card.id) ? null : bestCopy(state, c => !c.isToken && value(c, state) >= WORTH_LIFE && canTarget(c, card, state))),
  oubliettePhaseOut: (card, state) => first(bestBy(creatures(state, 'p').filter(c => scoreThreat(c, state) >= 4 && canTarget(c, card, state)), c => value(c, state))),

  // Words and colors
  textSwapLandtype(card, state) {
    const to = usefulWalk(state);
    const walker = c => walkOf(c) && !hasKw(c, to, state) && landsOf(state, 'p', LANDWALKS[walkOf(c)]) === 0;
    return beforeAttack(state) && to ? first(bestBy(attackers(state).filter(c => walker(c) && canTarget(c, card, state)), c => getPow(c, state))) : null;
  },
  textSwapColor: (card, state) => first(state.o.bf.find(c => misworded(c, state) && canTarget(c, card, state))),
  colorLace: (card, state) => (card.laceColor ? lace(card, state) : anyLace(card, state)?.aim ?? null),

  // The five that paint creatures for a turn, for the same reasons as the laces.
  recolorTargets(card, state) {
    const aim = lace({ ...card, laceColor: card.becomes }, state);
    return aim && creatures(state, 'o').concat(creatures(state, 'p')).some(c => c.iid === aim[0]) ? aim : null;
  },

  destroyColorOrReturnLand(card, state) {
    const { color, land } = card.strikes;
    const may = c => canTarget(c, card, state);
    const best = bestBy(state.p.bf.filter(c => hasColor(c, color) && may(c)), c => worthOf(c, state));
    if (best && worthOf(best, state) >= 60) return [best.iid];
    // Early on, a land back in hand is a turn lost.
    return ownMain(state) && count(state, 'p', isLand) <= 4 ? first(state.p.bf.find(c => isLandOf(c, land) && may(c))) : null;
  },
  destroyAllOfType: (card, state) => (worthLost(state, c => isOfType(c, card.destroysType)) >= MIN_SWEEP_GAIN ? [] : null),
  hellfire(card, state) {
    const dies = c => isCre(c) && !hasColor(c, 'B');
    const died = [...state.o.bf, ...state.p.bf].filter(dies).length;
    return state.o.life - died - 3 >= 5 && worthLost(state, dies) >= 100 ? [] : null;
  },
  exileTwoArtifacts(card, state) {
    const best = exiledArtifacts(card, state);
    return best.length === 2 ? best.map(c => c.iid) : null;
  },
  // Each land costs its controller a point of life, or is gone.
  cleansing: (card, state) => (state.o.life > 8 && lifeLead(state) >= 0 && count(state, 'p', isLand) >= count(state, 'o', isLand) ? [] : null),
  fireAndBrimstone(card, state) {
    if (state.active !== 'p' || !state.turnState.attackedThisCombat?.length) return null;
    const wins = state.p.life <= 4 && state.o.life > 4;
    return wins || (spareMana(state) && state.o.life > 8 && lifeLead(state) >= 0) ? ['p'] : null;
  },
  // Frees the AI's creatures of what the player put on them, if it loses nothing much of its own.
  removeEnchantments(card, state) {
    const bad = creatures(state, 'o').flatMap(c => c.enchantments ?? []).filter(e => e.controller === 'p').length;
    return bad > count(state, 'o', isEnch) ? [] : null;
  },
  recallCards: () => [],
  transmute: (card, state) => (transmutePlan(state, null, card.cost) ? [] : null),

  // The player's attack
  noAttacksThisTurn(card, state) {
    if (!theirPhase(state, PHASE.UPKEEP)) return null;
    const power = powerOf(state, 'p', c => !hasKw(c, KEYWORDS.DEFENDER.id, state));
    return power >= state.o.life || power >= powerOf(state, 'o') + 4 ? [] : null;
  },
  disharmony: (card, state) => (theirPhase(state, PHASE.COMBAT_AFTER_ATTACKERS)
    ? first(bestBy(combats(state).map(f => f.att).filter(c => getPow(c, state) >= 3 && canTarget(c, card, state)), c => value(c, state))) : null),
  // The AI's own
  unblockableTarget(card, state) {
    const able = raiders(state).filter(c => blockable(c, state) && canTarget(c, card, state));
    const best = bestBy(able, c => getPow(c, state));
    return best && (getPow(best, state) >= 4 || getPow(best, state) >= state.p.life) ? [best.iid] : null;
  },
  rapidFire(card, state) {
    const quick = c => withBuff(c, { keywords: [KEYWORDS.FIRST_STRIKE.id] });
    const guards = creatures(state, 'p').filter(b => !b.tapped);
    const gains = raiders(state).filter(c => canTarget(c, card, state)).map(c => ({ iid: c.iid, gain: Math.max(0, ...guards
      .filter(b => canBlockDuel(b, c, state.p.bf, state)).map(b => combatOutcome(quick(c), [b], [], state) - combatOutcome(c, [b], [], state))) }));
    const best = bestBy(gains, g => g.gain);
    return best?.gain >= 40 ? [best.iid] : null;
  },
  // Kills what has less power than damage, or no power at all.
  switchPT(card, state) {
    const doomed = creatures(state, 'p').filter(c => getPow(c, state) <= (c.damage || 0) && canTarget(c, card, state) && value(c, state) >= 90);
    if (doomed.length) return first(bestBy(doomed, c => value(c, state)));
    const swap = c => getTou(c, state) - getPow(c, state);
    return trickTarget(card, state, c => ({ power: swap(c), toughness: -swap(c) }), { hits: extra => extra >= 3 });
  },
  grantIslandwalkX(card, state, x) {
    if (!beforeAttack(state) || !landsOf(state, 'p', 'Island')) return null;
    const best = stoppable(state).filter(c => canTarget(c, card, state)).slice(0, x);
    const power = totalPower(best, state);
    return best.length && (power >= 4 || power >= state.p.life) ? best.map(c => c.iid) : null;
  },

  // The Glyphs, for a Wall that has blocked something.
  glyphOfDelusion: (card, state) => (spareMana(state)
    ? first(bestBy(creatures(state, 'p').filter(c => c.tapped && getPow(c, state) >= 2 && blockedByWall(state, c.iid) && canTarget(c, card, state)), c => value(c, state))) : null),
  glyphOfDoom: (card, state) => wallsAtWork(card, state, foes => foes.filter(c => !dies(c, state)).reduce((sum, c) => sum + value(c, state), 0), 90),
  glyphOfLife: (card, state) => wallsAtWork(card, state, foes => totalPower(foes, state), state.o.life <= 10 ? 2 : 5),
  glyphOfReincarnation(card, state) {
    // The player gets back the worst creature of the graveyard for each.
    const gain = wall => state.turnState.fights.filter(f => f.blId === wall.iid).map(f => state.p.bf.find(c => c.iid === f.attId)).filter(Boolean)
      .reduce((sum, c) => sum + value(c, state) - Math.min(...[c, ...state.p.gy.filter(isCre)].map(x => presence(x, state))), 0);
    const best = quiet(state) && state.turnState.fights && bestBy(creatures(state, 'o').filter(c => isWall(c) && canTarget(c, card, state)), gain);
    return best && gain(best) >= 60 ? [best.iid] : null;
  },

  // Everything rises from both graveyards, two turns later.
  hallowsEve: (card, state) => (risen(state, 'o') - risen(state, 'p') >= 100 ? [] : null),
  backdraft(card, state) {
    const worst = Math.max(0, ...(state.turnState.sorceries ?? []).filter(x => x.who === 'p').map(x => x.damage));
    return worst >= 4 || Math.floor(worst / 2) >= state.p.life ? [] : null;
  },
  // The AI has life to spare, and its best creatures haven't.
  martyrdom(card, state) {
    const saved = martyrsFor(state);
    return saved.length && saved.reduce((sum, d) => sum + value(d.c, state), 0) >= WORTH_LIFE ? [] : null;
  },
  moveAura(card, state) {
    if (!ownMain(state) && !spareMana(state)) return null;
    const best = bestBy([...state.o.bf, ...state.p.bf].filter(c => canTarget(c, card, state) && newHostsFor(state, c.iid).length), c => movingGain(state, c.iid));
    return best && movingGain(state, best.iid) >= 60 ? [best.iid] : null;
  },
  eureka(card, state) {
    const big = state.o.hand.filter(c => eurekaFits(c) && c.cmc >= 4);
    return big.length >= 2 || big.some(c => c.cmc > count(state, 'o', isLand) + 1) ? [] : null;
  },
  // Lets an attacker past its blocker.
  falseOrders(card, state) {
    if (state.active !== 'o' || !blocksMade(state)) return null;
    const freed = combats(state).filter(f => f.blockers.length === 1 && canTarget(f.blockers[0], card, state))
      .map(({ att, blockers }) => ({ iid: blockers[0].iid, gain: (getPow(att, state) >= state.p.life ? 1000 : 12 * getPow(att, state)) - combatOutcome(att, blockers, [], state) }));
    const best = bestBy(freed, f => f.gain);
    return best?.gain >= 50 ? [best.iid] : null;
  },
  juxtapose(card, state) {
    const gain = is => {
      const [own, foe] = ['o', 'p'].map(who => bestBy(state[who].bf.filter(is), c => 1000 * (c.cmc ?? 0) - worthOf(c, state)));
      return own && foe ? worthOf(foe, state) - worthOf(own, state) : 0;
    };
    return gain(isCre) + gain(isArt) >= 80 ? [] : null;
  },
  orcishCatapult(card, state, x) {
    const weak = who => creatures(state, who).filter(c => toughnessLeft(c, state) <= 2).length;
    return x >= 2 && weak('p') >= 2 && creatures(state, 'p').length >= 2 * creatures(state, 'o').length ? [] : null;
  },
  // The best body there is comes back, which may be the same creature.
  reincarnation(card, state) {
    const best = bestOf(ownDying(state, c => canTarget(c, card, state)).map(d => d.c), state);
    const body = best && bestBy([...(best.isToken ? [] : [best]), ...state.o.gy.filter(isCre)], c => presence(c, state));
    return body && presence(body, state) >= 130 ? [best.iid] : null;
  },
  stitchTogether: (card, state, x) => (x >= 2 ? [] : null),
  payLifeToEnter: (card, state) => (raceSize(state, mostToEnter(state, card, 'o')) >= 3 ? [] : null),
  // Its own cost taps four of them.
  fellForests: (card, state) => (mostToEnter(state, card, 'o') - 4 >= 3 ? [] : null),

  // One blocker or more has to guess whom it stops.
  camouflage: (card, state) => (raiders(state).length >= 2 && raiders(state).some(c => blockable(c, state)) ? [] : null),
  fallingStar(card, state) {
    if (!ownMain(state)) return null;
    const harm = c => value(c, state) * (toughnessLeft(c, state) <= 3 && !willRegenerate(c, state) ? 1 : 0.25);
    const best = bestBy(creatures(state, 'p').filter(c => !isProtectedFromSource(c, card, state)), harm);
    return best && harm(best) >= 100 ? [best.iid] : null;
  },
  // Half of the player's life is more than half of its own.
  subgame: (card, state) => (ownMain(state) && lifeLead(state) <= -4 && state.o.lib.length >= 15 && state.o.lib.length >= state.p.lib.length - 5 ? [] : null),
  // As soon as the player has untapped, so that these lands are missing all turn.
  command: (card, state) => (theirPhase(state, PHASE.UPKEEP) && state.p.hand.length >= 2 && count(state, 'p', c => isLand(c) && !c.tapped) >= 2 ? [] : null),

  // Fork and Copy Spell. The copy works for the AI, so it has to be a spell without a target.
  forkSpell(card, state) {
    const item = top(state);
    return item?.caster === 'p' && !item.isAbility && WORTH_A_COPY.has(item.card.effect) ? [item.id] : null;
  },
  destroyChaotic(card, state) {
    const best = bestBy(state.p.bf.filter(c => isChaotic(c) && canTarget(c, card, state)), c => worthOf(c, state));
    return best && worthOf(best, state) >= 60 ? [best.iid] : null;
  },
  // It does more to the player than to a creature, once it is big enough to matter.
  chaosCurse(card, state) {
    const harm = chaosHarm(state, 'p');
    if (!harm) return null;
    if (harm >= state.p.life) return ['p'];
    const killed = bestBy(creatures(state, 'p').filter(c => canTarget(c, card, state) && !willRegenerate(c, state) && toughnessLeft(c, state) <= harm), c => value(c, state));
    if (killed && value(killed, state) >= 100) return [killed.iid];
    return harm >= 4 ? ['p'] : null;
  },
  // Never worth it on its own.
  metamorphosis: () => null,
  untapAllOwnLands: () => null,
  addManaFromSacrificedValue: () => null,
  // Mana, only for something that needs it: see planBoost.
  drainPower: () => null,
  energyTap: () => null,
  // The rest of the mana comes from life, and planMain pays it.
  channel(card, state) {
    if (!ownMain(state)) return null;
    const lands = count(state, 'o', c => isLand(c) && !c.tapped) - card.cmc;
    return state.o.hand.some(c => c.iid !== card.iid && !isLand(c) && !/X/.test(c.cost) && c.cmc >= 4 && c.cmc > lands
      && c.cmc - lands <= state.o.life - 8 && (isCre(c) || isArt(c))) ? [] : null;
  },
};

// They give their caster something, whoever that is.
const WORTH_A_COPY = new Set(['drawX', 'extraTurn', 'discardX', 'syphonSoul', 'eternalFlameDrain']);
const risen = (state, who) => state[who].gy.filter(isCre).reduce((sum, c) => sum + presence(c, state), 0);
/** Nameless Race: the life the AI pays for it, at most `most`. */
const raceSize = (state, most) => Math.max(0, Math.min(most, state.o.life - 8, 7));
/** Blood of the Martyr: the dying whose damage the AI can take, the best of them first. */
function martyrsFor(state) {
  const item = top(state);
  let left = state.o.life - total(incoming(state)) - 6;
  return dying(state).sort((a, b) => value(b.c, state) - value(a.c, state)).filter(d => {
    const damage = item ? burnDamage(item.card, item.xVal) ?? 0 : totalPower(d.foes, state);
    if (damage > left) return false;
    left -= damage;
    return true;
  });
}

/** Enchantment Alteration: what the AI gains by moving this Aura, and where it goes. */
function movedAura(state, iid) {
  const host = [...state.o.bf, ...state.p.bf].find(c => c.enchantments?.some(e => e.iid === iid));
  const record = host?.enchantments.find(e => e.iid === iid);
  const places = newHostsFor(state, iid);
  if (!record || !isCre(host) || !places.length) return { gain: 0, to: places[0]?.iid };
  const of = who => places.filter(c => c.controller === who);
  const worst = list => bestBy(list, c => -value(c, state));
  const best = list => bestBy(list, c => value(c, state));
  const plan = (to, gain) => ({ gain: to ? gain(to) : 0, to: to?.iid ?? places[0].iid });
  if (record.mod?.givesControl) {
    // The player keeps a creature with it anyway, so it should be a bad one. The AI wants the best.
    return record.controller === 'p' ? plan(worst(places), to => value(host, state) - value(to, state)) : plan(best(of('p')), to => value(to, state) - value(host, state));
  }
  const bare = { ...host, enchantments: host.enchantments.filter(e => e !== record) };
  const change = value(host, state) - value(bare, state);
  // What the player put on the AI's creature to harm it goes back.
  if (record.controller === 'p' && host.controller === 'o') return plan(best(of('p')), () => value(host, state) * 0.4 - change);
  // What the player put on their own creature to help it.
  if (record.controller === 'p' && change > 0) return plan(best(of('o')), () => 2 * change);
  return plan(null);
}
const movingGain = (state, iid) => movedAura(state, iid).gain;

const isWall = c => isCre(c) && isOfType(c, 'Wall');
// The AI's Wall whose foes are worth the most to it now that blocks are made, if they are worth `enough`.
function wallsAtWork(card, state, worth, enough) {
  if (state.active !== 'p' || !blocksMade(state)) return null;
  const at = ownFights(state).filter(f => isWall(f.c) && canTarget(f.c, card, state)).map(f => ({ iid: f.c.iid, gain: worth(f.foes) }));
  const best = bestBy(at, w => w.gain);
  return best?.gain >= enough ? [best.iid] : null;
}
const dies = (c, state) => ownFights(state).some(f => foreseeCombat(f.c, f.foes, f.allies, state).some(r => r.foe === c && r.attDies));

// What the player would lose more than the AI, if all of these died.
const worthLost = (state, dies) => ['p', 'o'].map(who => state[who].bf.filter(dies).reduce((sum, c) => sum + worthOf(c, state), 0)).reduce((theirs, own) => theirs - own);
const exiledArtifacts = (card, state) => state.p.bf.filter(c => isArt(c) && canTarget(c, card, state))
  .sort((a, b) => worthOf(b, state) - worthOf(a, state)).slice(0, 2);
// The attackers that the player could block, the strongest first.
const stoppable = state => attackers(state).filter(c => blockable(c, state)).sort((a, b) => getPow(b, state) - getPow(a, state));

// Spells that only hit what has a certain color, or hasn't.
const FAILS_AGAINST = {
  destroyBlueOrCounter: color => color !== 'U',
  destroyRedOrCounter: color => color !== 'R',
};
// Whether a spell or ability can't touch what has this color.
const failsOn = (item, color) => (/nonBlack/i.test(item.card.restriction ?? '') ? color === 'B' : FAILS_AGAINST[item.card.effect]?.(color));
const HUNTS = { destroyBlack: 'B', destroyBlackCreature: 'B', destroyBlueCreature: 'U', destroyRed: 'R' };

// Lifelace and the others. The new color lasts, so it is a spell to save something or to turn a card on.
function lace(card, state) {
  const color = card.laceColor;
  const item = top(state);
  if (item) {
    // Out of reach of a spell that looks at colors: "destroy target nonblack creature".
    const aim = item.caster === 'p' ? item.targets?.[0] : null;
    const aimed = state.o.bf.find(c => c.iid === aim) ?? state.stack.find(i => i.id === aim && i.caster === 'o')?.card;
    if (aimed && failsOn(item, color) && !hasColor(aimed, color) && worthOf(aimed, state) >= 60) return [aim];
  }
  // A Circle of Protection stops it after that.
  if (state.o.bf.some(c => c.damageShieldColors?.includes(color)) && richEnough(state, card.cmc + 1)) {
    const hit = bestBy(incoming(state).filter(h => !hasColor(h.source, color)), h => h.damage);
    if (hit && (hit.damage >= 3 || total(incoming(state)) >= state.o.life)) return [item?.card.iid === hit.source.iid ? item.id : hit.source.iid];
  }
  // Prey for Northern Paladin and the like.
  if (ownMain(state) && creatures(state, 'o').some(c => HUNTS[c.activated?.effect] === color && isReady(c, state))) {
    const prey = bestBy(creatures(state, 'p').filter(c => !hasColor(c, color) && canTarget(c, card, state) && value(c, state) >= WORTH_LIFE), c => value(c, state));
    return first(prey);
  }
  return null;
}
// Page's Lace: whichever color helps.
const anyLace = (card, state) => ['W', 'U', 'B', 'R', 'G'].map(color => ({ color, aim: lace({ ...card, laceColor: color }, state) })).find(l => l.aim) ?? null;
const phoenixFuel = state => bestBy(state.o.gy.filter(isCre), c => 1000 * sizeFrom(c) - presence(c, state));
// More than four mana at once rarely have a use.
const cremationFuel = state => bestBy(state.o.gy.filter(c => isCre(c) && fuelIn(c) > 0), c => 1000 * Math.min(4, fuelIn(c)) - presence(c, state));
/** What this combat brings the AI, with the blocks that were made: creatures, and damage to either player. */
function combatScore(state) {
  const loose = totalPower(unblocked(state), state);
  const hit = state.active === 'o' ? (loose >= state.p.life ? 1000 : 12 * loose) : (loose >= state.o.life ? -1000 : -12 * loose);
  return hit + ownFights(state).reduce((sum, f) => sum + combatOutcome(f.c, f.foes, f.allies, state), 0);
}
const changedCreatures = (state, is, buff) => ({ ...state, ...Object.fromEntries(['p', 'o'].map(w => [w, { ...state[w],
  bf: state[w].bf.map(c => (is(c) ? { ...c, eotBuffs: [...(c.eotBuffs ?? []), typeof buff === 'function' ? buff(c) : buff] } : c)) }])) });
const richEnough = (state, mana) => Object.values(computeAvailableMana(state)).reduce((a, b) => a + b, 0) >= mana;

// Winter Blast and Word of Binding: every blocker out of the way of a real attack.
function clearsTheWay(card, state, x) {
  const blockers = creatures(state, 'p').filter(c => !c.tapped);
  const power = totalPower(attackers(state), state);
  return beforeAttack(state) && blockers.length && x >= blockers.length && (power >= 5 || power >= state.p.life) ? [] : null;
}
// Only Dance of Many targets what it copies.
function bestCopy(state, may = () => true) {
  return first(bestBy([...creatures(state, 'o'), ...creatures(state, 'p')].filter(may), c => value(c, state)));
}
const exiled = (card, state) => creatures(state, 'p').filter(c => !isArt(c) && canTarget(c, card, state))
  .sort((a, b) => value(b, state) - value(a, state)).slice(0, 2);

/** What the AI would do with this enchantment if it had it in hand: its targets, or null if it has no use for it. */
function enchantmentWish(card, state) {
  if (card.effect === 'globalPump') return colored(state, 'o', card.color) > colored(state, 'p', card.color) ? [] : null;
  if (card.upkeep === 'sacrificeUnless_G' && sourcesOf('G', state) < 1) return null; // Convert Creature
  if (card.effect === 'stealCreature') return first(bestBy(creatures(state, 'p').filter(c => scoreThreat(c, state) >= 5 && canTarget(c, card, state)), c => value(c, state)));
  if (card.effect === 'reanimate') return first(bestBy([...state.o.gy, ...state.p.gy].filter(isCre), c => value(c, state)));
  return card.effect === 'copyEnchantment' || card.effect === 'copyChaos' ? null : permanentTargets(card, state);
}
/** The enchantments on the table that Copy Enchantment would be good as. */
const copiesWanted = (card, state) => [...state.o.bf, ...state.p.bf].filter(c => isEnch(c) && c.id
  && enchantmentWish({ ...getCardById(c.id), ...c.copyValues, iid: card.iid, controller: 'o' }, state) !== null);

/**
 * Color Hack: the word that does the most for the AI, as { iid, place, to, gain }, or null. One of the player's creatures
 * walks past it no more or can't pay for its ability, or one of its own gets past the player or is safe from them.
 */
// How far ahead the AI's creatures are.
const boardLead = state => ['o', 'p'].reduce((sum, who) => sum + (who === 'o' ? 1 : -1) * total(creatures(state, who).map(c => ({ damage: value(c, state) }))), 0);

/** What is left once the stack has resolved, a fight whose blocks are made is over, and boosts until end of turn are gone. */
function played(state) {
  let s = { ...state, priorityWindow: false };
  const step = action => { s = { ...duelReducer(s, action), priorityWindow: false }; };
  for (let i = 0; i < 20 && s.stack.length && !s.pendingChoice && !s.over; i++) step({ type: 'RESOLVE_STACK' });
  const fight = [PHASE.COMBAT_AFTER_BLOCKERS, PHASE.COMBAT_DAMAGE];
  for (let i = 0; i < 4 && fight.includes(s.phase) && !s.stack.length && !s.over; i++) step({ type: 'ADVANCE_PHASE' });
  const side = w => ({ ...s[w], bf: s[w].bf.map(c => (c.eotBuffs ? { ...c, eotBuffs: c.eotBuffs.filter(b => b.until) } : c)) });
  return { ...s, p: side('p'), o: side('o') };
}
/** Negate and Numerical Hack on a spell: they have to win more than the card is worth in hand. */
function bestSpellNumber(card, state) {
  const plans = state.stack.filter(i => !i.isAbility).flatMap(item => hackPlaces(item.card, card.textChange).map(({ id, to }) => ({ item, id, to })));
  if (!plans.length) return null;
  const now = standing(played(state));
  const best = bestBy(plans.map(({ item, id, to }) => {
    const stack = state.stack.map(i => (i === item ? { ...i, card: changeNumber(i.card, id) } : i));
    return { iid: item.id, place: id, to, gain: standing(played({ ...state, stack })) - now };
  }), p => p.gain);
  return best.gain > 40 ? best : null;
}

/** Negate and Numerical Hack: the spell or permanent and the place in its text that help the AI the most. */
function bestNumber(card, state) {
  if (!quiet(state)) return bestSpellNumber(card, state);
  const plans = [];
  for (const c of [...state.o.bf, ...state.p.bf].filter(x => canTarget(x, card, state))) {
    for (const { id, to } of hackPlaces(c, card.textChange)) {
      const changed = recomputeTypeEffects(rewritten(state, changeNumber(c, id)));
      plans.push({ iid: c.iid, place: id, to, gain: boardLead(changed) - boardLead(state) });
    }
  }
  const best = ownMain(state) ? bestBy(plans, p => p.gain) : null;
  return best?.gain >= 30 ? best : null;
}

function bestHack(card, state) {
  const forNow = card.textChange === 'word'; // Whim of Volrath: for one attack.
  if (card.textChange && !forNow) return bestNumber(card, state);
  const lands = (who, type) => landsOf(state, who, type) > 0;
  const makes = color => state.p.bf.some(c => isLand(c) && landColors(c, state).includes(color));
  const plans = [];
  for (const c of [...state.o.bf, ...state.p.bf].filter(x => canTarget(x, card, state))) {
    const mine = c.controller === 'o';
    for (const place of hackPlaces(c, forNow ? 'word' : undefined)) {
      const { id, kind, from } = place;
      if (forNow && !(mine && id.startsWith('walk') && beforeAttack(state))) continue;
      const add = (gain, fits) => { const to = hackChoices(place).find(fits); if (to) plans.push({ iid: c.iid, place: id, to, gain }); };
      const fights = isCre(c) ? 12 * Math.max(0, getPow(c, state)) : 0;
      if (id.startsWith('walk')) {
        if (mine && !lands('p', from) && attackers(state).includes(c)) add(fights, type => lands('p', type));
        if (!mine && lands('o', from)) add(fights, type => !lands('o', type));
      } else if (id === 'attackRequiresDefenderLand' && mine && !lands('p', from)) add(fights, type => lands('p', type));
      else if (id.startsWith('word') && c.protection?.length) {
        if (mine && misworded(c, state)) add(value(c, state) * 0.25, color => color === theirColor(state));
        if (!mine && isCre(c) && colored(state, 'o', from) > 0) add(value(c, state) * 0.25, color => !colored(state, 'o', color));
      } else if (kind === 'cost' && !mine && makes(from)) add(isCre(c) ? value(c, state) * 0.3 : 40, color => !makes(color));
      // Their only land of a color that they have cards for.
      else if (id.startsWith('type') && !mine && landsOf(state, 'p', from) === 1 && state.p.bf.some(x => !isLand(x) && landColors(c, state).some(color => hasColor(x, color)))) {
        add(45, type => landsOf(state, 'p', type) > 1);
      }
    }
  }
  const best = ownMain(state) ? bestBy(plans, p => p.gain) : null;
  return best?.gain >= 30 ? best : null;
}

/** Magic Marker: { iid, kind, by, gain } for the counters that are the most worth adding or removing, or null. */
function bestMark(card, state) {
  const plans = [];
  for (const c of [...state.o.bf, ...state.p.bf].filter(x => canTarget(x, card, state))) {
    const mine = c.controller === 'o';
    for (const [kind, n] of Object.entries(c.counters ?? {}).filter(([, count]) => count > 0)) {
      const good = /^P\d/.test(kind) || kind === 'CHARGE' ? true : /^M\d/.test(kind) || kind === 'AGE' ? false : null;
      if (good === null) continue;
      const by = good === mine ? 2 : -Math.min(2, n);
      // Two more -1/-1 counters can finish a creature off.
      const kills = !mine && by > 0 && /^M\dM1$/.test(kind) && toughnessLeft(c, state) <= 2;
      plans.push({ iid: c.iid, kind, by, gain: kills ? value(c, state) : (kind === 'CHARGE' ? 15 : 25) * Math.abs(by) });
    }
  }
  const best = bestBy(plans, p => p.gain);
  return best?.gain >= 50 ? best : null;
}

/** Targets for a spell with a rule here, null to keep it in hand, undefined if there is no rule. */
export function spellTargets(card, state, xVal = null) {
  const rule = SPELLS[card.effect];
  return rule ? rule(card, state, xVal) ?? null : undefined;
}

/** How much to pay for X, at most `most`. 0 to keep the card. */
/** Fizzle: the best X enchantments of the player's, for the least of the AI's own. */
function fizzlePlan(card, state, x) {
  const worth = c => worthOf(c, state);
  const prey = state.p.bf.filter(c => isEnch(c) && canTarget(c, card, state)).sort((a, b) => worth(b) - worth(a)).slice(0, x);
  const cost = state.o.bf.filter(isEnch).map(worth).sort((a, b) => a - b).slice(0, x);
  const gain = prey.reduce((sum, c) => sum + worth(c), 0) - cost.reduce((sum, n) => sum + n, 0);
  return prey.length === x && gain >= 40 ? { targets: prey.map(c => c.iid), gain } : null;
}

const resonanceGain = (state, x) => worthLost(state, c => !c.isToken && !isLand(c) && (c.cmc ?? 0) === x);

/** Alter Land: takes the color that the player uses most away from at least half of the lands that make it. */
function alterPlan(card, state, most) {
  const uses = type => colored(state, 'p', TYPE_COLOR[type]) + state.p.gy.filter(c => hasColor(c, TYPE_COLOR[type])).length;
  const types = Object.keys(TYPE_COLOR);
  const plans = types.map(from => {
    const lands = state.p.bf.filter(c => isLandOf(c, from) && canTarget(c, card, state));
    return { from, all: lands.length, targets: lands.slice(0, most).map(c => c.iid) };
  }).filter(p => uses(p.from) && p.targets.length >= 2 && p.targets.length * 2 >= p.all);
  const best = bestBy(plans, p => uses(p.from) * 2 + p.targets.length);
  // A type that the AI's creatures walk past is the best one to leave behind.
  const walked = type => creatures(state, 'o').some(c => LANDWALKS[walkOf(c)] === type);
  return best && { ...best, to: bestBy(types.filter(type => type !== best.from), type => (walked(type) ? 5 : 0) - uses(type)) };
}

export function chooseX(card, state, most) {
  // Heat Ray: the player if that wins, or else just enough for the best creature.
  if (card.id === 'heat_ray') {
    if (state.p.life <= most) return state.p.life;
    const prey = bestOf(creatures(state, 'p').filter(c => toughnessLeft(c, state) <= most && canTarget(c, card, state)), state);
    return prey ? toughnessLeft(prey, state) : 0;
  }
  const sweep = SWEEP[card.effect]?.(state);
  if (sweep) {
    const gains = Array.from({ length: most }, (_, i) => ({ x: i + 1, gain: sweepGain(state, i + 1, sweep) }));
    const best = gains.reduce((a, b) => (b.gain > a.gain ? b : a));
    return best.gain >= MIN_SWEEP_GAIN ? best.x : 0;
  }
  // Temper: as much as saves the best creature.
  if (stepOf(card.steps ? card : { steps: [] }, 'prevent')?.grows) {
    return bestBy(dying(state).filter(d => d.missing <= most && canTarget(d.c, card, state)), d => value(d.c, state))?.missing ?? 0;
  }
  if (card.id === 'aether_tide') return tidePlan(card, state, most)?.targets.length ?? 0;
  if (card.additionalCost?.type === 'discardCardsX') return Math.min(most, hopeFuel(card, state).length, state.p.hand.length);
  if (card.dividesX) return thunderPlan(card, state, most)?.length ?? 0;
  if (card.divides) return card.divides; // Elven Rite
  if (card.additionalCost?.type === 'discardLandsX') return scorchPlan(card, state, most)?.targets.length ?? 0;
  if (card.moreTargets === 'X' && card.effect === 'script') return Math.min(most, blackSpell(card, state)?.length ?? 0);
  switch (card.effect) {
    case 'luckyNumber': {
      const best = bestBy(Array.from({ length: most }, (_, i) => i + 1), x => luckOf(state, x));
      return luckOf(state, best) >= 60 ? best : 0;
    }
    // Orcish Flamethrower: X to two of them, and X+2 to the AI, which has to live with that.
    case 'burnEach': {
      const plans = Array.from({ length: most }, (_, i) => i + 1).filter(x => state.o.life - x - card.selfBurn > (state.p.life <= x ? 0 : 5))
        .map(x => ({ x, gain: (burnPlan(card, state, burnsOf(card, x))?.gain ?? 0) - 6 * (x + card.selfBurn) }));
      const best = bestBy(plans, p => p.gain);
      return best?.gain >= MIN_BURN_GAIN - 20 ? best.x : 0;
    }
    case 'detonate': {
      const best = bestBy(state.p.bf.filter(c => isArt(c) && c.cmc >= 1 && c.cmc <= most && canTarget(c, card, state)), c => c.cmc);
      return best?.cmc ?? 0;
    }
    case 'resonance': return bestBy(Array.from({ length: most }, (_, i) => i + 1).filter(x => resonanceGain(state, x) >= MIN_SWEEP_GAIN), x => resonanceGain(state, x)) ?? 0;
    case 'parch': return Math.min(most, landsOf(state, 'p', 'Island'));
    case 'destroyThenSacrifice': return bestBy(Array.from({ length: most }, (_, i) => i + 1).filter(x => fizzlePlan(card, state, x)), x => fizzlePlan(card, state, x).gain) ?? 0;
    case 'alterLand': return alterPlan(card, state, most)?.targets.length ?? 0;
    case 'winterBlastTapX':
    case 'tapXCreatures': return Math.min(most, creatures(state, 'p').filter(c => !c.tapped).length);
    case 'grantIslandwalkX': return Math.min(most, stoppable(state).length);
    // Only what is of no use: more lands than it needs, for cards worth having back.
    case 'recallCards': {
      const spare = count(state, 'o', isLand) >= 5 ? state.o.hand.filter(isLand).length : 0;
      return Math.min(most, spare, state.o.gy.filter(c => !isLand(c) && c.cmc >= 2).length);
    }
    case 'stitchTogether': return Math.min(most, state.o.gy.filter(isCre).length);
    case 'discardX': return Math.min(most, state.p.hand.length);
    case 'drawX': return Math.min(most, Math.max(0, 8 - state.o.hand.length));
    // Enough for the player or for the best creature it kills. Little of it at the player's face is a waste.
    case 'damageX':
    case 'disintegrate':
    case 'drainLife': {
      if (most >= state.p.life) return state.p.life;
      const kills = creatures(state, 'p').filter(c => toughnessLeft(c, state) <= most && canTarget(c, card, state)
        && (getPow(c, state) >= 2 || c.effect === 'lordEffect' || c.activated)
        // Not a spell that could do much more for a small creature.
        && (toughnessLeft(c, state) >= most - 2 || presence(c, state) > 170));
      if (kills.length) return Math.max(1, toughnessLeft(bestBy(kills, c => scoreThreat(c, state)), state));
      return most >= 5 || state.p.life - most <= 6 || (card.effect === 'drainLife' && state.o.life <= 10) ? most : 0;
    }
    default: return most;
  }
}

// Culling the Weak: mana for a creature that isn't worth much.
const makesMana = card => card.additionalCost?.type === 'sacrificeCreature' && card.steps?.some(s => s.op === 'addMana');
const weakest = state => bestBy(creatures(state, 'o'), c => -(isDoomed(c, state) ? 0 : value(c, state)));

/** What CAST_SPELL needs besides a target and X. */
export function castExtras(card, targets, state, x) {
  if (card.additionalCost?.type === 'discardCardsX') return { discards: hopeFuel(card, state).slice(0, x).map(c => c.iid) };
  if (card.castOnly === 'ownEndStep') return { xVal: necroDraw(state) };
  if (card.additionalCost?.type === 'discardLandsX') return { discards: scorchPlan(card, state, targets.length)?.fuel.map(c => c.iid), moreTgts: targets.slice(1) };
  if (card.additionalCost?.type === 'payLifeX') return { xVal: hatred(card, state)?.xVal };
  if (makesMana(card) || card.id === 'reckless_abandon') return { additionalCostIid: weakest(state)?.iid };
  // Tinker gives up its cheapest artifact.
  if (card.additionalCost?.type === 'sacrificeArtifact') return { additionalCostIid: bestBy(state.o.bf.filter(isArt), c => -(c.cmc ?? 0))?.iid };
  if (card.id === 'aether_tide') return { discards: tidePlan(card, state, targets.length)?.fuel.map(c => c.iid), ...(targets.length > 1 && { moreTgts: targets.slice(1) }) };
  if (card.id === 'mask_of_the_mimic') return { additionalCostIid: mimicPlan(card, state)?.fuel.iid };
  if (card.id === 'scapegoat') return { additionalCostIid: scapegoatPlan(state)?.fuel.iid, ...(targets.length > 1 && { moreTgts: targets.slice(1) }) };
  if (card.effect === 'script' && card.additionalCost) {
    const land = bestBy(state.o.bf.filter(isLand), c => (c.tapped ? 1 : 0) - landColors(c, state).length);
    return { additionalCostIid: (card.additionalCost.type === 'sacrificeLand' ? land : scriptPlan(card, state)?.fuel)?.iid };
  }
  if (card.effect === 'metamorphosis') return { additionalCostIid: changed(state)?.food.iid };
  if (card.effect === 'phoenix') return { additionalCostIid: phoenixFuel(state)?.iid };
  if (card.effect === 'cremation') return { additionalCostIid: cremationFuel(state)?.iid };
  if (card.effect === 'colorLace' && !card.laceColor) return { toColor: anyLace(card, state)?.color };
  if (card.effect === 'colorHack') { const { place, to } = bestHack(card, state) ?? {}; return place ? { hack: { place, to } } : {}; }
  if (card.effect === 'magicMarker') { const { kind, by } = bestMark(card, state) ?? {}; return kind ? { mark: { kind, by } } : {}; }
  if (card.effect === 'burnEach') {
    const way = card.ways?.find(w => w.burns.length === targets.length);
    return { moreTgts: targets.slice(1), ...(way?.kick && { kicked: way.kick }) };
  }
  if (card.effect === 'alterLand') { const { from, to } = alterPlan(card, state, targets.length) ?? {}; return { moreTgts: targets.slice(1), hack: { from, to } }; }
  if (card.moreTargets || card.divides) return targets?.length > 1 ? { moreTgts: targets.slice(1) } : {};
  const target = [...state.o.bf, ...state.p.bf].find(c => c.iid === targets?.[0]);
  if (!target) return {};
  if (['exileTwoArtifacts', 'semaphore', 'fusion'].includes(card.effect)) return { tgt2: targets[1] };
  if (card.effect === 'textSwapLandtype') return { fromKw: walkOf(target), toKw: usefulWalk(state) };
  if (card.effect === 'textSwapColor') return { fromColor: colorWordsOf(target)[0], toColor: theirColor(state) };
  if (card.effect === 'ashesToAshes') return { tgt2: exiled(card, state).find(c => c.iid !== target.iid)?.iid };
  return {};
}

// --- BURN WITH SEVERAL TARGETS ------------------------------------------------

const MIN_BURN_GAIN = 70;

/**
 * Whom to hit with this much damage each, in order: { targets, gain }, or null if there aren't enough targets. The small
 * hits go to whoever they kill first. The player gets one that kills nobody.
 */
function burnPlan(card, state, burns) {
  const targets = burns.map(() => null);
  const small = burns.map((_, i) => i).sort((a, b) => burns[a] - burns[b]);
  const free = () => creatures(state, 'p').filter(c => canTarget(c, card, state) && !targets.includes(c.iid));
  let gain = 0;
  const most = small[small.length - 1];
  if (state.p.life <= burns[most]) { targets[most] = 'p'; gain = 1000; }
  for (const i of small.filter(n => !targets[n])) {
    const killed = bestOf(free().filter(c => !takesNoDamage(c) && !willRegenerate(c, state) && toughnessLeft(c, state) + (c.damageShield || 0) <= burns[i]), state);
    if (killed) { targets[i] = killed.iid; gain += value(killed, state); }
  }
  for (const i of small.reverse().filter(n => !targets[n])) {
    if (!targets.includes('p')) { targets[i] = 'p'; gain += (state.p.life <= 10 ? 15 : 8) * burns[i]; } else {
      const other = free()[0];
      if (!other) return null;
      targets[i] = other.iid;
    }
  }
  return { targets, gain };
}

/** Plasma Balls: the way that does the most, of those whose kicker the AI `affords`. */
export function bestWay(card, state, affords) {
  const plans = card.ways.filter(w => affords(w.kick ?? '')).map(way => ({ way, gain: burnPlan(card, state, way.burns)?.gain ?? 0 }));
  return bestBy(plans, p => p.gain)?.way ?? null;
}

// --- ABILITIES ----------------------------------------------------------------

// The mana in a cost, without tapping, counters, life and sacrifices.
const manaIn = cost => String(cost ?? '').split(',').filter(part => !/^(T|sac.*|exile|counter.*|payLife\d|discard.*)$/.test(part)).join('').replace(/^0$/, '');

// One use of an ability as a planned action, or null if it can't be paid. It never pays with its own source.
function use(card, ability, state, { targets = [], xVal = null, extra = {}, urgent = false, price = null }) {
  let cost = price ?? (ability.perCounter ? abilityManaWith(ability, null, state, { card }) : null) ?? manaIn(ability.mana && ability.id ? ability.mana : ability.cost?.generic ?? (typeof ability.cost === 'string' ? ability.cost : ''));
  if (xVal && /X/.test(cost)) cost = cost.replace(/X/g, ability.xMana ? ability.xMana.repeat(xVal) : `,${xVal}`).split(',').reduce((a, b) => addCosts(a, b));
  const others = { ...state, o: { ...state.o, bf: state.o.bf.filter(c => c.iid !== card.iid) } };
  const { tapActions, affordable } = buildTapActions(others, price ?? applyCostTax(cost, card, state, true));
  if (!affordable || (!urgent && tapActions.length && !keepsCounterMana(state, tapActions))) return null;
  return { type: 'ACTIVATE_ABILITY', sourceId: card.iid, ...(ability.id && { abilityId: ability.id }), targets, ...(xVal && { xVal }), _tapActions: tapActions, _extra: extra };
}
// "2" and "3" is "5", "2" and "RR" is "2RR".
export const addCosts = (a, b) => `${(parseInt(a, 10) || 0) + (parseInt(b, 10) || 0) || ''}${a.replace(/\d/g, '')}${b.replace(/\d/g, '')}`;

function isUsable(card, ability, state) {
  if (card.abilitiesLost || card.landTypeOverride || isHushed(card)) return false;
  if (ability.foesOnly && (card.controller === 'o' || !card.tapped)) return false; // Discovered Country
  const taps = typeof ability.cost === 'string' ? ability.cost.split(',').includes('T') : ability.cost?.tap;
  if (taps && isMad(card)) return false;
  if (taps && (isLand(card) && !isCre(card) ? card.tapped : !isReady(card, state))) return false;
  if (ability.removes && !(card.counters?.[ability.removes] >= (ability.removeCount ?? 1)) && ability.effect !== 'batteryMana') return false;
  if (ability.myTurnOnly && state.active !== 'o') return false;
  if (!isTimeFor(ability, state, 'o', card)) return false;
  if (ability.myUpkeepOnly && !(state.active === 'o' && state.phase === PHASE.UPKEEP)) return false;
  if (ability.makes?.perCounter && !(card.counters?.[ability.makes.perCounter] > 0)) return false;
  if (/sacArt/.test(ability.cost) && !state.o.bf.some(isArt)) return false;
  if (/sacCre/.test(ability.cost) && !creatures(state, 'o').length) return false;
  if (ability.price && ability.effect === 'script' && payersFor(card, ability, state, 'o').length < (ABILITY_PRICES[ability.price].two ? 2 : 1)) return false;
  if (ability.handSize !== undefined && state.o.hand.length !== ability.handSize) return false;
  if (Object.entries(ability.needs ?? {}).some(([kind, n]) => !(card.counters?.[kind] >= n))) return false;
  if (ability.sorceryOnly && !ownMain(state)) return false;
  if (ability.blockersStepOnly && state.phase !== PHASE.COMBAT_AFTER_BLOCKERS) return false;
  // The damping fields pay 1 life to save more, so they only have to survive that.
  const toll = Number(/payLife(\d)/.exec(ability.cost)?.[1] ?? 0);
  if (toll && state.o.life <= (ability.effect === 'chooseDamageShieldSource' ? numberOn(card, 0, toll) : Math.max(5, numberOn(card, 0, toll)))) return false;
  return !(ability.notNew && card.summoningSick) && !isUsedUp(card, ability, state);
}

// The best creature that `damage` kills, or the player if it is time for that.
function shoot(card, state, printed, { hits = () => true, players = true } = {}) {
  const damage = raised(state, null, printed);
  if (players && state.p.life <= damage) return ['p'];
  const best = bestBy(creatures(state, 'p').filter(c => !takesNoDamage(c) && hits(c) && canTarget(c, card, state) && !willRegenerate(c, state)
    && toughnessLeft(c, state) + (c.damageShield || 0) <= damage && scoreThreat(c, state) >= 2), c => value(c, state));
  if (best) return [best.iid];
  return players && spareMana(state) ? ['p'] : null;
}
const destroys = is => (card, state) => {
  const best = bestBy(state.p.bf.filter(c => is(c, card, state) && canTarget(c, card, state)), c => worthOf(c, state));
  return best && worthOf(best, state) >= 45 ? { targets: [best.iid] } : null;
};
const at = targets => targets && { targets };
const bestOf = (list, state) => bestBy(list, c => value(c, state));

// Hammerheim and its like: the player attacked with something that the AI could stop if it hadn't these abilities.
function groundWalker(card, state, keywords, extra = {}) {
  if (!theirPhase(state, PHASE.COMBAT_AFTER_ATTACKERS)) return null;
  const guards = creatures(state, 'o').filter(c => !c.tapped);
  const walkless = c => withBuff(c, { ...without(keywords), ...extra });
  const caught = combats(state).map(f => f.att).filter(c => canTarget(c, card, state) && !guards.some(b => canBlockDuel(b, c, state.o.bf, state))
    && guards.some(b => canBlockDuel(b, walkless(c), state.o.bf, state) && (getTou(b, state) > getPow(c, state) || getPow(b, state) >= toughnessLeft(c, state))));
  return first(bestBy(caught, c => getPow(c, state)));
}
const ownDying = (state, is = () => true) => dying(state).filter(d => is(d.c));
// What the AI can best do without, of what this ability could be paid with.
const payer = (card, ability, state, worth) => bestBy(payersFor(card, ability, state, 'o'), c => -worth(c));
const fighting = (c, state) => c.attacking || Boolean(c.blocking);

const COLOR_LETTERS = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
/** Protection until end of turn, from a color or with '' from what has none: against a spell, or to get past the player's blockers. */
function protectFrom(color, card, state, may = () => true) {
  const has = c => (color ? hasColor(c, color) : isColorless(c));
  const mine = creatures(state, 'o').filter(c => may(c) && canTarget(c, card, state) && !isProtectedFromSource(c, { color }, state));
  const item = top(state);
  if (item) return item.caster === 'p' && has(item.card) ? at(first(mine.find(c => item.targets?.includes(c.iid)))) : null;
  const guards = creatures(state, 'p').filter(b => !b.tapped);
  const past = c => { const able = guards.filter(b => canBlockDuel(b, c, state.p.bf, state)); return able.length > 0 && able.every(has); };
  return beforeAttack(state) ? at(first(bestBy(mine.filter(c => c.iid !== card.iid && attackers(state).includes(c) && past(c)), c => getPow(c, state)))) : null;
}

const ABILITIES = {
  script: scriptAbility,
  // Volrath's Curse: a permanent to spare, for an attack that gets through.
  ignoreCurse(card, state, ability) {
    const { host } = auraOn(state, card.iid) ?? {};
    if (host?.controller !== 'o' || host.ignoredCurses?.includes(card.iid) || !beforeAttack(state) || !isReady(host, state)) return null;
    const fuel = bestBy(payersFor(card, ability, state, 'o').filter(c => c.iid !== host.iid), c => -givenUp(c, state));
    const wins = getPow(host, state) + totalPower(attackers(state).filter(c => !blockable(c, state) && c.iid !== host.iid), state) >= state.p.life;
    return fuel && !blockable(host, state) && (wins || givenUp(fuel, state) <= 20) ? { extra: { sacIid: fuel.iid } } : null;
  },
  // Ertai counters what is worth his four mana.
  // Null Brooch costs the whole hand: for a big spell, or with little to lose.
  counterNoncreature: (card, state) => (top(state)?.caster === 'p' && !top(state).isAbility && !top(state).trigger && !isCre(top(state).card)
    && (top(state).card.cmc ?? 0) >= 2 + 2 * state.o.hand.length ? { targets: [top(state).id], urgent: true } : null),
  counter: (card, state) => (top(state)?.caster === 'p' && !top(state).isAbility && !top(state).trigger && (top(state).card.cmc ?? 0) >= 2 ? { targets: [top(state).id], urgent: true } : null),
  // Instigator sends the player's creatures into the AI's guards.
  instigate: (card, state) => (theirPhase(state, PHASE.UPKEEP) && lured(state, card.iid).length ? {} : null),
  // Distracting Imp keeps an attacker away for good, or somebody out of the way of the AI's own attack.
  exileAwhile(card, state) {
    const prey = creatures(state, 'p').filter(c => canTarget(c, card, state));
    if (theirPhase(state, PHASE.COMBAT_AFTER_ATTACKERS)) return at(first(bestBy(prey.filter(c => state.attackers.includes(c.iid) && getPow(c, state) >= 2), c => getPow(c, state))));
    const clears = beforeAttack(state) && attackers(state).some(c => c.iid !== card.iid && getPow(c, state) >= 2 && blockable(c, state));
    return at(first(bestBy(prey.filter(c => c.isToken || (clears && !c.tapped)), c => value(c, state) + (c.isToken ? 200 : 0))));
  },
  // Paxin's Gauntlets kill whoever they lift, so only for the last points of damage.
  liftAndDoom: (card, state) => (beforeAttack(state)
    ? at(first(attackers(state).find(c => c.iid !== card.iid && canTarget(c, card, state) && getPow(c, state) + 2 >= state.p.life && !blockable(withBuff(c, { power: 2, keywords: [KEYWORDS.FLYING.id] }), state)))) : null),
  // Bricklayer walls in whoever would block, or attack next.
  brick(card, state) {
    const prey = creatures(state, 'p').filter(c => canTarget(c, card, state) && (c.counters?.BRICK ?? 0) < Math.max(1, getPow(c, state)));
    if (beforeAttack(state) && attackers(state).some(c => getPow(c, state) >= 2 && blockable(c, state))) return at(first(bestBy(prey.filter(c => !c.tapped), c => value(c, state))));
    return theirPhase(state, PHASE.UPKEEP) ? at(first(bestBy(prey.filter(c => getPow(c, state) > 0), c => getPow(c, state)))) : null;
  },
  // Lightning Rod takes a burn spell for the AI or one of its creatures, also if the player has the rod.
  rod(card, state) {
    const item = top(state);
    if (item?.caster !== 'p' || hasRod(state, card.iid, item.card.iid, 'o')) return null;
    const damage = Math.max(total(incoming(state)), ...dying(state).map(d => burnOn(item, d.c.iid) ?? 0));
    const spared = dying(state).some(d => d.c.iid !== card.iid) || total(incoming(state)) > 0;
    return spared && (card.controller === 'p' || damage < toughnessLeft(card, state) || damage >= state.o.life) ? { targets: [item.card.iid], urgent: true } : null;
  },
  // Damage
  damage1: (card, state) => at(shoot(card, state, 1)),
  damage4Any: (card, state) => at(shoot(card, state, 4)),
  damage2Any: (card, state) => at(shoot(card, state, 2)),
  damage1Flying: (card, state) => at(shoot(card, state, 1, { hits: c => flies(c, state), players: false })),
  damage1AttackerOrBlocker: (card, state) => (blocksMade(state)
    ? at(shoot(card, state, 1, { hits: c => combats(state).some(f => f.att === c || f.blockers.includes(c)), players: false })) : null),
  // It costs the creature its life, or nearly.
  psionicEntity(card, state) {
    const targets = shoot(card, state, 2);
    if (!targets || (targets[0] === 'p' && state.p.life > 2)) return null;
    const victim = state.p.bf.find(c => c.iid === targets[0]);
    return !victim || toughnessLeft(card, state) > 3 || value(victim, state) > value(card, state) + 20 ? { targets } : null;
  },
  // The two that change how strong something is once blocks are made. AI.js has the usual pumps.
  // Enrage: one more point of damage from what gets through, or the end of a creature of the player's.
  pumpHost(card, state, ability) {
    const host = [...state.o.bf, ...state.p.bf].find(c => c.enchantments?.some(e => e.iid === card.iid));
    if (!host || !isCre(host)) return null;
    if (host.controller === 'p') return toughnessLeft(host, state) <= -ability.toughness && !willRegenerate(host, state) ? {} : null;
    return state.active === 'o' && blocksMade(state) && unblocked(state).includes(host) && toughnessLeft(host, state) > -ability.toughness ? {} : null;
  },
  // Unnatural Rock Formation: it dies to nearly everything then, so what it takes along has to be worth more.
  setOwnPT(card, state, ability) {
    // Snapping Turtle, if its shell saves it.
    const more = ability.toughness - getTou(card, state);
    if (more > 0) return ownDying(state, c => c.iid === card.iid).some(d => d.missing <= more) ? { urgent: true } : null;
    if (state.active !== 'p' || !blocksMade(state) || getPow(card, state) >= ability.power) return null;
    const foes = ownFights(state).find(f => f.c.iid === card.iid)?.foes ?? [];
    const taken = foes.filter(foe => toughnessLeft(foe, state) <= ability.power && toughnessLeft(foe, state) > getPow(card, state) && !willRegenerate(foe, state));
    const best = bestOf(taken, state);
    return best && (value(best, state) > value(card, state) || !totalPower(foes, state)) ? {} : null;
  },
  // Psychic Leech: it costs nothing but a tap.
  powerSink(card, state) {
    const item = top(state);
    return item?.caster === 'p' && !item.isAbility && item.card.cmc >= 2 ? { targets: [item.id], urgent: true } : null;
  },
  // Destruction
  destroyBlack: destroys(c => hasColor(c, 'B')),
  destroyRed: destroys(c => hasColor(c, 'R')),
  destroyBlackCreature: destroys(c => isCre(c) && hasColor(c, 'B')),
  destroyBlueCreature: destroys(c => isCre(c) && hasColor(c, 'U')),
  destroyEnchantedCreature: destroys(c => isCre(c) && c.enchantments?.length > 0),
  destroyWall: destroys(c => c.subtype?.includes('Wall')),
  destroyDjinnOrEfreet: destroys(c => /Djinn|Efreet/.test(c.subtypeEff ?? c.subtype ?? '')),
  destroyTappedOrBlocking: destroys((c, card, state) => isCre(c) && (c.tapped || combats(state).some(f => f.blockers.includes(c)))),
  buryChosenType: destroys((c, card) => isCre(c) && (c.subtypeEff ?? c.subtype ?? '').split(' ').includes(card.chosenType)),
  bounceUnenchanted(card, state) {
    if (!ownMain(state) && !spareMana(state)) return null;
    const best = bestBy(state.p.bf.filter(c => !isLand(c) && !c.enchantments?.length && c.cmc >= 2 && canTarget(c, card, state)), c => worthOf(c, state));
    return at(first(best));
  },

  // The lands and other cards that the pool was missing
  counterAimedAtYours(card, state) {
    const item = top(state);
    return item && CAN_COUNTER.counterAimedAtYours(item, state, 'o') && item.targets.some(t => state.o.bf.some(c => c.iid === t && worthOf(c, state) >= 60))
      ? { targets: [item.id], urgent: true } : null;
  },
  // Takes a creature off the player's side, or saves the AI's own.
  bounceLegend(card, state) {
    const saved = bestOf(ownDying(state, isLegendary).map(d => d.c), state);
    if (saved) return at([saved.iid]);
    if (!beforeAttack(state) && !theirPhase(state, PHASE.COMBAT_AFTER_ATTACKERS)) return null;
    return at(first(bestOf(creatures(state, 'p').filter(c => isLegendary(c) && canTarget(c, card, state) && (state.active === 'o' || state.attackers.includes(c.iid))), state)));
  },
  pumpSmallCreature: (card, state) => at(trickTarget(card, state, () => ({ power: 1, toughness: 2 }), { hits: () => true, legal: c => getPow(c, state) === 1 && getTou(c, state) === 1 })),
  loseLandwalks: (card, state) => at(groundWalker(card, state, ['LANDWALK', ...Object.keys(LANDWALKS)], { noLandwalk: true })),
  loseSwampwalk: (card, state) => at(groundWalker(card, state, [KEYWORDS.SWAMPWALK.id])),
  loseForestwalk: (card, state) => at(groundWalker(card, state, [KEYWORDS.FORESTWALK.id])),
  loseFirstStrike(card, state) {
    if (!blocksMade(state)) return null;
    const slow = c => withBuff(c, without([KEYWORDS.FIRST_STRIKE.id]));
    const gains = ownFights(state).flatMap(({ c, foes, allies }) => foes.filter(foe => hasKw(foe, KEYWORDS.FIRST_STRIKE.id, state) && canTarget(foe, card, state))
      .map(foe => ({ iid: foe.iid, gain: combatOutcome(c, foes.map(x => (x === foe ? slow(x) : x)), allies, state) - combatOutcome(c, foes, allies, state) })));
    const best = bestBy(gains, g => g.gain);
    return best?.gain >= 20 ? at([best.iid]) : null;
  },
  grantForestwalkTarget: (card, state) => at(evasionTarget(card, state, { keywords: [KEYWORDS.FORESTWALK.id] }, c => c.iid !== card.iid)),
  slipPastWalls: (card, state) => at(evasionTarget(card, state, { slipsPastWalls: true })),
  wardGoblin: (card, state) => protectFrom('W', card, state, c => isOfType(c, 'Goblin')),
  damage2Flying: (card, state) => at(shoot(card, state, 2, { hits: c => flies(c, state) && value(c, state) > value(card, state), players: false })),
  grantFlyingWhite: (card, state) => at(evasionTarget(card, state, { keywords: [KEYWORDS.FLYING.id] }, c => hasColor(c, 'W'))),
  grantForestwalkBlack: (card, state) => at(evasionTarget(card, state, { keywords: [KEYWORDS.FORESTWALK.id] }, c => hasColor(c, 'B') && getPow(c, state) <= 3)),
  // Twiddlebug: something that would fight, or a land, for the whole turn of the player.
  twiddleLandOrArtifact(card, state) {
    if (!theirPhase(state, PHASE.UPKEEP)) return null;
    const prey = state.p.bf.filter(c => !c.tapped && (isLand(c) || isArt(c)) && canTarget(c, card, state));
    return at(first(bestBy(prey.filter(c => isCre(c) && getPow(c, state) >= 2), c => getPow(c, state)) ?? bestBy(prey.filter(c => isLand(c) && landColors(c, state).length), c => landColors(c, state).length)));
  },
  // A tadpole slips past whoever has an Island. A frog shoots down what flies.
  transform(card, state) {
    // A caterpillar wants to be a moth. It untaps right after the player's turn.
    if (card.back?.keywords.includes(KEYWORDS.FLYING.id)) return spareMana(state) ? { targets: [] } : null;
    const prey = creatures(state, 'p').filter(c => flies(c, state));
    return prey.length && (theirPhase(state, PHASE.END) || (ownMain(state) && !landsOf(state, 'p', 'Island'))) ? { targets: [] } : null;
  },
  // Cleric of Sameze, and what it gives to the creature
  hardenGreen(card, state) {
    const white = computeAvailableMana(state).W ?? 0;
    const saved = ownDying(state, c => hasColor(c, 'G') && canTarget(c, card, state)).filter(d => d.missing <= 1 + white).map(d => d.c);
    return at(first(bestOf(saved, state)));
  },
  hardenSelf(card, state, ability) {
    const doomed = ownDying(state, c => c.iid === card.iid)[0];
    return doomed && doomed.missing <= (computeAvailableMana(state)[ability.mana ?? ability.cost] ?? 0) ? { urgent: true } : null;
  },
  // -- Multicolor creatures of Spectral Chaos --
  // Arsonist costs itself, so early on or when it is about to die.
  burnForest(card, state) {
    const theirs = state.p.bf.filter(c => isLandOf(c, 'Forest') && canTarget(c, card, state));
    const doomed = ownDying(state, c => c.iid === card.iid).length > 0;
    if (!theirs.length || !(doomed || (ownMain(state) && count(state, 'p', isLand) <= 4))) return null;
    return { targets: [selectLandToDestroy({ ...state, p: { ...state.p, bf: theirs } }).iid], urgent: doomed };
  },
  copySelf: (card, state) => (spareMana(state) ? {} : null),
  // The artifact is gone afterwards, so to win, or for one that is worth little.
  possess(card, state) {
    if (!beforeAttack(state) || state.phase !== PHASE.MAIN_1) return null;
    const guarded = creatures(state, 'p').some(c => !c.tapped && (flies(c, state) || hasKw(c, KEYWORDS.REACH.id, state)));
    const able = guarded ? [] : state.o.bf.filter(c => isArt(c) && !isCre(c) && !c.tapped && !c.summoningSick && canTarget(c, card, state));
    const best = bestBy(able, c => c.cmc ?? 0);
    const cheap = bestBy(able.filter(c => worthOf(c, state) <= 45), c => c.cmc ?? 0);
    return best && best.cmc + 1 >= state.p.life ? at([best.iid]) : at(first(cheap));
  },
  jamArtifact(card, state) {
    const item = top(state);
    return item?.caster === 'p' && item.isAbility && isArt(item.card) ? { targets: [item.id], urgent: true } : null;
  },
  counterUnlessPaidAgain(card, state) {
    const item = top(state);
    return item?.caster === 'p' && !item.isAbility && item.card.color?.includes(counterColorOf(card)) ? { targets: [item.id], urgent: true } : null;
  },
  destroyAnything(card, state) {
    const best = ownMain(state) ? bestBy(state.p.bf.filter(c => canTarget(c, card, state) && !hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, state)), c => worthOf(c, state)) : null;
    return best ? { targets: [best.iid] } : null;
  },
  // Thief of Baghdad stays tapped for it, so not for a trifle.
  pilfer(card, state) {
    const best = ownMain(state) ? bestBy(state.p.bf.filter(c => isArt(c) && canTarget(c, card, state)), c => worthOf(c, state)) : null;
    return best && worthOf(best, state) >= 50 ? { targets: [best.iid] } : null;
  },
  // -- Artifacts and lands of Spectral Chaos --
  // Viscous Blob, with mana that nothing in the hand needs. Mana Magnet, with what is left of the turn.
  addOwnCounter: (card, state, ability) => (ability.myUpkeepOnly ? (quiet(state) && !inHand(state, c => !isLand(c)) ? {} : null)
    : state.active === 'o' && quiet(state) && state.phase === PHASE.MAIN_2 ? {} : null),
  loseOwnCounter: (card, state, ability) => (quiet(state) && card.counters?.[ability.counts] > 0 ? { urgent: true } : null),
  // After blocks, over what is in its way.
  trampleSelf: (card, state) => (blocksMade(state) && state.active === 'o' && !hasKw(card, KEYWORDS.TRAMPLE.id, state)
    && combats(state).some(f => f.att.iid === card.iid && f.blocked && getPow(card, state) > f.blockers.reduce((sum, b) => sum + toughnessLeft(b, state), 0)) ? {} : null),
  // Sequential: through the air if nothing stops it there, or with four toughness against what can't kill that. 0/6 to survive. Never 4/0.
  takeForm(card, state, { form }) {
    const now = { power: getPow(card, state), toughness: getTou(card, state) };
    const as = withBuff(card, { power: form.power - now.power, toughness: form.toughness - now.toughness, ...(form.flies && { keywords: [KEYWORDS.FLYING.id] }) });
    if (toughnessLeft(as, state) <= 0) return null;
    const doomed = ownDying(state, c => c.iid === card.iid)[0];
    if (doomed) return doomed.missing <= form.toughness - now.toughness ? { urgent: true } : null;
    if (!beforeAttack(state) || !isReady(card, state) || form.power < 2) return null;
    const guards = creatures(state, 'p').filter(b => canBlockDuel(b, as, state.p.bf, state));
    const isIt = now.power === form.power && flies(card, state) === Boolean(form.flies);
    if (isIt || (flies(card, state) && !blockable(card, state) && now.power >= form.power)) return null;
    return form.flies ? (guards.length ? null : {}) : guards.every(b => getPow(b, state) < form.toughness) ? {} : null;
  },
  trainPayer(card, state, ability) {
    const trained = spareMana(state) && bestOf(payersFor(card, ability, state, 'o'), state);
    return trained ? { extra: { sacIid: trained.iid } } : null;
  },
  // Dale and Moor: when they hold back more lands than they are worth.
  giveUpSelf: (card, state) => (ownMain(state) && inHand(state, c => isLand(c) && !c.noLandPlays) >= 2 ? {} : null),
  riseVillage: (card, state) => (!isCre(card) && theirPhase(state, PHASE.COMBAT_AFTER_ATTACKERS) && !card.tapped && combats(state).some(f => flies(f.att, state)) ? {} : null),
  createAnt: (card, state) => (spareMana(state) && creatures(state, 'o').filter(isAnt).length < 3 ? {} : null),
  growAnt: (card, state) => (spareMana(state) ? at(first(bestOf(creatures(state, 'o').filter(c => isAnt(c) && canTarget(c, card, state)), state))) : null),
  reanimateOwn(card, state) {
    const best = ownMain(state) ? bestBy(state.o.gy.filter(isCre), c => presence(c, state)) : null;
    return best && presence(best, state) >= 60 ? { targets: [best.iid] } : null;
  },
  bounceOwn: (card, state) => (ownMain(state) ? at(first(bestOf(cursed(state).filter(c => canTarget(c, card, state)), state))) : null),
  annihilate(card, state) {
    if (!ownMain(state) && !spareMana(state)) return null;
    const best = bestBy(state.p.bf.filter(c => canTarget(c, card, state)), c => worthOf(c, state));
    return best && worthOf(best, state) >= 120 ? { targets: [best.iid] } : null;
  },
  everyoneDraws: (card, state) => (spareMana(state) && state.o.hand.length < 7 && state.o.hand.length <= state.p.hand.length + 1 && state.o.lib.length > 5 ? {} : null),
  preventTwo(card, state) {
    const saved = bestBy(dying(state).filter(d => d.missing <= 2 && canTarget(d.c, card, state)), d => value(d.c, state));
    if (saved) return { targets: [saved.c.iid], urgent: true };
    return total(incoming(state)) > 0 && state.active === 'p' ? { targets: ['o'] } : null;
  },
  timeBomb(card, state) {
    const n = card.counters?.TIME ?? 0;
    return n && quiet(state) && sweepGain(state, n, () => true) >= MIN_SWEEP_GAIN ? {} : null;
  },
  // Its own creatures that are cursed, taken or about to die. A second one has to come along: something cheap, if there is no other.
  returnTwo(card, state) {
    const fits = c => ownsIt(c, 'o') && c.iid !== card.iid && canTarget(c, card, state);
    const lost = [...state.p.bf.filter(fits), ...cursed(state).filter(fits), ...ownDying(state).map(d => d.c).filter(fits)];
    const [a, b] = [...new Set(lost)].sort((x, y) => worthOf(y, state) - worthOf(x, state));
    if (!a || worthOf(a, state) < 90) return null;
    const other = b ?? bestBy(state.o.bf.filter(c => fits(c) && c !== a), c => -(c.cmc ?? 0) + (c.tapped ? 0.5 : 0));
    return other ? { targets: [a.iid], extra: { tgt2: other.iid }, urgent: true } : null;
  },
  pingFoe: (card, state) => (state.p.life <= 1 || spareMana(state) ? {} : null),
  // Staff of Odin: better than losing.
  drawGame: (card, state) => (total(incoming(state)) >= state.o.life || (lifeLead(state) <= -8 && evaluateBoard(state) < -200) ? { urgent: true } : null),
  // -- Black cards of Spectral Chaos --
  // A big one that a small blocker would stop.
  grantTrampleBlue: (card, state) => (beforeAttack(state) ? at(first(bestBy(attackers(state).filter(c => c.iid !== card.iid && hasColor(c, 'U') && getPow(c, state) >= 3
    && !hasKw(c, KEYWORDS.TRAMPLE.id, state) && blockable(c, state) && canTarget(c, card, state)), c => getPow(c, state)))) : null),
  grantPlainswalkRed: (card, state) => at(evasionTarget(card, state, { keywords: [KEYWORDS.PLAINSWALK.id] }, c => hasColor(c, 'R') && getPow(c, state) <= 3)),
  eelCounter: (card, state) => (spareMana(state) && toughnessLeft(card, state) > 2 ? {} : null),
  flySelf: (card, state) => (evasionTarget(card, state, { keywords: [KEYWORDS.FLYING.id] }, c => c.iid === card.iid) ? {} : null),
  // Martyr takes the damage, if it lives through that or the other one is worth more. dying() leaves out what it takes already.
  takeTheBlow(card, state) {
    const item = top(state);
    const hit = d => (item ? burnDamage(item.card, item.xVal) ?? 0 : Math.max(0, ...d.foes.map(foe => getPow(foe, state))));
    const lives = d => hit(d) < toughnessLeft(card, state) && !dying(state).some(x => x.c.iid === card.iid);
    const best = bestOf(dying(state).filter(d => d.c.iid !== card.iid && canTarget(d.c, card, state) && hit(d) >= d.missing
      && (lives(d) || value(d.c, state) >= value(card, state) + 20)).map(d => d.c), state);
    return best ? { targets: [best.iid], urgent: true } : null;
  },
  // Wall of Death: when it is about to be hit.
  spite(card, state) {
    const item = top(state);
    const hit = item ? item.caster === 'p' && item.targets?.includes(card.iid) && (burnDamage(item.card, item.xVal) ?? 0) > 0
      : blocksMade(state) && ownFights(state).some(f => f.c.iid === card.iid && totalPower(f.foes, state) > 0);
    return hit && !takesNoDamage(card) && !spiteOf(state, card.iid) ? { targets: shoot(card, state, 1) ?? ['p'], urgent: true } : null;
  },
  avenge(card, state) {
    if (hasKilled(state, 'p') && state.p.life <= 2) return at(['p']);
    return at(shoot(card, state, 2, { hits: c => hasKilled(state, c.iid), players: false }) ?? (hasKilled(state, 'p') && spareMana(state) ? ['p'] : null));
  },
  // At the end of the player's turn, since it untaps right after. Or for one that is about to die.
  ophionMark(card, state) {
    const unmarked = c => !c.ophionMark && !c.isToken && canTarget(c, card, state);
    const saved = bestOf(ownDying(state, unmarked).map(d => d.c), state);
    return at(first(saved ?? (spareMana(state) ? bestOf(creatures(state, 'o').filter(unmarked), state) : null)));
  },
  // -- Red cards of Spectral Chaos --
  grantFirstStrikeBlack: (card, state) => at(trickTarget(card, state, () => ({ keywords: [KEYWORDS.FIRST_STRIKE.id] }), { legal: c => hasColor(c, 'B') && !hasKw(c, KEYWORDS.FIRST_STRIKE.id, state) })),
  // Avatvian Fakir. planPump pays for the rest.
  fireGreen(card, state) {
    const red = computeAvailableMana(state).R ?? 0;
    return red ? at(trickTarget(card, state, () => ({ power: red }), { hits: extra => extra >= 2, legal: c => hasColor(c, 'G') && !c.activated })) : null;
  },
  // Efreet: a kill, or a flyer that its friends can stop on the ground.
  groundAndBurn: (card, state) => at(shoot(card, state, 1, { hits: c => flies(c, state), players: false })) ?? ABILITIES.removeFlying(card, state),
  // Bog Orcs: one land less of the right color for the player's turn. They don't block then, so only if they aren't needed.
  swampUntilUpkeep(card, state) {
    if (!theirPhase(state, PHASE.UPKEEP) || count(state, 'p', isLand) > 6) return null;
    if (creatures(state, 'p').some(c => !c.summoningSick && getPow(c, state) > 0 && toughnessLeft(c, state) <= getPow(card, state))) return null;
    const lands = state.p.bf.filter(c => isLand(c) && !isLandOf(c, 'Swamp') && canTarget(c, card, state));
    return lands.length ? { targets: [selectLandToDestroy({ ...state, p: { ...state.p, bf: lands } }).iid] } : null;
  },
  prometheus: (card, state) => (spareMana(state) && (state.p.lib.length > 1 || state.o.lib.length > 8) ? { targets: [state.p.lib.length > 1 ? 'p' : 'o'] } : null),
  // Keldon Walker: past the player's blockers, with a land that no card in hand needs.
  walkOfTapped(card, state, ability) {
    if (!beforeAttack(state) || !attackers(state).includes(card) || !blockable(card, state)) return null;
    const without = land => ({ ...state, o: { ...state.o, bf: state.o.bf.map(c => (c === land ? { ...c, tapped: true } : c)) } });
    const pays = (c, from) => buildTapActions(from, applyCostTax(c.cost ?? '', c, from)).affordable;
    const land = payersFor(card, ability, state, 'o').find(c => {
      const walk = Object.keys(LANDWALKS).find(kw => isLandOf(c, LANDWALKS[kw]));
      return walk && !blockable(withBuff(card, { keywords: [walk] }), state) && !state.o.hand.some(h => !isLand(h) && pays(h, state) && !pays(h, without(c)));
    });
    return land ? { extra: { sacIid: land.iid } } : null;
  },
  // -- Green cards of Spectral Chaos --
  regenerateRed(card, state) {
    const saved = bestOf(ownDying(state, c => hasColor(c, 'R') && getPow(c, state) <= 3 && !c.regenerating && !c.cantRegenerateThisTurn && canTarget(c, card, state)).map(d => d.c), state);
    return saved ? { targets: [saved.iid], urgent: true } : null;
  },
  // El Timtor's Charm: black mana kills a creature of the player's, and white mana saves one in time. planPump does the rest.
  pumpHostBy(card, state, ability) {
    const mana = computeAvailableMana(state)[ability.mana] ?? 0;
    const isHost = c => c.enchantments?.some(e => e.iid === card.iid);
    if (ability.by.toughness < 0) return creatures(state, 'p').some(c => isHost(c) && toughnessLeft(c, state) <= mana) ? {} : null;
    return ability.by.toughness > 0 && ownDying(state, isHost).some(d => d.missing <= mana) ? { urgent: true } : null;
  },
  onlyWallsBlock: (card, state) => at(evasionTarget(card, state, { onlyWallsBlock: true }, c => hasColor(c, 'W') && getPow(c, state) <= 3)),
  // Archdruid: something that would attack, or a land, for the whole turn of the player.
  tapOrUntap(card, state) {
    if (!theirPhase(state, PHASE.UPKEEP)) return null;
    const prey = state.p.bf.filter(c => !c.tapped && canTarget(c, card, state));
    return at(first(bestBy(prey.filter(c => isCre(c) && getPow(c, state) >= 2), c => getPow(c, state)) ?? bestBy(prey.filter(c => isLand(c) && landColors(c, state).length), c => landColors(c, state).length)));
  },
  forkSpell: (card, state) => at(SPELLS.forkSpell(card, state)),
  // Craw Chameleon: out of reach of a spell, or past the protection of what it fights.
  recolorSelf(card, state, { becomes }) {
    if (hasColor(card, becomes)) return null;
    if (top(state)?.caster === 'p') return top(state).targets?.includes(card.iid) && failsOn(top(state), becomes) ? { urgent: true } : null;
    const fight = blocksMade(state) && ownFights(state).find(f => f.c.iid === card.iid);
    return fight && combatOutcome(withBuff({ ...card, colorEff: becomes }, { layerDef: { layer: 5, setColor: becomes } }), fight.foes, fight.allies, state) > combatOutcome(card, fight.foes, fight.allies, state) ? {} : null;
  },
  // Worshipper of the Holy Flame, if that is what a card in hand is missing.
  swapWhiteRed(card, state) {
    if (!ownMain(state) || state.o.swapsWhiteAndRed) return null;
    const pays = (c, s) => buildTapActions(s, applyCostTax(c.cost, c, s)).affordable;
    const swapped = { ...state, o: { ...state.o, swapsWhiteAndRed: true } };
    return state.o.hand.some(c => !isLand(c) && !/X/.test(c.cost ?? '') && !pays(c, state) && pays(c, swapped)) ? {} : null;
  },
  // Forbidden Lore: whichever of the two helps in a fight. See its answer `lore`.
  loreBoost(card, state, { toughness }) {
    const saved = bestOf(ownDying(state, c => canTarget(c, card, state)).filter(d => d.missing <= toughness).map(d => d.c), state);
    if (saved) return { targets: [saved.iid], urgent: true };
    return at(trickTarget(card, state, () => ({ power: 1 }), { hits: () => true }) ?? trickTarget(card, state, () => ({ toughness })));
  },
  // Grim Reaper: the player's best creature, for the one it can best do without.
  destroyCreature(card, state) {
    const lost = new Set(ownDying(state).map(d => d.c.iid));
    const cost = c => (lost.has(c.iid) ? 0 : value(c, state));
    const food = bestBy(creatures(state, 'o').filter(c => c.iid !== card.iid), c => -cost(c));
    const prey = bestOf(creatures(state, 'p').filter(c => canTarget(c, card, state)), state);
    return food && prey && value(prey, state) >= cost(food) + 40 ? { targets: [prey.iid], extra: { sacIid: food.iid } } : null;
  },
  // Hyperactivity: the last damage that the player's creature can take, or a guard after the attack.
  untapHostHurt(card, state) {
    const host = [...state.o.bf, ...state.p.bf].find(c => c.enchantments?.some(e => e.iid === card.iid));
    if (!host || takesNoDamage(host)) return null;
    const mana = computeAvailableMana(state);
    if (host.controller === 'p') return toughnessLeft(host, state) <= Math.min(mana.G ?? 0, mana.U ?? 0) ? {} : null;
    return host.tapped && ownMain(state) && state.phase === PHASE.MAIN_2 && toughnessLeft(host, state) > 2 ? {} : null;
  },
  // Lifebringer, about to hit the player. Two uses are plenty.
  doubleLifeGain: (card, state) => (blocksMade(state) && state.active === 'o' && unblocked(state).some(c => c.iid === card.iid) && (state.turnState?.lifeDoubled?.o ?? 0) < 2 ? {} : null),
  // Lifestealer: at the cost of a creature that lives through it, or is worth less.
  hardenAtACost(card, state) {
    if (!ownDying(state, c => c.iid === card.iid).some(d => d.missing <= 3)) return null;
    const cost = c => (toughnessLeft(c, state) <= 3 && !willRegenerate(c, state) ? value(c, state) : 0);
    const hurt = bestBy(creatures(state, 'o').filter(c => c.iid !== card.iid && canTarget(c, card, state)), c => -cost(c));
    return hurt && cost(hurt) < value(card, state) * 0.7 ? { targets: [hurt.iid], urgent: true } : null;
  },
  // Graveyard Vulture, and nothing that costs mana.
  addCounterSelf(card, state, ability) {
    if (!ability.price || !spareMana(state)) return null;
    const food = payer(card, ability, state, c => presence(c, state));
    return food ? { extra: { sacIid: food.iid } } : null;
  },
  // Soul Sucker: whoever is dying anyway, or somebody who is worth less.
  regenerateSelf(card, state, ability) {
    if (card.regenerating || card.cantRegenerateThisTurn || !ownDying(state, c => c.iid === card.iid).length) return null;
    if (!ability.price) return { urgent: true }; // Brown Fungus pays with mana.
    const lost = new Set(ownDying(state).map(d => d.c.iid));
    const worth = c => (lost.has(c.iid) ? 0 : value(c, state));
    const soul = payer(card, ability, state, worth);
    return soul && worth(soul) + 20 < value(card, state) ? { extra: { sacIid: soul.iid }, urgent: true } : null;
  },
  vileIncantation(card, state, ability) {
    if (!ownMain(state) && !spareMana(state)) return null;
    const plans = payersFor(card, ability, state, 'o').map(c => {
      const x = getTou(c, state);
      const left = { ...state, o: { ...state.o, bf: state.o.bf.filter(b => b !== c) } };
      return { c, gain: x > 0 ? sweepGain(left, x, () => true) - value(c, state) : -Infinity };
    });
    const best = bestBy(plans.filter(p => p.gain >= MIN_SWEEP_GAIN), p => p.gain);
    return best ? { extra: { sacIid: best.c.iid }, price: applyCostTax(abilityManaWith(ability, best.c, state), card, state, true) } : null;
  },
  // Medical Training
  preventDamageX(card, state, ability) {
    const pays = (x, target) => x > 0 && use(card, ability, state, { xVal: x, targets: [target], urgent: true }) !== null;
    const saved = bestBy(dying(state).filter(d => value(d.c, state) >= 60 && canTarget(d.c, card, state) && pays(d.missing, d.c.iid)), d => value(d.c, state));
    if (saved) return { targets: [saved.c.iid], xVal: saved.missing, urgent: true };
    let x = state.active === 'p' || top(state) ? total(incoming(state)) : 0;
    while (x > 0 && !pays(x, 'o')) x--;
    return x > 0 ? { targets: ['o'], xVal: x, urgent: true } : null;
  },
  // Hyperion
  swapPowers(card, state) {
    if (!blocksMade(state)) return null;
    const fighters = [...creatures(state, 'o'), ...creatures(state, 'p')].filter(c => inCombat(state, c) && canTarget(c, card, state));
    const now = combatScore(state);
    const pairs = fighters.flatMap((a, i) => fighters.slice(i + 1).filter(b => getPow(a, state) !== getPow(b, state)).map(b => {
      const more = getPow(b, state) - getPow(a, state);
      return { a, b, gain: combatScore(changedCreatures(state, c => c === a || c === b, c => ({ power: c === a ? more : -more, toughness: 0 }))) - now };
    }));
    const best = bestBy(pairs, p => p.gain);
    return best && best.gain >= 40 ? { targets: [best.a.iid], extra: { tgt2: best.b.iid } } : null;
  },
  grantProtection: (card, state) => protectFrom(COLOR_LETTERS[card.activated.protection] ?? '', card, state),
  // A Swamp for a creature that is worth more.
  regenerateBlack(card, state, ability) {
    const saved = bestOf(ownDying(state, c => hasColor(c, 'B') && !c.regenerating && !c.cantRegenerateThisTurn && canTarget(c, card, state)).map(d => d.c), state);
    const swamp = payer(card, ability, state, c => worthOf(c, state) - (c.tapped ? 1 : 0));
    return saved && swamp && value(saved, state) >= 130 ? { targets: [saved.iid], extra: { sacIid: swamp.iid }, urgent: true } : null;
  },
  gainThreeLife(card, state, ability) {
    const damage = total(incoming(state));
    const forests = payersFor(card, ability, state, 'o');
    const lives = damage >= state.o.life && damage < state.o.life + 3 * forests.length;
    return forests.length && lives ? { extra: { sacIid: (forests.find(c => c.tapped) ?? forests[0]).iid }, urgent: true } : null;
  },
  // Only to win with it.
  pumpOtherOrcs(card, state, ability) {
    if (state.active !== 'o' || !blocksMade(state)) return null;
    const lost = payer(card, ability, state, c => value(c, state) + (state.attackers.includes(c.iid) ? 100 : 0));
    const through = unblocked(state).filter(c => c !== lost);
    return lost && totalPower(through, state) + through.filter(c => isOfType(c, 'Orc') && c.iid !== card.iid).length >= state.p.life
      && totalPower(unblocked(state), state) < state.p.life ? { extra: { sacIid: lost.iid } } : null;
  },
  growFromExiled(card, state, ability) {
    const food = bestBy(payersFor(card, ability, state, 'o').filter(c => c.cmc >= 1), c => c.cmc);
    const needed = ownDying(state, c => c.iid === card.iid).length > 0 || (spareMana(state) && toughnessLeft(card, state) < 6);
    return food && needed ? { extra: { sacIid: food.iid } } : null;
  },
  // Whoever is dying anyway pays for these.
  gainLifeSacrificedToughness(card, state) {
    if (!isLand(card)) return null;
    const lost = bestBy(ownDying(state).map(d => d.c), c => getTou(c, state));
    return lost ? { extra: { sacIid: lost.iid }, urgent: true } : null;
  },
  addStorageCounter(card, state) {
    const lost = ownDying(state)[0]?.c ?? (spareMana(state) ? creatures(state, 'o').find(c => value(c, state) <= 100) : null);
    return lost ? { extra: { sacIid: lost.iid } } : null;
  },
  eelShock: (card, state) => (state.o.life > 6 && trickTarget(card, state, () => ({ power: 2 }), { hits: () => true, legal: c => c.iid === card.iid }) ? {} : null),
  armorCounters(card, state) {
    const saved = bestOf(ownDying(state, c => value(c, state) >= 130 && canTarget(c, card, state)).filter(d => d.missing <= (d.c.cmc ?? 0)).map(d => d.c), state);
    return saved ? { targets: [saved.iid], urgent: true } : null;
  },
  matchFoe(card, state) {
    const best = bestBy(foesOf(state, card.iid).map(iid => state.p.bf.find(c => c.iid === iid)).filter(c => c && canTarget(c, card, state)), c => getPow(c, state));
    return blocksMade(state) && best && getTou(card, state) < 1 + getPow(best, state) ? at([best.iid]) : null;
  },
  // It shrinks for good what the werewolf can't kill this time.
  werewolfClaw(card, state) {
    if (!quiet(state) || getPow(card, state) < 1) return null;
    const foes = foesOf(state, card.iid).map(iid => state.p.bf.find(c => c.iid === iid)).filter(c => c && canTarget(c, card, state));
    return at(first(foes.find(c => toughnessLeft(c, state) === 1) ?? foes.find(c => toughnessLeft(c, state) > getPow(card, state))));
  },
  takeDamageInstead(card, state) {
    if (state.active !== 'p' || !blocksMade(state)) return null;
    const hits = incoming(state).filter(h => canTarget(h.source, card, state)
      && !state.turnState.damageTakers?.some(t => t.who === 'o' && t.sourceIid === h.source.iid));
    const best = bestBy(hits, h => h.damage);
    return best && (best.damage < toughnessLeft(card, state) || total(incoming(state)) >= state.o.life) ? { targets: [best.source.iid] } : null;
  },
  addHatchlingCounter: (card, state) => (spareMana(state) && !(card.counters?.HATCHLING >= 2) ? {} : null),
  creatureFromHand: (card, state) => (ownMain(state) && bestHatch(state)?.zone === 'hand' ? {} : null),
  hatchFromGraveyard: (card, state) => (ownMain(state) && bestHatch(state)?.zone === 'gy' ? at([bestHatch(state).c.iid]) : null),
  goblinFromHand: (card, state) => ((spareMana(state) || ownMain(state)) && state.o.hand.some(c => isOfType(c, 'Goblin') && isCre(c)) ? {} : null),
  forestFromHand: (card, state) => (state.o.hand.some(c => isLandOf(c, 'Forest') && c.subtype.includes('Basic')) ? {} : null),
  returnEnchantmentFromGYToHand: (card, state) => (spareMana(state) ? at(first(bestBy(state.o.gy.filter(isEnch), c => c.cmc ?? 0))) : null),
  robGrave: (card, state) => (spareMana(state) || (ownMain(state) && state.phase === PHASE.MAIN_2)
    ? at(first([...state.p.gy, ...state.o.gy].find(isArt))) : null),
  eatTheDead: (card, state) => (card.tapped && quiet(state) ? at(first([...state.p.gy, ...state.o.gy].find(isCre))) : null),
  // In reply to a spell that wants something back.
  exileGraveyard: (card, state) => (top(state)?.targets?.some(t => state.p.gy.some(c => c.iid === t)) ? { targets: ['p'], urgent: true } : null),
  stealLegend: (card, state) => (ownMain(state) || spareMana(state)
    ? at(first(bestOf(creatures(state, 'p').filter(c => isLegendary(c) && canTarget(c, card, state)), state))) : null),
  preach: (card, state) => ((ownMain(state) || spareMana(state)) && creatures(state, 'p').some(c => canTarget(c, card, state)) ? {} : null),
  bleachPlains: (card, state) => (spareMana(state) || (ownMain(state) && state.phase === PHASE.MAIN_2)
    ? at(first(state.p.bf.find(c => isLandOf(c, 'Plains') && !c.bleached && canTarget(c, card, state)))) : null),

  runesword: (card, state) => (state.active === 'o' ? at(trickTarget(card, state, () => ({ power: 2 }), { hits: () => true, legal: c => state.attackers.includes(c.iid) })) : null),
  // Dream Coat, in reply to a spell that looks at colors.
  recolorHost(card, state) {
    const host = state.o.bf.find(c => c.enchantments?.some(e => e.iid === card.iid));
    return host && top(state)?.targets?.includes(host.iid) && safeColor(host, state) ? { urgent: true } : null;
  },
  // The player's Clergy of the Holy Nimbus, if it would die otherwise.
  forbidRegeneration(card, state) {
    if (card.controller !== 'p' || card.cantRegenerateThisTurn || !blocksMade(state)) return null;
    const mortal = { ...card, cantRegenerateThisTurn: true };
    return ownFights(state).some(({ c, foes, allies }) => foes.some(x => x.iid === card.iid)
      && foreseeCombat(c, foes.map(x => (x.iid === card.iid ? mortal : x)), allies, state).some(r => r.foe === mortal && r.attDies)) ? {} : null;
  },

  // The third batch
  nameAndDiscard(card, state, ability) {
    if (!ownMain(state)) return null;
    for (let x = state.p.hand.length; x > 0; x--) if (use(card, ability, state, { xVal: x })) return { xVal: x };
    return null;
  },
  riddle: (card, state) => (spareMana(state) && state.o.lib.length > 5 ? { targets: ['o'] } : null),
  holdUp: (card, state) => (ownMain(state) || spareMana(state) ? destroys(isArt)(card, state) : null),
  // Lands that it doesn't need, or the last points of damage.
  overTheEdge(card, state, ability) {
    const lands = payersFor(card, ability, state, 'o').filter(isLand);
    const wins = 2 * lands.length >= state.p.life;
    return lands.length && (wins || (spareMana(state) && count(state, 'o', isLand) >= 6)) ? { targets: ['p'], extra: { sacIid: lands[0].iid } } : null;
  },
  counterLandDestruction(card, state) {
    const item = top(state);
    return item && CAN_COUNTER.counterLandDestruction(item, state, 'o') ? { targets: [item.id], urgent: true } : null;
  },
  sylex: (card, state) => (ownMain(state) && printedLead(state, 'antiquities') >= 40 ? {} : null),
  gauntletsSwap(card, state) {
    const swap = (ownMain(state) || spareMana(state)) && bestSwap(state);
    return swap && canTarget(swap.c, card, state) && swapGain(state) >= 60 ? { targets: [swap.c.iid] } : null;
  },
  vaultStore: (card, state) => (spareMana(state) && state.o.lib.length > 8 ? {} : null),
  // Once it holds more than the hand, or somebody is about to break it.
  vaultOpen(card, state) {
    const stored = card.vaultIids?.length ?? 0;
    const aimed = top(state)?.targets?.includes(card.iid);
    return stored > state.o.hand.length + (aimed ? 0 : 2) && (aimed || ownMain(state)) ? { urgent: Boolean(aimed) } : null;
  },
  northStar(card, state) {
    if (!beforeAttack(state) || state.o.northStar) return null;
    return outOfColor(state).some(c => buildTapActions(state, String(c.cmc + 4)).affordable) ? {} : null;
  },
  pandorasBox: (card, state) => (spareMana(state) && creatures(state, 'o').length <= creatures(state, 'p').length ? {} : null),
  reflectSpell(card, state) {
    const item = top(state);
    return item?.caster === 'p' && canReflect(item, 'o') && item.card.cmc > 0 ? { targets: [item.id], xVal: mirrorCost(item), urgent: true } : null;
  },
  // Everything at once, to win.
  swordOfTheAges(card, state) {
    const all = creatures(state, 'o').filter(c => getPow(c, state) > 0);
    return totalPower(all, state) >= state.p.life ? { targets: ['p'], extra: { sacIids: all.map(c => c.iid) }, urgent: true } : null;
  },
  // It hits two times out of three.
  chaosOrb(card, state) {
    if (!ownMain(state) && !spareMana(state) && !top(state)?.targets?.includes(card.iid)) return null;
    const best = bestBy(state.p.bf.filter(c => !c.isToken), c => worthOf(c, state));
    return best && worthOf(best, state) >= (isCre(best) ? 160 : 75) ? { targets: [best.iid], urgent: Boolean(top(state)) } : null;
  },
  maskCreature(card, state, ability) {
    if (!ownMain(state)) return null;
    const plans = state.o.hand.filter(c => hidesWell(c) && castableNow(c, state, 'o')).map(c => {
      const down = disguised(c);
      return { c, wanted: { price: applyCostTax(down.cost, down, state), extra: { handIid: c.iid } } };
    });
    return bestBy(plans.filter(p => use(card, ability, state, p.wanted)), p => presence(p.c, state))?.wanted ?? null;
  },
  // Two of the player's that hunt together, before their damage is dealt.
  loseBandsWithOther(card, state) {
    if (!blocksMade(state)) return null;
    const pack = creatures(state, 'p').filter(c => fighting(c, state) && hasBandsWithOther(c, state));
    return pack.length === 1 ? at(first(pack.find(c => canTarget(c, card, state)))) : null;
  },
  wandOfIth: (card, state) => (ownMain(state) && state.phase === PHASE.MAIN_2 && state.p.hand.length ? { targets: ['p'] } : null),
  swapBlockers(card, state) {
    if (state.active !== 'o' || !blocksMade(state) || state.o.life <= 6) return null;
    const lost = creatures(state, 'o').filter(c => toughnessLeft(c, state) <= 2).reduce((sum, c) => sum + value(c, state), 20);
    const best = bestBy(creatures(state, 'p').filter(c => partnersFor(state, c).length && canTarget(c, card, state)), c => bestTrade(state, c).gain);
    return best && bestTrade(state, best).gain >= lost + 40 ? { targets: [best.iid] } : null;
  },

  // More creatures and cards, with mana that nobody needs anymore
  createWaspToken: (card, state) => (spareMana(state) ? {} : null),
  createWolf: (card, state) => (spareMana(state) ? {} : null),
  createSpawnOfAzar: (card, state) => (spareMana(state) ? {} : null),
  chargeBattery: (card, state) => (spareMana(state) && (card.counters?.CHARGE || 0) < 6 ? {} : null),
  bottleOfSuleiman: (card, state) => (ownMain(state) && state.o.life > 8 ? {} : null),
  draw1: (card, state) => (spareMana(state) && state.o.life >= 9 && state.o.hand.length < 6 && state.o.lib.length > 5 ? {} : null),
  drawRevealDiscardIfNonland: (card, state) => (spareMana(state) && state.o.lib.length > 8 ? {} : null),
  discardRandomCreature: (card, state) => (ownMain(state) && state.p.hand.length ? { targets: ['p'] } : null),
  // Somebody has to do it before it kills the AI.
  removeDoomCounter: (card, state) => (quiet(state) && state.phase === PHASE.UPKEEP && (card.counters?.DOOM || 0) >= Math.min(state.o.life - 3, state.p.life) && state.p.life > (card.counters?.DOOM || 0)
    ? { urgent: true } : null),

  // Past the blockers
  grantFlyingEOT: (card, state) => at(evasionTarget(card, state, { keywords: [KEYWORDS.FLYING.id] })),
  grantMountainwalkTarget: (card, state) => at(evasionTarget(card, state, { keywords: [KEYWORDS.MOUNTAINWALK.id] })),
  unblockableTargetPowerLE2: (card, state) => at(evasionTarget(card, state, { unblockable: true }, c => getPow(c, state) <= 2)),
  // Stone Giant throws it, and it dies in the end. Only to win with it.
  grantFlying(card, state) {
    const targets = evasionTarget(card, state, { keywords: [KEYWORDS.FLYING.id] }, c => c.iid !== card.iid && getTou(c, state) < getPow(card, state));
    const thrown = targets && state.o.bf.find(c => c.iid === targets[0]);
    const others = attackers(state).filter(c => c.iid !== card.iid && c !== thrown && !blockable(c, state));
    return thrown && totalPower([thrown, ...others], state) >= state.p.life ? { targets } : null;
  },
  tapTargetWall: (card, state) => (beforeAttack(state) && attackers(state).length
    ? at(first(creatures(state, 'p').find(c => c.subtype?.includes('Wall') && !c.tapped && canTarget(c, card, state)))) : null),
  tapRandomCreatures(card, state, ability) {
    const all = creatures(state, 'p').length + creatures(state, 'o').length;
    if (!theirPhase(state, PHASE.UPKEEP) || creatures(state, 'p').filter(c => !c.tapped && !c.summoningSick).length < 2) return null;
    for (let x = all; x >= Math.ceil(all / 2); x--) if (use(card, ability, state, { xVal: x })) return { xVal: x };
    return null;
  },
  urzasAvengerChoice(card, state) {
    const flying = withBuff(card, { power: -1, toughness: -1, keywords: [KEYWORDS.FLYING.id] });
    return beforeAttack(state) && attackers(state).includes(card) && !flies(card, state) && blockable(card, state) && !blockable(flying, state)
      && getPow(flying, state) >= 2 ? {} : null;
  },

  // In a fight
  pumpCreature: (card, state) => (state.o.hand.length && (state.o.hand.length <= 3 || state.p.life <= 6) ? at(trickTarget(card, state, () => card.mod)) : null),
  pumpWhileTapped: (card, state) => at(trickTarget(card, state, () => ({ power: 1, toughness: 1 }), { hits: () => true })),
  osaiVulturesPump: (card, state) => (card.counters?.CARRION >= 2
    && trickTarget(card, state, () => ({ power: 1, toughness: 1 }), { hits: () => true, legal: c => c.iid === card.iid }) ? {} : null),
  gainFirstStrikeEOT: (card, state) => (!hasKw(card, KEYWORDS.FIRST_STRIKE.id, state)
    && trickTarget(card, state, () => ({ keywords: [KEYWORDS.FIRST_STRIKE.id] }), { legal: c => c.iid === card.iid }) ? {} : null),
  pumpRandomPowerEOT: (card, state) => (trickTarget(card, state, () => ({ power: 1 }), { hits: () => true, legal: c => c.iid === card.iid }) ? {} : null),
  // Sorceress Queen makes a 0/2 of whoever hurts most.
  setPT02(card, state) {
    if (!blocksMade(state)) return null;
    const small = c => withBuff(c, { power: -getPow(c, state), toughness: 2 - getTou(c, state) });
    const gains = combats(state).flatMap(({ att, blockers, blocked }) => {
      const foes = state.active === 'p' ? [att] : blockers;
      return foes.filter(foe => foe.iid !== card.iid && canTarget(foe, card, state)).map(foe => {
        if (!blocked) return { iid: foe.iid, gain: 12 * getPow(foe, state) };
        const mine = ownFights(state).filter(f => f.foes.some(x => x.iid === foe.iid));
        return { iid: foe.iid, gain: mine.reduce((sum, f) => sum + combatOutcome(f.c, f.foes.map(x => (x.iid === foe.iid ? small(x) : x)), f.allies, state)
          - combatOutcome(f.c, f.foes, f.allies, state), 0) };
      });
    });
    const best = bestBy(gains, g => g.gain);
    return best?.gain >= 20 ? { targets: [best.iid] } : null;
  },
  // Radjan Spirit brings down an attacker that the AI's creatures can stop then.
  removeFlying(card, state) {
    if (!theirPhase(state, PHASE.COMBAT_AFTER_ATTACKERS)) return null;
    const guards = creatures(state, 'o').filter(c => !c.tapped && c.iid !== card.iid);
    const grounded = combats(state).map(f => f.att).filter(c => flies(c, state) && canTarget(c, card, state)
      && !guards.some(b => canBlockDuel(b, c, state.o.bf, state)) && guards.some(b => getTou(b, state) > getPow(c, state)));
    return at(first(bestBy(grounded, c => value(c, state))));
  },

  // Hurr Jackal: what is about to die could still regenerate.
  cantRegenTarget(card, state) {
    if (!blocksMade(state)) return null;
    const saved = c => !c.cantRegenerateThisTurn && (c.regenerating || /regenerate/i.test(c.activated?.effect ?? '') || c.enchantments?.some(e => /regenerat/i.test(e.name ?? '')));
    const doomed = ownFights(state).flatMap(({ c, foes, allies }) => foreseeCombat(c, foes, allies, state).filter(r => r.attDies).map(r => r.foe))
      .filter(c => saved(c) && canTarget(c, card, state));
    return at(first(bestBy(doomed, c => value(c, state))));
  },
  // Helm of Chatzuk. The AI attacks in a band with whoever got it (planAttack), or divides the damage among its blockers.
  grantBandingBlue: (card, state) => ABILITIES.grantBandingEOT(card, state, card.activated, c => hasColor(c, 'U')),
  grantBandingEOT(card, state, ability, may = () => true) {
    const legal = c => may(c) && canTarget(c, card, state);
    if (beforeAttack(state)) return at(first(bandLeader(attackers(state), state, legal)));
    if (state.active !== 'p' || !blocksMade(state)) return null;
    const saved = combats(state).filter(f => f.blockers.length > 1 && !f.blockers.some(b => hasKw(b, KEYWORDS.BANDING.id, state))).map(({ att, blockers }) => {
      const lost = order => {
        let left = getPow(att, state);
        return order.reduce((sum, b) => {
          const needs = toughnessLeft(b, state);
          const dies = left >= needs;
          left = Math.max(0, left - needs);
          return sum + (dies ? value(b, state) : 0);
        }, 0);
      };
      // The attacker kills as many as it can. With banding, the AI divides the damage.
      const theirs = lost([...blockers].sort((a, b) => toughnessLeft(a, state) - toughnessLeft(b, state) || (b.cmc || 0) - (a.cmc || 0)));
      return { b: blockers.find(legal), gain: theirs - spreadDamage(getPow(att, state), blockers, att, state).lost };
    });
    const best = bestBy(saved, s => s.gain);
    return best?.gain >= 20 ? at(first(best.b)) : null;
  },

  // Prevention
  // Jade Monolith: the AI takes the damage instead of the creature.
  chooseDamageShieldSourceForTarget(card, state) {
    const item = top(state);
    const cost = d => (item ? burnDamage(item.card, item.xVal) : Math.max(...d.foes.map(foe => getPow(foe, state))));
    const best = bestBy(dying(state).filter(d => value(d.c, state) >= WORTH_LIFE && canTarget(d.c, card, state)
      && cost(d) >= d.missing && state.o.life - total(incoming(state)) - cost(d) >= 6), d => value(d.c, state));
    return best ? { targets: [best.c.iid], urgent: true } : null;
  },
  preventDamage1Any: preventOne,
  preventDamage1Creature: (card, state) => (dying(state).length ? preventOne(card, state) : null),
  preventDamage2Self: (card, state) => (total(incoming(state)) >= 2 && (state.active === 'p' || top(state)) ? {} : null),
  chooseDamageShieldSource(card, state) {
    const matches = c => (card.damageShieldColors?.some(color => hasColor(c, color)) || (card.damageShieldTypes?.includes('artifact') && isArt(c))
      || (card.damageShieldTypes?.includes('colorless') && isColorless(c)) || (card.damageShieldKeyword && isCre(c) && hasKw(c, card.damageShieldKeyword, state)));
    const price = /payLife/.test(card.activated?.cost) ? 1 : 0;
    return incoming(state).some(h => h.damage > price && matches(h.source)) ? { urgent: true } : null;
  },
  addCreatureDamageShieldSelf(card, state) {
    const doomed = dying(state).find(d => d.c.iid === card.iid);
    const ready = state.turnState?.creatureDamageShields?.[card.iid]?.length ?? 0;
    return doomed && ready < doomed.missing && state.o.life - doomed.missing >= 8 ? {} : null;
  },

  // Lands and artifacts
  becomeForestWhileHere(card, state) {
    if (state.active !== 'o' || state.phase !== PHASE.MAIN_2 || !quiet(state)) return null;
    const lands = state.p.bf.filter(c => isLand(c) && !isLandOf(c, 'Forest') && canTarget(c, card, state));
    return lands.length ? { targets: [selectLandToDestroy({ ...state, p: { ...state.p, bf: lands } }).iid] } : null;
  },
  // Xenic Poltergeist: a Mox has mana value 0 and dies as a creature. A big artifact of its own can block or attack.
  animateArtifactUntilEnd(card, state) {
    if (!ownMain(state)) return null;
    const mox = state.p.bf.find(c => isArt(c) && !isCre(c) && !c.cmc && canTarget(c, card, state));
    const big = bestBy(state.o.bf.filter(c => isArt(c) && !isCre(c) && c.cmc >= 3 && canTarget(c, card, state)), c => c.cmc);
    return at(first(mox ?? (state.phase === PHASE.MAIN_2 ? big : null)));
  },
  untapHost(card, state) {
    const host = state.o.bf.find(c => c.enchantments?.some(e => e.iid === card.iid));
    return host?.tapped && ownMain(state) ? {} : null;
  },
  faerieDragon: (card, state) => (ownMain(state) && state.phase === PHASE.MAIN_2 && creatures(state, 'p').length > creatures(state, 'o').length ? {} : null),

  // Mishra's Factory attacks if nothing can kill it, and blocks what it can stop.
  animateLand(card, state) {
    if (isCre(card) || card.tapped) return null;
    const worker = { ...card, typeEff: 'Artifact Land Creature', power: 2, toughness: 2 };
    if (beforeAttack(state) && !card.summoningSick) {
      const guards = creatures(state, 'p').filter(b => canBlockDuel(b, worker, state.p.bf, state));
      return guards.every(b => getPow(b, state) < 2) || guards.length < attackers(state).length ? {} : null;
    }
    if (!theirPhase(state, PHASE.COMBAT_AFTER_ATTACKERS)) return null;
    const fights = combats(state).map(f => f.att).filter(a => canBlockDuel(worker, a, state.o.bf, state));
    const inDanger = totalPower(combats(state).map(f => f.att), state) >= state.o.life;
    return fights.some(a => getPow(a, state) < 2 || (toughnessLeft(a, state) <= 2 && value(a, state) >= 130)) || (inDanger && fights.length) ? {} : null;
  },
  pumpAssemblyWorker: (card, state) => (isCre(card) && fighting(card, state) ? null
    : at(trickTarget(card, state, () => ({ power: 1, toughness: 1 }), { hits: () => true, legal: c => c.id === card.id && c.iid !== card.iid }))),
};

const safeColor = (host, state) => ['B', 'W', 'U', 'R', 'G'].find(color => failsOn(top(state), color) && !hasColor(host, color));

// Sorrow's Path: whom this blocker trades places with, and what that does for the AI's attackers.
function bestTrade(state, blocker) {
  const fight = (attIid, b) => combatOutcome(state.o.bf.find(c => c.iid === attIid), [b], [], state);
  const trades = partnersFor(state, blocker).map(partner => {
    const [[a], [b]] = [blocksOf(state, blocker.iid), blocksOf(state, partner.iid)];
    return { partner, gain: fight(a, partner) + fight(b, blocker) - fight(a, blocker) - fight(b, partner) };
  });
  return bestBy(trades, t => t.gain) ?? { gain: -Infinity };
}

/** Metamorphosis: a creature on the table for a better one from the hand, or null. */
function changed(state) {
  const plans = [];
  for (const food of creatures(state, 'o')) {
    const lands = { ...state, o: { ...state.o, bf: state.o.bf.filter(c => c !== food) } };
    for (const to of state.o.hand.filter(isCre)) {
      const gain = presence(to, state) - presence(food, state);
      for (const color of gain >= 60 ? ['W', 'U', 'B', 'R', 'G'] : []) {
        const mana = { ...state.o.mana, [color]: (state.o.mana[color] || 0) + 1 + (food.cmc ?? 0) };
        // One green mana is for the Metamorphosis itself.
        const paid = { ...lands, o: { ...lands.o, mana, bf: lands.o.bf.filter(c => c !== lands.o.bf.find(l => isLandOf(l, 'Forest') && !l.tapped)) } };
        if (!buildTapActions(state, applyCostTax(to.cost, to, state)).affordable && buildTapActions(paid, applyCostTax(to.cost, to, state)).affordable) plans.push({ food, to, color, gain });
      }
    }
  }
  return bestBy(plans, p => p.gain) ?? null;
}

// Triassic Egg: the best creature there is to hatch, if it is worth the Egg.
function bestHatch(state) {
  const eggs = ['hand', 'gy'].flatMap(zone => state.o[zone].filter(isCre).map(c => ({ zone, c })));
  const best = bestBy(eggs, e => presence(e.c, state));
  return best && presence(best.c, state) >= 150 ? best : null;
}

function preventOne(card, state) { return preventSome(card, state, 1); }
function preventSome(card, state, amount) {
  const saved = dying(state).filter(d => d.missing <= amount);
  if (saved.length) return { targets: [bestBy(saved, d => value(d.c, state)).c.iid], urgent: true };
  // A point of life, if there is nobody to save.
  return total(incoming(state)) > 0 && state.active === 'p' ? { targets: ['o'] } : null;
}

/** One use of an ability that has a rule here and is worth it now, or null. */
export function planAbility(state) {
  if (top(state) && top(state).caster !== 'p') return null;
  // Carrionette waits in the graveyard.
  const buried = state.o.gy.filter(c => c.activatedAbilities?.some(a => a.zone === 'gy')).map(c => ({ ...c, controller: 'o' }));
  for (const card of [...state.o.bf, ...state.p.bf, ...buried]) {
    // The second creature that Fusion melded has its own ability.
    for (const ability of [card.activated, card.lordAbilityGiven, card.secondAbility && { ...card.secondAbility, id: 'second' }, ...(card.activatedAbilities ?? [])]) {
      if (card.controller === 'p' && !ability?.anyPlayer && !ability?.hostControllerOnly) continue;
      if ((ability?.zone === 'gy') !== buried.includes(card)) continue;
      const rule = ability && ABILITIES[ability.effect];
      if (!rule || !isUsable(card, ability, state)) continue;
      const wanted = rule(card, state, ability);
      const action = wanted && use(card, ability, state, wanted);
      if (action) return action;
    }
  }
  return null;
}

/**
 * Cycling, in the AI's own main phase when it has nothing else to do. A land goes when there are plenty, a creature or
 * other permanent when it costs far more than the lands there are, and a spell when there is nothing to aim it at.
 * Early on, without a land in hand, anything that can't be cast goes to look for one.
 */
export function planCycle(state) {
  if (!ownMain(state)) return null;
  const lands = count(state, 'o', isLand);
  const needsLand = lands < 4 && !state.o.hand.some(isLand);
  const useless = card => {
    if (isLand(card)) return lands >= 5 || state.o.hand.filter(isLand).length >= 3;
    if (state.phase !== PHASE.MAIN_2 && !needsLand) return false;
    if (needsLand && card.cmc > lands) return true;
    if (card.cmc > lands + 2) return true;
    return (isInst(card) || isSort(card)) && card.steps && card.aim !== 'anySpell' && spellTargets(card, state) === null && card.aim !== undefined;
  };
  for (const card of state.o.hand.filter(c => c.cycling && useless(c))) {
    const { affordable, tapActions } = buildTapActions(state, cyclingCost(card, 'o', state));
    if (affordable) return { type: 'CYCLE', sourceId: card.iid, _tapActions: tapActions };
  }
  return null;
}

/** A creature from the hand by way of Illusionary Mask, or null. */
export function planMask(state) {
  const mask = state.o.bf.find(c => c.activated?.effect === 'maskCreature' && isUsable(c, c.activated, state));
  const wanted = mask && ABILITIES.maskCreature(mask, state, mask.activated);
  return wanted ? use(mask, mask.activated, state, wanted) : null;
}

// --- MORE MANA ----------------------------------------------------------------

/**
 * Apprentice Wizard, a mana battery, Ley Druid, Energy Tap or Drain Power, for a card in `wanted` that is out of reach.
 * `after` is the state with the mana, and `waits` is for one that has to resolve first. Null if nothing helps.
 */
/**
 * Multichannel: the mana of any color that the AI still lacks for this card, or null if it would cost too much life.
 * `used` is how often it has paid this turn. Only the first one is free.
 */
export function lifeMana(state, card, used) {
  const cost = applyCostTax(card.cost ?? '', card, state);
  const colors = [...new Set(cost.match(/[WUBRG]/g) ?? ['G'])];
  let mixes = [''];
  for (let n = 0; n <= 5; n++) {
    if (n) mixes = mixes.flatMap(mix => colors.filter(c => !mix || c >= mix[mix.length - 1]).map(c => mix + c));
    if (2 * Math.max(0, used ? n : n - 1) > Math.max(0, Math.min(8, state.o.life - 8))) return null;
    const found = mixes.find(mix => {
      const mana = { ...state.o.mana };
      for (const color of mix) mana[color] = (mana[color] || 0) + 1;
      return buildTapActions({ ...state, o: { ...state.o, mana } }, cost).affordable;
    });
    if (found !== undefined) return found;
  }
  return null;
}

export function planBoost(state, wanted) {
  if (!ownMain(state) || !wanted.length) return null;
  const tapped = (from, iids) => ({ ...from, o: { ...from.o, bf: from.o.bf.map(c => (iids.has(c.iid) ? { ...c, tapped: true } : c)) } });
  const plus = (from, mana) => {
    const pool = { ...from.o.mana };
    for (const m of mana) pool[m] = (pool[m] || 0) + 1;
    return { ...from, o: { ...from.o, mana: pool } };
  };
  const options = [];
  // `cost` is what the pool pays of the ability, as far as it can. The taps pay the rest, and whatever floats after that is ignored.
  const add = (action, mana, own, waits, spent = true, cost = '') => action && options.push({ action, waits, after: plus(
    tapped({ ...state, o: { ...state.o, mana: payMana(state.o.mana, cost) } }, new Set([...(spent ? (action._tapActions ?? []).map(a => a.iid) : []), ...own])), mana) });

  for (const card of [...state.o.bf, ...state.p.bf.filter(c => c.activatedAbilities?.some(a => a.foesOnly))]) {
    for (const ability of [card.activated, ...(card.activatedAbilities ?? [])]) {
      if (!ability || (card.controller === 'p' && !ability.foesOnly) || !isUsable(card, ability, state)) continue;
      if (ability.effect === 'paidMana') {
        for (const mana of ability.mana === 'any' ? ['W', 'U', 'B', 'R', 'G'] : [ability.mana]) {
          add(use(card, ability, state, { extra: ability.mana === 'any' ? { chosenColor: mana } : {} }), mana, [card.iid], false, true, manaIn(ability.cost));
        }
      } else if (ability.effect === 'twoMana') {
        // Goblin Foresters: a Forest for good, so only with lands to spare, and one that is tapped already if there is one.
        const forest = count(state, 'o', isLand) >= 5 ? payer(card, ability, state, c => (c.tapped ? 0 : 1)) : null;
        for (const mana of forest ? ['RR', 'BR', 'BB'] : []) add(use(card, ability, state, { extra: { sacIid: forest.iid, chosenColor: mana } }), mana, [card.iid, forest.iid], false);
      } else if (ability.effect === 'makeMana') {
        // A creature or a card is only given up for mana when it is lost anyway. Rain of Filth's lands are for using.
        if (SPENDS_FOR_MANA.has(card.id) && !isDoomed(card, state)) continue;
        // Shylock's Mazer wants four mana back next turn, so only with that much and nothing left to pay.
        if (ability.makes.charges && (card.counters?.CHARGE > 0 || count(state, 'o', isLand) < 4)) continue;
        // One color, or what the cards that it is for lack.
        const { n, of = '' } = ability.makes;
        const mixes = new Set([...of].map(color => color.repeat(n)));
        for (const { cost } of ability.makes.same || !of ? [] : wanted) {
          const pips = [...(cost ?? '')].filter(m => of.includes(m));
          if (pips.length) [pips.slice(0, n), pips.slice(-n)].forEach(p => mixes.add([...p, ...Array(n - p.length).fill(p[0])].join('')));
        }
        for (const mana of of ? mixes : ['']) add(use(card, ability, state, { extra: { ...(of && { chosenColor: mana }) } }), manaMade(ability, card, mana), [card.iid], false);
      } else if (ability.effect === 'batteryMana') {
        const xVal = (card.counters?.CHARGE || 0) + 1;
        add(use(card, ability, state, { xVal }), card.batteryColor.repeat(xVal), [card.iid], false);
      } else if (ability.effect === 'untapXLands') {
        // Candelabra of Tawnos: tap all lands that give more than one mana, pay X with one from each, and untap them.
        const rich = richLands(state).filter(c => !c.tapped);
        const mana = rich.map(c => landMana(c, state).slice(1)).join('');
        if (rich.length > 1) {
          add({ type: 'ACTIVATE_ABILITY', sourceId: card.iid, targets: [], xVal: rich.length,
            _tapActions: rich.map(c => ({ type: 'TAP_LAND', who: 'o', iid: c.iid, mana: c.produces[0] })) }, mana, [card.iid], true, false);
        }
      } else if (ability.effect === 'untapLand') {
        const land = state.o.bf.find(c => isLand(c) && c.tapped && c.produces?.length);
        if (land) add(use(card, ability, state, { targets: [land.iid] }), land.produces[0], [card.iid], true);
      }
    }
  }
  // Mana Beetle, once it is in the graveyard. What makes mana every turn goes first.
  for (const card of state.o.gy.filter(c => c.graveMana)) add({ type: 'ACTIVATE_ABILITY', sourceId: card.iid, targets: [], _tapActions: [] }, card.graveMana, [], false);
  // Metamorphosis pays for one creature with another.
  const meta = state.o.hand.find(c => c.effect === 'metamorphosis');
  const change = meta && changed(state);
  if (change) {
    const { tapActions, affordable } = buildTapActions(state, meta.cost);
    if (affordable) return { action: { type: 'PLAY_CARD', cardId: meta.iid, targets: [], _tapActions: tapActions, _xVal: null }, waits: true, card: change.to };
  }
  for (const card of state.o.hand) {
    if (!['drainPower', 'energyTap', 'cremation'].includes(card.effect)) continue;
    const { tapActions, affordable } = buildTapActions(state, card.cost);
    if (!affordable) continue;
    const spell = targets => ({ type: 'PLAY_CARD', cardId: card.iid, targets, _tapActions: tapActions, _xVal: null });
    if (card.effect === 'cremation') {
      const fuel = cremationFuel(state);
      if (fuel) add(spell([]), 'U'.repeat(fuelIn(fuel)), [], true);
    } else if (card.effect === 'drainPower') {
      add(spell(['p']), state.p.bf.filter(c => isLand(c) && !c.tapped).map(c => c.produces?.[0] ?? 'C'), [], true);
    } else {
      const source = bestBy(creatures(state, 'o').filter(c => !c.tapped && c.cmc > card.cmc && canTarget(c, card, state) && !attackers(state).includes(c)), c => c.cmc);
      if (source) add(spell([source.iid]), 'C'.repeat(source.cmc), [source.iid], true);
    }
  }
  const culling = state.o.hand.find(makesMana);
  const least = culling && weakest(state);
  if (least) {
    const { tapActions, affordable } = buildTapActions(state, applyCostTax(culling.cost, culling, state));
    const mana = culling.steps.find(s => s.op === 'addMana').mana;
    if (affordable) options.push({ waits: true, action: { type: 'PLAY_CARD', cardId: culling.iid, targets: [], _tapActions: tapActions, _xVal: null },
      after: plus(tapped(state, new Set(tapActions.map(a => a.iid))), mana), worth: c => (isCre(c) ? presence(c, state) : 30 + 15 * c.cmc) >= (isDoomed(least, state) ? 0 : value(least, state)) + 60 });
  }
  const inOrder = [...wanted].sort((a, b) => b.cmc - a.cmc);
  // An Antimana doubles tapped lands of its two types, so the AI taps all of its lands first. Little may be left to burn it.
  for (const card of state.o.hand.filter(c => c.effect === 'antimana')) {
    const lands = state.o.bf.filter(c => isLand(c) && !c.tapped && landColors(c, state).length);
    const colorOf = c => landColors(c, state)[0];
    const doubled = Object.entries(card.manaFor).flatMap(([type, color]) => state.o.bf.filter(c => isLandOf(c, type) && (c.tapped || lands.includes(c))).map(() => color));
    const mana = [...lands.map(colorOf), ...doubled];
    const all = mana.length + Object.values(state.o.mana).reduce((sum, n) => sum + n, 0);
    if (!doubled.length || !inOrder.some(c => c !== card && all - c.cmc <= 2)) continue;
    add({ type: 'PLAY_CARD', cardId: card.iid, targets: [], _xVal: null, _tapActions: lands.map(c => ({ type: 'TAP_LAND', who: 'o', iid: c.iid, mana: colorOf(c) })) }, mana, [], true);
  }
  for (const card of state.o.hand.filter(c => c.effect === 'manaExplosion' || c.effect === 'multichannel')) {
    const { tapActions, affordable } = buildTapActions(state, applyCostTax(card.cost, card, state));
    if (!affordable) continue;
    const action = { type: 'PLAY_CARD', cardId: card.iid, targets: [], _tapActions: tapActions, _xVal: null };
    const after = tapped(state, new Set(tapActions.map(a => a.iid)));
    if (card.effect === 'manaExplosion') {
      options.push({ action, waits: true, after: { ...after, turnState: { ...after.turnState, manaExplosions: (after.turnState.manaExplosions ?? 0) + 1 } } });
    } else {
      const reached = inOrder.find(c => c !== card && lifeMana(after, c, 0));
      if (reached) return { action, waits: true, card: reached };
    }
  }
  // Urza's Spectral Shift: the whole cost of a card, in colors that the AI's lands don't make.
  const shift = state.o.hand.find(c => c.effect === 'spectralShift');
  for (const card of shift ? inOrder.filter(c => c !== shift && !/X/.test(c.cost ?? '')) : []) {
    const cost = applyCostTax(card.cost, card, state);
    const xVal = Object.values(parseMana(cost)).reduce((sum, n) => sum + n, 0);
    const { tapActions, affordable } = buildTapActions(state, addCosts(String(xVal), applyCostTax(shift.cost.replace('X', ''), shift, state)));
    if (affordable && !buildTapActions(state, cost).affordable) return { action: { type: 'PLAY_CARD', cardId: shift.iid, targets: [], _tapActions: tapActions, _xVal: xVal }, waits: true, card };
  }
  for (const card of inOrder) {
    const option = options.find(o => o.action.cardId !== card.iid && (o.worth?.(card) ?? true) && buildTapActions(o.after, applyCostTax(card.cost, card, state)).affordable);
    if (option) return { ...option, card };
  }
  return null;
}

// --- CHOICES ------------------------------------------------------------------

/** Answers a choice about how a card works. The first option if there is nothing to weigh. */
export function chooseOption(choice, state) {
  const ids = choice.options.map(o => o.id);
  // Thran Turbine: mana that nothing uses would burn, so the AI takes it only if it has something to do with it.
  if (choice.kind === 'triggered_ability_choice' && getBF(state, choice.sourceCardId)?.id === 'thran_turbine') {
    const floating = { ...state, phase: PHASE.UPKEEP, pendingChoice: null, stack: [], triggerQueue: [],
      o: { ...state.o, noSpellMana: 2, mana: { ...state.o.mana, C: state.o.mana.C + 2 } } };
    return planAbility(floating) ? 'yes' : 'no';
  }
  if (choice.kind === 'basicLandTypeChoice') {
    const land = state.p.bf.find(c => c.iid === choice.targetIid);
    // Merfolk with their lord walk past anyone who has an Island, and sea monsters attack nobody else.
    const wants = c => c.attackRequiresDefenderLand === 'Island' || hasKw(c, KEYWORDS.ISLANDWALK.id, state);
    if (land && ids.includes('Island') && !landsOf(state, 'p', 'Island') && creatures(state, 'o').some(wants)) return 'Island';
    // Otherwise the type that the player has the least use for.
    if (land) return bestBy(ids, type => -landsOf(state, 'p', type) * 2 - (isLandOf(land, type) ? 100 : 0) - spellsOf(state, type));
    return bestBy(ids, type => landsOf(state, 'p', type));
  }
  // Cleansing, a point of life for each land. The first ones are the ones it needs most.
  if (choice.kind === 'cleansing') return state.o.life > 8 && choice.saved.length < 6 ? ids[0] : 'DONE';
  // Preacher takes the one the AI can best do without.
  if (choice.kind === 'preacher') return bestBy(ids, id => -presence(state.o.bf.find(c => c.iid === id), state));
  if (choice.kind === 'putFromHand') {
    const cards = state.o.hand.filter(c => ids.includes(c.iid));
    return bestBy(cards, c => (isCre(c) ? presence(c, state) : worthOf(c, state)))?.iid ?? 'NONE';
  }
  if (choice.kind === 'recall') {
    const use = c => keepWorth(c, state);
    const cards = [...state.o.hand, ...state.o.gy].filter(c => ids.includes(c.iid));
    return bestBy(cards, c => (choice.stage === 'discard' ? -use(c) : use(c)))?.iid ?? ids[0];
  }
  // Dauthi Mindripper, for two cards or more.
  if (choice.sourceCardId && ids.includes('yes') && getBF(state, choice.sourceCardId)?.id === 'dauthi_mindripper') return state.p.hand.length >= 2 ? 'yes' : 'no';
  if (choice.sourceCardId && ids.includes('yes')) {
    const source = getBF(state, choice.sourceCardId);
    // Manabond empties the hand, so only when there is nothing but lands in it.
    if (source?.id === 'manabond') return state.o.hand.length && state.o.hand.every(isLand) ? 'yes' : 'no';
    // Chaotic Goo gambles as long as it survives a loss. Magmasaur bursts once that wins the duel or sweeps the player's side.
    if (source?.id === 'chaotic_goo') return source.counters?.P1P1 > 1 ? 'yes' : 'no';
    if (source?.id === 'magmasaur') {
      const n = raised(state, null, source.counters?.P1P1 ?? 0);
      return n && sweepGain(state, n, c => !flies(c, state) && c.iid !== source.iid) >= value(source, state) ? 'no' : 'yes';
    }
  }
  const chosen = ANSWERS[choice.kind]?.(choice, state, ids);
  if (chosen) return chosen;
  if (ids.includes('flying') && ids.includes('firststrike')) return 'flying';
  return ids[0];
}
/** Everything on the table, the life totals and the hands, from the AI's side. */
const standing = state => (state.over ? { o: 1e6, p: -1e6 }[state.over.winner] ?? 0
  : ['o', 'p'].reduce((sum, who, i) => sum + (i ? -1 : 1) * (state[who].bf.reduce((all, c) => all + worthOf(c, state), 0) + 12 * state[who].life + 40 * state[who].hand.length), 0));

/**
 * Word of Command: the card of the player's that does them the most harm, played with their own lands, and what it is aimed at.
 * It tries each of them. `aims(card)` are the targets the card may have, null if it needs none.
 */
export function commandPlan(choice, state, aims) {
  const before = { ...state, pendingChoice: null };
  const plans = [];
  for (const { id, unable } of choice.options) {
    if (unable) { plans.push({ optionId: id, gain: 0 }); continue; }
    const card = state.p.hand.find(c => c.iid === id);
    for (const tgt of aims(card) ?? [undefined]) {
      const played = playCommanded(before, 'p', card, { tgt });
      const after = played?.stack.length > before.stack.length ? duelReducer(played, { type: 'RESOLVE_STACK' }) : played;
      plans.push({ optionId: id, ...(tgt && { tgt }), gain: after ? standing(after) - standing(before) : 0 });
    }
  }
  const { gain, ...best } = bestBy(plans, p => p.gain) ?? { optionId: choice.options[0].id };
  return best;
}

/**
 * Unnatural Selection: whether to cast the card, at what and with which X, as { optionId, tgt, xVal, taps }. It tries each target.
 * `aims(card)` are the targets the card may have, null if it needs none.
 */
export function freeCastPlan(choice, state, aims) {
  const card = state.o.lib.find(c => c.iid === choice.iid);
  const before = { ...state, pendingChoice: choice };
  let [xVal, taps] = [0, []];
  for (let x = 1; /X/.test(card.cost ?? '') && x <= 20; x++) {
    const { tapActions, affordable } = buildTapActions(state, String(xToPay(card, state, x)));
    if (!affordable) break;
    [xVal, taps] = [x, tapActions];
  }
  const targets = aims(card);
  // Without a target it can't be played, and goes to the graveyard.
  if (targets?.length === 0) return { optionId: 'PLAY', taps: [] };
  const plans = (targets ?? [undefined]).map(tgt => {
    const answer = { optionId: 'PLAY', ...(tgt && { tgt }), ...(xVal && { xVal }) };
    const cast = duelReducer(taps.reduce((s, act) => duelReducer(s, act), before), { type: 'RESOLVE_CHOICE', ...answer });
    const after = cast.stack.length > before.stack.length ? duelReducer(cast, { type: 'RESOLVE_STACK' }) : cast;
    return { ...answer, taps, gain: standing(after) - standing({ ...state, pendingChoice: null }) };
  });
  const { gain = 0, ...best } = bestBy(plans, p => p.gain) ?? {};
  return best.optionId && gain >= 0 ? best : { optionId: 'NO', taps: [] };
}

const inPlayOf = (state, ids) => [...state.o.bf, ...state.p.bf].filter(c => ids.includes(c.iid));

/** Answers to the questions of single cards, by the kind of the choice. */
const ANSWERS = {
  abundanceOrder: () => 'NONE',
  // A land while the AI is short of them, and then spells.
  abundance: (choice, state) => (state.o.bf.filter(isLand).length + state.o.hand.filter(isLand).length < 5 ? 'LAND' : 'NONLAND'),
  // The AI guesses from the colors that the player has shown.
  glassNumber: (choice, state) => String(Math.max(1, Math.min(choice.options.length, Math.round(state.p.hand.length / 2)))),
  glassColor: (choice, state, ids) => bestBy(ids, color => [...state.p.bf, ...state.p.gy].filter(c => hasColor(c, color)).length),
  // Artifacts of Urza's block
  undamp: (choice, state, ids) => bestBy(inPlayOf(state, ids), c => -worthOf(c, state))?.iid ?? 'NONE',
  // Half of the life, and never so much that a few attacks end the game.
  anyLife: (choice, state) => String(Math.max(0, Math.min(Math.floor(state.o.life / 2), state.o.life - 8))),
  scythe: (choice, state, ids) => bestOf(creatures(state, 'p').filter(c => ids.includes(c.iid)), state)?.iid ?? bestBy(inPlayOf(state, ids), c => -value(c, state)).iid,
  feedCard: (choice, state, ids) => bestBy(state.o.hand.filter(c => ids.includes(c.iid)), c => (isLand(c) ? 1 : -(c.cmc ?? 0)))?.iid ?? 'NONE',
  smoke: (choice, state, ids) => bestBy(inPlayOf(state, ids), c => (c.tapped ? 1 : 0) - worthOf(c, state)).iid,
  umbilicus: (choice, state, ids) => (ids.includes('NONE') && state.o.life > 8 ? 'NONE' : bestBy(inPlayOf(state, ids), c => (isLand(c) ? 1 : 0) - worthOf(c, state)).iid),
  // Green cards of Urza's block
  // With lands to spare, one of them buys the Wurm back a turn later.
  wurm: (choice, state, ids) => (choice.owner === 'p' && count(state, 'o', isLand) >= 5 ? bestBy(inPlayOf(state, ids), c => (c.tapped ? 1 : 0) - worthOf(c, state))?.iid ?? 'NONE' : 'NONE'),
  carpet: (choice, state) => ['W', 'U', 'B', 'R', 'G'].find(color => state.o.hand.some(c => (c.cost ?? '').includes(color))) ?? 'G',
  mayDraw: () => 'yes',
  feedWurm: (choice, state, ids) => bestBy(inPlayOf(state, ids), c => -worthOf(c, state))?.iid ?? 'NONE',
  // Red cards of Urza's block
  gamble: (choice, state, ids) => bestBy(state.o.lib.filter(c => ids.includes(c.iid)), c => (isLand(c) ? 0 : c.cmc ?? 0)).iid,
  putFromHand: (choice, state, ids) => bestBy(state.o.hand.filter(c => ids.includes(c.iid)), c => c.cmc ?? 0)?.iid ?? 'NONE',
  weld: (choice, state, ids) => bestBy([...state.o.gy, ...state.p.gy].filter(c => ids.includes(c.iid)), c => c.cmc ?? 0).iid,
  // A creature that the damage kills, or else the player.
  incendiary: (choice, state, ids) => bestOf(creatures(state, 'p').filter(c => ids.includes(c.iid) && toughnessLeft(c, state) <= choice.amount), state)?.iid ?? 'p',
  loseLand: (choice, state, ids) => bestBy(inPlayOf(state, ids), c => (c.tapped ? 1 : 0) - worthOf(c, state)).iid,
  wildfire: (choice, state, ids) => bestBy(inPlayOf(state, ids), c => (c.tapped ? 1 : 0) - worthOf(c, state)).iid,
  // Black cards of Urza's block
  plagueType: (choice, state, ids) => bestBy(ids, type => {
    const of = who => creatures(state, who).filter(c => c.subtype?.split(' ').includes(type)).length;
    return of('p') - of('o');
  }),
  exhume: (choice, state, ids) => bestBy(state.o.gy.filter(c => ids.includes(c.iid)), c => c.cmc ?? 0).iid,
  illGotten: (choice, state, ids) => bestBy(state.o.gy.filter(c => ids.includes(c.iid)), c => c.cmc ?? 0)?.iid ?? 'NONE',
  snatch: (choice, state, ids) => bestBy(state.o.hand.filter(c => ids.includes(c.iid)), c => c.cmc ?? 0)?.iid ?? 'NONE',
  beetles: (choice, state, ids) => bestBy(state.p.gy.filter(c => ids.includes(c.iid)), c => (isCre(c) ? 10 : 0) + (c.cmc ?? 0))?.iid ?? 'NONE',
  // A cheap creature keeps Contamination, a good one doesn't.
  contaminationToll: (choice, state, ids) => {
    const cheap = bestBy(inPlayOf(state, ids), c => -value(c, state));
    return cheap && value(cheap, state) <= 60 ? cheap.iid : 'NONE';
  },
  forfeit: (choice, state, ids) => bestBy(inPlayOf(state, ids), c => -worthOf(c, state)).iid,
  victimize: (choice, state, ids) => bestBy(inPlayOf(state, ids), c => -value(c, state)).iid,
  taint: (choice, state, ids) => bestBy(inPlayOf(state, ids), c => -worthOf(c, state)).iid,
  // Blue cards of Urza's block
  dressSelf: (choice, state, ids) => bestBy([...state.o.hand, ...state.o.gy, ...state.p.gy].filter(c => ids.includes(c.iid)), c => c.cmc ?? 0)?.iid ?? 'NONE',
  curfew: (choice, state, ids) => bestBy(inPlayOf(state, ids), c => -value(c, state)).iid,
  drake: (choice, state, ids) => {
    const best = bestOf(inPlayOf(state, ids), state);
    return best && value(best, state) > value(getBF(state, choice.source.iid), state) ? best.iid : 'NONE';
  },
  showAndTell: (choice, state, ids) => bestBy(state.o.hand.filter(c => ids.includes(c.iid)), c => c.cmc ?? 0)?.iid ?? 'NONE',
  turnabout: choice => (choice.target === 'o' ? 'untap:lands' : 'tap:creatures'),
  catastrophe: (choice, state) => (theirsMinusOwn(state, isCre) >= theirsMinusOwn(state, isLand) ? 'creatures' : 'lands'),
  untapLands: (choice, state, ids) => ids[0],
  // The best creature card of theirs, and then no more.
  decay: (choice, state, ids) => bestBy(state[choice.from].gy.filter(c => ids.includes(c.iid) && isCre(c)), c => c.cmc ?? 0)?.iid ?? 'NONE',
  impulse: (choice, state, ids) => {
    const cards = state.o.lib.filter(c => ids.includes(c.iid));
    const short = count(state, 'o', isLand) < 4 && !state.o.hand.some(isLand);
    return bestBy(cards, c => (isLand(c) ? (short ? 20 : -1) : c.cmc ?? 0)).iid;
  },
  payOrLose: (choice, state) => (buildTapActions(state, choice.options[0].price).affordable ? 'PAY' : 'NO'),
  keepOrSacrifice: (choice, state) => (buildTapActions(state, choice.options[0].price).affordable ? 'PAY' : 'NO'),
  // The best of the player's, one at a time. Damage is prevented to what is fighting, or to the AI.
  upTo: (choice, state, ids) => {
    if (choice.upToKind === 'any') return creatures(state, 'o').find(c => ids.includes(c.iid) && (c.attacking || c.blocking != null))?.iid ?? (ids.includes('o') ? 'o' : 'NONE');
    return bestBy(state.p.bf.filter(c => ids.includes(c.iid)), c => worthOf(c, state))?.iid ?? 'NONE';
  },
  // Urza's block. Everything that can be revealed is.
  revealCount: (choice, state, ids) => ids.at(-1),
  // Landslide and Last-Ditch Effort are cast to win, so all goes. Reprocess keeps five lands.
  sacrificeAny: (choice, state, ids) => {
    if (choice.source.id !== 'reprocess') return ids.find(id => id !== 'NONE') ?? 'NONE';
    const spare = state.o.bf.filter(c => ids.includes(c.iid) && isLand(c));
    return spare.length > 5 ? (spare.find(c => c.tapped) ?? spare[0]).iid : 'NONE';
  },
  takeBack: (choice, state, ids) => bestBy(state.o.gy.filter(c => ids.includes(c.iid)), c => c.cmc ?? 0).iid,
  // Persecute: the color of most of what the player has shown.
  persecute: (choice, state, ids) => bestBy(ids, color => [...state.p.bf, ...state.p.gy].filter(c => !isLand(c) && hasColor(c, color)).length),
  halfdane: (choice, state, ids) => bestBy(inPlayOf(state, ids), c => 3 * getPow(c, state) + 2 * getTou(c, state))?.iid,
  // The others attack without leaving the AI open, if they do more than he would.
  johan(choice, state) {
    const others = attackers(state).filter(c => c.id !== 'johan' && !hasKw(c, KEYWORDS.VIGILANCE.id, state));
    return totalPower(others, state) > 5 && powerOf(state, 'p') >= 3 ? 'YES' : 'NO';
  },
  spuzzem(choice, state) {
    const prey = bestBy(inPlayOf(state, choice.options.map(o => o.id)), c => worthOf(c, state));
    return prey && worthOf(prey, state) >= 45 && state.p.life > getPow(choice.source, state) ? prey.iid : 'NONE';
  },
  effigy(choice, state, ids) {
    const near = inPlayOf(state, ids);
    const killed = c => toughnessLeft(c, state) <= choice.amount && !willRegenerate(c, state);
    const best = bestBy(near.filter(c => c.controller === 'p'), c => (killed(c) ? 1000 : 0) + value(c, state));
    // It has to hit something.
    return (best ?? bestBy(near, c => (killed(c) ? 0 : 1000) - value(c, state))).iid;
  },
  reincarnate(choice, state, ids) {
    const bodies = state[choice.owner].gy.filter(c => ids.includes(c.iid));
    return bestBy(bodies, c => (choice.owner === 'o' ? 1 : -1) * presence(c, state)).iid;
  },
  // The card that helps the player least. A land, if they have plenty.
  // Unspent mana would burn it.
  skull: (choice, state) => (state.ruleset?.manaBurn ? 'NO' : 'YES'),
  // Five damage, or the creature that it can best do without.
  // Greater Demon: a cheap creature first, and the demon itself before eleven damage gets dangerous.
  greatToll(choice, state, ids) {
    const lands = state.o.bf.filter(c => isLand(c) && ids.includes(c.iid));
    const prey = creatures(state, 'o').filter(c => c.iid !== choice.landIid && (choice.landIid ? ids.includes(c.iid) : true));
    const least = bestBy(prey, c => (c.iid === choice.source.iid ? -10000 : -value(c, state)));
    const holds = state.o.life > 11 + powerOf(state, 'p');
    if (!least || (holds && (least.iid === choice.source.iid || value(least, state) > 200))) return 'NONE';
    return choice.landIid ? least.iid : bestBy(lands, c => (c.tapped ? 1 : 0) - 2 * landColors(c, state).length)?.iid ?? 'NONE';
  },
  // Shield Bearer: the best of the AI's own.
  // -- The hard cards of Spectral Chaos --
  reform(choice, state, ids) {
    const self = state.o.bf.find(c => c.iid === choice.iid);
    const best = bestBy(inPlayOf(state, ids), c => (choice.as === 'mimic' ? (isArt(c) ? 10 : 0) + (c.cmc ?? 0) : value(c, state)));
    return best && !(ids.includes('NONE') && (best.cmc ?? 0) <= (self?.cmc ?? 0)) ? best.iid : 'NONE';
  },
  polymorph: (choice, state) => polymorphPlan(choice.source, state, choice.iid)?.to,
  stunt: (choice, state, ids) => standInPlan(choice.source, state, choice.iid)?.stand ?? bestBy(state.o.hand.filter(c => ids.includes(c.iid)), c => c.cmc ?? 0)?.iid,
  // The cheapest first, so that nothing blocks the line.
  enqueue: (choice, state, ids) => bestBy(state.o.hand.filter(c => ids.includes(c.iid)), c => -(c.cmc ?? 0))?.iid,
  // Elric's Oath itself goes last.
  oathPrice: (choice, state, ids) => bestBy(state.o.bf.filter(c => ids.includes(c.iid)), c => (c.paysInPermanents ? -1000 : 0) - worthOf(c, state) - (isLand(c) && !c.tapped ? 5 : 0))?.iid,
  // Two of the AI's own creatures would fight. That is only worth it if neither dies, or to survive.
  betrayed(choice, state, ids) {
    const traitor = state.o.bf.find(c => c.iid === choice.iid);
    const guards = creatures(state, 'o').filter(c => ids.includes(c.iid));
    if (blocked(state, traitor)) return 'NONE';
    const safe = guards.find(c => toughnessLeft(c, state) > getPow(traitor, state) && toughnessLeft(traitor, state) > getPow(c, state));
    return (safe ?? (getPow(traitor, state) >= state.o.life ? bestBy(guards, c => -value(c, state)) : null))?.iid ?? 'NONE';
  },
  battleSwap: (choice, state, ids) => (ids.includes('NONE') ? 'NONE' : ids[0]),
  incite(choice, state, ids) {
    const prey = choice.side === 'o' ? [] : choice.blocks ? drawnIn(state) : lured(state, choice.source.iid);
    return prey.find(c => ids.includes(c.iid))?.iid ?? 'NONE';
  },
  // What helps goes to the AI's own best creature, and what harms to the least of them.
  mirror(choice, state, ids) {
    const { good } = aurasWorn(state).find(a => a.iid === choice.moves[0].iid);
    return bestBy(inPlayOf(state, ids), c => (good > 0 ? 1 : -1) * (c.controller === 'o' ? 1 : -1) * (value(c, state) + 1000)).iid;
  },
  rearrange(choice, state, ids) {
    const { to, gain } = rearranged(state, choice.iid, inPlayOf(state, ids));
    return gain > 0 ? to : 'NONE';
  },
  pipe: (choice, state) => pipePlan(state, state.stack.find(i => i.id === choice.itemId), choice.options)?.id,
  // For hosts that don't ask freeCastPlan with the targets there are.
  freeCast: (choice, state) => freeCastPlan(choice, state, card => (isCre(card) ? null : [])).optionId,
  waltz: (choice, state, ids) => encore(state, ids)?.iid ?? 'NONE',
  // -- Spectral Chaos: the cards that ask for a choice --
  equip(choice, state, ids) {
    const gear = choice.source;
    const now = state.o.bf.find(c => c.iid === gear.equipsIid);
    const best = bestBy(creatures(state, 'o').filter(c => ids.includes(c.iid)), c => fits(gear, c, state));
    return !best || (now && fits(gear, now, state) >= fits(gear, best, state)) ? 'NONE' : best.iid;
  },
  aimDoll: () => 'p',
  wake(choice, state) {
    const price = choice.options.find(o => o.id === 'PAY').price;
    const c = state.o.bf.find(x => x.iid === choice.waiting[0]);
    return value(c, state) >= 22 * Number(price) && buildTapActions(state, price).affordable ? 'PAY' : 'NO';
  },
  tribute: (choice, state, ids) => bestBy(state.o.bf.filter(c => ids.includes(c.iid)), c => -givenUp(c, state)).iid,
  empathy: (choice, state) => (sweepGain(state, 1, () => true) < 0 && buildTapActions(state, 'WW').affordable ? 'PAY' : 'NO'),
  chainReaction: (choice, state, ids) => ANSWERS.effigy(choice, state, ids),
  soulitude(choice, state, ids) {
    const prey = bestBy(state.p.bf.filter(c => ids.includes(c.iid)), c => worthOf(c, state));
    return prey && buildTapActions(state, 'G').affordable ? prey.iid : 'NONE';
  },
  landfall(choice, state, ids) {
    const due = landfallPlan(choice.source, state, landsOver(state)).reduce((sum, p) => sum + p.needs, 0);
    return choice.picks.length < due ? ANSWERS.giveUpLand(choice, state, ids) : 'NONE';
  },
  landfallAim(choice, state, ids) {
    const so = iid => choice.hits.filter(x => x === iid).length;
    const next = landfallPlan(choice.source, state, choice.left + choice.hits.length).find(p => so(p.c.iid) < p.needs);
    return next?.c.iid ?? bestBy(inPlayOf(state, ids), c => (c.controller === 'p' ? 1000 : 0) + value(c, state)).iid;
  },
  redundant(choice, state, ids) {
    const c = state.o.bf.find(x => x.iid === choice.iid);
    if (c.isToken && worthOf(c, state) < 40) return 'NO';
    if (state.o.life > 8) return ids.includes('ALL') && state.o.life - choice.options.length > 8 ? 'ALL' : 'LIFE';
    return buildTapActions(state, '1').affordable ? 'PAY' : state.o.life > 4 && !isLand(c) ? 'LIFE' : 'NO';
  },
  potato: (choice, state) => (buildTapActions(state, choice.options[0].price).affordable ? 'PAY' : 'NO'),
  // The small ones with an ability stay at home, and everyone else is free to fight.
  ruin: (choice, state, ids) => creatures(state, 'o').find(c => ids.includes(c.iid) && Boolean(c.counters?.RUIN) !== (hasTapAbility(c) && getPow(c, state) <= 1))?.iid ?? 'NONE',
  summons: (choice, state, ids) => bestBy(state.p.lib.filter(c => ids.includes(c.iid)), c => (choice.first ? -1 : 1) * presence(c, state)).iid,
  guardOne: (choice, state, ids) => bestBy(creatures(state, 'o').filter(c => ids.includes(c.iid)), c => value(c, state) + 40 * ownDying(state).filter(d => d.c.iid === c.iid).length)?.iid,
  demonToll(choice, state, ids) {
    // Lesser Red Demon: the same with lands. It needs some to go on.
    const lands = state.o.bf.filter(c => isLand(c) && ids.includes(c.iid));
    if (lands.length) return state.o.life > 10 && lands.length <= 6 ? 'NONE' : bestBy(lands, c => (c.tapped ? 1 : 0) - 2 * landColors(c, state).length).iid;
    const prey = creatures(state, 'o').filter(c => ids.includes(c.iid));
    const least = bestBy(prey.filter(c => c.iid !== choice.source.iid), c => -value(c, state));
    if (least && (state.o.life <= 10 || value(least, state) <= 150)) return least.iid;
    return state.o.life > 10 ? 'NONE' : prey[0]?.iid ?? 'NONE';
  },
  // Only to stay alive a little longer, with lands that it can spare.
  whiteDoom(choice, state, ids) {
    const lands = state.o.bf.filter(c => isLand(c) && ids.includes(c.iid));
    return state.o.life <= 4 && lands.length > 4 ? (lands.find(c => c.tapped) ?? lands[0]).iid : 'NONE';
  },
  // The player's next good card goes away, and so does a bad one of its own.
  prometheus(choice, state) {
    const [card] = state[choice.owner].lib;
    const lands = count(state, choice.owner, isLand);
    const good = isLand(card) ? lands < 5 : card.cmc <= lands + 2;
    return good === (choice.owner === 'p') ? 'BURY' : 'KEEP';
  },
  sayers(choice, state, ids) {
    const lands = count(state, 'p', isLand);
    const use = c => (isLand(c) ? (lands >= 5 ? 0 : 4 - lands / 2) : c.cmc > lands + 2 ? 1 : 2 + (c.cmc ?? 0));
    return bestBy(state[choice.owner].lib.filter(c => ids.includes(c.iid)), c => (choice.owner === 'p' ? -1 : 1) * use(c))?.iid;
  },
  copyHost(choice, state, ids) {
    const copy = state.o.bf.find(c => c.iid === choice.iid);
    const wish = copy && enchantmentWish(copy, { ...state, o: { ...state.o, bf: state.o.bf.filter(c => c !== copy) } })?.[0];
    return ids.includes(wish) ? wish : null;
  },
  // Life first, as long as there is plenty. It lets a creature go that isn't worth the price any more.
  toll(choice, state, ids) {
    const host = state.o.bf.find(c => c.iid === choice.iid);
    if (!host || choice.amount * 20 > value(host, state)) return 'NO';
    for (let life = Math.min(choice.amount, Math.max(0, state.o.life - 12)); life <= Math.min(choice.amount, state.o.life - 3); life++) {
      const mana = choice.amount - life;
      if (ids.includes(String(life)) && (!mana || buildTapActions(state, String(mana)).affordable)) return String(life);
    }
    return 'NO';
  },
  lore(choice, state) {
    const saved = ownDying(state, c => c.iid === choice.iid).some(d => d.missing <= choice.toughness);
    return !saved && trickTarget(choice.source, state, () => ({ power: 1 }), { hits: () => true, legal: c => c.iid === choice.iid }) ? 'POWER' : 'TOUGHNESS';
  },
  fizzle: (choice, state, ids) => bestBy(state.o.bf.filter(c => ids.includes(c.iid)), c => -worthOf(c, state)).iid,
  // Drought: the player's Islands, untapped ones first.
  parch: (choice, state, ids) => bestBy(state.p.bf.filter(c => ids.includes(c.iid)), c => (c.tapped ? 0 : 1))?.iid ?? 'NONE',
  // Old Man Willow grows once there is mana to spare, and Tinkerer draws whenever it can.
  willow: (choice, state) => (count(state, 'o', isLand) >= 4 || state.o.hand.every(isLand) ? choice.options.find(o => o.price && buildTapActions(state, o.price).affordable)?.id : null) ?? 'NO',
  // The kind that the AI's hand needs the most and its other lands make the least.
  terramorph(choice, state, ids) {
    const colors = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };
    const need = type => state.o.hand.reduce((sum, c) => sum + [...(c.cost ?? '')].filter(m => m === colors[type]).length, 0) - state.o.bf.filter(c => c.iid !== choice.source.iid && isLand(c) && landColors(c, state).includes(colors[type])).length;
    return bestBy(ids, need);
  },
  // Perimeterradactyl: enough toughness to live through the player's strongest, and all the rest in power.
  chooseSize(choice, state) {
    const strongest = Math.max(0, ...creatures(state, 'p').map(c => getPow(c, state)));
    return String(Math.max(4, Math.min(8, choice.source.sizes - 1 - strongest)));
  },
  tinkerer: (choice, state) => (state.o.lib.length > 5 && buildTapActions(state, 'U').affordable ? 'PAY' : 'NO'),
  // It pays to keep the player's creature away, never to keep its own.
  ransom(choice, state) {
    const held = state.p.exile.find(c => c.heldBy === choice.iid);
    return held && value(held, state) >= 60 && buildTapActions(state, '2').affordable ? 'PAY' : 'NO';
  },
  // The color that is missing for the best card it can pay for with all of this.
  shift(choice, state) {
    const { mana } = state.o;
    for (const card of state.o.hand.filter(c => !isLand(c) && !/X/.test(c.cost ?? '')).sort((a, b) => b.cmc - a.cmc)) {
      const { generic, ...need } = parseMana(applyCostTax(card.cost, card, state));
      const missing = Object.keys(need).filter(color => need[color] > (mana[color] ?? 0));
      const total = Object.values(need).reduce((sum, n) => sum + n, generic);
      const short = missing.reduce((sum, color) => sum + need[color] - (mana[color] ?? 0), 0);
      if (total <= choice.left + Object.values(mana).reduce((sum, n) => sum + n, 0) && short <= choice.left && short) return missing[0];
    }
    return 'C';
  },
  // The color that most of the player's strength has. Their lands tell what is still to come.
  wardColor: (choice, state, ids) => bestBy(ids, color => state.p.bf.reduce((sum, c) => sum + (isCre(c) && hasColor(c, color) ? 2 + getPow(c, state) : isLand(c) && landColors(c, state).includes(color) ? 0.5 : 0), 0)),
  // On to a creature that is a good deal better than the one it is on.
  moveSanctuary(choice, state, ids) {
    const host = [...state.o.bf, ...state.p.bf].find(c => c.enchantments?.some(e => e.iid === choice.iid));
    const best = bestOf(state.p.bf.filter(c => ids.includes(c.iid) && !takesNoDamage(c)), state);
    // Its creature counts as if it could fight again, which it could.
    const free = host && { ...host, enchantments: host.enchantments.filter(e => e.iid !== choice.iid) };
    return best && (host?.controller === 'o' || value(best, state) >= value(free, state) + 30) ? best.iid : 'NONE';
  },
  dreamCoat(choice, state) {
    if (choice.colors) return 'DONE';
    const host = state.o.bf.find(c => c.iid === choice.iid);
    return (host && top(state) && safeColor(host, state)) || 'B';
  },

  // The third batch
  // For hosts that don't ask commandPlan with the targets there are.
  command: (choice, state) => commandPlan(choice, state, card => (isCre(card) || isLand(card) ? null : [])).optionId,
  chains: (choice, state, ids) => bestBy(state.o.hand.filter(c => ids.includes(c.iid)), c => -keepWorth(c, state))?.iid,
  martyr: (choice, state, ids) => martyrsFor(state).find(d => ids.includes(d.c.iid))?.c.iid ?? 'NONE',
  moveAura: (choice, state, ids) => { const { to } = movedAura(state, choice.iid); return ids.includes(to) ? to : ids[0]; },
  eureka: (choice, state, ids) => bestBy(state.o.hand.filter(c => ids.includes(c.iid)), c => (isCre(c) ? presence(c, state) : worthOf(c, state)))?.iid ?? 'NONE',
  newBlock: () => 'NONE',
  // Its own, so the one it can best do without.
  juxtapose: (choice, state, ids) => bestBy(state.o.bf.filter(c => ids.includes(c.iid)), c => -worthOf(c, state)).iid,
  metamorphosis(choice, state) {
    const pays = color => state.o.hand.filter(isCre).filter(c => buildTapActions({ ...state, o: { ...state.o, mana: { ...state.o.mana, [color]: (state.o.mana[color] || 0) + choice.amount } } },
      applyCostTax(c.cost, c, state)).affordable).reduce((best, c) => Math.max(best, presence(c, state)), 0);
    return bestBy(['W', 'U', 'B', 'R', 'G'], pays);
  },
  stitch: () => 'P1P1',
  payToEnter: (choice, state, ids) => String(choice.source.effect === 'fellForests' ? ids.length - 1 : Math.max(1, raceSize(state, ids.length - 1))),
  // What it has seen in the player's hand, or else the land they play the most of.
  nameAndDiscard(choice, state) {
    const seen = bestBy(state.p.hand.filter(c => isRevealed(c, state, 'p')), c => worthOf(c, state));
    if (seen) return seen.name;
    const played = [...state.p.bf, ...state.p.gy].filter(isLand).map(c => c.name);
    return bestBy(choice.options.map(o => o.id), name => played.filter(n => n === name).length);
  },
  riddle(choice, state, ids) {
    if (topIsRevealed(state)) return state.o.lib[0].name;
    return bestBy(ids, name => state.o.lib.filter(c => c.name === name).length);
  },
  gauntlets: (choice, state, ids) => bestBy(state.o.bf.filter(c => ids.includes(c.iid)), c => -worthOf(c, state)).iid,
  wand(choice, state) {
    const card = state.o.hand.find(c => c.iid === choice.iid);
    return card && state.o.life - choice.amount >= 9 && keepWorth(card, state) > choice.amount ? 'LIFE' : 'DISCARD';
  },
  swapBlockers: (choice, state, ids) => bestTrade(state, state.p.bf.find(c => c.iid === choice.iid)).partner?.iid ?? ids[0],
  edict: (choice, state, ids) => bestBy(state.o.bf.filter(c => ids.includes(c.iid)), c => -worthOf(c, state)).iid,
  // The target of a trigger: it tries each of them. Of cards that come back to the hand, the one that it wants most.
  // Red cards of Tempest
  assassinate: (choice, state, ids) => bestBy(inPlayOf(state, ids.filter(id => id !== choice.first || ids.length === 1)), c => (c.controller === 'p' ? 1 : -1) * value(c, state)).iid,
  // Tapped Mountains first. The Dragon stays home if there are only a few.
  sacrificeUnless: (choice, state, ids) => bestBy(state.o.bf.filter(c => ids.includes(c.iid)), c => (c.tapped ? 1 : 0) - landColors(c, state).length).iid,
  aimTrigger(choice, state, ids) {
    const { script, source } = choice;
    // Pandemonium, Mogg Bombers
    const blast = stepOf(script, 'damage');
    const shot = blast && (shoot(source, state, blast.amount, { players: ids.includes('p'), hits: c => ids.includes(c.iid) })?.[0] ?? (ids.includes('p') ? 'p' : null));
    if (shot) return shot;
    if (stepOf(script, 'regrow')) return bestBy(state.o.gy.filter(c => ids.includes(c.iid)), c => keepWorth(c, state) + (isCre(c) ? presence(c, state) / 100 : 0))?.iid;
    if (stepOf(script, 'hold')) return bestOf(creatures(state, 'p').filter(c => ids.includes(c.iid) && !c.lockedByIid), state)?.iid ?? ids[0];
    // Phyrexian Splicer: whoever gets past the blockers with it.
    const gift = stepOf(script, 'grantKeyword');
    if (gift) return evasionTarget(source, state, { keywords: [gift.keyword] }, c => ids.includes(c.iid))?.[0] ?? bestOf(creatures(state, 'o').filter(c => ids.includes(c.iid)), state)?.iid ?? ids[0];
    // Kor Chant: the best of the player's that the damage kills.
    const chant = stepOf(script, 'chant');
    if (chant) {
      const source = worstSource(state, getBF(state, chant.first));
      const damage = source ? (top(state) ? burnOn(top(state), chant.first) ?? 0 : getPow(source, state)) : 0;
      const prey = creatures(state, 'p').filter(c => ids.includes(c.iid) && !takesNoDamage(c));
      return (bestOf(prey.filter(c => toughnessLeft(c, state) <= damage), state) ?? bestOf(prey, state))?.iid ?? ids[0];
    }
    if (stepOf(script, 'tap')) return tapTarget(source, state, c => ids.includes(c.iid))?.[0] ?? bestBy(creatures(state, 'p').filter(c => ids.includes(c.iid)), c => (c.tapped ? 0 : value(c, state)))?.iid;
    return bestBy(ids, id => standing(played(duelReducer(state, { type: 'RESOLVE_CHOICE', optionId: id }))));
  },
  // Black cards of Tempest
  exileUnless: (choice, state) => (value(getBF(state, choice.iid), state) >= 60 && buildTapActions(state, choice.options[0].price).affordable ? 'PAY' : 'NO'),
  cannibalize: (choice, state, ids) => bestBy(inPlayOf(state, ids), c => (c.controller === 'p' ? 1 : -1) * value(c, state)).iid,
  // Somebody small, or whoever is left before the last counter goes.
  feed(choice, state, ids) {
    const prey = bestBy(creatures(state, 'o').filter(c => ids.includes(c.iid) && c.iid !== choice.source.iid), c => -value(c, state));
    return prey && value(prey, state) <= ((getBF(state, choice.source.iid).counters?.P1P1 ?? 0) > 1 ? 70 : 120) ? prey.iid : 'NONE';
  },
  extinguish: (choice, state, ids) => bestBy(ids, type => typeGain(state, type)),
  shedHand(choice, state, ids) {
    const least = bestBy(state.o.hand.filter(c => ids.includes(c.iid)), c => -presence(c, state));
    return choice.shed < 2 && presence(least, state) <= 120 ? least.iid : 'NONE';
  },
  cardToTop: (choice, state, ids) => bestBy(state.o.hand.filter(c => ids.includes(c.iid)), c => -keepWorth(c, state)).iid,
  takeCard: (choice, state, ids) => bestBy(state.p.hand.filter(c => ids.includes(c.iid)), c => (isLand(c) ? 0 : 1 + (c.cmc ?? 0) + (isCre(c) ? presence(c, state) / 100 : 1))).iid,
  protectColor: (choice, state, ids) => wardAgainst(getBF(state, choice.iid), state) ?? ANSWERS.wardColor(choice, state, ids),
  guardSource(choice, state, ids) {
    const { iid, colors } = choice.guard;
    const fits = c => ids.includes(c.iid) && (!colors || colors.some(color => hasColor(c, color)));
    const saved = iid ? getBF(state, iid) : null;
    return (worstSource(state, saved, fits) ?? worstSource(state, bestOf(savedByOne(state, fits), state), fits) ?? state.p.bf.find(fits))?.iid ?? ids[0];
  },
  // Three counters are worth seven cards, so every draw goes there unless the hand is empty.
  study: (choice, state) => (getBF(state, choice.iid).counters?.STUDY >= 3 || (!state.o.hand.length && creatures(state, 'o').length < creatures(state, 'p').length) ? 'DRAW' : 'STUDY'),
  // Oracle en-Vec: whoever can attack without being blocked and killed.
  orders: (choice, state, ids) => creatures(state, 'o').find(c => ids.includes(c.iid) && getPow(c, state) > 0 && !heldByDefender(state, c)
    && !creatures(state, 'p').some(b => canBlockDuel({ ...b, tapped: false }, c, state.p.bf, state) && getPow(b, state) >= toughnessLeft(c, state)))?.iid ?? 'NONE',
  // A land gives the most colors. Of everything else it keeps the best.
  keepOnly: (choice, state, ids) => bestBy(state.o.bf.filter(c => ids.includes(c.iid)), c => (choice.kinds[choice.step] === 'land' ? 2 * landMana(c, state).length + landColors(c, state).length : worthOf(c, state))).iid,
  // The color that it has the fewest lands for.
  searchLand: (choice, state, ids) => bestBy(state.o.lib.filter(c => ids.includes(c.iid)), c => (choice.creature || choice.type ? presence(c, state) : -count(state, 'o', l => isLand(l) && landColors(l, state).some(x => c.produces?.includes(x)))))?.iid ?? 'NONE',
  // Artifacts, lands and multicolor cards of Tempest
  sculpt: () => 'COUNTER',
  // Echo Chamber: the weakest is the least to hand over.
  echo: (choice, state, ids) => bestBy(state.o.bf.filter(c => ids.includes(c.iid)), c => -value(c, state)).iid,
  lobotomy: (choice, state, ids) => bestBy(state.p.hand.filter(c => ids.includes(c.iid)), c => keepWorth(c, state)).iid,
  grimoire: (choice, state, ids) => bestBy(state.p.gy.filter(c => ids.includes(c.iid)), c => keepWorth(c, state)).iid,
  rack: (choice, state, ids) => {
    const lands = state.o.hand.filter(c => ids.includes(c.iid) && isLand(c));
    return lands.length && state.o.hand.filter(isLand).length - choice.picked.length > 1 ? lands[0].iid : 'NONE';
  },
  vhati: (choice, state) => {
    const c = getBF(state, choice.iid);
    return !c.damage && c.attacking && getTou(c, state) <= getPow(c, state) ? 'POWER' : 'TOUGHNESS';
  },
  // Dracoplasm: eats the weak ones until it is worth having.
  devour: (choice, state, ids) => {
    const food = bestBy(state.o.bf.filter(c => ids.includes(c.iid)), c => -value(c, state));
    return food && (!choice.toughness || (choice.power < 4 && value(food, state) < 120)) ? food.iid : 'NONE';
  },
  // The Oaths: everything is worth taking, but drawing three new cards only for a poor hand.
  // Cursed Scroll and Wood Sage: the name that there are most copies of.
  scroll: (choice, state, ids) => bestBy(ids, id => state.o.hand.filter(c => c.name === choice.cards.find(x => x.iid === id).name).length),
  sage: (choice, state, ids) => bestBy(ids, name => state.o.lib.filter(c => c.name === name).length),
  swapHoard: (choice, state) => (state.o.exile.filter(c => c.hoardedBy === choice.source.iid).length > state.o.hand.length ? 'YES' : 'NONE'),
  // Booby Trap: SIMPLIFICATION: it knows the player's deck, and names the card that there are most of, basic lands aside.
  boobyName: (choice, state, ids) => {
    const own = [...state.p.lib, ...state.p.hand].filter(c => ids.includes(c.name));
    return bestBy([...new Set(own.map(c => c.name))], name => own.filter(c => c.name === name).length) ?? ids[0];
  },
  oath: (choice, state, ids) => {
    if (choice.measure === 'buried') return bestBy(state.o.gy.filter(c => ids.includes(c.iid)), c => worthOf(c, state))?.iid ?? 'NONE';
    if (choice.measure === 'hand') return state.o.hand.length < 3 ? 'YES' : 'NONE';
    // With few cards left, revealing can empty the library.
    return choice.measure === 'creatures' && state.o.lib.length < 10 ? 'NONE' : 'YES';
  },
  diamond: (choice, state, ids) => bestBy(state.o.hand.filter(c => ids.includes(c.iid)), c => -landColors(c, state).length)?.iid ?? 'NONE',
  // Volrath's Laboratory: its own first color, and the creature type that it has most of.
  guild: (choice, state, ids) => {
    const own = ['bf', 'hand', 'lib'].flatMap(zone => state.o[zone]);
    return bestBy(ids, id => own.filter(c => (choice.color ? c.subtype?.split(' ').includes(id) : c.color?.includes(id))).length);
  },
  // Green cards of Tempest
  // Crashing Boars: one that survives the block, or the least of them.
  lureBlock: (choice, state, ids) => {
    const boar = getBF(state, choice.source.iid);
    return bestBy(state.o.bf.filter(c => ids.includes(c.iid)), c => (toughnessLeft(c, state) > getPow(boar, state) ? 1000 : 0) - value(c, state)).iid;
  },
  reap: (choice, state, ids) => bestBy(state.o.gy.filter(c => ids.includes(c.iid)), c => (isLand(c) ? 0 : 1 + keepWorth(c, state)))?.iid ?? 'NONE',
  giveUpLand: (choice, state, ids) => bestBy(state.o.bf.filter(c => ids.includes(c.iid)), c => (c.tapped ? 1 : 0) - 2 * landMana(c, state).length - landColors(c, state).length).iid,
  // Blue cards of Tempest
  // A tapped land, which may come down again this turn.
  returnLand: (choice, state, ids) => bestBy(state.o.bf.filter(c => ids.includes(c.iid)), c => (c.tapped ? 10 : 0) - landColors(c, state).length).iid,
  exchangeWith: (choice, state, ids) => bestBy([...state.o.bf, ...state.p.bf].filter(c => ids.includes(c.iid)), c => (c.controller === 'o' ? -1 : 1) * worthOf(c, state)).iid,
  payForScript: (choice, state) => (creatures(state, 'p').some(c => value(c, state) >= 60) && buildTapActions(state, choice.options[0].price).affordable ? 'PAY' : 'NO'),
  fadeAway: (choice, state, ids) => (choice.left === null ? (choice.options.find(o => !o.price || buildTapActions(state, o.price).affordable) ?? choice.options[choice.options.length - 1]).id : ANSWERS.tribute(choice, state, ids)),
  // The two that it can best do without, at the bottom unless both are good.
  cache(choice, state, ids) {
    const least = state.o.hand.filter(c => !choice.picks.includes(c.iid)).sort((a, b) => keepWorth(a, state) - keepWorth(b, state));
    return choice.where ? least.find(c => ids.includes(c.iid)).iid : least[1] && keepWorth(least[0], state) >= 3 ? 'TOP' : 'BOTTOM';
  },
  intuition: (choice, state, ids) => bestBy(state.o.lib.filter(c => ids.includes(c.iid)), c => keepWorth(c, state) + (isCre(c) ? presence(c, state) / 100 : 1)).iid,
  intuitionGive: (choice, state, ids) => bestBy(state[choice.owner].lib.filter(c => ids.includes(c.iid)), c => (isLand(c) ? 5 : 0) - (c.cmc ?? 0) - (isCre(c) ? presence(c, state) / 100 : 0)).iid,
  exileLands: (choice, state) => (count(state, 'o', isLand) >= 5 ? 'ALL' : 'NONE'),
  // To the bottom goes what its own side can't use, or what the player could. The best of the rest is next, or the worst.
  ransack(choice, state, ids) {
    const { owner } = choice;
    const cards = state[owner].lib.filter(c => ids.includes(c.iid));
    const sign = owner === 'o' ? 1 : -1;
    if (choice.options.some(o => o.id === 'NONE')) return cards.find(c => isUseful(c, state, owner) === (owner === 'p'))?.iid ?? 'NONE';
    return bestBy(cards, c => sign * (isLand(c) ? 3 : c.cmc ?? 0)).iid;
  },
  foretell: (choice, state) => (isUseful(state.p.lib[0], state, 'p') ? 'BOTTOM' : 'KEEP'),
};
// How much the AI wants to keep this card in its hand.
const keepWorth = (c, state) => {
  const lands = count(state, 'o', isLand);
  return isLand(c) ? (lands >= 5 ? 0 : 3) : c.cmc > lands + 2 ? 1 : 2 + (c.cmc ?? 0);
};
const TYPE_COLOR = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };
const spellsOf = (state, type) => colored(state, 'p', TYPE_COLOR[type]);
