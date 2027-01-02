// src/engine/core/scripts.js
// Runs a card script: the steps that a spell, ability or trigger has in its card's data (docs/SYSTEMS.md S36).
// Part of DuelCore: see docs/DUELCORE_SPLIT_PLAN.md. Code outside src/engine imports from DuelCore.js.

import { everyone, hasColor, hasKw, isArt, isCre, isEnch, isInst, isLand, isLandOf, isLegendary, isOfType, isSort } from './cardTypes.js';
import { COLOR_WORDS, becomeCreature, resolveEff, shuffle, altered,applyPermanentCopy, askLater, buffed, burn, canBeTarget, changedForGood, counterSpell, createToken, destroyIfAble, fizzles, flipFor, foeOf, gainsLife, hostsFor, outOfCombat, pickRandom, printedOf } from '../DuelCore.js';
import { blocksOf, isBlocked } from './combat.js';
import { askFromHand, without } from './effects.js';
import { askLibraryOrder } from './triggers.js';
import { UNTIL_END_OF_TURN, attachAura, destroyAura, outdone, revertControlGrant, addCounters,changeControl, checkControlGrants, checkDeath, checkLegendRule, discardCard, dlog, drawD, getBF, getPow, getTou, hurt, hurtCreature, hurtCreatures, isProtectedFromSource, loseLife, performDraws, recomputeTypeEffects, tapPermanent, zMove } from './state.js';

const isPlayer = id => id === 'p' || id === 'o';
/** What "reveal any number of ... cards" and "sacrifice any number of ..." allow: a color, or a kind of card. */
export const revealable = (state, who, of) => state[who].hand.filter(c => (of === 'artifact' ? isArt(c) : !isLand(c) && hasColor(c, of)));
export const givenUp = (state, who, of) => state[who].bf.filter(c => (of === 'creature' ? isCre(c) : of === 'thing' ? isArt(c) || isCre(c) || isLand(c) : isLand(c) && (c.subtype ?? '').includes(of)));
const KINDS = {
  creature: isCre, land: isLand, artifact: isArt, enchantment: isEnch, permanent: () => true,
  artifactCreature: c => isCre(c) && isArt(c), noncreatureArtifact: c => isArt(c) && !isCre(c),
  flyer: (c, state) => isCre(c) && hasKw(c, 'FLYING', state),
  grounded: (c, state) => isCre(c) && !hasKw(c, 'FLYING', state),
  legend: c => isCre(c) && isLegendary(c),
  nonblack: c => isCre(c) && !hasColor(c, 'B'),
  tappedCreature: c => isCre(c) && c.tapped,
  blocker: c => isCre(c) && c.blocking != null,
  blockedCreature: (c, state) => isCre(c) && c.attacking && isBlocked(state, c.iid),
  // "Artifact, creature, or land"
  thing: c => isArt(c) || isCre(c) || isLand(c),
  ownThing: (c, _, card) => (isArt(c) || isCre(c) || isLand(c)) && c.controller === card.controller,
  ownPermanent: (c, _, card) => c.controller === card.controller, // Rescue, Donate
  attacker: c => isCre(c) && c.attacking,
  itsBlocker: (c, state, card) => isCre(c) && blocksOf(state, c.iid).includes(card.iid),
  // SIMPLIFICATION: damage that a regeneration has removed doesn't count.
  hurtCreature: c => isCre(c) && c.damage > 0,
  nonbasicLand: c => isLand(c) && !c.subtype?.includes('Basic'),
  shadowed: (c, state) => isCre(c) && hasKw(c, 'SHADOW', state),
  shadowAttacker: (c, state) => isCre(c) && c.attacking && hasKw(c, 'SHADOW', state),
  firstStriker: (c, state) => isCre(c) && hasKw(c, 'FIRST_STRIKE', state),
  trampler: (c, state) => isCre(c) && hasKw(c, 'TRAMPLE', state),
  ownCreature: (c, _, card) => isCre(c) && c.controller === card.controller,
  ownAttacker: (c, _, card) => isCre(c) && c.attacking && c.controller === card.controller, // Reconnaissance
  reflection: c => isOfType(c, 'Reflection'), // Spirit Mirror
  // "target enchantment that player controls"
  foesEnchantment: (c, _, card) => isEnch(c) && c.controller !== card.controller,
  artifactOrCreature: c => isArt(c) || isCre(c), // Legerdemain
  nontokenCreature: c => isCre(c) && !c.isToken, // Mask of the Mimic
  // "power less than or equal to the number of treasure counters on this enchantment"
  allured: (c, state, card) => isCre(c) && getPow(c, state) <= (card.counters?.TREASURE ?? 0),
  bountied: c => isCre(c) && c.counters?.BOUNTY > 0, // Bounty Hunter
  accompanied: (c, state) => isCre(c) && state[c.controller].bf.some(x => isCre(x) && x.iid !== c.iid), // Cannibalize
  fighter: c => isCre(c) && (c.attacking || c.blocking != null), // Blood Frenzy
  foesCreature: (c, _, card) => isCre(c) && c.controller !== card.controller, // Mogg Assassin
  foesNonblack: (c, _, card) => isCre(c) && c.controller !== card.controller && !hasColor(c, 'B'), // Keeper of the Dead
  // Urza's block.
  wall: c => isCre(c) && isOfType(c, 'Wall'), // Goblin Masons
  inCombat: c => isCre(c) && (c.attacking || c.blocking != null), // Angelic Page
  groundedAttacker: (c, state) => isCre(c) && c.attacking && !hasKw(c, 'FLYING', state), // Pit Trap
  greenCreature: c => isCre(c) && hasColor(c, 'G'),
  whiteCreature: c => isCre(c) && hasColor(c, 'W'),
  artifactOrEnchantment: c => isArt(c) || isEnch(c),
  landOrNonblack: c => isLand(c) || (isCre(c) && !hasColor(c, 'B')), // Befoul
  nonartifactNonblack: c => isCre(c) && !isArt(c) && !hasColor(c, 'B'), // Expunge, Bone Shredder
  bigCreature: (c, state) => isCre(c) && getPow(c, state) >= 4, // Radiant's Judgment
  nontoken: c => !c.isToken, // Flicker
  flyingAttacker: (c, state) => isCre(c) && c.attacking && hasKw(c, 'FLYING', state), // Songstitcher
  smallCreature: (c, state) => isCre(c) && getPow(c, state) <= 2, // Swat
};
/** The permanent that an Aura is on, for an Aura that is kept with what it enchants. */
const wearerOf = (state, iid) => everyone(state).find(c => c.enchantments?.some(e => e.iid === iid));
/** The player of the event that set off a trigger: who cast, discarded, played a land or took damage, or whose turn it is. */
const playerOfEvent = event => event?.who ?? event?.casterId ?? event?.activePlayer ?? event?.controller;
/** The player that a step means. */
const playerOf = (who, { caster, tgt, event }) => ({ caster, opponent: caster && foeOf(caster), target: tgt, eventPlayer: playerOfEvent(event), victim: event?.targetController, deadController: event?.previousController, eventController: event?.controller }[who]);
/** The card that the event is about: what was dealt damage or died. */
const subjectOf = event => event?.targetId ?? event?.cardId;
/** The permanent that a step means with `to`. `host` is what an Aura enchants, and `attacker`, `blocker` and `subject` are those of the event. */
const permanentOf = (state, to, { card, tgt, event }) => (to === 'host' ? everyone(state).find(c => c.enchantments?.some(e => e.iid === card.iid))
  : getBF(state, to === 'self' ? card.iid : to === 'attacker' ? event.attackerId : to === 'blocker' ? event.blockerId : to === 'subject' ? subjectOf(event) : to === 'dealer' ? event.sourceId : tgt));
/**
 * A card goes from `zone` onto the battlefield under `who`'s control. An Aura needs something to enchant, and stays
 * where it is without it (CR 303.4g). Its controller chooses what it goes on.
 */
function arrive(state, iid, who, zone) {
  const card = state[who][zone].find(c => c.iid === iid);
  if (!card) return state;
  const aura = card.subtype?.includes('Aura');
  if (aura && !hostsFor(state, { ...card, controller: who }).length) return state;
  const ns = zMove(state, iid, who, who, 'bf');
  return aura ? askLater(ns, 'copyHost', { iid }) : ns;
}
/** All permanents that a step means with `{ each, whose?, keyword?, without?, color?, tapped?, nonbasic?, bare?, other? }`. `whose` is a player as for `who`. */
const groupOf = (state, { each, whose, keyword, without, color, tapped, nonbasic, bare, other, subtype }, { card, caster, tgt, event } = {}) => everyone(state).filter(c => KINDS[each](c, state)
  && (!subtype || (c.subtypeEff ?? c.subtype ?? '').includes(subtype)) // Corrupt: Swamps
  &&(!whose || c.controller === playerOf(whose, { caster, tgt, event })) && (!other || c.iid !== card.iid)
  && (!keyword || hasKw(c, keyword, state)) && (!without || !hasKw(c, without, state)) && (!color || hasColor(c, color))
  && (!tapped || c.tapped) && (!nonbasic || !c.subtype?.includes('Basic')) && (!bare || !c.enchantments?.length));

/** Cards in graveyards that an aim allows. `own` is only for the caster's. */
const BURIED = {
  buriedCreature: { is: isCre }, ownBuriedCard: { is: () => true, own: true },
  ownBuriedCreature: { is: isCre, own: true }, ownBuriedArtifact: { is: isArt, own: true }, ownBuriedLand: { is: isLand, own: true },
  ownBuriedInstant: { is: isInst, own: true }, ownBuriedSorcery: { is: isSort, own: true },
  ownBuriedEnchantment: { is: isEnch, own: true },
  otherBuriedArtifact: { is: isArt, own: true, other: true }, // Junk Diver
  cheapBuriedCreature: { is: c => isCre(c) && (c.cmc ?? 0) <= 3, own: true }, // Unearth
};
/** What an aim allows on the stack. The target is the stack item's id, and `card` the source. */
const STACKED = {
  anySpell: i => !i.isAbility, // Ertai's Meddling
  redSpell: i => !i.isAbility && Boolean(i.card.color?.includes('R')), // Douse
  quickSpell: i => !i.isAbility && (isInst(i.card) || isSort(i.card)),
  playerSpell: i => !i.isAbility && i.targets?.length === 1 && isPlayer(i.targets[0]), // Rebound
  atSelf: (i, card) => i.targets?.length === 1 && i.targets[0] === card.iid, // Silver Wyvern
};
const inGraveyard = (state, iid) => ['p', 'o'].flatMap(w => state[w].gy.filter(c => c.iid === iid).map(c => ({ card: c, owner: w })))[0] ?? null;
/** Gamekeeper: exiled, then cards are revealed until a creature card, which enters. The others go to the graveyard. */
function gamekeeper(state, card, caster) {
  const found = inGraveyard(state, card.iid);
  if (!found) return state;
  let ns = zMove(state, card.iid, found.owner, found.owner, 'exile');
  const at = ns[caster].lib.findIndex(isCre);
  const revealed = ns[caster].lib.slice(0, at < 0 ? undefined : at + 1);
  ns = dlog(ns, `${card.name}: ${caster} reveals ${revealed.map(c => c.name).join(', ') || 'nothing'}.`, 'effect');
  ns = revealed.filter(c => !isCre(c)).reduce((s, c) => zMove(s, c.iid, caster, caster, 'gy'), ns);
  return at < 0 ? ns : zMove(ns, revealed[at].iid, caster, caster, 'bf');
}

/** Is this still something the aim allows? */
export function fits(state, aim, id, card, caster) {
  if (isPlayer(id)) return aim === 'any' || aim === 'player' || (aim === 'opponent' && id !== caster);
  if (STACKED[aim]) return state.stack.some(i => i.id === id && STACKED[aim](i, card));
  if (BURIED[aim]) {
    const found = inGraveyard(state, id);
    return Boolean(found) && BURIED[aim].is(found.card) && (!BURIED[aim].own || found.owner === caster);
  }
  // Devout Harpist: an Aura on a creature.
  if (aim === 'creatureAura') return Boolean(wearerOf(state, id) && isCre(wearerOf(state, id)));
  const target = id && getBF(state, id);
  if (!target || aim === 'player' || aim === 'opponent' || isProtectedFromSource(target, card, state)) return false;
  return (aim === 'any' ? isCre : KINDS[aim])(target, state, card);
}

/** Is there still something that this spell on the stack is aimed at? */
export const stillAimed = (state, { card, caster, targets }) => targets.some(id => fits(state, card.aim, id, card, caster));

/** The number that an amount stands for: itself, "x", or something counted as the spell or ability resolves. */
function countOf(state, amount, { card, caster, tgt, xVal, paid, event }) {
  if (amount === 'ownCounters') return getBF(state, card.iid)?.counters?.P1P1 ?? 0; // Magmasaur
  if (amount === 'ownHand') return state[caster].hand.length; // Apocalypse
  // The artifacts of Urza's block. A sacrificed source has its counters in `card`.
  if (amount === 'pages') return card.counters?.PAGE ?? 0;
  if (amount === 'petals') return card.counters?.PETAL ?? 0;
  if (amount === 'fuses') return card.counters?.FUSE ?? 0;
  if (amount === 'handOverFour') return Math.max(0, state[event.activePlayer].hand.length - 4); // Iron Maiden
  if (amount === 'handUnderThree') return Math.max(0, 3 - state[event.activePlayer].hand.length); // Wheel of Torture
  if (amount === 'handLead') return Math.max(0, state[caster].hand.length - state[foeOf(caster)].hand.length); // Bulwark
  if (amount === 'discardedValue') return state.turnState.discardedValue ?? 0; // Pyromancy
  if (amount === 'share') return 0; // Rolling Thunder: each target has its own. See runScript.
  // Kindle: "2 plus the number of cards named Kindle in all graveyards."
  if (amount?.buried) return amount.plus + [...state.p.gy, ...state.o.gy].filter(c => c.name === amount.buried).length;
  // As much as the damage that set off the trigger, and the number of creatures that attack.
  if (amount === 'eventAmount') return event?.amount ?? 0;
  if (amount === 'eventFungus') return event?.fungus ?? 0;
  if (amount === 'attackers') return event?.attackerIids?.length ?? 0;
  if (amount === 'x') return xVal ?? 0;
  // An ability that removes all counters gets one more than it removed as its X (Essence Bottle, Torture Chamber).
  if (amount?.perRemoved) return Math.max(0, (xVal ?? 1) - 1) * amount.perRemoved;
  // A source that was sacrificed for the ability still counts what it had (Midsummer Revel).
  if (amount?.counters) return (getBF(state, card.iid) ?? card).counters?.[amount.counters] ?? 0;
  if (amount === 'sacrificedPower') return paid ? Math.max(0, getPow(paid, state)) : 0;
  if (amount === 'sacrificedToughness') return paid ? Math.max(0, getTou(paid, state)) : 0;
  if (amount === 'targetHand') return state[tgt]?.hand.length ?? 0;
  if (amount === 'targetValue') return (getBF(state, tgt) ?? inGraveyard(state, tgt)?.card)?.cmc ?? 0;
  // Faith Healer, Angelic Chorus and Archery Training
  if (amount === 'sacrificedValue') return paid?.cmc ?? 0;
  if (amount === 'eventToughness') return Math.max(0, getTou(getBF(state, event?.cardId) ?? {}, state));
  if (amount?.auraCounters) return (getBF(state, card.iid)?.enchantments ?? []).reduce((sum, e) => sum + (getBF(state, e.iid)?.counters?.[amount.auraCounters] ?? 0), 0);
  return amount?.count ? groupOf(state, amount.count, { card, caster, tgt, event }).length * (amount.times ?? 1) : amount;
}

/** What digFor looks for. */
const FINDS = { creature: isCre, white: c => hasColor(c, 'W'),land: isLand, basicLand: c => isLand(c) && Boolean(c.subtype?.startsWith('Basic')) };

/** From the library into exile, face down, as one of the cards that `source` holds. */
export function holdFaceDown(state, who, iid, source, zone = 'lib') {
  const card = state[who][zone].find(c => c.iid === iid);
  return card ? { ...state, [who]: { ...state[who], [zone]: state[who][zone].filter(c => c.iid !== iid), exile: [...state[who].exile, { ...card, hoardedBy: source, faceDown: true }] } } : state;
}

const untap = (state, c) =>checkControlGrants(altered(state, c.iid, () => ({ tapped: false })));

/** What a permanent is until end of turn: another color, or another land type. */
function becomes(state, iid, layerDef) {
  const enterTs = (state.layerClock ?? 0) + 1;
  return recomputeTypeEffects(buffed({ ...state, layerClock: enterTs }, iid, { enterTs, layerDef }));
}

const OPS = {
  // -- Urza's block --
  /** "Reveal any number of red cards in your hand." How many is chosen with the slider, and `steps` read it as x. */
  reveal(state, { of, steps }, { card, caster, targets }) {
    const most = revealable(state, caster, of).length;
    const args = { source: card, who: caster, of, steps, aimed: targets };
    return most ? askLater(state, 'revealCount', args) : dlog(state, `${card.name}: ${caster} has no card to reveal.`, 'effect');
  },
  /** "Counter target spell unless its controller pays {1} for each card revealed this way." */
  counterUnless(state, _, { card, caster, tgt, amount }) {
    const spell = state.stack.find(i => i.id === tgt);
    return spell && amount > 0 ? resolveEff(state, { id: `${card.iid}-unless`, card: { ...card, effect: 'counter', unlessPays: amount, steps: undefined, aim: undefined }, caster, targets: [tgt], xVal: 1 }) : state;
  },
  /** Landslide, Last-Ditch Effort, Reprocess: "Sacrifice any number of ...". `steps` read how many as x. */
  sacrificeAny: (state, { of, steps }, { card, caster, targets }) => askLater(state, 'sacrificeAny', { source: card, who: caster, of, steps, aimed: targets, taken: 0 }),
  /** Rofellos's Gift: "Return an enchantment card from your graveyard to your hand for each card revealed this way." */
  takeBack: (state, _, { card, caster, amount }) => askLater(state, 'takeBack', { source: card, who: caster, left: amount }),
  /** Persecute: "Choose a color. Target player reveals their hand and discards all cards of that color." */
  persecute: (state, _, { card, caster, tgt }) => askLater(state, 'persecute', { source: card, who: caster, from: tgt }),
  /** Eradicate and the like: exile the target, and every card with its name that its controller owns. Quash: a spell. */
  purge(state, _, { card, tgt }) {
    const spell = state.stack.find(i => i.id === tgt);
    const found = spell ? spell.card : getBF(state, tgt);
    if (!found) return state;
    const who = spell ? spell.caster : found.controller;
    const { name } = found;
    let ns = spell ? counterSpell(state, spell) : zMove(state, tgt, who, found.owner ?? who, 'exile');
    const same = ['gy', 'hand', 'lib'].flatMap(zone => ns[who][zone].filter(c => c.name === name).map(c => ({ c, zone })));
    ns = same.reduce((s, { c, zone }) => ({ ...s, [who]: { ...s[who], [zone]: s[who][zone].filter(x => x.iid !== c.iid), exile: [...s[who].exile, c] } }), ns);
    ns = { ...ns, [who]: { ...ns[who], lib: shuffle(ns[who].lib) } };
    return dlog(ns, `${card.name} exiles ${name}, and ${same.length} more card(s) with that name.`, 'effect');
  },
  /** "This land becomes a 2/1 blue Faerie creature with flying until end of turn." Without a size, X (Chimeric Staff). */
  animateTurn(state, { power, toughness, color, subtype, keywords, gains, artifact }, { card, amount }) {
    if (!getBF(state, card.iid)) return state;
    const [p, t] = power === undefined ? [amount, amount] : [power, toughness];
    let ns = becomeCreature(state, card.iid, { addTypes: artifact ? ['Artifact', 'Creature'] : ['Creature'], ...(subtype && { addSubtypes: [subtype] }) }, p, t);
    if (color !== undefined) ns = becomes(ns, card.iid, { layer: 5, setColor: color });
    if (keywords || gains) ns = buffed(ns, card.iid, { ...(keywords && { keywords }), ...(gains && { sideAbility: gains }) });
    return checkDeath(dlog(ns, `${card.name} is a ${p}/${t} creature until end of turn.`, 'effect'));
  },
  /** About Face: "Switch target creature's power and toughness until end of turn." */
  switchSize: (state, _, { card, tgt }) => (getBF(state, tgt) ? checkDeath(dlog(becomes(state, tgt, { layer: '7d' }), `${card.name} switches ${getBF(state, tgt).name}'s power and toughness.`, 'effect')) : state),
  /** `from: 'host'`: the enchanted creature deals it (Dizzying Gaze). Pandemonium names the creature itself. */
  damage(state, { to, amount: printed, from, holding }, { card, caster, tgt, amount, event }) {
    const source = from === 'host' ? permanentOf(state, 'host', { card }) : from ?? card;
    if (!source) return state;
    if (from) return amount > 0 ? burn(state, source, tgt, amount) : state;
    if (to?.each) return hurtCreatures(state, groupOf(state, to, { card, caster, tgt }), amount, card);
    // Price of Progress counts what each player has. `holding` (Disorder): only a player with a creature of that color.
    if (to === 'eachPlayer') return [caster, foeOf(caster)].filter(w => !holding || state[w].bf.some(c => isCre(c) && hasColor(c, holding))).map(w => [w, printed?.count ? countOf(state, printed, { caster: w }) : amount]).reduce((s, [w, n]) => (n > 0 ? burn(s, card, w, n) : s), state);
    // Viashino Heretic: the controller of what is targeted.
    // `subject` (Caltrops): the creature that the event is about, if it is still there.
    const who = to === 'targetController' ? getBF(state, tgt)?.controller : to === 'subject' ? getBF(state, subjectOf(event))?.iid : playerOf(to, { caster, tgt, event });
    return amount > 0 && who ? burn(state, card, who, amount) : state;
  },
  draw: (state, { who = 'caster' }, { caster, tgt, amount, event }) => drawD(state, playerOf(who, { caster, tgt, event }), amount),
  /** "Draw three cards, then discard a card." The caster chooses which. */
  loot: (state, { discard = 1 }, { card, caster, amount }) => performDraws(state, caster, amount, [{ id: 'discardChosen', count: discard, sourceName: card.name }]),
  gainLife: (state, { who = 'caster' },{ card, caster, tgt, amount }) => gainsLife(state, who === 'targetOwner' ? (c => c?.owner ?? c?.controller)(getBF(state, tgt)) : { caster, opponent: foeOf(caster), target: tgt }[who], amount, card),
  loseLife: (state, { who = 'caster' }, { card, caster, tgt, amount, event }) => loseLife(state, playerOf(who, { caster, tgt, event }), amount, card.name),
  destroy(state, { to, buried }, { card, caster, tgt, event }) {
    // "They can't be regenerated."
    const kill = (s, c) => destroyIfAble(buried ? altered(s, c.iid, () => ({ regenerating: false })) : s, buried ? { ...c, regenerating: false } : c, card);
    if (to?.each) return groupOf(state, to, { caster, tgt }).reduce(kill, state);
    const one = permanentOf(state, to, { card, tgt, event });
    const worn = !one && to === 'target' && wearerOf(state, tgt); // Devout Harpist
    if (worn) return destroyAura(dlog(state, `${card.name} destroys an Aura.`, 'effect'), worn, worn.enchantments.find(e => e.iid === tgt));
    return one ? kill(state, one) : state;
  },
  /** Pit Spawn: a creature that has died stays in the graveyard. */
  exile(state, { to }, { card, caster, tgt, event }) {
    if (to?.each) return dlog(groupOf(state, to, { card, caster, tgt }).reduce((s, x) => (getBF(s, x.iid) ? zMove(s, x.iid, x.controller, x.owner ?? x.controller, 'exile') : s), state), `${card.name} exiles everything.`, 'effect'); // Apocalypse
    const c = permanentOf(state, to, { card, tgt, event });
    return c ? dlog(zMove(state, c.iid, c.controller, c.owner ?? c.controller, 'exile'), `${card.name} exiles ${c.name}.`, 'effect') : state;
  },
  /** Permanents go back to their owners' hands. */
  bounce: (state, { to }, { card, caster, tgt }) => (to?.each ? groupOf(state, to, { caster, tgt }) : [getBF(state, to === 'self' ? card.iid : tgt)].filter(Boolean))
    .reduce((s, c) => (getBF(s, c.iid) ? dlog(zMove(s, c.iid, c.controller, c.owner ?? c.controller, 'hand'), `${card.name} returns ${c.name}.`, 'effect') : s), state),
  /** A permanent, or a card in a graveyard, goes on top of its owner's library. */
  toLibraryTop(state, { to, buried = false }, { card, tgt: aimed, event }) {
    const tgt = to === 'self' ? card.iid : to === 'subject' ? subjectOf(event) : to === 'blocker' ? event.blockerId : aimed; // `blocker`: Elven Warhounds
    // A creature that has died since then stays where it is. `buried`: Avenging Angel and Mortuary take it from the graveyard.
    if (to !== 'target' && (buried ? !inGraveyard(state, tgt) : !getBF(state, tgt))) return state;
    const c = getBF(state, tgt);
    const found = c ? { card: c, from: c.controller, owner: c.owner ?? c.controller } : (f => f && { ...f, from: f.owner })(inGraveyard(state, tgt));
    if (!found) return state;
    const moved = zMove(state, tgt, found.from, found.owner, 'lib');
    const { lib } = moved[found.owner];
    const top = lib.find(x => x.iid === tgt);
    const ns = top ? { ...moved, [found.owner]: { ...moved[found.owner], lib: [top, ...lib.filter(x => x !== top)] } } : moved;
    return dlog(ns, `${card.name} puts ${found.card.name} on top of ${found.owner}'s library.`, 'effect');
  },
  /** A card goes from its owner's graveyard to their hand. */
  regrow(state, { to }, { card, tgt: aimed }) {
    const tgt = to === 'self' ? card.iid : aimed; // Shard Phoenix
    const found = inGraveyard(state, tgt);
    return found ? dlog(zMove(state, tgt, found.owner, found.owner, 'hand'), `${card.name} returns ${found.card.name} to ${found.owner}'s hand.`, 'effect') : state;
  },
  mill(state, { who = 'caster' }, { card, caster, tgt, amount }) {
    const w = { caster, opponent: foeOf(caster), target: tgt }[who];
    const milled = state[w].lib.slice(0, amount);
    return dlog(milled.reduce((s, c) => zMove(s, c.iid, w, w, 'gy'), state), `${card.name}: ${w} mills ${milled.length} card(s).`, 'effect');
  },
  /** `grows`: "When it regenerates this way, put a +1/+1 counter on it." (Skeleton Scavengers) See regenerateNow. */
  regenerate(state, { to, grows = false }, { card, tgt }) {
    const c = permanentOf(state, to, { card, tgt });
    return c ? dlog(altered(state, c.iid, () => ({ regenerating: grows ? 'grows' : true })), `${c.name} will regenerate.`, 'effect') : state;
  },
  /** Cursed Scroll: a card name from those in hand, then one of the cards at random. */
  scroll(state, _, { card, caster, tgt, amount }) {
    const named = [...new Map(state[caster].hand.map(c => [c.name, c])).values()];
    return named.length ? askLater(state, 'scroll', { source: card, who: caster, cards: named.map(c => ({ iid: c.iid, name: c.name })), tgt, amount }) : state;
  },
  /** Wood Sage */
  sage(state, _, { card, caster }) {
    const names = [...new Set(state[caster].lib.filter(isCre).map(c => c.name))].sort();
    return askLater(state, 'sage', { source: card, who: caster, names: names.length ? names : ['Nothing'] });
  },
  /** Duplicity: "exile the top five cards of your library face down." */
  hoard(state, _, { card, caster }) {
    return state[caster].lib.slice(0, 5).reduce((s, c) => holdFaceDown(s, caster, c.iid, card.iid), dlog(state, `${card.name}: ${caster} exiles cards face down.`, 'effect'));
  },
  swapHoard: (state, _, { card, caster }) => (state[caster].hand.length || state[caster].exile.some(c => c.hoardedBy === card.iid) ? askLater(state, 'swapHoard', { source: card, who: caster }) : state),
  /** "When you lose control of this enchantment, put all cards exiled with this enchantment into their owner's graveyard." */
  spill: (state, _, { card }) => ['p', 'o'].reduce((s, w) => s[w].exile.filter(c => c.hoardedBy === card.iid).reduce((ns, c) => {
    const moved = zMove(ns, c.iid, w, w, 'gy');
    return { ...moved, [w]: { ...moved[w], gy: moved[w].gy.map(x => (x.iid === c.iid ? { ...x, hoardedBy: undefined, faceDown: undefined } : x)) } };
  }, s), state),
  /** Ertai's Meddling: the spell waits in exile with X delay counters. See meddledReturn in turn.js. */
  meddle(state, _, { card, tgt, amount }) {
    const item = state.stack.find(i => i.id === tgt);
    if (!item || amount < 1) return state;
    const owner = item.card.owner ?? item.caster;
    const exiled = { ...state, stack: state.stack.filter(i => i.id !== tgt), [owner]: { ...state[owner], exile: [...state[owner].exile, { ...item.card, controller: owner }] },
      meddled: [...(state.meddled ?? []), { item, left: amount }] };
    return dlog(exiled, `${card.name}: ${item.card.name} is exiled with ${amount} delay counter(s).`, 'effect');
  },
  /** Booby Trap: "choose an opponent and a card name other than a basic land card name." */
  boobyName: (state, _, { card, caster }) => askLater(state, 'boobyName', { source: card, who: caster }),
  /** The Oaths. The player whose upkeep it is decides, as long as their opponent is still ahead of them. */
  oath(state, { measure }, { card, event }) {
    const who = playerOfEvent(event);
    return outdone(state, who, measure) ? askLater(state, 'oath', { source: card, who, measure }) : state;
  },
  /**
   * The Licids: the creature becomes an Aura on the target creature, and `end` is what ends that. It is still the same
   * card (`ownCard` is what leaves the battlefield), and `licidForm` is the creature that it turns back into.
   */
  licid(state, { mod = {}, end, abilities = [], triggers = [], control }, { card, caster, tgt }) {
    const self = getBF(state, card.iid);
    const host = getBF(state, tgt);
    if (!self || !host || !isCre(self) || self.iid === host.iid) return state;
    const aura = {
      ...self, type: 'Enchantment', typeEff: undefined, subtype: 'Aura', subtypeEff: undefined, effect: 'enchantCreature', keywords: [], mod,
      activated: undefined, triggeredAbilities: triggers, enchantments: [], eotBuffs: [], attacking: false, blocking: null,
      ownCard: self.ownCard ?? self, licidForm: self,
      activatedAbilities: [{ id: 'licid_end', mana: end, cost: {}, special: true, effect: 'script', steps: [{ op: 'unlicid' }], description: `{${end}}: End the Aura effect` }, ...abilities],
    };
    let ns = (self.enchantments ?? []).reduce((s, e) => destroyAura(s, self, e), state);
    ns = { ...ns, attackers: ns.attackers.filter(id => id !== self.iid), [self.controller]: { ...ns[self.controller], bf: ns[self.controller].bf.map(c => (c.iid === self.iid ? aura : c)) } };
    ns = attachAura(ns, host.iid, aura, caster, mod);
    if (control) ns = changeControl(ns, host.iid, caster, { grantorIid: self.iid, condition: 'whileGrantorControlled' });
    return checkDeath(recomputeTypeEffects(dlog(ns, `${self.name} becomes an Aura on ${host.name}.`, 'effect')));
  },
  /** "You may pay {W} to end this effect." */
  unlicid(state, _, { card }) {
    const self = getBF(state, card.iid);
    if (!self?.licidForm) return state;
    const host = everyone(state).find(c => c.enchantments?.some(e => e.iid === self.iid));
    let ns = host?.controlGrant?.grantorIid === self.iid ? revertControlGrant(state, host.iid) : state;
    const back = { ...self.licidForm, controller: self.controller, tapped: self.tapped, summoningSick: false, damage: 0, attacking: false, blocking: null, eotBuffs: [], enchantments: [] };
    const drop = c => (c.enchantments?.some(e => e.iid === self.iid) ? { ...c, enchantments: c.enchantments.filter(e => e.iid !== self.iid) } : c);
    for (const w of ['p', 'o']) ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => (c.iid === self.iid ? back : drop(c))) } };
    return checkDeath(recomputeTypeEffects(dlog(ns, `${self.name} is a creature again.`, 'effect')));
  },
  /** "Put target creature card from a graveyard onto the battlefield under your control." With `while`, it stays for as long as the source stays tapped and under that control (Coffin Queen). See queenStirs. */
  reanimate(state, { while: lasts }, { card, caster, tgt }) {
    const found = inGraveyard(state, tgt);
    if (!found) return state;
    const ns = dlog(zMove(state, tgt, found.owner, caster, 'bf'), `${card.name} returns ${found.card.name} under ${caster}'s control.`, 'effect');
    // If she has untapped or left by now, that won't happen again.
    const holder = lasts && getBF(ns, card.iid);
    return holder?.tapped && holder.controller === caster && getBF(ns, tgt) ? altered(ns, tgt, () => ({ raisedBy: { iid: card.iid, who: caster } })) : ns;
  },
  /** A player sacrifices creatures of their own choice. */
  sacrifice: (state, { who = 'target' }, { card, caster, tgt, amount }) => askLater(state, 'edict', { source: card, who: { caster, opponent: foeOf(caster), target: tgt }[who], left: amount }),
  /** Basic lands of the caster's choice go from the library onto the battlefield. */
  // `to: 'hand'` (Braidwood Sextant), `any` land (Crop Rotation), a creature `type` (Goblin Matron).
  searchLand: (state, { tapped = false, may = false, land, to = 'bf', any, type, creature, atMost }, { card, caster, amount, xVal }) => askLater(state, 'searchLand', { creature, ...(atMost && { atMost: xVal ?? 0 }),source: card, who: caster, to, left: amount ?? 1, may, tapped, ...(land && { land }), ...(any && { any }), ...(type && { type }) }),
  /**
   * Wall of Tears: the creature that it blocks goes back to its owner's hand at end of combat, even if the Wall is gone by then.
   * Contempt (`to: 'host'`): the enchanted creature and the Aura. The Aura is last in the list, so it leaves first, before its creature takes it along.
   */
  bounceLater(state, { to = 'attacker' }, { card, event }) {
    const leaving = [permanentOf(state, to, { card, event })?.iid, to === 'host' && card.iid].filter(Boolean);
    return { ...state, turnState: { ...state.turnState, endOfCombatBounce: [...new Set([...(state.turnState.endOfCombatBounce ?? []), ...leaving])] } };
  },
  cantBlock: (state, _, { card, tgt }) => (getBF(state, tgt) ? dlog(altered(state, tgt, () => ({ cantBlockThisTurn: true })), `${card.name}: ${getBF(state, tgt).name} can't block this turn.`, 'effect') : state),
  cantAttack: (state, _, { card, tgt }) => (getBF(state, tgt) ? dlog(altered(state, tgt, () => ({ cantAttackTurn: state.turn })), `${card.name}: ${getBF(state, tgt).name} can't attack this turn.`, 'effect') : state),
  mustAttack: (state, _, { card, tgt }) => (getBF(state, tgt) ? dlog(altered(state, tgt, () => ({ mustAttack: true })), `${card.name}: ${getBF(state, tgt).name} attacks this turn if able.`, 'effect') : state),
  /** "Target land becomes a 2/2 creature that's still a land." It can attack as soon as its controller has had it for a turn. */
  animate(state, { to, power, toughness, artifact, subtype, keywords }, { card, tgt }) {
    const c = getBF(state, to === 'self' ? card.iid : tgt);
    if (!c) return state;
    const winged = keywords ? changedForGood(state, c.iid, { layer: 6, addKeywords: keywords }) : state; // Lurking Evil
    state = winged;
    const sized = changedForGood(changedForGood(state, c.iid, { layer: 4, addTypes: artifact ? ['Artifact', 'Creature'] : ['Creature'], ...(subtype && { addSubtypes: [subtype] }) }), c.iid, { layer: '7b', setPower: power, setToughness: toughness });
    return dlog(sized, `${card.name}: ${c.name} is a ${power}/${toughness} creature from now on.`, 'effect');
  },
  /** Corpse Dance: "Return the top creature card of your graveyard to the battlefield. That creature gains haste. Exile it at the beginning of the next end step." */
  dance(state, _, { card, caster }) {
    const top = state[caster].gy.findLast(isCre);
    if (!top) return dlog(state, `${card.name}: there is no creature card in the graveyard.`, 'effect');
    const back = dlog(zMove(state, top.iid, caster, caster, 'bf'), `${card.name} returns ${top.name} until the end step.`, 'effect');
    return getBF(back, top.iid) ? altered(buffed(back, top.iid, { keywords: ['HASTE'] }), top.iid, () => ({ exileAtNextEnd: true })) : back;
  },
  /** The player picks the cards, through the prompt of the hand limit. The AI discards at random, as for Disrupting Scepter. */
  discard(state, { who = 'opponent', picks, only, upTo }, { card, caster, tgt, amount, event }) {
    const victim = playerOf(who, { caster, tgt, event });
    const { hand } = state[victim];
    // Coercion: the caster sees the hand and chooses. Abandon Hope takes several.
    if (picks === 'caster') return hand.length ? askLater(state, 'takeCard', { source: card, who: caster, from: victim, left: amount ?? 1, only, upTo }) : state;
    // Bottomless Pit: "discards a card at random."
    if (victim === 'p' && picks !== 'random' && hand.length > amount) return { ...state, pendingCleanupDiscard: { controller: 'p', count: amount, sourceName: card.name } };
    let ns = state;
    for (let left = Math.min(amount, hand.length); left > 0; left--) {
      const lost = pickRandom(ns[victim].hand);
      ns = dlog(discardCard(ns, victim, lost.iid, { cause: 'effect', sourceName: card.name }), `${victim} discards ${lost.name}.`, 'effect');
    }
    return ns;
  },
  extraTurn(state, { who = 'caster' }, { card, caster, tgt }) {
    const w = { caster, opponent: foeOf(caster), target: tgt }[who];
    return dlog({ ...state, [w]: { ...state[w], extraTurns: (state[w].extraTurns || 0) + 1 } }, `${card.name}: ${w} takes an extra turn after this one.`, 'effect');
  },
  /** `grows`: "For each 1 damage prevented this way, put a +1/+1 counter on that creature." (Temper) */
  prevent(state, { grows = false }, { card, tgt, amount }) {
    const field = grows ? 'growingShield' : 'damageShield';
    const shielded = x => ({ [field]: (x[field] || 0) + amount });
    const ns = isPlayer(tgt) ? { ...state, [tgt]: { ...state[tgt], ...shielded(state[tgt]) } } : altered(state, tgt, shielded);
    return dlog(ns, `${card.name}: the next ${amount} damage to ${getBF(state, tgt)?.name ?? tgt} this turn is prevented.`, 'effect');
  },
  tap: (state, { to }, { card, tgt }) => (c => (c ? tapPermanent(state, c.controller, c.iid) : state))(permanentOf(state, to, { card, tgt })),
  tapOrUntap(state, _, { tgt }) {
    const c = getBF(state, tgt);
    return !c ? state : c.tapped ? untap(state, c) : tapPermanent(state, c.controller, tgt);
  },
  /** "You may sacrifice it. If you do, ..." Without it, runScript leaves out the steps after this one. */
  sacrificeSelf(state, _, { card, caster }) {
    const c = getBF(state, card.iid);
    return c ? dlog(zMove(state, c.iid, c.controller, c.owner ?? c.controller, 'gy'), `${caster} sacrifices ${card.name}.`, 'effect') : state;
  },
  /** For as long as it stays on the battlefield, or (`while: 'enchanted'`, Rootwater Matriarch) as long as there is an Aura on it. */
  gainControl(state, { while: lasts }, { card, caster, tgt }) {
    const c = getBF(state, tgt);
    // Helm of Possession: "for as long as you control this artifact and this artifact remains tapped".
    const held = lasts === 'tapped';
    if (held && !(getBF(state, card.iid)?.tapped && getBF(state, card.iid).controller === caster)) return state;
    if (!c || (lasts && !held && !c.enchantments?.length)) return c ? dlog(state, `${card.name}: ${c.name} isn't enchanted.`, 'effect') : state;
    return checkDeath(dlog(changeControl(state, tgt, caster, lasts ? { grantorIid: card.iid, condition: held ? 'whileGrantorControlledAndTapped' : 'whileEnchanted' } : null), `${card.name}: ${caster} takes control of ${c.name}.`, 'effect'));
  },
  /** Jinxed Idol and Jinxed Ring: "Target opponent gains control of this artifact." */
  defect(state, _, { card, caster }) {
    const c = getBF(state, card.iid);
    return c ? dlog(changeControl(state, c.iid, foeOf(caster), null), `${foeOf(caster)} gains control of ${c.name}.`, 'effect') : state;
  },
  /** Cold Storage and Portcullis: exiled until the source gives it back with `unstash`. `to: 'entering'`: the creature that has just entered. */
  stash(state, { to }, { card, tgt, event }) {
    const c = getBF(state, to === 'entering' ? event.cardId : tgt);
    if (!c) return state;
    const owner = c.owner ?? c.controller;
    const moved = zMove(state, c.iid, c.controller, owner, 'exile');
    return dlog({ ...moved, [owner]: { ...moved[owner], exile: moved[owner].exile.map(x => (x.iid === c.iid ? { ...x, heldBy: card.iid } : x)) } }, `${card.name} exiles ${c.name}.`, 'effect');
  },
  /** `under: 'caster'`: Cold Storage returns them under its controller's control, Portcullis under their owners'. */
  unstash(state, { under }, { card, caster }) {
    const held = ['p', 'o'].flatMap(w => state[w].exile.filter(c => c.heldBy === card.iid).map(c => ({ w, c })));
    return held.reduce((s, { w, c }) => {
      const moved = zMove(s, c.iid, w, under === 'caster' ? caster : w, 'bf');
      return getBF(moved, c.iid) ? dlog(altered(moved, c.iid, () => ({ heldBy: undefined, owner: w })), `${c.name} returns to the battlefield.`, 'effect') : moved;
    }, state);
  },
  /** Grindstone: "If two cards that share a color were milled this way, repeat this process." */
  grind(state, _, { card, tgt }) {
    let ns = state;
    for (;;) {
      const milled = ns[tgt].lib.slice(0, 2);
      ns = dlog(milled.reduce((s, c) => zMove(s, c.iid, tgt, tgt, 'gy'), ns), `${card.name}: ${tgt} mills ${milled.map(c => c.name).join(' and ') || 'nothing'}.`, 'effect');
      if (milled.length < 2 || ![...'WUBRG'].some(color => milled.every(c => hasColor(c, color)))) return ns;
    }
  },
  /** Excavator: "Target creature gains landwalk of each of the land types of the sacrificed land until end of turn." */
  excavate(state, _, { card, tgt, paid }) {
    const walks = ['PLAINS', 'ISLAND', 'SWAMP', 'MOUNTAIN', 'FOREST'].filter(type => paid?.subtype?.toUpperCase().includes(type)).map(type => `${type}WALK`);
    const c = getBF(state, tgt);
    return c && walks.length ? dlog(buffed(state, tgt, { keywords: walks }), `${card.name}: ${c.name} gains ${walks.map(w => w.toLowerCase()).join(' and ')} until end of turn.`, 'effect') : state;
  },
  sculpt: (state, _, { card, caster }) => askLater(state, 'sculpt', { source: card, who: caster }),
  /** Echo Chamber: "An opponent chooses target creature they control." */
  echo: (state, _, { card, caster }) => askLater(state, 'echo', { source: card, who: foeOf(caster), holder: caster }),
  lobotomy: (state, _, { card, caster, tgt }) => askLater(state, 'lobotomy', { source: card, who: caster, owner: tgt }),
  grimoire: (state, _, { card, caster }) => askLater(state, 'grimoire', { source: card, who: foeOf(caster), owner: caster }),
  rack: (state, _, { card, caster }) => askLater(state, 'rack', { source: card, who: caster, picked: [] }),
  vhati: (state, _, { card, caster, tgt }) => askLater(state, 'vhati', { source: card, who: caster, iid: tgt }),
  devour: (state, _, { card, caster }) => askLater(state, 'devour', { source: card, who: caster, power: 0, toughness: 0 }),
  diamond: (state, _, { card, caster }) => askLater(state, 'diamond', { source: card, who: caster }),
  guild: (state, _, { card, caster }) => askLater(state, 'guild', { source: card, who: caster }),
  /** Volrath's Laboratory: a 2/2 token of the color and creature type that were chosen as it entered. */
  labToken(state, { token }, { card, caster }) {
    const source = getBF(state, card.iid) ?? card;
    const { chosenColor: color, chosenType: subtype } = source;
    return color ? createToken(state, token, 1, caster, card.iid, { name: subtype, color, subtype }) : state;
  },
  /** Taps a creature and keeps it tapped for as long as the source stays tapped (Thalakos Dreamsower). */
  hold(state, { whileThere }, { card, tgt }) {
    const c = getBF(state, tgt);
    // `whileThere` (Somnophore): for as long as the source is on the battlefield, tapped or not.
    return c ? altered(tapPermanent(state, c.controller, tgt), tgt, () => ({ [whileThere ? 'lockedWhileThere' : 'lockedByIid']: card.iid })) : state;
  },
  /** Maze of Shadows: it untaps, and deals and takes no combat damage this turn. */
  outOfTheFight: (state, _, { card, tgt }) => (getBF(state, tgt) ? checkControlGrants(dlog(altered(state, tgt, () => ({ tapped: false, preventCombatDamageDealt: true, preventAllDamageToThisTurn: true })), `${card.name} untaps ${getBF(state, tgt).name}. It deals and takes no combat damage this turn.`, 'effect')) : state),
  /** Soltari Guerrillas: its next combat damage to the player this turn goes to the target. */
  strikeInstead: (state, _, { card, tgt }) => (getBF(state, card.iid) ? dlog(buffed(state, card.iid, { strikesInstead: tgt }), `${card.name} will strike ${getBF(state, tgt).name} instead of the player.`, 'effect') : state),
  /** En-Kor: the next 1 damage to the source this turn goes to the target. */
  passDamage: (state, _, { card, tgt }) => (getBF(state, card.iid) && tgt !== card.iid ? dlog(buffed(state, card.iid, { passTo: tgt }), `${card.name} will pass its next 1 damage on to ${getBF(state, tgt).name}.`, 'effect') : state),
  /** Safeguard */
  stopFighting: (state, _, { card, tgt }) => (getBF(state, tgt) ? dlog(altered(state, tgt, () => ({ preventCombatDamageDealt: true })), `${card.name}: ${getBF(state, tgt).name} deals no combat damage this turn.`, 'effect') : state),
  /** Reconnaissance: "Remove target attacking creature you control from combat and untap it." */
  withdraw: (state, _, { card, tgt }) => (getBF(state, tgt) ? checkControlGrants(dlog(altered(outOfCombat(state, tgt), tgt, () => ({ tapped: false })), `${card.name} takes ${getBF(state, tgt).name} out of combat and untaps it.`, 'effect')) : state),
  /** Repentance: "Target creature deals damage to itself equal to its power." */
  strikeItself(state, _, { tgt }) {
    const c = getBF(state, tgt);
    const power = c ? getPow(c, state) : 0;
    return power > 0 ? burn(dlog(state, `${c.name} deals ${power} damage to itself.`, 'effect'), c, tgt, power) : state;
  },
  /** "gains protection from the color of your choice until end of turn" */
  protect: (state, { to }, { card, caster, tgt }) => askLater(state, 'protectColor', { source: card, who: caster, iid: to === 'self' ? card.iid : tgt }),
  /** "can block an additional creature this turn" */
  blockMore: (state, { to }, { card, tgt }) => (c => (c ? dlog(buffed(state, c.iid, { blocksMore: 1 }), `${c.name} can block an additional creature this turn.`, 'effect') : state))(permanentOf(state, to, { card, tgt })),
  /** Cataclysm, Limited Resources: each player keeps so many of each of these kinds and sacrifices the rest, of all permanents or of the lands. */
  keepOnly: (state, { kinds, among = 'permanent' }, { card }) => askLater(state, 'keepOnly', { source: card, players: [state.active, foeOf(state.active)], kinds, among }),
  /** "Reveal cards from the top of your library until you reveal ...". That card goes to `to`, and the others to `rest`. */
  digFor(state, { find, to = 'hand', rest = 'gy' }, { card, caster }) {
    const { lib } = state[caster];
    const at = lib.findIndex(FINDS[find]);
    const others = at < 0 ? lib : lib.slice(0, at);
    const ns = others.reduce((s, c) => zMove(s, c.iid, caster, caster, rest), dlog(state, `${card.name}: ${caster} reveals ${at < 0 ? lib.length : at + 1} card(s)${at < 0 ? '' : `, the last one ${lib[at].name}`}.`, 'effect'));
    return at < 0 ? ns : zMove(ns, lib[at].iid, caster, caster, to);
  },
  /** Welkin Hawk: "search your library for a card named Welkin Hawk, reveal that card, put it into your hand, then shuffle." Mask of the Mimic looks for the name of its target. */
  fetchSame: (state, { to = 'hand', of }, { card, caster, tgt }) => askLater(state, 'searchLand', { source: card, who: caster, to, left: 1, named: (of ? getBF(state, tgt) : card).name }),
  untap(state, { to }, ctx) {
    const all = (to.each ? groupOf(state, to, ctx) : [permanentOf(state, to, ctx)]).filter(c => c?.tapped);
    return all.length ? checkControlGrants(all.reduce((s, c) => altered(s, c.iid, () => ({ tapped: false })), dlog(state, `${ctx.card.name} untaps ${all.length > 1 ? `${all.length} permanents` : all[0].name}.`, 'effect'))) : state;
  },
  /** "Target creature becomes blue until end of turn." */
  recolor: (state, { color }, { card, tgt }) => (getBF(state, tgt) ? dlog(becomes(state, tgt, { layer: 5, setColor: color }), `${card.name}: ${getBF(state, tgt).name} becomes ${COLOR_WORDS[color]} until end of turn.`, 'effect') : state),
  /** "Target land becomes an Island until end of turn." */
  becomeLandType: (state, { land }, { card, tgt }) => (getBF(state, tgt) ? dlog(becomes(state, tgt, { layer: 4, setSubtypes: [land] }), `${card.name}: ${getBF(state, tgt).name} becomes an ${land} until end of turn.`, 'effect') : state),
  /** Unstable Shapeshifter: "becomes a copy of that creature, except it has this ability." */
  becomeCopy(state, _, { card, event }) {
    const [self, model] = [getBF(state, card.iid), getBF(state, event.cardId)];
    if (!self || !model) return state;
    const ownAbilities = card.triggeredAbilities.filter(a => a.effect.steps?.some(s => s.op === 'becomeCopy'));
    const turned = applyPermanentCopy(state, self.iid, model, { ownAbilities }).state;
    const noted = self.isToken ? turned : altered(turned, self.iid, () => ({ ownCard: self.ownCard ?? { ...printedOf(self), iid: self.iid } }));
    return checkLegendRule(checkDeath(recomputeTypeEffects(dlog(noted, `${self.name} becomes a copy of ${model.name}.`, 'effect'))));
  },
  /** Legerdemain. SIMPLIFICATION: the other permanent is chosen as this resolves, not as it is cast. */
  exchangeWith: (state, _, { card, caster, tgt }) => askLater(state, 'exchangeWith', { source: card, who: caster, iid: tgt }),
  /** Reins of Power */
  swapSides(state, _, { card }) {
    const all = everyone(state).filter(isCre);
    const swapped = all.reduce((s, c) => buffed(changeControl(altered(s, c.iid, () => ({ tapped: false })), c.iid, foeOf(c.controller), { grantorIid: card.iid, condition: UNTIL_END_OF_TURN }), c.iid, { keywords: ['HASTE'] }), state);
    return checkDeath(dlog(swapped, `${card.name}: all creatures untap and change sides until end of turn.`, 'effect'));
  },
  skipTurn: (state, _, { card, caster }) => dlog({ ...state, [caster]: { ...state[caster], skipTurns: (state[caster].skipTurns ?? 0) + 1 } }, `${card.name}: ${caster} will skip their next turn.`, 'effect'),
  /** Cunning: "sacrifice this Aura at the beginning of the next cleanup step" */
  sacrificeAtCleanup: (state, _, { card }) => altered(state, card.iid, () => ({ goesAtCleanup: true })),
  /** Hesitation: the spell that set it off. */
  counterIt(state, _, { card, event }) {
    const spell = state.stack.find(i => !i.isAbility && i.card.iid === event.cardIid);
    return spell ? dlog(counterSpell(state, spell), spell.card.uncounterable ? `${card.name} does nothing.` : `${card.name} counters ${spell.card.name}.`, 'effect') : state;
  },
  /** Rebound: "The new target must be a player." Nothing changes if the spell can't target the other one. */
  turnAround(state, _, { card, tgt }) {
    const item = state.stack.find(i => i.id === tgt);
    const to = foeOf(item.targets[0]);
    if (item.card.aim === 'opponent' || /target opponent/i.test(item.card.text ?? '')) return dlog(state, `${card.name}: ${item.card.name} can't target the other player.`, 'effect');
    return dlog({ ...state, stack: state.stack.map(i => (i === item ? { ...i, targets: [to] } : i)) }, `${card.name}: ${item.card.name} targets ${to} now.`, 'effect');
  },
  /** Silver Wyvern: "The new target must be a creature." */
  turnAway: (state, _, { card, caster, tgt }) => askLater(state, 'pipe', { source: card, who: caster, itemId: tgt, onlyCreatures: true }),
  /** Mana Breach: "that player returns a land they control to its owner's hand." */
  returnLand: (state, { who = 'caster' }, { card, caster, tgt, event }) => askLater(state, 'returnLand', { source: card, who: playerOf(who, { caster, tgt, event }) }),
  /** Fade Away: "For each creature, its controller sacrifices a permanent of their choice unless they pay {1}." */
  payOrSacrifice: (state, _, { card }) => askLater(state, 'fadeAway', { source: card, players: [state.active, foeOf(state.active)], picks: [] }),
  /** Dream Cache: draws, and then two cards go back from the hand. */
  cache: (state, _, { card, caster, amount }) => performDraws(state, caster, amount, [{ id: 'cacheCards', source: card }]),
  intuition: (state, _, { card, caster, amount }) => askLater(state, 'intuition', { source: card, who: caster, left: amount }),
  /** Mana Severance: "Search your library for any number of land cards, exile them, then shuffle." */
  exileLands: (state, _, { card, caster }) => askLater(state, 'exileLands', { source: card, who: caster }),
  ransack: (state, _, { card, caster, tgt, amount }) => askLater(state, 'ransack', { source: card, who: caster, owner: tgt, left: state[tgt].lib.slice(0, amount).map(c => c.iid) }),
  /** Precognition. SIMPLIFICATION: looking is always worth it, so nobody is asked about that. */
  foretell: (state, _, { card, caster }) => askLater(state, 'foretell', { source: card, who: caster }),
  /** Rootwater Mystic: "Look at the top card of target player's library." */
  look: (state, { who = 'target' }, { card, caster, tgt }) => askLater(state, 'look', { source: card, who: caster, owner: playerOf(who, { caster, tgt }) }),
  /** Carrionette: "Exile this card and target creature unless that creature's controller pays {2}." */
  ransom: (state, { price, bounce = false }, { card, tgt }) => askLater(state, 'exileUnless', { source: card, iid: tgt, price, bounce }), // `bounce`: Erratic Portal
  /** Cannibalize. SIMPLIFICATION: if only one of the two is left, an opponent's is exiled, and one of the caster's gets the counters. */
  cannibalize(state, _, { card, caster, targets }) {
    if (targets.length > 1) return askLater(state, 'cannibalize', { source: card, who: caster, iids: targets });
    const [c] = targets.map(iid => getBF(state, iid));
    return c.controller === caster ? addCounters(state, c.iid, 'P1P1', 2) : OPS.exile(state, { to: 'target' }, { card, tgt: c.iid });
  },
  /** Crovax: "you may sacrifice a creature. If you do, put a +1/+1 counter on Crovax. If you don't, remove a +1/+1 counter from Crovax." */
  feed: (state, _, { card, caster }) => askLater(state, 'feed', { source: card, who: caster }),
  /** "Destroy all creatures of the creature type of your choice." */
  extinguish: (state, _, { card, caster }) => askLater(state, 'extinguish', { source: card, who: caster }),
  /** "Each player exiles all creature cards from their graveyard, then sacrifices all creatures they control, then puts all cards they exiled this way onto the battlefield." */
  livingDeath(state, _, { card }) {
    const raised = [state.active, foeOf(state.active)].flatMap(w => state[w].gy.filter(isCre).map(c => ({ w, iid: c.iid })));
    const exiled = raised.reduce((s, { w, iid }) => zMove(s, iid, w, w, 'exile'), state);
    const lost = everyone(exiled).filter(isCre);
    const noted = { ...exiled, turnState: { ...exiled.turnState, sacrificedIids: [...(exiled.turnState.sacrificedIids ?? []), ...lost.map(c => c.iid)] } };
    const bare = lost.reduce((s, c) => (getBF(s, c.iid) ? zMove(s, c.iid, c.controller, c.owner ?? c.controller, 'gy') : s), noted);
    return raised.reduce((s, { w, iid }) => (s[w].exile.some(c => c.iid === iid) ? zMove(s, iid, w, w, 'bf') : s),
      dlog(bare, `${card.name}: ${lost.length} creature(s) are sacrificed, and ${raised.length} return.`, 'effect'));
  },
  /** Maddening Imp: every non-Wall creature of the player whose turn it is, also one that has just arrived and can't attack. */
  madden(state, _, { card }) {
    const mad = state[state.active].bf.filter(c => isCre(c) && !isOfType(c, 'Wall'));
    return dlog(mad.reduce((s, c) => altered(s, c.iid, () => ({ mustAttack: true, destroyIfIdleAtEnd: true })), state), `${card.name}: ${mad.length} creature(s) attack this turn if able, or die at the end step.`, 'effect');
  },
  /** Mind Maggots: "discard any number of creature cards. For each card discarded this way, put two +1/+1 counters on this creature." */
  shedHand: (state, _, { card, caster }) => askLater(state, 'shedHand', { source: card, who: caster }),
  /** Volrath's Dungeon: "Target player puts a card from their hand on top of their library." */
  cardToTop: (state, { who = 'caster' }, { card, caster, tgt }) => askLater(state, 'cardToTop', { source: card, who: playerOf(who, { caster, tgt }) }),
  /** "Flip a coin. If you win the flip, ... If you lose the flip, ..." */
  coinFlip(state, { win = [], lose = [] }, { card, caster, tgt, xVal, event }) {
    const [flipped, won] = flipFor(state, caster, card.name);
    const ns = dlog(flipped, `${card.name}: ${caster} ${won ? 'wins' : 'loses'} the flip.`, 'effect');
    return runScript(ns, { steps: won ? win : lose }, { card, caster, targets: [tgt].filter(Boolean), xVal, event });
  },
  /** "Destroy that creature at the beginning of the next end step." */
  doom: (state, { to }, { card, tgt }) => (c => (c ? altered(state, c.iid, () => ({ destroyAtNextEnd: true })) : state))(permanentOf(state, to, { card, tgt })),
  /** Apes of Rath: "it doesn't untap during its controller's next untap step." */
  skipUntap: (state, _, { card }) => (getBF(state, card.iid) ? dlog(altered(state, card.iid, () => ({ skipNextUntap: true })), `${card.name} won't untap during its controller's next untap step.`, 'effect') : state),
  /** "Blocks this turn if able" (Provoke), or with `me`, "blocks this creature" (Trumpeting Armodon). */
  mustBlock: (state, { me }, { card, tgt }) => (getBF(state, tgt) ? dlog(altered(state, tgt, () => ({ mustBlock: me ? card.iid : true })), `${getBF(state, tgt).name} has to block${me ? ` ${card.name}` : ''} this turn if able.`, 'effect') : state),
  /** Crashing Boars: "defending player chooses an untapped creature they control. That creature blocks this creature this turn if able." */
  lureBlock: (state, _, { card, caster }) => askLater(state, 'lureBlock', { source: card, who: foeOf(caster) }),
  /** "You may put a land card from your hand onto the battlefield." */
  putLand: (state, _, { card, caster }) => askFromHand(state, caster, card, isLand),
  /** Manabond: "reveal your hand and put all land cards from it onto the battlefield. If you do, discard your hand." */
  manabond(state, _, { card, caster }) {
    const put = state[caster].hand.filter(isLand).reduce((s, c) => zMove(s, c.iid, caster, caster, 'bf'), state);
    return put[caster].hand.reduce((s, c) => discardCard(s, caster, c.iid, { cause: 'effect', sourceName: card.name }), dlog(put, `${card.name}: ${caster} puts their lands onto the battlefield and discards their hand.`, 'effect'));
  },
  /** Cloud of Faeries: "untap up to two lands." Only the caster's own, and the player picks them. */
  untapLands: (state, _, { card, caster, amount }) => askLater(state, 'untapLands', { source: card, who: caster, left: amount }),
  /** Brand: "Gain control of all permanents you own." */
  brand: (state, _, { card, caster }) => everyone(state).filter(c => c.owner === caster && c.controller !== caster)
    .reduce((s, c) => dlog(changeControl(s, c.iid, caster, null), `${card.name}: ${caster} takes back ${c.name}.`, 'effect'), state),
  /** Rapid Decay: "Exile up to three target cards from a single graveyard." */
  decay: (state, _, { card, caster, tgt, amount }) => askLater(state, 'decay', { source: card, who: caster, from: tgt, left: amount }),
  /** Repopulate: "Shuffle all creature cards from target player's graveyard into that player's library." */
  repopulate(state, _, { card, tgt }) {
    const cards = state[tgt].gy.filter(isCre);
    const moved = cards.reduce((s, c) => zMove(s, c.iid, tgt, tgt, 'lib'), state);
    return dlog({ ...moved, [tgt]: { ...moved[tgt], lib: shuffle(moved[tgt].lib) } }, `${card.name}: ${cards.length} creature card(s) go back into ${tgt}'s library.`, 'effect');
  },
  /** Raven Familiar: "look at the top three cards of your library. Put one of them into your hand and the rest on the bottom." */
  impulse: (state, _, { card, caster, amount }) => (state[caster].lib.length ? askLater(state, 'impulse', { source: card, who: caster, amount }) : state),
  /** Power Taint: "that player loses 2 life unless they pay {2}." */
  payOrLose: (state, { mana }, { card, amount, event }) => askLater(state, 'payOrLose', { source: card, who: event.activePlayer, mana, amount }),
  /** Thran Weaponry: "All creatures get +2/+2 for as long as this artifact remains tapped." */
  rally: (state, { power, toughness }, { card }) => (getBF(state, card.iid)?.tapped
    ? dlog(altered(state, card.iid, () => ({ whileTappedPump: { all: true, power, toughness } })), `${card.name}: all creatures get +${power}/+${toughness}.`, 'effect') : state),
  /**
   * "If this permanent is an enchantment, it becomes a creature." It is no enchantment from then on. Opal Titan gets
   * protection from the colors of the spell, and Veiled Sentry is as big as its mana value.
   */
  wake(state, { power, toughness, subtype, keywords, protectionFromSpell }, { card, event }) {
    const c = getBF(state, card.iid);
    if (!c || isCre(c)) return state;
    const size = n => (n === 'spell' ? event?.cmc ?? 0 : n);
    let ns = changedForGood(state, c.iid, { layer: 4, setTypes: ['Creature'], setSubtypes: subtype.split(' ') }, 'awakeType');
    ns = changedForGood(ns, c.iid, { layer: '7b', setPower: size(power), setToughness: size(toughness) }, 'awakeSize');
    if (keywords) ns = changedForGood(ns, c.iid, { layer: 6, addKeywords: keywords }, 'awakeWords');
    if (protectionFromSpell && event?.colors?.length) ns = changedForGood(ns, c.iid, { layer: 6, addProtection: event.colors }, 'awakeWards');
    return checkDeath(dlog(ns, `${c.name} becomes a ${size(power)}/${size(toughness)} ${subtype} creature.`, 'effect'));
  },
  /** Opal Acrolith and Hidden Stag go back to being an enchantment. */
  sleep(state, _, { card }) {
    const c = getBF(state, card.iid);
    if (!c || !isCre(c)) return state;
    const awake = b => b.awakeType || b.awakeSize || b.awakeWords || b.awakeWards;
    const ns = altered(state, c.iid, x => ({ eotBuffs: (x.eotBuffs ?? []).filter(b => !awake(b)), damage: 0, attacking: false, blocking: null }));
    return dlog(recomputeTypeEffects(ns), `${c.name} becomes an enchantment again.`, 'effect');
  },
  /** "... sacrifices it unless they pay": Slow Motion asks about the enchanted creature, Veiled Apparition about itself. */
  keepOrSacrifice(state, { mana, to }, { card, tgt, event }) {
    const c = permanentOf(state, to, { card, tgt, event });
    return c ? askLater(state, 'keepOrSacrifice', { source: card, who: c.controller, mana, iid: c.iid }) : state;
  },
  /** "Destroy up to X target lands" and its like, one at a time as it resolves. */
  upTo: (state, { kind, does, steps }, { card, caster, amount }) => (amount > 0 ? askLater(state, 'upTo', { source: card, who: caster, kind, does, steps, left: amount }) : state),
  /** Rewind: "Counter target spell." */
  counterTarget(state, _, { card, tgt }) {
    const spell = state.stack.find(i => i.id === tgt && !i.isAbility);
    return spell ? dlog(counterSpell(state, spell), spell.card.uncounterable ? `${card.name} does nothing.` : `${card.name} counters ${spell.card.name}.`, 'effect') : state;
  },
  /** Mirri's Guile: "look at the top three cards of your library, then put them back in any order." The AI leaves them as they are. */
  lookTop: (state, _, { card, caster, amount }) => (caster === 'p' && state[caster].lib.length ? askLibraryOrder(state, { cardName: card.name, sourceCardId: card.iid, who: caster, looked: amount, placed: [], noShuffle: true }) : state),
  /** Mulch: "Reveal the top four cards of your library. Put all land cards revealed this way into your hand and the rest into your graveyard." */
  sortTop(state, _, { card, caster, amount }) {
    const top = state[caster].lib.slice(0, amount);
    const ns = dlog(state, `${card.name}: ${caster} reveals ${top.map(c => c.name).join(', ') || 'nothing'}.`, 'effect');
    return top.reduce((s, c) => zMove(s, c.iid, caster, caster, isLand(c) ? 'hand' : 'gy'), ns);
  },
  /** Survival of the Fittest */
  tutorCreature: (state, _, { card, caster }) => askLater(state, 'searchLand', { source: card, who: caster, to: 'hand', left: 1, creature: true }),
  /** Reap: "up to X target cards", X being the black permanents of the opponent. SIMPLIFICATION: they are chosen as this resolves. */
  reap: (state, _, { card, caster }) => askLater(state, 'reap', { source: card, who: caster, left: state[foeOf(caster)].bf.filter(c => hasColor(c, 'B')).length }),
  /** Resuscitate: "Until end of turn, creatures you control gain ..." */
  lend: (state, { to, ability }, { card, caster }) => dlog(groupOf(state, to, { card, caster }).reduce((s, c) => buffed(s, c.iid, { sideAbility: ability }), state), `${card.name}: creatures gain an ability until end of turn.`, 'effect'),
  /** Duct Crawler: "Target creature can't block this creature this turn." */
  cantBlockSource: (state, _, { card, tgt }) => (getBF(state, tgt) ? dlog(buffed(state, tgt, { cantBlockIid: card.iid }), `${getBF(state, tgt).name} can't block ${card.name} this turn.`, 'effect') : state),
  /** Fighting Chance: "For each blocking creature, flip a coin. If you win the flip, prevent all combat damage that would be dealt by that creature this turn." */
  flipForBlockers: (state, _, { card, caster }) => everyone(state).filter(c => isCre(c) && c.blocking != null).reduce((before, c) => {
    const [s, won] = flipFor(before, caster, card.name);
    return won ? dlog(altered(s, c.iid, () => ({ preventCombatDamageDealt: true })), `${card.name}: ${caster} wins the flip. ${c.name} deals no combat damage this turn.`, 'effect')
      : dlog(s, `${card.name}: ${caster} loses the flip for ${c.name}.`, 'effect');
  }, state),
  noRegeneration: (state, _, { card, tgt }) => (getBF(state, tgt) ? dlog(altered(state, tgt, () => ({ cantRegenerateThisTurn: true, regenerating: false })), `${card.name}: ${getBF(state, tgt).name} can't be regenerated this turn.`, 'effect') : state),
  /** Deadshot: the first target becomes tapped and deals damage equal to its power to the second. */
  deadshot(state, _, { caster, aimed: [shooterIid, preyIid], targets }) {
    const shooter = targets.includes(shooterIid) && getBF(state, shooterIid);
    if (!shooter) return state;
    const tapped = shooter.tapped ? state : tapPermanent(state, shooter.controller, shooterIid);
    const power = getPow(shooter, state);
    return targets.includes(preyIid) && power > 0 ? burn(dlog(tapped, `${caster} has ${shooter.name} shoot ${getBF(state, preyIid).name}.`, 'effect'), shooter, preyIid, power) : tapped;
  },
  /** Mogg Assassin. SIMPLIFICATION: the opponent chooses their target as this resolves. */
  assassinate: (state, _, { card, caster, tgt }) => askLater(state, 'assassinate', { source: card, who: foeOf(caster), first: tgt }),
  /** Mogg Infestation: tokens for each creature that died, and not for one that was regenerated or exiled. */
  infest(state, { token, amount: each }, { card, tgt }) {
    const doomed = state[tgt].bf.filter(isCre);
    const ns = doomed.reduce((s, c) => (getBF(s, c.iid) ? destroyIfAble(s, getBF(s, c.iid), card) : s), state);
    const died = doomed.filter(c => !getBF(ns, c.iid) && (c.isToken || inGraveyard(ns, c.iid))).length;
    return died ? createToken(ns, token, died * each, tgt, card.iid) : ns;
  },
  /** "Whenever a creature enters, that creature's controller may have it deal damage equal to its power to any target of their choice." */
  pandemonium(state, _, { card, event }) {
    const c = getBF(state, event.cardId) ?? inGraveyard(state, event.cardId)?.card.lastForm;
    const power = c ? getPow(c, state) : 0;
    return power > 0 ? askLater(state, 'aimTrigger', { source: card, who: c.controller, event,
      script: { aim: 'any', may: true, ask: `you may choose a target for ${power} damage from ${c.name}`, steps: [{ op: 'damage', to: 'target', amount: power, from: c }] } }) : state;
  },
  /** Paroxysm: "that player reveals the top card of their library. If that card is a land card, destroy that creature. Otherwise, it gets +3/+3 until end of turn." */
  paroxysm(state, _, { card }) {
    const c = permanentOf(state, 'host', { card });
    const top = c && state[c.controller].lib[0];
    if (!top) return state;
    const ns = dlog(state, `${card.name}: ${c.controller} reveals ${top.name}.`, 'effect');
    return isLand(top) ? destroyIfAble(ns, c, card) : dlog(buffed(ns, c.iid, { power: 3, toughness: 3 }), `${c.name} gets +3/+3 until end of turn.`, 'effect');
  },
  /** Rathi Dragon: "sacrifice it unless you sacrifice two Mountains." */
  sacrificeUnless: (state, { land }, { card, caster, amount }) => (getBF(state, card.iid) ? askLater(state, 'sacrificeUnless', { source: card, who: caster, land, left: amount }) : state),
  /** Shocker: "that player discards all the cards in their hand, then draws that many cards." */
  newHand(state, { who = 'target' }, { card, caster, tgt, event }) {
    const w = playerOf(who, { caster, tgt, event });
    const { hand } = state[w];
    const ns = hand.reduce((s, c) => discardCard(s, w, c.iid, { cause: 'effect', sourceName: card.name }), state);
    return hand.length ? drawD(dlog(ns, `${card.name}: ${w} discards their hand and draws ${hand.length} card(s).`, 'effect'), w, hand.length) : state;
  },
  /** Starke of Rath: "Destroy target artifact or creature. That permanent's controller gains control of Starke." */
  destroyAndDefect(state, _, { card, tgt }) {
    const c = getBF(state, tgt);
    const ns = destroyIfAble(state, c, card);
    const self = getBF(ns, card.iid);
    return self && self.controller !== c.controller ? dlog(changeControl(ns, self.iid, c.controller, null), `${c.controller} gains control of ${self.name}.`, 'effect') : ns;
  },
  /** Sacred Ground: the land of the event comes back from its owner's graveyard. */
  returnLost(state, _, { card, event }) {
    const found = inGraveyard(state, event.cardIid);
    return found ? dlog(zMove(state, event.cardIid, found.owner, found.owner, 'bf'), `${card.name} returns ${found.card.name} to the battlefield.`, 'effect') : state;
  },
  /** "The next time a source of your choice would deal damage to target creature this turn, prevent that damage." Without `to`, it is for damage to anybody (Penance). */
  guard: (state, { to, colors }, { card, caster, tgt }) => askLater(state, 'guardSource', { source: card, who: caster, guard: { ...(to && { iid: tgt }), colors } }),
  /** Kor Chant: what a source of your choice would deal to the first target this turn, it deals to the second. */
  chant: (state, { first }, { card, caster, tgt }) => askLater(state, 'guardSource', { source: card, who: caster, guard: { iid: first, to: tgt } }),
  /** Hidden Retreat: the target is a spell. */
  mute(state, _, { card, tgt }) {
    const spell = state.stack.find(i => i.id === tgt).card;
    return dlog({ ...state, turnState: { ...state.turnState, muted: [...(state.turnState.muted ?? []), { iid: spell.iid, by: card.name }] } }, `${card.name}: ${spell.name} deals no damage this turn.`, 'effect');
  },
  /** Oracle en-Vec: the target picks which of their creatures attack on their next turn. */
  giveOrders: (state, _, { card, tgt }) => askLater(state, 'orders', { source: card, who: tgt }),
  preventCombat: (state, _, { card }) => dlog({ ...state, fogActive: true }, `${card.name}: combat damage is prevented this turn.`, 'effect'),
  /** Spike Cannibal: all +1/+1 counters from all creatures. */
  gatherCounters(state, _, { card }) {
    if (!getBF(state, card.iid)) return state;
    const givers = everyone(state).filter(c => isCre(c) && c.iid !== card.iid && c.counters?.P1P1 > 0);
    const bare = givers.reduce((s, c) => addCounters(s, c.iid, 'P1P1', -c.counters.P1P1), state);
    const n = givers.reduce((sum, c) => sum + c.counters.P1P1, 0);
    return checkDeath(dlog(addCounters(bare, card.iid, 'P1P1', n), `${card.name} takes ${n} +1/+1 counter(s).`, 'effect'));
  },
  /** "Another target creature". SIMPLIFICATION: it is chosen as this resolves, not with the first target. */
  thenAim: (state, { aim, steps, ask }, { card, caster, tgt }) => askLater(state, 'aimTrigger', { source: card, who: caster, script: { aim, steps: steps.map(s => (s.op === 'chant' || s.op === 'donate' ? { ...s, first: tgt } : s)), ask, not: tgt } }),
  loseKeyword(state, { keyword }, { card, tgt }) {
    const c = getBF(state, tgt);
    return c ? dlog(buffed(state, tgt, { ...without([keyword]), removeKeywords: [keyword] }),`${card.name}: ${c.name} loses ${keyword.toLowerCase().replace('_', ' ')} until end of turn.`, 'effect') : state;
  },
  pump(state, { to, power: printed = 0, toughness: thick = 0 }, { card, caster, tgt, xVal, event }) {
    const signed = n => (n < 0 ? `${n}` : `+${n}`);
    // Hatred, the Seers of Urza's block; War Dance counts the verse counters it had.
    const ofX = n => (n === 'x' ? xVal ?? 0 : n === '-x' ? -(xVal ?? 0) : n?.counters ? (getBF(state, card.iid) ?? card).counters?.[n.counters] ?? 0 : n);
    const power = ofX(printed);
    const toughness = ofX(thick);
    if (to?.each) {
      const all = groupOf(state, to, { card, caster, tgt });
      return checkDeath(dlog(all.reduce((s, c) => buffed(s, c.iid, { power, toughness }), state), `${card.name}: ${all.length} creature(s) get ${signed(power)}/${signed(toughness)} until end of turn.`, 'effect'));
    }
    const c = permanentOf(state, to, { card, tgt, event });
    if (!c) return state;
    return checkDeath(dlog(buffed(state, c.iid, { power, toughness }), `${c.name} gets ${signed(power)}/${signed(toughness)} until end of turn.`, 'effect'));
  },
  grantKeyword(state, { to, keyword }, { card, caster, tgt }) {
    if (to?.each) return dlog(groupOf(state, to, { caster, tgt }).reduce((s, c) => buffed(s, c.iid, { keywords: [keyword] }), state), `${card.name} gives ${keyword.toLowerCase().replace('_', ' ')} until end of turn.`, 'effect');
    const c = getBF(state, to === 'self' ? card.iid : tgt);
    return c ? dlog(buffed(state, c.iid, { keywords: [keyword] }), `${c.name} gains ${keyword.toLowerCase().replace('_', ' ')} until end of turn.`, 'effect') : state;
  },
  addCounters(state, { to, counter }, { card, caster, tgt, amount }) {
    if (to?.each) return checkDeath(dlog(groupOf(state, to, { card, caster, tgt }).reduce((s, x) => addCounters(s, x.iid, counter, amount), state), `${card.name} puts counters on creatures.`, 'effect')); // Titania's Boon
    const c = permanentOf(state, to, { card, tgt });
    return c ? checkDeath(dlog(addCounters(state, c.iid, counter, amount), `${c.name} gets ${amount} ${counter} counter(s).`, 'effect')) : state;
  },
  /** Academy Rector: "you may exile it. If you do, search your library for an enchantment card". */
  rector(state, _, { card, caster }) {
    const found = inGraveyard(state, card.iid);
    return found ? askLater(dlog(zMove(state, card.iid, found.owner, found.owner, 'exile'), `${card.name} is exiled.`, 'effect'), 'searchLand', { source: card, who: caster, to: 'bf', left: 1, type: 'Enchantment', may: true }) : state;
  },
  catastrophe: (state, _, { card, caster }) => askLater(state, 'catastrophe', { source: card, who: caster }),
  /** "Exile target nontoken permanent, then return it to the battlefield under its owner's control." */
  flicker(state, { to }, ctx) {
    const c = permanentOf(state, to, ctx);
    if (!c) return state;
    const owner = c.owner ?? c.controller;
    const gone = dlog(zMove(state, c.iid, c.controller, owner, 'exile'), `${ctx.card.name} flickers ${c.name}.`, 'effect');
    return arrive(gone, c.iid, owner, 'exile');
  },
  /** "Return all basic land cards from all graveyards to the battlefield tapped under their owners' control." */
  planarBirth: (state, _, { card }) => ['p', 'o'].reduce((ns, w) => state[w].gy.filter(c => isLand(c) && c.subtype?.startsWith('Basic'))
    .reduce((s, c) => altered(zMove(s, c.iid, w, w, 'bf'), c.iid, () => ({ tapped: true })), ns), dlog(state, `${card.name} returns the basic lands.`, 'effect')),
  replenish: (state, _, { card, caster }) => state[caster].gy.filter(isEnch)
    .reduce((s, c) => arrive(s, c.iid, caster, 'gy'), dlog(state, `${card.name} returns the enchantments.`, 'effect')),
  /** Remembrance: a card with the name of the creature that died. */
  fetchDead(state, _, { card, caster, event }) {
    const name = inGraveyard(state, event?.cardId)?.card.name ?? event?.name;
    return name ? askLater(state, 'searchLand', { source: card, who: caster, to: 'hand', left: 1, named: name, may: true }) : state;
  },
  /** "Until end of turn, target creature loses all abilities and has base power and toughness 0/1." */
  humble(state, { to }, ctx) {
    const c = permanentOf(state, to, ctx);
    if (!c) return state;
    const bare = becomes(state, c.iid, { layer: 6, wipeAbilities: true });
    return checkDeath(dlog(becomes(bare, c.iid, { layer: '7b', setPower: 0, setToughness: 1 }), `${ctx.card.name}: ${c.name} is a 0/1 without abilities until end of turn.`, 'effect'));
  },
  /** Soul Sculptor. It ends when a creature spell is cast: see CAST_SPELL. */
  petrify(state, { to }, ctx) {
    const c = permanentOf(state, to, ctx);
    if (!c) return state;
    const stone = changedForGood(state, c.iid, { layer: 4, setTypes: ['Enchantment'] }, 'petrified');
    return checkDeath(dlog(changedForGood(stone, c.iid, { layer: 6, wipeAbilities: true }, 'petrifiedMute'), `${ctx.card.name}: ${c.name} becomes an enchantment.`, 'effect'));
  },
  // -- Blue cards of Urza's block --
  /** Academy Researchers (an Aura from hand) and Iridescent Drake (from a graveyard): it arrives on this creature. */
  dressSelf: (state, { from }, { card, caster }) => askLater(state, 'dressSelf', { source: card, who: caster, from }),
  /** Anthroplasm: "Remove all +1/+1 counters from this creature and put X +1/+1 counters on it." */
  resize(state, _, { card, amount }) {
    const c = getBF(state, card.iid);
    return c ? checkDeath(dlog(addCounters(state, c.iid, 'P1P1', amount - (c.counters?.P1P1 ?? 0)), `${c.name} now has ${amount} +1/+1 counter(s).`, 'effect')) : state;
  },
  /** Aura Flux: in each player's upkeep, their other enchantments cost {2} or go. */
  auraFlux: (state, _, { card, event }) => state[event.activePlayer].bf.filter(c => isEnch(c) && c.iid !== card.iid)
    .reduce((s, c) => askLater(s, 'keepOrSacrifice', { source: card, who: event.activePlayer, mana: '2', iid: c.iid }), state),
  /** Pendrell Flux: "sacrifice this creature unless you pay its mana cost". */
  hostToll(state, _, { card, event }) {
    const host = everyone(state).find(c => c.enchantments?.some(e => e.iid === card.iid));
    return host ? askLater(state, 'keepOrSacrifice', { source: card, who: event.activePlayer, mana: String(host.cost ?? '').replace(/[{}]/g, '') || '0', iid: host.iid }) : state;
  },
  /** Aura Thief: "you gain control of all enchantments. (You don't get to move Auras.)" */
  stealEnchantments: (state, _, { card, caster }) => everyone(state).filter(c => isEnch(c) && c.controller !== caster && !c.subtype?.includes('Aura'))
    .reduce((s, c) => changeControl(s, c.iid, caster, null), dlog(state, `${card.name}: ${caster} takes control of the enchantments.`, 'effect')),
  curfew: (state, _, { card, caster }) => askLater(state, 'curfew', { source: card, players: [caster, foeOf(caster)] }),
  /** Disappear: the enchanted creature and the Aura go back together. */
  disappear(state, _, { card }) {
    const host = everyone(state).find(c => c.enchantments?.some(e => e.iid === card.iid));
    return [card.iid, host?.iid].map(iid => getBF(state, iid)).filter(Boolean)
      .reduce((s, c) => zMove(s, c.iid, c.controller, c.owner ?? c.controller, 'hand'), dlog(state, `${card.name} returns to hand.`, 'effect'));
  },
  donate(state, { first }, { card, tgt }) {
    const c = getBF(state, tgt);
    return c ? dlog(changeControl(state, c.iid, first, null), `${card.name}: ${first} gains control of ${c.name}.`, 'effect') : state;
  },
  /** "Creatures and lands target opponent controls don't untap during their next untap step." */
  exhaust: (state, _, { card, tgt }) => state[tgt].bf.filter(c => isCre(c) || isLand(c))
    .reduce((s, c) => altered(s, c.iid, () => ({ skipNextUntap: true })), dlog(state, `${card.name}: ${tgt}'s creatures and lands stay tapped.`, 'effect')),
  skipDraw: (state, _, { card, tgt }) => dlog({ ...state, [tgt]: { ...state[tgt], skipNextDraw: true } }, `${card.name}: ${tgt} skips their next draw step.`, 'effect'),
  drake: (state, _, { card, caster }) => askLater(state, 'drake', { source: card, who: caster }),
  /** Rayne: "you may draw a card. You may draw an additional card if Rayne is enchanted." */
  rayne: (state, _, { card, caster }) => drawD(state, caster, getBF(state, card.iid)?.enchantments?.length ? 2 : 1),
  showAndTell: (state, _, { card, caster }) => askLater(state, 'showAndTell', { source: card, players: [caster, foeOf(caster)] }),
  peekHand: (state, _, { card, caster }) => askLater(state, 'peekHand', { source: card, who: caster }),
  tinker: (state, _, { card, caster }) => askLater(state, 'searchLand', { source: card, who: caster, to: 'bf', left: 1, type: 'Artifact' }),
  /** "Discard all the cards in your hand, then draw that many cards." */
  winds(state, _, { card, caster }) {
    const hand = state[caster].hand;
    return drawD(hand.reduce((s, c) => discardCard(s, caster, c.iid, { cause: 'effect', sourceName: card.name }), state), caster, hand.length);
  },
  turnabout: (state, _, { card, caster, tgt }) => askLater(state, 'turnabout', { source: card, who: caster, target: tgt }),
  // -- Black cards of Urza's block --
  /** Apprentice Necromancer: the creature comes back with haste and is sacrificed at the next end step. */
  necromancy(state, _, { card, caster, tgt }) {
    const found = inGraveyard(state, tgt);
    if (!found) return state;
    const ns = dlog(zMove(state, tgt, found.owner, caster, 'bf'), `${card.name} returns ${found.card.name}.`, 'effect');
    return altered(changedForGood(ns, tgt, { layer: 6, addKeywords: ['HASTE'] }), tgt, () => ({ sacrificeAtNextEnd: true }));
  },
  /** Diabolic Servitude: the enchantment remembers what it brought back. */
  enthrall(state, _, { card, caster, tgt }) {
    const found = inGraveyard(state, tgt);
    if (!found || !getBF(state, card.iid)) return state;
    const ns = dlog(zMove(state, tgt, found.owner, caster, 'bf'), `${card.name} returns ${found.card.name}.`, 'effect');
    return altered(ns, card.iid, () => ({ raisedIid: tgt }));
  },
  servitudeEnds(state, _, { card }) {
    const self = getBF(state, card.iid);
    const dead = self && inGraveyard(state, self.raisedIid);
    if (!self) return state;
    const ns = dead ? zMove(state, self.raisedIid, dead.owner, dead.owner, 'exile') : state;
    return dlog(zMove(ns, self.iid, self.controller, self.owner ?? self.controller, 'hand'), `${self.name} returns to hand.`, 'effect');
  },
  servitudeLeaves(state, _, { card, event }) {
    const c = getBF(state, card.raisedIid ?? event?.leaver?.raisedIid);
    return c ? dlog(zMove(state, c.iid, c.controller, c.owner ?? c.controller, 'exile'), `${card.name}: ${c.name} is exiled.`, 'effect') : state;
  },
  /** Engineered Plague: "As this enchantment enters, choose a creature type." */
  chooseType: (state, _, { card, caster }) => askLater(state, 'plagueType', { source: card, who: caster }),
  exhume: (state, _, { card, caster }) => askLater(state, 'exhume', { source: card, players: [caster, foeOf(caster)] }),
  /** Ill-Gotten Gains: "Each player discards their hand, then returns up to three cards from their graveyard to their hand." */
  illGotten(state, _, { card, caster }) {
    const emptied = [caster, foeOf(caster)].reduce((s, w) => s[w].hand.reduce((t, c) => discardCard(t, w, c.iid, { cause: 'effect', sourceName: card.name }), s), state);
    return askLater(emptied, 'illGotten', { source: card, players: [caster, foeOf(caster)], left: 3 });
  },
  /** No Rest for the Wicked */
  restless(state, _, { card, caster }) {
    const fell = state.turnState.fell ?? [];
    return state[caster].gy.filter(c => fell.includes(c.iid))
      .reduce((s, c) => dlog(zMove(s, c.iid, caster, caster, 'hand'), `${card.name} returns ${c.name}.`, 'effect'), state);
  },
  snatch: (state, _, { card, caster }) => askLater(state, 'snatch', { source: card, who: caster }),
  /** Body Snatcher dying: it is exiled, and the chosen creature card returns. */
  snatchBack(state, _, { card, caster, tgt }) {
    const self = inGraveyard(state, card.iid);
    const found = inGraveyard(state, tgt);
    if (!self || !found || tgt === card.iid) return state;
    return dlog(zMove(zMove(state, card.iid, self.owner, self.owner, 'exile'), tgt, found.owner, caster, 'bf'), `${card.name} returns ${found.card.name}.`, 'effect');
  },
  muck: state => ({ ...state, turnState: { ...state.turnState, muck: (state.turnState.muck ?? 0) + 1 } }),
  /** Carrion Beetles: "Exile up to three target cards from a single graveyard." The cards are chosen as this resolves. */
  beetles: (state, _, { card, caster, tgt }) => askLater(state, 'beetles', { source: card, who: caster, from: tgt, left: 3 }),
  /** Contamination: "sacrifice this enchantment unless you sacrifice a creature." */
  contaminationToll: (state, _, { card, caster }) => askLater(state, 'contaminationToll', { source: card, who: caster }),
  /** Phyrexian Negator: "sacrifice that many permanents." */
  forfeit: (state, _, { card, caster, amount }) => askLater(state, 'forfeit', { source: card, who: caster, left: amount }),
  doomAfterCombat: (state, _, { card }) => (getBF(state, card.iid)
    ? { ...state, turnState: { ...state.turnState, endOfCombatDestroy: [...new Set([...(state.turnState.endOfCombatDestroy ?? []), card.iid])] } } : state),
  /** Victimize: "Sacrifice a creature. If you do, return the chosen cards to the battlefield tapped." */
  victimize: (state, _, { card, caster, targets }) => askLater(state, 'victimize', { source: card, who: caster, iids: targets }),
  /** Tainted Aether: the entering creature's controller sacrifices a creature or land. */
  taint: (state, _, { card, event }) => askLater(state, 'taint', { source: card, who: playerOfEvent(event) }),
  // -- Red cards of Urza's block --
  /** "Creatures without flying can't block this turn." */
  falter: (state, _, { card }) => dlog({ ...state, turnState: { ...state.turnState, falter: true } }, `${card.name}: creatures without flying can't block this turn.`, 'effect'),
  gamble: (state, _, { card, caster }) => askLater(state, 'gamble', { source: card, who: caster }),
  /** Goblin Lackey and Sneak Attack: "You may put a creature card from your hand onto the battlefield." */
  putFromHand: (state, { subtype, creature, artifact, sneak }, { card, caster }) => askLater(state, 'putFromHand', { source: card, who: caster, subtype, creature, artifact, sneak }),
  /** Scrying Glass: a number and a color, and the opponent's hand. */
  scryingGlass: (state, _, { card, caster }) => askLater(state, 'glassNumber', { source: card, who: caster }),
  // The artifacts and lands of Urza's block.
  /** Angel's Trumpet: the creatures that did not attack are tapped, and their controller takes that much damage. */
  trumpet(state, _, { card, event }) {
    const who = event.activePlayer;
    const idle = state[who].bf.filter(c => isCre(c) && !c.tapped && !c.attackedThisTurn);
    const tapped = idle.reduce((s, c) => tapPermanent(s, who, c.iid), state);
    return idle.length ? hurt(dlog(tapped, `${card.name} taps ${idle.length} creature(s).`, 'effect'), who, idle.length, card.name, { sourceIid: card.iid }) : tapped;
  },
  regrowEnchantments: (state, _, { card, caster }) => state[caster].gy.filter(isEnch)
    .reduce((s, c) => zMove(s, c.iid, caster, caster, 'hand'), dlog(state, `${card.name} returns enchantment cards.`, 'effect')),
  /** Damping Engine: a permanent is sacrificed to ignore it until end of turn. */
  ignoreDamping: (state, _, { card, caster }) => askLater(state, 'undamp', { source: card, who: caster }),
  discardHand: (state, _, { card, caster }) => state[caster].hand.reduce((s, c) => discardCard(s, caster, c.iid, { cause: 'effect', sourceName: card.name }), state),
  /** Karn: a noncreature artifact becomes a creature as big as its mana value, until end of turn. */
  awakenArtifact(state, _, { card, tgt }) {
    const c = getBF(state, tgt);
    return c ? dlog(becomeCreature(state, c.iid, { addTypes: ['Artifact', 'Creature'] }, c.cmc ?? 0, c.cmc ?? 0), `${card.name}: ${c.name} becomes a ${c.cmc ?? 0}/${c.cmc ?? 0} creature.`, 'effect') : state;
  },
  /** Lifeline: the creature card returns at the beginning of the next end step. */
  lifeline: (state, _, { event }) => ({ ...state, turnState: { ...state.turnState, lifelines: [...(state.turnState.lifelines ?? []), event.cardId] } }),
  blossom: (state, _, { card, caster, amount }) => (amount > 0 ? askLater(state, 'carpet', { source: { ...card, iid: `${card.iid}-petals` }, who: caster, amount }) : state),
  mayAttack: (state, _, { card }) => (getBF(state, card.iid) ? altered(state, card.iid, () => ({ attacksAsThoughTurn: state.turn })) : state),
  /** Noetic Scales: creatures with more power than their controller has cards go back to their owners. */
  weigh(state, _, { card, event }) {
    const who = event.activePlayer;
    const heavy = state[who].bf.filter(c => isCre(c) && getPow(c, state) > state[who].hand.length);
    return heavy.reduce((s, c) => zMove(s, c.iid, who, c.owner ?? who, 'hand'), heavy.length ? dlog(state, `${card.name} returns ${heavy.map(c => c.name).join(', ')}.`, 'effect') : state);
  },
  payAnyLife: (state, _, { card, caster }) => (getBF(state, card.iid) ? askLater(state, 'anyLife', { source: card, who: caster }) : state),
  minion(state, _, { card, caster }) {
    const size = card.lifePaid ?? 0;
    return checkDeath(createToken(state, 'phyrexian_minion', 1, caster, card.iid, { power: size, toughness: size }));
  },
  /** Powder Keg: each artifact and creature whose mana value is the number of fuse counters it had. */
  keg(state, _, { card, amount }) {
    const doomed = everyone(state).filter(c => (isArt(c) || isCre(c)) && (c.cmc ?? 0) === amount);
    return doomed.reduce((s, c) => (getBF(s, c.iid) ? destroyIfAble(s, getBF(s, c.iid), card) : s), dlog(state, `${card.name} destroys what has mana value ${amount}.`, 'effect'));
  },
  /** Purging Scythe: 2 damage to the creature with the least toughness. Its controller chooses among the tied. */
  scythe(state, _, { card, caster }) {
    const all = everyone(state).filter(isCre);
    const least = Math.min(...all.map(c => getTou(c, state)));
    const tied = all.filter(c => getTou(c, state) === least);
    if (tied.length < 2) return tied.length ? hurtCreature(state, tied[0].iid, 2, card.name, { sourceIid: card.iid }) : state;
    return askLater(state, 'scythe', { source: card, who: caster, tied: tied.map(c => c.iid) });
  },
  /** Temporal Aperture: the top card may be played at any time its type allows this turn, while it stays on top. */
  aperture: (state, _, { card, caster }) => {
    const lib = shuffle(state[caster].lib);
    const aperture = lib.length ? { iid: lib[0].iid, turn: state.turn } : undefined;
    const shuffled = { ...state, [caster]: { ...state[caster], lib, aperture } };
    return lib.length ? dlog(shuffled, `${card.name}: ${caster} reveals ${lib[0].name}.`, 'effect') : shuffled;
  },
  recycleGraveyard(state, _, { card, tgt }) {
    const moved = state[tgt].gy.reduce((s, c) => zMove(s, c.iid, tgt, tgt, 'lib'), state);
    return dlog({ ...moved, [tgt]: { ...moved[tgt], lib: shuffle(moved[tgt].lib) } }, `${card.name}: ${tgt} shuffles their graveyard into their library.`, 'effect');
  },
  feedCard: (state, _, { card, caster }) => (getBF(state, card.iid) ? askLater(state, 'feedCard', { source: card, who: caster }) : state),
  /** Smokestack: the player whose upkeep it is sacrifices a permanent for each soot counter. */
  smoke(state, _, { card, event }) {
    const soot = getBF(state, card.iid)?.counters?.SOOT ?? 0;
    return soot ? askLater(state, 'smoke', { source: card, who: event.activePlayer, left: soot }) : state;
  },
  umbilicus: (state, _, { card, event }) => askLater(state, 'umbilicus', { source: card, who: event.activePlayer }),
  // The green cards of Urza's block.
  /** Argothian Wurm: "any player may sacrifice a land", the player whose turn it is first. */
  anyoneSacrificesLand: (state, _, { card, caster }) => (getBF(state, card.iid) ? askLater(state, 'wurm', { source: card, who: state.active, owner: caster, next: true }) : state),
  /** Carpet of Flowers: once each turn, as much mana of one color as the opponent has Islands. */
  carpet(state, _, { card, caster }) {
    const islands = state[foeOf(caster)].bf.filter(c => isLandOf(c, 'Island')).length;
    return !islands || state.turnState.carpets?.includes(card.iid) ? state : askLater(state, 'carpet', { source: card, who: caster, amount: islands });
  },
  enchantmentsToTop: (state, _, { card }) => everyone(state).filter(isEnch).reduce((s, c) => {
    if (!getBF(s, c.iid)) return s; // An Aura that left with its permanent.
    const owner = c.owner ?? c.controller;
    const moved = zMove(s, c.iid, c.controller, owner, 'lib');
    const { lib } = moved[owner];
    const top = lib.find(x => x.iid === c.iid);
    return top ? { ...moved, [owner]: { ...moved[owner], lib: [top, ...lib.filter(x => x !== top)] } } : moved;
  }, dlog(state, `${card.name} puts the enchantments on top of their owners' libraries.`, 'effect')),
  pastBlockers: (state, _, { card }) => (getBF(state, card.iid)
    ? dlog(buffed(state, card.iid, { asUnblocked: true }), `${card.name} will deal its damage to the player.`, 'effect') : state),
  mayDraw: (state, { who = 'caster' }, { card, caster, tgt, event }) => askLater(state, 'mayDraw', { source: card, who: playerOf(who, { caster, tgt, event }) ?? caster }),
  gamekeeper: (state, _, { card, caster }) => gamekeeper(state, card, caster),
  sacrificeEnchantmentOrSelf: (state, _, { card, caster }) => (getBF(state, card.iid) ? askLater(state, 'feedWurm', { source: card, who: caster }) : state),
  /** Pattern of Rebirth: the search is by the player who controlled the creature. */
  rebirth: (state, _, { card, caster }) => askLater(state, 'searchLand', { source: card, who: card.hostController ?? caster, to: 'bf', left: 1, creature: true, may: true }),
  clearFungus: state => everyone(state).filter(c => c.counters?.FUNGUS)
    .reduce((s, c) => altered(s, c.iid, x => ({ counters: { ...x.counters, FUNGUS: 0 } })), state),
  /** Treefolk Mystic: "destroy all Auras attached to that creature." */
  stripAuras(state, _, { card, event }) {
    const other = getBF(state, event.blockerId === card.iid ? event.attackerId : event.blockerId);
    return (other?.enchantments ?? []).reduce((s, e) => (getBF(s, e.iid) ? destroyIfAble(s, getBF(s, e.iid), card) : s), state);
  },
  destroyHost(state, _, { card }) {
    const host = everyone(state).find(c => c.enchantments?.some(e => e.iid === card.iid));
    return host ? destroyIfAble(state, host, card) : state;
  },
  /** Goblin Welder: the artifact card is chosen as this resolves. */
  weld: (state, _, { card, caster, tgt }) => askLater(state, 'weld', { source: card, who: caster, target: tgt }),
  /** Incendiary: its controller chooses where the damage goes. */
  incendiary: (state, _, { card, caster }) => askLater(state, 'incendiary', { source: card, who: caster, amount: card.counters?.FUSE ?? 0 }),
  sacrificeLand: (state, { who }, { card, caster, tgt, event }) => askLater(state, 'loseLand', { source: card, who: playerOf(who, { caster, tgt, event }), left: 1 }),
  /** Electryte: its power in damage to each blocking creature. */
  shockBlockers(state, _, { card }) {
    const self = getBF(state, card.iid);
    return self ? hurtCreatures(state, everyone(state).filter(c => c.blocking != null), getPow(self, state), self) : state;
  },
  returnSelf: (state, _, { card }) => {
    const host = everyone(state).find(c => c.enchantments?.some(e => e.iid === card.iid));
    const aura = host?.enchantments.find(e => e.iid === card.iid);
    return aura ? dlog(zMove(state, card.iid, aura.controller ?? host.controller, aura.owner ?? aura.controller ?? host.controller, 'hand'), `${card.name} returns to hand.`, 'effect') : state;
  },
  meltdown: (state, _, { card, amount }) => everyone(state).filter(c => isArt(c) && (c.cmc ?? 0) <= amount)
    .reduce((s, c) => (getBF(s, c.iid) ? destroyIfAble(s, getBF(s, c.iid), card) : s), state),
  /** Molten Hydra. SIMPLIFICATION: the counters come off as the ability resolves. */
  hydraBurst(state, _, { card, tgt }) {
    const n = getBF(state, card.iid)?.counters?.P1P1 ?? 0;
    return n > 0 ? burn(altered(state, card.iid, c => ({ counters: { ...c.counters, P1P1: 0 } })), card, tgt, n) : state;
  },
  /** Parch: 2 damage to any target, or 4 to a blue creature. SIMPLIFICATION: a blue creature always gets the 4. */
  parch(state, _, { card, tgt }) {
    const c = getBF(state, tgt);
    return burn(state, card, tgt, c && isCre(c) && hasColor(c, 'U') ? 4 : 2);
  },
  /** "Assign their combat damage this turn as though they weren't blocked." */
  outmaneuver: (state, _, { card, targets }) => targets.reduce((s, iid) => (getBF(s, iid)
    ? dlog(buffed(s, iid, { asUnblocked: true }), `${card.name}: ${getBF(s, iid).name} will deal its damage as though it weren't blocked.`, 'effect') : s), state),
  /** Wake of Destruction: "Destroy target land and all other lands with the same name as that land." */
  razeNamed(state, _, { card, tgt }) {
    const name = getBF(state, tgt)?.name;
    return everyone(state).filter(c => isLand(c) && c.name === name).reduce((s, c) => (getBF(s, c.iid) ? destroyIfAble(s, getBF(s, c.iid), card) : s), state);
  },
  /** Wildfire: "Each player sacrifices four lands of their choice. Wildfire deals 4 damage to each creature." */
  wildfire: (state, _, { card, caster }) => askLater(state, 'wildfire', { source: card, players: [caster, foeOf(caster)], left: 4 }),
  // `noSpells` (Thran Turbine): colorless mana that can't be spent to cast spells.
  addMana(state, { mana, who = 'caster', noSpells }, { card, caster, event }) {
    const w = playerOf(who, { caster, event }); // Eladamri's Vineyard: the player whose main phase it is.
    const pool = { ...state[w].mana };
    for (const color of mana) pool[color] = (pool[color] || 0) + 1;
    return dlog({ ...state, [w]: { ...state[w], mana: pool, ...(noSpells && { noSpellMana: (state[w].noSpellMana ?? 0) + mana.length }) } }, `${card.name}: ${w} gets +${mana}.`, 'mana');
  },
  /** `doomed`: "Destroy it at the beginning of the next end step." (Hornet Cannon) */
  createToken(state, { token, doomed, fleeting, who = 'caster' }, { card, caster: own, tgt, amount, event }) {
    const caster = playerOf(who, { caster: own, tgt, event }); // Greener Pastures gives the other player theirs.
    const ns = createToken(state, token, amount, caster, card.iid);
    if (!doomed && !fleeting) return ns;
    // `fleeting`: Waylay's Knights are exiled at the next cleanup step.
    return ns[caster].bf.slice(state[caster].bf.length).reduce((s, c) => altered(s, c.iid, () => (fleeting ? { exileAtCleanup: true } : { destroyAtNextEnd: true })), ns);
  },
};

/** Everything that a trigger may be aimed at as it resolves, as [{ iid, name }]. */
export function aimsOf(state, aim, card, caster) {
  const { is, own, other } = BURIED[aim] ?? {};
  if (is) return ['p', 'o'].filter(w => !own || w === caster).flatMap(w => state[w].gy.filter(c => is(c) && !(other && c.iid === card.iid)));
  const players = ['any', 'player'].includes(aim) ? [foeOf(caster), caster].map(w => ({ iid: w, name: w === 'p' ? 'Player' : 'Opponent' })) : [];
  return [...players, ...everyone(state).filter(c => fits(state, aim, c.iid, card, caster) && canBeTarget(c, card, state))];
}

/** `aim` and `steps` are those of the spell, ability or trigger, not of the card. `event` is the payload of what set off a trigger. */
export function runScript(state, { steps, aim }, { card, caster, targets, xVal, paid, event, shares }) {
  const left = aim ? (targets ?? []).filter(id => fits(state, aim, id, card, caster)) : targets?.slice(0, 1) ?? [];
  if (aim && !left.length) return fizzles(state, card);
  const [tgt] = left;
  // Everything is counted first: a creature that the first step destroys still has its mana value for the second.
  const amounts = (steps ?? []).map(step => countOf(state, step.amount, { card, caster, tgt, xVal, paid, event }));
  const needsSource = (steps ?? []).findIndex(step => step.op === 'sacrificeSelf');
  return (steps ?? []).reduce((s, step, i) => {
    if (!OPS[step.op]) return dlog(s, `${card.name}: unknown script op ${step.op}.`, 'script-error');
    if (needsSource >= 0 && i > needsSource && !getBF(state, card.iid)) return s; // Nothing was sacrificed.
    // A step for the target is for each of them (Tidal Surge).
    // `aimed` are all targets as they were chosen, and `shares` how much damage each of them gets (Rolling Thunder).
    return (step.to === 'target' && left.length > 1 ? left : [tgt]).reduce((ns, id) => OPS[step.op](ns, step, { card, caster, tgt: id, targets: left, aimed: targets, amount: step.amount === 'share' ? shares?.[id] ?? 0 : amounts[i], xVal, paid, event }), s);
  }, state);
}
