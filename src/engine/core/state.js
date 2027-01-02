// src/engine/core/state.js
// Changing and reading the state: damage, life, moving cards, death, tapping and discarding.
// Part of DuelCore: see docs/DUELCORE_SPLIT_PLAN.md. Code outside src/engine imports from DuelCore.js.

import { computeCharacteristics } from '../layers.js';
import { everyone, hasColor, hasKw, inferSourceType, isArt, isColorless, isCre, isEnch, isLand, isLandOf, isLandOfKind, isLegendary, isWall } from './cardTypes.js';
import { curseOn } from './lands.js';
import { numberOn } from './numbers.js';
import KEYWORDS from '../../data/keywords.js';
import { COPIERS, altered, askLater, askWhatToCopy, createToken, drawnToRod, enterEffect, foeOf, gearOf, getLifeFloor, kismetTaps, neverBack, printedOf, randomTraits, ruinsOver, turnUp, whenCreatureDies, whenPermanentEnters, whenPermanentLeaves, withoutPrinted } from '../DuelCore.js';
import { sylvanReturn } from './turn.js';
import { getEffectiveBlockers, isBlocked } from './combat.js';
import { NO_PRIORITY_AFTER, auraCard, createPendingChoice, emitEvent, processTriggerQueue, stacksTriggers, takklemaggotDeathTrigger, trigger, triggerDamage } from './triggers.js';
import { counters, toCreature } from './effects.js';
import { PHASE } from '../phases.js';
import { canPay } from './mana.js';

// --- STATE QUERIES ------------------------------------------------------------

export function getBF(state, iid) {
return state.p.bf.find(c => c.iid === iid) || state.o.bf.find(c => c.iid === iid) || null;
}

export function getPow(c, state) {
  if (!state) {
    // No state: fall back to base printed value (used in pre-game card display).
    return Math.max(0, typeof c.power === 'number' ? c.power : 0);
  }
  return computeCharacteristics(c, state).power;
}

export function getTou(c, state) {
  if (!state) {
    return typeof c.toughness === 'number' ? c.toughness : 0;   // No floor — display callers handle it
  }
  return computeCharacteristics(c, state).toughness;
}

/**
 * Returns { power, toughness } suitable for UI display.
 * Sums eotBuffs and counter deltas WITHOUT requiring full state (no lord layer).
 * Used by FieldCard components so pumped P/T shows correctly.
 * For combat/SBE accuracy always use getPow(c, state) / getTou(c, state) instead.
 */
export function getDisplayPT(c) {
  const base_p = typeof c.power     === 'number' ? c.power     : 0;
  const base_t = typeof c.toughness === 'number' ? c.toughness : 0;
  let dp = base_p;
  let dt = base_t;
  for (const buff of (c.eotBuffs ?? [])) {
    dp += buff.power     ?? 0;
    dt += buff.toughness ?? 0;
  }
  const p1p1 = c.counters?.P1P1 ?? 0;
  const m1m1 = c.counters?.M1M1 ?? 0;
  dp += p1p1 - m1m1;
  dt += p1p1 - m1m1;
  return { power: Math.max(0, dp), toughness: dt };
}

/** High Treason: does this attacker attack its own controller? */
export const isTraitor = (state, iid) => Boolean(state.turnState?.traitors?.includes(iid));

/** Light of Day: "Black creatures can't attack or block." */
export const dazzled = (state, c) => everyone(state).some(x => x.dazzles && !x.abilitiesLost && hasColor(c, x.dazzles));

/** Monstrous Hound needs more lands than the other player has. */
export const outnumbered = (state, c) => Boolean(c.needsMoreLands && !c.abilitiesLost)
  && state[c.controller].bf.filter(isLand).length <= state[c.controller === 'p' ? 'o' : 'p'].bf.filter(isLand).length;

/** Song of Serenity: "Creatures that are enchanted can't attack or block." */
/**
 * How many there are, for mana that is counted: Gaea's Cradle, Serra's Sanctum, Priest of Titania.
 * `of`: 'creature', 'enchantment', a land type or creature type, or 'artifactInHand' (Metalworker).
 * SIMPLIFICATION: Metalworker's controller reveals all of their artifact cards.
 */
export const tally = (state, { of, everywhere }, who) => (of === 'artifactInHand' ? state[who].hand.filter(isArt) : (everywhere ? everyone(state) : state[who].bf)
  .filter(c => (of === 'creature' ? isCre(c) : of === 'enchantment' ? (c.typeEff ?? c.type ?? '').includes('Enchantment') : (c.subtypeEff ?? c.subtype ?? '').includes(of)))).length;
/** The mana that a permanent's own mana ability makes. */
export const manaFor = (card, state) => (card.manaPer ? (card.activated.mana ?? 'C').repeat(tally(state, card.manaPer, card.controller)) : card.activated.mana ?? '');
export const serene =(state, c) => Boolean(c.enchantments?.length) && everyone(state).some(x => x.calmsEnchanted && !x.abilitiesLost);

export function canBlockDuel(bl, at, defBf, state = null) {
// MTG rule 509.1a: blocking creatures must be untapped.
if (bl.tapped) return false;
if (state && everyone(state).some(x => x.noBlocks && !x.abilitiesLost)) return false; // Bedlam
if (state && serene(state, bl)) return false;
if (bl.shunsEnchantments && !bl.abilitiesLost && state && everyone(state).some(isEnch)) return false; // Wirecat
// Charging Rhino: "can't be blocked by more than one creature."
if (at.oneBlockerOnly && !at.abilitiesLost && Object.entries(state?.blockers ?? {}).some(([iid, attId]) => attId === at.iid && iid !== bl.iid)) return false;
// Trumpeting Armodon, Crashing Boars: one that has to block a creature blocks no other one instead, if it can block that one.
if (typeof bl.mustBlock === 'string' && at.iid !== bl.mustBlock && state?.attackers?.includes(bl.mustBlock)) {
  const named = everyone(state).find(c => c.iid === bl.mustBlock);
  if (named && canBlockDuel(bl, named, defBf, state)) return false;
}
if (state && dazzled(state, bl)) return false;
// Ydwen Efreet: lost the coin flip this combat -- can't block again this turn.
if (bl.cantBlockThisTurn) return false;
// Bouncing and Bubbling Beebles, and Metathran Elite
if (at.unblockableAgainst && !at.abilitiesLost && defBf.some(at.unblockableAgainst === 'artifact' ? isArt : isEnch)) return false;
if (at.unblockableWhileEnchanted && !at.abilitiesLost && at.enchantments?.length) return false;
if (curseOn(bl)) return false;
if (bl.cantBlock && !bl.abilitiesLost) return false; // Craven Giant
if (state?.turnState?.falter && !hasKw(bl, 'FLYING', state)) return false; // Falter
if (bl.eotBuffs?.some(b => b.cantBlockIid === at.iid)) return false; // Duct Crawler
// Monstrous Hound: "This creature can't block unless you control more lands than attacking player."
if (state && outnumbered(state, bl)) return false;
// Village in the Clouds: "It can only block creatures with flying."
if (bl.blocksOnlyFlyers && !bl.abilitiesLost && !hasKw(at, KEYWORDS.FLYING.id, state)) return false;
// High Treason: this one attacks its own controller, so only their creatures block it.
if (state && isTraitor(state, at.iid) && bl.controller !== at.controller) return false;
// Defensive Maneuvers: "Blockers ignore all evasion abilities this turn." Only what holds the blocker itself back counts.
if (state?.turnState?.noEvasion) return !(bl.cantBlockColor && hasColor(at, bl.cantBlockColor)) && !bl.enchantments?.some(e => e.mod?.cantBlock)
  && !bl.counters?.BRICK && !ruinsOver(state, bl) && !(bl.staticEffect === 'ironclawOrcs' && getPow(at, state) >= 2);
if (hasKw(at, KEYWORDS.FLYING.id, state) && !hasKw(bl, KEYWORDS.FLYING.id, state) && !hasKw(bl, KEYWORDS.REACH.id, state)) return false;
// Shadow: only such creatures block each other. Heartwood Dryad and Wall of Diffusion block them as well.
const lurks = hasKw(bl, KEYWORDS.SHADOW.id, state);
if (hasKw(at, KEYWORDS.SHADOW.id, state) ? !lurks && !(bl.blocksShadow && !bl.abilitiesLost) : lurks) return false;
// Support both string ("B") and array (["black"]) protection formats (S17.6)
const PROT_MAP = { black:'B', white:'W', blue:'U', red:'R', green:'G', colorless:'C' };
// Read protection through computeCharacteristics when state is available so that
// aura-granted protection (e.g. Ward cycle) is correctly enforced. Fall back to
// raw card field for callers that don't pass state.
const atProt = state ? computeCharacteristics(at, state).protection
                     : (Array.isArray(at.protection) ? at.protection : at.protection ? [at.protection] : []);
// Read color through computeCharacteristics when state is available so Layer-5
// color-setting effects (Kormus Bell: animated Swamps are black) are correctly
// enforced by protection/Fear, not just the printed .color. See docs/SYSTEMS.md S18.9.
const blColor = (state ? computeCharacteristics(bl, state).color : bl.color) ?? "";
// Only the attacker's protection matters. A creature with protection from black may block a black one.
if (atProt.some(q => blColor.includes(PROT_MAP[q] || q) || (q === 'artifact' && isArt(bl)) || (q === 'colorless' && !blColor))) return false;
// Shiva the Destroyer: "can't block white creatures."
if (bl.cantBlockColor && hasColor(at, bl.cantBlockColor)) return false;
if (bl.enchantments?.some(e => e.mod?.cantBlock)) return false; // Sanctuary
// Dream Prowler: "can't be blocked as long as it's attacking alone."
if (at.unblockableAlone && !at.abilitiesLost && state?.attackers?.every(iid => iid === at.iid)) return false;
// Bricklayer: "A creature with any brick counters on it can't block or be blocked." Ruin and Paxin's Helm
if (bl.counters?.BRICK || at.counters?.BRICK || (state && ruinsOver(state, bl))) return false;
if (state && !bl.subtype?.includes('Wall') && gearOf(state, at.iid).some(g => g.equip?.onlyWallsBlock)) return false;
// Invisibility: can only be blocked by Walls.
const atInvisible = at.enchantments?.some(e => e.mod?.invisibility);
if (atInvisible && !bl.subtype?.includes('Wall')) return false;
if (at.eotBuffs?.some(b => b.onlyWallsBlock) && !bl.subtype?.includes('Wall')) return false; // High Quickling
if (hasKw(at, KEYWORDS.FEAR.id, state) && !blColor.includes("B") && !isArt(bl)) return false;
// Unblockable EOT grant (e.g. Tawnos's Wand).
if (at.eotBuffs?.some(b => b.unblockable)) return false;
// Tower of Coireall: "can't be blocked by Walls this turn." Evil Eye of Orms-by-Gore: "can't be blocked except by Walls."
const isWall = Boolean((bl.subtypeEff ?? bl.subtype)?.includes('Wall'));
if (isWall && at.eotBuffs?.some(b => b.slipsPastWalls)) return false;
if (!isWall && at.mod?.blockedOnlyByWalls) return false;
// Seeker: "Enchanted creature can't be blocked except by artifact creatures
// and/or white creatures."
// Adapted from Card-Forge/forge (s/seeker.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (at.enchantments?.some(e => e.mod?.blockRestrictionArtifactOrWhite) && !blColor.includes("W") && !isArt(bl)) return false;
// LANDWALK: unblockable if defending player controls a land of the attacker's walk type.
// defBf is the defending player's battlefield (optional -- skipped if not provided).
// Keldon Walker "can block creatures as though those creatures didn't have landwalk."
const followsWalkers = bl.blocksLandwalkers && !bl.abilitiesLost;
if (!followsWalkers && hasKw(at, KEYWORDS.LANDWALK.id, state) && at.landwalkType && defBf) {
  if (defBf.some(c => isLandOf(c, at.landwalkType))) return false;
}
// Livonya Silone: "legendary landwalk" -- unblockable if defending player
// controls a legendary land (supertype match, not a land subtype match like
// the 5 basic walks below). isLegendary() already exists from the Legend
// Rule Infrastructure batch.
const homesick = followsWalkers || (Boolean(state) && (at.landwalkLegendary || at.landwalkChaotic) && computeCharacteristics(at, state).homesick);
if (at.landwalkLegendary && !homesick && !at.eotBuffs?.some(b => b.noLandwalk) && defBf && defBf.some(c => isLand(c) && isLegendary(c))) return false;
// Night Walker: "chaotic landwalk".
if (at.landwalkChaotic && !homesick && !at.abilitiesLost && !at.eotBuffs?.some(b => b.noLandwalk) && defBf?.some(c => isLandOfKind(c, "Chaotic"))) return false;
// Specific landwalk keywords (including those granted via lord effects through hasKw lord layer)
if (defBf && !followsWalkers) {
  const SPECIFIC_WALKS = [
    [KEYWORDS.MOUNTAINWALK.id, 'Mountain'],
    [KEYWORDS.FORESTWALK.id,   'Forest'],
    [KEYWORDS.ISLANDWALK.id,   'Island'],
    [KEYWORDS.SWAMPWALK.id,    'Swamp'],
    [KEYWORDS.PLAINSWALK.id,   'Plains'],
  ];
  // Gosta Dirk / Lord Magnus / Ur-Drago: "Creatures with X-walk can be
  // blocked as though they didn't have X-walk" -- a global nullification,
  // checked against both battlefields (not just the defender's), reusable
  // by any future landwalk-nullifier card via the same field.
  const nullifiedTypes = state
    ? new Set([...(state.p.bf || []), ...(state.o.bf || [])].flatMap(c => c.nullifiesLandwalk || []))
    : new Set();
  for (const [kw, sub] of SPECIFIC_WALKS) {
    if (nullifiedTypes.has(sub.toLowerCase())) continue;
    if (hasKw(at, kw, state) && defBf.some(c => isLandOf(c, sub))) return false;
  }
}
// Amrou Kithkin / Bog Rats / Elder Spawn: attacker-side "can't be blocked by
// ..." restrictions declared via card.mod. cantBlockedByPower and
// cantBlockedByWalls existed on cards.js entries but were never read anywhere
// until this check was added.
// Adapted from Card-Forge/forge (a/amrou_kithkin.txt, b/bog_rats.txt, e/elder_spawn.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (at.mod?.cantBlockedByPower !== undefined && getPow(bl, state) >= at.mod.cantBlockedByPower) return false;
if (at.mod?.cantBlockedByWalls && bl.subtype?.includes('Wall')) return false;
if (at.mod?.cantBlockedByArtifacts && isArt(bl)) return false; // Argothian Pixies
if (at.mod?.cantBlockedByColor && blColor.includes(at.mod.cantBlockedByColor)) return false;
if (at.mod?.cantBeBlocked) return false; // Phantom Warrior
// Elven Riders: "can't be blocked except by Walls and/or creatures with flying."
if (at.mod?.blockedOnlyByWallsAndFlyers && !bl.subtype?.includes('Wall') && !hasKw(bl, KEYWORDS.FLYING.id, state)) return false;
if (at.mod?.blockedOnlyByFlyers && !hasKw(bl, KEYWORDS.FLYING.id, state)) return false; // Treetop Rangers
// Ironclaw Orcs: "can't block creatures with power 2 or greater."
if (bl.staticEffect === 'ironclawOrcs' && getPow(at, state) >= 2) return false;
// Raging River: non-flying blockers can only block attackers on their pile's side.
// Flying blockers are unaffected. Unpiled post-divide entrants cannot block sided attackers.
if (at.riverSide && !hasKw(bl, KEYWORDS.FLYING.id, state)) {
  if (bl.riverPile !== at.riverSide) return false;
}
return true;
}

// --- STATE MUTATION HELPERS ---------------------------------------------------

export function dlog(s, text, type = "info") {
return { ...s, log: [...s.log.slice(-100), { text, type, turn: s.turn }] };
}

// Returns the battlefield permanent that should absorb damage described by `meta`
// instead of player `who`, or null if no redirection applies. General hook: any
// card can opt in by setting `damageRedirect: { from: <'artifacts'|'unblockedCreatures'> }`
// in its card-data entry; the redirect only applies while the permanent is untapped
// (both current cards -- Martyrs of Korlis, Veteran Bodyguard -- read "as long as
// this creature is untapped" on their Oracle text). No further engine changes are
// needed for future cards using this pattern, as long as they fit one of these two
// `from` shapes.
export function getDamageRedirectTarget(s, who, meta) {
  if (!meta) return null;
  // Shimian Night Stalker: "All damage that would be dealt to you this turn by target attacking creature is dealt to
  // this creature instead."
  const taking = s.turnState.damageTakers?.filter(t => t.who === who && t.sourceIid === meta.sourceIid).map(t => t.takerIid) ?? [];
  const taker = s[who].bf.find(c => taking.includes(c.iid));
  if (taker) return taker;
  const candidates = (s[who]?.bf || []).filter(c => c.damageRedirect && !c.tapped);
  for (const c of candidates) {
    const { from } = c.damageRedirect;
    if (from === 'artifacts' && meta.sourceType === 'artifact') return c;
    if (from === 'unblockedCreatures' && meta.sourceType === 'creature' && meta.combat && meta.unblocked) return c;
  }
  return null;
}

// Circle of Protection / Eye for an Eye / Greater Realm of Preservation: builds
// the "source of your choice" matcher for a shield-granting card. `card.
// damageShieldColors` (e.g. ['B']) matches by colorEff-or-color; `card.
// damageShieldTypes` (e.g. ['artifact']) matches by inferSourceType. Neither set
// (Eye for an Eye) matches any source. See docs/SYSTEMS.md -- Damage Shields.
export function damageShieldMatches(card, candidate, state) {
  if (card.damageShieldKeyword) return isCre(candidate) && hasKw(candidate, card.damageShieldKeyword, state); // Circle of Protection: Shadow
  if (card.damageShieldMode === 'burst') return !isCre(candidate); // Starburst: "a non-creature source of your choice"
  const colors = card.damageShieldColors;
  const types = card.damageShieldTypes;
  if (!colors && !types) return true;
  if (colors?.some(color => hasColor(candidate, color))) return true;
  if (types && types.includes(inferSourceType(candidate))) return true;
  if (types?.includes('colorless') && isColorless(candidate)) return true; // Faded Circle of Protection
  return false;
}

// Legal "source of your choice" pool for a damage-shield activation: every
// permanent on either battlefield plus every spell currently on the stack that
// matches the shield card's filter. Spell entries carry `controller` (the
// caster) alongside the usual card fields so a chosen spell target can still
// be attributed correctly if it goes on to deal damage (Eye for an Eye's
// redirect needs "that source's controller").
export function buildDamageShieldPool(state, card) {
  const perms = [...state.p.bf, ...state.o.bf].filter(c => damageShieldMatches(card, c, state));
  const spells = state.stack
    .map(item => ({ ...item.card, controller: item.caster }))
    .filter(c => damageShieldMatches(card, c, state));
  return [...perms, ...spells];
}

// A shield guards the player who has it. A reflection isn't about anybody in particular.
export const storeShield = (state, who, entry) => ({ ...state, turnState: { ...state.turnState, ...(entry.mode === 'reflect'
  ? { reflections: [...(state.turnState.reflections ?? []), entry] }
  : { damageShields: { ...state.turnState.damageShields, [who]: [...(state.turnState.damageShields?.[who] || []), entry] } }) } });

// Reflection: "The next time a source of your choice would deal damage this turn, that damage is instead dealt to that
// source (if the source is a creature) or to that source's controller." What it deals to several at once is all sent
// back, so a reflection that is `used` lasts until the action is over: see duelReducer. Null if nothing is reflected.
export function reflected(state, amt, meta) {
  // Hidden Retreat: "Prevent all damage that would be dealt by target instant or sorcery spell this turn."
  const muted = amt > 0 && meta?.sourceIid && !meta.isLifeLoss && state.turnState.muted?.find(m => m.iid === meta.sourceIid);
  if (muted) return dlog(state, `${muted.by} prevents ${amt} damage.`, 'effect');
  // Penance: "The next time a black or red source of your choice would deal damage this turn, prevent that damage."
  const voided = amt > 0 && meta?.sourceIid && !meta.isLifeLoss && state.turnState.voids?.find(v => v.iid === meta.sourceIid);
  if (voided) {
    const voids = state.turnState.voids.map(v => (v === voided ? { ...v, used: true } : v));
    return dlog({ ...state, turnState: { ...state.turnState, voids } }, `${voided.by} prevents ${amt} damage.`, 'effect');
  }
  const reflection = amt > 0 && meta?.sourceIid && !meta.reflected && !meta.isLifeLoss
    && state.turnState.reflections?.find(r => r.chosenSourceIid === meta.sourceIid);
  if (!reflection) return null;
  const source = getBF(state, meta.sourceIid);
  const toCreature = reflection.used ? reflection.toCreature : Boolean(source && isCre(source));
  let ns = { ...state, turnState: { ...state.turnState, reflections: state.turnState.reflections.map(r => (r === reflection ? { ...r, used: true, toCreature } : r)) } };
  const who = source?.controller ?? reflection.chosenSourceController;
  ns = dlog(ns, `${reflection.shieldSourceName} sends ${amt} damage back to ${toCreature ? source?.name ?? "its source" : who}.`, 'effect');
  if (!toCreature) return hurt(ns, who, amt, reflection.shieldSourceName, { ...meta, reflected: true });
  // In combat, whoever is about to die still deals its damage. resolveCombat looks who is dead after that.
  return source ? hurtCreature(ns, source.iid, amt, reflection.shieldSourceName, { ...meta, reflected: true }, { settle: !meta.combat }) : ns;
}

// Energy Boost: "The next time target red creature or red spell would deal damage this turn, instead it deals that much
// damage plus X." What it deals to several at once is all more, so a boost that is `used` lasts until the action is
// over: see duelReducer.
export const boostOf = (state, iid) => (state.turnState.boosts ?? []).filter(b => b.iid === iid).reduce((sum, b) => sum + b.by, 0);

/** Furnace of Rath: "If a source would deal damage to a permanent or player, it deals double that damage instead." Each of them doubles it. */
export const furnaces = state => everyone(state).filter(c => c.doublesDamage && !c.abilitiesLost).length;
/** How much damage this source deals when it would deal that much. */
export const raised = (state, iid, amt) => (amt > 0 ? (amt + boostOf(state, iid)) * 2 ** furnaces(state) : amt);

/** This damage with every Energy Boost on its source and every Furnace of Rath, as { state, amt, meta }, or null if there is none. */
export function boosted(state, amt, meta) {
  if (amt <= 0 || !meta?.sourceIid || meta.boosted || meta.isLifeLoss) return null;
  const by = boostOf(state, meta.sourceIid);
  const more = raised(state, meta.sourceIid, amt);
  if (more === amt) return null;
  const boosts = state.turnState.boosts?.map(b => (b.iid === meta.sourceIid ? { ...b, used: true } : b));
  const noted = by ? dlog({ ...state, turnState: { ...state.turnState, boosts } }, `Energy Boost: ${by} more damage.`, 'effect') : state;
  return { state: furnaces(state) ? dlog(noted, `Furnace of Rath: ${more} damage instead of ${amt + by}.`, 'effect') : noted, amt: more, meta: { ...meta, boosted: true } };
}

// Shared pool-building + AI-vs-human branching for chooseDamageShieldSource
// (Circle of Protection / Eye for an Eye / Greater Realm of Preservation --
// shields the caster) and chooseDamageShieldSourceForTarget (Jade Monolith --
// shields a targeted creature). tgtC is present only for the latter; its
// presence selects turnState.creatureDamageShields[tgtC.iid] as the store
// instead of turnState.damageShields[caster], and produces the
// { mode:'redirect', redirectToPlayer: caster } creature-shield entry shape
// instead of the player-shield entry shape. See docs/ENGINE_CONTRACT_SPEC.md.
export function resolveDamageShieldChoice(ns, card, caster, tgtC, redirectToCreatureIid) {
  const pool = buildDamageShieldPool(ns, card);
  if (!pool.length) {
    return dlog(ns, `${card.name}: no legal source to choose -- fizzles.`, "effect");
  }
  // SIMPLIFICATION: no UI exists for the opponent to browse this picker (same
  // convention as other "no UI to choose which X" auto-decides in this file,
  // e.g. sacArt/sacCre above); the opponent auto-chooses the most dangerous
  // source instead of opening pendingDamageShieldChoice (which only the human
  // player's screens render).
  if (caster === 'o') {
    // Not one it has a shield against already: a spell that is about to hit it, then the strongest unblocked attacker.
    const shielded = [...(ns.turnState.damageShields?.o ?? []), ...(ns.turnState.reflections ?? [])];
    const onIt = tgtC ? ns.turnState.creatureDamageShields?.[tgtC.iid] ?? [] : [];
    const fights = c => getEffectiveBlockers(ns, c.iid).some(b => b.iid === tgtC.iid) || getEffectiveBlockers(ns, tgtC.iid).some(b => b.iid === c.iid);
    const danger = c => (c.controller !== 'p' || (tgtC ? onIt : shielded).some(e => e.chosenSourceIid === c.iid) ? 0
      : ns.stack.some(i => i.card.iid === c.iid) ? 100
      // For a creature, what counts is who fights it.
      : tgtC ? (fights(c) ? getPow(c, ns) : 0)
      : c.attacking ? (isBlocked(ns, c.iid) ? 0 : 1) + getPow(c, ns) : 0);
    const chosen = pool.reduce((a, b) => (danger(b) > danger(a) ? b : a));
    if (tgtC) {
      const entry = { mode: 'redirect', chosenSourceIid: chosen.iid, redirectToPlayer: caster, shieldSourceIid: card.iid, shieldSourceName: card.name, ...(redirectToCreatureIid && { redirectToCreatureIid }), ...burstOf(card) };
      ns = { ...ns, turnState: { ...ns.turnState, creatureDamageShields: { ...ns.turnState.creatureDamageShields, [tgtC.iid]: [...(ns.turnState.creatureDamageShields?.[tgtC.iid] || []), entry] } } };
    } else {
      const entry = {
        chosenSourceIid: chosen.iid,
        chosenSourceController: chosen.controller,
        mode: redirectToCreatureIid ? 'redirectToCreature' : (card.damageShieldMode || 'prevent'),
        shieldSourceIid: card.iid,
        shieldSourceName: card.name,
        ...(redirectToCreatureIid ? { redirectToCreatureIid } : {}),
        ...(card.gainLifeOnPrevent ? { gainLifeOnPrevent: true } : {}),
      };
      ns = storeShield(ns, caster, entry);
    }
    return dlog(ns, `${card.name}: shields against ${chosen.name}.`, "effect");
  }
  return {
    ...ns,
    pendingDamageShieldChoice: {
      caster,
      mode: redirectToCreatureIid ? 'redirectToCreature' : (card.damageShieldMode || 'prevent'),
      shieldSourceIid: card.iid,
      shieldSourceName: card.name,
      ...(redirectToCreatureIid ? { redirectToCreatureIid } : {}),
      ...(card.gainLifeOnPrevent ? { gainLifeOnPrevent: true } : {}),
      ...(tgtC ? { tgtIid: tgtC.iid } : {}),
      ...burstOf(card),
      pool,
    },
  };
}

// What a shield from Starburst has instead of a redirection. The spell itself deals damage later.
export const burstOf = card => (card.damageShieldMode === 'burst' ? { mode: 'burst', shieldCard: card } : {});

/** Whether all damage to this creature is prevented: for a turn, or for as long as Sanctuary is on it. */
// `unharmed` is for Village in the Clouds, all the time.
export const takesNoDamage = c => !c.cantPreventOrRedirectDamage && Boolean(c.preventAllDamageToThisTurn || (c.unharmed && !c.abilitiesLost) || c.enchantments?.some(e => e.mod?.preventAllDamage));

// Applies combat damage to a creature, consuming its flat damageShield first (if any).
// Used at the resolveCombat call sites, which mutate c.damage inline rather than via hurt().
// Adapted from Card-Forge/forge (a/alabaster_potion.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
export function dmgWithShield(c, amount) {
  // Whippoorwill: bypasses every recipient-side prevention/redirect
  // mechanism below (preventAllDamageToThisTurn, the flat damageShield) --
  // the shield doesn't get to act at all, so it's also left unconsumed.
  if (c.cantPreventOrRedirectDamage) return { damage: c.damage + amount };
  // Indestructible Aura / Silhouette / Maze of Ith / Glyph of Destruction:
  // "prevent all damage to it this turn" -- checked here for combat damage,
  // and in hurtCreature() for non-combat damage. See docs/SYSTEMS.md.
  if (takesNoDamage(c) && amount > 0) return { damage: c.damage };
  // Temper: each 1 damage that it prevents becomes a +1/+1 counter.
  const grown = Math.min(c.growingShield || 0, Math.max(0, amount));
  if (grown) {
    const { growingShield, ...plain } = c;
    return { ...dmgWithShield(plain, amount - grown), growingShield: growingShield - grown, counters: { ...c.counters, P1P1: (c.counters?.P1P1 ?? 0) + grown } };
  }
  const shield = c.damageShield || 0;
  if (shield <= 0 || amount <= 0) return { damage: c.damage + amount };
  const prevented = Math.min(shield, amount);
  return { damage: c.damage + (amount - prevented), damageShield: shield - prevented };
}

// Protection-from-quality check (S17.6 DEBT extension -- see
// docs/ENGINE_CONTRACT_SPEC.md). Reads target protection through
// computeCharacteristics so Aura-granted protection (the Ward cycle,
// Artifact Ward) is respected, not just intrinsic card.protection. Covers
// the "artifact" type-quality alongside the pre-existing color qualities.
export function isProtectedFromSource(target, sourceCard, state) {
  const prot = computeCharacteristics(target, state).protection;
  if (prot.some(q => q === 'artifact' && isArt(sourceCard))) return true;
  const PROT_MAP = { black:'B', white:'W', blue:'U', red:'R', green:'G', colorless:'C' };
  const srcColor = (state ? computeCharacteristics(sourceCard, state).color : sourceCard.color) ?? "";
  return prot.some(q => srcColor.includes(PROT_MAP[q] || q) || (q === 'colorless' && !srcColor));
}

// Whether this permanent can't be the target of a spell, or of an ability, for another reason than protection.
export function isUntargetable(target, state, bySpell) {
  const has = what => target.enchantments?.some(e => e.mod?.[what]);
  // Spectral Cloak: "Enchanted creature has shroud as long as it's untapped."
  if (!target.tapped && has('shroudWhileUntapped')) return true;
  if (hasKw(target, 'SHROUD', state)) return true;
  if (!bySpell) return false;
  // Anti-Magic Aura: "Enchanted creature can't be the target of spells."
  if (has('spellproof')) return true;
  // Lurker: "This creature can't be the target of spells unless it attacked or blocked this turn."
  return target.id === 'lurker' && !target.abilitiesLost && !state.turnState.attackedThisCombat?.includes(target.iid)
    && !(target.iid in (state.blockers ?? {})) && !state.turnState.fights?.some(f => f.blId === target.iid);
}

// Creature-side damage shields (Jade Monolith / Personal Incarnation): mirrors
// hurt()'s player-level turnState.damageShields, but keyed by creature iid and
// checked by hurtCreature() BEFORE dmgWithShield()'s separate flat-shield system.
// Two entry shapes -- see docs/ENGINE_CONTRACT_SPEC.md -- Creature Damage Shields:
//   { mode: 'redirect', chosenSourceIid, redirectToPlayer, shieldSourceIid, shieldSourceName }
//   { mode: 'redirectPoint', redirectToPlayer, shieldSourceIid, shieldSourceName }
//
// Protection is a static property, not a consumable resource -- unlike the
// shield passes below, a protection match prevents the ENTIRE amount and
// never consumes a creatureDamageShields entry (S17.6.3/T extension).
/** Ion Storm: "Whenever a creature or player would be dealt damage, prevent 1 of that damage." Each one does it, for each source. */
export const softened = (state, amt) => (amt > 0 ? Math.max(0, amt - everyone(state).filter(c => c.softensDamage && !c.abilitiesLost).reduce((sum, c) => sum + numberOn(c, 0, 1), 0)) : amt);

/** En-Kor: "The next 1 damage that would be dealt to this creature this turn is dealt to target creature you control instead." Once for each time it was asked to. */
function passedOn(hit, targetIid, srcMeta) {
  const { state, remainingAmt } = hit;
  const c = getBF(state, targetIid);
  const helpers = (c?.eotBuffs ?? []).filter(b => b.passTo && getBF(state, b.passTo)).slice(0, remainingAmt);
  if (!helpers.length || remainingAmt <= 0 || c.cantPreventOrRedirectDamage || takesNoDamage(c)) return hit;
  const spent = altered(state, targetIid, x => ({ eotBuffs: x.eotBuffs.filter(b => !helpers.includes(b)) }));
  return {
    remainingAmt: remainingAmt - helpers.length,
    // The damage of a combat is all dealt before anybody dies.
    state: helpers.reduce((s, { passTo }) => (getBF(s, passTo) ? hurtCreature(dlog(s, `${c.name} passes 1 damage on to ${getBF(s, passTo).name}.`, "effect"), passTo, 1, c.name, srcMeta, { settle: !srcMeta?.combat }) : s), spent),
  };
}

export const consumeCreatureDamageShields = (state, targetIid, amt, srcMeta) => passedOn(damageAfterShields(state, targetIid, amt, srcMeta), targetIid, srcMeta);

function damageAfterShields(state, targetIid, amt, srcMeta) {
  if (!getBF(state, targetIid)?.cantPreventOrRedirectDamage) amt = Math.max(0, softened(state, amt) - ruinsOver(state, getBF(state, targetIid)));
  const shielded = applyCreatureDamageShields(state, targetIid, amt, srcMeta);
  // Rock Hydra: "For each 1 damage that would be dealt to this creature, if it has a +1/+1 counter on it, remove a
  // +1/+1 counter from it and prevent that 1 damage." A shield from its other ability goes first.
  const hydra = getBF(shielded.state, targetIid);
  // Black Widow: "If damage would be dealt to Black Widow, put that many -1/-1 counters on it instead."
  if (hydra?.damageAsCounters && !hydra.abilitiesLost && !takesNoDamage(hydra)) {
    const shield = hydra.cantPreventOrRedirectDamage ? 0 : Math.min(hydra.damageShield || 0, shielded.remainingAmt);
    const n = shielded.remainingAmt - shield;
    if (n <= 0) return shielded;
    const shrunk = altered(addCounters(shielded.state, targetIid, "M1M1", n), targetIid, () => (shield ? { damageShield: hydra.damageShield - shield } : {}));
    return { state: dlog(shrunk, `${hydra.name} gets ${n} -1/-1 counter${n === 1 ? "" : "s"} instead of taking damage.`, "effect"), remainingAmt: 0 };
  }
  if (!hydra?.headsForDamage || hydra.cantPreventOrRedirectDamage || takesNoDamage(hydra)) return shielded;
  const heads = Math.min(hydra.counters?.P1P1 ?? 0, shielded.remainingAmt - (hydra.damageShield || 0));
  if (heads <= 0) return shielded;
  return {
    state: dlog(addCounters(shielded.state, targetIid, "P1P1", -heads), `${hydra.name} loses ${heads} +1/+1 counter${heads === 1 ? "" : "s"} instead of taking damage.`, "effect"),
    remainingAmt: shielded.remainingAmt - heads,
  };
}

export function applyCreatureDamageShields(state, targetIid, amt, srcMeta) {
  let ns = state;
  const targetCreature = ns.p.bf.find(c => c.iid === targetIid) || ns.o.bf.find(c => c.iid === targetIid);
  // Whippoorwill: bypasses this function entirely -- both the protection
  // check and any creatureDamageShields (Jade Monolith-style
  // redirect/redirectPoint) entries -- for the cursed creature. This
  // function is called from hurtCreature() AND from both combat-pairing
  // call sites in resolveCombat, so this one change covers non-combat and
  // combat damage to the cursed creature uniformly.
  if (targetCreature?.cantPreventOrRedirectDamage) return { state: ns, remainingAmt: amt };
  // srcMeta.sourceCard covers a source in neither zone: RESOLVE_STACK has already
  // taken a resolving spell off the stack.
  const sourceCard = srcMeta?.sourceIid
    ? (getBF(ns, srcMeta.sourceIid) || ns.stack.find(item => item.card?.iid === srcMeta.sourceIid)?.card || srcMeta.sourceCard)
    : null;
  if (targetCreature && sourceCard && isProtectedFromSource(targetCreature, sourceCard, ns)) {
    const quality = isArt(sourceCard) ? 'artifact' : ({ W:'white', U:'blue', B:'black', R:'red', G:'green' }[computeCharacteristics(sourceCard, ns).color] || 'colorless');
    ns = dlog(ns, `${targetCreature.name} is protected from ${sourceCard.name} (protection from ${quality}).`, 'effect');
    return { state: ns, remainingAmt: 0 };
  }
  const sentBack = targetCreature && reflected(ns, amt, srcMeta);
  if (sentBack) return { state: sentBack, remainingAmt: 0 };
  // Blood of the Martyr: "you may have that damage dealt to you instead." It is still the same source that deals it.
  const martyr = targetCreature && amt > 0 && ns.turnState.martyrs?.find(m => m.iids.includes(targetIid));
  if (martyr) {
    ns = dlog(ns, `${martyr.who} takes the damage for ${targetCreature.name} (Blood of the Martyr).`, 'effect');
    return { state: hurt(ns, martyr.who, amt, sourceCard?.name ?? "Blood of the Martyr", srcMeta), remainingAmt: 0 };
  }
  const shields = ns.turnState.creatureDamageShields?.[targetIid] || [];
  if (!shields.length) return { state: ns, remainingAmt: amt };

  // Exact-source pass first (Jade Monolith): consumes the whole event.
  // Martyr takes it instead (redirectToCreatureIid), if it is still there.
  const exactIdx = shields.findIndex(sh => ['redirect', 'burst', 'guard'].includes(sh.mode) && sh.chosenSourceIid === srcMeta?.sourceIid && (!sh.redirectToCreatureIid || getBF(ns, sh.redirectToCreatureIid)));
  if (exactIdx >= 0) {
    const shield = shields[exactIdx];
    // `lasts`: Kor Chant is for all damage of the turn, not only for the next.
    const remaining = shield.lasts ? shields : [...shields.slice(0, exactIdx), ...shields.slice(exactIdx + 1)];
    ns = { ...ns, turnState: { ...ns.turnState, creatureDamageShields: { ...ns.turnState.creatureDamageShields, [targetIid]: remaining } } };
    // Samite Blessing: "prevent that damage."
    if (shield.mode === 'guard') return { state: dlog(ns, `${shield.shieldSourceName} prevents ${amt} damage to ${targetCreature.name}.`, 'effect'), remainingAmt: 0 };
    // Starburst: "prevent that damage. Starburst deals damage to each creature equal to half the damage prevented this way, rounded down."
    if (shield.mode === 'burst') {
      const half = Math.floor(amt / 2);
      const meta = { sourceIid: shield.shieldSourceIid, sourceType: inferSourceType(shield.shieldCard), sourceCard: shield.shieldCard, untargeted: true };
      ns = dlog(ns, `${shield.shieldSourceName} prevents ${amt} damage to ${targetCreature.name}, and deals ${half} to each creature.`, 'effect');
      // The caller looks who is dead after that.
      return { state: half ? everyone(ns).filter(isCre).reduce((s, c) => (getBF(s, c.iid) ? hurtCreature(s, c.iid, half, shield.shieldSourceName, meta, { settle: false }) : s), ns) : ns, remainingAmt: 0 };
    }
    if (shield.redirectToCreatureIid) {
      ns = dlog(ns, `${shield.shieldSourceName} takes ${amt} damage for ${targetCreature.name}.`, 'effect');
      return { state: hurtCreature(ns, shield.redirectToCreatureIid, amt, sourceCard?.name ?? shield.shieldSourceName, srcMeta, { settle: !srcMeta?.combat }), remainingAmt: 0 };
    }
    ns = hurt(ns, shield.redirectToPlayer, amt, shield.shieldSourceName, null);
    ns = dlog(ns, `${shield.shieldSourceName}: redirects ${amt} damage to ${shield.redirectToPlayer}.`, 'effect');
    return { state: ns, remainingAmt: 0 };
  }

  // Point-redirect pass, only if no exact-source match: consume 1 point per
  // shield, FIFO (array order = add order), until remainingAmt or shields run out.
  let remainingAmt = amt;
  while (remainingAmt > 0) {
    const arr = ns.turnState.creatureDamageShields?.[targetIid] || [];
    const idx = arr.findIndex(sh => sh.mode === 'redirectPoint');
    if (idx < 0) break;
    const shield = arr[idx];
    const nextArr = [...arr.slice(0, idx), ...arr.slice(idx + 1)];
    ns = { ...ns, turnState: { ...ns.turnState, creatureDamageShields: { ...ns.turnState.creatureDamageShields, [targetIid]: nextArr } } };
    ns = hurt(ns, shield.redirectToPlayer, 1, shield.shieldSourceName, null);
    ns = dlog(ns, `${shield.shieldSourceName}: redirects 1 damage to ${shield.redirectToPlayer}.`, 'effect');
    remainingAmt -= 1;
  }
  // Wall of Death: "instead Wall of Death is dealt that much damage reduced by 1 and Wall of Death deals 1 damage to any other target."
  const spite = remainingAmt > 0 && targetCreature && !takesNoDamage(targetCreature) && spiteOf(ns, targetIid);
  if (spite) {
    const rest = ns.turnState.creatureDamageShields[targetIid].filter(sh => sh !== spite);
    ns = { ...ns, turnState: { ...ns.turnState, creatureDamageShields: { ...ns.turnState.creatureDamageShields, [targetIid]: rest } } };
    remainingAmt -= 1;
    const meta = { sourceIid: targetIid, sourceType: 'creature', sourceCard: targetCreature };
    if (["p", "o"].includes(spite.target)) ns = hurt(ns, spite.target, 1, targetCreature.name, meta);
    // In combat, whoever is about to die still deals its damage. resolveCombat looks who is dead after that.
    else if (getBF(ns, spite.target)) ns = hurtCreature(ns, spite.target, 1, targetCreature.name, meta, { settle: !srcMeta?.combat });
  }
  return { state: ns, remainingAmt };
}

/** What Wall of Death's ability waits for, or undefined. It can only be used again after that. */
export const spiteOf = (state, iid) => state.turnState.creatureDamageShields?.[iid]?.find(sh => sh.mode === 'spite');

// Creature-damage choke point (Jade Monolith / Personal Incarnation): checks
// turnState.creatureDamageShields first via consumeCreatureDamageShields, then
// applies any remaining amount as a raw damage mutation and runs checkDeath
// once. The sole migration target for what used to be dozens of inline
// creature-damage mutations throughout resolveEff -- NOT a replacement for
// dmgWithShield()'s flat-shield system, which remains separate and is checked
// afterward at its own 9 call sites. See docs/ENGINE_CONTRACT_SPEC.md --
// Creature Damage Shields.
/** Sulfuric Vapors: "If a red spell would deal damage to a permanent or player, it deals that much damage plus 1." */
const vaporBoost = (state, meta, amt) => (amt > 0 && meta?.sourceIid && !meta.vapored && meta.sourceIid === state.turnState.redSpellIid
  ? amt + everyone(state).filter(c => c.boostsRedSpells && !c.abilitiesLost).length : amt);

// `settle: false` leaves checkDeath to the caller -- see hurtCreatures below.
export function hurtCreature(state, targetIid, printed, src = "", meta = null, { settle = true } = {}) {
  const amt = vaporBoost(state, meta, printed);
  const inP = state.p.bf.some(c => c.iid === targetIid);
  const inO = state.o.bf.some(c => c.iid === targetIid);
  if (!inP && !inO) {
    console.error(`[DuelCore] hurtCreature: target ${targetIid} not found`);
    return state;
  }
  // Treacherous Link: "All damage that would be dealt to enchanted creature is dealt to its controller instead."
  const linked = amt > 0 && getBF(state, targetIid).enchantments?.some(e => e.mod?.sendsDamageToController);
  if (linked) return hurt(dlog(state, `Treacherous Link: the ${amt} damage goes to the controller.`, 'damage'), inP ? 'p' : 'o', amt, src, meta ?? {});
  // Illusionary Mask: "would ... be dealt damage ... instead it's turned face up and ... is dealt damage".
  if (amt > 0 && getBF(state, targetIid).masked) state = turnUp(state, targetIid);
  // Indestructible Aura / Silhouette / Maze of Ith / Glyph of Destruction:
  // "prevent all damage to it this turn" (recipient-side, any source).
  const side0 = inP ? 'p' : 'o';
  const targetCard0 = state[side0].bf.find(c => c.iid === targetIid);
  if (targetCard0 && takesNoDamage(targetCard0) && amt > 0) {
    return dlog(state, `${targetCard0.name}: all damage prevented.`, 'effect');
  }
  // Ethereal Shifter: "Prevent all non-combat damage that would be dealt to" it. Combat damage doesn't come this way.
  if (targetCard0?.onlyCombatHurts && !targetCard0.abilitiesLost && !targetCard0.cantPreventOrRedirectDamage && amt > 0) {
    return dlog(state, `${targetCard0.name}: noncombat damage prevented.`, 'effect');
  }
  const more = boosted(state, amt, meta);
  if (more) return hurtCreature(more.state, targetIid, more.amt, src, more.meta && { ...more.meta, vapored: true }, { settle });
  const drawn = drawnToRod(state, amt, src, meta, { settle });
  if (drawn) return drawn;
  // Kry Shield: "prevent all damage that would be dealt this turn by target
  // creature you control" (source-side, any recipient, general -- combat is
  // already fully covered by the pre-existing preventCombatDamageDealt flag).
  if (amt > 0 && meta?.sourceIid) {
    const srcCard0 = getBF(state, meta.sourceIid) || state.stack.find(item => item.card?.iid === meta.sourceIid)?.card;
    if (srcCard0?.preventAllDamageByThisTurn) {
      return dlog(state, `${srcCard0.name}: prevented from dealing damage this turn.`, 'effect');
    }
  }
  // Wall of Putrid Flesh: static, recipient-side, ALL damage (not just
  // combat) from a creature with an Aura attached ("enchanted creature") is
  // prevented. Combat sources are caught by resolveCombat's own
  // staticDamagePrevented() check; this covers non-combat sources
  // (spells/abilities), since hurtCreature() is their sole choke point
  // (never called with meta.combat:true). Adapted from Card-Forge/forge
  // (w/wall_of_putrid_flesh.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (targetCard0?.preventDamageFromEnchanted === 'all' && amt > 0 && meta?.sourceIid) {
    const srcCard2 = getBF(state, meta.sourceIid) || state.stack.find(item => item.card?.iid === meta.sourceIid)?.card;
    if (srcCard2?.enchantments?.length > 0) {
      return dlog(state, `${targetCard0.name}: prevents damage from enchanted creatures.`, 'effect');
    }
  }
  // Uncle Istvan: "Prevent all damage that would be dealt to this creature by
  // creatures." Combat is caught by resolveCombat's staticDamagePrevented().
  // Argothian Pixies: the same, by artifact creatures only.
  if ((targetCard0?.preventDamageFromCreatures || targetCard0?.preventDamageFromArtifactCreatures) && amt > 0 && meta?.sourceIid) {
    const source = getBF(state, meta.sourceIid) || meta.sourceCard || state.stack.find(item => item.card?.iid === meta.sourceIid)?.card;
    if (targetCard0.preventDamageFromCreatures ? (source ? isCre(source) : meta.sourceType === 'creature') : source && isCre(source) && isArt(source)) {
      return dlog(state, `${targetCard0.name}: prevents damage from ${targetCard0.preventDamageFromCreatures ? '' : 'artifact '}creatures.`, 'effect');
    }
  }
  // Argothian Treefolk: "Prevent all damage that would be dealt to this creature by artifact sources."
  if (targetCard0?.preventDamageFromArtifacts && amt > 0 && meta) {
    const source = getBF(state, meta.sourceIid) || meta.sourceCard || state.stack.find(item => item.card?.iid === meta.sourceIid)?.card;
    if (source ? isArt(source) : meta.sourceType === 'artifact') return dlog(state, `${targetCard0.name}: prevents damage from artifacts.`, 'effect');
  }
  // Bronze Horse: "As long as you control another creature, prevent all
  // damage that would be dealt to Bronze Horse by spells that target it."
  // Adapted from Card-Forge/forge (b/bronze_horse.txt), GPL-3.0. See
  // THIRD_PARTY_NOTICES.md.
  if (targetCard0?.preventDamageFromTargetingSpellsIfOtherCreature && meta?.sourceType === 'spell' && !meta.untargeted && amt > 0) {
    const controlsOtherCreature = state[side0].bf.some(c => c.iid !== targetIid && isCre(c));
    if (controlsOtherCreature) {
      return dlog(state, `${targetCard0.name}: prevents damage from targeted spells (controls another creature).`, 'effect');
    }
  }
  const { state: ns0, remainingAmt } = consumeCreatureDamageShields(state, targetIid, amt, meta);
  let ns = ns0;
  if (remainingAmt > 0) {
    const side = inP ? 'p' : 'o';
    let dealt = 0;
    ns = { ...ns, [side]: { ...ns[side], bf: ns[side].bf.map(c => {
      if (c.iid !== targetIid) return c;
      const hit = { ...c, ...dmgWithShield(c, remainingAmt) };
      dealt = hit.damage - c.damage;
      return hit;
    }) } };
    ns = noteHit(spiritLinkGain(ns, meta?.sourceIid, dealt), meta?.sourceIid, targetIid, dealt, src);
  }
  return settle ? checkDeath(ns) : ns;
}

// A creature has been dealt damage, in combat or not. turnState.creatureHits says by what, for the rest of the turn.
export function noteHit(state, by, on, amount, name = "", combat = false) {
  if (amount <= 0) return state;
  const source = by ? getBF(state, by) : null;
  let ns = { ...state, turnState: { ...state.turnState, creatureHits: [...(state.turnState.creatureHits ?? []), { by: by ?? null, who: source?.controller ?? state.turnState.acting?.who, on, amount, name: source?.name ?? name, ...(combat && { combat }) }] }};
  // Glyph of Life: "Whenever that creature is dealt damage by an attacking creature this turn, you gain that much life."
  if (source && ns.attackers.includes(by)) {
    for (const { who, card } of (ns.turnState.glyphsOfLife ?? []).filter(g => g.iid === on)) ns = triggerDamage(ns, card, who, who, -amount);
  }
  // Wall of Life: "Whenever Wall of Life is dealt damage, you gain that much life."
  const hurtOne = getBF(ns, on);
  if (hurtOne?.gainsLifeWhenHurt && !hurtOne.abilitiesLost) ns = triggerDamage(ns, hurtOne, hurtOne.controller, hurtOne.controller, -amount);
  // Jackal Pup, Mogg Maniac, Wall of Essence, and Death Pits of Rath for every creature
  const heeds = event => c => c.triggeredAbilities?.some(a => a.trigger.event === event);
  if (hurtOne && everyone(ns).some(heeds('ON_CREATURE_DAMAGED'))) {
    ns = emitEvent(ns, { type: 'ON_CREATURE_DAMAGED', payload: { cardId: on, sourceId: by, amount, combat, controller:getBF(ns, on)?.controller ?? getBF(state, on)?.controller } });
    if (!stacksTriggers(ns)) ns = processTriggerQueue(ns);
  }
  // "Whenever this creature deals damage to a creature", outside of combat. Combat damage has an event of its own (strike).
  if (!combat && hurtOne && source?.triggeredAbilities?.some(a => a.condition?.type === 'selfHurtCreature')) {
    ns = emitEvent(ns, { type: 'ON_DAMAGE_DEALT', payload: { sourceId: by, targetId: on, targetController: hurtOne.controller, amount, combat } });
    if (!stacksTriggers(ns)) ns = processTriggerQueue(ns);
  }
  // Voodoo Doll of Spectral Chaos: "it deals that much damage to that target."
  if (hurtOne?.hexesIid && !hurtOne.abilitiesLost) {
    const { hexesIid: id } = hurtOne;
    if (["p", "o"].includes(id)) ns = triggerDamage(ns, hurtOne, hurtOne.controller, id, amount);
    else if (getBF(ns, id)) ns = trigger(ns, { card: hurtOne, controller: hurtOne.controller, run: 'hurtOne', targets: [id] }, { source: hurtOne, iid: id, amount });
  }
  // Floating Skull: "Whenever Floating Skull is dealt damage, you may add {U} for each point of damage dealt to it."
  if (hurtOne?.id === "floating_skull" && !hurtOne.abilitiesLost) ns = trigger(ns, { card: hurtOne, controller: hurtOne.controller, run: 'skull' }, { source: hurtOne, who: hurtOne.controller, amount });
  // Runesword: what this creature damages can't be regenerated this turn, and is exiled if it would die.
  if (source?.eotBuffs?.some(b => b.runeswordIid)) ns = altered(ns, on, () => ({ cantRegenerateThisTurn: true, exileOnDeathThisTurn: true }));
  return noteSorcery(ns, by, amount);
}

// Avenger looks back at who destroyed a creature this turn, or dealt damage to one that died: turnState.killers, as
// [{ by, who }], the source and its controller. Without a `source`, it is what resolves right now (turnState.acting).
export function noteKillers(state, killers) {
  const known = killers.filter(k => k.by && k.who);
  return known.length ? { ...state, turnState: { ...state.turnState, killers: [...(state.turnState.killers ?? []), ...known] } } : state;
}

export function noteDestroyed(state, victim, source = null) {
  const { acting } = state.turnState;
  const by = source?.iid ?? acting?.iid;
  return isCre(victim) ? noteKillers(state, [{ by, who: getBF(state, by)?.controller ?? (by === acting?.iid ? acting?.who : source?.controller) }]) : state;
}

// Backdraft looks back at how much damage each sorcery of this turn dealt. RESOLVE_STACK lists them in turnState.sorceries.
export const noteSorcery = (state, iid, amount) => (iid && state.turnState.sorceries?.some(x => x.iid === iid)
  ? { ...state, turnState: { ...state.turnState, sorceries: state.turnState.sorceries.map(x => (x.iid === iid ? { ...x, damage: x.damage + amount } : x)) } } : state);

// Damage from `card` to several creatures at once, without targeting them
// (Pestilence, Earthquake, Hurricane, Inferno, Sandstorm). Protection and every
// other prevention apply to each creature. Deaths are checked once, after all of
// the damage has been dealt.
export function hurtCreatures(state, creatures, amt, card) {
  const meta = { sourceIid: card.iid, sourceType: inferSourceType(card), sourceCard: card, untargeted: true };
  let ns = state;
  for (const { iid } of creatures) {
    if (getBF(ns, iid)) ns = hurtCreature(ns, iid, amt, card.name, meta, { settle: false });
  }
  return checkDeath(ns);
}

// The same to each player and each creature that `where` accepts (Cyclone, Ifh-Biff Efreet).
export function hurtEveryone(state, where, amt, card) {
  let ns = state;
  for (const w of ["p", "o"]) ns = hurt(ns, w, amt, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  return allAtOnce(state, hurtCreatures(ns, [...ns.p.bf, ...ns.o.bf].filter(where), amt, card));
}

// Land-destruction choke point (Pyramids): checks turnState.landDestructionShields
// first, consuming the FIRST entry (FIFO) if present -- the land survives and no
// zMove happens. Otherwise moves the land to its owner's graveyard as before.
// The sole migration target for what used to be ad hoc zMove(...,"gy") calls
// scattered across 8 land-destroy mechanics. `src`, when given, produces the
// default "<src> destroys <land>." dlog; pass meta.message to override with a
// site's exact pre-existing wording, or omit both to stay silent (mass-destroy
// loops that already log their own single batch message). See
// docs/ENGINE_CONTRACT_SPEC.md -- Land Destruction.
export function destroyLand(state, targetIid, src = "", meta = null) {
  const inP = state.p.bf.some(c => c.iid === targetIid);
  const inO = state.o.bf.some(c => c.iid === targetIid);
  if (!inP && !inO) {
    console.error(`[DuelCore] destroyLand: target ${targetIid} not found`);
    return state;
  }
  const side = inP ? 'p' : 'o';
  const tgtC = state[side].bf.find(c => c.iid === targetIid);
  if (hasKw(tgtC, KEYWORDS.INDESTRUCTIBLE.id, state)) return dlog(state, `${tgtC.name} is indestructible.`, 'effect');
  const shields = state.turnState.landDestructionShields?.[targetIid] || [];
  if (shields.length) {
    const [shield, ...rest] = shields;
    const ns = { ...state, turnState: { ...state.turnState, landDestructionShields: { ...state.turnState.landDestructionShields, [targetIid]: rest } } };
    return dlog(ns, `${shield.shieldSourceName}: ${tgtC.name} is not destroyed.`, 'effect');
  }
  let ns = zMove(state, targetIid, side, side, "gy");
  const message = meta?.message ?? (src ? `${src} destroys ${tgtC.name}.` : null);
  if (message) ns = dlog(ns, message, "effect");
  return ns;
}

// Scarecrow / Al-abara's Carpet: does a creature source match a standing
// player-level damage-prevention filter for the rest of the turn? 'flying'
// checks the source's current flying status (through hasKw's layer-aware
// lookup, so Aura-granted flying counts); 'attackingNonFlying' additionally
// requires the source to currently be an attacker. Non-creature sources
// never match (both cards' oracle text says "creatures").
export function filteredDamagePreventionMatches(filter, sourceCard, state) {
  if (!sourceCard || !isCre(sourceCard)) return false;
  const flying = hasKw(sourceCard, KEYWORDS.FLYING.id, state);
  if (filter === 'flying') return flying;
  if (filter === 'attackingNonFlying') return sourceCard.attacking === true && !flying;
  return false;
}

export function hurt(s, who, amt, src = "", meta = null) {
amt = vaporBoost(s, meta, amt);
// Urza's Armor: "If a source would deal damage to you, prevent 1 of that damage."
if (amt > 0 && !meta?.isLifeLoss) amt = Math.max(0, amt - s[who].bf.filter(c => c.armors && !c.abilitiesLost).length);
// Kry Shield: "prevent all damage that would be dealt this turn by target
// creature you control" (source-side, any recipient, general).
if (amt > 0 && meta?.sourceIid) {
  const srcCard1 = getBF(s, meta.sourceIid) || s.stack.find(item => item.card?.iid === meta.sourceIid)?.card;
  if (srcCard1?.preventAllDamageByThisTurn) {
    return dlog(s, `${srcCard1.name}: prevented from dealing damage this turn.`, 'effect');
  }
}
const more = boosted(s, amt, meta);
if (more) return hurt(more.state, who, more.amt, src, more.meta);
const drawn = meta?.isLifeLoss ? null : drawnToRod(s, amt, src, meta);
if (drawn) return drawn;
if (amt > 0 && meta?.sourceIid && !meta.isLifeLoss && !(amt = softened(s, amt))) return dlog(s, `Ion Storm: the damage to ${who} is prevented.`, 'effect');
// Lifebringer: "Until end of turn, whenever you would gain life, you gain twice that much life instead." Each use doubles again.
if (amt < 0) amt *= 2 ** (s.turnState.lifeDoubled?.[who] ?? 0);
// Elric's Oath: "You can't gain life."
if (amt < 0 && s[who].bf.some(c => c.noLifeGain && !c.abilitiesLost)) return dlog(s, `${who} can't gain life (Elric's Oath).`, "effect");
// Lich: "If you would gain life, draw that many cards instead."
// Adapted from Card-Forge/forge (l/lich.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (amt < 0 && s[who].lichActive) {
  return drawD(dlog(s, `${who}'s Lich: draws ${-amt} card(s) instead of gaining life.`, "effect"), who, -amt);
}
// Forethought Amulet: "If an instant or sorcery source would deal 3 or more
// damage to you, it deals 2 damage to you instead." A replacement effect
// (reduces the amount), not prevention -- turnState.damageShields is built
// for full prevention keyed by a specific chosen source (CoP-style, checked
// just below), not this "any qualifying source, always active" reduction, so
// it doesn't fit that shape. Narrowly scoped: only checked when a
// Forethought Amulet with a damageReplacement field is actually in play, so
// it can't affect any other card's damage math.
// Adapted from Card-Forge/forge (f/forethought_amulet.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (amt > 0 && meta?.sourceType) {
  const amulet = s[who].bf.find(c => c.name === 'Forethought Amulet' && c.damageReplacement);
  if (amulet) {
    const dr = amulet.damageReplacement;
    if (dr.sourceTypes.includes(meta.sourceType) && amt >= dr.minAmount) {
      const before = amt;
      amt = dr.replaceWith;
      s = dlog(s, `${amulet.name} reduces ${before} damage to ${who} down to ${amt}.`, 'effect');
    }
  }
}
const sentBack = reflected(s, amt, meta);
if (sentBack) return sentBack;
if (amt > 0 && meta?.sourceIid) {
  // Circle of Protection / Eye for an Eye / Greater Realm of Preservation:
  // "the next time [a source of your choice] would deal damage to you this
  // turn" -- a one-time shield against one specific, already-chosen source
  // (exact iid match), not a standing color/type ward re-checked generically.
  // See docs/SYSTEMS.md -- Damage Shields.
  const shields = s.turnState.damageShields?.[who] || [];
  const matchIdx = shields.findIndex(sh => sh.chosenSourceIid === meta.sourceIid);
  if (matchIdx >= 0) {
    const shield = shields[matchIdx];
    const remaining = [...shields.slice(0, matchIdx), ...shields.slice(matchIdx + 1)];
    const ns0 = { ...s, turnState: { ...s.turnState, damageShields: { ...s.turnState.damageShields, [who]: remaining } } };
    if (shield.mode === 'prevent') {
      const prevented = amt;
      const ns1 = dlog(ns0, `${shield.shieldSourceName || 'Prevention effect'} prevents ${prevented} damage to ${who}${src ? ` from ${src}` : ''}.`, 'effect');
      // Reverse Damage: "You gain life equal to the damage prevented this way."
      // meta:null is the same recursion guard used by the redirect branch below.
      if (shield.gainLifeOnPrevent) {
        return hurt(ns1, who, -prevented, shield.shieldSourceName, null);
      }
      return ns1;
    }
    // Reverberation: "dealt to that spell's controller INSTEAD" -- unlike
    // 'redirect' (Eye for an Eye), which deals the primary damage AND an
    // equal amount to the source's controller, this mode deals the damage
    // ONLY to the source's controller; the original target takes none.
    if (shield.mode === 'redirectInstead') {
      const ns1 = dlog(ns0, `${shield.shieldSourceName || 'Prevention effect'} redirects ${amt} damage from ${who} to ${shield.chosenSourceController} instead.`, 'effect');
      return hurt(ns1, shield.chosenSourceController, amt, src, null);
    }
    // Dark Sphere: prevent HALF (rounded down); remainder applies normally.
    if (shield.mode === 'preventHalf') {
      const prevented = Math.floor(amt / 2);
      const remainder = amt - prevented;
      const ns1 = dlog(ns0, `${shield.shieldSourceName || 'Prevention effect'} prevents ${prevented} damage to ${who}${src ? ` from ${src}` : ''}.`, 'effect');
      return hurt(ns1, who, remainder, src, meta); // The shield is used up, so it can't match again.
    }
    // Nova Pentacle: redirect to a CREATURE instead of a player.
    if (shield.mode === 'redirectToCreature') {
      const ns1 = dlog(ns0, `${shield.shieldSourceName || 'Prevention effect'} redirects ${amt} damage to a creature instead of ${who}.`, 'effect');
      return hurtCreature(ns1, shield.redirectToCreatureIid, amt, shield.shieldSourceName);
    }
    // redirect (Eye for an Eye): re-enter hurt() with the shield already
    // consumed so the primary damage applies normally (and any other
    // meta-driven bookkeeping for the original source still fires), then deal
    // an equal, independent instance of damage to the original source's
    // controller from Eye for an Eye itself. meta:null on the second call is a
    // recursion guard -- it cannot match any shield entry.
    let ns = hurt(ns0, who, amt, src, meta);
    ns = hurt(ns, shield.chosenSourceController, amt, shield.shieldSourceName, null);
    return ns;
  }
}
// Scarecrow / Al-abara's Carpet: player-level filtered damage prevention --
// repeatable for the rest of the turn against any creature source matching
// a named filter. Distinct from turnState.damageShields (one-time,
// exact-source): this re-checks a standing filter against every qualifying
// source, and is NOT consumed on a match.
if (amt > 0 && meta?.sourceIid) {
  const filters = s.turnState.filteredDamagePrevention?.[who] || [];
  if (filters.length) {
    const srcCardF = getBF(s, meta.sourceIid) || s.stack.find(item => item.card?.iid === meta.sourceIid)?.card;
    const matchedFilter = filters.find(f => filteredDamagePreventionMatches(f.filter, srcCardF, s));
    if (matchedFilter) {
      return dlog(s, `${matchedFilter.shieldSourceName} prevents ${amt} damage to ${who} from ${srcCardF.name}.`, 'effect');
    }
  }
}
// Energy Field: "Prevent all damage that would be dealt to you by sources you don't control."
if (amt > 0 && !meta?.isLifeLoss && meta?.sourceIid && s[who].bf.some(c => c.wardsOutside && !c.abilitiesLost)) {
  const by = getBF(s, meta.sourceIid)?.controller ?? s.stack.find(i => i.card?.iid === meta.sourceIid)?.caster ?? meta.sourceCard?.controller ?? s.turnState.acting?.who;
  if (by !== who) return dlog(s, `Energy Field prevents ${amt} damage.`, 'effect');
}
// Pariah: "All damage that would be dealt to you is dealt to enchanted creature instead."
const pariah = amt > 0 && !meta?.isLifeLoss && [...s.p.bf, ...s.o.bf].find(c => c.enchantments?.some(e => e.mod?.takesOwnerDamage && getBF(s, e.iid)?.controller === who));
if (pariah) return hurtCreature(dlog(s, `Pariah: ${pariah.name} takes the ${amt} damage.`, 'damage'), pariah.iid, amt, src, meta);
if (amt > 0) {
  const redirectTarget = getDamageRedirectTarget(s, who, meta);
  if (redirectTarget) {
    let ns = { ...s, [who]: { ...s[who], bf: s[who].bf.map(c =>
      c.iid === redirectTarget.iid ? { ...c, damage: c.damage + amt } : c
    ) } };
    ns = dlog(ns, `${amt} damage redirected from ${who} to ${redirectTarget.name}${src ? ` (from ${src})` : ""}.`, "damage");
    return checkDeath(ns);
  }
}
if (amt > 0) {
  // Forcefield-style identity-scoped shield: "prevent all but N of the next combat
  // damage from creature X" -- only matches the exact declared source, combat only.
  // Adapted from Card-Forge/forge (f/forcefield.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const cshield = s[who].combatDamageShield;
  if (cshield && meta?.combat && meta?.sourceIid === cshield.sourceIid) {
    const prevented = Math.max(0, amt - cshield.allowThrough);
    if (prevented > 0) {
      s = dlog({ ...s, [who]: { ...s[who], combatDamageShield: null } }, `${cshield.cardName || "Prevention effect"} prevents ${prevented} damage.`, "effect");
      amt -= prevented;
    }
  }
  // Flat "prevent the next N damage" shield -- Alabaster Potion and the existing
  // (previously inert) preventDamage1Any/preventDamage2ArtifactCreature/
  // preventDamage2Self/preventDamage1AnyReturnEnd cases all write this field.
  const shield = s[who].damageShield || 0;
  if (shield > 0 && amt > 0) {
    const prevented = Math.min(shield, amt);
    s = dlog({ ...s, [who]: { ...s[who], damageShield: shield - prevented } }, `Prevented ${prevented} damage to ${who}.`, "effect");
    amt -= prevented;
  }
}
const floor = amt > 0 ? getLifeFloor(s, who) : null;
const rawNl = s[who].life - amt;
const nl = (floor !== null && rawNl < floor) ? floor : rawNl;
let ns = { ...s, [who]: { ...s[who], life: nl, lifeAnim: amt > 0 ? "damage" : "heal" } };
if (amt > 0) {
  // Tracks total damage taken by each player this turn (Simulacrum). Reset at CLEANUP.
  ns = { ...ns, turnState: { ...ns.turnState, damageTakenThisTurn: { ...ns.turnState.damageTakenThisTurn, [who]: (ns.turnState.damageTakenThisTurn?.[who] || 0) + amt } } };
  // Tracks damage taken this turn by source permanent type (Reverse Polarity). Reset at CLEANUP.
  if (meta?.sourceType) {
    ns = { ...ns, turnState: { ...ns.turnState, damageBySourceType: {
      ...ns.turnState.damageBySourceType,
      [who]: {
        ...ns.turnState.damageBySourceType?.[who],
        [meta.sourceType]: (ns.turnState.damageBySourceType?.[who]?.[meta.sourceType] || 0) + amt,
      },
    } } };
  }
  // Whirling Dervish looks back at this at the end step. Not in damageLog, which hosts read as fights between creatures.
  if (meta?.sourceIid) {
    ns = { ...ns, turnState: { ...ns.turnState, playersHurt: [...(ns.turnState.playersHurt ?? []), { sourceId: meta.sourceIid, who }] } };
    ns = noteSorcery(ns, meta.sourceIid, amt);
  }
  ns = dlog(ns, `${who} takes ${amt} damage${src ? ` from ${src}` : ""}.`, "damage");
  // Living Artifact: "Whenever you're dealt damage, put that many vitality
  // counters on this Aura." Distinct from ON_DAMAGE_DEALT (which fires at
  // specific combat call sites and would double-count here) -- this is the
  // single hurt() choke point, so it fires exactly once per net amount
  // actually applied to a player, after all shields/redirects/floor logic.
  // Adapted from Card-Forge/forge (l/living_artifact.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  ns = emitEvent(ns, { type: 'ON_PLAYER_DAMAGED', payload: { who, amount: amt, sourceIid: meta?.sourceIid, sourceType: meta?.sourceType, combat: !!meta?.combat } });
  ns = { ...ns, turnState: { ...ns.turnState, hurtWho: [...(ns.turnState.hurtWho ?? []), who] } };
  // The same from the side of what dealt it. Damage to a creature comes from resolveCombat.
  if (meta?.sourceIid) ns = emitEvent(ns, { type: 'ON_DAMAGE_DEALT', payload: { sourceId: meta.sourceIid, targetId: who, amount: amt, combat: !!meta.combat } });
}
else if (amt < 0) ns = dlog(ns, `${who} gains ${-amt} life.`, "heal");
if (who === "p" && amt > 0) ns = { ...ns, peakDamage: Math.max(ns.peakDamage || 0, amt) };
// Lich: "You don't lose the game for having 0 or less life."
// Adapted from Card-Forge/forge (l/lich.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (nl <= 0 && !ns.over && !survivesZero(ns, who)) ns = { ...ns, over: { winner: who === "p" ? "o" : "p", reason: `${who} reached 0 life` } };
// Lich: "Whenever you're dealt damage, sacrifice that many nontoken
// permanents. If you can't, you lose the game." No token tracking exists
// (every permanent treated as nontoken, matching the Beasts of Bogardan
// SIMPLIFICATION in layers.js). Gated on !meta?.isLifeLoss so Lich's own
// "you lose life equal to your life total" ETB (life loss, not damage,
// per MTG rules) doesn't itself trigger the sacrifice clause.
// Adapted from Card-Forge/forge (l/lich.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (amt > 0 && ns[who].lichActive && !meta?.isLifeLoss) {
  const perms = ns[who].bf;
  if (perms.length < amt) {
    ns = { ...ns, over: { winner: who === "p" ? "o" : "p", reason: `${who} could not sacrifice enough permanents (Lich)` } };
  } else {
    let toSac = perms.slice(0, amt);
    for (const p of toSac) ns = zMove(ns, p.iid, who, who, "gy");
    ns = dlog(ns, `${who}'s Lich: sacrifices ${amt} permanent(s).`, "effect");
  }
}
// Elric's Oath: "Whenever you're dealt damage, sacrifice that many non-token permanents. If you can't, you lose the game."
const oath = amt > 0 && !ns.over && !meta?.isLifeLoss && ns[who].bf.find(c => c.paysInPermanents && !c.abilitiesLost);
if (oath) ns = askLater(ns, 'oathPrice', { source: oath, who, left: amt });
// Backfire: "Whenever enchanted creature deals damage to you, this Aura deals
// that much damage to that creature's controller." Its own damage names the
// Aura as the source, so it can't set itself off.
if (amt > 0 && !ns.over && !meta?.isLifeLoss) {
  const dealer = getBF(ns, meta?.sourceIid);
  for (const aura of dealer?.enchantments ?? []) {
    if (aura.mod?.backfire && aura.controller === who && !ns.over) {
      ns = triggerDamage(ns, auraCard(aura), who, dealer.controller, amt);
    }
  }
  ns = spiritLinkGain(ns, meta?.sourceIid, amt);
}
return ns;
}

/** Lich and Vicarious Entity: "You don't lose the game for having 0 or less life." */
export const survivesZero = (state, who) => Boolean(state[who].lichActive) || state[who].bf.some(c => c.survivesZeroLife && !c.abilitiesLost);

// Vicarious Entity has left: whoever has no life by then loses after all (CR 704.5a).
export function outOfLife(state) {
  const lost = state.over ? [] : ["p", "o"].filter(w => state[w].life <= 0 && !survivesZero(state, w));
  return lost.length ? { ...state, over: { winner: lost.length > 1 ? null : foeOf(lost[0]), reason: `${lost.join(" and ")} reached 0 life` } } : state;
}

// hurt() ends the duel with the first player who has no life left. If one spell did that to both, it's a draw.
export const allAtOnce = (before, after) => (!before.over && after.over && ["p", "o"].every(w => after[w].life <= 0 && !survivesZero(after, w)) ? outOfLife({ ...after, over: null }) : after);

// Losing life isn't damage: nothing prevents or redirects it, and nothing that waits for damage happens.
export function loseLife(s, who, amt, src) {
  if (amt <= 0) return s;
  const life = s[who].life - amt;
  const ns = dlog({ ...s, [who]: { ...s[who], life, lifeAnim: "damage" } }, `${who} loses ${amt} life (${src}).`, "damage");
  return life <= 0 && !ns.over && !survivesZero(ns, who) ? { ...ns, over: { winner: who === "p" ? "o" : "p", reason: `${who} reached 0 life` } } : ns;
}

// Spirit Link: "Whenever enchanted creature deals damage, you gain that much life."
// "You" is whoever controls the aura, not the creature.
export function spiritLinkGain(ns, dealerIid, amt) {
for (const aura of getBF(ns, dealerIid)?.enchantments ?? []) {
  if (aura.mod?.spiritLink && amt > 0 && !ns.over) ns = triggerDamage(ns, auraCard(aura), aura.controller, aura.controller, -amt);
}
return ns;
}

// --- DRAW REPLACEMENT CORE (Aladdin's Lamp replacement effect dispatcher) ----
// Core infrastructure for Aladdin's Lamp's "replace next draw" mechanic.
// Adapted from Card-Forge/forge (a/aladdins_lamp.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.

export const DRAW_FOLLOWUPS = {
  // Bazaar of Baghdad (3) and Jalum Tome (1): "..., then discard". The player picks
  // the cards through pendingCleanupDiscard. The AI, or a player with no more cards
  // than that, loses the last ones in hand.
  discardChosen(ns, who, fu) {
    const { hand } = ns[who];
    if (who === 'p' && hand.length > fu.count) {
      return { ...ns, pendingCleanupDiscard: { controller: 'p', count: fu.count, sourceName: fu.sourceName } };
    }
    for (const disc of hand.slice(-fu.count).reverse()) {
      ns = discardCard(ns, who, disc.iid, { cause: 'effect', sourceName: fu.sourceName });
      ns = dlog(ns, `${fu.sourceName}: ${who} discards ${disc.name}.`, "effect");
    }
    return ns;
  },

  revealDiscardIfNonland(ns, who, fu) {
    // Sindbad: draw 1, reveal, discard if not land.
    if (ns[who].hand.length) {
      const drawn = ns[who].hand[ns[who].hand.length - 1];
      ns = dlog(ns, `${fu.sourceName}: ${who} reveals ${drawn.name}.`, "effect");
      if (!isLand(drawn)) {
        ns = discardCard(ns, who, drawn.iid, { cause: 'effect', sourceName: fu.sourceName });
        ns = dlog(ns, `${fu.sourceName}: ${drawn.name} isn't a land -- discarded.`, "effect");
      }
    }
    return ns;
  },

  sylvanReturn,
  // Dream Cache: "..., then put two cards from your hand both on top of your library or both on the bottom of your library."
  cacheCards: (ns, who, { source }) => askLater(ns, 'cache', { source, who }),
};

export function runDrawFollowUps(ns, who, followUps) {
  for (const fu of followUps || []) {
    const fn = DRAW_FOLLOWUPS[fu.id];
    if (!fn) throw new Error(`[DuelCore] Unknown draw followUp: ${fu.id}`);
    ns = fn(ns, who, fu);
  }
  return ns;
}

// `chained` is how many Chains of Mephistopheles have replaced the first of these draws already.
// `studied`: the player has said no to Pursuit of Knowledge for the first of them.
export function performDraws(s, who, n, followUps = [], chained = 0, studied = false, dug = false) {
  let ns = s;
  let replaced = chained;
  for (let i = 0; i < n; i++) {
    // Pursuit of Knowledge: "If you would draw a card, you may put a study counter on this enchantment instead."
    const pursuit = !(studied && i === 0) && ns[who].bf.find(c => c.studiesForDraws && !c.abilitiesLost);
    if (pursuit) return askLater(ns, 'study', { who, iid: pursuit.iid, left: n - i, followUps, chained: replaced });
    // Abundance: "If you would draw a card, you may instead choose land or nonland and reveal cards ..."
    if (!(dug && i === 0) && ns[who].bf.some(c => c.drawsByKind && !c.abilitiesLost)) {
      return askLater(ns, 'abundance', { who, left: n - i, followUps, chained: replaced, studied: studied && i === 0 });
    }
    // Ring of Ma'ruf: draw replacement. Consumed BEFORE Aladdin's Lamp when both
    // are pending (documented ordering simplification -- real rules would let the
    // player order simultaneous replacements). See docs/ENGINE_CONTRACT_SPEC.md.
    // Adapted from Card-Forge/forge (r/ring_of_maruf.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    if ((ns[who].marufCharges || 0) > 0) {
      ns = { ...ns, [who]: { ...ns[who], marufCharges: ns[who].marufCharges - 1 } };
      if ((ns[who].binderIds || []).length) {
        // Suspend the draw loop like the lamp. No cardIids integrity list: the
        // pick shows the binder, which cannot change while the pick is pending.
        const pick = { who, remainingDraws: n - i - 1, followUps };
        ns = { ...ns, pendingMarufPicks: [...(ns.pendingMarufPicks || []), pick] };
        return dlog(ns, `Ring of Ma'r\u00fbf: ${who} chooses a card from outside the game.`, "effect");
      }
      // Empty binder: charge consumed, fizzle to a normal draw (fall through).
      ns = dlog(ns, `Ring of Ma'r\u00fbf: no cards outside the game -- drawing normally.`, "effect");
    }
    const charges = ns[who].lampCharges || [];
    if (charges.length && ns[who].lib.length) {
      // Aladdin's Lamp: LIFO charge consumption. Suspend the draw loop.
      const x = charges[charges.length - 1];
      ns = { ...ns, [who]: { ...ns[who], lampCharges: charges.slice(0, -1) } };
      const shownIids = ns[who].lib.slice(0, Math.min(x, ns[who].lib.length)).map(c => c.iid);
      const pick = { who, x: shownIids.length, cardIids: shownIids, remainingDraws: n - i - 1, followUps };
      ns = { ...ns, pendingLampPicks: [...(ns.pendingLampPicks || []), pick] };
      return dlog(ns, `Aladdin's Lamp: ${who} looks at the top ${shownIids.length} card(s).`, "effect");
    }
    if (charges.length && !ns[who].lib.length) {
      // Charge queued but library empty: consume charge, fall through to deck-out.
      ns = { ...ns, [who]: { ...ns[who], lampCharges: charges.slice(0, -1) } };
    }
    // Chains of Mephistopheles: "If a player would draw a card except the first one they draw in each of their draw
    // steps, that player discards a card instead. If the player discards a card this way, they draw a card. If the
    // player doesn't discard a card this way, they mill a card." With two of them, the draw after the discard is
    // replaced once more. The draws wait while the player picks a card.
    const drawStep = ns.phase === PHASE.DRAW && ns.active === who;
    if (!(drawStep && !ns.turnState.drewInDrawStep) && replaced < everyone(ns).filter(c => c.id === "chains_of_mephistopheles" && !c.abilitiesLost).length) {
      if (ns[who].hand.length) return askLater(ns, 'chains', { who, left: n - i, followUps, chained: replaced });
      const [milled] = ns[who].lib;
      if (milled) ns = dlog(zMove(ns, milled.iid, who, who, "gy"), `Chains of Mephistopheles: ${who} mills ${milled.name} instead of drawing.`, "effect");
      replaced = 0;
      continue;
    }
    replaced = 0;
    // === Single-draw body: identical to legacy drawD logic ===
    if (!ns[who].lib.length) {
      return { ...ns, over: { winner: who === "p" ? "o" : "p", reason: `${who} drew from empty library` } };
    }
    const [top, ...rest] = ns[who].lib;
    ns = { ...ns, [who]: { ...ns[who], lib: rest, hand: [...ns[who].hand, top] } };
    if (drawStep && !ns.turnState.drewInDrawStep) ns = { ...ns, turnState: { ...ns.turnState, drewInDrawStep: true } };
    // Fasting: "When you draw a card, destroy this enchantment." performDraws
    // is the single choke point for every draw this engine performs (draw
    // step, Ancestral Recall, Sylvan Library, Howling Mine, ...), so this one
    // insertion point covers all of them. Scoped to `who` (Fasting's own
    // controller) -- doesn't fire when a different player draws. The
    // draw-step skip-instead replacement (DRAW phase block above) bypasses
    // this function entirely, so it correctly never fires there either.
    // Booby Trap: "When the chosen player draws a card with the chosen name"
    for (const trap of ns[who === "p" ? "o" : "p"].bf.filter(c => c.trapName === top.name && !c.abilitiesLost)) {
      ns = emitEvent(dlog(ns, `${trap.name}: ${who} draws ${top.name}.`, "effect"), { type: "ON_TRAP_DRAWN", payload: { cardId: trap.iid, who } });
    }
    const fastingCard = ns[who].bf.find(c => c.name === "Fasting");
    if (fastingCard) {
      ns = trigger(ns, { card: fastingCard, controller: who, run: 'destroyFasting', event: 'ON_DRAW' }, { who, iid: fastingCard.iid });
    }
    // Underworld Dreams: "Whenever an opponent draws a card, this enchantment deals 1 damage to that player."
    const foe = who === "p" ? "o" : "p";
    for (const dreams of ns[foe].bf.filter(c => c.id === "underworld_dreams")) {
      ns = triggerDamage(ns, dreams, foe, who, numberOn(dreams, 0, 1), { event: 'ON_DRAW' });
    }
  }
  return runDrawFollowUps(ns, who, followUps);
}

export function drawD(s, who, n = 1) {
  return performDraws(s, who, n, []);
}

// What effects have left on a permanent. None of these fields is printed on a card.
export const FORGOTTEN_ON_LEAVING = [
  "abilitiesLost", "attackedLastTurn", "bandId", "beganTurnUntapped", "berserked", "bleached", "blocksAllAttackers", "canAttackDespiteDefender", "cantAttackTurn", "cantBlockThisTurn", "cantPreventOrRedirectDamage",
  "cantRegenerateThisTurn", "damageSeen", "damageShield", "destroyAtNextEnd", "destroyIfIdleAtEnd", "exileAtNextEnd", "wordsBefore", "ebonyHorsed", "exileOnDeathThisTurn", "forestWhile",
  "hasDamagedPlayers", "holdsIids", "shieldsIid", "equipsIid", "hexesIid", "preyOf", "backInUpkeepOf", "lockedByIid", "lockedWhileThere","raisedBy", "mustAttack", "mustBlock", "signals", "quieted", "standsInFor", "fusedWith", "secondAbility", "paralyzed", "parched", "preventAllDamageByThisTurn", "preventAllDamageToThisTurn", "preventCombatDamageDealt",
  "echoSeenBy", "whileTappedPump", "hushed", "ignoredCurses", "goesAtCleanup", "animatedFrom", "isNow","ophionMark", "regenerating", "returnToHandNextEnd", "skipNextUntap", "swampFor", "untapStepsSkipRemaining", "vaultIids",
];

/** Fusion is gone, or its creature is about to leave: they are two again. SIMPLIFICATION: Auras, damage and later counters stay on the first. */
export function parted(state, iid) {
  const c = getBF(state, iid);
  if (!c?.fusedWith) return state;
  const { own, other } = c.fusedWith;
  const { tapped, damage, enchantments, eotBuffs, attacking, blocking, controller, owner } = c;
  const counters = Object.fromEntries(Object.entries(c.counters ?? {}).map(([k, n]) => [k, n - (other.counters?.[k] ?? 0)]).filter(([, n]) => n > 0));
  const first = { ...own, tapped, damage, enchantments, eotBuffs, attacking, blocking, controller, owner, counters };
  const lord = other.owner ?? other.controller;
  const second = { ...other, tapped, damage: 0, enchantments: [], eotBuffs: [], attacking: false, blocking: null, controller, owner: lord === controller ? undefined : lord };
  const ns = { ...state, [controller]: { ...state[controller], bf: [...state[controller].bf.map(x => (x.iid === iid ? first : x)), second] } };
  return recomputeTypeEffects(dlog(ns, `${own.name} and ${other.name} come apart.`, "effect"));
}

export function zMove(s, iid, fw, tw, tz, opts = {}) {
const melt = tz !== "bf" && getBF(s, iid)?.fusedWith;
if (melt) {
  // Fusion: both cards go where the creature goes. The Auras fall off the first one.
  const { iid: otherIid } = melt.other;
  return zMove(zMove(parted(s, iid), iid, fw, tw, tz, opts), otherIid, fw, tw, tz, opts);
}
// Worms of the Earth: "Lands can't enter the battlefield." zMove is the
// single choke point for every zone move, so this one check (alongside the
// PLAY_LAND gate in the reducer, which blocks the *other* half of the
// card's text -- "players can't play lands") covers every current path a
// land could reach the battlefield. Bails out before removing the card from
// its origin zone, so the land simply stays put.
if (tz === "bf") {
  const preCard = ["hand","bf","gy","exile","lib"].map(z => s[fw]?.[z]?.find(c => c.iid === iid)).find(Boolean);
  if (preCard && isLand(preCard) && [...s.p.bf, ...s.o.bf].some(x => x.name === "Worms of the Earth")) {
    return dlog(s, "Worms of the Earth: lands can't enter the battlefield.", "rule");
  }
}
let card = null;
let fromZone = null;
let ns = { ...s };
for (const z of ["hand","bf","gy","exile","lib"]) {
const idx = ns[fw]?.[z]?.findIndex(c => c.iid === iid);
if (idx !== undefined && idx >= 0) {
card = ns[fw][z][idx];
fromZone = z;
ns = { ...ns, [fw]: { ...ns[fw], [z]: ns[fw][z].filter((_, i) => i !== idx) } };
break;
}
}
if (!card) return s;

// Firestorm Phoenix: "If this creature would die, return it to its owner's hand instead."
const rises = fromZone === "bf" && tz === "gy" && card.id === "firestorm_phoenix" && isCre(card) && !card.abilitiesLost;
if (rises) tz = "hand";
// Hand of Anubis: "The next time target creature would die this turn, return it to its owner's hand instead."
if (fromZone === "bf" && tz === "gy" && isCre(card) && card.eotBuffs?.some(b => b.anubis)) {
  tz = "hand";
  ns = dlog(ns, `${card.name} goes back to its owner's hand instead of dying (Hand of Anubis).`, "effect");
}
// Whippoorwill and Runesword: "If the creature would die this turn, exile it instead."
if (fromZone === "bf" && tz === "gy" && isCre(card) && card.exileOnDeathThisTurn) tz = "exile";
// Ophion: "The next time target creature would die, instead exile that creature and its controller creates a 2/2 black Zombie creature token."
const raisesZombie = fromZone === "bf" && tz === "gy" && isCre(card) && card.ophionMark;
if (raisesZombie) tz = "exile";

// A card that someone else controls goes to its owner's graveyard, hand, exile or library (CR 400.3).
if (fromZone === "bf" && tz !== "bf" && !opts.suppressLeaveEvent && card.owner) tw = card.owner;

// The other way round: an Aura that leaves the battlefield stops affecting its host.
const freedHost = fromZone === "bf" && tz !== "bf"
  ? [...ns.p.bf, ...ns.o.bf].find(c => c.enchantments?.some(e => e.iid === iid)) : null;
if (freedHost) {
  const side = freedHost.controller;
  ns = { ...ns, [side]: { ...ns[side], bf: ns[side].bf.map(c => c.iid !== freedHost.iid ? c : {
    ...c,
    enchantments: c.enchantments.filter(e => e.iid !== iid),
    ...(c.activated?.fromAura === iid && { activated: undefined }),
  }) } };
}

// Cascade aura removal: when a permanent leaves the battlefield,
// all attached auras go to their controller's graveyard. (SYSTEMS.md S10)
if (card.enchantments?.length) {
for (const aura of card.enchantments) {
const auraOwner = aura.controller || fw;
ns = dlog(ns, `${aura.name} falls off ${card.name}.`, "effect");
ns = withoutAuraCard(ns, aura.iid);
ns = auraBuried(ns, aura, auraOwner);
// Takklemaggot: "When enchanted creature dies, that creature's controller
// chooses a creature this card could enchant..." -- the generic fall-off
// above already dropped it into auraOwner's graveyard (the baseline every
// aura gets); this extends that with Takklemaggot's own death trigger,
// specifically scoped to the host actually dying (tz === "gy"), not just
// leaving the battlefield some other way (bounce/exile).
if (aura.name === "Takklemaggot" && isCre(card) && tz === "gy") {
  ns = takklemaggotDeathTrigger(ns, fw, aura);
}
if (aura.name === "Goblin Shrine") ns = shrineFalls(ns, auraCard(aura), auraOwner);
}
}

// A copy that leaves is its own card again (enterAsCopy), but not while it's phased out. lastForm is what it
// was, for the abilities that look back at it (findLeftBattlefieldCard).
const wasCopy = card.ownCard && tz !== "bf" && !opts.suppressLeaveEvent;
let a = { ...(wasCopy ? card.ownCard : card), controller: tw };
if (wasCopy) a.lastForm = card;
else if (fromZone === "bf" || !(tz === "gy" || tz === "exile")) delete a.lastForm;
if (tz === "bf") {
// Assign a monotonic enter-timestamp for layer ordering (CR 613.7d).
const ts = (ns.layerClock ?? 0) + 1;
ns = { ...ns, layerClock: ts };
a = { ...a, tapped: !!card.entersTapped || kismetTaps(ns, card, tw), summoningSick: !hasKw(card, KEYWORDS.HASTE.id), attacking: false, blocking: null, damage: 0, eotBuffs: [], enchantments: [], enterTs: ts,
  ...(fw !== tw && { owner: fw }),
  // Its own counters come with it from any zone, as when Animate Dead returns a Clockwork Beast.
  ...(card.etbCounters && fromZone !== "bf" && { counters: { ...card.etbCounters } }),
  ...(fromZone !== "bf" && randomTraits(card, ns, tw)) };
}
if (tz === "gy" || tz === "hand" || tz === "exile" || tz === "lib") {
// Strip typeEff/subtypeEff/colorEff/landTypeOverride here too -- a land that dies
// while animated by Living Lands must arrive in the gy as a plain land, not a creature.
// Also strip Raging River-related fields.
a = { ...a, tapped: false, damage: 0, counters: {}, attacking: false, blocking: null, eotBuffs: [], enchantments: [],
  typeEff: undefined, subtypeEff: undefined, colorEff: undefined, landTypeOverride: undefined,
  riverSide: undefined, riverPile: undefined, resting: undefined, attackedThisTurn: undefined };
// Sleight of Mind changed the permanent. In any other zone the card reads as printed.
if (a.printedWords) {
  const { printedWords, ...rest } = a;
  a = { ...rest, ...printedWords };
}
// So does a Primal Clay or Shapeshifter that had taken a form, unless it's phased out.
if (!opts.suppressLeaveEvent) {
  delete a.chosenNumber;
  delete a.owner;
  delete a.controlGrant;
  // It's a new object if it comes back (CR 400.7), so nothing that happened to it counts any more.
  if (a.animatedFrom) { const { until: _, ...before } = a.animatedFrom; a = { ...a, ...before }; }
  for (const field of FORGOTTEN_ON_LEAVING) delete a[field];
  if (a.copyValues) a ={ ...withoutPrinted(a), ...printedOf(a) };
}
giveAbility(a, null);
}
// CR 111.7: a token that leaves the battlefield ceases to exist -- do not
// place it into the destination zone. zMove is the single choke point for
// every bf -> gy/exile/hand/lib move, so this one check covers every path a
// token could leave the battlefield (death, bounce, exile, sacrifice).
const tokenVanishes = card.isToken && fromZone === 'bf' && tz !== 'bf';
delete a.faceDown; // In exile. See Knowledge Vault.
let moved = tokenVanishes ? ns : { ...ns, [tw]: { ...ns[tw], [tz]: [...ns[tw][tz], a] } };
// "Until that player's next turn, that player plays with that card revealed in their hand and can't play it."
if (rises && !tokenVanishes) moved = dlog({ ...moved, [tw]: { ...moved[tw], grounded: [...(moved[tw].grounded ?? []), iid] } }, `${card.name} rises from the ashes and returns to ${tw}'s hand.`, "effect");

// ON_PERMANENT_LEAVES_BF: generic leaves-the-battlefield event. Fires alongside
// ON_CREATURE_DIES (below, for a creature that goes to the graveyard) rather than
// replacing it -- zMove is the single choke point for every bf -> gy/exile/hand
// move, so this one emission site covers lands, artifacts, enchantments, and
// creatures. Does not fire for bf -> bf control changes.
// opts.suppressLeaveEvent: one-shot phasing (Oubliette) -- a phased-out
// permanent has not "left the battlefield" for trigger purposes (CR 702.26),
// so the phase-out zMove passes this flag to skip the emission entirely.
// Nothing else in this function reads opts.
if (fromZone === 'bf' && tz !== 'bf' && !opts.suppressLeaveEvent) {
  if (isCre(card) && tz === 'gy') {
    // Tracks creatures that died this turn (Khabál Ghoul). Reset at CLEANUP.
    moved = { ...moved, turnState: { ...moved.turnState, creaturesDiedThisTurn: [...(moved.turnState.creaturesDiedThisTurn || []), iid] } };
    // Necropolis of Azar: "Whenever a non-black creature is put into any graveyard from play,
    // put a husk counter on Necropolis of Azar."
    if (!hasColor(card, "B")) {
      for (const w of ["p", "o"]) {
        for (const c of moved[w].bf.filter(x => x.id === "necropolis_of_azar")) {
          moved = trigger(moved, { card: c, controller: w, run: 'addCounter' }, { iid: c.iid, kind: "HUSK" });
        }
      }
    }
    // Creature Bond: "When enchanted creature dies, this Aura deals damage equal to that creature's toughness to the
    // creature's controller." Its toughness is what it was on the battlefield.
    for (const aura of (card.enchantments ?? []).filter(e => e.mod?.creatureBond)) {
      const tou = getTou(card, s);
      if (tou > 0) moved = triggerDamage(moved, auraCard(aura), aura.controller ?? fw, fw, tou);
    }
    // Bequeathal: "When enchanted creature dies, you draw two cards."
    for (const aura of (card.enchantments ?? []).filter(e => e.mod?.whenHostDies)) {
      // Incendiary counts the counters that the Aura had.
      const source = { ...auraCard(aura), controller: aura.controller ?? fw, counters: getBF(s, aura.iid)?.counters ?? {}, hostController: fw };
      moved = trigger(moved, { card: source, controller: source.controller, run: 'script' }, { source, steps: aura.mod.whenHostDies });
    }
    // Sandals of Abdallah: "When that creature dies this turn, destroy this artifact."
    for (const { sandalsIid } of (card.eotBuffs ?? []).filter(b => b.sandalsIid)) {
      const sandals = getBF(moved, sandalsIid);
      if (sandals) {
        moved = trigger(moved, { card: sandals, controller: sandals.controller, run: 'destroy', text: `When ${card.name} dies this turn, destroy this artifact.` },
          { iid: sandalsIid, message: `${sandals.name} is destroyed, because ${card.name} died.` });
      }
    }
    moved = whenCreatureDies(moved, card, fw, tw);
  }
  moved = whenPermanentLeaves(moved, card, fw);
  // Holy Grail: "When Holy Grail enters your graveyard from the battlefield, you gain 20 life."
  if (card.grail && !card.abilitiesLost && tz === "gy" && tw === fw) moved = triggerDamage(moved, card, fw, fw, -card.grail.gives);
  // War Barge: "When this artifact leaves the battlefield this turn, destroy that creature. A creature
  // destroyed this way can't be regenerated."
  for (const c of [...moved.p.bf, ...moved.o.bf].filter(x => x.eotBuffs?.some(b => b.warBargeIid === iid))) {
    moved = trigger(moved, { card, controller: fw, run: 'destroy', targets: [c.iid], text: `When this artifact leaves the battlefield this turn, destroy ${c.name}. It can't be regenerated.` },
      { iid: c.iid, source: card, message: `${card.name} leaves and takes ${c.name} with it.` });
  }
  // Animate Dead: "When this Aura leaves the battlefield, that creature's controller sacrifices it."
  if (freedHost?.enchantments.some(e => e.iid === iid && e.mod?.raisedHost)) {
    moved = trigger(moved, { card, controller: fw, run: 'sacrifice', text: `When this Aura leaves the battlefield, ${freedHost.name}'s controller sacrifices it.` },
      { iid: freedHost.iid, message: `${freedHost.name} is sacrificed, because ${card.name} is gone.` });
  }
  if (card.id === "goblin_shrine") moved = shrineFalls(moved, card, fw);
  if (freedHost?.enchantments.some(e => e.iid === iid && e.mod?.fuses)) moved = parted(moved, freedHost.iid);
  if (card.standsInFor) moved = neverBack(moved, card.standsInFor);
  moved = emitEvent(moved, { type: 'ON_PERMANENT_LEAVES_BF', leaver: card, payload: {
    cardIid: iid,
    previousController: fw,
    wasLand: isLand(card),
    wasArtifact: isArt(card),
    wasEnchantment: isEnch(card), // Scrapheap
    wasCreature: isCre(card),
    wasToken: Boolean(card.isToken), // Jinxed Ring
    owner: card.owner ?? fw,
    destination: tz,
  } });
  // No Rest for the Wicked: the creature cards that went to a graveyard from the battlefield this turn.
  if (isCre(card) && tz === 'gy' && !card.isToken) moved = { ...moved, turnState: { ...moved.turnState, fell: [...(moved.turnState.fell ?? []), iid] } };
  // A creature dies, whether by damage, by a spell or as a sacrifice. blockingId and blockedByIds are for Abu Ja'far.
  if (isCre(card) && tz === 'gy') {
    moved = emitEvent(moved, { type: 'ON_CREATURE_DIES', leaver: card, payload: {
      cardId: iid,
      previousController: fw,
      owner: card.owner ?? fw,
      wasToken: Boolean(card.isToken),
      hadShadow: hasKw(card, 'SHADOW', s), // Dauthi Ghoul
      wasGreen: hasColor(card, 'G'), // Bereavement
      fungus: card.counters?.FUNGUS ?? 0, // Sporogenesis
      blockingId: card.blocking || null,
      ...(card.blocking && s.alsoBlocks?.[iid] && { alsoBlockingIds: s.alsoBlocks[iid] }),
      blockedByIds: [...moved.p.bf, ...moved.o.bf].filter(x => x.blocking && (x.blocking === iid || s.alsoBlocks?.[x.iid]?.includes(iid))).map(x => x.iid),
    } });
  }
  moved = processTriggerQueue(moved);
}
// The Zombie knows by its sourceIid whose card goes to the graveyard when it dies. See whenCreatureDies.
if (raisesZombie) moved = dlog(createToken(moved, "ophion_zombie", 1, fw, iid), `${card.name} is exiled instead of dying, and a Zombie takes its place (Ophion).`, "effect");
// Battlefield membership changed in either direction -- re-bake typeEff/subtypeEff/
// colorEff/landTypeOverride for every remaining permanent (e.g. Living Lands itself
// leaving reverts every animated Forest; a land entering while Blood Moon is out is
// immediately neutered). zMove is the single choke point for every zone move, so one
// call here covers checkDeath, destroy/bounce effects, and tutor-to-bf effects alike.
if (tz === 'bf' || fromZone === 'bf') {
  moved = recomputeTypeEffects(moved);
}
// It enters without having been cast. Phasing in is not entering.
if (tz === 'bf' && fromZone !== 'bf' && !opts.phasing) {
  moved = a.effect in COPIERS ? askWhatToCopy(moved, a) : enterEffect(moved, a);
  moved = processTriggerQueue(entered(moved, iid));
}
// A creature that only lived because of the Aura dies now.
return freedHost ? checkDeath(moved) : moved;
}

// A permanent has entered the battlefield: played, cast or put there. Ankh of Mishra and Electric Eel wait for that.
// Arboria needs to know whether players did anything on their own turn. See attackBan.
export function entered(state, iid) {
  if (!getBF(state, iid)) return state;
  const marked = cursed(state, iid);
  const c = getBF(marked, iid);
  const ns = whenPermanentEnters(c.isToken ? marked : notedDeed(marked, c.controller), c);
  return emitEvent(ns, { type: 'ON_PERMANENT_ENTERS', payload: { cardId: iid, who: c.controller } });
}

// Cursed Ground, a rule of some dungeons (docs/SYSTEMS.md S9.5): creatures enter with a -1/-1 counter, unless that would
// kill them. Whoever is still asked what the creature is (Clone, Primal Clay, Shapeshifter) answers first. See settled.
export const ASKED_WHAT_IT_IS = new Set(['enterAsCopy', 'primalClayChoice', 'numberChoice']);

export function cursed(state, iid) {
  const c = getBF(state, iid);
  if (state.dungeonMod !== "CURSED_GROUND" || !c) return state;
  const { pendingChoice: asked } = state;
  if (asked?.sourceCardId === iid && ASKED_WHAT_IT_IS.has(asked.kind)) return altered(state, iid, () => ({ unsettled: true }));
  if (!isCre(c) || getTou(c, state) <= 1) return state;
  return dlog(addCounters(state, iid, "M1M1", 1), `Cursed Ground: ${c.name} enters with a -1/-1 counter.`, "effect");
}

export const settled = (state, iid) => (getBF(state, iid)?.unsettled ? cursed(altered(state, iid, () => ({ unsettled: undefined })), iid) : state);

export const notedDeed = (state, who) => (who === state.active && !state.turnState.didSomething
  ? { ...state, turnState: { ...state.turnState, didSomething: true } } : state);

// Goblin Shrine: "When this Aura leaves the battlefield, it deals 1 damage to each Goblin creature."
export const shrineFalls = (state, card, controller) => trigger(state, { card, controller, run: 'hurtGoblins', event: 'ON_PERMANENT_LEAVES_BF' }, { source: card });

export const withCounter = (card, kind, n) => ({ ...card, counters: { ...card.counters, [kind]: Math.max(0, (card.counters?.[kind] ?? 0) + n) } });

/** Puts n counters of a kind on a permanent, or takes them off, whoever controls it. */
export function addCounters(state, iid, kind, n) {
  const w = getBF(state, iid)?.controller;
  return w ? { ...state, [w]: { ...state[w], bf: state[w].bf.map(c => c.iid === iid ? withCounter(c, kind, n) : c) } } : state;
}

// An attached Aura is stored twice: as a record in its host's enchantments[],
// and as its own card on its controller's battlefield. Drops the card.
export function withoutAuraCard(state, iid) {
  const drop = side => ({ ...side, bf: side.bf.filter(c => c.iid !== iid) });
  return { ...state, p: drop(state.p), o: drop(state.o) };
}

// Attaches an Aura that isn't a plain modifier (enchantCreature does those) to a permanent. RESOLVE_STACK
// puts the Aura's own card onto the battlefield.
export function attachAura(state, hostIid, card, controller, mod) {
  const w = getBF(state, hostIid).controller;
  const record = { iid: card.iid, name: card.name, mod, controller, cardData: { ...card }, enterTs: state.layerClock ?? 0 };
  return { ...state, [w]: { ...state[w], bf: state[w].bf.map(c => (c.iid === hostIid ? { ...c, enchantments: [...(c.enchantments ?? []), record] } : c)) } };
}

/** The Oaths and Keepers compare the two players: is the opponent of `who` ahead in this, by at least `by`? */
export function outdone(state, who, measure) {
  const count = w => ({
    creatures: () => state[w].bf.filter(isCre).length,
    lands: () => state[w].bf.filter(isLand).length,
    life: () => state[w].life,
    hand: () => state[w].hand.length,
    // The one with fewer creature cards in their graveyard is the one to go for.
    buried: () => -state[w].gy.filter(isCre).length,
  })[measure.split(':')[0]]();
  return count(foeOf(who)) - count(who) >= Number(measure.split(':')[1] ?? 1);
}

// An Aura spell with nothing to go on goes to the graveyard instead of the battlefield (CR 608.2b, 303.4).
export function auraWithoutHost(state, card, controller, message = null) {
  const ns = { ...state, skipEtbPush: true, [controller]: { ...state[controller], gy: [...state[controller].gy, { ...card }] } };
  return message ? dlog(ns, message, "effect") : ns;
}

// Destroys one Aura on a permanent, given its record.
export function destroyAura(state, host, aura) {
  if (getBF(state, aura.iid)) return zMove(state, aura.iid, aura.controller, aura.controller, "gy");
  const owner = aura.controller || host.controller;
  const ns = { ...state, [host.controller]: { ...state[host.controller], bf: state[host.controller].bf.map(c =>
    c.iid === host.iid ? { ...c, enchantments: c.enchantments.filter(e => e.iid !== aura.iid) } : c) } };
  return auraBuried(ns, aura, owner);
}

// An attached Aura goes to the graveyard. It leaves the battlefield like anything else, as Rancor does.
function auraBuried(state, aura, owner) {
  const card = { ...(aura.cardData?.ownCard ?? aura.cardData) }; // ownCard: a Copy Enchantment
  const ns = { ...state, [owner]: { ...state[owner], gy: [...state[owner].gy, card] } };
  return emitEvent(ns, { type: 'ON_PERMANENT_LEAVES_BF', leaver: card, payload: {
    cardIid: card.iid, previousController: owner, wasLand: false, wasArtifact: isArt(card), wasCreature: false,
    wasToken: false, owner, destination: 'gy',
  } });
}

// The ability a permanent has without the help of a lord.
export const ownAbility = c => (c.activated?.fromLord ? undefined : c.activated);

// Zombie Master: puts the ability a lord gives on this permanent, or takes the last one
// away. It is the permanent's `activated` if it has none of its own, and else its
// `lordAbilityGiven`. A second copy of the same ability would add nothing. Changes `c`.
export const LORD_ABILITY_ID = "fromLord";

export function giveAbility(c, given, more = []) {
  // Slivers give each other any number of abilities. These go with the side abilities, once for each id.
  if (more.length || c.activatedAbilities?.some(a => a.fromLord)) {
    const all = [...(c.activatedAbilities ?? []).filter(a => !a.fromLord), ...more.filter((a, i) => more.findIndex(b => b.id === a.id) === i).map(a => ({ ...a, fromLord: true }))];
    if (all.length) c.activatedAbilities = all; else delete c.activatedAbilities;
  }
  if (c.activated?.fromLord) delete c.activated;
  delete c.lordAbilityGiven;
  if (!given) return;
  if (!c.activated) c.activated = { ...given, fromLord: true };
  else if (c.activated.effect !== given.effect || c.activated.cost !== given.cost) c.lordAbilityGiven = { ...given, id: LORD_ABILITY_ID };
}

// --- LAYER 4 TYPE-EFFECT BAKING -----------------------------------------------
// Bakes the Layer 3/4 (and Layer-5 color, where a type effect also sets it) result
// of computeCharacteristics onto each battlefield permanent as typeEff/subtypeEff/
// colorEff/landTypeOverride. isCre/isLand and every hot-loop combat/death/AI
// predicate read these baked fields instead of calling computeCharacteristics
// per-invocation (walking every battlefield effect on every isCre() call would be
// far too expensive in combat resolution and MCTS/AI search). Absent fields mean
// "no active type-changing effect, use the printed value." See docs/SYSTEMS.md S18.9.
export function recomputeTypeEffects(state) {
  let ns = state;
  for (const w of ["p", "o"]) {
    let lostCombatIids = [];
    const bf = ns[w].bf.map(c => {
      const ch = computeCharacteristics(c, ns);
      const baseTypeStr = c.type ?? "";
      const baseSubtypeStr = c.subtype ?? "";
      const computedTypeStr = ch.types.join(" ");
      const computedSubtypeStr = ch.subtypes.join(" ");
      const next = { ...c };
      next.typeEff = computedTypeStr !== baseTypeStr ? computedTypeStr : undefined;
      next.subtypeEff = computedSubtypeStr !== baseSubtypeStr ? computedSubtypeStr : undefined;
      next.colorEff = ch.color !== (c.color ?? "") ? ch.color : undefined;
      next.landTypeOverride = ch.landTypeOverride || undefined;
      if (ch.abilitiesLost || c.abilitiesLost) next.abilitiesLost = ch.abilitiesLost || undefined; // Titania's Song
      giveAbility(next, ch.givenAbility, ch.moreAbilities);
      // CR 506.4-adjacent: a permanent that stops being a creature is removed from
      // combat. Follows the same pattern as the ebonyHorse case (clear attacking/
      // blocking, splice from state.attackers) for a creature leaving combat alive --
      // see docs/SYSTEMS.md S18.9 for why this doesn't also touch state.blockers.
      if (isCre(c) && !isCre(next) && (c.attacking || c.blocking)) {
        lostCombatIids.push(c.iid);
        next.attacking = false;
        next.blocking = null;
        // CR 702.22f: removed from combat means removed from its band too.
        next.bandId = null;
      }
      return next;
    });
    ns = { ...ns, [w]: { ...ns[w], bf } };
    if (lostCombatIids.length) {
      ns = { ...ns, attackers: ns.attackers.filter(id => !lostCombatIids.includes(id)) };
    }
  }
  return ns;
}

// Whether an ability that may only be activated once or twice each turn has been, this turn.
export function isUsedUp(card, act, state) {
  const most = act.onceEachTurn ? 1 : act.usesEachTurn;
  return Boolean(most) && (state.turnState.activatedOnceIids || []).filter(iid => iid === usedAs(card, act)).length >= most;
}

/** What such a use is noted as. Kaleidescope Beast has one for each color, and each of them counts by itself. */
export const usedAs = (card, act) => (act.countsAlone ? `${card.iid}:${act.id}` : card.iid);

// What a regeneration shield does instead of letting the creature be destroyed.
export function regenerateNow(state, c) {
  const w = c.controller;
  let ns = tapPermanent(state, w, c.iid);
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x =>
    x.iid === c.iid ? { ...x, damage: 0, regenerating: false, ...(x.damageSeen && { damageSeen: undefined }), attacking: false, blocking: null, bandId: null } : x
  )}};
  // It is removed from combat (CR 701.19a). What it was blocking stays blocked, so `blockers` keeps it.
  if (ns.attackers.includes(c.iid) || c.blocking) {
    ns = { ...ns, attackers: ns.attackers.filter(iid => iid !== c.iid),
      turnState: { ...ns.turnState, foughtIids: [...(ns.turnState.foughtIids ?? []), c.iid] } };
  }
  ns = dlog(ns, `${c.name} regenerates.`, "effect");
  // Skeleton Scavengers: "When it regenerates this way, put a +1/+1 counter on it."
  if (c.regenerating === 'grows') ns = trigger(ns, { card: c, controller: w, run: 'addCounter' }, { iid: c.iid, kind: 'P1P1' });
  return c.lifeWhenGone && !c.abilitiesLost ? triggerDamage(ns, c, w, w, -c.lifeWhenGone) : ns;
}

// Whether this creature is regenerated if it would be destroyed now. Clergy of the Holy Nimbus always is, but
// nothing helps a creature without toughness (CR 704.5f).
export const willRegenerate = (c, state) => !c.cantRegenerateThisTurn
  && Boolean(c.regenerating || (c.alwaysRegenerates && !c.abilitiesLost && getTou(c, state) > 0));

// Destroys a permanent the way a card's "destroy" does: a regenerating creature
// stays, unless the source says it can't be regenerated. Damage and combat go
// through checkDeath instead.
export function destroyPermanent(state, target, source, message = `${source.name} destroys ${target.name}.`) {
  const c = getBF(state, target.iid);
  if (!c) return state;
  if (willRegenerate(c, state) && isCre(c) && !/can't be regenerated/i.test(source?.text ?? "")) {
    return regenerateNow(state, c);
  }
  return zMove(noteDestroyed(message ? dlog(state, message, "effect") : state, c, source), c.iid, c.controller, c.controller, "gy");
}

// Fungusaur: "Whenever this creature is dealt damage, put a +1/+1 counter on it." Every way of dealing
// damage ends in checkDeath, so that is where new damage is noticed. Damage from several sources at
// once counts once. `before` is the state as checkDeath found it.
export function growFromDamage(state, before) {
  let ns = state;
  const seen = c => (c.damageSeen?.turn === state.turn ? c.damageSeen.amount : 0);
  for (const old of [...before.p.bf, ...before.o.bf].filter(c => c.growsWhenDamaged)) {
    const c = getBF(ns, old.iid);
    if (!c) continue;
    if (c.damage !== seen(c)) {
      const w = c.controller;
      ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x => x.iid === c.iid ? { ...x, damageSeen: { turn: ns.turn, amount: c.damage } } : x) } };
    }
    if (old.damage > seen(old)) ns = trigger(ns, { card: c, controller: c.controller, run: 'addCounter' }, { iid: c.iid, kind: 'P1P1' });
  }
  return ns;
}

// Whether state-based actions put this permanent into the graveyard.
export function isDying(c, state) {
  if (!isCre(c)) return false;
  // Still a 0/0, because its controller is choosing what it enters as.
  if (['enterAsCopy', 'primalClayChoice', 'payToEnter', 'devour'].includes(state.pendingChoice?.kind) && state.pendingChoice.sourceCardId === c.iid) return false;
  if (state.waitingQuestions?.some(q => ['payToEnter', 'devour'].includes(q.kind) && q.args.source.iid === c.iid)) return false;
  const tou = getTou(c, state);
  return tou <= 0 ||                                                               // SBE S5.4: indestructible does not save it
    (c.damage >= tou && !hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, state)); // SBE S5.5
}

// A creature can also lose toughness without being dealt damage: a lord leaves, or the Forest that
// Kird Ape needs. Nothing calls checkDeath for that, so the reducer looks after every action, when
// somebody could get priority again (CR 704.3). While a choice is open, an effect is still resolving.
export function buryShrunken(state, action) {
  if (state.over || action.type === 'LOAD_STATE' || NO_PRIORITY_AFTER.has(action.type)) return state;
  if (state.pendingChoice || state.pendingTriggerTarget) return state;
  return [...state.p.bf, ...state.o.bf].some(c => isDying(c, state)) ? checkDeath(state) : state;
}

export function checkDeath(s) {
let ns = s;
// SBE loop: keep checking until no new deaths. Covers -X/-X dropping toughness to 0.
let changed = true;
while (changed) {
  changed = false;
  for (const w of ["p","o"]) {
    const dead = ns[w].bf.filter(c => isDying(c, ns));
    for (const c of dead) {
      // Regenerate: tap, clear damage, remove flag — creature survives.
      // Hurr Jackal: cantRegenerateThisTurn prevents the shield from saving it.
      if (willRegenerate(c, ns)) {
        ns = regenerateNow(ns, c);
        changed = true;
        continue;
      }
      // Disintegrate exile override: if exileNextDeath is set, exile instead of GY.
      // Whippoorwill: exileOnDeathThisTurn is the same override, scoped to a
      // single cursed creature instead of the whole-game one-shot flag.
      const exileThisDeath = ns.exileNextDeath || c.exileOnDeathThisTurn;
      ns = dlog(ns, `${c.name} is ${exileThisDeath ? "exiled" : "destroyed"}.`, "death");
      ns = zMove(ns, c.iid, w, w, exileThisDeath ? "exile" : "gy");
      changed = true;
    }
  }
}
ns = growFromDamage(ns, s);
ns = checkControlGrants(ns);
// CR 704.5j (legend rule): checked here so every one of checkDeath's ~15+
// manual call sites gets it for free, same as checkControlGrants immediately
// above -- both are "battlefield composition may have just changed" follow-up
// checks that piggyback on checkDeath's own centralization rather than adding
// a fresh manual call at each site individually.
ns = checkLegendRule(checkWorldRule(ns));
return ns;
}

// CR 704.5k: with more than one world permanent out, all but the newest go to their owners' graveyards.
export function checkWorldRule(state) {
  const worlds = [...state.p.bf, ...state.o.bf].filter(c => c.type?.startsWith("World "));
  if (worlds.length < 2) return state;
  const newest = Math.max(...worlds.map(c => c.enterTs ?? 0));
  const tied = worlds.filter(c => (c.enterTs ?? 0) === newest).length > 1;
  return worlds.filter(c => tied || (c.enterTs ?? 0) < newest).reduce((ns, c) => (
    dlog(zMove(ns, c.iid, c.controller, c.controller, "gy"), `${c.name} is put into the graveyard, as there is a newer world.`, "death")), state);
}

// Layer 2: `to` takes control of a permanent. It stays as it is otherwise, with its damage, counters and Auras, and
// tapped if it was. It leaves combat and has summoning sickness (CR 506.4, 302.6). `owner` is only there while
// somebody else has control. With a grant, control goes back when the condition no longer holds. `under` is the
// grant that this one covers, as when Control Magic goes on a creature that Old Man of the Sea holds.
export function changeControl(state, iid, to, grant = null) {
  const card = getBF(state, iid);
  if (!card || card.controller === to) return state;
  const from = card.controller;
  const { owner = from, controlGrant, ...rest } = card;
  const taken = { ...rest, controller: to, summoningSick: true, attacking: false, blocking: null, bandId: null, ...(owner !== to && { owner }),
    ...(grant && { controlGrant: { ...grant, grantorController: from, ...(controlGrant && { under: controlGrant }) } }) };
  return {
    ...state, attackers: state.attackers.filter(id => id !== iid),
    [from]: { ...state[from], bf: state[from].bf.filter(c => c.iid !== iid) },
    [to]: { ...state[to], bf: [...state[to].bf, taken] },
  };
}

// Gives a permanent back when its controlGrant ends.
export function revertControlGrant(state, iid) {
  const { grantorController: to, under } = getBF(state, iid).controlGrant;
  let ns = changeControl(state, iid, to);
  if (under) ns = { ...ns, [to]: { ...ns[to], bf: ns[to].bf.map(c => (c.iid === iid ? { ...c, controlGrant: under } : c)) } };
  return dlog(ns, `${getBF(ns, iid).name} reverts to ${to} (control grant ended).`, 'effect');
}

// Does what gave control of this card still hold it?
export const CONTROL_CONDITIONS = {
  // Aladdin: "for as long as you control Aladdin". Control Magic and Steal Artifact: as long as they are there.
  whileGrantorControlled: (card, grantor) => grantor.controller === card.controller,
  // Old Man of the Sea: as long as he stays tapped and is no weaker than what he took.
  whileTappedAndPowerLte: (card, grantor, state) => grantor.tapped && getPow(card, state) <= getPow(grantor, state),
  // Rubinia Soulsinger: "for as long as you control Rubinia and Rubinia remains tapped."
  whileGrantorControlledAndTapped: (card, grantor) => grantor.controller === card.controller && grantor.tapped,
  // Preacher: "For as long as this creature remains tapped."
  whileGrantorTapped: (card, grantor) => grantor.tapped,
  // Scarwood Bandits: "for as long as this creature remains on the battlefield", whoever controls it.
  whileGrantorStays: () => true,
};

// Disharmony: "Gain control of that creature until end of turn." The cleanup step gives it back.
export const UNTIL_END_OF_TURN = 'untilEndOfTurn';

export function endBorrowing(state) {
  return [...state.p.bf, ...state.o.bf].filter(c => c.controlGrant?.condition === UNTIL_END_OF_TURN)
    .reduce((ns, c) => revertControlGrant(ns, c.iid), state);
}

// Gives back every permanent whose controlGrant has ended.
// Called after checkDeath so that Aladdin leaving the battlefield is already processed.
export function checkControlGrants(state) {
  const freed = [...state.p.bf, ...state.o.bf].find(({ controlGrant: grant, ...card }) => {
    if (grant?.condition === UNTIL_END_OF_TURN) return false;
    // Rootwater Matriarch: "for as long as that creature is enchanted", whatever happens to the Matriarch.
    if (grant?.condition === 'whileEnchanted') return !card.enchantments?.length;
    const grantor = grant && getBF(state, grant.grantorIid);
    return grant && !(grantor && CONTROL_CONDITIONS[grant.condition](card, grantor, state));
  });
  return freed ? checkControlGrants(revertControlGrant(state, freed.iid)) : state;
}

// Builds a human-readable disambiguation label for a legendRuleChoice option.
// Every option in the group shares the same card.name (that's what triggered
// the rule), so the label has to surface whatever instance-specific state
// actually differs. enterTs is NOT reliably populated -- RESOLVE_STACK's
// default ETB push (the most common entry path, e.g. two normally-cast
// Legendary creatures) never sets it, only zMove's tz:'bf' branch and a
// handful of direct-placement effects do -- so it's tried but not relied on.
// Falls back to a plain ordinal when nothing on the card distinguishes it.
export function legendRuleOptionLabel(c, index) {
  const parts = [];
  if (typeof c.enterTs === 'number') parts.push(`entered #${c.enterTs}`);
  if (c.damage > 0) parts.push(`${c.damage} damage marked`);
  const counterParts = Object.entries(c.counters || {}).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`);
  if (counterParts.length) parts.push(counterParts.join(', '));
  if (c.tapped) parts.push('tapped');
  return parts.length ? `${c.name} (${parts.join(', ')})` : `${c.name} (Copy ${index + 1})`;
}

// checkLegendRule: CR 704.5j state-based action. "If a player controls two or
// more legendary permanents with the same name, that player chooses one of
// them, and the rest are put into their owners' graveyards." Checked
// independently per player -- two different players each controlling a
// same-named legendary permanent is legal and must not trigger anything.
// Unlike checkDeath, the loser(s) here aren't picked automatically: CR
// 704.5j hands the choice to the controller, so this creates a pendingChoice
// (kind: 'legendRuleChoice') via the same createPendingChoice() factory used
// by Blaze of Glory/Primal Clay/color choices, and RESOLVE_CHOICE performs
// the actual graveyard move once an option is picked (see that case below).
// ASSUMPTION B (collision degradation, same convention as Library of Leng's
// discardToLibraryChoice above): pendingChoice is a single slot. If it's
// already occupied, skip creating a new one for now -- the next SBA-
// triggering event that calls checkLegendRule will re-detect the violation
// once the slot frees up. If both players have a violation at once, only the
// first found (p, then o) gets a pendingChoice here; RESOLVE_CHOICE's
// 'legendRuleChoice' branch re-invokes checkLegendRule after resolving so the
// second violation is re-detected and queued next, matching checkDeath's own
// while(changed)-until-clean shape.
export function checkLegendRule(state) {
  if (state.pendingChoice) return state;
  for (const w of ["p", "o"]) {
    const legendaries = state[w].bf.filter(isLegendary);
    const byName = new Map();
    for (const c of legendaries) {
      if (!byName.has(c.name)) byName.set(c.name, []);
      byName.get(c.name).push(c);
    }
    for (const [name, group] of byName) {
      if (group.length < 2) continue;
      return createPendingChoice(state, {
        sourceCardId: group[0].iid,
        controller: w,
        kind: 'legendRuleChoice',
        legendName: name,
        options: group.map((c, i) => ({ id: c.iid, label: legendRuleOptionLabel(c, i) })),
      });
    }
  }
  return state;
}

export function burnMana(s, who, ruleset) {
const { surge, half, noSpellMana, ...side } = s[who];
const emptied = { ...s, [who]: { ...side, mana: { W:0,U:0,B:0,R:0,G:0,C:0 } } };
if (!ruleset.manaBurn || side.bf.some(c => c.noBurn && !c.abilitiesLost)) return emptied; // Mana Magnet
const u = Object.values(side.mana).reduce((a, b) => a + b, 0) - (surge ? Math.min(1, side.mana.C) : 0) + (half ? 1 : 0);
return u > 0 ? hurt(emptied, who, u, "mana burn") : emptied;
}

// Mana Surge, a rule of some dungeons (docs/SYSTEMS.md S9.5): {C} as each player's main phase begins. Nobody asked for
// it, so what is left of it doesn't burn.
export function manaSurge(state) {
  if (state.dungeonMod !== "MANA_SURGE") return state;
  const { active: who } = state;
  const side = state[who];
  return dlog({ ...state, [who]: { ...side, surge: true, mana: { ...side.mana, C: (side.mana.C || 0) + 1 } } }, `Mana Surge: ${who} gets {C}.`, "effect");
}

// --- WIN CONDITIONS -----------------------------------------------------------
// Checked after every SBE pass. Returns { winner, reason } or null.

export function checkWinConditions(state) {
  const poisonLimit = state.ruleset?.poisonCountersToWin ?? 10;
  if (state.p.life <= 0)                         return { winner: 'o', reason: 'LIFE' };
  if (state.o.life <= 0)                         return { winner: 'p', reason: 'LIFE' };
  if ((state.p.poisonCounters || 0) >= poisonLimit) return { winner: 'o', reason: 'POISON' };
  if ((state.o.poisonCounters || 0) >= poisonLimit) return { winner: 'p', reason: 'POISON' };
  return null;
}

// --- INTERRUPT PROMPT GUARD ---------------------------------------------------
// Returns true if the human player should be offered a response window.

export function shouldPromptPlayerForResponse(state) {
  const hand = state.p.hand;
  const battlefield = state.p.bf;
  const hasInstant = hand.some(c => c.type?.includes('Instant') || c.type?.includes('Interrupt'));
  const hasActivatedAbility = battlefield.some(p =>
    p.abilities?.some(a => a.type === 'ACTIVATED' && canPay(state.p.mana, a.cost))
  );
  return hasInstant || hasActivatedAbility;
}

// --- TAP CENTRALIZATION (PHASE 1) --------------------------------------------
// Tap centralization Phase 1. The single choke point for "a permanent becomes
// tapped" (CR 701.21). No-ops silently if the permanent is already tapped or
// not found -- "becomes tapped" only fires on an actual untapped->tapped
// transition, never a redundant one. Does NOT add a dlog message -- callers
// keep their own existing dlog calls describing the specific effect (mana
// gained, damage dealt, etc.); this only performs the mutation and emits the
// event other triggered abilities (Relic Bind, Blight, Psychic Venom, and
// Phase 2's Haunting Wind/Powerleech/Artifact Possession) listen for.
export function tapPermanent(state, who, iid) {
  const card = state[who]?.bf.find(c => c.iid === iid);
  if (!card || card.tapped) return state;
  let ns = {
    ...state,
    [who]: { ...state[who], bf: state[who].bf.map(c => c.iid === iid ? { ...c, tapped: true, ...(c.parched && { parched: undefined }) } : c) },
  };
  ns = emitEvent(ns, { type: 'ON_TAP', payload: { cardId: iid, controller: who } });
  // Deviation from the prompt's literal snippet: emitEvent alone only enqueues
  // triggers (state.triggerQueue) -- every other emitEvent call site in this
  // file pairs it with an immediate processTriggerQueue so the effect actually
  // resolves rather than sitting queued until some unrelated later action
  // happens to drain it. Same pairing here so Blight/Psychic Venom/Relic Bind
  // resolve at the moment of tapping, not on a delay.
  // City of Brass: "Whenever this land becomes tapped, it deals 1 damage to you." The web duel's screens
  // send CITY_OF_BRASS_DAMAGE for it instead.
  if (card.id === 'city_of_brass' && stacksTriggers(ns)) ns = triggerDamage(ns, card, who, who, 1);
  // Sorrow's Path: "Whenever this land becomes tapped, it deals 2 damage to you and each creature you control."
  if (card.id === 'sorrows_path' && !card.landTypeOverride) ns = trigger(ns, { card, controller: who, run: 'sorrow', event: 'ON_TAP', targets: [who] }, { source: card, who });
  return shackle(processTriggerQueue(ns), iid);
}

// Spirit Shackle triggers, if it is on this permanent. See addShackleCounters.
export function shackle(state, iid) {
  const aura = getBF(state, iid)?.enchantments?.find(e => e.mod?.spiritShackle);
  return aura ? trigger(state, { card: auraCard(aura), controller: aura.controller, run: 'shackle', targets: [iid] }, { iid }) : state;
}

// Spirit Shackle: "Whenever enchanted creature becomes tapped, put a -0/-2
// counter on it." tapPermanent covers everything but attacking, which taps in
// DECLARE_ATTACKER and can still be taken back there. advPhase calls this once
// the attackers are final.
export function addShackleCounters(state, iid) {
  const card = getBF(state, iid);
  const count = (card?.enchantments ?? []).filter(e => e.mod?.spiritShackle).length;
  if (!count) return state;
  const w = card.controller;
  let ns = { ...state, [w]: { ...state[w], bf: state[w].bf.map(c =>
    c.iid === iid ? { ...c, counters: { ...c.counters, M0M2: (c.counters?.M0M2 || 0) + count } } : c
  ) } };
  ns = dlog(ns, `Spirit Shackle puts a -0/-2 counter on ${card.name}.`, "effect");
  // A creature tapping to regenerate still has its damage. checkDeath is
  // already running for it and looks again afterwards.
  return card.regenerating ? ns : checkDeath(ns);
}

// --- DISCARD CENTRALIZATION (PHASE 1) ----------------------------------------
// Discard centralization Phase 1. The single choke point for "a card moves
// from a player's hand to their graveyard as a discard." Mirrors
// tapPermanent/ON_TAP directly above: consults a replacement registry before
// mutating (Forge's intercept-before-mutate model, CR 614.5), performs the
// move, then emits ON_DISCARD paired with an immediate processTriggerQueue.
// See docs/ENGINE_CONTRACT_SPEC.md S7.7.
//
// DISCARD_REPLACEMENTS: keyed by permanent card id. Entry shape:
// { matches(state, who, payload) => boolean, apply(state, who, payload) => state }.
export const DISCARD_REPLACEMENTS = {};

// performDiscardMutation: the actual hand->gy move + ON_DISCARD emission +
// trigger drain, factored out so discardCard's non-replaced path and any
// DISCARD_REPLACEMENTS entry's apply() (which still owes the game a real
// discard, just with a different eventual resting zone) share one mutation
// tail instead of duplicating it.
export function performDiscardMutation(state, who, card, payload) {
  let ns = {
    ...state,
    [who]: { ...state[who], hand: state[who].hand.filter(c => c.iid !== card.iid), gy: [...state[who].gy, card] },
  };
  ns = emitEvent(ns, { type: 'ON_DISCARD', payload });
  // Psychic Purge: "When a spell or ability an opponent controls causes you to discard this card, that player loses 5 life."
  const { actor } = state.turnState;
  // Metrognome: "... causes you to discard this card, create four 1/1 colorless Gnome artifact creature tokens."
  if (card.gnomesOnDiscard && payload.cause === 'effect' && actor && actor !== who) {
    const source = { ...card, controller: who };
    ns = trigger(ns, { card: source, controller: who, run: 'script' }, { source, steps: [{ op: 'createToken', token: 'gnome', amount: card.gnomesOnDiscard }] });
  }
  if (card.id === 'psychic_purge' && payload.cause === 'effect' && actor && actor !== who) {
    ns = trigger(ns, { card, controller: who, run: 'loseLife', event: 'ON_DISCARD', targets: [actor] }, { who: actor, amount: 5, name: card.name });
  }
  return processTriggerQueue(ns);
}

export function discardCard(state, who, iid, opts) {
  if (opts?.cause !== 'effect' && opts?.cause !== 'cost' && opts?.cause !== 'gameRule') {
    throw new Error(`discardCard: invalid or missing opts.cause "${opts?.cause}"`);
  }
  const card = state[who]?.hand.find(c => c.iid === iid);
  if (!card) {
    console.error(`[DuelCore] discardCard: card ${iid} not found in ${who} hand`);
    return state;
  }
  const payload = { who, iid, cardId: card.id, cardName: card.name, cause: opts.cause, sourceName: opts.sourceName };

  // Replacement pass (CR 614.5 loop protection: one-shot per invocation).
  const hasRun = new Set();
  for (const permanent of state[who].bf) {
    const entry = DISCARD_REPLACEMENTS[permanent.id];
    if (!entry || hasRun.has(permanent.id)) continue;
    if (entry.matches(state, who, payload)) {
      hasRun.add(permanent.id);
      return entry.apply(state, who, payload);
    }
  }

  return performDiscardMutation(state, who, card, payload);
}

// Library of Leng: "If an effect causes you to discard a card, discard it,
// but you may put it on top of your library instead of into your graveyard."
// ASSUMPTION A (graveyard-first, retroactive lift, see docs/ENGINE_CONTRACT_SPEC.md
// S7.7): the discard is NOT suspended -- the card moves to the graveyard and
// ON_DISCARD fires normally via performDiscardMutation, then the player is
// offered a choice to lift it from the graveyard to the top of the library.
// ASSUMPTION B (collision degradation): pendingChoice is a single slot. If
// it's already occupied by something other than this player's own
// discardToLibraryChoice, log and leave the card in the graveyard --
// unreachable today, but never silently overwrite an existing choice.
DISCARD_REPLACEMENTS['library_of_leng'] = {
  matches(state, who, payload) {
    return payload.cause === 'effect';
  },
  apply(state, who, payload) {
    const card = state[who].hand.find(c => c.iid === payload.iid);
    if (!card) return state;
    let ns = performDiscardMutation(state, who, card, payload);

    const leng = state[who].bf.find(c => c.id === 'library_of_leng');
    const existing = ns.pendingChoice;
    if (!existing) {
      ns = createPendingChoice(ns, {
        sourceCardId: leng?.iid,
        controller: who,
        kind: 'discardToLibraryChoice',
        options: [
          { id: 'graveyard', label: `Put ${card.name} into your graveyard` },
          { id: 'library', label: `Put ${card.name} on top of your library` },
        ],
        cardIid: payload.iid,
        queuedIids: [],
      });
    } else if (existing.kind === 'discardToLibraryChoice' && existing.controller === who) {
      ns = { ...ns, pendingChoice: { ...existing, queuedIids: [...existing.queuedIids, payload.iid] } };
    } else {
      console.error(`[DuelCore] Library of Leng: pendingChoice collision -- ${card.name} stays in graveyard.`);
    }
    return ns;
  },
};
