// src/engine/core/lands.js
// What mana a land makes. layers.js needs it too.
// Part of DuelCore: see docs/DUELCORE_SPLIT_PLAN.md. Code outside src/engine imports from DuelCore.js.

import { everyone, isLand, isLandOf } from './cardTypes.js';

export const LAND_TYPE_MANA = { Plains: "W", Island: "U", Swamp: "B", Mountain: "R", Forest: "G" };

export const isBasicLand = c => isLand(c) && /\bBasic\b/.test(`${c.type} ${c.subtype}`);

// The colors of mana that this land can make for its controller, the usual one first.
export const basicTypeOf = land => (isBasicLand(land) ? Object.keys(LAND_TYPE_MANA).find(type => isLandOf(land, type)) : undefined);

// Mana Inversion: "Instead of their normal color of mana: basic Islands produce {R/G}; ... and non-basic lands produce colorless mana."
export const INVERTED = { Island: ["R", "G"], Swamp: ["G", "W"], Mountain: ["W", "U"], Forest: ["U", "B"], Plains: ["B", "R"] };

/** The colors that a land makes under Mana Inversion, or null without one. */
export const invertedColors = (land, state) => (everyone(state).some(c => c.id === "mana_inversion" && !c.abilitiesLost) ? INVERTED[basicTypeOf(land)] ?? ["C"] : null);

/** Contamination: "If a land is tapped for mana, it produces {B} instead of any other type and amount." */
export const contaminated = state => everyone(state).some(c => c.contaminates && !c.abilitiesLost);

export function landColors(land, state) {
  if (contaminated(state)) return ['B'];
  const { deepWater, swapsWhiteAndRed, bf } = state[land.controller];
  // Deep Water: "it produces {U} instead of any other type."
  // Blood Moon / Evil Presence: a land whose subtype was fully replaced by a basic
  // land type (landTypeOverride) taps for ONLY that type's mana, whatever this land
  // normally produces. See docs/SYSTEMS.md S18.9.
  const printed = invertedColors(land, state) ?? (deepWater ? ["U"] : land.landTypeOverride ? [LAND_TYPE_MANA[land.landTypeOverride]] : land.produces ?? ["C"]);
  // Quarum Trench Gnomes: "it produces colorless mana instead of white mana."
  // Oasis: "it provides {G}{W} instead of its normal type and amount of mana." The {W} is its extraMana.
  const instead = land.enchantments?.findLast(e => e.mod?.makesInstead)?.mod.makesInstead;
  if (instead) return [instead];
  // Reflecting Pool: "any type that a land you control could produce". Other Reflecting Pools add nothing of their own.
  if (land.reflects && !deepWater && !land.landTypeOverride) {
    return [...new Set(bf.filter(x => isLand(x) && !x.reflects).flatMap(x => landColors(x, state)))];
  }
  // Spectral Growth: "Enchanted land has '{T}: Add one mana of any color.'" It keeps what it could do before.
  if (!deepWater && land.enchantments?.some(e => e.mod?.makesAny)) return [...new Set([...(land.noMana ? [] : printed), "W", "U", "B", "R", "G"])];
  const colors = land.bleached ? printed.map(m => (m === "W" ? "C" : m)) : printed;
  // Sunglasses of Urza: "You may spend white mana as though it were red mana." The choice is made as the land is tapped.
  const made = colors.includes("W") && !colors.includes("R") && bf.some(x => x.id === "sunglasses_of_urza") ? [...colors, "R"] : colors;
  // Arbez: "You may spend white mana as though it were black mana, and black mana as though it were white mana." The same way.
  // Worshipper of the Holy Flame does it with red for a turn.
  const swaps = [bf.some(x => x.swapsWhiteAndBlack && !x.abilitiesLost) && "B", swapsWhiteAndRed && "R"].filter(other => other && colors.includes("W") !== colors.includes(other));
  return swaps.length ? [...new Set([...made, ...swaps.map(other => (colors.includes("W") ? other : "W"))])] : made;
}

// Diamond Valley and The Tabernacle at Pendrell Vale make no mana, unless they have become another land.
// Orcish Canal: "Activate this ability only if there is no tide counter on Orcish Canal."
export const makesNoMana = land => isMad(land) || isHushed(land) || Boolean((land.noMana || (land.tides && land.counters?.TIDE > 0)) && !land.landTypeOverride && !land.enchantments?.some(e => e.mod?.makes || e.mod?.makesAny));

/** Madness: its creature "must attack each combat if able, and cannot activate abilities with {T} as part of the activation cost." */
export const isMad = card => Boolean(card.enchantments?.some(e => e.mod?.mad));

/** Volrath's Curse, unless the creature's controller has paid to ignore it this turn: its name, or null. */
export const curseOn = card => card.enchantments?.find(e => e.mod?.curse && !card.ignoredCurses?.includes(e.iid))?.name ?? null;
/** Whether this permanent's activated abilities can't be activated: that, or Interdict this turn. Mana abilities count as well. */
export const isHushed = card => Boolean(card.hushed || curseOn(card));
