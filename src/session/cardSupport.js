// src/session/cardSupport.js
// Which cards a hosted duel can offer the player, what each may be aimed at, and
// when it is worth stopping the duel for.
//
// This only narrows what is offered, from the card's printed text. DuelCore
// still judges every play. A deck with anything not listed here is refused at
// the start instead of getting stuck halfway through a duel.

import { numberOn,
  CAN_COUNTER, DISCARDS_FOR_X, abilityManaWith, burnsOf, allBlocks, hasKilled, spiteOf, castableNow, colorWordsOf, counterColorOf, foesOf, getPow, getTou, hasColor, hasKw, isArt, isCre, isEnch, isInst, isLand, isLandOf, isLegendary, isAnt, isTimeFor, ownsIt, isChaotic, isColorless, isHushed, isQuick,
  hasRod, retargets, isPerm, isProtectedFromSource, isSort, isUsedUp, ownAbility, payersFor, blockedByWall, canBeTarget, getBF, inCombat, canReflect, hasBandsWithOther, mostToEnter, hackPlaces, newHostsFor, partnersFor, swapsFor,
} from '../engine/DuelCore.js';
import { PHASE, PHASE_SEQUENCE, SORCERY_SPEED_PHASES } from '../engine/phases.js';
import { KEYWORDS } from '../data/keywords.js';
import { abilityMana, canTap, isCostlyMana, isManaAbility } from './mana.js';

// -- Targets -------------------------------------------------------------------

const both = s => [...s.o.bf, ...s.p.bf];
const iids = cards => cards.map(c => c.iid);
const isWall = c => isCre(c) && Boolean(c.subtype?.includes('Wall'));
const isMine = c => c.controller === 'p';
const flies = (c, s) => hasKw(c, KEYWORDS.FLYING.id, s);
const attacks = (c, s) => s.attackers.includes(c.iid);
const blocks = (c, s) => c.iid in s.blockers && Boolean(c.blocking); // `blockers` keeps those that have left combat.
const isBlocked = (c, s) => allBlocks(s).some(([, attId]) => attId === c.iid);
/** Is a fight going on, with the attackers known and the damage still to come? */
const fighting = s => s.attackers.length > 0 && s.phase.startsWith('COMBAT')
  && PHASE_SEQUENCE.indexOf(s.phase) < PHASE_SEQUENCE.indexOf(PHASE.COMBAT_DAMAGE);

const permanents = (s, card, where = () => true) =>
  iids(both(s).filter(c => where(c, s) && canBeTarget(c, card, s, !getBF(s, card.iid))));
const creatures = (s, card, where = () => true) => permanents(s, card, c => isCre(c) && where(c, s));
const inFight = where => (s, card) => (fighting(s) ? creatures(s, card, where) : []);

/** The permanent this Aura enchants, if any. */
export const hostOf = (card, state) => both(state).find(c => c.enchantments?.some(e => e.iid === card.iid)
  || c.iid === (card.enchantedLandIid ?? card.enchantedArtifactIid ?? card.enchantedCreatureIid));
const aurasOn = where => s => iids(both(s).filter(c => { const host = hostOf(c, s); return host && where(host); }));

// Spells and abilities on the stack are named by their card. The flow turns that into the stack item DuelCore wants.
// The player's own too, which they can aim at while they hold priority.
const onStack = where => s => s.stack.filter(i => where(i)).map(i => i.card.iid);
const spells = (where = () => true) => onStack(i => !i.isAbility && where(i.card));
/** A spell or a permanent, as the elemental blasts and the laces have it. */
const either = where => (s, card) => [...spells(where)(s), ...permanents(s, card, where)];

const LANDWALKS = ['PLAINSWALK', 'ISLANDWALK', 'SWAMPWALK', 'MOUNTAINWALK', 'FORESTWALK'];
/** The basic landwalks this creature has, which is the only text Magical Hack changes in this engine. */
export const landwalksOf = card => (card.keywords ?? []).filter(kw => LANDWALKS.includes(kw));
const slipsPast = (c, s) => c.landwalkLegendary || c.landwalkChaotic || c.landwalkType || ['LANDWALK', ...LANDWALKS].some(kw => hasKw(c, kw, s));
const isOfType = (c, type) => (c.subtypeEff ?? c.subtype ?? '').split(' ').includes(type);
export const otherLandwalks = kw => LANDWALKS.filter(other => other !== kw);

/** An Aura says what it goes on: a creature, or a Wall, a land, an artifact, an enchantment. */
const ENCHANTS = {
  permanent: () => true,
  Wall: isWall,
  land: isLand,
  artifact: isArt,
  enchantment: isEnch,
  'creature you control': c => isCre(c) && isMine(c),
  'artifact an opponent controls': c => isArt(c) && !isMine(c),
  'flying creature': (c, s) => isCre(c) && flies(c, s),
};
function enchantable(s, card) {
  const kind = card.text.match(/^Enchant (.+)/m)?.[1] ?? 'creature';
  const guarded = w => s[w].bf.some(c => c.id === 'guardian_beast' && !c.tapped);
  return permanents(s, card, c => (ENCHANTS[kind] ?? isCre)(c, s)
    && !c.cantBeEnchanted && !c.cantBeTargetOfAuraSpells && !c.enchantments?.some(e => e.mod?.noOtherAuras)
    && !(isArt(c) && !isCre(c) && guarded(c.controller)));
}

export const BASIC_TYPES = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
/** The basic land types that this land has now, for Alter Land. */
export const basicTypesOf = land => BASIC_TYPES.filter(type => isLandOf(land, type));

/** Each kind of target, as the iids and players it allows right now. */
const TARGETS = {
  none: () => null,
  any: (s, card) => ['o', 'p', ...creatures(s, card)],
  player: () => ['o', 'p'],
  opponent: () => ['o'],
  playerWithArtifactCards: s => ['o', 'p'].filter(w => s[w].gy.some(isArt)),

  creature: (s, card) => creatures(s, card),
  // Righteousness is for a blocking creature.
  pumpable: (s, card) => creatures(s, card, (c, now) => !/target blocking/i.test(card.text) || (fighting(now) && blocks(c, now))),
  // Clone and its like target nothing. This engine only keeps them from what has protection from them.
  // What to copy is chosen, not targeted.
  copyable: s => iids(both(s).filter(isCre)),
  copyableArtifact: s => iids(both(s).filter(isArt)),
  nontokenCreature: (s, card) => creatures(s, card, c => !c.isToken),
  otherCreature: (s, card) => creatures(s, card, c => c.iid !== card.iid),
  tappedCreature: (s, card) => creatures(s, card, c => c.tapped),
  islandwalker: (s, card) => creatures(s, card, (c, now) => hasKw(c, KEYWORDS.ISLANDWALK.id, now)),
  // Terror and Dark Banishing name what they can't touch.
  killable: (s, card) => creatures(s, card, c => !(card.restriction && hasColor(c, 'B')) && !(card.restriction === 'nonArtifactNonBlack' && isArt(c))),
  blackCreature: (s, card) => creatures(s, card, c => hasColor(c, 'B')),
  whiteCreature: (s, card) => creatures(s, card, c => hasColor(c, 'W')),
  // Avenger, Wall of Death and Martyr.
  killer: (s, card) => ['o', 'p', ...creatures(s, card)].filter(id => hasKilled(s, id)),
  anyOther: (s, card) => ['o', 'p', ...creatures(s, card, c => c.iid !== card.iid)],
  // Mimic chooses it.
  copyableThing: s => iids(both(s).filter(c => !isCre(c) && (isArt(c) || isLand(c)))),
  // Fusion: a creature whose controller has another one.
  fusable: (s, card) => creatures(s, card, c => creatures(s, card, x => x !== c && x.controller === c.controller).length > 0),
  // Stunt Double needs somebody to take its place.
  replaceable: (s, card) => (s.p.hand.some(isCre) ? creatures(s, card) : []),
  // Polymorph
  changeable: (s, card) => (both(s).length > 1 ? permanents(s, card, () => true) : []),
  // Pipe: a spell with a target that something else could be instead.
  retargetable: s => s.stack.filter(i => !i.isAbility && retargets(s, i).length > 0).map(i => i.card.iid),
  // Semaphore only chooses them.
  untappedPermanent: s => iids(both(s).filter(c => !c.tapped)),
  // Battle Swap: a blocker, or one of several attackers.
  tradable: inFight((c, s) => (attacks(c, s) ? s.attackers.length > 1 : blocks(c, s))),
  // Lightning Rod: "target source". Not the same one twice.
  rodSource: (s, card) => [...permanents(s, card), ...onStack(i => !i.isAbility)(s)].filter(iid => !hasRod(s, card.iid, iid, 'p')),
  ownOtherCreature: (s, card) => creatures(s, card, c => isMine(c) && c.iid !== card.iid),
  smallWhiteCreature: (s, card) => creatures(s, card, (c, now) => hasColor(c, 'W') && getPow(c, now) <= 3),
  basicType: (s, card) => permanents(s, card, c => basicTypesOf(c).length > 0),
  landOrCreature: (s, card) => permanents(s, card, c => isLand(c) || isCre(c)),
  smallRedCreature: (s, card) => creatures(s, card, (c, now) => hasColor(c, 'R') && getPow(c, now) <= 3),
  smallBlackCreature: (s, card) => creatures(s, card, (c, now) => hasColor(c, 'B') && getPow(c, now) <= 3),
  landOrArtifact: (s, card) => permanents(s, card, c => isLand(c) || isArt(c)),
  greenCreature: (s, card) => creatures(s, card, c => hasColor(c, 'G')),
  blueCreature: (s, card) => creatures(s, card, c => hasColor(c, 'U')),
  flyer: (s, card) => creatures(s, card, flies),
  grounded: (s, card) => creatures(s, card, (c, now) => !flies(c, now)),
  nonblack: (s, card) => creatures(s, card, c => !hasColor(c, 'B')),
  blocker: inFight((c, s) => blocks(c, s)),
  blockedCreature: inFight((c, s) => attacks(c, s) && isBlocked(c, s)),
  thing: (s, card) => permanents(s, card, c => isArt(c) || isCre(c) || isLand(c)),
  buriedCreature: s => iids([...s.o.gy, ...s.p.gy].filter(isCre)),
  ownBuriedCard: s => iids(s.p.gy),
  ownBuriedCreature: s => iids(s.p.gy.filter(isCre)),
  ownBuriedArtifact: s => iids(s.p.gy.filter(isArt)),
  ownBuriedLand: s => iids(s.p.gy.filter(isLand)),
  ownBuriedInstant: s => iids(s.p.gy.filter(isInst)),
  ownBuriedSorcery: s => iids(s.p.gy.filter(isSort)),
  ownThing: (s, card) => permanents(s, card, c => isMine(c) && (isArt(c) || isCre(c) || isLand(c))),
  itsBlocker: (s, card) => (fighting(s) ? creatures(s, card, c => blocks(c, s) && allBlocks(s).some(([blId, attId]) => blId === c.iid && attId === card.iid)) : []),
  hurtCreature: (s, card) => creatures(s, card, c => c.damage > 0),
  shadowed: (s, card) => creatures(s, card, (c, now) => hasKw(c, KEYWORDS.SHADOW.id, now)),
  shadowAttacker: inFight((c, s) => attacks(c, s) && hasKw(c, KEYWORDS.SHADOW.id, s)),
  trampler: (s, card) => creatures(s, card, (c, now) => hasKw(c, KEYWORDS.TRAMPLE.id, now)),
  nonbasicLand: (s, card) => permanents(s, card, c => isLand(c) && !c.subtype?.includes('Basic')),
  walker: (s, card) => creatures(s, card, (c, now) => !c.tapped && !flies(c, now)),
  weakCreature: (s, card) => creatures(s, card, (c, now) => getPow(c, now) <= 2),
  bandingCreature: (s, card) => creatures(s, card, (c, now) => hasKw(c, KEYWORDS.BANDING.id, now) || hasBandsWithOther(c, now)),
  bandsWithOther: (s, card) => creatures(s, card, hasBandsWithOther),
  // Chaos Orb and Falling Star are only aimed. They can hit what nothing can target.
  aimedPermanent: (s, card) => iids(both(s).filter(c => !c.isToken && c.iid !== card.iid)),
  aimedCreature: s => iids(both(s).filter(isCre)),
  enchantedCreature: (s, card) => creatures(s, card, c => c.enchantments?.length > 0),
  tappedOrBlocking: (s, card) => creatures(s, card, (c, now) => c.tapped || (fighting(now) && blocks(c, now))),
  artifactCreature: (s, card) => creatures(s, card, isArt),
  nonartifactCreature: (s, card) => creatures(s, card, c => !isArt(c)),
  // Life Matrix gives its ability only to a creature that has none of its own in this engine.
  creatureWithoutAbility: (s, card) => creatures(s, card, c => !ownAbility(c)),
  landwalker: (s, card) => creatures(s, card, c => landwalksOf(c).length > 0),
  wall: (s, card) => creatures(s, card, isWall),
  elephant: (s, card) => creatures(s, card, c => Boolean((c.subtypeEff ?? c.subtype)?.includes('Elephant'))),
  assemblyWorker: (s, card) => creatures(s, card, c => Boolean((c.subtypeEff ?? c.subtype)?.includes('Assembly-Worker'))),
  djinnOrEfreet: (s, card) => creatures(s, card, c => /Djinn|Efreet/.test(c.subtypeEff ?? c.subtype ?? '')),
  // Aswan Jaguar hunts the type it chose as it came into play.
  chosenType: (s, card) => creatures(s, card, c => (c.subtypeEff ?? c.subtype ?? '').split(' ').includes(card.chosenType)),
  // The Glyphs of Delusion and Reincarnation
  blockedByWall: (s, card) => creatures(s, card, (c, now) => blockedByWall(now, c.iid)),
  wallThatBlocked: (s, card) => creatures(s, card, (c, now) => isWall(c) && Boolean(now.turnState.fights?.some(f => f.blId === c.iid && getBF(now, f.attId)))),
  untappedWall: (s, card) => creatures(s, card, c => isWall(c) && !c.tapped),
  ownCreature: (s, card) => creatures(s, card, isMine),
  nonartifactNonblack: (s, card) => creatures(s, card, c => !isArt(c) && !hasColor(c, 'B')),
  nontoken: (s, card) => both(s).filter(c => !c.isToken && canBeTarget(c, card, s)).map(c => c.iid), // Flicker
  flyingAttacker: (s, card) => creatures(s, card, c => attacks(c, s) && flies(c, s)), // Songstitcher
  bigCreature: (s, card) => creatures(s, card, (c, now) => getPow(c, now) >= 4),
  smallCreature: (s, card) => creatures(s, card, (c, now) => getPow(c, now) <= 2),
  cheapBuriedCreature: s => iids(s.p.gy.filter(c => isCre(c) && (c.cmc ?? 0) <= 3)),
  ownAttacker: inFight((c, s) => isMine(c) && attacks(c, s)),
  reflection: (s, card) => permanents(s, card, c => isOfType(c, 'Reflection')),
  anySpell: onStack(i => !i.isAbility),
  redSpell: onStack(i => !i.isAbility && Boolean(i.card.color?.includes('R'))), // Douse
  ownPermanent: (s, card) => permanents(s, card, isMine), // Rescue, Donate
  quickSpell: onStack(i => !i.isAbility && (isInst(i.card) || isSort(i.card))),
  // Blue cards of Tempest
  artifactOrCreature: (s, card) => permanents(s, card, c => isArt(c) || isCre(c)),
  nontokenCreature: (s, card) => creatures(s, card, c => !c.isToken),
  allured: (s, card) => creatures(s, card, (c, now) => getPow(c, now) <= (card.counters?.TREASURE ?? 0)),
  playerSpell: onStack(i => !i.isAbility && i.targets?.length === 1 && ['p', 'o'].includes(i.targets[0])),
  fighter: (s, card) => creatures(s, card, c => inCombat(s, c)), // Blood Frenzy
  foesCreature: (s, card) => creatures(s, card, c => c.controller === 'o'), // Mogg Assassin
  wall: (s, card) => creatures(s, card, c => isOfType(c, 'Wall')),
  inCombat: (s, card) => creatures(s, card, c => fighting(s) && (attacks(c, s) || blocks(c, s))),
  groundedAttacker: (s, card) => creatures(s, card, (c, now) => fighting(s) && attacks(c, s) && !flies(c, now)),
  greenCreature: (s, card) => creatures(s, card, c => hasColor(c, 'G')),
  whiteCreature: (s, card) => creatures(s, card, c => hasColor(c, 'W')),
  artifactOrEnchantment: (s, card) => permanents(s, card, c => isArt(c) || isEnch(c)),
  landOrNonblack: (s, card) => permanents(s, card, c => isLand(c) || (isCre(c) && !hasColor(c, 'B'))),
  creatureAura: aurasOn(isCre),
  ownBuriedEnchantment: s => iids(s.p.gy.filter(isEnch)),
  foesNonblack: (s, card) => creatures(s, card, c => c.controller === 'o' && !hasColor(c, 'B')), // Keeper of the Dead
  bountied: (s, card) => creatures(s, card, c => c.counters?.BOUNTY > 0),
  accompanied: (s, card) => creatures(s, card, c => s[c.controller].bf.some(x => isCre(x) && x.iid !== c.iid)), // Cannibalize
  atSelf: (s, card) => onStack(i => i.targets?.length === 1 && i.targets[0] === card.iid)(s),
  ownUntappedCreature: (s, card) => creatures(s, card, c => isMine(c) && !c.tapped && c.cmc > 0),
  // Stone Giant can only throw what is lighter than it is strong.
  throwable: (s, card) => creatures(s, card, (c, now) => isMine(c) && getTou(c, now) < getPow(card, now)),
  opponentsCreature: (s, card) => creatures(s, card, c => !isMine(c)),
  opponentsUntappedCreature: (s, card) => creatures(s, card, c => !isMine(c) && !c.tapped),
  // Old Man of the Sea takes only what is no stronger than he is.
  opponentsWeaker: (s, card) => creatures(s, card, (c, now) => !isMine(c) && getPow(c, now) <= getPow(card, now)),
  // Nettling Imp goads what was there when the turn began.
  goadable: (s, card) => creatures(s, card, c => !isMine(c) && !isWall(c) && !c.summoningSick),
  // Ashnod's Battle Gear fits only your own creatures, Tawnos's Weaponry any.
  wearer: (s, card) => creatures(s, card, c => !card.pumpRequiresControl || isMine(c)),

  legend: (s, card) => creatures(s, card, isLegendary),
  opponentsLegend: (s, card) => creatures(s, card, c => isLegendary(c) && !isMine(c)),
  // Pendelhaven
  oneOne: (s, card) => creatures(s, card, (c, now) => getPow(c, now) === 1 && getTou(c, now) === 1),
  goblin: (s, card) => creatures(s, card, c => isOfType(c, 'Goblin')),
  anyWalker: (s, card) => creatures(s, card, slipsPast),
  swampwalker: (s, card) => creatures(s, card, (c, now) => hasKw(c, KEYWORDS.SWAMPWALK.id, now)),
  forestwalker: (s, card) => creatures(s, card, (c, now) => hasKw(c, KEYWORDS.FORESTWALK.id, now)),
  firstStriker: (s, card) => creatures(s, card, (c, now) => hasKw(c, KEYWORDS.FIRST_STRIKE.id, now)),
  // Sentinel and Lesser Werewolf: what this creature blocks or is blocked by.
  foe: (s, card) => creatures(s, card, c => foesOf(s, card.iid).includes(c.iid)),

  attacker: inFight(attacks),
  theirAttacker: inFight((c, s) => attacks(c, s) && !isMine(c)),
  ownAttacker: inFight((c, s) => attacks(c, s) && isMine(c)),
  blockedAttacker: inFight((c, s) => attacks(c, s) && isBlocked(c, s)),
  unblockedAttacker: s => (s.phase === PHASE.COMBAT_AFTER_BLOCKERS && s.active === 'o'
    ? iids(both(s).filter(c => attacks(c, s) && !isBlocked(c, s))) : []),
  // The fight is over when Desert may strike.
  attackedNow: (s, card) => creatures(s, card, c => Boolean(s.turnState.lastAttackers?.includes(c.iid))),
  fighter: inFight((c, s) => attacks(c, s) || blocks(c, s)),
  ownBlockingWall: inFight((c, s) => isWall(c) && isMine(c) && blocks(c, s)),
  defender: (s, card) => (s.phase === PHASE.COMBAT_AFTER_ATTACKERS && fighting(s)
    ? creatures(s, card, c => c.controller !== s.active) : []),

  enchantable,
  // Boomerang takes any permanent, Unsummon only creatures.
  returnable: (s, card) => (/target permanent/i.test(card.text) ? permanents(s, card) : creatures(s, card)),
  artifactOrEnchantment: (s, card) => permanents(s, card, c => isArt(c) || isEnch(c)),
  // Relic Barrier taps only artifacts.
  tappable: (s, card) => permanents(s, card, c => isArt(c) || (!/tap target artifact\./i.test(card.text) && (isCre(c) || isLand(c)))),
  artifact: (s, card) => permanents(s, card, isArt),
  opponentsArtifact: (s, card) => permanents(s, card, c => isArt(c) && !isMine(c)),
  noncreatureArtifact: (s, card) => permanents(s, card, c => isArt(c) && !isCre(c)),
  blackPermanent: (s, card) => permanents(s, card, c => hasColor(c, 'B')),
  ownPermanent: (s, card) => permanents(s, card, isMine),
  ant: (s, card) => creatures(s, card, isAnt),
  ownedCreature: (s, card) => creatures(s, card, c => isMine(c) && !c.owner),
  // Ring of Undoing: what the opponent has taken counts too.
  ownedOther: (s, card) => permanents(s, card, c => ownsIt(c, 'p') && c.iid !== card.iid),
  anyPermanent: (s, card) => permanents(s, card),
  permanent: (s, card) => permanents(s, card),
  ownedPermanent: (s, card) => permanents(s, card, c => isMine(c) && !c.owner), // Not one taken from the opponent.
  opponentsNontoken: (s, card) => permanents(s, card, c => !isMine(c) && !c.isToken),
  // Sleight of Mind needs a color word that means something in this engine.
  colorWorded: (s, card) => permanents(s, card, c => colorWordsOf(c).length > 0),
  unenchanted: (s, card) => permanents(s, card, c => !c.enchantments?.length),
  land: (s, card) => permanents(s, card, isLand),
  enchantment: (s, card) => permanents(s, card, isEnch),
  noSwamp: (s, card) => permanents(s, card, c => isLand(c) && !isLandOf(c, 'Swamp')),
  forest: (s, card) => permanents(s, card, c => isLandOf(c, 'Forest')),
  ownArtifact: (s, card) => permanents(s, card, c => isArt(c) && isMine(c)),
  dryLand: (s, card) => permanents(s, card, c => isLand(c) && !isLandOf(c, 'Forest')),
  tappedLand: (s, card) => permanents(s, card, c => isLand(c) && c.tapped),
  drySoil: (s, card) => permanents(s, card, c => isLand(c) && !isLandOf(c, 'Swamp')),
  plains: (s, card) => permanents(s, card, c => isLandOf(c, 'Plains') && !c.bleached),
  // Active Volcano and Flash Flood
  colorOrLand: (s, card) => permanents(s, card, c => hasColor(c, card.strikes.color) || isLandOf(c, card.strikes.land)),
  mountain: (s, card) => permanents(s, card, c => isLandOf(c, 'Mountain')),
  auraOnLand: aurasOn(isLand),
  // Enchantment Alteration, Gauntlets of Chaos: only what the exchange works for.
  movableAura: (s, card) => permanents(s, card, (c, now) => newHostsFor(now, c.iid).length > 0),
  swappable: (s, card) => permanents(s, card, (c, now) => !isMine(c) && swapsFor(now, c, 'p').length > 0),
  // Sorrow's Path
  swapBlocker: (s, card) => (s.phase === PHASE.COMBAT_AFTER_BLOCKERS ? creatures(s, card, (c, now) => !isMine(c) && partnersFor(now, c).length > 0) : []),
  // False Orders
  defendersCreature: (s, card) => creatures(s, card, c => c.controller !== s.active),
  auraOnOwnCreature: aurasOn(c => isCre(c) && isMine(c)),

  ownGraveyard: s => iids(s.p.gy),
  ownGraveyardCreature: s => iids(s.p.gy.filter(isCre)),
  ownGraveyardArtifact: s => iids(s.p.gy.filter(isArt)),
  ownGraveyardEnchantment: s => iids(s.p.gy.filter(isEnch)),
  graveyardArtifact: s => iids([...s.o.gy, ...s.p.gy].filter(isArt)),
  playerWithHand: s => ['o', 'p'].filter(w => s[w].hand.length),
  playerWithGraveyard: s => ['o', 'p'].filter(w => s[w].gy.length),
  // Fire and Brimstone: "target player who attacked this turn".
  raider: s => (s.turnState.attackedThisCombat?.length ? [s.active] : []),
  graveyardCreature: s => iids([...s.o.gy, ...s.p.gy].filter(isCre)),

  spell: spells(),
  creatureSpell: spells(isCre),
  artifactSpell: spells(isArt),
  sorcerySpell: spells(isSort),
  instantOrSorcery: s => s.stack.filter(i => !i.isAbility && (isInst(i.card) || isSort(i.card))).map(i => i.card.iid),
  // Deathgrip and its like name the color.
  coloredSpell: (s, card) => spells(c => Boolean(c.color?.includes(counterColorOf(card))))(s),
  ownArtifactSpell: s => s.stack.filter(i => i.caster === 'p' && !i.isAbility && isArt(i.card)).map(i => i.card.iid),
  /** Flash Counter, Mana Drain, Avoid Fate, Rust and Ring of Immortals. DuelCore knows what each may counter. */
  counterable: (s, card) => onStack(i => CAN_COUNTER[[card, card.activated, ...(card.activatedAbilities ?? [])].find(a => a?.effect in CAN_COUNTER).effect](i, s, 'p'))(s),
  artifactAbility: onStack(i => i.isAbility && isArt(i.card)),
  // Equinox gives its ability to a land, and Reflecting Mirror turns back what is aimed at the player.
  landBreaker: s => onStack(i => CAN_COUNTER.counterLandDestruction(i, s, 'p'))(s),
  reflectable: onStack(i => canReflect(i, 'p')),
  spellOrPermanent: either(() => true),
  chaotic: (s, card) => permanents(s, card, isChaotic),
  // What to copy is chosen, not targeted.
  copyableEnchantment: s => iids(both(s).filter(isEnch)),
  copyableChaotic: s => iids(both(s).filter(isChaotic)),
  // Color Hack, Negate and Numerical Hack: only what has something for the spell to change.
  hackable: (s, card) => either(c => hackPlaces(c, card.textChange).length > 0)(s, card),
  counted: (s, card) => permanents(s, card, c => Object.values(c.counters ?? {}).some(n => n > 0)),
  redPermanent: (s, card) => permanents(s, card, c => hasColor(c, 'R')),
  redThing: either(c => hasColor(c, 'R')),
  blueThing: either(c => hasColor(c, 'U')),
  // Energy Boost: a red creature, or anybody's red spell.
  boostable: (s, card) => [...creatures(s, card, c => hasColor(c, 'R')), ...s.stack.filter(i => !i.isAbility && hasColor(i.card, 'R')).map(i => i.card.iid)],
};
const STACK_KINDS = new Set(['spell', 'creatureSpell', 'artifactSpell', 'sorcerySpell', 'ownArtifactSpell', 'artifactAbility', 'counterable', 'instantOrSorcery', 'quickSpell', 'anySpell', 'playerSpell', 'atSelf', 'coloredSpell', 'landBreaker', 'reflectable', 'retargetable']);

// -- What each effect needs -----------------------------------------------------

// Each entry is the kind of target, then the moments worth a stop for it:
//   u the opponent's upkeep             y your own upkeep
//   a the opponent has attacked         m you have attacked
//   b your blocks are made              n the opponent's blocks are made
//   s the opponent cast something       o you cast something
//   e the end of the opponent's turn   t the end of your own turn
//   c your combat begins                d the opponent's fight is over
// Your own main phases always allow everything, so an entry with no moments is for those.
//
// Where DuelCore gives no choice, neither does this. Mind Twist always hits the
// opponent and Braingeyser always draws for its caster.
const each = (effects, use) => Object.fromEntries(effects.map(effect => [effect, use]));

const SPELLS = {
  script: 'none', // A card script says it itself (useOf).
  ...each(['damage3','psionicBlast', 'disintegrate', 'drainLife', 'damageX', 'chaosCurse'], 'any abnse'),
  ...each(['damage5', 'draw3', 'stormSeeker'], 'player abnse'),
  // Mana Short also in the opponent's upkeep, before they have used their lands.
  manaShort: 'player abnseu',
  ...each(['exileCreature', 'enchantCreature', 'stealCreature'], 'creature abnse'),
  controlPermanent: 'permanent abnse', // Confiscate
  pumpCreature: 'pumpable bnse',
  berserk: 'creature bnse',
  pumpXEOT: 'creature bn',
  grantFlyingEOT: 'creature am',
  enchantCreature: 'enchantable',
  destroy: 'killable abnse',
  bounce: 'returnable abnse',
  destroyArtOrEnch: 'artifactOrEnchantment abnse',
  destroyArtifact: 'artifact abnse',
  destroyArtifactGainCMC: 'artifact abnse',
  destroyWall: 'wall abnse',
  destroyTargetLand: 'land',
  destroyChaotic: 'chaotic',
  detonate: 'artifact',
  volcanicEruption: 'mountain',
  counter: 'spell s',
  powerSink: 'spell s',
  counterCreature: 'creatureSpell s',
  counterArtifact: 'artifactSpell s',
  reverberateSorceryRedirect: 'sorcerySpell s',
  destroyRedOrCounter: 'redThing abnse',
  destroyBlueOrCounter: 'blueThing abnse',
  colorLace: 'spellOrPermanent',
  copyEnchantment: 'copyableEnchantment',
  copyChaos: 'copyableChaotic',
  imprisonCreature: 'creature',
  spectralShift: 'none',
  // -- The hard cards of Spectral Chaos --
  changeling: 'copyable',
  mimic: 'copyableThing',
  polymorph: 'changeable abnse',
  fusion: 'fusable',
  stuntDouble: 'replaceable abns',
  ...each(['enqueue', 'elricsOath', 'spectralChaos'], 'none'),
  highTreason: 'attacker a',
  battleSwap: 'tradable bn',
  pipe: 'retargetable s',
  semaphore: 'untappedPermanent',
  maneuvers: 'none am',
  ...each(['rearrange', 'mindTwister'], 'none'),
  brainwash: 'opponentsCreature',
  unnaturalSelection: 'none e',
  colorHack: 'hackable abnse',
  doubleText: 'none',
  magicMarker: 'counted',
  phoenix: 'none',
  ...each(['drawOnEnter', 'daydream', 'greatFlood', 'massUnsummon', 'massTwiddle'], 'none'),
  ...each(['psychicRipple', 'sayersInfluence'], 'player'),
  hardenAll: 'none bns',
  // -- Black cards of Spectral Chaos --
  handOfAnubis: 'creature bnse',
  pumpAllBlack: 'none bn',
  ...each(['cremation', 'deathshriek', 'satansReward', 'spontaneousCombustion'], 'none'),
  tempest: 'none',
  destroyThenSacrifice: 'enchantment',
  parch: 'none',
  // -- Multicolor spells of Spectral Chaos --
  ...each(['solarFlare', 'totalRecall', 'lifegeyser', 'destroyEverything', 'returnEverything', 'resonance', 'antimana', 'massResurrection', 'afterlife',
    'sift', 'manaExplosion', 'multichannel', 'dawnOfTheDead'], 'none'),
  healingPotion: 'none bnse',
  naturalDefenses: 'creature bns',
  rampageAttackers: 'none n',
  alterLand: 'basicType',
  // -- Red spells of Spectral Chaos --
  burnEach: 'any',
  shockWave: 'none',
  energyBoost: 'boostable bno',
  chooseDamageShieldSourceForTarget: 'creature s', // Starburst
  reflectDamage: 'none bs',
  textSwapLandtype: 'landwalker',
  textSwapColor: 'colorWorded',
  forkSpell: 'instantOrSorcery so',
  ashesToAshes: 'nonartifactCreature',
  exileTwoArtifacts: 'artifact',
  destroyColorOrReturnLand: 'colorOrLand abnse',
  ...each(['counterEnchantmentOrArtifact', 'counterAimedAtCreature', 'counterInstant', 'manaDrain', 'undo', 'counterAimedAtYours', 'counterArtifactAbility', 'counterActivated'], 'counterable s'),
  fireAndBrimstone: 'raider be',
  recolorTargets: 'creature bn',
  noAttacksThisTurn: 'none u',
  unblockableTarget: 'creature m',
  disharmony: 'theirAttacker a',
  rapidFire: 'creature am',
  switchPT: 'creature bnse',
  grantIslandwalkX: 'creature',
  removeEnchantments: 'none ae',
  glyphOfDelusion: 'blockedByWall bne',
  glyphOfDoom: 'wall bn',
  glyphOfLife: 'wall b',
  glyphOfReincarnation: 'wallThatBlocked e',
  damage1: 'any',
  backdraft: 'none e',
  martyrdom: 'none bs',
  camouflage: 'none m',
  command: 'none uabn',
  fallingStar: 'aimedCreature',
  moveAura: 'movableAura e',
  falseOrders: 'defendersCreature bn',
  orcishCatapult: 'none bne',
  reincarnation: 'creature bnse',

  ...each(['enchantLand', 'enchantArtifact', 'controlCreature', 'phantasmalTerrainEnchant'], 'enchantable'),
  copyPermanentCharacteristics: 'copyableArtifact',
  ...each(['clone', 'vesuvanEtbCopy'], 'copyable'),
  oubliettePhaseOut: 'creature',
  danceOfManyCopy: 'nontokenCreature',

  regrowth: 'ownGraveyard',
  regrowthCreature: 'ownGraveyardCreature',
  returnArtifactFromGYToHand: 'ownGraveyardArtifact',
  reanimate: 'graveyardCreature',
  reanimateOwn: 'ownGraveyardCreature',
  restoreArtifactsFromGYToLibrary: 'playerWithArtifactCards',
  ...each(['returnArtifacts', 'gainLifeX', 'damageByWhiteCardsInHand', 'discardAllNonland', 'scryTop5Reveal'], 'player'),
  scryTop3Reveal: 'player y',

  tapTarget: 'tappable uab',
  telekinesisTapPreventUntapSkip: 'creature ua',
  ...each(['winterBlastTapX', 'tapXCreatures'], 'opponentsUntappedCreature'),
  bloodLust: 'creature bn',
  blazeOfGlory: 'defender am',
  sewersOfEstark: 'fighter mb',
  feintTapBlockersPreventDamage: 'blockedAttacker bn',
  glyphOfDestructionPumpPreventDestroy: 'ownBlockingWall b',
  ...each(['guardianAngel', 'alabasterPotionChoice'], 'any bs'),
  ...each(['regenerateTarget', 'preventAllDamageToTarget', 'pumpToughnessByTargetCMC'], 'creature bns'),
  preventCombatDamageDealtPumpByCMC: 'creature bn',
  gainAndDealDamageThisTurn: 'ownCreature e',
  energyTap: 'ownUntappedCreature',

  ...each(['fog', 'globalDebuffPower1EOT', 'globalDebuffPower2EOT', 'pumpBlockersToughness3EOT'], 'none b'),
  preventCombatDamageDealtTarget: 'creature bn', // Fend Off
  ...each(['pumpAttackersEOT', 'pumpAttackersPower2EOT'], 'none n'),
  pumpOwnToughness2EOT: 'none bn',
  chooseDamageShieldSource: 'none bs',
  damageAttackers1: 'none ab',
  debuffNonwhiteEOT: 'none abn',
  inferno6: 'none abnse',
  tapAllBlueCreatures: 'none u',
  sirensCall: 'none u',
  reversePolarityGain: 'none e',
  gainLife3: 'any bes',
  untapAllOwnLands: 'none bs',
  ...each([
    'earthquake', 'hurricane', 'wrathAll', 'destroyAllLands', 'destroyAllEnchantments', 'balance', 'extraTurn',
    'drawX', 'discardX', 'addMana', 'tutor', 'globalPump', 'lordEffect',
    'timetwister', 'wheelOfFortune', 'windsOfChange', 'drainPower', 'channel',
    'destroyPlains', 'destroyIslands', 'destroyForests', 'destroyAllBlack', 'destroyAllArtifacts',
    'jovialEvil', 'eternalFlameDrain', 'syphonSoul', 'typhoon', 'manaClash', 'martyrsCry', 'mindBomb',
    'fetchBasicToBf', 'transmute', 'addManaFromSacrificedValue', 'globalTypeEffect',
    'chooseSize', 'guardOne', 'equip', 'aimDoll', 'luckyNumber', 'tribute', 'landfall', 'unrulySummons', 'jihadETB', 'psychicAllergyETB', 'lichETB', 'shapeshifterETB', 'primalClayChoice', 'moldDemonETB',
    'destroyAllOfType', 'cleansing', 'hellfire', 'recallCards', 'tapAllLegends',
    'hazezonTamarEtb', 'guardianBeast', 'callFromTheGrave', 'whimsy',
    'subgame', 'hallowsEve', 'eureka', 'juxtapose', 'metamorphosis', 'stitchTogether', 'payLifeToEnter', 'fellForests',
    'contractFromBelow', 'darkpactExchange', 'demonicAttorney', 'rebirthAnte',
  ], 'none'),
};
// Instants among those still get their stops.
for (const effect of ['addMana', 'tutor', 'drawX', 'discardX']) SPELLS[effect] = 'none abnse';
SPELLS.destroyAllOfType = 'none abn'; // Horns of Jericho

const ABILITIES = {
  script: 'none',
  ...each(['ping','damage1', 'orcishArtillery', 'damage4Any', 'damage2Any', 'damage1AnySelf1', 'psionicEntity', 'cuombajjWitches'], 'any abnse'),
  triskelionPing: 'any abns',
  pingPlayer: 'player e',
  bansheeDrain: 'any e',
  voodooDollPing: 'any be',
  ...each(['pingCombatant', 'pingCombatant2', 'pingCombatant3', 'damage1AttackerOrBlocker'], 'fighter abn'),
  damage1Flying: 'flyer abne',
  trackerDamageExchange: 'otherCreature abne',

  destroyTapped: 'tappedCreature abnse',
  destroyIslandwalker: 'islandwalker abnse',
  destroyTappedOrBlocking: 'tappedOrBlocking abne',
  destroyEnchantedCreature: 'enchantedCreature abne',
  destroyBlack: 'blackPermanent abnse',
  destroyRed: 'redPermanent abnse',
  hardenGreen: 'greenCreature bns',
  damage2Flying: 'flyer abns',
  twiddleLandOrArtifact: 'landOrArtifact u',
  transform: 'none',
  grantFlyingWhite: 'whiteCreature',
  grantForestwalkBlack: 'smallBlackCreature',
  hardenSelf: 'none bns',
  ignoreCurse: 'none a', // Volrath's Curse
  // -- Black cards of Spectral Chaos --
  grantTrampleBlue: 'blueCreature',
  grantPlainswalkRed: 'smallRedCreature',
  eelCounter: 'none e',
  flySelf: 'none abns',
  regenerateSelf: 'none bns',
  vileIncantation: 'none abne',
  takeTheBlow: 'ownOtherCreature bns',
  spite: 'anyOther bns',
  avenge: 'killer bnde',
  ophionMark: 'creature bnse',
  // -- Multicolor creatures of Spectral Chaos --
  burnForest: 'forest',
  copySelf: 'none e',
  possess: 'ownArtifact',
  jamArtifact: 'artifactAbility s',
  exileAwhile: 'otherCreature ae',
  instigate: 'none u',
  liftAndDoom: 'ownOtherCreature',
  brick: 'creature ue',
  rod: 'rodSource s',
  counterUnlessPaidAgain: 'coloredSpell s',
  destroyAnything: 'anyPermanent',
  pilfer: 'artifact e',
  // -- Artifacts and lands of Spectral Chaos --
  ...each(['makeMana', 'addOwnCounter', 'loseOwnCounter', 'giveUpSelf'], 'none'),
  boostSelf: 'none bns',
  trampleSelf: 'none an',
  takeForm: 'none abns',
  ...each(['trainPayer', 'createAnt', 'everyoneDraws', 'pingFoe'], 'none e'),
  riseVillage: 'none ab',
  growAnt: 'ant bne',
  reanimateOwn: 'ownGraveyardCreature e',
  bounceOwn: 'ownedCreature s',
  annihilate: 'anyPermanent abnse',
  preventTwo: 'any bns',
  timeBomb: 'none abne',
  returnTwo: 'ownedOther se',
  drawGame: 'none nse',
  // -- Red cards of Spectral Chaos --
  grantFirstStrikeBlack: 'blackCreature bn',
  fireGreen: 'greenCreature n',
  groundAndBurn: 'flyer abns',
  swampUntilUpkeep: 'noSwamp u',
  prometheus: 'player e',
  twoMana: 'none',
  walkOfTapped: 'none m',
  // -- Green cards of Spectral Chaos --
  regenerateRed: 'smallRedCreature bns',
  pumpHostBy: 'none bns',
  onlyWallsBlock: 'smallWhiteCreature',
  tapOrUntap: 'landOrCreature u',
  recolorSelf: 'none s',
  swapWhiteRed: 'none',
  loreBoost: 'creature bns',
  doubleLifeGain: 'none n',
  // -- Multicolor cards of Spectral Chaos --
  destroyCreature: 'creature abnse',
  untapHostHurt: 'none a',
  forkSpell: 'instantOrSorcery so',
  hardenAtACost: 'ownOtherCreature bns',
  preventDamageX: 'any bns',
  swapPowers: 'fighter bn',
  destroyBlackCreature: 'blackCreature abnse',
  destroyBlueCreature: 'blueCreature abnse',
  destroyWall: 'wall',
  destroyDjinnOrEfreet: 'djinnOrEfreet abnse',
  buryChosenType: 'chosenType abnse',
  destroyTargetLand: 'land',
  becomeForestWhileHere: 'dryLand',
  ...each(['destroyArtifact', 'destroyArtifactSac'], 'artifact'),
  destroyLandAura: 'auraOnLand',
  destroyAuraOnOwnCreature: 'auraOnOwnCreature e',

  tapTarget: 'tappable abnsu',
  tapTargetWall: 'untappedWall',
  tapNonFlyingTarget: 'walker u',
  tapOrUntapArtifact: 'opponentsArtifact u',
  lockArtifactWhileTapped: 'artifact u',
  skipNextUntap: 'creature',
  untapTarget: 'tappedCreature a',
  untapLand: 'tappedLand',
  untapXLands: 'none',

  ...each([
    'pumpPower', 'pumpPower2', 'pumpPowerSelf', 'pumpSelf', 'pumpToughness', 'pumpPowerEOT', 'pumpSelfEOT', 'regenerate', 'scavengingGhoulRegen', 'matrixRegen',
    'pumpHost', 'pumpHostPP', 'pumpHostPower', 'pumpHostToughness', 'regenerateHost',
  ], 'none bns'),
  ...each(['nalathniDragonPump', 'osaiVulturesPump', 'gainFirstStrikeEOT', 'pumpSelf21EOT', 'pumpSelf22EOT', 'addCounterSelf'], 'none bn'),
  gainFlying: 'none abns',
  setOwnPT: 'none bs',
  wallOfWonderPump: 'none b',
  urzasAvengerChoice: 'none mb',
  animateLand: 'none a',
  pumpAssemblyWorker: 'assemblyWorker bns',
  regenerateElephant: 'elephant bns',
  // It has to be a creature before attackers or blockers are chosen.
  jadeStatue: 'none ac',
  pumpCreature: 'creature bns',
  pumpWhileTapped: 'wearer bn',
  counterAndArtifactType: 'nonartifactCreature bn',
  dwarvenWeaponsmithCounter: 'creature',
  grantMatrixCounterRegen: 'creatureWithoutAbility',
  ...each(['grantFlyingEOT', 'grantBandingEOT', 'grantMountainwalkTarget', 'sandalsOfAbdallah', 'warBarge', 'cantRegenTarget'], 'creature'),
  grantFlying: 'throwable',
  unblockableTargetPowerLE2: 'weakCreature',
  grantWalkSelfDamage2: 'none',
  removeFlying: 'flyer a',
  removeBandingEOT: 'bandingCreature uy',
  setPT02: 'otherCreature bn',
  setAttackerPower0EOT: 'attacker b',
  setFlyingCreaturePower0EOT: 'flyer b',
  ...each(['debuffTargetPower1EOT', 'debuffTargetPower2EOT', 'preventCombatDamageDealtTarget', 'whippoorwillCurse'], 'creature bn'),
  globalDebuffPower1EOT: 'none b',

  ...each(['preventDamage1Any', 'preventDamage1AnyReturnEnd'], 'any bns'),
  ...each(['preventDamage1Creature', 'preventDamage2Creature', 'regenerateTarget', 'chooseDamageShieldSourceForTarget'], 'creature bns'),
  preventDamage2ArtifactCreature: 'artifactCreature bns',
  kryShieldPreventAndPump: 'ownCreature bn',
  ...each(['preventDamage2Self', 'chooseDamageShieldSource', 'novaPentacleRedirect', 'addCreatureDamageShieldSelf', 'rasputinPreventDamage1Self'], 'none bs'),
  preventDamage1Self: 'none bns',
  ...each(['fog', 'preventDamageFromAttackingNonFlying', 'preventDamageFromFlying'], 'none b'),
  forcefieldShield: 'unblockedAttacker b',
  mazeOfIthUntapAndPrevent: 'attacker bn',
  ebonyHorse: 'ownAttacker n',
  preventLandDestructionOnce: 'land s',

  tawnosCoffinExile: 'creature abse',
  bronzeTabletExchange: 'opponentsNontoken e',
  tempestEfreetExchange: 'none e',
  jeweledBirdAnte: 'none e',
  safeHavenExile: 'ownCreature bs',
  fightTargets: 'ownCreature e',
  desertPing: 'attackedNow d',
  forceAttack: 'goadable u',
  oldManSteal: 'opponentsWeaker e',
  bouncePermanentControlled: 'ownedPermanent s',
  bounceUnenchanted: 'unenchanted abe',
  bounceOpposingCreature: 'opponentsCreature abne',
  aladdinsSteal: 'opponentsArtifact e',
  rubiniaSteal: 'opponentsCreature e',
  colorChoiceTarget: 'ownPermanent',
  animateArtifactUntilEnd: 'noncreatureArtifact',
  cyclopeanTombMireCounter: 'drySoil',

  draw1: 'none abnse',
  draw1Tgt: 'player e',
  ...each(['drawRevealDiscardIfNonland', 'bazaarActivate', 'drawThenDiscardOwn'], 'none e'),
  discardOne: 'none abns',
  discardRandomCreature: 'none',
  ...each(['discardOneTgt', 'revealHand'], 'player'),
  ...each(['regrowthCreature'], 'ownGraveyardCreature e'),
  hellsCaretakerReanimate: 'ownGraveyardCreature',
  returnArtifactFromGYToHand: 'ownGraveyardArtifact e',
  loseBandsWithOther: 'bandsWithOther ab',
  chaosOrb: 'aimedPermanent abnse',
  maskCreature: 'none',
  ...each(['mill2', 'gainLife1', 'createWolf', 'createWaspToken', 'createSerpentToken', 'borisCreateMinorDemon', 'giantSlugScheduleLandwalk'], 'none e'),
  ...each(['aladdinsLampCharge', 'marufCharge', 'rewindSelf'], 'none y'),
  counterActivatedAbilityUnlessPay: 'artifactAbility s',
  ...each(['counterBlack', 'counterGreen', 'counterWhite'], 'coloredSpell s'),
  counter: 'spell s', // Ertai
  coinFlipDrawOrCounterArtifact: 'ownArtifactSpell o',
  ...each(['pestilence', 'armageddonDisk'], 'none abns'),
  damage1FlyersAndPlayers: 'none bne',
  removeDoomCounter: 'none uy',
  tapRandomCreatures: 'none u',
  pumpRandomPowerEOT: 'none bn',
  ...each(['faerieDragon', 'bottleOfSuleiman', 'createSpawnOfAzar', 'chargeBattery'], 'none e'),
  ...each(['randomColorSelf', 'deepWater', 'untapHost'], 'none'),
  payToUntapSelf: 'none e',

  counterAimedAtYours: 'counterable s',
  counterNoncreature: 'counterable s', // Null Brooch
  powerSink: 'spell s',
  bounceLegend: 'legend abnse',
  pumpSmallCreature: 'oneOne bns',
  loseLandwalks: 'anyWalker a',
  loseSwampwalk: 'swampwalker a',
  loseForestwalk: 'forestwalker a',
  loseFirstStrike: 'firstStriker bn',
  ...each(['grantForestwalkTarget', 'slipPastWalls'], 'creature'),
  wardGoblin: 'goblin bns',
  grantProtection: 'creature bns',
  grantBandingBlue: 'blueCreature',
  regenerateBlack: 'blackCreature bns',
  ...each(['gainThreeLife'], 'none bs'),
  ...each(['pumpOtherOrcs', 'growFromExiled', 'eelShock'], 'none bn'),
  armorCounters: 'creature bn',
  ...each(['matchFoe', 'werewolfClaw'], 'foe bn'),
  takeDamageInstead: 'theirAttacker ab',
  ...each(['addHatchlingCounter', 'goblinFromHand', 'creatureFromHand', 'preach'], 'none e'),
  ...each(['addStorageCounter', 'forestFromHand'], 'none'),
  hatchFromGraveyard: 'ownGraveyardCreature e',
  returnEnchantmentFromGYToHand: 'ownGraveyardEnchantment e',
  robGrave: 'graveyardArtifact e',
  eatTheDead: 'graveyardCreature ae',
  exileGraveyard: 'playerWithGraveyard s',
  stealLegend: 'opponentsLegend e',
  bleachPlains: 'plains e',
  runesword: 'attacker mn',
  recolorHost: 'none',
  forbidRegeneration: 'none bno',
  riddle: 'player e',
  holdUp: 'opponentsArtifact e',
  counterLandDestruction: 'landBreaker s',
  overTheEdge: 'player e',
  gauntletsSwap: 'swappable e',
  ...each(['vaultStore', 'vaultOpen', 'pandorasBox'], 'none e'),
  ...each(['nameAndDiscard', 'sylex', 'northStar'], 'none'),
  reflectSpell: 'reflectable s',
  swordOfTheAges: 'any abnse',
  wandOfIth: 'playerWithHand',
  swapBlockers: 'swapBlocker n',
  ...each(['drawCardSacArt', 'gainLifeSacrificedToughness', 'exchangeLifeTotals', 'shuffleGYIntoLibrary', 'extraTurn'], 'none'),
  ...each([
    'addMana', 'addManaHalf', 'addManaAny', 'addMana3Any', 'addManaReflected', 'addMana3Red', 'addManaWithSelfDamage', 'addBBySacrificedCmc', 'rasputinAddMana', 'sacrificeForMana',
    'paidMana', 'batteryMana',
  ], 'none'),
};

/** What a card script asks for, as the tables say it: the kind of target, then the moments. */
function scriptUse({ aim, steps = [], castOnly } = {}) {
  const has = op => steps.some(s => s.op === op);
  // Shroud answers a spell. Tapping is for the opponent's upkeep and attack, and for before your own.
  const shrouds = steps.some(s => s.op === 'grantKeyword' && s.keyword === KEYWORDS.SHROUD.id);
  // The white cards of Tempest that answer a fight or a spell.
  const moments = castOnly === 'ownEndStep' ? 't' : has('doom') ? 'ab' : has('flipForBlockers') ? 'b' : has('cantBlockSource') ? 'a' : has('noRegeneration') ? 'bs' : has('madden') ? 'u' : has('turnAround') || has('turnAway') ? 's' : has('swapSides') ? 'a' : has('becomeLandType') ? 'u' : has('recolor') ? 'b' : ['protect', 'guard', 'mute'].some(has) || (has('thenAim') && !has('loseKeyword')) ? 'abns' : has('strikeInstead') || has('outOfTheFight') ? 'bn' : has('passDamage') ? 'bns' : has('preventCombat') ? 'b' : has('counterUnless') || has('sleep') ? 's' : steps.some(s => s.op === 'upTo' && s.does === 'protect') ? 'bns' : has('stopFighting') ? 'bn' : has('withdraw') ? 'bn' : has('blockMore') ? 'a' : ['damage', 'destroy', 'gainLife', 'bounce', 'toLibraryTop', 'sacrifice', 'ransom'].some(has) ? 'abnse' : has('prevent') || has('regenerate') ? 'bns' : has('pump') ? 'bn'
    : has('cantAttack') || has('mustAttack') ? 'u' : shrouds ? 'abns' : has('grantKeyword') ? 'abn' : has('tap') || has('tapOrUntap') ? 'uab' : 'e';
  return `${aim ?? 'none'} ${moments}`;
}
/** `thing` is the card or ability that has the effect. Only a script needs it. */
const useOf = (uses, effect, thing) => (effect === 'script' ? scriptUse(thing) : uses[effect] ?? 'none');
const kindOf = (uses, effect, thing) => useOf(uses, effect, thing).split(' ')[0];
const momentsOf = (uses, effect, thing) => useOf(uses, effect, thing).split(' ')[1] ?? '';
/** Does this effect take what is on the stack, whatever else shares its card? */
export const aimsAtStack = (effect, ability, thing) => STACK_KINDS.has(kindOf(ability ? ABILITIES : SPELLS, effect, thing));

// Blessing and its like: the ability is the Aura's, and it works on what the Aura enchants.
const HOST_ABILITIES = new Set(['pumpHost', 'pumpHostPP', 'pumpHostPower', 'pumpHostToughness', 'regenerateHost', 'untapHost', 'untapHostHurt', 'recolorHost', 'pumpHostBy']);

// -- When it does something ------------------------------------------------------

/** Could this source's damage be what this shield is for? */
export const shieldsAgainst = (card, source, state) => (card.damageShieldKeyword ? isCre(source) && hasKw(source, card.damageShieldKeyword, state) : !card.damageShieldColors && !card.damageShieldTypes)
  || Boolean(card.damageShieldColors?.some(color => hasColor(source, color)))
  || Boolean(card.damageShieldTypes?.includes('artifact') && isArt(source))
  || Boolean(card.damageShieldTypes?.includes('land') && isLand(source))
  || Boolean(card.damageShieldTypes?.includes('colorless') && isColorless(source));
const sources = (card, s) => [...s.o.bf, ...s.stack.filter(i => i.caster === 'o').map(i => i.card)].filter(c => shieldsAgainst(card, c, s));

const theyAttack = s => s.active === 'o' && fighting(s);
const beforeTheyAttack = s => s.active === 'o'
  && PHASE_SEQUENCE.indexOf(s.phase) < PHASE_SEQUENCE.indexOf(PHASE.COMBAT_ATTACKERS);
const attackingMe = (s, where) => theyAttack(s) && s.o.bf.some(c => attacks(c, s) && where(c));

/** Everything a player has staked in this duel: the card from before it, and what was added since. */
export const stakeOf = (s, w) => (w === 'p' ? [s.anteP, ...s.anteExtraP] : [s.anteO, ...s.anteExtraO]).filter(Boolean);

/** Effects that would do nothing, or aren't allowed, unless this holds. They aren't offered then. */
const ONLY_IF = {
  fog: (_, s) => fighting(s),
  ignoreCurse: (card, s) => { const host = hostOf(card, s); return Boolean(host && isMine(host) && !host.ignoredCurses?.includes(card.iid)); },
  massResurrection: (_, s) => s.p.gy.some(isCre),
  loseOwnCounter: card => Object.values(card.counters ?? {}).some(n => n > 0),
  trampleSelf: (card, s) => !hasKw(card, KEYWORDS.TRAMPLE.id, s),
  riseVillage: card => !isCre(card),
  timeBomb: card => card.counters?.TIME > 0,
  returnTwo: (card, s) => TARGETS.ownedOther(s, card).length > 1,
  swapPowers: (card, s) => both(s).filter(c => inCombat(s, c) && canBeTarget(c, card, s)).length > 1,
  pumpAttackersEOT: (_, s) => fighting(s),
  pumpAttackersPower2EOT: (_, s) => fighting(s),
  damageAttackers1: (_, s) => fighting(s),
  pumpBlockersToughness3EOT: (_, s) => fighting(s) && Object.keys(s.blockers).length > 0,
  preventDamageFromAttackingNonFlying: (_, s) => attackingMe(s, c => !flies(c, s)),
  preventDamageFromFlying: (_, s) => attackingMe(s, c => flies(c, s)),
  chooseDamageShieldSource: (card, s) => sources(card, s).length > 0,
  chooseDamageShieldSourceForTarget: (card, s) => sources(card, s).length > 0,
  novaPentacleRedirect: (card, s) => sources(card, s).length > 0 && both(s).some(isCre),
  // Cast only before attackers are declared, on the opponent's turn.
  sirensCall: (_, s) => beforeTheyAttack(s) && s.o.bf.some(c => isCre(c) && !c.summoningSick),
  untapAllOwnLands: (_, s) => s.active === 'o' && PHASE_SEQUENCE.indexOf(s.phase) > PHASE_SEQUENCE.indexOf(PHASE.UPKEEP)
    && s.p.bf.some(c => isLand(c) && c.tapped),
  reversePolarityGain: (_, s) => (s.turnState.damageBySourceType?.p?.artifact ?? 0) > 0,
  gainAndDealDamageThisTurn: (_, s) => (s.turnState.damageTakenThisTurn?.p ?? 0) > 0,
  // An extra turn takes the place of the player's next one if it is earned on the opponent's.
  extraTurn: (_, s) => s.active === 'p',
  forceAttack: (_, s) => beforeTheyAttack(s),
  fightTargets: (_, s) => s.o.bf.some(isCre),
  desertPing: (_, s) => s.phase === PHASE.COMBAT_END,
  // Mishra's Factory: a creature in time to attack or block, and later a bonus where it matters. Never both at once,
  // because only one of the two needs a target.
  animateLand: (card, s) => !isCre(card) && !s.stack.length
    && PHASE_SEQUENCE.indexOf(s.phase) <= PHASE_SEQUENCE.indexOf(PHASE.COMBAT_AFTER_ATTACKERS),
  pumpAssemblyWorker: (_, s) => s.stack.length > 0 || s.phase === PHASE.COMBAT_AFTER_BLOCKERS,
  jadeStatue: (card, s) => !isCre(card) && s.phase.startsWith('COMBAT'),
  discardRandomCreature: (_, s) => s.o.hand.length > 0,
  drainPower: (_, s) => s.o.bf.some(c => isLand(c) && !c.tapped),
  tapAllBlueCreatures: (_, s) => both(s).some(c => isCre(c) && hasColor(c, 'U') && !c.tapped),
  transmute: (_, s) => s.p.bf.some(isArt),
  marufCharge: (_, s) => s.p.binderIds?.length > 0,
  shuffleGYIntoLibrary: (_, s) => s.p.gy.length > 0,
  gainFlying: (card, s) => !flies(card, s),
  flySelf: (card, s) => !flies(card, s),
  takeTheBlow: (card, s) => sources(card, s).length > 0,
  // Once for each time that it is dealt damage.
  spite: (card, s) => !spiteOf(s, card.iid) && !s.stack.some(i => i.isAbility && i.card.iid === card.iid),
  regenerateSelf: card => !card.regenerating,
  setOwnPT: (card, s) => getPow(card, s) !== card.activated.power || getTou(card, s) !== card.activated.toughness,
  gainFirstStrikeEOT: (card, s) => !hasKw(card, KEYWORDS.FIRST_STRIKE.id, s),
  wallOfWonderPump: (card, s) => getTou(card, s) > 4,
  swapWhiteRed: (_, s) => !s.p.swapsWhiteAndRed,
  rampageAttackers: (_, s) => fighting(s),
  antimana: (card, s) => s.p.bf.some(c => c.tapped && Object.keys(card.manaFor).some(type => isLandOf(c, type))),
  totalRecall: (_, s) => s.p.gy.length + s.o.gy.length > 0,
  transform: card => Boolean(card.back && !card.ownCard),
  // DuelCore counts the creature itself as the target, so a ward against its own kind stops it.
  regenerate: (card, s) => !card.regenerating && !isProtectedFromSource(card, card, s),
  scavengingGhoulRegen: card => !card.regenerating,
  matrixRegen: card => !card.regenerating,
  grantWalkSelfDamage2: (_, s) => s.p.life > 2,
  removeDoomCounter: card => card.counters?.DOOM > 0,
  deepWater: (_, s) => !s.p.deepWater,
  callFromTheGrave: (_, s) => [...s.p.gy, ...s.o.gy].some(isCre),
  darkpactExchange: (_, s) => s.p.lib.length > 0 && stakeOf(s, 'p').length > 0,
  // Both ante on their own, and only when it gains them life.
  rebirthAnte: (_, s) => ['p', 'o'].some(w => s[w].life < 20 && s[w].lib.length > 0),
  tempestEfreetExchange: (_, s) => s.o.life > 10 || s.o.hand.length > 0,
  destroyAllOfType: (card, s) => both(s).some(c => isOfType(c, card.destroysType)),
  removeEnchantments: (_, s) => s.p.bf.some(isEnch) || both(s).some(c => (isMine(c) || attacks(c, s)) && c.enchantments?.length),
  forestFromHand: (_, s) => s.p.hand.some(c => isLandOf(c, 'Forest') && c.subtype.includes('Basic')),
  goblinFromHand: (_, s) => s.p.hand.some(c => isPerm(c) && isOfType(c, 'Goblin')),
  creatureFromHand: (_, s) => s.p.hand.some(isCre),
  pumpOtherOrcs: (card, s) => both(s).some(c => isCre(c) && isOfType(c, 'Orc') && c.iid !== card.iid),
  eatTheDead: card => card.tapped,
  preach: (card, s) => creatures(s, card, c => !isMine(c)).length > 0,
  werewolfClaw: (card, s) => getPow(card, s) > 0,
  forbidRegeneration: card => !isMine(card) && !card.cantRegenerateThisTurn,
  backdraft: (_, s) => Boolean(s.turnState.sorceries?.some(x => x.who === 'o' && x.damage > 1)),
  martyrdom: (_, s) => both(s).some(isCre),
  orcishCatapult: (_, s) => both(s).some(isCre),
  stitchTogether: (_, s) => s.p.gy.some(isCre),
  // It would die at once.
  payLifeToEnter: (card, s) => mostToEnter(s, card, 'p') > 0,
  fellForests: (card, s) => mostToEnter(s, card, 'p') > 0,
  nameAndDiscard: (_, s) => s.o.hand.length > 0,
  overTheEdge: (_, s) => s.p.hand.some(isLand),
  vaultStore: (_, s) => s.p.lib.length > 0,
  command: (_, s) => s.o.hand.length > 0,
  maskCreature: (_, s) => s.active === 'p' && SORCERY_SPEED_PHASES.includes(s.phase) && !s.stack.length && s.p.hand.some(isCre),
  vaultOpen: card => card.vaultIids?.length > 0,
  northStar: (_, s) => !s.p.northStar,
};

/** Effects that only undo harm. In reply to something, they are worth a stop only when it would hurt. */
const PROTECTS = new Set([
  'preventDamage1Any', 'preventDamage1AnyReturnEnd', 'preventDamage1Creature', 'preventDamage2Creature', 'preventDamage2ArtifactCreature',
  'preventDamage2Self', 'regenerateTarget', 'preventAllDamageToTarget', 'pumpToughnessByTargetCMC', 'guardianAngel', 'alabasterPotionChoice',
  'chooseDamageShieldSource', 'chooseDamageShieldSourceForTarget', 'takeTheBlow', 'spite', 'novaPentacleRedirect', 'addCreatureDamageShieldSelf',
  'rasputinPreventDamage1Self', 'preventDamage1Self', 'safeHavenExile', 'bouncePermanentControlled', 'preventLandDestructionOnce', 'tawnosCoffinExile',
  'pumpAssemblyWorker', 'gainLife3', 'healingPotion', 'pumpSmallCreature', 'naturalDefenses', 'wardGoblin', 'grantProtection', 'hardenGreen', 'hardenSelf', 'hardenAll', 'preventDamageX', 'reflectDamage', 'regenerateBlack', 'regenerateRed', 'recolorSelf', 'loreBoost', 'hardenAtACost', 'setOwnPT', 'gainThreeLife', 'rod',
]);
const SWEEPERS = new Set([
  'earthquake', 'hurricane', 'inferno6', 'pestilence', 'volcanicEruption', 'wrathAll', 'destroyAllLands', 'armageddonDisk',
  'destroyPlains', 'destroyIslands', 'destroyForests', 'destroyAllBlack', 'debuffNonwhiteEOT', 'destroyAllOfType', 'cleansing', 'hellfire', 'greatFlood', 'destroyEverything', 'returnEverything', 'resonance', 'sift', 'afterlife', 'massUnsummon', 'deathshriek', 'satansReward', 'vileIncantation', 'shockWave', 'tempest', 'spontaneousCombustion', 'tribute', 'landfall',
]);
const threatens = (item, s) => SWEEPERS.has(item.card.effect) || (item.targets ?? []).some(t => t === 'p' || s.p.bf.some(c => c.iid === t));

/** Hypnotic Specter: an instant is better cast than discarded. */
const costsACard = ({ card, trigger }) => trigger.eventPayload?.who === 'p'
  && card.triggeredAbilities?.find(a => a.id === trigger.triggerId)?.effect.type === 'discardAtRandom';

/**
 * Guardian Angel's {1} abilities that could save the player, or a creature of theirs, right now.
 * Nothing on the table stands for them, so the flow asks instead of offering them to click.
 */
export function angelsOnCall(s) {
  const now = momentOf(s);
  const top = s.stack[s.stack.length - 1];
  return (s.p.tempAbilities ?? []).filter(({ targetPlayer, targetIid }) => {
    const creature = s.p.bf.find(c => c.iid === targetIid);
    if (targetPlayer !== 'p' && !creature) return false;
    if (now === 's') return SWEEPERS.has(top.card.effect) || Boolean(top.targets?.includes(targetPlayer ?? targetIid));
    if (now === 'b') return targetPlayer === 'p' || blocks(creature, s);
    return now === 'n' && Boolean(creature) && attacks(creature, s);
  });
}

/** Which of the moments above is it? */
export function momentOf(s) {
  const top = s.stack[s.stack.length - 1];
  if (top) return top.caster === 'p' ? 'o' : 's';
  const mine = s.active === 'p';
  switch (s.phase) {
    case PHASE.UPKEEP: return mine ? 'y' : 'u';
    case PHASE.COMBAT_BEGIN: return mine ? 'c' : null;
    case PHASE.COMBAT_AFTER_ATTACKERS: return mine ? 'm' : 'a';
    case PHASE.COMBAT_AFTER_BLOCKERS: return mine ? 'n' : 'b';
    // Between first strike damage and the rest, what could be used after blocks still can.
    case PHASE.COMBAT_DAMAGE: return s.turnState.betweenStrikes ? (mine ? 'n' : 'b') : null;
    case PHASE.COMBAT_END: return mine ? null : 'd';
    case PHASE.END: return mine ? 't' : 'e';
    default: return null;
  }
}

/** Is this moment worth stopping the player for, to use this? */
export function worthStopping({ card, effect, moments }, s) {
  const now = momentOf(s);
  if (!now || !moments.includes(now)) return false;
  const top = s.stack[s.stack.length - 1];
  // Triggers come by all the time. Only one that is about to hurt is worth a stop, and none of your own.
  if (top?.trigger && (now === 'o' || !(threatens(top, s) || costsACard(top)))) return false;
  if (now === 's' && PROTECTS.has(effect) && !threatens(top, s)) return false;
  if (effect === 'chooseDamageShieldSource' || effect === 'novaPentacleRedirect') {
    return now === 's' ? shieldsAgainst(card, top.card, s) : attackingMe(s, c => shieldsAgainst(card, c, s));
  }
  // With the damage of a spell on its way.
  if (effect === 'energyBoost' && now === 'o') return !top.isAbility && hasColor(top.card, 'R') && (isInst(top.card) || isSort(top.card));
  if (effect === 'walkOfTapped') return attacks(card, s) && walksFor(card, s).some(c => WALK_KINDS.some(([kw, type]) => isLandOf(c, type) && s.o.bf.some(l => isLandOf(l, type)) && !hasKw(card, kw, s)));
  // Only when somebody is in a fight.
  if (effect === 'takeTheBlow' && now !== 's') return s.p.bf.some(c => c.iid !== card.iid && inCombat(s, c));
  if (effect === 'loreBoost' && now !== 's') return both(s).some(c => inCombat(s, c));
  if (effect === 'doubleLifeGain') return attacks(card, s) && !isBlocked(card, s);
  if (effect === 'spite' && now !== 's') return inCombat(s, card);
  // Nothing that came in this turn, or is tapped, can join the attack.
  if (now === 'c') return !card.tapped && !card.summoningSick;
  // Clergy of the Holy Nimbus: only while something is about to kill it.
  if (effect === 'forbidRegeneration') return now === 'o' ? SWEEPERS.has(top.card.effect) || Boolean(top.targets?.includes(card.iid)) : attacks(card, s) || blocks(card, s);
  if (effect === 'exchangeLifeTotals') return s.o.life > s.p.life;
  return true;
}

// -- What the flow asks for -------------------------------------------------------

/** The names of cards that can't be played here. Ante cards may only be in a deck that is played for ante. */
export function unsupportedCards(cards, ante = false) {
  const aimless = thing => thing?.effect === 'script' && !(kindOf({}, 'script', thing) in TARGETS);
  return [...new Set(cards.filter(card => {
    if (card.anteOnly && !ante) return true;
    if (card.activated && !(card.activated.effect in ABILITIES)) return true;
    if (card.activatedAbilities?.some(a => !(a.effect in ABILITIES))) return true;
    if (card.additionalCost && !(card.additionalCost.type in EXTRA_COSTS)) return true;
    if ([card, card.activated, ...(card.activatedAbilities ?? [])].some(aimless)) return true;
    return !isLand(card) && card.effect != null && !(card.effect in SPELLS);
  }).map(card => card.name))];
}

/** What a spell may ask for besides mana, as what the player can pay it with. */
export const EXTRA_COSTS = { sacrificeCreature: s => s.p.bf.filter(isCre), sacrificeLand: s => s.p.bf.filter(isLand), sacrificeArtifact: s => s.p.bf.filter(isArt), exileCreature: s => s.p.gy.filter(isCre),
  discardRandom: s => s.p.hand.slice(1), // Not the spell itself.
  payLifeX: s => (s.p.life > 1 ? [s.p.life] : []),
  discardCreaturesX: s => s.p.hand.filter(isCre),
  discardLandsX: s => s.p.hand.filter(isLand),
  discardCardsX: s => s.p.hand.slice(1) };

/** Spells that exile two things. */
export const TWO_TARGETS = new Set(['ashesToAshes', 'exileTwoArtifacts', 'semaphore', 'fusion']);

/** Word of Command: what a spell of the opponent's could be aimed at, seen from their side. */
export const commandTargets = (card, state) => {
  const other = { p: 'o', o: 'p' };
  const side = (w, bf = state[w].bf) => ({ ...state[w], bf: bf.map(c => ({ ...c, controller: other[c.controller] })) });
  const seen = { ...state, active: other[state.active], p: side('o'), o: side('p'), stack: state.stack.map(i => ({ ...i, caster: other[i.caster] })) };
  return spellTargets({ ...card, controller: 'p' }, seen)?.map(id => other[id] ?? id) ?? null;
};
/** What this spell can be aimed at: null if it needs no target, empty if it has none and can't be cast. */
export function spellTargets(card, state) {
  if (card.castRestriction === 'beforeCombatDamage'
    && PHASE_SEQUENCE.indexOf(state.phase) >= PHASE_SEQUENCE.indexOf(PHASE.COMBAT_DAMAGE)) return [];
  if (!castableNow(card, state, 'p')) return [];
  if (ONLY_IF[card.effect] && !ONLY_IF[card.effect](card, state)) return [];
  if (card.additionalCost && !EXTRA_COSTS[card.additionalCost.type](state).length) return [];
  const targets = TARGETS[kindOf(SPELLS, card.effect, card)](state, card);
  // Cannibalize: "two target creatures controlled by the same player".
  if (card.samePlayer) return targets.filter(iid => targets.some(id => id !== iid && getBF(state, id).controller === getBF(state, iid).controller));
  return targets?.length < fewestTargets(card) ? [] : targets;
}

/** How many different targets this spell needs. Plasma Balls does with one. */
const fewestTargets = card => (TWO_TARGETS.has(card.effect) || card.exactTargets ? 2 : card.effect === 'burnEach' ? Math.min(...(card.ways ?? [{}]).map(w => burnsOf(card, 1, w.kick).length)) : 0);

// Rapid Flight: a creature flies in time to block, or once it attacks.
const QUICK_MOMENTS = 'am';
/** The moments worth a stop for this spell. */
export const spellMoments = card => momentsOf(SPELLS, card.effect, card) ||(isQuick(card) && !isInst(card) ? QUICK_MOMENTS : '');

/** The most X is good for, if the board limits it. The engine picks every target after the first by itself. */
export function mostXOf(card, state) {
  if (['winterBlastTapX', 'tapXCreatures'].includes(card.effect)) {
    return TARGETS.opponentsUntappedCreature(state, card).length;
  }
  if (card.effect === 'volcanicEruption') {
    // It would take the player's own Mountains before the opponent's.
    const mountains = w => state[w].bf.filter(c => isLandOf(c, 'Mountain')).length;
    return mountains('p') ? 1 : mountains('o');
  }
  if (card.effect === 'stitchTogether') return state.p.gy.filter(isCre).length;
  if (card.effect === 'recallCards') return state.p.hand.length - 1;
  if (card.effect === 'resonance') return Math.max(1, ...both(state).filter(c => !c.isToken && !isLand(c)).map(c => c.cmc ?? 0));
  if (card.effect === 'parch') return both(state).filter(c => isLandOf(c, 'Island') && !c.parched).length;
  // All of them have to be of one type.
  if (card.effect === 'alterLand') return Math.max(0, ...BASIC_TYPES.map(type => spellTargets(card, state).filter(iid => isLandOf(getBF(state, iid), type)).length));
  if (card.additionalCost?.type in DISCARDS_FOR_X) return Math.min(spellTargets(card, state).length, EXTRA_COSTS[card.additionalCost.type](state).length);
  if (card.dividesX) return Infinity; // Rolling Thunder: one target can have all of it.
  // Abandon Hope: more than the opponent has in hand does nothing.
  if (card.additionalCost?.type === 'discardCardsX') return Math.min(state.p.hand.length - 1, Math.max(1, state.o.hand.length));
  if (card.moreTargets === 'X') return spellTargets(card, state).length;
  return Infinity;
}

/** Carrionette: "Activate only if this card is in your graveyard." */
export const usableInGraveyard = card => Boolean(card.activatedAbilities?.some(ab => ab.zone === 'gy'));

const COUNTER_COSTS = { scavengingGhoulRegen: 'CORPSE', matrixRegen: 'MATRIX' };

/** Can everything but the mana be paid? */
function canPayRest(card, act, state) {
  if (act.cost.split(',').includes('T') && !canTap(card, state)) return false;
  const life = Number(act.cost.match(/payLife(\d)/)?.[1] ?? 0);
  if (state.p.life <= (life && numberOn(card, 0, life))) return false;
  if (/discardLastDrawn|discardRandom/.test(act.cost) && !state.p.hand.length) return false;
  if (act.cost.includes('sacArt') && !state.p.bf.some(isArt)) return false;
  if (act.cost.includes('sacCre') && !state.p.bf.some(isCre)) return false;
  if (act.cost === 'counter' && !(card.counters?.[COUNTER_COSTS[act.effect] ?? 'P1P1'] > 0)) return false;
  if (act.cost === 'counter2' && !(card.counters?.CARRION >= 2)) return false;
  return true;
}

function isTimely(card, act, state) {
  const myTurn = state.active === 'p';
  if ((act.myTurnOnly || /only during your turn/i.test(card.text ?? '')) && !myTurn) return false;
  if (!isTimeFor(act, state, 'p', card)) return false;
  if (act.myUpkeepOnly && !(myTurn && state.phase === PHASE.UPKEEP)) return false;
  if (act.blockersStepOnly && state.phase !== PHASE.COMBAT_AFTER_BLOCKERS) return false;
  if (act.anyUpkeepOnly && state.phase !== PHASE.UPKEEP) return false;
  if (act.handSize !== undefined && state.p.hand.length !== act.handSize) return false;
  if (act.notNew && card.summoningSick) return false;
  return !isUsedUp(card, act, state);
}

/**
 * What could be sacrificed or exiled to pay for this, or null if it costs nothing of the kind. What it is aimed at
 * only if nothing else will do. `use` is one of the abilitiesOf the card.
 */
export function sacrificesFor(card, state, target, use) {
  if (use.price === 'untappedBasic') return walksFor(card, state);
  // Land's Edge does nothing with a nonland card.
  if (use.price === 'cardFromHand') return payersFor(card, use, state, 'p').filter(isLand);
  // That isn't a choice.
  if (use.price === 'randomCard' || use.price === 'wholeHand') return null;
  if (use.price) return payersFor(card, use, state, 'p').sort((a, b) => Boolean(b.tapped) - Boolean(a.tapped));
  if (use.abilityId && use.abilityId !== 'second') return null;
  const kind = /sac(Art|Cre)/.exec((use.abilityId ? card.secondAbility : card.activated)?.cost ?? '')?.[1];
  if (!kind) return null;
  const able = state.p.bf.filter(kind === 'Art' ? isArt : isCre);
  const others = able.filter(c => c.iid !== target);
  return (others.length ? others : able).sort((a, b) => (a.iid === card.iid) - (b.iid === card.iid));
}

const WALK_KINDS = [['PLAINSWALK', 'Plains'], ['ISLANDWALK', 'Island'], ['SWAMPWALK', 'Swamp'], ['MOUNTAINWALK', 'Mountain'], ['FORESTWALK', 'Forest']];
/** The lands that Keldon Walker can tap: one of each kind, since the others would do the same. */
const walksFor = (card, state) => payersFor(card, { price: 'untappedBasic' }, state, 'p').filter((c, i, all) => all.findIndex(x => x.name === c.name && x.landTypeOverride === c.landTypeOverride) === i);

/** What to call an ability where the player has to choose between several. */
function labelOf(card, act) {
  // An Aura or a lord may have given these two, so the card's own text doesn't have them.
  const given = { regenerate: `${act.cost}: Regenerate this creature`, matrixRegen: 'Remove a matrix counter: Regenerate this creature' }[act.effect];
  // Fusion: the text of the creature that brought the ability.
  const { own, other } = card.fusedWith ?? {};
  const { text } = own ? [own, other].find(c => c.activated?.effect === act.effect && c.activated.cost === act.cost) ?? card : card;
  return (act.description ?? given ?? text?.split('\n').find(line => line.includes(': ')) ?? card.name).replace(/[{}]/g, '');
}

/** The main ability of this permanent, or null if it can't be used now. */
function mainAbility(card, state) {
  const act = card.activated;
  if (!act) return null;
  const mana = isManaAbility(card);
  if (mana && !isCostlyMana(card)) return null;
  if (!canPayRest(card, act, state) || !isTimely(card, act, state)) return null;
  if (ONLY_IF[act.effect] && !ONLY_IF[act.effect](card, state)) return null;
  if (act.beforeCombatDamageOnly && PHASE_SEQUENCE.indexOf(state.phase) >= PHASE_SEQUENCE.indexOf(PHASE.COMBAT_DAMAGE)) return null;
  if (HOST_ABILITIES.has(act.effect)) {
    const host = hostOf(card, state);
    if (!host || (act.effect === 'regenerateHost' && host.regenerating) || (/^untapHost/.test(act.effect) && !host.tapped)) return null;
  }
  const mostX = {
    // Clockwork Beast can't be wound past the counters it came with.
    rewindSelf: () => card.etbCounters.P1P0 - (card.counters?.P1P0 ?? 0),
    aladdinsLampCharge: () => state.p.lib.length,
    preventDamageX: () => Infinity,
    untapXLands: () => state.p.bf.filter(isLand).length,
    bansheeDrain: () => Infinity,
    tapRandomCreatures: () => creatures(state, card).length,
    nameAndDiscard: () => state.o.hand.length,
  }[act.effect]?.() ?? (act.effect === 'script' && /X/.test(act.cost) ? Infinity : null); // Chimeric Staff
  return {
    effect: act.effect, cost: abilityMana(act.cost), self: act.effect === 'regenerate', mana, mostX, xMana: act.xMana,
    // Your upkeep is the only chance for these.
    moments: momentsOf(ABILITIES, act.effect, act) + (act.myUpkeepOnly ? 'y' : ''),
    label: labelOf(card, act),
    ...(act.steps && { steps: act.steps, aim: act.aim }),
  };
}

/** What Zombie Master gives to a Zombie that has another ability of its own. */
function givenAbility(card, state) {
  const given = card.lordAbilityGiven;
  const ability = given && mainAbility({ ...card, activated: given }, state);
  return ability ? { ...ability, abilityId: given.id } : null;
}

/** One of several abilities a card has besides its main one, or null if it can't be used now. */
function sideAbility(card, ab, state, sorcerySpeed) {
  const ability = {
    abilityId: ab.id, effect: ab.effect, self: false, mana: ['rasputinAddMana', 'batteryMana', 'twoMana', 'makeMana'].includes(ab.effect), mostX: null, ...(ab.makes && { makes: ab.makes }),
    moments: momentsOf(ABILITIES, ab.effect, ab) + (ab.myUpkeepOnly ? 'y' : ''),
    ...(ab.steps && { steps: ab.steps, aim: ab.aim }),
    cost: ab.mana ?? (typeof ab.cost === 'string' ? '' : String(ab.cost?.generic ?? '')),
    label: ab.description ?? (ab.walkName ? `Gain ${ab.walkName} and take 2 damage` : '+1/+0 until end of turn'),
  };
  if (ab.effect === 'payToUntapSelf') {
    // Basalt Monolith. Worth offering on your own turn, or with the mana left at the end of the opponent's.
    return card.tapped && (sorcerySpeed || state.phase === PHASE.END) ? { ...ability, self: true } : null;
  }
  if (ab.effect === 'voodooDollPing') {
    const pins = card.counters?.PIN ?? 0;
    return pins > 0 && !card.tapped ? { ...ability, cost: String(pins * 2) } : null;
  }
  // Carrionette only works in the graveyard. Shard Phoenix has one ability for there and one for the battlefield.
  if ((ab.zone === 'gy') === Boolean(getBF(state, card.iid))) return null;
  if (ab.perCounter) ability.cost = abilityManaWith(ab, null, state, { card }); // Skeleton Scavengers
  if (ab.sorceryOnly && !sorcerySpeed) return null;
  if (ab.life && state.p.life <= ab.life) return null;
  if (Object.entries(ab.needs ?? {}).some(([kind, n]) => !(card.counters?.[kind] >= n))) return null;
  if (ab.price) {
    const payers = payersFor(card, ab, state, 'p');
    if (payers.length < ({ twoCreatures: 2, untappedCreatures: 2, wholeHand: 0 }[ab.price] ?? 1)) return null;
    ability.price = ab.price;
    // Vile Incantation costs more with a tougher creature. What counts here is the cheapest one.
    if (ab.xIsToughness) {
      ability.costWith = Object.fromEntries(payers.map(c => [c.iid, abilityManaWith(ab, c, state)]));
      ability.cost = abilityManaWith(ab, payers.reduce((a, b) => (getTou(b, state) < getTou(a, state) ? b : a)), state);
    }
  }
  if ((ab.cost?.tap || ab.effect === 'safeHavenExile') && !canTap(card, state)) return null;
  if (ab.cost?.untap && !card.tapped) return null; // Discovered Country
  if (ab.cost === 'counter' && !(card.counters?.DREAM > 0)) return null;
  if (!isTimely(card, ab, state)) return null;
  // A mana battery gives one mana even when it is empty.
  if (ab.makes?.perCounter && !(card.counters?.[ab.makes.perCounter] > 0)) return null;
  if (ab.removes && ab.effect !== 'batteryMana' && !(card.counters?.[ab.removes] >= (ab.removeCount ?? 1))) return null;
  if (ONLY_IF[ab.effect] && !ONLY_IF[ab.effect](card, state)) return null;
  return ability;
}

/**
 * This permanent's abilities that the player could use now and had the mana:
 * { effect, cost, targets, self, mana, moments }, and mostX if its cost has an X (with xMana, if that X is all of one color). Mana abilities are left
 * out unless they cost the player something, because paying for a spell taps those by itself.
 */
export function abilitiesOf(card, state, sorcerySpeed) {
  // Blood Moon and the like take a land's own abilities away.
  if (card.abilitiesLost || isHushed(card)) return [];
  // What Forbidden Lore lends to it stays.
  if (card.landTypeOverride) card = { ...card, activatedAbilities: undefined, ...(!card.activated?.fromLord && { activated: undefined }) };
  const open = ab => (isMine(card) ? !ab?.foesOnly : ab?.anyPlayer || ab?.hostControllerOnly);
  // Fusion: the creature that was melded into this one has an ability of its own.
  const second = isMine(card) && card.secondAbility && mainAbility({ ...card, activated: card.secondAbility }, state);
  return [open(card.activated) && mainAbility(card, state), second && { ...second, abilityId: 'second' }, isMine(card) && givenAbility(card, state),
    ...(card.activatedAbilities ?? []).filter(open).map(ab => sideAbility(card, ab, state, sorcerySpeed))]
    .filter(ability => ability && ability.mostX !== 0)
    .map(ability => ({ ...ability, targets: TARGETS[kindOf(ABILITIES, ability.effect, ability)](state, card) }))
    .filter(({ targets }) => targets?.length !== 0)
    .map(ability => {
      // Plaguebearer: what it costs depends on the target.
      const ab = card.activatedAbilities?.find(a => a.id === ability.abilityId);
      return ab?.twicePerValue ? { ...ability, costAt: Object.fromEntries(ability.targets.map(iid => [iid, abilityManaWith(ab, null, state, { target: getBF(state, iid) })])) } : ability;
    });
}
