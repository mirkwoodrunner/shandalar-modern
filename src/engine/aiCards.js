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
//   planBoost(state, wanted)           extra mana for a card that is out of reach, or null
//   chooseOption(choice, state)        answers to modal choices

import KEYWORDS from '../data/keywords.js';
import {
  isLand, isLandOf, isCre, isArt, isEnch, isInst, hasColor, getPow, getTou, hasKw, canBlockDuel, applyCostTax,
  isProtectedFromSource, isUsedUp, colorWordsOf, landColors,
} from './DuelCore.js';
import { PHASE } from './phases.js';
import {
  evaluateCreatureValue, evaluateBoard, presence, buildTapActions, scoreThreat, selectLandToDestroy, canTarget, bestBy, toughnessLeft, isReady,
  landMana, computeAvailableMana, bandLeader, combats, ownFights, totalPower, combatOutcome, foreseeCombat, burnDamage, keepsCounterMana,
} from './AI.js';

// --- LOOKING AT THE TABLE -----------------------------------------------------

const top = state => state.stack?.[state.stack.length - 1];
const quiet = state => !state.stack?.length;
const value = (c, state) => evaluateCreatureValue(c, state);
// A creature by its value, anything else by its cost on a similar scale.
const worthOf = (c, state) => (isCre(c) ? value(c, state) : isLand(c) ? 60 : 30 + 15 * (c.cmc || 0));
const creatures = (state, who) => state[who].bf.filter(isCre);
const count = (state, who, is) => state[who].bf.filter(is).length;
const inPlay = (state, who, id) => state[who].bf.some(c => c.id === id);
const withBuff = (c, buff) => ({ ...c, eotBuffs: [...(c.eotBuffs || []), buff] });
const flies = (c, state) => hasKw(c, KEYWORDS.FLYING.id, state);

const ownMain = state => state.active === 'o' && quiet(state) && (state.phase === PHASE.MAIN_1 || state.phase === PHASE.MAIN_2);
const beforeAttack = state => state.active === 'o' && quiet(state) && state.phase === PHASE.MAIN_1;
const theirPhase = (state, phase) => state.active === 'p' && quiet(state) && state.phase === phase;
const blocksMade = state => quiet(state) && state.phase === PHASE.COMBAT_AFTER_BLOCKERS && !state.fogActive;
// Mana left over at the end of the player's turn is mana for free.
const spareMana = state => theirPhase(state, PHASE.END);

// What could attack this turn.
const attackers = state => creatures(state, 'o').filter(c => isReady(c, state) && getPow(c, state) > 0 && !hasKw(c, KEYWORDS.DEFENDER.id, state));
const blockable = (c, state) => creatures(state, 'p').some(b => canBlockDuel(b, c, state.p.bf, state));

const unblocked = state => combats(state).filter(f => !f.blocked).map(f => f.att);
const isShielded = (c, state) => (state.turnState?.damageShields?.o ?? []).some(e => e.chosenSourceIid === c.iid);

// Damage that is about to hit the AI: by unblocked attackers, or by a spell on the stack.
function incoming(state) {
  if (state.active === 'p' && blocksMade(state)) {
    return unblocked(state).filter(c => !isShielded(c, state)).map(c => ({ source: c, damage: getPow(c, state) }));
  }
  const item = top(state);
  if (item?.caster !== 'p' || !item.targets?.includes('o') || isShielded(item.card, state)) return [];
  return [{ source: item.card, damage: burnDamage(item.card, item.xVal) ?? (item.card.effect === 'damage5' ? 5 : 0) }];
}
const total = hits => hits.reduce((sum, h) => sum + h.damage, 0);

// The AI's creatures that are about to die from damage, each with the damage that must be prevented.
function dying(state) {
  const item = top(state);
  if (item) {
    const damage = item.caster === 'p' ? burnDamage(item.card, item.xVal) ?? 0 : 0;
    return creatures(state, 'o').filter(c => damage && item.targets?.includes(c.iid) && !isProtectedFromSource(c, item.card, state) && !isRedirected(c, item.card, state))
      .map(c => ({ c, missing: damage - toughnessLeft(c, state) - (c.damageShield || 0) + 1 })).filter(d => d.missing > 0);
  }
  if (!blocksMade(state)) return [];
  return ownFights(state).filter(f => !f.c.regenerating && foreseeCombat(f.c, f.foes, f.allies, state).some(r => r.blockerDies))
    .map(f => ({ c: f.c, foes: f.foes.filter(foe => !isRedirected(f.c, foe, state)) }))
    .map(f => ({ ...f, missing: totalPower(f.foes, state) - toughnessLeft(f.c, state) - (f.c.damageShield || 0) + 1 })).filter(d => d.missing > 0);
}
// Jade Monolith takes this creature's damage to `c` already.
const isRedirected = (c, foe, state) => Boolean(state.turnState?.creatureDamageShields?.[c.iid]?.some(e => e.mode === 'redirect' && e.chosenSourceIid === foe.iid));

// --- AURAS ON CREATURES -------------------------------------------------------

const MIN_AURA_GAIN = 25;

// What an Aura does that its power, toughness and keywords don't show. `own` is what it is worth on
// one of the AI's creatures, `foe` on one of the player's.
const AURAS = {
  paralyze: { foe: (c, state) => (c.paralyzed || c.enchantments?.some(e => e.mod?.paralyzed) ? 0 : value(c, state) * 0.7) },
  spirit_shackle: { foe: (c, state) => (getPow(c, state) > 0 ? value(c, state) * 0.4 : 0) },
  creature_bond: { foe: (c, state) => (getTou(c, state) >= 3 ? 10 + 8 * getTou(c, state) : 0) },
  backfire: { foe: (c, state) => (getPow(c, state) >= 2 ? 18 * getPow(c, state) : 0) },
  // On an enemy it takes back every point of damage. On its own creature it gains life with each hit.
  spirit_link: {
    own: (c, state) => (attackers(state).includes(c) ? (blockable(c, state) ? 10 : 18) * getPow(c, state) : 0),
    foe: (c, state) => (getPow(c, state) >= 2 ? 17 * getPow(c, state) : 0),
  },
  regeneration: { own: (c, state) => (c.activated || c.lordAbilityGiven ? 0 : value(c, state) * 0.35) },
  // A quick boost that wears off, so for one that can use it at once.
  unstable_mutation: { own: (c, state) => (beforeAttack(state) && attackers(state).includes(c) ? (blockable(c, state) ? -30 : 20) : -100) },
  firebreathing: { own: (c, state) => (blockable(c, state) ? 30 : 55) },
  blessing: { own: (c, state) => (blockable(c, state) ? 40 : 60) },
  instill_energy: { own: (c, state) => (c.activated?.cost?.includes('T') ? 60 : 12 * getPow(c, state) + 10) },
  eternal_warrior: { own: (c, state) => 5 * getPow(c, state) },
  lure: { own: (c, state) => (creatures(state, 'o').length > 1 && creatures(state, 'p').length > 1 ? 10 * toughnessLeft(c, state) : 0) },
  wanderlust: { foe: (c, state) => 80 - scoreThreat(c, state) },
  // They are worth something against the color, and nothing without it.
  ...Object.fromEntries(['W', 'U', 'B', 'R', 'G'].map((color, i) => [['white', 'blue', 'black', 'red', 'green'][i] + '_ward', {
    own: (c, state) => (state.p.bf.some(x => hasColor(x, color) || landColors(x, state)?.includes?.(color)) ? value(c, state) * 0.3 : 0),
  }])),
};

function creatureAura(card, state) {
  const special = AURAS[card.id];
  const { power = 0, toughness = 0, keywords, protection, removeKeywords, aspectOfWolf } = card.mod ?? {};
  if (!special && !power && !toughness && !keywords && !protection && !removeKeywords && !aspectOfWolf) return null;
  const record = { iid: card.iid, name: card.name, mod: card.mod, controller: 'o', enterTs: state.layerClock ?? 0 };

  const gainOn = c => {
    const side = c.controller === 'o' ? 'own' : 'foe';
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

const OTHER_AURAS = {
  blight: (card, state) => theirLand(card, state),
  psychic_venom: (card, state) => theirLand(card, state),
  cursed_land: (card, state) => theirLand(card, state),
  evil_presence: (card, state) => theirLand(card, state, c => !isLandOf(c, 'Swamp')),
  phantasmal_terrain: (card, state) => theirLand(card, state),
  wild_growth: (card, state) => first(hosts(card, state, 'o', isLand).find(c => !c.enchantments?.length)),
  living_artifact: (card, state) => first(hosts(card, state, 'o', isArt)[0]),
  warp_artifact: (card, state) => first(hosts(card, state, 'p', isArt)[0]),
  feedback: (card, state) => first(hosts(card, state, 'p', isEnch)[0]),
  power_leak: (card, state) => first(hosts(card, state, 'p', isEnch)[0]),
  animate_artifact: (card, state) => first(bestBy(hosts(card, state, 'o', c => isArt(c) && !isCre(c) && c.cmc >= 3), c => c.cmc)),
  steal_artifact: (card, state) => first(bestBy(hosts(card, state, 'p', c => isArt(c) && c.cmc >= 1), c => worthOf(c, state))),
  copy_artifact: (card, state) => first(bestBy([...state.p.bf, ...state.o.bf].filter(c => isArt(c) && c.cmc >= 2), c => worthOf(c, state))),
};

// --- PERMANENTS THAT WORK FOR BOTH SIDES, OR ONLY SOMETIMES -------------------

const lifeLead = state => state.o.life - state.p.life;
const strong = (state, who) => creatures(state, who).filter(c => getPow(c, state) >= 3).length;
const landsOf = (state, who, type) => count(state, who, c => isLandOf(c, type));
const colored = (state, who, color) => count(state, who, c => hasColor(c, color));
// All lands of a type become 1/1 creatures. Good for whoever has more of them, bad next to big blockers.
const awakens = type => state => landsOf(state, 'o', type) >= 3 && landsOf(state, 'o', type) >= landsOf(state, 'p', type) + creatures(state, 'p').length;
const facing = (state, color) => state.p.bf.some(c => hasColor(c, color) || (isLand(c) && (c.produces ?? []).includes(color)));

// A creature worth paying life for.
const WORTH_LIFE = 180;
const richLands = state => state.o.bf.filter(c => isLand(c) && c.produces?.length && landMana(c, state).length > 1);

// When to cast each of these. `true` is for cards that are good at any time.
const WHEN = {
  castle: state => creatures(state, 'o').length >= 2,
  fortified_area: state => count(state, 'o', c => c.subtype?.includes('Wall')) >= 1,
  orcish_oriflamme: state => creatures(state, 'o').length >= 2,
  greed: state => state.o.life >= 8,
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
  circle_of_protection_artifacts: state => state.p.bf.some(isArt),
};
// A second one is worth the mana too.
const STACKS = new Set(['castle', 'orcish_oriflamme', 'howling_mine', 'black_vise', 'the_rack', 'dingus_egg', 'the_hive', 'aladdinss_ring',
  'tawnosss_weaponry', 'karma', 'bottle_of_suleiman', 'white_mana_battery', 'blue_mana_battery', 'black_mana_battery', 'red_mana_battery', 'green_mana_battery']);

/** Where to cast an artifact or enchantment that AI.js has no rule for. Null to keep it. */
export function permanentTargets(card, state) {
  if (OTHER_AURAS[card.id]) return OTHER_AURAS[card.id](card, state) || null;
  if (card.effect === 'enchantCreature') return /^Enchant (creature|Wall)/i.test(card.text ?? '') ? creatureAura(card, state) : null;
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
function tapTarget(card, state) {
  const untapped = creatures(state, 'p').filter(c => !c.tapped && canTarget(c, card, state));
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
const SWEEP = { earthquake: state => c => !flies(c, state), hurricane: state => c => flies(c, state), inferno6: () => () => true };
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

const SPELLS = {
  // In combat
  bloodLust: (card, state) => trickTarget(card, state, c => ({ power: 4, toughness: -Math.min(4, getTou(c, state) - 1) }), { hits: () => state.p.life <= 12 }),
  pumpXEOT: (card, state, x) => trickTarget(card, state, () => ({ power: x }), { hits: extra => extra >= 4 && state.p.life - extra <= 8 }),
  grantFlyingEOT: (card, state) => evasionTarget(card, state, { keywords: [KEYWORDS.FLYING.id] }),
  tapTarget,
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
  clone: bestCopy,
  vesuvanEtbCopy: bestCopy,
  danceOfManyCopy: (card, state) => bestCopy(card, { ...state, o: { ...state.o, bf: state.o.bf.filter(c => !c.isToken) }, p: { ...state.p, bf: state.p.bf.filter(c => !c.isToken) } }),
  oubliettePhaseOut: (card, state) => first(bestBy(creatures(state, 'p').filter(c => scoreThreat(c, state) >= 4 && canTarget(c, card, state)), c => value(c, state))),

  // Words and colors
  textSwapLandtype(card, state) {
    const to = usefulWalk(state);
    const walker = c => walkOf(c) && !hasKw(c, to, state) && landsOf(state, 'p', LANDWALKS[walkOf(c)]) === 0;
    return beforeAttack(state) && to ? first(bestBy(attackers(state).filter(c => walker(c) && canTarget(c, card, state)), c => getPow(c, state))) : null;
  },
  textSwapColor: (card, state) => first(state.o.bf.find(c => misworded(c, state) && canTarget(c, card, state))),
  colorLace: lace,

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

// Spells that only hit what has a certain color, or hasn't.
const FAILS_AGAINST = {
  destroyBlueOrCounter: color => color !== 'U',
  destroyRedOrCounter: color => color !== 'R',
};
const HUNTS = { destroyBlack: 'B', destroyBlackCreature: 'B', destroyBlueCreature: 'U' };

// Lifelace and the others. The new color lasts, so it is a spell to save something or to turn a card on.
function lace(card, state) {
  const color = card.laceColor;
  const item = top(state);
  if (item) {
    // Out of reach of a spell that looks at colors: "destroy target nonblack creature".
    const aim = item.caster === 'p' ? item.targets?.[0] : null;
    const aimed = state.o.bf.find(c => c.iid === aim) ?? state.stack.find(i => i.id === aim && i.caster === 'o')?.card;
    const fails = /nonBlack/i.test(item.card.restriction ?? '') ? color === 'B' : FAILS_AGAINST[item.card.effect]?.(color);
    if (aimed && fails && !hasColor(aimed, color) && worthOf(aimed, state) >= 60) return [aim];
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
const richEnough = (state, mana) => Object.values(computeAvailableMana(state)).reduce((a, b) => a + b, 0) >= mana;

// Winter Blast and Word of Binding: every blocker out of the way of a real attack.
function clearsTheWay(card, state, x) {
  const blockers = creatures(state, 'p').filter(c => !c.tapped);
  const power = totalPower(attackers(state), state);
  return beforeAttack(state) && blockers.length && x >= blockers.length && (power >= 5 || power >= state.p.life) ? [] : null;
}
function bestCopy(card, state) {
  return first(bestBy([...creatures(state, 'o'), ...creatures(state, 'p')].filter(c => canTarget(c, card, state)), c => value(c, state)));
}
const exiled = (card, state) => creatures(state, 'p').filter(c => !isArt(c) && canTarget(c, card, state))
  .sort((a, b) => value(b, state) - value(a, state)).slice(0, 2);

/** Targets for a spell with a rule here, null to keep it in hand, undefined if there is no rule. */
export function spellTargets(card, state, xVal = null) {
  const rule = SPELLS[card.effect];
  return rule ? rule(card, state, xVal) ?? null : undefined;
}

/** How much to pay for X, at most `most`. 0 to keep the card. */
export function chooseX(card, state, most) {
  const sweep = SWEEP[card.effect]?.(state);
  if (sweep) {
    const gains = Array.from({ length: most }, (_, i) => ({ x: i + 1, gain: sweepGain(state, i + 1, sweep) }));
    const best = gains.reduce((a, b) => (b.gain > a.gain ? b : a));
    return best.gain >= MIN_SWEEP_GAIN ? best.x : 0;
  }
  switch (card.effect) {
    case 'detonate': {
      const best = bestBy(state.p.bf.filter(c => isArt(c) && c.cmc >= 1 && c.cmc <= most && canTarget(c, card, state)), c => c.cmc);
      return best?.cmc ?? 0;
    }
    case 'winterBlastTapX':
    case 'tapXCreatures': return Math.min(most, creatures(state, 'p').filter(c => !c.tapped).length);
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

/** What CAST_SPELL needs besides a target and X. */
export function castExtras(card, targets, state) {
  const target = [...state.o.bf, ...state.p.bf].find(c => c.iid === targets?.[0]);
  if (!target) return {};
  if (card.effect === 'textSwapLandtype') return { fromKw: walkOf(target), toKw: usefulWalk(state) };
  if (card.effect === 'textSwapColor') return { fromColor: colorWordsOf(target)[0], toColor: theirColor(state) };
  if (card.effect === 'ashesToAshes') return { tgt2: exiled(card, state).find(c => c.iid !== target.iid)?.iid };
  return {};
}

// --- ABILITIES ----------------------------------------------------------------

// The mana in a cost, without tapping, counters, life and sacrifices.
const manaIn = cost => String(cost ?? '').split(',').filter(part => !/^(T|sac.*|exile|counter.*|payLife\d|discard.*)$/.test(part)).join('').replace(/^0$/, '');

// One use of an ability as a planned action, or null if it can't be paid. It never pays with its own source.
function use(card, ability, state, { targets = [], xVal = null, extra = {}, urgent = false }) {
  let cost = manaIn(ability.mana && ability.id ? ability.mana : ability.cost?.generic ?? (typeof ability.cost === 'string' ? ability.cost : ''));
  if (xVal && /X/.test(cost)) cost = cost.replace(/X/g, ability.xMana ? ability.xMana.repeat(xVal) : `,${xVal}`).split(',').reduce((a, b) => addCosts(a, b));
  const others = { ...state, o: { ...state.o, bf: state.o.bf.filter(c => c.iid !== card.iid) } };
  const { tapActions, affordable } = buildTapActions(others, applyCostTax(cost, card, state, true));
  if (!affordable || (!urgent && tapActions.length && !keepsCounterMana(state, tapActions))) return null;
  return { type: 'ACTIVATE_ABILITY', sourceId: card.iid, ...(ability.id && { abilityId: ability.id }), targets, ...(xVal && { xVal }), _tapActions: tapActions, _extra: extra };
}
// "2" and "3" is "5", "2" and "RR" is "2RR".
const addCosts = (a, b) => `${(parseInt(a, 10) || 0) + (parseInt(b, 10) || 0) || ''}${a.replace(/\d/g, '')}${b.replace(/\d/g, '')}`;

function isUsable(card, ability, state) {
  if (card.abilitiesLost || card.landTypeOverride) return false;
  const taps = typeof ability.cost === 'string' ? ability.cost.split(',').includes('T') : ability.cost?.tap;
  if (taps && (isLand(card) && !isCre(card) ? card.tapped : !isReady(card, state))) return false;
  if (ability.removes && !(card.counters?.[ability.removes] > 0) && ability.effect !== 'batteryMana') return false;
  if (ability.myTurnOnly && state.active !== 'o') return false;
  if (/payLife(\d)/.test(ability.cost) && state.o.life <= 5) return false;
  return !(ability.notNew && card.summoningSick) && !isUsedUp(card, ability, state);
}

// The best creature that `damage` kills, or the player if it is time for that.
function shoot(card, state, damage, { hits = () => true, players = true } = {}) {
  if (players && state.p.life <= damage) return ['p'];
  const best = bestBy(creatures(state, 'p').filter(c => hits(c) && canTarget(c, card, state) && !c.regenerating
    && toughnessLeft(c, state) + (c.damageShield || 0) <= damage && scoreThreat(c, state) >= 2), c => value(c, state));
  if (best) return [best.iid];
  return players && spareMana(state) ? ['p'] : null;
}
const destroys = is => (card, state) => {
  const best = bestBy(state.p.bf.filter(c => is(c, card, state) && canTarget(c, card, state)), c => worthOf(c, state));
  return best && worthOf(best, state) >= 45 ? { targets: [best.iid] } : null;
};
const at = targets => targets && { targets };
const fighting = (c, state) => c.attacking || Boolean(c.blocking);

const ABILITIES = {
  // Damage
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
  // Destruction
  destroyBlack: destroys(c => hasColor(c, 'B')),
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

  // More creatures and cards, with mana that nobody needs anymore
  createWaspToken: (card, state) => (spareMana(state) ? {} : null),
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
  grantBandingEOT(card, state) {
    if (beforeAttack(state)) return at(first(bandLeader(attackers(state).filter(c => canTarget(c, card, state)), state)));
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
      // The attacker kills as many as it can. With banding, the least valuable takes the damage first.
      const theirs = lost([...blockers].sort((a, b) => toughnessLeft(a, state) - toughnessLeft(b, state) || (b.cmc || 0) - (a.cmc || 0)));
      return { b: blockers.find(b => canTarget(b, card, state)), gain: theirs - lost([...blockers].sort((a, b) => value(a, state) - value(b, state))) };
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
    const matches = c => (card.damageShieldColors?.some(color => hasColor(c, color)) || (card.damageShieldTypes?.includes('artifact') && isArt(c)));
    return incoming(state).some(h => h.damage > 0 && matches(h.source)) ? { urgent: true } : null;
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

function preventOne(card, state) {
  const saved = dying(state).filter(d => d.missing === 1);
  if (saved.length) return { targets: [bestBy(saved, d => value(d.c, state)).c.iid], urgent: true };
  // A point of life, if there is nobody to save.
  return total(incoming(state)) > 0 && state.active === 'p' ? { targets: ['o'] } : null;
}

/** One use of an ability that has a rule here and is worth it now, or null. */
export function planAbility(state) {
  if (top(state) && top(state).caster !== 'p') return null;
  for (const card of state.o.bf) {
    for (const ability of [card.activated, ...(card.activatedAbilities ?? [])]) {
      const rule = ability && ABILITIES[ability.effect];
      if (!rule || !isUsable(card, ability, state)) continue;
      const wanted = rule(card, state, ability);
      const action = wanted && use(card, ability, state, wanted);
      if (action) return action;
    }
  }
  return null;
}

// --- MORE MANA ----------------------------------------------------------------

/**
 * Apprentice Wizard, a mana battery, Ley Druid, Energy Tap or Drain Power, for a card in `wanted` that is out of reach.
 * `after` is the state with the mana, and `waits` is for one that has to resolve first. Null if nothing helps.
 */
export function planBoost(state, wanted) {
  if (!ownMain(state) || !wanted.length) return null;
  const tapped = (from, iids) => ({ ...from, o: { ...from.o, bf: from.o.bf.map(c => (iids.has(c.iid) ? { ...c, tapped: true } : c)) } });
  const plus = (from, mana) => {
    const pool = { ...from.o.mana };
    for (const m of mana) pool[m] = (pool[m] || 0) + 1;
    return { ...from, o: { ...from.o, mana: pool } };
  };
  const options = [];
  // `cost` is paid from other sources first, and whatever floats after that is ignored.
  const add = (action, mana, own, waits, spent = true) => action
    && options.push({ action, waits, after: plus(tapped(state, new Set([...(spent ? (action._tapActions ?? []).map(a => a.iid) : []), ...own])), mana) });

  for (const card of state.o.bf) {
    for (const ability of [card.activated, ...(card.activatedAbilities ?? [])]) {
      if (!ability || !isUsable(card, ability, state)) continue;
      if (ability.effect === 'paidMana') {
        for (const mana of ability.mana === 'any' ? ['W', 'U', 'B', 'R', 'G'] : [ability.mana]) {
          add(use(card, ability, state, { extra: ability.mana === 'any' ? { chosenColor: mana } : {} }), mana, [card.iid], false);
        }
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
  for (const card of state.o.hand) {
    if (card.effect !== 'drainPower' && card.effect !== 'energyTap') continue;
    const { tapActions, affordable } = buildTapActions(state, card.cost);
    if (!affordable) continue;
    const spell = targets => ({ type: 'PLAY_CARD', cardId: card.iid, targets, _tapActions: tapActions, _xVal: null });
    if (card.effect === 'drainPower') {
      add(spell(['p']), state.p.bf.filter(c => isLand(c) && !c.tapped).map(c => c.produces?.[0] ?? 'C'), [], true);
    } else {
      const source = bestBy(creatures(state, 'o').filter(c => !c.tapped && c.cmc > card.cmc && canTarget(c, card, state) && !attackers(state).includes(c)), c => c.cmc);
      if (source) add(spell([source.iid]), 'C'.repeat(source.cmc), [source.iid], true);
    }
  }
  const inOrder = [...wanted].sort((a, b) => b.cmc - a.cmc);
  for (const card of inOrder) {
    const option = options.find(o => o.action.cardId !== card.iid && buildTapActions(o.after, card.cost).affordable);
    if (option) return { ...option, card };
  }
  return null;
}

// --- CHOICES ------------------------------------------------------------------

/** Answers a choice about how a card works. The first option if there is nothing to weigh. */
export function chooseOption(choice, state) {
  const ids = choice.options.map(o => o.id);
  if (choice.kind === 'basicLandTypeChoice') {
    const land = state.p.bf.find(c => c.iid === choice.targetIid);
    // Merfolk with their lord walk past anyone who has an Island, and sea monsters attack nobody else.
    const wants = c => c.attackRequiresDefenderLand === 'Island' || hasKw(c, KEYWORDS.ISLANDWALK.id, state);
    if (land && ids.includes('Island') && !landsOf(state, 'p', 'Island') && creatures(state, 'o').some(wants)) return 'Island';
    // Otherwise the type that the player has the least use for.
    if (land) return bestBy(ids, type => -landsOf(state, 'p', type) * 2 - (isLandOf(land, type) ? 100 : 0) - spellsOf(state, type));
    return bestBy(ids, type => landsOf(state, 'p', type));
  }
  if (ids.includes('flying') && ids.includes('firststrike')) return 'flying';
  return ids[0];
}
const TYPE_COLOR = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };
const spellsOf = (state, type) => colored(state, 'p', TYPE_COLOR[type]);
