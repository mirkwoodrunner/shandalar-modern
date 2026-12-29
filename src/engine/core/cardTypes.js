// src/engine/core/cardTypes.js
// What a card is: its types, colors and keywords.
// Part of DuelCore: see docs/DUELCORE_SPLIT_PLAN.md. Code outside src/engine imports from DuelCore.js.

import { computeCharacteristics } from '../layers.js';
import KEYWORDS from '../../data/keywords.js';

// --- CARD TYPE GUARDS ---------------------------------------------------------

// isCre/isLand read the baked typeEff/subtypeEff-adjacent typeEff field (see
// recomputeTypeEffects below) when present, falling back to the printed type.
// CAUTION: isLand intentionally keeps the strict-equality branch alongside the
// substring branch -- Living Lands/Kormus Bell produce a typeEff of "Land Creature",
// which must still satisfy isLand. See docs/SYSTEMS.md S18.9 for the full audit of
// call sites whose behavior changes now that isLand can be true for a non-strict match.
export const isLand   = c => { const t = c?.typeEff ?? c?.type; return t === "Land" || !!t?.includes("Land"); };

export const isCre    = c => !!(c?.typeEff ?? c?.type)?.includes("Creature");

export const isInst   = c => /\bInstant\b/.test(c?.type ?? "");

export const isSort   = c => /\bSorcery\b/.test(c?.type ?? ""); // "Chaotic Sorcery" too

// Reads typeEff too: Mishra's Factory is an artifact while it is a creature.
export const isArt    = c => !!(c?.typeEff ?? c?.type)?.includes("Artifact");

// The Abyss is a "World Enchantment".
export const isEnch   = c => !!c?.type?.includes("Enchantment");

export const isPerm   = c => isCre(c) || isArt(c) || isEnch(c) || isLand(c);

// Whether a card has this color ("B"), perhaps among others: Lady Orca is "BR". Kormus Bell and its like count.
export const hasColor = (c, color) => (c?.colorEff ?? c?.color ?? "").includes(color);

export const isColorless = c => !(c?.colorEff ?? c?.color);

// Whether a land has this type ("Swamp"). Evil Presence, Blood Moon and their like count.
export const isLandOf = (c, type) => isLand(c) && (c.subtypeEff ?? c.subtype ?? "").includes(type);

// isLegendary: CR 205.4a -- Legendary is a supertype, printed as a prefix on
// the type line ("Legendary Creature", "Legendary Artifact", ...). Same
// typeEff-first fallback as isCre/isLand above so a future type-changing
// effect that adds "Legendary" would be picked up immediately -- no such
// effect exists in this pool yet. Backs checkLegendRule's CR 704.5j SBA
// below; no card in cards.js sets this yet (infra-only, see CURRENT_SPRINT.md).
export const isLegendary = c => !!(c?.typeEff ?? c?.type)?.includes("Legendary");

// Chaotic is a supertype of Spectral Chaos. It does nothing by itself. See docs/SYSTEMS.md S8.5.
export const isChaotic = c => !!(c?.typeEff ?? c?.type)?.includes("Chaotic");

/** A land of the kind that a landhome or landwalk ability names: a basic land type, "Chaotic" or "Legendary". */
export const isLandOfKind = (c, kind) => (kind === "Chaotic" ? isLand(c) && isChaotic(c) : kind === "Legendary" ? isLand(c) && isLegendary(c) : isLandOf(c, kind));

export const homeLand = kind => (kind === "Chaotic" || kind === "Legendary" ? `${kind.toLowerCase()} land` : kind);

/** The landhome abilities that Homesickness gives this creature. */
export const homesGained = (c, state) => computeCharacteristics(c, state).landhomes.filter(kind => kind !== c.landhome);

/** The first land that this creature is at home on, but that isn't on this battlefield. Its own, or from Homesickness. */
export const homeMissing = (c, bf, state) => computeCharacteristics(c, state).landhomes.find(kind => !bf.some(l => isLandOfKind(l, kind)));

/** Whether a card can be cast whenever an instant could be. */
export const isQuick = c => isInst(c) || Boolean(c?.keywords?.includes(KEYWORDS.FLASH.id));

/** Fen and its like: "Play this only if you control no Fen." Dale and Moor: "You can't play lands." */
export const isOneTooMany = (card, state, who) => state[who].bf.some(c => (card.onlyOne && c.name === card.name) || (c.noLandPlays && !c.abilitiesLost && !c.landTypeOverride));

// Maps a source card object to the coarse sourceType bucket used by hurt()'s
// meta param (damageBySourceType tracking, damage shields, CoP-style effects).
export function inferSourceType(card) {
  if (!card) return null;
  if (card.type === "Planeswalker") return 'planeswalker';
  if (isCre(card)) return 'creature';
  if (isArt(card)) return 'artifact';
  if (isEnch(card)) return 'enchantment';
  if (isLand(card)) return 'land';
  if (isInst(card) || isSort(card)) return 'spell';
  return 'spell';
}

export function hasKw(c, kw, state = null) {
  if (!state) {
    // No state: only check static card keywords (used pre-battlefield).
    const removedByEot = (c.eotBuffs || []).flatMap(b => b.removeKeywords || []);
    if (removedByEot.includes(kw)) return false;
    return (c.keywords     || []).includes(kw) ||
           (c.eotBuffs     || []).some(b => (b.keywords || []).includes(kw)) ||
           (c.enchantments || []).some(e => (e.mod?.keywords || []).includes(kw));
  }
  // Holy Ground as Delenia's castle modifier (docs/SYSTEMS.md S19): she is always
  // 'o', so the player's creatures lose landwalk. The same rule for a permanent
  // named Holy Ground lives in layers.js.
  if (c.controller === 'p' && state.castleMod?.name === 'Holy Ground' && kw.endsWith('WALK')) return false;
  const ch = computeCharacteristics(c, state);
  return ch.keywords.includes(kw) ||
         ch.protection.some(() => kw === KEYWORDS.PROTECTION.id);
}

export const everyone = state => [...state.p.bf, ...state.o.bf];

export const isOfType = (c, type) => (c.subtypeEff ?? c.subtype ?? "").split(" ").includes(type);

export const isWall = c => isCre(c) && isOfType(c, "Wall");
