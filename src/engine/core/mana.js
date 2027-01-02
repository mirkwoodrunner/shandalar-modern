// src/engine/core/mana.js
// Costs, mana pools and paying.
// Part of DuelCore: see docs/DUELCORE_SPLIT_PLAN.md. Code outside src/engine imports from DuelCore.js.

import { everyone, hasColor, isArt, isChaotic, isCre, isEnch, isInst, isLand } from './cardTypes.js';
import { auraNumber, numberOn } from './numbers.js';

/** The damage `who` takes for tapping these lands for mana: Manabarbs, City of Brass and Psychic Venom. `made` says which mana, for lands with one kind for free. */
export function tapPain(state, who, iids, made = {}) {
  const barbs = [...state.p.bf, ...state.o.bf].filter(c => c.id === 'manabarbs').reduce((sum, c) => sum + numberOn(c, 0, 1), 0);
  return state[who].bf.filter(c => iids.includes(c.iid) && isLand(c)).reduce((sum, land) => sum + barbs
    + (land.id === 'city_of_brass' && state.ruleset?.triggersOnStack ? 1 : 0)
    + (land.tapDamage && !land.landTypeOverride && !(land.freeMana && made[land.iid] === land.freeMana) ? land.tapDamage : 0) // Ancient Tomb, Caldera Lake
    + (land.enchantments?.some(e => e.name === 'Psychic Venom') ? auraNumber(land, 'Psychic Venom', 0, 2) : 0), 0);
}

// --- MANA SYSTEM --------------------------------------------------------------

export function parseMana(cost) {
if (!cost) return { W:0, U:0, B:0, R:0, G:0, C:0, generic:0 };
const p = { W:0, U:0, B:0, R:0, G:0, C:0, generic:0 };
let i = 0;
while (i < cost.length) {
const ch = cost[i];
if ("WUBRG".includes(ch)) { p[ch]++; i++; }
else if (ch === "C")       { p.C++; i++; }
else if (ch === "X")       { i++; }
else if (!isNaN(parseInt(ch))) {
let n = "";
while (i < cost.length && !isNaN(parseInt(cost[i]))) { n += cost[i]; i++; }
p.generic += parseInt(n);
} else i++;
}
return p;
}

/** The only color that pays for this card's X, if there is one: Drain Life, "Spend only black mana on X." */
export const xManaOf = card => (/only black mana on X/i.test(card.text ?? '') ? 'B' : undefined);

/** The most of each kind of mana that may pay for this card's X, if its text limits that: Drain Life, Fireblast, Prismatic Blast. */
export const xLimitsOf = card => card.xLimits ?? (xManaOf(card) ? { B: 99 } : null);

/** Mana symbols that pay for `due` of such an X, or as many as `affords` allows. It is asked whether these can be paid on top of the rest. */
export function xSymbols(card, due, affords) {
  let symbols = "";
  for (const [kind, most] of Object.entries(xLimitsOf(card))) {
    for (let n = 0; n < most && symbols.length < due && affords(symbols + kind); n++) symbols += kind;
  }
  return symbols;
}

/**
 * The color Fellwar Stone makes for this player.
 * SIMPLIFICATION: no color-choice UI wired for reflected mana; deterministic
 * first color in WUBRG order rather than a player-facing picker.
 */
export function reflectedColor(s, who) {
const made = s[who === "p" ? "o" : "p"].bf.filter(isLand).flatMap(l => l.produces || []);
return ["W", "U", "B", "R", "G"].find(cl => made.includes(cl)) || "C";
}

// Color Blindness: "All players may spend blue, red and green mana as though it were any of those colors." While it is
// there, both pools carry this mark. It goes along when a pool is copied, and nothing that counts mana sees it.
export const COLOR_BLIND = Symbol("color blind");

export const isColorBlind = state => everyone(state).some(c => c.id === "color_blindness" && !c.abilitiesLost);

/** The kinds of mana that can pay for a mana symbol, its own first. */
export const payersOf = (color, blind) => (blind && "URG".includes(color) ? [color, ...[..."URG"].filter(c => c !== color)] : [color]);

export function withColorBlindness(state) {
  const blind = isColorBlind(state);
  return ["p", "o"].reduce((ns, w) => {
    if (!ns[w].mana || Boolean(ns[w].mana[COLOR_BLIND]) === blind) return ns;
    const { [COLOR_BLIND]: _, ...mana } = ns[w].mana;
    return { ...ns, [w]: { ...ns[w], mana: blind ? { ...mana, [COLOR_BLIND]: true } : mana } };
  }, state);
}

/** A color-blind pool after it paid for the colored symbols, as far as it can, and how many of them it can't pay for. */
export function paidBlindly(pool, symbols) {
  const left = { ...pool };
  let short = 0;
  for (const color of "WUBRGC") {
    let owed = symbols[color];
    for (const mana of payersOf(color, true)) {
      const spent = Math.min(left[mana] || 0, owed);
      if (spent) left[mana] -= spent;
      owed -= spent;
    }
    short += owed;
  }
  return { left, short };
}

export function canPay(pool, cost, xVal = 0) {
const r = parseMana(cost);
r.generic = (r.generic || 0) + xVal;
if (pool[COLOR_BLIND]) {
  const { left, short } = paidBlindly(pool, r);
  return !short && Object.values(left).reduce((s, v) => s + v, 0) >= r.generic;
}
const a = { ...pool };
for (const c of ["W","U","B","R","G","C"]) {
if (a[c] < r[c]) return false;
a[c] -= r[c];
}
return Object.values(a).reduce((s, v) => s + v, 0) >= r.generic;
}

export function payMana(pool, cost) {
const r = parseMana(cost);
const p = pool[COLOR_BLIND] ? paidBlindly(pool, r).left : { ...pool };
if (!pool[COLOR_BLIND]) for (const c of ["W","U","B","R","G","C"]) p[c] = Math.max(0, p[c] - r[c]);
let g = r.generic;
for (const c of ["C","G","R","B","U","W"]) {
const s = Math.min(p[c], g);
p[c] -= s;
g -= s;
}
return p;
}

// Gloom: "White spells cost {3} more to cast. Activated abilities of white
// enchantments cost {3} more to activate." The tax goes into the cost's generic
// part, or to the end of a cost that has none -- see
// docs/ENGINE_CONTRACT_SPEC.md for the full argument. Scans the battlefield
// fresh on every call (no caching) so the tax always reflects current board
// state. targetCard is the card being cast (spells) or the permanent whose
// ability is being activated (abilities) -- never Gloom itself.
// What makes a spell or an ability cheaper comes off the generic part afterwards. See spellDiscount.
/** Aluren: "Any player may cast creature spells with mana value 3 or less without paying their mana costs and as though they had flash." */
export const freeByAluren = (card, state) => isCre(card) && (card.cmc ?? 0) <= 3 && everyone(state).some(c => c.aluren && !c.abilitiesLost);
export function applyCostTax(costStr, targetCard, state, requireEnchantment = false) {
if (!costStr) return costStr;
// Aluren: nothing of the mana cost is left. What raises costs still does.
const cost = gloomTax(!requireEnchantment && freeByAluren(targetCard, state) ? '0' : costStr, targetCard, state, requireEnchantment);
if (requireEnchantment) return cheaperAbility(cost, targetCard, state);
const price = overloaded(withStones(cheaperBy(cost, spellDiscount(targetCard, state)), targetCard, state), state);
return state[targetCard.controller]?.northStar ? inAnyMana(price) : price;
}

// Earth Stone and its like: "Red spells cost {1} less or {R} less." SIMPLIFICATION: {1} as long as there is generic mana
// left in the cost, because that is never worse. They work for both players.
export const withStones = (cost, card, state) => everyone(state).filter(c => c.cheapens && !c.abilitiesLost && hasColor(card, c.cheapens))
.reduce((price, { cheapens }) => (parseMana(price).generic > 0 ? cheaperBy(price, 1) : price.replace(cheapens, "") || "0"), cost);

// Overload, a rule of some dungeons (docs/SYSTEMS.md S9.5): each spell costs {1} less, but never less than one mana in all.
export const manaIn = cost => Object.values(parseMana(cost)).reduce((sum, n) => sum + n, 0);

export const overloaded = (price, state) => (state.dungeonMod === "OVERLOAD" && manaIn(price) > 1 ? cheaperBy(price, 1) : price);

// North Star: "you may spend mana as though it were mana of any type". The same amount, all of it generic.
export const inAnyMana = cost => (cost.match(/X/gi) ?? []).join("") + String(Object.values(parseMana(cost)).reduce((sum, n) => sum + n, 0));

export function gloomTax(costStr, targetCard, state, requireEnchantment) {
const glooms = [...state.p.bf, ...state.o.bf].filter(x => x.id === 'gloom').length;
const dimmed = hasColor(targetCard, 'W') && (!requireEnchantment || isEnch(targetCard));
// Order: "Chaotic spells cost your opponents {3} more to cast."
const orders = !requireEnchantment && isChaotic(targetCard) ? state[targetCard.controller === 'p' ? 'o' : 'p'].bf.filter(x => !x.abilitiesLost) : [];
// Chill: "Red spells cost {2} more to cast."
const chills = requireEnchantment ? 0 : [...state.p.bf, ...state.o.bf].filter(x => x.taxesColor && !x.abilitiesLost && hasColor(targetCard, x.taxesColor.color)).reduce((sum, x) => sum + x.taxesColor.by, 0);
// Sphere of Resistance: "Spells cost {1} more to cast."
const spheres = requireEnchantment ? 0 : [...state.p.bf, ...state.o.bf].filter(x => x.raisesSpells && !x.abilitiesLost).length;
// Defense Grid: "Each spell costs {3} more to cast except during its controller's turn."
const grids = requireEnchantment || state.active === targetCard.controller ? 0 : everyone(state).filter(x => x.taxesOffTurn && !x.abilitiesLost).reduce((sum, x) => sum + x.taxesOffTurn, 0);
const tax = grids + spheres + (dimmed ? 3 * glooms : 0) + chills + orders.reduce((sum, x) => sum + (x.taxesChaotic ?? 0), 0);
// Incessant Tomtoms: "White spells cost your opponents {1}{W} more to cast."
const drums = requireEnchantment || !hasColor(targetCard, 'W') ? 0 : state[targetCard.controller === 'p' ? 'o' : 'p'].bf.filter(x => x.id === "incessant_tomtoms" && !x.abilitiesLost).length;
costStr += "W".repeat(drums);
// Mental Agility: "pay {U} for each card named Mental Agility on the battlefield."
if (targetCard.id === "mental_agility" && !requireEnchantment) costStr += "U".repeat([...state.p.bf, ...state.o.bf].filter(x => x.name === targetCard.name).length);
// Deadly Inflation: "Spells cost your opponents an additional {G}{G} to cast for each green mana symbol in their casting cost."
const inflations = requireEnchantment ? 0 : state[targetCard.controller === 'p' ? 'o' : 'p'].bf.filter(x => x.id === "deadly_inflation" && !x.abilitiesLost).length;
if (inflations) costStr += "GG".repeat(inflations * (targetCard.cost?.match(/G/g) ?? []).length);
if (!tax && !drums) return costStr;
return /\d/.test(costStr) ? costStr.replace(/\d+/, n => String(Number(n) + tax + drums)) : costStr + (tax + drums);
}

export const cheaperBy = (cost, less) => (less > 0 ? cost.replace(/\d+/, n => String(Math.max(0, Number(n) - less))) : cost);

/** Two costs as one, with their generic mana in one number, so that a discount finds all of it. */
export function joinedCost(cost, more) {
const { generic } = parseMana(cost + more);
return `${(cost.match(/X/gi) ?? []).join("")}${generic || ""}${(cost + more).replace(/[\dX]/gi, "")}` || "0";
}

/** The mana of a card's Buyback, with {2} less for each Memory Crystal. Empty if it asks for something else. */
export const buybackMana = (card, state) => cheaperBy(card.buyback?.mana ?? "", 2 * everyone(state).filter(c => c.cheapensBuyback && !c.abilitiesLost).length);
/** What a spell's printed cost is with its Buyback. */
export const withBuyback = (card, state) => joinedCost(card.cost, buybackMana(card, state));

// Power Artifact: "Enchanted artifact's activated abilities cost {2} less to activate. This effect can't reduce the mana
// in that cost to less than one mana." The only numbers in an ability's cost besides its mana are in payLife2 and counter2.
// Moonstone comes after it, and can make it cost nothing.
export const cheaperAbility = (cost, card, state) => heartened(empowered(cost, card).replace(/(?<![A-Za-z])\d+/, n => String(Math.max(0, Number(n) - moonsOver(card, state)))), card, state);

/** Heartstone: "Activated abilities of creatures cost {1} less to activate. This effect can't reduce the mana in that cost to less than one mana." */
const heartened = (cost, card, state) => (isCre(card) ? everyone(state).filter(c => c.heartens && !c.abilitiesLost) : [])
  .reduce(price => (manaSymbols(price) > 1 ? price.replace(/(?<![A-Za-z])\d+/, n => String(Math.max(0, Number(n) - 1))) : price), cost);
/** How much mana a cost takes. Words such as "T" and "sac" are not mana. */
const manaSymbols = cost => {
  const mana = cost.replace(/discardLastDrawn|discardRandom|sacArt|sacCre|payLife\d|exile|sac|counter\d?|T|,/g, '');
  return [...mana.matchAll(/\d+|[WUBRGC]/g)].reduce((sum, [s]) => sum + (/\d/.test(s) ? Number(s) : 1), 0);
};

export const moonsOver = (card, state) => (isArt(card) ? everyone(state).filter(c => c.id === "moonstone" && !c.abilitiesLost).length : 0);

/** Moonstone: how much {C} an artifact's ability gives back, because it cost less than that already. SIMPLIFICATION: {X} isn't made cheaper. */
export function moonGift(card, ability, state) {
const moons = ability ? moonsOver(card, state) : 0;
if (!moons) return 0;
const printed = typeof ability.cost === "string" ? ability.cost : ability.mana ?? String(ability.cost?.generic ?? 0);
const mana = empowered(printed, card).replace(/discardLastDrawn|discardRandom|sacArt|sacCre|payLife\d|exile|sac|counter\d?|T|,/g, "");
return /[WUBRGCX]/.test(mana) ? 0 : Math.max(0, moons - Number(mana || 0));
}

export function empowered(cost, card) {
const less = (card.enchantments ?? []).reduce((sum, e) => sum + (e.mod?.abilityDiscount ?? 0), 0);
const [generic] = cost.match(/(?<![A-Za-z])\d+/) ?? [];
if (!less || !generic) return cost;
const others = (cost.replace(/sac\w*|discard\w*|payLife\d|exile|counter\d?/g, "").match(/[WUBRGCX]/g) ?? []).length;
return cost.replace(/(?<![A-Za-z])\d+/, n => String(Math.min(Number(n), Math.max(others ? 0 : 1, Number(n) - less))));
}

export const DISCOUNTED = {
any: () => true,
creature: c => isCre(c),
instantOrEnchantment: c => isInst(c) || isEnch(c),
...Object.fromEntries([..."WUBRG"].map(color => [color, c => hasColor(c, color)])), // The five Medallions
};

// Stone Calendar, Planar Gate and Mana Matrix: how much less this spell costs its controller.
export const spellDiscount = (card, state) => (state[card.controller]?.bf ?? [])
.reduce((sum, c) => sum + (c.discount && DISCOUNTED[c.discount.on](card) ? c.discount.by : 0), 0)
// Urza's Incubator: creature spells of the chosen type, whoever casts them, cost {2} less.
+ (isCre(card) ? 2 * everyone(state).filter(c => c.incubates && !c.abilitiesLost && c.chosenType && card.subtype?.split(' ').includes(c.chosenType)).length : 0);

// The mana that X costs in this spell: twice as much with {X}{X} (Recall, Part Water), and less by what is left of a
// discount once the rest of the generic mana is free.
export function xToPay(card, state, x) {
const owed = x * (card.cost?.match(/X/gi) ?? []).length;
if (xManaOf(card)) return owed;
const taxed = gloomTax(card.cost, card, state, false);
const spare = spellDiscount(card, state) - parseMana(taxed).generic;
const due = Math.max(0, owed - Math.max(0, spare));
if (state.dungeonMod !== "OVERLOAD" || !due) return due;
// Overload takes its {1} off X when the rest of the cost has no generic mana to spare.
const rest = cheaperBy(taxed, spellDiscount(card, state));
return overloaded(rest, state) === rest && manaIn(rest) + due > 1 ? due - 1 : due;
}
