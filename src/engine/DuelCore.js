// src/engine/DuelCore.js
// Central simulation engine ? the ONLY authority for GameState mutation.
// Per SYSTEMS.md S1 and MECHANICS_INDEX.md S1.1
//
// STRICT CONSTRAINTS (ENGINE_CONTRACT_SPEC.md S7):
//   - ONLY this module may mutate GameState
//   - All other systems submit GameAction objects
//   - Deterministic given identical GameState + rngSeed + action sequence

import { ALL_CARDS, ARCHETYPES, getCardById } from '../data/cards.js';
import { TOKEN_DB } from '../data/tokens.js';
import { PRINTED_IN } from '../data/printedIn.js';
import { PHASE, PHASE_SEQUENCE, SORCERY_SPEED_PHASES } from './phases.js';
import { CARD_HANDLERS } from './cardHandlers.js';
import KEYWORDS from '../data/keywords.js';
import { computeCharacteristics } from './layers.js';

// --- UTILITIES ----------------------------------------------------------------

export const makeId = () => Math.random().toString(36).slice(2, 9);

export const shuffle = (arr) => {
const r = [...arr];
for (let i = r.length - 1; i > 0; i--) {
const j = Math.floor(Math.random() * (i + 1));
[r[i], r[j]] = [r[j], r[i]];
}
return r;
};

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
const isLandOfKind = (c, kind) => (kind === "Chaotic" ? isLand(c) && isChaotic(c) : kind === "Legendary" ? isLand(c) && isLegendary(c) : isLandOf(c, kind));
const homeLand = kind => (kind === "Chaotic" || kind === "Legendary" ? `${kind.toLowerCase()} land` : kind);
/** The landhome abilities that Homesickness gives this creature. */
export const homesGained = (c, state) => computeCharacteristics(c, state).landhomes.filter(kind => kind !== c.landhome);
/** The first land that this creature is at home on, but that isn't on this battlefield. Its own, or from Homesickness. */
const homeMissing = (c, bf, state) => computeCharacteristics(c, state).landhomes.find(kind => !bf.some(l => isLandOfKind(l, kind)));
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

// Returns the most restrictive active life-floor value for player `who`, or null
// if no permanent they control currently grants one. General hook: any card can
// opt in by setting `lifeFloor: <number>` in its card-data entry; no further
// engine changes are needed for future cards using this pattern.
export function getLifeFloor(s, who) {
  const floors = (s[who]?.bf || [])
    .map(c => c.lifeFloor)
    .filter(f => typeof f === 'number');
  if (!floors.length) return null;
  return Math.max(...floors);
}

// --- CARD INSTANTIATION -------------------------------------------------------

// `pool` lets a caller resolve `id` against an alternative card array (e.g. a
// Learn Mode pool) while defaulting to ALL_CARDS, so two-argument calls are
// unchanged. See docs/ENGINE_CONTRACT_SPEC.md -- makeCardInstance pool argument.
export function makeCardInstance(id, controller, pool = ALL_CARDS) {
const def = pool.find(c => c.id === id);
if (!def) return null;
return { ...def,
iid: makeId(),
controller,
tapped: false,
summoningSick: true,
attacking: false,
blocking: null,
damage: 0,
counters: {},
enchantments: [],
tokens: [],
exerted: false,
};
}

// Token instantiation -- same instance shape as makeCardInstance, sourced from
// TOKEN_DB instead of CARD_DB. isToken:true drives the CR 111.7 "ceases to
// exist once it leaves the battlefield" rule in zMove below.
export function makeTokenInstance(tokenId, controller) {
const def = TOKEN_DB.find(t => t.tokenId === tokenId);
if (!def) return null;
return { ...def,
iid: makeId(),
controller,
tapped: false,
summoningSick: true,
attacking: false,
blocking: null,
damage: 0,
counters: {},
enchantments: [],
tokens: [],
exerted: false,
isToken: true,
};
}

// Creates `count` copies of tokenId on controller's battlefield. sourceIid,
// when given, tags each token so later effects can distinguish tokens made by
// this specific permanent (e.g. Tetravus's remembered-token tracking) from
// any other source of the same token type.
// `change` is what these tokens have other than the template says (Spawn of Azar's size). A copy of the
// token has it too.
export function createToken(state, tokenId, count, controller, sourceIid = null, change = null) {
let ns = state;
for (let i = 0; i < count; i++) {
  const token = makeTokenInstance(tokenId, controller);
  if (!token) continue;
  const ts = (ns.layerClock ?? 0) + 1;
  const inst = { ...token, ...(change && { ...change, copyValues: change }), tapped: kismetTaps(ns, token, controller), enterTs: ts, sourceIid: sourceIid ?? undefined };
  ns = { ...ns, layerClock: ts, [controller]: { ...ns[controller], bf: [...ns[controller].bf, inst] } };
}
const made = ns[controller].bf.slice(state[controller].bf.length);
return checkLegendRule(made.reduce((s, token) => cursed(s, token.iid), recomputeTypeEffects(ns)));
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
const COLOR_BLIND = Symbol("color blind");
export const isColorBlind = state => everyone(state).some(c => c.id === "color_blindness" && !c.abilitiesLost);
/** The kinds of mana that can pay for a mana symbol, its own first. */
export const payersOf = (color, blind) => (blind && "URG".includes(color) ? [color, ...[..."URG"].filter(c => c !== color)] : [color]);
function withColorBlindness(state) {
  const blind = isColorBlind(state);
  return ["p", "o"].reduce((ns, w) => {
    if (!ns[w].mana || Boolean(ns[w].mana[COLOR_BLIND]) === blind) return ns;
    const { [COLOR_BLIND]: _, ...mana } = ns[w].mana;
    return { ...ns, [w]: { ...ns[w], mana: blind ? { ...mana, [COLOR_BLIND]: true } : mana } };
  }, state);
}
/** A color-blind pool after it paid for the colored symbols, as far as it can, and how many of them it can't pay for. */
function paidBlindly(pool, symbols) {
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
export function applyCostTax(costStr, targetCard, state, requireEnchantment = false) {
if (!costStr) return costStr;
const cost = gloomTax(costStr, targetCard, state, requireEnchantment);
if (requireEnchantment) return cheaperAbility(cost, targetCard, state);
const price = overloaded(withStones(cheaperBy(cost, spellDiscount(targetCard, state)), targetCard, state), state);
return state[targetCard.controller]?.northStar ? inAnyMana(price) : price;
}

// Earth Stone and its like: "Red spells cost {1} less or {R} less." SIMPLIFICATION: {1} as long as there is generic mana
// left in the cost, because that is never worse. They work for both players.
const withStones = (cost, card, state) => everyone(state).filter(c => c.cheapens && !c.abilitiesLost && hasColor(card, c.cheapens))
.reduce((price, { cheapens }) => (parseMana(price).generic > 0 ? cheaperBy(price, 1) : price.replace(cheapens, "") || "0"), cost);

// Overload, a rule of some dungeons (docs/SYSTEMS.md S9.5): each spell costs {1} less, but never less than one mana in all.
const manaIn = cost => Object.values(parseMana(cost)).reduce((sum, n) => sum + n, 0);
const overloaded = (price, state) => (state.dungeonMod === "OVERLOAD" && manaIn(price) > 1 ? cheaperBy(price, 1) : price);

// North Star: "you may spend mana as though it were mana of any type". The same amount, all of it generic.
const inAnyMana = cost => (cost.match(/X/gi) ?? []).join("") + String(Object.values(parseMana(cost)).reduce((sum, n) => sum + n, 0));

function gloomTax(costStr, targetCard, state, requireEnchantment) {
const glooms = [...state.p.bf, ...state.o.bf].filter(x => x.id === 'gloom').length;
const dimmed = hasColor(targetCard, 'W') && (!requireEnchantment || isEnch(targetCard));
// Order: "Chaotic spells cost your opponents {3} more to cast."
const orders = !requireEnchantment && isChaotic(targetCard) ? state[targetCard.controller === 'p' ? 'o' : 'p'].bf.filter(x => !x.abilitiesLost) : [];
const tax = (dimmed ? 3 * glooms : 0) + orders.reduce((sum, x) => sum + (x.taxesChaotic ?? 0), 0);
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

const cheaperBy = (cost, less) => (less > 0 ? cost.replace(/\d+/, n => String(Math.max(0, Number(n) - less))) : cost);

// Power Artifact: "Enchanted artifact's activated abilities cost {2} less to activate. This effect can't reduce the mana
// in that cost to less than one mana." The only numbers in an ability's cost besides its mana are in payLife2 and counter2.
// Moonstone comes after it, and can make it cost nothing.
export const cheaperAbility = (cost, card, state) => empowered(cost, card).replace(/(?<![A-Za-z])\d+/, n => String(Math.max(0, Number(n) - moonsOver(card, state))));
const moonsOver = (card, state) => (isArt(card) ? everyone(state).filter(c => c.id === "moonstone" && !c.abilitiesLost).length : 0);
/** Moonstone: how much {C} an artifact's ability gives back, because it cost less than that already. SIMPLIFICATION: {X} isn't made cheaper. */
export function moonGift(card, ability, state) {
const moons = ability ? moonsOver(card, state) : 0;
if (!moons) return 0;
const printed = typeof ability.cost === "string" ? ability.cost : ability.mana ?? String(ability.cost?.generic ?? 0);
const mana = empowered(printed, card).replace(/discardLastDrawn|discardRandom|sacArt|sacCre|payLife\d|exile|sac|counter\d?|T|,/g, "");
return /[WUBRGCX]/.test(mana) ? 0 : Math.max(0, moons - Number(mana || 0));
}
function empowered(cost, card) {
const less = (card.enchantments ?? []).reduce((sum, e) => sum + (e.mod?.abilityDiscount ?? 0), 0);
const [generic] = cost.match(/(?<![A-Za-z])\d+/) ?? [];
if (!less || !generic) return cost;
const others = (cost.replace(/sac\w*|discard\w*|payLife\d|exile|counter\d?/g, "").match(/[WUBRGCX]/g) ?? []).length;
return cost.replace(/(?<![A-Za-z])\d+/, n => String(Math.min(Number(n), Math.max(others ? 0 : 1, Number(n) - less))));
}

const DISCOUNTED = {
any: () => true,
creature: c => isCre(c),
instantOrEnchantment: c => isInst(c) || isEnch(c),
};
// Stone Calendar, Planar Gate and Mana Matrix: how much less this spell costs its controller.
const spellDiscount = (card, state) => (state[card.controller]?.bf ?? [])
.reduce((sum, c) => sum + (c.discount && DISCOUNTED[c.discount.on](card) ? c.discount.by : 0), 0);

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

export function canBlockDuel(bl, at, defBf, state = null) {
// MTG rule 509.1a: blocking creatures must be untapped.
if (bl.tapped) return false;
// Ydwen Efreet: lost the coin flip this combat -- can't block again this turn.
if (bl.cantBlockThisTurn) return false;
// Village in the Clouds: "It can only block creatures with flying."
if (bl.blocksOnlyFlyers && !bl.abilitiesLost && !hasKw(at, KEYWORDS.FLYING.id, state)) return false;
// High Treason: this one attacks its own controller, so only their creatures block it.
if (state && isTraitor(state, at.iid) && bl.controller !== at.controller) return false;
// Defensive Maneuvers: "Blockers ignore all evasion abilities this turn." Only what holds the blocker itself back counts.
if (state?.turnState?.noEvasion) return !(bl.cantBlockColor && hasColor(at, bl.cantBlockColor)) && !bl.enchantments?.some(e => e.mod?.cantBlock)
  && !bl.counters?.BRICK && !ruinsOver(state, bl) && !(bl.staticEffect === 'ironclawOrcs' && getPow(at, state) >= 2);
if (hasKw(at, KEYWORDS.FLYING.id, state) && !hasKw(bl, KEYWORDS.FLYING.id, state) && !hasKw(bl, KEYWORDS.REACH.id, state)) return false;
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
function getDamageRedirectTarget(s, who, meta) {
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
function damageShieldMatches(card, candidate) {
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
function buildDamageShieldPool(state, card) {
  const perms = [...state.p.bf, ...state.o.bf].filter(c => damageShieldMatches(card, c));
  const spells = state.stack
    .map(item => ({ ...item.card, controller: item.caster }))
    .filter(c => damageShieldMatches(card, c));
  return [...perms, ...spells];
}

// A shield guards the player who has it. A reflection isn't about anybody in particular.
const storeShield = (state, who, entry) => ({ ...state, turnState: { ...state.turnState, ...(entry.mode === 'reflect'
  ? { reflections: [...(state.turnState.reflections ?? []), entry] }
  : { damageShields: { ...state.turnState.damageShields, [who]: [...(state.turnState.damageShields?.[who] || []), entry] } }) } });

// Reflection: "The next time a source of your choice would deal damage this turn, that damage is instead dealt to that
// source (if the source is a creature) or to that source's controller." What it deals to several at once is all sent
// back, so a reflection that is `used` lasts until the action is over: see duelReducer. Null if nothing is reflected.
function reflected(state, amt, meta) {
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
const boostOf = (state, iid) => (state.turnState.boosts ?? []).filter(b => b.iid === iid).reduce((sum, b) => sum + b.by, 0);
/** This damage with every Energy Boost on its source, as { state, amt, meta }, or null if there is none. */
function boosted(state, amt, meta) {
  const by = amt > 0 && meta?.sourceIid && !meta.boosted && !meta.isLifeLoss ? boostOf(state, meta.sourceIid) : 0;
  if (!by) return null;
  const boosts = state.turnState.boosts.map(b => (b.iid === meta.sourceIid ? { ...b, used: true } : b));
  return { state: dlog({ ...state, turnState: { ...state.turnState, boosts } }, `Energy Boost: ${by} more damage.`, 'effect'), amt: amt + by, meta: { ...meta, boosted: true } };
}

// Shared pool-building + AI-vs-human branching for chooseDamageShieldSource
// (Circle of Protection / Eye for an Eye / Greater Realm of Preservation --
// shields the caster) and chooseDamageShieldSourceForTarget (Jade Monolith --
// shields a targeted creature). tgtC is present only for the latter; its
// presence selects turnState.creatureDamageShields[tgtC.iid] as the store
// instead of turnState.damageShields[caster], and produces the
// { mode:'redirect', redirectToPlayer: caster } creature-shield entry shape
// instead of the player-shield entry shape. See docs/ENGINE_CONTRACT_SPEC.md.
function resolveDamageShieldChoice(ns, card, caster, tgtC, redirectToCreatureIid) {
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
const burstOf = card => (card.damageShieldMode === 'burst' ? { mode: 'burst', shieldCard: card } : {});

/** Whether all damage to this creature is prevented: for a turn, or for as long as Sanctuary is on it. */
// `unharmed` is for Village in the Clouds, all the time.
export const takesNoDamage = c => !c.cantPreventOrRedirectDamage && Boolean(c.preventAllDamageToThisTurn || (c.unharmed && !c.abilitiesLost) || c.enchantments?.some(e => e.mod?.preventAllDamage));

// Applies combat damage to a creature, consuming its flat damageShield first (if any).
// Used at the resolveCombat call sites, which mutate c.damage inline rather than via hurt().
// Adapted from Card-Forge/forge (a/alabaster_potion.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
function dmgWithShield(c, amount) {
  // Whippoorwill: bypasses every recipient-side prevention/redirect
  // mechanism below (preventAllDamageToThisTurn, the flat damageShield) --
  // the shield doesn't get to act at all, so it's also left unconsumed.
  if (c.cantPreventOrRedirectDamage) return { damage: c.damage + amount };
  // Indestructible Aura / Silhouette / Maze of Ith / Glyph of Destruction:
  // "prevent all damage to it this turn" -- checked here for combat damage,
  // and in hurtCreature() for non-combat damage. See docs/SYSTEMS.md.
  if (takesNoDamage(c) && amount > 0) return { damage: c.damage };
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
const softened = (state, amt) => (amt > 0 ? Math.max(0, amt - everyone(state).filter(c => c.softensDamage && !c.abilitiesLost).length) : amt);

export function consumeCreatureDamageShields(state, targetIid, amt, srcMeta) {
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

function applyCreatureDamageShields(state, targetIid, amt, srcMeta) {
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
  const exactIdx = shields.findIndex(sh => ['redirect', 'burst'].includes(sh.mode) && sh.chosenSourceIid === srcMeta?.sourceIid && (!sh.redirectToCreatureIid || getBF(ns, sh.redirectToCreatureIid)));
  if (exactIdx >= 0) {
    const shield = shields[exactIdx];
    const remaining = [...shields.slice(0, exactIdx), ...shields.slice(exactIdx + 1)];
    ns = { ...ns, turnState: { ...ns.turnState, creatureDamageShields: { ...ns.turnState.creatureDamageShields, [targetIid]: remaining } } };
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
// `settle: false` leaves checkDeath to the caller -- see hurtCreatures below.
export function hurtCreature(state, targetIid, amt, src = "", meta = null, { settle = true } = {}) {
  const inP = state.p.bf.some(c => c.iid === targetIid);
  const inO = state.o.bf.some(c => c.iid === targetIid);
  if (!inP && !inO) {
    console.error(`[DuelCore] hurtCreature: target ${targetIid} not found`);
    return state;
  }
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
  if (more) return hurtCreature(more.state, targetIid, more.amt, src, more.meta, { settle });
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
function noteHit(state, by, on, amount, name = "", combat = false) {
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
function noteKillers(state, killers) {
  const known = killers.filter(k => k.by && k.who);
  return known.length ? { ...state, turnState: { ...state.turnState, killers: [...(state.turnState.killers ?? []), ...known] } } : state;
}
/** Whom Avenger can hurt: a creature that killed another one this turn, or a player who controlled what did. */
export const hasKilled = (state, id) => Boolean(state.turnState.killers?.some(k => k.who === id || k.by === id));
function noteDestroyed(state, victim, source = null) {
  const { acting } = state.turnState;
  const by = source?.iid ?? acting?.iid;
  return isCre(victim) ? noteKillers(state, [{ by, who: getBF(state, by)?.controller ?? (by === acting?.iid ? acting?.who : source?.controller) }]) : state;
}

// Backdraft looks back at how much damage each sorcery of this turn dealt. RESOLVE_STACK lists them in turnState.sorceries.
const noteSorcery = (state, iid, amount) => (iid && state.turnState.sorceries?.some(x => x.iid === iid)
  ? { ...state, turnState: { ...state.turnState, sorceries: state.turnState.sorceries.map(x => (x.iid === iid ? { ...x, damage: x.damage + amount } : x)) } } : state);

// Damage from `card` to several creatures at once, without targeting them
// (Pestilence, Earthquake, Hurricane, Inferno, Sandstorm). Protection and every
// other prevention apply to each creature. Deaths are checked once, after all of
// the damage has been dealt.
function hurtCreatures(state, creatures, amt, card) {
  const meta = { sourceIid: card.iid, sourceType: inferSourceType(card), sourceCard: card, untargeted: true };
  let ns = state;
  for (const { iid } of creatures) {
    if (getBF(ns, iid)) ns = hurtCreature(ns, iid, amt, card.name, meta, { settle: false });
  }
  return checkDeath(ns);
}

// The same to each player and each creature that `where` accepts (Cyclone, Ifh-Biff Efreet).
function hurtEveryone(state, where, amt, card) {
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
function filteredDamagePreventionMatches(filter, sourceCard, state) {
  if (!sourceCard || !isCre(sourceCard)) return false;
  const flying = hasKw(sourceCard, KEYWORDS.FLYING.id, state);
  if (filter === 'flying') return flying;
  if (filter === 'attackingNonFlying') return sourceCard.attacking === true && !flying;
  return false;
}

export function hurt(s, who, amt, src = "", meta = null) {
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
  ns = emitEvent(ns, { type: 'ON_PLAYER_DAMAGED', payload: { who, amount: amt, sourceIid: meta?.sourceIid, sourceType: meta?.sourceType } });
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
const survivesZero = (state, who) => Boolean(state[who].lichActive) || state[who].bf.some(c => c.survivesZeroLife && !c.abilitiesLost);

// Vicarious Entity has left: whoever has no life by then loses after all (CR 704.5a).
function outOfLife(state) {
  const lost = state.over ? [] : ["p", "o"].filter(w => state[w].life <= 0 && !survivesZero(state, w));
  return lost.length ? { ...state, over: { winner: lost.length > 1 ? null : foeOf(lost[0]), reason: `${lost.join(" and ")} reached 0 life` } } : state;
}

// hurt() ends the duel with the first player who has no life left. If one spell did that to both, it's a draw.
const allAtOnce = (before, after) => (!before.over && after.over && ["p", "o"].every(w => after[w].life <= 0 && !survivesZero(after, w)) ? outOfLife({ ...after, over: null }) : after);

// Losing life isn't damage: nothing prevents or redirects it, and nothing that waits for damage happens.
function loseLife(s, who, amt, src) {
  if (amt <= 0) return s;
  const life = s[who].life - amt;
  const ns = dlog({ ...s, [who]: { ...s[who], life, lifeAnim: "damage" } }, `${who} loses ${amt} life (${src}).`, "damage");
  return life <= 0 && !ns.over && !survivesZero(ns, who) ? { ...ns, over: { winner: who === "p" ? "o" : "p", reason: `${who} reached 0 life` } } : ns;
}

// Spirit Link: "Whenever enchanted creature deals damage, you gain that much life."
// "You" is whoever controls the aura, not the creature.
function spiritLinkGain(ns, dealerIid, amt) {
for (const aura of getBF(ns, dealerIid)?.enchantments ?? []) {
  if (aura.mod?.spiritLink && amt > 0 && !ns.over) ns = triggerDamage(ns, auraCard(aura), aura.controller, aura.controller, -amt);
}
return ns;
}

// --- DRAW REPLACEMENT CORE (Aladdin's Lamp replacement effect dispatcher) ----
// Core infrastructure for Aladdin's Lamp's "replace next draw" mechanic.
// Adapted from Card-Forge/forge (a/aladdins_lamp.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.

const DRAW_FOLLOWUPS = {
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
};

function runDrawFollowUps(ns, who, followUps) {
  for (const fu of followUps || []) {
    const fn = DRAW_FOLLOWUPS[fu.id];
    if (!fn) throw new Error(`[DuelCore] Unknown draw followUp: ${fu.id}`);
    ns = fn(ns, who, fu);
  }
  return ns;
}

// `chained` is how many Chains of Mephistopheles have replaced the first of these draws already.
function performDraws(s, who, n, followUps = [], chained = 0) {
  let ns = s;
  let replaced = chained;
  for (let i = 0; i < n; i++) {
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
    const fastingCard = ns[who].bf.find(c => c.name === "Fasting");
    if (fastingCard) {
      ns = trigger(ns, { card: fastingCard, controller: who, run: 'destroyFasting', event: 'ON_DRAW' }, { who, iid: fastingCard.iid });
    }
    // Underworld Dreams: "Whenever an opponent draws a card, this enchantment deals 1 damage to that player."
    const foe = who === "p" ? "o" : "p";
    for (const dreams of ns[foe].bf.filter(c => c.id === "underworld_dreams")) {
      ns = triggerDamage(ns, dreams, foe, who, 1, { event: 'ON_DRAW' });
    }
  }
  return runDrawFollowUps(ns, who, followUps);
}

export function drawD(s, who, n = 1) {
  return performDraws(s, who, n, []);
}

// What effects have left on a permanent. None of these fields is printed on a card.
const FORGOTTEN_ON_LEAVING = [
  "abilitiesLost", "attackedLastTurn", "bandId", "beganTurnUntapped", "berserked", "bleached", "blocksAllAttackers", "canAttackDespiteDefender", "cantAttackTurn", "cantBlockThisTurn", "cantPreventOrRedirectDamage",
  "cantRegenerateThisTurn", "damageSeen", "damageShield", "destroyAtNextEnd", "destroyIfIdleAtEnd", "ebonyHorsed", "exileOnDeathThisTurn", "forestWhile",
  "hasDamagedPlayers", "holdsIids", "shieldsIid", "equipsIid", "hexesIid", "preyOf", "backInUpkeepOf", "lockedByIid", "mustAttack", "mustBlock", "signals", "quieted", "standsInFor", "fusedWith", "secondAbility", "paralyzed", "parched", "preventAllDamageByThisTurn", "preventAllDamageToThisTurn", "preventCombatDamageDealt",
  "animatedFrom", "isNow", "ophionMark", "regenerating", "returnToHandNextEnd", "skipNextUntap", "swampFor", "untapStepsSkipRemaining", "vaultIids",
];

/** What Fusion makes of two creatures: the first one, with all that the second one has. */
export function meldedOf(a, b) {
  const words = key => [...new Set(`${a[key] ?? ""} ${b[key] ?? ""}`.split(" ").filter(Boolean))].join(" ");
  const both = key => [...(a[key] ?? []), ...(b[key] ?? []).filter(x => !(a[key] ?? []).some(y => y === x || (y.id && y.id === x.id)))];
  const lists = ["keywords", "triggeredAbilities", "activatedAbilities", "protection"].filter(key => a[key]?.length || b[key]?.length);
  const counters = Object.fromEntries([...new Set([...Object.keys(a.counters ?? {}), ...Object.keys(b.counters ?? {})])].map(k => [k, (a.counters?.[k] ?? 0) + (b.counters?.[k] ?? 0)]));
  return {
    ...b, ...Object.fromEntries(Object.entries(a).filter(([, x]) => x !== undefined)), owner: a.owner, isToken: a.isToken, ownCard: a.ownCard, copyValues: a.copyValues,
    name: `${a.name} + ${b.name}`, type: words("type"), subtype: words("subtype"), color: [...new Set(`${a.color ?? ""}${b.color ?? ""}`)].join(""), cmc: (a.cmc ?? 0) + (b.cmc ?? 0),
    power: a.power + b.power, toughness: a.toughness + b.toughness, text: [a.text, b.text].filter(Boolean).join("\n"), ...Object.fromEntries(lists.map(key => [key, both(key)])),
    activated: a.activated ?? b.activated, ...(a.activated && b.activated && { secondAbility: b.activated }),
    counters, damage: (a.damage ?? 0) + (b.damage ?? 0), tapped: a.tapped || b.tapped, summoningSick: a.summoningSick || b.summoningSick,
    enchantments: [...(a.enchantments ?? []), ...(b.enchantments ?? [])], eotBuffs: [...(a.eotBuffs ?? []), ...(b.eotBuffs ?? [])], fusedWith: { own: a, other: b },
  };
}
function melded(state, a, b) {
  const { controller: who } = a;
  const to = c => ({ ...(c.enchantedCreatureIid === b.iid && { enchantedCreatureIid: a.iid }), ...Object.fromEntries(["equipsIid", "hexesIid", "preyOf"].filter(k => c[k] === b.iid).map(k => [k, a.iid])) });
  const ns = everyone(state).reduce((s, c) => altered(s, c.iid, to), state);
  return recomputeTypeEffects({ ...ns, [who]: { ...ns[who], bf: ns[who].bf.filter(c => c.iid !== b.iid).map(c => (c.iid === a.iid ? meldedOf(getBF(ns, a.iid), getBF(ns, b.iid)) : c)) } });
}
/** Fusion is gone, or its creature is about to leave: they are two again. SIMPLIFICATION: Auras, damage and later counters stay on the first. */
function parted(state, iid) {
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
ns = { ...ns, [auraOwner]: { ...ns[auraOwner], gy: [...ns[auraOwner].gy, { ...(aura.cardData?.ownCard ?? aura.cardData) }] } }; // ownCard: a Copy Enchantment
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
    wasCreature: isCre(card),
    destination: tz,
  } });
  // A creature dies, whether by damage, by a spell or as a sacrifice. blockingId and blockedByIds are for Abu Ja'far.
  if (isCre(card) && tz === 'gy') {
    moved = emitEvent(moved, { type: 'ON_CREATURE_DIES', leaver: card, payload: {
      cardId: iid,
      previousController: fw,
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
function entered(state, iid) {
  if (!getBF(state, iid)) return state;
  const marked = cursed(state, iid);
  const c = getBF(marked, iid);
  const ns = whenPermanentEnters(c.isToken ? marked : notedDeed(marked, c.controller), c);
  return emitEvent(ns, { type: 'ON_PERMANENT_ENTERS', payload: { cardId: iid, who: c.controller } });
}

// Cursed Ground, a rule of some dungeons (docs/SYSTEMS.md S9.5): creatures enter with a -1/-1 counter, unless that would
// kill them. Whoever is still asked what the creature is (Clone, Primal Clay, Shapeshifter) answers first. See settled.
const ASKED_WHAT_IT_IS = new Set(['enterAsCopy', 'primalClayChoice', 'numberChoice']);
function cursed(state, iid) {
  const c = getBF(state, iid);
  if (state.dungeonMod !== "CURSED_GROUND" || !c) return state;
  const { pendingChoice: asked } = state;
  if (asked?.sourceCardId === iid && ASKED_WHAT_IT_IS.has(asked.kind)) return altered(state, iid, () => ({ unsettled: true }));
  if (!isCre(c) || getTou(c, state) <= 1) return state;
  return dlog(addCounters(state, iid, "M1M1", 1), `Cursed Ground: ${c.name} enters with a -1/-1 counter.`, "effect");
}
const settled = (state, iid) => (getBF(state, iid)?.unsettled ? cursed(altered(state, iid, () => ({ unsettled: undefined })), iid) : state);

const notedDeed = (state, who) => (who === state.active && !state.turnState.didSomething
  ? { ...state, turnState: { ...state.turnState, didSomething: true } } : state);

// Goblin Shrine: "When this Aura leaves the battlefield, it deals 1 damage to each Goblin creature."
const shrineFalls = (state, card, controller) => trigger(state, { card, controller, run: 'hurtGoblins', event: 'ON_PERMANENT_LEAVES_BF' }, { source: card });

const withCounter = (card, kind, n) => ({ ...card, counters: { ...card.counters, [kind]: Math.max(0, (card.counters?.[kind] ?? 0) + n) } });

/** Puts n counters of a kind on a permanent, or takes them off, whoever controls it. */
function addCounters(state, iid, kind, n) {
  const w = getBF(state, iid)?.controller;
  return w ? { ...state, [w]: { ...state[w], bf: state[w].bf.map(c => c.iid === iid ? withCounter(c, kind, n) : c) } } : state;
}

// An attached Aura is stored twice: as a record in its host's enchantments[],
// and as its own card on its controller's battlefield. Drops the card.
function withoutAuraCard(state, iid) {
  const drop = side => ({ ...side, bf: side.bf.filter(c => c.iid !== iid) });
  return { ...state, p: drop(state.p), o: drop(state.o) };
}

// Attaches an Aura that isn't a plain modifier (enchantCreature does those) to a permanent. RESOLVE_STACK
// puts the Aura's own card onto the battlefield.
function attachAura(state, hostIid, card, controller, mod) {
  const w = getBF(state, hostIid).controller;
  const record = { iid: card.iid, name: card.name, mod, controller, cardData: { ...card }, enterTs: state.layerClock ?? 0 };
  return { ...state, [w]: { ...state[w], bf: state[w].bf.map(c => (c.iid === hostIid ? { ...c, enchantments: [...(c.enchantments ?? []), record] } : c)) } };
}

// An Aura spell with nothing to go on goes to the graveyard instead of the battlefield (CR 608.2b, 303.4).
function auraWithoutHost(state, card, controller, message = null) {
  const ns = { ...state, skipEtbPush: true, [controller]: { ...state[controller], gy: [...state[controller].gy, { ...card }] } };
  return message ? dlog(ns, message, "effect") : ns;
}

// Destroys one Aura on a permanent, given its record.
function destroyAura(state, host, aura) {
  if (getBF(state, aura.iid)) return zMove(state, aura.iid, aura.controller, aura.controller, "gy");
  const owner = aura.controller || host.controller;
  const ns = { ...state, [host.controller]: { ...state[host.controller], bf: state[host.controller].bf.map(c =>
    c.iid === host.iid ? { ...c, enchantments: c.enchantments.filter(e => e.iid !== aura.iid) } : c) } };
  return { ...ns, [owner]: { ...ns[owner], gy: [...ns[owner].gy, { ...(aura.cardData?.ownCard ?? aura.cardData) }] } };
}

// The ability a permanent has without the help of a lord.
export const ownAbility = c => (c.activated?.fromLord ? undefined : c.activated);

// Zombie Master: puts the ability a lord gives on this permanent, or takes the last one
// away. It is the permanent's `activated` if it has none of its own, and else its
// `lordAbilityGiven`. A second copy of the same ability would add nothing. Changes `c`.
const LORD_ABILITY_ID = "fromLord";
function giveAbility(c, given) {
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
      giveAbility(next, ch.givenAbility);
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
const usedAs = (card, act) => (act.countsAlone ? `${card.iid}:${act.id}` : card.iid);

// What a regeneration shield does instead of letting the creature be destroyed.
function regenerateNow(state, c) {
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
  return c.lifeWhenGone && !c.abilitiesLost ? triggerDamage(ns, c, w, w, -c.lifeWhenGone) : ns;
}

// Whether this creature is regenerated if it would be destroyed now. Clergy of the Holy Nimbus always is, but
// nothing helps a creature without toughness (CR 704.5f).
export const willRegenerate = (c, state) => !c.cantRegenerateThisTurn
  && Boolean(c.regenerating || (c.alwaysRegenerates && !c.abilitiesLost && getTou(c, state) > 0));

// Destroys a permanent the way a card's "destroy" does: a regenerating creature
// stays, unless the source says it can't be regenerated. Damage and combat go
// through checkDeath instead.
function destroyPermanent(state, target, source, message = `${source.name} destroys ${target.name}.`) {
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
function growFromDamage(state, before) {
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
function isDying(c, state) {
  if (!isCre(c)) return false;
  // Still a 0/0, because its controller is choosing what it enters as.
  if (['enterAsCopy', 'primalClayChoice', 'payToEnter'].includes(state.pendingChoice?.kind) && state.pendingChoice.sourceCardId === c.iid) return false;
  if (state.waitingQuestions?.some(q => q.kind === 'payToEnter' && q.args.source.iid === c.iid)) return false;
  const tou = getTou(c, state);
  return tou <= 0 ||                                                               // SBE S5.4: indestructible does not save it
    (c.damage >= tou && !hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, state)); // SBE S5.5
}

// A creature can also lose toughness without being dealt damage: a lord leaves, or the Forest that
// Kird Ape needs. Nothing calls checkDeath for that, so the reducer looks after every action, when
// somebody could get priority again (CR 704.3). While a choice is open, an effect is still resolving.
function buryShrunken(state, action) {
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
function checkWorldRule(state) {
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
function changeControl(state, iid, to, grant = null) {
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
function revertControlGrant(state, iid) {
  const { grantorController: to, under } = getBF(state, iid).controlGrant;
  let ns = changeControl(state, iid, to);
  if (under) ns = { ...ns, [to]: { ...ns[to], bf: ns[to].bf.map(c => (c.iid === iid ? { ...c, controlGrant: under } : c)) } };
  return dlog(ns, `${getBF(ns, iid).name} reverts to ${to} (control grant ended).`, 'effect');
}

// Does what gave control of this card still hold it?
const CONTROL_CONDITIONS = {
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
const UNTIL_END_OF_TURN = 'untilEndOfTurn';
function endBorrowing(state) {
  return [...state.p.bf, ...state.o.bf].filter(c => c.controlGrant?.condition === UNTIL_END_OF_TURN)
    .reduce((ns, c) => revertControlGrant(ns, c.iid), state);
}

// Gives back every permanent whose controlGrant has ended.
// Called after checkDeath so that Aladdin leaving the battlefield is already processed.
function checkControlGrants(state) {
  const freed = [...state.p.bf, ...state.o.bf].find(({ controlGrant: grant, ...card }) => {
    if (grant?.condition === UNTIL_END_OF_TURN) return false;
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
function legendRuleOptionLabel(c, index) {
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
const { surge, half, ...side } = s[who];
const emptied = { ...s, [who]: { ...side, mana: { W:0,U:0,B:0,R:0,G:0,C:0 } } };
if (!ruleset.manaBurn || side.bf.some(c => c.noBurn && !c.abilitiesLost)) return emptied; // Mana Magnet
const u = Object.values(side.mana).reduce((a, b) => a + b, 0) - (surge ? Math.min(1, side.mana.C) : 0) + (half ? 1 : 0);
return u > 0 ? hurt(emptied, who, u, "mana burn") : emptied;
}

// Mana Surge, a rule of some dungeons (docs/SYSTEMS.md S9.5): {C} as each player's main phase begins. Nobody asked for
// it, so what is left of it doesn't burn.
function manaSurge(state) {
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
function shackle(state, iid) {
  const aura = getBF(state, iid)?.enchantments?.find(e => e.mod?.spiritShackle);
  return aura ? trigger(state, { card: auraCard(aura), controller: aura.controller, run: 'shackle', targets: [iid] }, { iid }) : state;
}

// Spirit Shackle: "Whenever enchanted creature becomes tapped, put a -0/-2
// counter on it." tapPermanent covers everything but attacking, which taps in
// DECLARE_ATTACKER and can still be taken back there. advPhase calls this once
// the attackers are final.
function addShackleCounters(state, iid) {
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
function performDiscardMutation(state, who, card, payload) {
  let ns = {
    ...state,
    [who]: { ...state[who], hand: state[who].hand.filter(c => c.iid !== card.iid), gy: [...state[who].gy, card] },
  };
  ns = emitEvent(ns, { type: 'ON_DISCARD', payload });
  // Psychic Purge: "When a spell or ability an opponent controls causes you to discard this card, that player loses 5 life."
  const { actor } = state.turnState;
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

// --- CASTLE MODIFIER: OVERGROWTH ---------------------------------------------

// Gem Bazaar (randomMana): the color its next tap makes, as `produces`.
const randomColor = () => [shuffle([..."WUBRG"])[0]];
const pickRandom = list => shuffle([...list])[0];
const flipCoin = () => pickRandom([true, false]);

// What a permanent gets at random as it enters, wherever it comes from:
// Gem Bazaar's color, Rainbow Knights' protection, and Aswan Jaguar's creature type,
// each type in the opponent's library being as likely as any other.
function randomTraits(card, state, who) {
  if (card.randomMana) return { produces: randomColor() };
  if (card.randomProtection) return { protection: randomColor() };
  if (card.huntsRandomType) {
    const library = state[who === "p" ? "o" : "p"].lib;
    const types = new Set(library.filter(isCre).flatMap(c => (c.subtype ?? "").split(" ").filter(Boolean)));
    return { chosenType: pickRandom(types) };
  }
  return {};
}

const LAND_TYPE_MANA = { Plains: "W", Island: "U", Swamp: "B", Mountain: "R", Forest: "G" };
export const isBasicLand = c => isLand(c) && /\bBasic\b/.test(`${c.type} ${c.subtype}`);
// The colors of mana that this land can make for its controller, the usual one first.
const basicTypeOf = land => (isBasicLand(land) ? Object.keys(LAND_TYPE_MANA).find(type => isLandOf(land, type)) : undefined);
// Mana Inversion: "Instead of their normal color of mana: basic Islands produce {R/G}; ... and non-basic lands produce colorless mana."
const INVERTED = { Island: ["R", "G"], Swamp: ["G", "W"], Mountain: ["W", "U"], Forest: ["U", "B"], Plains: ["B", "R"] };
/** The colors that a land makes under Mana Inversion, or null without one. */
export const invertedColors = (land, state) => (everyone(state).some(c => c.id === "mana_inversion" && !c.abilitiesLost) ? INVERTED[basicTypeOf(land)] ?? ["C"] : null);
// Mana Explosion: "Until end of turn, whenever a player taps a basic land for mana, that player adds mana as follows".
const EXPLODES = { Island: "WB", Swamp: "UR", Mountain: "BG", Forest: "RW", Plains: "GU" };
/** What a basic land makes besides its own mana this turn, once for each Mana Explosion. */
export const explosionOf = (land, state) => (state.turnState?.manaExplosions ? (EXPLODES[basicTypeOf(land)] ?? "").repeat(state.turnState.manaExplosions) : "");

export function landColors(land, state) {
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

/** How many lands this player may play on each of their turns, without Fastbond. Atlas: "You may play an additional land". */
export const landDrops = (state, who) => 1 + state[who].bf.filter(c => c.extraLand && !c.abilitiesLost).length;

/**
 * Pax Oliphant: "can't attack unless you pay {W}." The mana comes from the pool, or else from the land that is missed least.
 * Returns the state after that, or null if its controller can't pay.
 */
function paidToAttack(state, card) {
  const { controller: who, attackPrice: price } = card;
  const land = canPay(state[who].mana, price) ? null
    : state[who].bf.filter(l => isLand(l) && !l.tapped && !makesNoMana(l) && landColors(l, state).includes(price)).sort((a, b) => landColors(a, state).length - landColors(b, state).length)[0];
  const ready = land ? applyOvergrowthTap(state, who, land.iid, price) : state;
  return canPay(ready[who].mana, price) ? { ...ready, manaTapSnapshot: null, [who]: { ...ready[who], mana: payMana(ready[who].mana, price) } } : null;
}
export const canPayToAttack = (state, card) => !card.attackPrice || paidToAttack(state, card) !== null;

// How much mana of its color this land makes by itself. City of Shadows: "{T}: Add {C} for each storage counter on this land."
// Waterfall: "Enchanted land has '{T}: Add {U}{U}' and loses all other mana abilities."
export const manaPerTap = (land, state) => (land.enchantments?.some(e => e.mod?.makesInstead) ? land.enchantments.findLast(e => e.mod?.makesInstead).mod.makes ?? 1 : land.manaCounter && !land.landTypeOverride ? land.counters?.[land.manaCounter] ?? 0
  : land.mixes && !land.landTypeOverride ? land.mixes // Dale, Moor
  : land.id === "mishrass_workshop" ? 3 : state.castleMod?.name === "Overgrowth" ? 2 : 1);

// Diamond Valley and The Tabernacle at Pendrell Vale make no mana, unless they have become another land.
// Orcish Canal: "Activate this ability only if there is no tide counter on Orcish Canal."
export const makesNoMana = land => isMad(land) || Boolean((land.noMana || (land.tides && land.counters?.TIDE > 0)) && !land.landTypeOverride && !land.enchantments?.some(e => e.mod?.makes || e.mod?.makesAny));

/** Undiscovered Country and Mox Diamond, unless a land has become another one. */
export const makesHalf = card => Boolean(card.halfMana) && !card.landTypeOverride && !card.abilitiesLost && !card.enchantments?.some(e => e.mod?.makesInstead); // Waterfall
/** Half a mana: two halves of a color are one mana of it, and two of different colors are {C}. What is left over burns for 1. See burnMana. */
function withHalf(state, who, color, source) {
  const { half, ...side } = state[who];
  const ns = who === "p" ? { ...state, manaTapSnapshot: null } : state; // It can't be undone.
  if (!half) return dlog({ ...ns, [who]: { ...side, half: color } }, `${who} taps ${source.name} for half a mana.`, "mana");
  const made = half === color ? color : "C";
  return dlog({ ...ns, [who]: { ...side, mana: { ...side.mana, [made]: (side.mana[made] || 0) + 1 } } }, `${who} taps ${source.name}, and two halves make one mana.`, "mana");
}
/** What `who` can tap for one whole mana in halves, as { cards, color }. `color` is null if it can be any color. */
export function halfPairs(state, who, skip = () => false) {
  const able = state[who].bf.filter(c => makesHalf(c) && !c.tapped && !isMad(c) && !(isCre(c) && c.summoningSick) && !skip(c));
  const { half } = state[who];
  const pairs = half && able.length ? [{ cards: able.splice(0, 1), color: half }] : [];
  // Something can make all lands give one color. The other half follows it.
  const bound = cards => cards.filter(isLand).map(c => landColors({ ...c, controller: who }, state)).find(colors => colors.length === 1)?.[0] ?? null;
  while (able.length > 1) {
    const cards = able.splice(0, 2);
    pairs.push({ cards, color: bound(cards) });
  }
  return pairs;
}

export function applyOvergrowthTap(s, who, iid, mana) {
const c = s[who].bf.find(x => x.iid === iid);
if (!c || c.tapped || !isLand(c) || makesNoMana(c)) return s;
const colors = landColors({ ...c, controller: who }, s);
// Dale: "Add {R/G/W}{R/G/W}." The two can be different, and then `mana` names both.
const mix = c.mixes > 1 && mana?.length === manaPerTap(c, s) && [...mana].every(color => colors.includes(color)) ? mana : null;
const m = mix ? mix[0] : colors.includes(mana) || (mana?.length === 1 && !c.randomMana && !c.landTypeOverride && !c.bleached && !c.enchantments?.some(e => e.mod?.makesInstead) && !s[who].deepWater && !invertedColors(c, s)) ? mana : colors[0] ?? "C";
// Mishra's Workshop: {T}: Add {C}{C}{C}.
// Adapted from Card-Forge/forge (m/mishras_workshop.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
// SIMPLIFICATION: the "spend this mana only to cast artifact spells" restriction
// isn't enforced -- this engine's mana pool doesn't track per-mana spend
// restrictions (no existing card enforces one either).
const amount = manaPerTap(c, s);
let ns = tapPermanent(s, who, iid);
const pool = { ...ns[who].mana };
const halved = makesHalf(c);
for (const color of halved ? "" : mix ?? m.repeat(amount)) pool[color] = (pool[color] || 0) + 1;
ns = { ...ns, [who]: { ...ns[who], mana: pool } };
ns = halved ? withHalf(ns, who, m, c) : dlog(ns, `${who} taps ${c.name} → +${mix ?? `${amount}${m}`}${amount > 1 && !c.mixes ? " (Overgrowth)" : ""}.`, "mana");
if (c.tides && !c.landTypeOverride) {
  // Orcish Canal: "Put a tide counter on" it. That can't be undone.
  ns = { ...addCounters(ns, iid, "TIDE", 1), ...(who === "p" && { manaTapSnapshot: null }) };
}
if (c.randomMana && !c.landTypeOverride) {
  // Undoing the tap would let the player draw another color, so it can't be undone.
  ns = { ...ns, ...(who === "p" && { manaTapSnapshot: null }),
    [who]: { ...ns[who], bf: ns[who].bf.map(x => x.iid === iid ? { ...x, produces: randomColor() } : x) } };
}
const allBF_tap = [...ns.p.bf, ...ns.o.bf];
// Each of these cards counts, however many there are.
const addMana = (color, name) => {
  ns = { ...ns, [who]: { ...ns[who], mana: { ...ns[who].mana, [color]: (ns[who].mana[color] || 0) + 1 } } };
  ns = dlog(ns, `${name}: ${who} gets +1${color}.`, "mana");
};
for (const _ of allBF_tap.filter(x => x.id === "mana_flare")) addMana(m, "Mana Flare");
for (const barbs of allBF_tap.filter(x => x.id === "manabarbs")) ns = triggerDamage(ns, barbs, barbs.controller, who, 1);
// Wild Growth: enchanted land produces +1G when tapped
for (const _ of (c.enchantments ?? []).filter(e => e.mod?.wildGrowth)) addMana("G", "Wild Growth");
for (const aura of (c.enchantments ?? []).filter(e => e.mod?.extraMana)) addMana(aura.mod.extraMana, aura.name); // Wildfire
for (const color of explosionOf(c, s)) addMana(color, "Mana Explosion");
// Tron bonus: if this is a Tron piece and all three are in play, add extra colorless.
if (c.tronPiece) {
const ownerBf = ns[who].bf;
const hasTower = ownerBf.some(x => x.tronPiece === "tower");
const hasMine  = ownerBf.some(x => x.tronPiece === "mine");
const hasPlant = ownerBf.some(x => x.tronPiece === "plant");
if (hasTower && hasMine && hasPlant) {
  const bonus = c.tronPiece === "tower" ? 2 : 1;
  ns = { ...ns, [who]: { ...ns[who], mana: { ...ns[who].mana, C: (ns[who].mana.C || 0) + bonus } } };
  ns = dlog(ns, `Tron bonus: ${c.name} tapped for ${1 + bonus} colorless.`, "mana");
}
}
// Gauntlet of Might: "Whenever a Mountain is tapped for mana, its controller
// adds an additional {R}." Adapted from Card-Forge/forge (g/gauntlet_of_might.txt),
// GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (isLandOf(c, "Mountain")) for (const _ of allBF_tap.filter(x => x.name === "Gauntlet of Might")) addMana("R", "Gauntlet of Might");
// Lifeblood: "Whenever a Mountain an opponent controls becomes tapped, you
// gain 1 life." Adapted from Card-Forge/forge (l/lifeblood.txt), GPL-3.0.
// See THIRD_PARTY_NOTICES.md.
if (isLandOf(c, "Mountain")) {
  const oppOfTapper = who === "p" ? "o" : "p";
  for (const lifeblood of ns[oppOfTapper].bf.filter(x => x.name === "Lifeblood")) ns = triggerDamage(ns, lifeblood, oppOfTapper, oppOfTapper, -1);
}
return ns;
}

// --- EFFECT RESOLVER ---------------------------------------------------------
// All spell/ability effects route through here.
// Only this function (via DuelCore) may mutate GameState.

// findStackTarget: resolve counter target by id, fallback to positional.
function findStackTarget(stack, tgt, counterItemId) {
  if (tgt) {
    const byId = stack.find(i => i.id === tgt && i.id !== counterItemId);
    if (byId) return byId;
  }
  // Fallback: item directly below the resolving counter spell.
  // stack has already had the top item (the counter) removed before resolveEff
  // is called, so stack[length - 1] IS the item below.
  return stack[stack.length - 1] ?? null;
}

// Mishra's Factory, Jade Statue: a permanent that is a creature until end of turn, or
// until end of combat with the scope 'combat'. Its printed type and strength stay as
// they are. The type and the strength are eotBuffs, so they wear off like any other.
function becomeCreature(state, iid, types, power, toughness, scope) {
  const w = getBF(state, iid).controller;
  const buffs = [{ layer: 4, ...types }, { layer: '7b', setPower: power, setToughness: toughness }]
    .map(layerDef => ({ layerDef, ...(scope && { scope }) }));
  return recomputeTypeEffects({ ...state, [w]: { ...state[w], bf: state[w].bf.map(c =>
    c.iid === iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), ...buffs] } : c) } });
}

// The creature a player sends against `foe` when a card leaves the pick to them
// (Arena): one that wins, or else whichever trade costs that player the least.
function chooseFighter(state, side, foe) {
  const left = c => getTou(c, state) - (c.damage || 0);
  const worth = c => getPow(c, state) + getTou(c, state);
  const outcome = c => (getPow(c, state) >= left(foe) ? worth(foe) : 0) - (getPow(foe, state) >= left(c) ? worth(c) : 0);
  return state[side].bf.filter(isCre).reduce((best, c) => (!best || outcome(c) > outcome(best) ? c : best), null);
}

const signed = n => (n < 0 ? String(n) : `+${n}`);
/** The damage that Chaos Curse deals to this player or a creature of theirs. */
export const chaosHarm = (state, who) => state[who].bf.filter(isChaotic).length;

// Takes a countered spell off the stack and puts its card into its owner's graveyard.
// A copy (Fork) has no card to put anywhere.
function counterSpell(state, spell) {
  const ns = { ...state, stack: state.stack.filter(i => i.id !== spell.id) };
  if (spell.isCopy) return ns;
  const { printedWords, ...card } = spell.card;
  return putAway(ns, { ...card, ...printedWords }, spell.caster, "gy");
}
/** A spell leaves the stack. Graveyard Waltz: "If the card is cast this way and would enter a graveyard, exile it instead." Brainwash plays the opponent's cards. */
function putAway(state, spent, caster, where) {
  const { owner = caster, exiledInstead, ...card } = spent;
  const zone = exiledInstead && where === "gy" ? "exile" : where;
  return { ...state, [owner]: { ...state[owner], [zone]: [...state[owner][zone], { ...card, ...(owner !== caster && { controller: owner }) }] } };
}

const COUNTER_COLORS = { counterBlack: "B", counterUnlessPaidAgain: "B", counterGreen: "G", counterWhite: "W" };
// The color that Deathgrip and its like counter. Sleight of Mind may have changed it.
export const counterColorOf = card => card.activated?.counterColor ?? COUNTER_COLORS[card.activated?.effect ?? card.effect];

// Sleight of Mind: the card with one color word replaced by another, or null if it has
// no such word in a place this engine reads. Its own color never changes.
const COLOR_WORDS = { W: "white", U: "blue", B: "black", R: "red", G: "green" };
function swapColorWord(card, from, to) {
  const [was, now] = [COLOR_WORDS[from], COLOR_WORDS[to]];
  const next = { ...card };
  let changed = false;
  const swap = (field, value) => { next[field] = value; changed = true; };
  if (card.protection?.includes(was)) swap("protection", card.protection.map(q => (q === was ? now : q)));
  if (card.damageShieldColors?.includes(from)) swap("damageShieldColors", card.damageShieldColors.map(c => (c === from ? to : c)));
  if (["globalPump", "lordEffect"].includes(card.effect) && card.targets === was) swap("targets", now);
  if (card.activated?.effect in COUNTER_COLORS && counterColorOf(card) === from) swap("activated", { ...card.activated, counterColor: to });
  if (!changed) return null;
  const like = (word, original) => (original[0] === original[0].toUpperCase() ? word[0].toUpperCase() + word.slice(1) : word);
  next.text = (card.text ?? "").replace(new RegExp(`\\b(non)?(${was})\\b`, "gi"), (_, non = "", word) => non + like(now, word));
  return next;
}
// The color words Sleight of Mind could replace on this card.
export const colorWordsOf = card => Object.keys(COLOR_WORDS).filter(from => swapColorWord(card, from, from === "W" ? "U" : "W"));

// --- COLOR HACK ---------------------------------------------------------------
// It changes one word or symbol, in the places this engine reads. The new one goes straight into the field that
// holds the old one, as with Sleight of Mind. See docs/SYSTEMS.md S8.5.
const HACKED_FIELDS = ["protection", "damageShieldColors", "targets", "activated", "activatedAbilities", "text", "keywords", "landwalkType", "landhome", "attackRequiresDefenderLand", "subtype", "produces"];
const WALK_TYPES = { PLAINSWALK: "Plains", ISLANDWALK: "Island", SWAMPWALK: "Swamp", MOUNTAINWALK: "Mountain", FORESTWALK: "Forest" };
const isBasicType = word => word in LAND_TYPE_MANA;
// The field of an ability that holds its mana cost. One with an id may have it in `mana`.
// Craw Chameleon (`becomes`) says {1}, whatever pays for it.
const costField = ab => (ab?.fromLord || ab?.fromAura || ab?.becomes ? null : ab?.id && /^[\dXWUBRGC]+$/.test(ab.mana ?? "") ? "mana" : typeof ab?.cost === "string" ? "cost" : null);
const costParts = cost => cost.split(",").filter(part => /^[\dXWUBRGC]+$/.test(part));

/** The words and symbols that Color Hack can change on this card: { id, kind, from, label }. */
export function hackPlaces(card) {
  const places = [];
  const add = (id, kind, from, label) => places.push({ id, kind, from, label });
  for (const kw of card.keywords ?? []) if (kw in WALK_TYPES) add(`walk:${kw}`, "land", WALK_TYPES[kw], `${WALK_TYPES[kw]}walk`);
  if (isBasicType(card.landwalkType)) add("landwalkType", "land", card.landwalkType, `${card.landwalkType}walk`);
  if (isBasicType(card.landhome)) add("landhome", "land", card.landhome, `${card.landhome}home`);
  if (isBasicType(card.attackRequiresDefenderLand)) add("attackRequiresDefenderLand", "land", card.attackRequiresDefenderLand, `Attacks only if they have: ${card.attackRequiresDefenderLand}`);
  const types = isLand(card) ? (card.subtype ?? "").split(" ").filter(isBasicType) : [];
  for (const type of types) add(`type:${type}`, "land", type, `Land type: ${type}`);
  for (const color of colorWordsOf(card)) add(`word:${color}`, "color", color, `The word "${COLOR_WORDS[color]}"`);
  [card.activated, ...(card.activatedAbilities ?? [])].forEach((ab, i) => {
    const field = costField(ab);
    const symbols = new Set(field ? costParts(ab[field]).join("").replace(/[^WUBRG]/g, "") : "");
    for (const symbol of symbols) add(`cost:${i}:${symbol}`, "cost", symbol, `{${symbol}} in the cost of an ability`);
  });
  const fromTypes = types.map(type => LAND_TYPE_MANA[type]);
  const makes = isLand(card) ? card.produces ?? [] : card.activated?.effect === "addMana" ? [...(card.activated.mana ?? "")] : [];
  for (const symbol of new Set(makes)) {
    if (!fromTypes.includes(symbol) && new RegExp(`Add[^.\\n]*\\{${symbol}\\}`).test(card.text ?? "")) add(`made:${symbol}`, "mana", symbol, `The {${symbol}} that it makes`);
  }
  return places;
}
/** What the word or symbol in this place can become. */
export const hackChoices = place => (place.kind === "land" ? Object.keys(LAND_TYPE_MANA) : place.kind === "mana" ? [..."WUBRGC"] : [..."WUBRG"]).filter(x => x !== place.from);

/** The card with that one word or symbol changed. Null if it isn't there, or can't become that. */
export function hackWord(card, id, to) {
  const place = hackPlaces(card).find(p => p.id === id);
  if (!place || !hackChoices(place).includes(to)) return null;
  const { kind, from } = place;
  if (kind === "color") return swapColorWord(card, from, to);
  const text = card.text ?? "";
  const next = { ...card };
  const remade = makes => makes.map(m => (m === LAND_TYPE_MANA[from] ? LAND_TYPE_MANA[to] : m));
  const madeInstead = (old, now) => text.replace(new RegExp(`(Add[^.\\n]*?)(\\{${old}\\}|\\b${old}\\b)`), (_, before, symbol) => before + symbol.replace(old, now)); // A basic land has "Add W."
  const [what, i, symbol] = id.split(":");
  if (what === "walk") {
    next.keywords = card.keywords.map(kw => (kw === i ? Object.keys(WALK_TYPES).find(k => WALK_TYPES[k] === to) : kw));
    // The reminder text says it once more.
    next.text = text.replace(new RegExp(`${from}walk( \\([^)]*\\))?`, "i"), all => all.replace(new RegExp(`(an? )?(${from})`, "gi"), (_, a, word) => (a ? (/^I/.test(to) ? "an " : "a ") : "") + (word[0] === word[0].toLowerCase() ? to.toLowerCase() : to)));
    return next;
  } else if (what === "type") {
    next.subtype = card.subtype.split(" ").map(t => (t === from ? to : t)).join(" ");
    if (card.produces) next.produces = remade(card.produces);
    next.text = madeInstead(LAND_TYPE_MANA[from], LAND_TYPE_MANA[to]);
    return next;
  } else if (what === "made") {
    const once = makes => { const at = makes.indexOf(from); return makes.map((m, k) => (k === at ? to : m)); };
    if (isLand(card)) next.produces = once(card.produces);
    else next.activated = { ...card.activated, mana: once([...card.activated.mana]).join("") };
    next.text = madeInstead(from, to);
    return next;
  } else if (what === "cost") {
    const changed = ab => ({ ...ab, [costField(ab)]: ab[costField(ab)].split(",").map((part, k, all) => (k === all.findIndex(p => costParts(p).length && p.includes(symbol)) ? part.replace(symbol, to) : part)).join(",") });
    if (i === "0") next.activated = changed(card.activated);
    else next.activatedAbilities = card.activatedAbilities.map((ab, k) => (k === Number(i) - 1 ? changed(ab) : ab));
    next.text = text.replace(new RegExp(`\\{${symbol}\\}(?=[^\\n]*:)`), `{${to}}`);
    return next;
  } else next[what] = to;
  const article = /^[AEIOU]/.test(to) ? "an" : "a";
  next.text = text.replace(new RegExp(`\\b(an? )?(${from})(?=walk|home|\\b)`, "i"), (_, a, word) => (a ? `${article} ` : "") + (word[0] === word[0].toLowerCase() ? to.toLowerCase() : to));
  return next;
}
// `printedWords` is what zMove and counterSpell put back: in any other zone the card reads as printed.
const withPrintedWords = (card, was) => ({ ...card, printedWords: { ...Object.fromEntries(HACKED_FIELDS.map(field => [field, was[field]])), ...was.printedWords } });

// applyPermanentCopy: generalized Layer 1 copy helper (CR 707.2 -- copies
// printed/copiable values from CARD_DB or TOKEN_DB, never the live battlefield
// object, so counters/auras/damage on the source creature are never copied).
// Two callers, two shapes:
//   - ETB copy (enterAsCopy, Dance of Many): sourceCardIid is not yet on any
//     battlefield. Returns `copied` only; the caller builds the fresh permanent
//     with enteringCopy and pushes it themselves -- this function does not
//     guess a controller.
//   - Re-copy (Vesuvan Doppelganger's upkeep trigger): sourceCardIid IS already
//     on a battlefield. Everything printed on its old form goes and `copied` is
//     merged onto that existing object in place, so iid/controller/counters/
//     tapped/damage/attacking/blocking/summoningSick/eotBuffs/enchantments/
//     tokens/exerted are all preserved (none of those keys are printed).
// opts.ownAbilities: the triggered abilities that the copy has besides the copied ones.
// SIMPLIFICATION: a Doppelganger that copies a Doppelganger has its ability once, not twice.
// copyValues: where a permanent's copiable values differ from its card or token. A copy of it gets those
// too: the blue of a Doppelganger, or the form that a Primal Clay took as it entered.
// `targetCard` must already be a legality-validated target (isArt/isCre, etc.)
// -- that check is the caller's job, not this helper's.
function applyPermanentCopy(state, sourceCardIid, targetCard, opts = {}) {
  const { typeSuffix, colorOverride, ownAbilities = [], change } = opts;
  // Not pool-aware: copy effects still resolve against ALL_CARDS and TOKEN_DB only, per L4a's
  // engine-prompt scope. Deliberate, not an oversight.
  const staticDef = printedOf(targetCard);
  if (!staticDef) throw new Error(`applyPermanentCopy: no CARD_DB or TOKEN_DB entry for id="${targetCard.id ?? targetCard.tokenId}"`);
  const original = { ...staticDef, ...targetCard.copyValues };
  const baseType = original.type ?? '';
  const newType = typeSuffix
    ? (baseType.includes(typeSuffix) ? baseType : (baseType ? `${baseType} ${typeSuffix}` : typeSuffix))
    : baseType;
  const color = colorOverride !== undefined ? colorOverride : original.color;
  const triggeredAbilities = [...(original.triggeredAbilities ?? []).filter(a => !ownAbilities.some(own => own.id === a.id)), ...ownAbilities];
  const changed = change?.(original, targetCard) ?? {};
  const copyValues = {
    ...targetCard.copyValues,
    ...(typeSuffix && { type: newType }),
    ...(colorOverride !== undefined && { color }),
    ...(ownAbilities.length > 0 && { triggeredAbilities }),
    ...changed,
  };
  const copied = {
    ...original, color, type: newType, keywords: [...(original.keywords ?? [])], triggeredAbilities, ...changed,
    ...(Object.keys(copyValues).length > 0 && { copyValues }),
  };
  for (const who of ['p', 'o']) {
    if (state[who].bf.some(c => c.iid === sourceCardIid)) {
      return {
        copied,
        state: { ...state, [who]: { ...state[who], bf: state[who].bf.map(c => c.iid === sourceCardIid ? { ...withoutPrinted(c), ...copied } : c) } },
      };
    }
  }
  return { copied, state };
}

// The record of a card, or of a token that isn't a copy of a card.
const printedOf = c => (c.id ? getCardById(c.id) : TOKEN_DB.find(d => d.tokenId === c.tokenId));

// A permanent without anything that its card's printed text gave it. Also without what randomTraits or
// its controller chose for that card, and the words that Sleight of Mind would put back.
function withoutPrinted(card) {
  const printed = new Set([...Object.keys(printedOf(card) ?? {}), 'copyValues', 'faceId', 'chosenNumber', 'produces', 'protection', 'chosenType', 'printedWords']);
  return Object.fromEntries(Object.entries(card).filter(([key]) => !printed.has(key)));
}

// The permanent that enters the battlefield as a copy, the way RESOLVE_STACK lets a card enter.
const enteringCopy = (copied, iid, state, who) => ({
  ...copied, iid, controller: who, enterTs: state.layerClock ?? 0,
  tapped: !!copied.entersTapped || kismetTaps(state, copied, who), summoningSick: !hasKw(copied, KEYWORDS.HASTE.id), attacking: false, blocking: null,
  damage: 0, counters: { ...copied.etbCounters }, eotBuffs: [], enchantments: [], tokens: [], exerted: false,
  ...randomTraits(copied, state, who),
});

// Vesuvan Doppelganger is printed blue (verified against current Scryfall
// oracle text/mana cost, not trusted from Forge's `SetColor$ Blue` literal) --
// both the initial ETB copy and every subsequent upkeep re-copy force this
// color instead of the copied creature's own color.
const VESUVAN_DOPPELGANGER_COLOR = 'U';
const VESUVAN_RECOPY_TRIGGER_ID = 'vesuvan_doppelganger_upkeep_recopy';
// The recurring ability granted alongside every copy (ETB or re-copy) --
// stored on the permanent's own triggeredAbilities, never on the printed
// CARD_DB entry, so declining the initial ETB copy leaves a plain 0/0
// Shapeshifter with no upkeep ability (matches the printed card's "except it
// doesn't copy... and it has [ability]" wording -- the ability only exists on
// the copy, not on Vesuvan's own printed characteristics).
const VESUVAN_RECOPY_ABILITY = {
  id: VESUVAN_RECOPY_TRIGGER_ID,
  trigger: { event: 'ON_UPKEEP_START', scope: 'controller' },
  requiresTarget: true,
  effect: { type: 'vesuvanRecopy' },
};

// Changeling and Mimic become a copy of something else in each of their controller's upkeeps. See QUESTIONS.reform.
const reformAs = as => [{ id: `${as}_reform`, trigger: { event: 'ON_UPKEEP_START', scope: 'controller' }, effect: { type: 'reform', as } }];
// "It has all abilities granted by any auras attached to that creature."
function auraGifts(original, host) {
  const mods = (host.enchantments ?? []).filter(e => !e.quiet).map(e => e.mod ?? {});
  const regeneration = mods.find(m => m.regenerationAura);
  const lent = regeneration ? { ...regenerationFrom(regeneration), fromAura: undefined } : mods.map(m => m.lends ?? m.layerDef?.addAbility).find(Boolean);
  const protection = [...new Set([...(original.protection ?? []), ...mods.flatMap(m => m.protection ?? [])])];
  return {
    keywords: [...new Set([...(original.keywords ?? []), ...mods.flatMap(m => m.keywords ?? [])])], ...(protection.length > 0 && { protection }),
    ...(!original.activated && lent && { activated: lent }), // SIMPLIFICATION: not if the creature has an ability of its own.
  };
}
const asMimic = original => ({ type: `${original.type} Creature`, subtype: [original.subtype, 'Shapeshifter'].filter(Boolean).join(' '), power: 2, toughness: 4 });
const creatureTypes = c => (c.subtypeEff ?? c.subtype ?? '').split(' ').sort().join(' ');

// The cards that may enter as a copy, by their effect: what they can copy, and how the copy differs.
const COPIERS = {
  changeling: { legal: isCre, colorOverride: 'GU', ownAbilities: reformAs('changeling'), change: auraGifts },
  mimic: { legal: c => !isCre(c) && (isLand(c) || isArt(c)), colorOverride: 'U', ownAbilities: reformAs('mimic'), change: asMimic },
  clone: { legal: isCre },
  vesuvanEtbCopy: { legal: isCre, colorOverride: VESUVAN_DOPPELGANGER_COLOR, ownAbilities: [VESUVAN_RECOPY_ABILITY] },
  copyPermanentCharacteristics: { legal: isArt, typeSuffix: 'Enchantment' },
  copyEnchantment: { legal: isEnch, asIfCast: true },
  copyChaos: { legal: isChaotic, typeSuffix: 'Enchantment', asIfCast: true },
};

// `card` enters under `who` as a copy of `target`. ownCard is what it is again when it leaves. A card that
// was put onto the battlefield, instead of cast, is already there: it keeps what it got on the way.
function enterAsCopy(state, card, target, who) {
  const { copied } = applyPermanentCopy(state, card.iid, target, COPIERS[card.effect]);
  const fresh = enteringCopy(copied, card.iid, state, who);
  const here = getBF(state, card.iid);
  const copy = { ...fresh, ownCard: card, ...(here && {
    tapped: here.tapped || fresh.tapped, enterTs: here.enterTs, counters: { ...fresh.counters, ...here.counters }, enchantments: here.enchantments,
  }) };
  const ns = { ...state, [who]: { ...state[who], bf: [...state[who].bf.filter(c => c.iid !== card.iid), copy] } };
  const there = dlog(ns, `${card.name} enters as a copy of ${copied.name}.`, 'effect');
  return COPIERS[card.effect].asIfCast ? copiedEnchantment(there, copy) : enterEffect(there, copy);
}

// Copy Enchantment has become this enchantment, on the battlefield. An Aura gets something to enchant, and what
// the enchantment does as it's cast, or asks for, happens now.
const NEEDS_CREATURE = new Set(['danceOfManyCopy', 'oubliettePhaseOut', 'imprisonCreature']);
function copiedEnchantment(state, copy) {
  const isAura = Boolean(copy.subtype?.includes('Aura'));
  if (!isAura && !ONLY_WHEN_CAST.has(copy.effect)) return enterEffect(state, copy);
  if (!isAura && !NEEDS_CREATURE.has(copy.effect)) return playedAnew(state, copy, []);
  if (hostsFor(state, copy).length) return askLater(state, 'copyHost', { iid: copy.iid });
  return isAura ? dlog(zMove(state, copy.iid, copy.controller, copy.controller, 'gy'), `${copy.name} has nothing to enchant.`, 'effect') : playedAnew(state, copy, []);
}
// Its effect puts it onto the battlefield, as if it had just been cast.
function playedAnew(state, copy, targets) {
  const { skipEtbPush, ...ns } = resolveEff(withoutAuraCard(state, copy.iid), { card: copy, caster: copy.controller, targets, xVal: 0 });
  const who = copy.controller;
  const placed = skipEtbPush || getBF(ns, copy.iid) ? ns : { ...ns, [who]: { ...ns[who], bf: [...ns[who].bf, copy] } };
  return checkDeath(checkControlGrants(checkWorldRule(recomputeTypeEffects({ ...placed, skipEtbPush: false }))));
}
const ENCHANTABLE = { permanent: () => true, land: isLand, artifact: isArt, enchantment: isEnch, wall: c => isCre(c) && isWall(c) };
/** What an Aura that enters without having been cast can go on. For an enchantment that takes a creature, the creatures it can target. */
export function hostsFor(state, card) {
  if (!card.subtype?.includes('Aura')) return everyone(state).filter(c => isCre(c) && canBeTarget(c, card, state) && !(c.isToken && card.effect === 'danceOfManyCopy'));
  const what = /enchant ([^\n(]+)/i.exec(card.text ?? '')?.[1].trim().toLowerCase() ?? 'creature';
  if (what.includes('graveyard')) return [...state.p.gy, ...state.o.gy].filter(isCre);
  const fits = ENCHANTABLE[what.split(' ')[0]] ?? isCre;
  const guarded = c => isArt(c) && !isCre(c) && state[c.controller].bf.some(x => x.id === 'guardian_beast' && !x.tapped);
  return everyone(state).filter(c => c.iid !== card.iid && fits(c) && !(what.includes('you control') && c.controller !== card.controller) && !(what.includes('opponent') && c.controller === card.controller)
    && !isProtectedFromSource(c, card, state) && !c.cantBeEnchanted && !c.cantBeTargetOfAuraSpells && !c.enchantments?.some(e => e.mod?.noOtherAuras) && !guarded(c));
}

// What a creature does as it enters. For one that was cast, RESOLVE_STACK does it. This is for one that
// is on the battlefield already: a copy (CR 707.5), or a creature that came back without being cast.
// Counters, entering tapped and random traits are in enteringCopy and zMove.
const ENTER_EFFECTS = new Set(['tapAllLegends', 'hazezonTamarEtb', 'moldDemonETB', 'primalClayChoice', 'shapeshifterETB', 'payLifeToEnter', 'fellForests', 'drawOnEnter', 'solarFlare', 'chooseSize', 'guardOne', 'equip', 'aimDoll', 'enqueue', 'elricsOath']);
const ASKS_ON_ENTERING = new Set(['primalClayChoice', 'shapeshifterETB']);
function enterEffect(state, card) {
  // There is room for one question at a time.
  if (!ENTER_EFFECTS.has(card.effect) || (state.pendingChoice && ASKS_ON_ENTERING.has(card.effect))) return state;
  return resolveEff(state, { card, caster: card.controller, targets: [], xVal: 0 });
}

// Kismet: "Artifacts, creatures, and lands your opponents control enter tapped."
// Adapted from Card-Forge/forge (k/kismet.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
const kismetTaps = (state, card, who) => (isArt(card) || isCre(card) || isLand(card)) && state[who === 'p' ? 'o' : 'p'].bf.some(x => x.name === 'Kismet');

// A card that may enter as a copy came onto the battlefield without being cast, so nothing was picked for it
// yet (Animate Dead, Tawnos's Coffin). The biggest comes first, because the AI takes the first option.
function askWhatToCopy(state, card) {
  if (state.pendingChoice) return state;
  const size = c => (isCre(c) ? getPow(c, state) + getTou(c, state) : c.cmc ?? 0);
  const choices = [...state.p.bf, ...state.o.bf].filter(c => c.iid !== card.iid && COPIERS[card.effect].legal(c)).sort((a, b) => size(b) - size(a));
  if (!choices.length) return state;
  return createPendingChoice(state, {
    sourceCardId: card.iid, controller: card.controller, kind: 'enterAsCopy', prompt: `${card.name}: copy what?`,
    options: [...choices.map(c => ({ id: c.iid, label: c.name })), { id: 'NONE', label: 'Nothing' }],
  });
}

// Dance of Many's token-side "when the token leaves the battlefield,
// sacrifice Dance of Many" trigger. The token is gone by then (CR 111.7), so
// the trigger carries it along as its leaver (see emitEvent).
const DANCE_OF_MANY_TOKEN_LEAVES_ABILITY = {
  id: 'dance_of_many_token_leaves',
  trigger: { event: 'ON_PERMANENT_LEAVES_BF', scope: 'self' },
  effect: { type: 'danceOfManySacrificeSource' },
};
// Dance of Many's own "when Dance of Many leaves the battlefield, exile the
// token" trigger. Dance of Many is never a token itself, so its own
// leaves-bf event is found normally via findLeftBattlefieldCard.
const DANCE_OF_MANY_ITSELF_LEAVES_ABILITY = {
  id: 'dance_of_many_itself_leaves',
  trigger: { event: 'ON_PERMANENT_LEAVES_BF', scope: 'self' },
  effect: { type: 'danceOfManyExileToken' },
};

// Abilities in a card's activatedAbilities[] that all pay the same way. See ACTIVATE_ABILITY.
const SIDE_ABILITIES = new Set([
  "gainFirstStrikeEOT", "pumpRandomPowerEOT", "createSpawnOfAzar", "chargeBattery", "batteryMana",
  "pingPlayer", "bounceOpposingCreature", "preventDamage1Self", "addCounterSelf",
  "bounceLegend", "pumpSmallCreature", "loseLandwalks", "loseFirstStrike", "loseSwampwalk", "loseForestwalk", "grantForestwalkTarget",
  "addStorageCounter", "gainThreeLife", "regenerateBlack", "pumpOtherOrcs", "growFromExiled", "forestFromHand", "goblinFromHand",
  "wardGoblin", "creatureFromHand", "hatchFromGraveyard", "vaultOpen", "overTheEdge",
  "damage1", "damage2Any", // Ronnam Longbowman, Heavy Crossbowman, and Forbidden Knowledge
  "pumpHostBy", "forkSpell", "hardenAtACost", "recolorSelf", // Green cards of Spectral Chaos
  "hardenSelf", // Mist
  "flySelf", "regenerateSelf", "vileIncantation", // Black cards of Spectral Chaos
  "twoMana", // Goblin Foresters
  "walkOfTapped", // Keldon Walker
  // Artifacts and lands of Spectral Chaos
  "makeMana", "addOwnCounter", "loseOwnCounter", "boostSelf", "trampleSelf", "takeForm", "trainPayer", "giveUpSelf", "riseVillage", "createAnt", "growAnt",
]);
/** What a side ability says about itself, for its effect to read. */
const ABILITY_DATA = ["by", "becomes", "makes", "counts", "boost", "form"];
/** The side abilities that make mana, which don't use the stack. */
const SIDE_MANA = new Set(["batteryMana", "twoMana", "makeMana"]);
/**
 * What `makes` of an ability gives: {fixed}, one colorless mana for each counter of the kind `perCounter`, or `n` mana of the
 * colors in `of`, all of one color if `same` is set. `chosen` is what its controller asks for.
 */
export function manaMade({ makes }, card, chosen = "") {
  if (makes.fixed) return makes.fixed;
  if (makes.perCounter) return "C".repeat(card.counters?.[makes.perCounter] ?? 0);
  const asked = makes.same ? chosen.slice(0, 1).repeat(makes.n) : chosen;
  return asked.length === makes.n && [...asked].every(color => makes.of.includes(color)) ? asked : makes.of[0].repeat(makes.n);
}

/** Madness: its creature "must attack each combat if able, and cannot activate abilities with {T} as part of the activation cost." */
export const isMad = card => Boolean(card.enchantments?.some(e => e.mod?.mad));
const tapsToUse = ability => (typeof ability?.cost === "string" ? ability.cost.split(",").includes("T") : Boolean(ability?.cost?.tap));

/** When an ability can be activated, for those whose `only` names one of these. */
const TIMES = {
  yourTurn: (state, who) => state.active === who,
  notYourTurn: (state, who) => state.active !== who,
  // "Activate this ability only during your turn, and not during the declare blockers step."
  yourTurnExceptBlocks: (state, who) => state.active === who && state.phase !== PHASE.COMBAT_BLOCKERS && state.phase !== PHASE.COMBAT_AFTER_BLOCKERS,
  outsideCombat: state => !COMBAT_PHASES.includes(state.phase),
  exceptBlocks: state => state.phase !== PHASE.COMBAT_BLOCKERS && state.phase !== PHASE.COMBAT_AFTER_BLOCKERS,
  beforeAttacks: state => PHASE_SEQUENCE.indexOf(state.phase) < PHASE_SEQUENCE.indexOf(PHASE.COMBAT_ATTACKERS), // Instigator
};
export const isTimeFor = (ability, state, who) => !ability.only || TIMES[ability.only](state, who);

// The random effects of Faerie Dragon and Whimsy are the ones that the 1997 game had, as
// listed by the maintainers of its code: slightlymagic.net/forum/viewtopic.php?p=216262
// Faerie Dragon does one of these to a random creature.
const FAERIE_DRAGON_WHIMS = [
  { as: "Berserk", effect: "berserk" },
  { as: "Tawnos's Wand", effect: "unblockableTargetPowerLE2" },
  { as: "Blood Lust", effect: "bloodLust" },
  { as: "Lifelace", effect: "colorLace", laceColor: "G" },
  { as: "Purelace", effect: "colorLace", laceColor: "W" },
  { as: "Chaoslace", effect: "colorLace", laceColor: "R" },
  { as: "Deathlace", effect: "colorLace", laceColor: "B" },
  { as: "Thoughtlace", effect: "colorLace", laceColor: "U" },
  { as: "Lightning Bolt", effect: "damage3" },
  { as: "Jump", effect: "grantFlyingEOT" },
  { as: "Giant Growth", effect: "pumpCreature", mod: { power: 3, toughness: 3 } },
  { as: "Helm of Chatzuk", effect: "grantBandingEOT" },
  { as: "Hurr Jackal", effect: "cantRegenTarget" },
  { as: "Twiddle", effect: "tapTarget" },
  { as: "Pradesh Gypsies", effect: "debuffTargetPower2EOT" },
  { as: "Unsummon", effect: "bounce" },
  { as: "Rod of Ruin", effect: "damage1" },
  { as: "Sorceress Queen", effect: "setPT02" },
  { as: "Swords to Plowshares", effect: "exileCreature" },
  { as: "Orcish Catapult", effect: "minusToughnessCounter" },
];

// Whimsy's. `on` is what each can hit, at random: permanents (the test for them), "any" for a
// creature or a player, "player", or nothing. A whim with no legal target is wasted.
const WHIMS = [
  { as: "Time Elemental", effect: "bounce", on: isPerm },
  { as: "Twiddle", effect: "twiddle", on: c => isArt(c) || isCre(c) || isLand(c) },
  { as: "Aladdin's Ring", effect: "damage4Any", on: "any" },
  { as: "Ancestral Recall", effect: "draw3", on: "player" },
  { as: "Pandora's Box", effect: "pandorasBox" },
  { as: "Crumble", effect: "destroyArtifactGainCMC", lifeToController: true, on: isArt },
  { as: "Bottle of Suleiman", effect: "bottleOfSuleiman" },
  { as: "Disenchant", effect: "destroyArtOrEnch", text: "It can't be regenerated.", on: c => isArt(c) || isEnch(c) },
  { as: "Healing Salve", effect: "gainLifeXTarget", x: 3, on: "player" },
  { as: "Fissure", effect: "destroy", text: "It can't be regenerated.", on: c => isCre(c) || isLand(c) },
  { as: "Disrupting Scepter", effect: "discardOneTgt", on: "player" },
  { as: "Millstone", effect: "mill2", on: "player", by: "victim's opponent" },
  { as: "The Hive", effect: "createWaspToken", on: "player", by: "victim" },
  { as: "Nevinyrral's Disk", effect: "armageddonDisk" },
  { as: "Fog", effect: "fog" },
  { as: "Sindbad", effect: "drawRevealDiscardIfNonland", on: "player", by: "victim" },
];

/** One of Whimsy's random effects, on a random target. */
function playWhim(state, item) {
  const { as, on, by, x = 1, ...whim } = pickRandom(WHIMS);
  const { caster } = item;
  const source = { ...item.card, text: "", ...whim };
  const permanents = where => [...state.p.bf, ...state.o.bf].filter(c => where(c) && !isProtectedFromSource(c, source, state)).map(c => c.iid);
  const victim = !on ? null : pickRandom(on === "player" ? ["p", "o"] : on === "any" ? ["p", "o", ...permanents(isCre)] : permanents(on));
  if (victim === undefined) return state;
  const target = victim && getBF(state, victim);
  const ns = { ...state, whims: [...(state.whims ?? []), { as, on: target?.name ?? victim }] };
  if (whim.effect === "pandorasBox") return openPandorasBox(ns);
  if (whim.effect === "twiddle") source.effect = pickRandom(["tapTarget", "untapTarget"]);
  // The player may have to discard for several of these. One prompt asks for all of the cards.
  const owed = ns.pendingCleanupDiscard;
  if (whim.effect === "discardOneTgt" && victim === "p" && owed) {
    return { ...ns, pendingCleanupDiscard: { ...owed, count: Math.min(owed.count + 1, ns.p.hand.length) } };
  }
  const who = by === "victim" ? victim : by ? (victim === "p" ? "o" : "p") : caster;
  return resolveEff(ns, { ...item, card: source, caster: who, targets: victim ? [victim] : [], xVal: x });
}

// Pandora's Box, which Whimsy can open too: a random creature card from the players' decks, and a coin flip
// for each player. Whoever wins the flip gets a token copy of it, "as though ... just played".
function openPandorasBox(state) {
  const deck = ["p", "o"].flatMap(w => ["lib", "hand", "bf", "gy", "exile"].flatMap(zone => state[w][zone] ?? []));
  const { id } = pickRandom(deck.filter(c => c.id && !c.isToken && isCre(getCardById(c.id)))) ?? {};
  if (!id) return state;
  let ns = state;
  for (const w of ["p", "o"]) {
    if (!flipCoin()) continue;
    const copy = makeCardInstance(id, w);
    const enterTs = (ns.layerClock ?? 0) + 1;
    const token = { ...copy, isToken: true, enterTs, tapped: !!copy.entersTapped || kismetTaps(ns, copy, w), counters: { ...copy.etbCounters }, summoningSick: !hasKw(copy, KEYWORDS.HASTE.id), ...randomTraits(copy, ns, w) };
    ns = dlog({ ...ns, layerClock: enterTs, [w]: { ...ns[w], bf: [...ns[w].bf, token] } }, `Pandora's Box: ${w} gets a ${copy.name}.`, "effect");
    ns = recomputeTypeEffects(ns);
    ns = token.effect in COPIERS ? askWhatToCopy(ns, token) : enterEffect(ns, token);
    ns = processTriggerQueue(entered(ns, token.iid));
  }
  return checkLegendRule(recomputeTypeEffects(ns));
}

// --- THE CARDS THAT WERE STILL MISSING ----------------------------------------
// Their rules, text by text. resolveEff looks here for an effect that it has no case for.

const everyone = state => [...state.p.bf, ...state.o.bf];
const isOfType = (c, type) => (c.subtypeEff ?? c.subtype ?? "").split(" ").includes(type);

/** Changes one permanent, whoever controls it. */
function altered(state, iid, change) {
  const w = getBF(state, iid)?.controller;
  return w ? { ...state, [w]: { ...state[w], bf: state[w].bf.map(c => (c.iid === iid ? { ...c, ...change(c) } : c)) } } : state;
}
/** Gives a permanent an effect that lasts until end of turn, or longer with an `until`. */
const buffed = (state, iid, buff) => altered(state, iid, c => ({ eotBuffs: [...(c.eotBuffs ?? []), buff] }));
// What takes an ability away comes after everything that gives it.
const without = keywords => ({ enterTs: Number.MAX_SAFE_INTEGER, layerDef: { layer: 6, removeKeywords: keywords } });
const LANDWALKS = ["LANDWALK", "PLAINSWALK", "ISLANDWALK", "SWAMPWALK", "MOUNTAINWALK", "FORESTWALK"];

const destroyIfAble = (state, c, source) => (hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, state)
  ? dlog(state, `${c.name} is indestructible.`, "effect") : destroyPermanent(state, c, source));
/** "Empty all mana pools." Nothing of it burns. */
const emptyPools = state => ["p", "o"].reduce((s, w) => burnMana(s, w, { manaBurn: false }), state);
const gainsLife = (state, who, amount, card) => hurt(state, who, -amount, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
/** What a loss and a gain of life at the same time come to. */
const swungLife = (state, who, amount, card) => (amount > 0 ? gainsLife(state, who, amount, card) : loseLife(state, who, -amount, card.name));

/** Stream of Healing: "X is equal to the number of creatures you control as you cast this spell." For Deathshriek it's those you don't. Null if X is up to the caster. */
export const fixedXOf = (card, state, who) => (card.xIsYourCreatures ? state[who].bf.filter(isCre).length : card.xIsTheirCreatures ? state[foeOf(who)].bf.filter(isCre).length : card.xIsArtifacts ? everyone(state).filter(isArt).length : card.xIsDearest ? dearestArtifacts(state).length : null);
/** SIFT: "all artifacts that share the highest converted mana cost". */
export function dearestArtifacts(state) {
  const artifacts = everyone(state).filter(isArt);
  const most = Math.max(...artifacts.map(c => c.cmc ?? 0));
  return artifacts.filter(c => (c.cmc ?? 0) === most);
}

/** Great Flood: "creatures that don't have islandwalk, islandhome or flying" are destroyed. These have. */
export const floats = (c, state) => hasKw(c, KEYWORDS.FLYING.id, state) || hasKw(c, KEYWORDS.ISLANDWALK.id, state) || computeCharacteristics(c, state).landhomes.includes("Island");

/** Dolphin King: "Whenever another dolphin you control is tapped for mana, it provides an additional {1}." How much that is for this card. */
export const dolphinHelp = (card, state) => (isCre(card) && isOfType(card, "Dolphin")
  ? state[card.controller].bf.filter(c => c.id === "dolphin_king" && c.iid !== card.iid && !c.abilitiesLost).length : 0);

/** Whether this creature attacks or blocks now. */
export const inCombat = (state, c) => isCre(c) && (state.attackers.includes(c.iid) || blocksOf(state, c.iid).length > 0);

/** Arizona Phoenix: the size that exiling this card gives it. A power that isn't a printed number counts as 3. */
export const sizeFrom = card => (card.layerDef?.powerFn || card.variableSize ? 3 : card.power ?? 0);
/** Cremation: how much mana exiling this card makes. The same rule, for its toughness. */
export const fuelIn = card => (card.layerDef?.toughnessFn || card.variableSize ? 3 : card.toughness ?? 0);

/** The creatures that this one blocks or is blocked by. */
export const foesOf = (state, iid) => allBlocks(state)
  .flatMap(([blId, attId]) => (blId === iid ? [attId] : attId === iid ? [blId] : [])).filter(id => getBF(state, id));

/** What each of these may counter, given an item on the stack. `who` is the caster. */
export const CAN_COUNTER = {
  counterInstant: i => !i.isAbility && isInst(i.card),
  manaDrain: i => !i.isAbility,
  undo: i => !i.isAbility,
  counterAimedAtYours: (i, state, who) => !i.isAbility && (isInst(i.card) || Boolean(i.card.subtype?.includes("Aura")))
    && i.targets.some(t => getBF(state, t)?.controller === who),
  counterArtifactAbility: i => Boolean(i.isAbility && !i.trigger && isArt(i.card)),
  counterLandDestruction: (i, state, who) => !i.isAbility && state[who].bf.some(c => isLand(c) && !hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, state) && isDoomedBy(i, c)),
};
/** Equinox: would this spell destroy this land? */
const LAND_BREAKERS = {
  destroyAllLands: () => true, destroyForests: c => isLandOf(c, "Forest"), destroyIslands: c => isLandOf(c, "Island"), destroyPlains: c => isLandOf(c, "Plains"),
  volcanicEruption: c => isLandOf(c, "Mountain"), cleansing: () => true, wrathAll: isCre, destroyAllBlack: c => isCre(c) && hasColor(c, "B"),
};
const AIMED_BREAKERS = new Set(["destroyTargetLand", "destroy", "destroyBlackCreature", "destroyTapped"]);
const isDoomedBy = ({ card, targets }, land) => (card.effect in LAND_BREAKERS ? LAND_BREAKERS[card.effect](land)
  : targets?.includes(land.iid) && (AIMED_BREAKERS.has(card.effect) || (card.effect === "destroyColorOrReturnLand" && hasColor(land, card.strikes.color))));
/** The mana value of a spell on the stack, where X counts (CR 202.3e). */
const manaValueOf = ({ card, xVal }) => (card.cmc ?? 0) + (card.cost?.match(/X/gi) ?? []).length * (xVal ?? 0);

/** When a spell may be cast, for those whose text says so (`castOnly`). */
const CAST_ONLY = {
  opponentsUpkeep: (state, who) => state.active !== who && state.phase === PHASE.UPKEEP,
  attackersDeclared: state => state.phase === PHASE.COMBAT_AFTER_ATTACKERS && state.attackers.length > 0,
  beforeBlocks: state => PHASE_SEQUENCE.indexOf(state.phase) < PHASE_SEQUENCE.indexOf(PHASE.COMBAT_BLOCKERS),
  afterCombat: state => PHASE_SEQUENCE.indexOf(state.phase) > PHASE_SEQUENCE.indexOf(PHASE.COMBAT_END),
  blockersDeclared: state => state.phase === PHASE.COMBAT_AFTER_BLOCKERS && state.attackers.length > 0,
  ownAttack: (state, who) => state.active === who && CAST_ONLY.attackersDeclared(state),
  foesAttack: (state, who) => state.active !== who && CAST_ONLY.attackersDeclared(state),
};
export const castableNow = (card, state, who) => (!card.castOnly || CAST_ONLY[card.castOnly](state, who))
  && !state[who].grounded?.includes(card.iid) && !isBottled(card, state) && !waitsInLine(card, state, who)
  // Silence, a rule of some dungeons (docs/SYSTEMS.md S9.5): nobody can cast instants.
  && !(state.dungeonMod === "SILENCE" && isInst(card));

/** Which spells Nether Void and its like trigger on (`taxesSpells`). */
const TAXED_SPELLS = {
  any: () => true, enchantment: isEnch, instant: isInst,
  // Invoke Prejudice: "Whenever an opponent casts a creature spell that doesn't share a color with a creature you control ..."
  foreignCreature: (card, source, state) => isCre(card) && card.controller !== source.controller
    && !state[source.controller].bf.some(c => isCre(c) && [..."WUBRG"].some(color => hasColor(c, color) && hasColor(card, color))),
};
/** What this spell costs its controller on top, to keep it from being countered: { source, cost }. A null cost is no way out. */
export const spellTaxes = (state, spell) => everyone(state).filter(c => c.taxesSpells && TAXED_SPELLS[c.taxesSpells.on](spell.card, c, state))
  .map(source => ({ source, cost: source.taxesSpells.cost === "manaValue" ? manaValueOf(spell) : source.taxesSpells.cost ?? null }));

/**
 * What a side ability costs besides mana and tapping (`price`): something of its controller's that goes
 * from one zone to another. The activating player names it with sacIid.
 */
export const ABILITY_PRICES = {
  forest: { from: "bf", to: "gy", fits: c => isLandOf(c, "Forest") },
  swamp: { from: "bf", to: "gy", fits: c => isLandOf(c, "Swamp") },
  otherOrcOrGoblin: { from: "bf", to: "gy", fits: (c, card) => c.iid !== card.iid && isCre(c) && (isOfType(c, "Orc") || isOfType(c, "Goblin")) },
  exileCreature: { from: "bf", to: "exile", fits: isCre },
  creature: { from: "bf", to: "gy", fits: isCre }, // Vile Incantation
  livingCreature: { from: "bf", to: "gy", fits: c => isCre(c) && !hasColor(c, "B") && !isArt(c) }, // Soul Sucker
  graveyardCreature: { from: "gy", to: "exile", fits: isCre },
  cardFromHand: { from: "hand", to: "discard", fits: () => true },
  // Keldon Walker: "Tap a basic land you control". It isn't tapped for mana.
  untappedBasic: { from: "bf", to: "tapped", fits: c => isLand(c) && !c.tapped && /\bBasic\b/.test(`${c.type} ${c.subtype}`) },
  untappedCreature: { from: "bf", to: "tapped", fits: (c, card) => isCre(c) && !c.tapped && c.iid !== card.iid }, // Gymnasium
};
export const payersFor = (card, ab, state, who) => {
  const { from, fits } = ABILITY_PRICES[ab.price];
  return state[who][from].filter(c => fits(c, card));
};
/** The mana for one use of an ability that this permanent pays for. Vile Incantation: "{X}{B}{B}, sacrifice a creature with toughness X". */
export const abilityManaWith = (ab, payer, state) => (ab.xIsToughness ? `${Math.max(0, getTou(payer, state)) || ""}${ab.mana}` : ab.mana ?? "");

/**
 * Why this creature can't be declared as an attacker right now, or null. Moat, defender and what a creature's own
 * text says are in DECLARE_ATTACKER.
 */
export function attackBan(state, c) {
  const all = everyone(state);
  const own = state[c.controller].bf;
  const foe = c.controller === "p" ? "o" : "p";
  // A rule of some dungeons (docs/SYSTEMS.md S9.5). `turn` counts the turns of both players: three each.
  if (state.dungeonMod === "TWILIGHT" && state.turn <= 6) return "Eternal Twilight hides everyone for the first three turns";
  if (state.turnState.noAttacks) return "creatures can't attack this turn (Festival)";
  if (c.eotBuffs?.some(b => b.staysBack)) return "he stays back to cover the others";
  if (ruinsOver(state, c)) return "it has a ruin counter (Ruin)";
  // "Foresthome": it can't attack unless the defending player controls a Forest.
  const home = homeMissing(c, state[foe].bf, state);
  if (home) return `the defending player controls no ${homeLand(home)}`;
  // Island Sanctuary: "...you can't be attacked except by creatures with flying
  // and/or islandwalk." Checked against the DEFENDING player's protection flag.
  // Adapted from Card-Forge/forge (i/island_sanctuary.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (state[foe].islandSanctuaryProtected && !hasKw(c, KEYWORDS.FLYING.id, state) && !hasKw(c, KEYWORDS.ISLANDWALK.id, state)) return "Island Sanctuary protects the defending player";
  // Arboria: "Creatures can't attack a player unless that player cast a spell or put a nontoken permanent onto the
  // battlefield during their last turn."
  if (all.some(x => x.id === "arboria") && !state[foe].busyLastTurn) return "Arboria hides a player who did nothing on their last turn";
  if (!state.attackers.includes(c.iid) && state.attackers.length >= fightersAllowed(state)) return "no more than two creatures can attack (Caverns of Despair)";
  // "Non-Eye creatures you control can't attack."
  if (!isOfType(c, "Eye") && own.some(x => x.id === "evil_eye_of_orms_by_gore" && !x.abilitiesLost)) return "only Eyes can (Evil Eye of Orms-by-Gore)";
  // "Except for creatures named Akron Legionnaire and artifact creatures, creatures you control can't attack."
  if (c.name !== "Akron Legionnaire" && !isArt(c) && own.some(x => x.id === "akron_legionnaire" && !x.abilitiesLost)) return "the Akron Legionnaire keeps it back";
  return null;
}
/** Caverns of Despair: "No more than two creatures can attack each combat. No more than two creatures can block each combat." */
export const fightersAllowed = state => (everyone(state).some(c => c.id === "caverns_of_despair") ? 2 : Infinity);

/** Asks the next question of Cleansing: which of their lands does this player save, one at a time, for 1 life each? */
function askCleansing(state, { source, saved, waiting }) {
  const [who, ...later] = waiting;
  if (!who) {
    const doomed = everyone(state).filter(c => isLand(c) && !saved.includes(c.iid));
    return dlog(doomed.reduce((ns, c) => (hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, ns) ? ns : destroyLand(ns, c.iid)), state), `Cleansing destroys ${doomed.length} land(s).`, "effect");
  }
  const lands = state[who].bf.filter(c => isLand(c) && !saved.includes(c.iid));
  if (!lands.length || state[who].life < 1 || state.over) return askCleansing(state, { source, saved, waiting: later });
  return createPendingChoice(state, {
    kind: "cleansing", controller: who, sourceCardId: source.iid, source, saved, waiting,
    prompt: "Cleansing: pay 1 life to save which land?", options: [...lands.map(c => ({ id: c.iid, label: c.name })), { id: "DONE", label: "No more" }],
  });
}

/** Recall, one card at a time: first the discards, then as many cards back from the graveyard. */
function askRecall(state, { who, source, stage, left, picked = [] }) {
  const zone = stage === "discard" ? "hand" : "gy";
  const cards = state[who][zone].filter(c => !picked.includes(c.iid));
  const all = left >= cards.length;
  if (all || !left) {
    const chosen = [...picked, ...(all ? cards.map(c => c.iid) : [])];
    if (stage === "return") return chosen.reduce((ns, iid) => zMove(ns, iid, who, who, "hand"), dlog(state, `${source.name}: ${who} returns ${chosen.length} card(s).`, "effect"));
    const ns = chosen.reduce((s, iid) => discardCard(s, who, iid, { cause: "effect", sourceName: source.name }), state);
    // Library of Leng may be asking where those cards go. There is room for one question at a time.
    if (!ns.pendingChoice) return askRecall(ns, { who, source, stage: "return", left: chosen.length });
    const best = [...ns[who].gy].sort((a, b) => (b.cmc ?? 0) - (a.cmc ?? 0)).slice(0, chosen.length);
    return best.reduce((s, c) => zMove(s, c.iid, who, who, "hand"), ns);
  }
  return createPendingChoice(state, {
    kind: "recall", controller: who, sourceCardId: source.iid, source, who, stage, left, picked,
    prompt: `${source.name}: ${stage === "discard" ? "discard" : "take back"} which card? (${left} to go)`, options: cards.map(c => ({ id: c.iid, label: c.name })),
  });
}

/** "You may put a ... card from your hand onto the battlefield." */
function askFromHand(state, who, source, fits) {
  const cards = state[who].hand.filter(fits);
  if (!cards.length) return dlog(state, `${source.name}: there is no such card in ${who}'s hand.`, "effect");
  return createPendingChoice(state, {
    kind: "putFromHand", controller: who, sourceCardId: source.iid, source,
    prompt: `${source.name}: put which card onto the battlefield?`, options: [...cards.map(c => ({ id: c.iid, label: c.name })), { id: "NONE", label: "None" }],
  });
}

/** Remove Enchantments. `who` cast it. */
function removeEnchantments(state, who, card) {
  const foe = who === "p" ? "o" : "p";
  const hosts = [...state[who].bf, ...state[foe].bf.filter(c => isCre(c) && state.attackers.includes(c.iid))];
  const onHost = c => hosts.some(h => h.enchantments?.some(e => e.iid === c.iid) || h.iid === (c.enchantedLandIid ?? c.enchantedArtifactIid ?? c.enchantedCreatureIid));
  let ns = state;
  let returned = 0;
  let destroyed = 0;
  for (const c of everyone(state).filter(isEnch)) {
    const now = getBF(ns, c.iid);
    if (!now || !(c.controller === who || onHost(c))) continue;
    if ((c.owner ?? c.controller) === who) { ns = zMove(ns, c.iid, now.controller, now.controller, "hand"); returned++; }
    else { ns = destroyIfAble(ns, now, card); destroyed++; }
  }
  return dlog(ns, `${card.name}: ${returned} enchantment(s) return to ${who}'s hand, and ${destroyed} are destroyed.`, "effect");
}

const WALK_OF = { Plains: "PLAINSWALK", Island: "ISLANDWALK", Swamp: "SWAMPWALK", Mountain: "MOUNTAINWALK", Forest: "FORESTWALK" };
/**
 * What this spell deals to each of its different targets, in order: Grenade's `burns`, X to each of `burnsX` (Orcish
 * Flamethrower), or one of the `ways` of Plasma Balls, by the kicker that was paid. Undefined if there is no such way.
 */
export const burnsOf = (card, xVal, kicked = null) => (card.burnsX ? Array(card.burnsX).fill(xVal) : (card.ways?.find(w => (w.kick ?? null) === (kicked ?? null)) ?? card).burns);
const fizzles = (state, card) => dlog(state, `${card.name} fizzles -- no legal target.`, "effect");
/** The rest of what `card.effect` does to one creature, or nothing if it is gone. */
const toCreature = (fits, what) => (ns, use) => (use.target && isCre(use.target) && fits(use.target, ns) ? what(ns, use) : fizzles(ns, use.card));
const anyCreature = what => toCreature(() => true, what);
const foeOf = who => (who === "p" ? "o" : "p");
const isWall = c => isCre(c) && isOfType(c, "Wall");
/** The tokens of The Hill, which are named Ant. */
export const isAnt = c => isCre(c) && c.name === "Ant";
/** Whether this permanent belongs to that player, whoever controls it. */
export const ownsIt = (c, who) => (c.owner ?? c.controller) === who;
const countered = what => (ns, { card, caster, tgt, item }) => {
  const spell = findStackTarget(ns.stack, tgt, item.id);
  return spell && CAN_COUNTER[card.effect](spell, ns, caster) ? what(ns, spell, card, caster) : dlog(ns, `${card.name} fizzles -- no legal target on the stack.`, "effect");
};
const counters = countered((ns, spell, card) => dlog(counterSpell(ns, spell), `${card.name} counters ${spell.card.name}.`, "effect"));
const inGraveyard = (state, iid) => { const who = ["p", "o"].find(w => state[w].gy.some(c => c.iid === iid)); return who ? { who, card: state[who].gy.find(c => c.iid === iid) } : null; };

/** Each gets the state and { card, caster, tgt, target, xVal, item }: `target` is the permanent that `tgt` names, if it is still there. */
const MORE_EFFECTS = {
  destroyColorOrReturnLand(ns, { card, caster, target }) {
    const { color, land } = card.strikes;
    if (!target) return fizzles(ns, card);
    // An animated blue Island is both. Destroying it is worse for its controller.
    if (hasColor(target, color) && !(isLandOf(target, land) && target.controller === caster)) return destroyIfAble(ns, target, card);
    if (!isLandOf(target, land)) return fizzles(ns, card);
    return dlog(zMove(ns, target.iid, target.controller, target.controller, "hand"), `${card.name} returns ${target.name} to its owner's hand.`, "effect");
  },
  destroyAllOfType: (ns, { card }) => everyone(ns).filter(c => isOfType(c, card.destroysType))
    .reduce((s, c) => destroyIfAble(s, c, card), dlog(ns, `${card.name} destroys all ${card.destroysType}s.`, "effect")),
  exileTwoArtifacts(ns, { card, item }) {
    const exiled = item.targets.slice(0, 2).map(iid => getBF(ns, iid)).filter(c => c && isArt(c) && !isProtectedFromSource(c, card, ns));
    if (!exiled.length) return fizzles(ns, card);
    return exiled.reduce((s, c) => zMove(s, c.iid, c.controller, c.controller, "exile"), dlog(ns, `${card.name} exiles ${exiled.map(c => c.name).join(" and ")}.`, "effect"));
  },
  cleansing: (ns, { card }) => askCleansing(ns, { source: card, saved: [], waiting: [ns.active, ns.active === "p" ? "o" : "p"] }),
  hellfire(ns, { card, caster }) {
    const doomed = everyone(ns).filter(c => isCre(c) && !hasColor(c, "B"));
    const after = doomed.reduce((s, c) => destroyIfAble(s, c, card), ns);
    const died = doomed.filter(c => !getBF(after, c.iid)).length;
    return hurt(after, caster, died + 3, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  },
  fireAndBrimstone(ns, { card, caster, tgt }) {
    if (tgt !== ns.active || !ns.turnState.attackedThisCombat?.length) return fizzles(ns, card);
    const meta = { sourceIid: card.iid, sourceType: inferSourceType(card) };
    return hurt(hurt(ns, tgt, 4, card.name, meta), caster, 4, card.name, meta);
  },
  removeEnchantments: (ns, { card, caster }) => removeEnchantments(ns, caster, card),
  recallCards: (ns, { card, caster, xVal }) => askRecall(ns, { who: caster, source: card, stage: "discard", left: xVal }),

  counterInstant: counters,
  counterAimedAtYours: counters,
  counterArtifactAbility: countered((ns, ability, card) => dlog({ ...ns, stack: ns.stack.filter(i => i.id !== ability.id) }, `${card.name} counters the ability of ${ability.card.name}.`, "effect")),
  manaDrain: countered((ns, spell, card, caster) => {
    const after = counterSpell(ns, spell);
    const drainedMana = [...(ns[caster].drainedMana ?? []), { source: card, amount: manaValueOf(spell) }];
    return dlog({ ...after, [caster]: { ...after[caster], drainedMana } }, `${card.name} counters ${spell.card.name}.`, "effect");
  }),

  recolorTargets(ns, { card, item }) {
    const painted = item.targets.map(iid => getBF(ns, iid)).filter(c => c && isCre(c) && !isProtectedFromSource(c, card, ns));
    if (!painted.length) return fizzles(ns, card);
    const buff = { enterTs: (ns.layerClock ?? 0) + 1, layerDef: { layer: 5, setColor: card.becomes } };
    const after = painted.reduce((s, c) => buffed(s, c.iid, buff), { ...ns, layerClock: buff.enterTs });
    return dlog(recomputeTypeEffects(after), `${painted.map(c => c.name).join(" and ")} become ${COLOR_WORDS[card.becomes]} until end of turn.`, "effect");
  },
  noAttacksThisTurn: (ns, { card }) => dlog({ ...ns, turnState: { ...ns.turnState, noAttacks: true } }, `${card.name}: creatures can't attack this turn.`, "effect"),
  unblockableTarget: anyCreature((ns, { card, target }) => dlog(buffed(ns, target.iid, { unblockable: true }), `${card.name}: ${target.name} can't be blocked this turn.`, "effect")),
  disharmony: toCreature((c, ns) => ns.attackers.includes(c.iid), (ns, { card, caster, target }) => {
    const calmed = altered({ ...ns, attackers: ns.attackers.filter(id => id !== target.iid) }, target.iid, () => ({ tapped: false, attacking: false, bandId: null }));
    return dlog(changeControl(calmed, target.iid, caster, { condition: UNTIL_END_OF_TURN }), `${card.name}: ${caster} takes ${target.name} out of the attack until end of turn.`, "effect");
  }),
  rapidFire: anyCreature((ns, { card, target }) => {
    const rampages = hasKw(target, KEYWORDS.RAMPAGE.id, ns);
    return dlog(buffed(ns, target.iid, { keywords: [KEYWORDS.FIRST_STRIKE.id, ...(rampages ? [] : [KEYWORDS.RAMPAGE.id])], ...(!rampages && { rampageBonus: 2 }) }),
      `${target.name} gains first strike${rampages ? "" : " and rampage 2"} until end of turn (${card.name}).`, "effect");
  }),
  switchPT: anyCreature((ns, { card, target }) => checkDeath(dlog(buffed(ns, target.iid, { layerDef: { layer: "7d" } }), `${card.name} switches ${target.name}'s power and toughness.`, "effect"))),
  grantIslandwalkX(ns, { card, item }) {
    const parted = item.targets.map(iid => getBF(ns, iid)).filter(c => c && isCre(c) && !isProtectedFromSource(c, card, ns));
    if (!parted.length) return fizzles(ns, card);
    return dlog(parted.reduce((s, c) => buffed(s, c.iid, { keywords: [KEYWORDS.ISLANDWALK.id] }), ns), `${parted.map(c => c.name).join(" and ")} gain islandwalk until end of turn.`, "effect");
  },
  // Arena of the Ancients, as it enters.
  tapAllLegends: (ns, { card }) => everyone(ns).filter(c => isCre(c) && isLegendary(c) && !c.tapped)
    .reduce((s, c) => tapPermanent(s, c.controller, c.iid), dlog(ns, `${card.name} taps all legendary creatures.`, "effect")),

  // -- Abilities --
  bounceLegend: toCreature(isLegendary, (ns, { card, target }) => dlog(zMove(ns, target.iid, target.controller, target.controller, "hand"), `${card.name} returns ${target.name} to its owner's hand.`, "effect")),
  pumpSmallCreature: toCreature((c, ns) => getPow(c, ns) === 1 && getTou(c, ns) === 1, (ns, { card, target }) => dlog(buffed(ns, target.iid, { power: 1, toughness: 2 }), `${target.name} gets +1/+2 until end of turn (${card.name}).`, "effect")),
  loseLandwalks: anyCreature((ns, { card, target }) => dlog(buffed(ns, target.iid, { ...without(LANDWALKS), noLandwalk: true }), `${target.name} loses all landwalk abilities (${card.name}).`, "effect")),
  loseFirstStrike: anyCreature((ns, { card, target }) => dlog(buffed(ns, target.iid, without([KEYWORDS.FIRST_STRIKE.id])), `${target.name} loses first strike (${card.name}).`, "effect")),
  loseSwampwalk: anyCreature((ns, { card, target }) => dlog(buffed(ns, target.iid, without([KEYWORDS.SWAMPWALK.id])), `${target.name} loses swampwalk (${card.name}).`, "effect")),
  loseForestwalk: anyCreature((ns, { card, target }) => dlog(buffed(ns, target.iid, without([KEYWORDS.FORESTWALK.id])), `${target.name} loses forestwalk (${card.name}).`, "effect")),
  grantForestwalkTarget: anyCreature((ns, { target }) => dlog(buffed(ns, target.iid, { keywords: [KEYWORDS.FORESTWALK.id] }), `${target.name} gains forestwalk until end of turn.`, "effect")),
  slipPastWalls: anyCreature((ns, { card, target }) => dlog(buffed(ns, target.iid, { slipsPastWalls: true }), `${card.name}: Walls can't block ${target.name} this turn.`, "effect")),
  wardGoblin: toCreature(c => isOfType(c, "Goblin"), (ns, { target }) => dlog(buffed(ns, target.iid, { layerDef: { layer: 6, addProtection: ["white"] } }), `${target.name} gains protection from white until end of turn.`, "effect")),
  // The Acolytes of Spectral Chaos
  grantProtection: anyCreature((ns, { card, target }) => dlog(buffed(ns, target.iid, { layerDef: { layer: 6, addProtection: [card.activated.protection] } }), `${target.name} gains protection from ${card.activated.protection} until end of turn.`, "effect")),
  grantBandingBlue: toCreature(c => hasColor(c, "U"), (ns, { target }) => dlog(buffed(ns, target.iid, { keywords: [KEYWORDS.BANDING.id] }), `${target.name} gains banding until end of turn.`, "effect")),
  regenerateBlack: toCreature(c => hasColor(c, "B"), (ns, { card, target }) => dlog(altered(ns, target.iid, () => ({ regenerating: true })), `${card.name} will regenerate ${target.name}.`, "effect")),
  addStorageCounter: (ns, { card }) => dlog(addCounters(ns, card.iid, "STORAGE", 1), `${card.name} gets a storage counter.`, "effect"),
  addHatchlingCounter: (ns, { card }) => dlog(addCounters(ns, card.iid, "HATCHLING", 1), `${card.name} gets a hatchling counter.`, "effect"),
  gainThreeLife: (ns, { card, caster }) => gainsLife(ns, caster, 3, card),
  pumpOtherOrcs: (ns, { card }) => everyone(ns).filter(c => isCre(c) && isOfType(c, "Orc") && c.iid !== card.iid)
    .reduce((s, c) => buffed(s, c.iid, { power: 1, toughness: 1 }), dlog(ns, `${card.name}: other Orcs get +1/+1 until end of turn.`, "effect")),
  growFromExiled(ns, { card, item }) {
    const n = item.sacrificedCard?.cmc ?? 0;
    return dlog(addCounters(ns, card.iid, "P0P1", n), `${card.name} gets ${n} +0/+1 counter(s).`, "effect");
  },
  armorCounters: anyCreature((ns, { card, target }) => dlog(addCounters(ns, target.iid, "P0P1", target.cmc ?? 0), `${card.name} puts ${target.cmc ?? 0} +0/+1 counter(s) on ${target.name}.`, "effect")),
  forestFromHand(ns, { card, caster }) {
    const forest = ns[caster].hand.find(c => isLandOf(c, "Forest") && c.subtype.includes("Basic"));
    return forest ? zMove(dlog(ns, `${card.name}: ${caster} puts a Forest onto the battlefield.`, "effect"), forest.iid, caster, caster, "bf") : ns;
  },
  goblinFromHand: (ns, { card, caster }) => askFromHand(ns, caster, card, c => isPerm(c) && isOfType(c, "Goblin")),
  creatureFromHand: (ns, { card, caster }) => askFromHand(ns, caster, card, isCre),
  hatchFromGraveyard(ns, { card, caster, tgt }) {
    const found = ns[caster].gy.find(c => c.iid === tgt && isCre(c));
    return found ? zMove(dlog(ns, `${card.name} hatches ${found.name}.`, "effect"), found.iid, caster, caster, "bf") : fizzles(ns, card);
  },
  exileGraveyard(ns, { card, tgt }) {
    if (tgt !== "p" && tgt !== "o") return fizzles(ns, card);
    return ns[tgt].gy.reduce((s, c) => zMove(s, c.iid, tgt, tgt, "exile"), dlog(ns, `${card.name} exiles ${tgt}'s graveyard.`, "effect"));
  },
  robGrave(ns, { card, caster, tgt }) {
    const found = inGraveyard(ns, tgt);
    if (!found || !isArt(found.card)) return fizzles(ns, card);
    return gainsLife(zMove(dlog(ns, `${card.name} exiles ${found.card.name}.`, "effect"), tgt, found.who, found.who, "exile"), caster, 2, card);
  },
  eatTheDead(ns, { card, tgt }) {
    const found = inGraveyard(ns, tgt);
    if (!found || !isCre(found.card)) return fizzles(ns, card);
    if (!getBF(ns, card.iid)?.tapped) return dlog(ns, `${card.name} isn't tapped, so nothing happens.`, "effect");
    return altered(zMove(dlog(ns, `${card.name} eats ${found.card.name} and untaps.`, "effect"), tgt, found.who, found.who, "exile"), card.iid, () => ({ tapped: false }));
  },
  returnEnchantmentFromGYToHand(ns, { card, caster, tgt }) {
    const found = ns[caster].gy.find(c => c.iid === tgt && isEnch(c));
    return found ? zMove(dlog(ns, `${card.name} returns ${found.name} to ${caster}'s hand.`, "effect"), tgt, caster, caster, "hand") : fizzles(ns, card);
  },
  stealLegend: toCreature(isLegendary, (ns, { card, caster, target }) => dlog(
    changeControl(ns, target.iid, caster, { grantorIid: card.iid, condition: "whileGrantorControlledAndTapped" }), `${card.name} takes control of ${target.name}.`, "effect")),
  // SIMPLIFICATION: the opponent picks as this resolves, not as it is activated.
  preach(ns, { card, caster }) {
    const foe = caster === "p" ? "o" : "p";
    const flock = ns[foe].bf.filter(c => isCre(c) && !isProtectedFromSource(c, card, ns));
    if (!flock.length || !getBF(ns, card.iid)?.tapped) return fizzles(ns, card);
    return createPendingChoice(ns, {
      kind: "preacher", controller: foe, sourceCardId: card.iid, source: card, taker: caster,
      prompt: `${card.name}: which of your creatures follows it?`, options: flock.map(c => ({ id: c.iid, label: c.name })),
    });
  },
  matchFoe: toCreature(() => true, (ns, { card, target }) => {
    if (!foesOf(ns, card.iid).includes(target.iid)) return fizzles(ns, card);
    const toughness = 1 + getPow(target, ns);
    const buff = { sentinel: true, until: "gone", enterTs: (ns.layerClock ?? 0) + 1, layerDef: { layer: "7b", setToughness: toughness } };
    const after = altered({ ...ns, layerClock: buff.enterTs }, card.iid, c => ({ eotBuffs: [...(c.eotBuffs ?? []).filter(b => !b.sentinel), buff] }));
    return checkDeath(dlog(after, `${card.name}'s base toughness is now ${toughness}.`, "effect"));
  }),
  eelShock: (ns, { card, caster }) => hurt(dlog(buffed(ns, card.iid, { power: 2 }), `${card.name} gets +2/+0 until end of turn.`, "effect"), caster, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) }),
  werewolfClaw: anyCreature((ns, { card, target }) => {
    const self = getBF(ns, card.iid);
    if (!foesOf(ns, card.iid).includes(target.iid)) return fizzles(ns, card);
    if (!self || getPow(self, ns) < 1) return dlog(ns, `${card.name} has no power left.`, "effect");
    return checkDeath(dlog(addCounters(buffed(ns, card.iid, { power: -1 }), target.iid, "M0M1", 1), `${card.name} gets -1/-0, and ${target.name} a -0/-1 counter.`, "effect"));
  }),
  takeDamageInstead: toCreature((c, ns) => ns.attackers.includes(c.iid), (ns, { card, caster, target }) => dlog(
    { ...ns, turnState: { ...ns.turnState, damageTakers: [...(ns.turnState.damageTakers ?? []), { who: caster, sourceIid: target.iid, takerIid: card.iid }] } },
    `${card.name} will take the damage of ${target.name} for ${caster} this turn.`, "effect")),
  bleachPlains: (ns, { card, target }) => (target && isLandOf(target, "Plains")
    ? dlog(altered(ns, target.iid, () => ({ bleached: true })), `${card.name}: ${target.name} makes colorless mana instead of white from now on.`, "effect") : fizzles(ns, card)),

  // -- The second batch --
  recolorHost: (ns, { card, caster, item }) => (getBF(ns, item.hostIid) ? askLater(ns, 'dreamCoat', { source: card, who: caster, iid: item.hostIid, colors: "" }) : ns),
  forbidRegeneration: (ns, { card }) => dlog(altered(ns, card.iid, () => ({ cantRegenerateThisTurn: true })), `${card.name} can't be regenerated this turn.`, "effect"),
  // SIMPLIFICATION: the Wall isn't chosen. Any Wall that blocked the creature this turn will do.
  glyphOfDelusion: toCreature((c, ns) => blockedByWall(ns, c.iid), (ns, { card, target }) => {
    const n = getPow(target, ns);
    return dlog(addCounters(ns, target.iid, "GLYPH", n), `${card.name} puts ${n} glyph counter(s) on ${target.name}.`, "effect");
  }),
  glyphOfDoom: toCreature(isWall, (ns, { card, caster, target }) => dlog(
    { ...ns, turnState: { ...ns.turnState, glyphsOfDoom: [...(ns.turnState.glyphsOfDoom ?? []), { iid: target.iid, who: caster, card }] } },
    `${card.name}: what ${target.name} blocks this turn is doomed.`, "effect")),
  glyphOfLife: toCreature(isWall, (ns, { card, caster, target }) => dlog(
    { ...ns, turnState: { ...ns.turnState, glyphsOfLife: [...(ns.turnState.glyphsOfLife ?? []), { iid: target.iid, who: caster, card }] } },
    `${card.name}: ${caster} gains life from the attacks on ${target.name}.`, "effect")),
  glyphOfReincarnation: toCreature(isWall, (ns, { card, caster, target }) => {
    const owners = Object.fromEntries((ns.turnState.fights ?? []).filter(f => f.blId === target.iid && getBF(ns, f.attId)).map(f => [f.attId, f.attOwner]));
    const after = Object.keys(owners).reduce((s, iid) => destroyIfAble(s, getBF(s, iid), card), ns);
    const died = Object.keys(owners).filter(iid => !getBF(after, iid));
    return died.reduce((s, iid) => askLater(s, 'reincarnate', { source: card, who: caster, owner: owners[iid] }), after);
  }),
  runesword: toCreature((c, ns) => ns.attackers.includes(c.iid), (ns, { card, target }) => dlog(
    buffed(ns, target.iid, { power: 2, runeswordIid: card.iid }), `${target.name} wields the ${card.name}: +2/+0 until end of turn.`, "effect")),

  hallowsEve: (ns, { card }) => dlog(ns, `${card.name} is exiled with two scream counters on it.`, "effect"), // See `scream`.
  // SIMPLIFICATION: neither the player nor the sorcery is chosen. The opponent's worst one counts.
  backdraft(ns, { card, caster }) {
    const cast = ns.turnState.sorceries ?? [];
    const theirs = cast.filter(x => x.who !== caster);
    const [worst] = [...(theirs.length ? theirs : cast)].sort((a, b) => b.damage - a.damage);
    const amount = Math.floor((worst?.damage ?? 0) / 2);
    return amount ? burn(ns, card, worst.who, amount) : dlog(ns, `${card.name}: no sorcery has dealt damage this turn.`, "effect");
  },
  // The last white cards of Spectral Chaos
  // Cleric of Sameze: "+0/+1 until end of turn and '{W}: +0/+1 until end of turn.'"
  hardenGreen: toCreature(c => hasColor(c, "G"), (ns, { target }) => dlog(recomputeTypeEffects(buffed(buffed(ns, target.iid, { power: 0, toughness: 1 }), target.iid,
    { layerDef: { layer: 6, addAbility: { cost: "W", effect: "hardenSelf", description: "{W}: +0/+1 until end of turn" } } })), `${target.name} gets +0/+1 and can harden for {W} until end of turn.`, "effect")),
  hardenSelf: (ns, { card }) => (getBF(ns, card.iid) ? dlog(buffed(ns, card.iid, { power: 0, toughness: 1 }), `${card.name} gets +0/+1 until end of turn.`, "effect") : ns),
  // Stream of Healing
  hardenAll: (ns, { card }) => dlog(everyone(ns).filter(isCre).reduce((s, c) => buffed(s, c.iid, { power: 0, toughness: card.hardens }), ns), `All creatures get +0/+${card.hardens} until end of turn.`, "effect"),
  // Medical Training
  preventDamageX(ns, { card, tgt, target, xVal }) {
    if (!target && !["p", "o"].includes(tgt)) return fizzles(ns, card);
    const shielded = target ? altered(ns, target.iid, c => ({ damageShield: (c.damageShield || 0) + xVal })) : { ...ns, [tgt]: { ...ns[tgt], damageShield: (ns[tgt].damageShield || 0) + xVal } };
    return dlog(shielded, `${card.name}: the next ${xVal} damage to ${target?.name ?? tgt} is prevented.`, "effect");
  },
  // Hyperion. What the two have now changes hands, so whatever comes later counts on top of it.
  swapPowers(ns, { card, item }) {
    const [a, b] = item.targets.map(id => getBF(ns, id));
    if (![a, b].every(c => c && inCombat(ns, c) && canBeTarget(c, card, ns))) return fizzles(ns, card);
    const more = getPow(b, ns) - getPow(a, ns);
    return dlog(buffed(buffed(ns, a.iid, { power: more, toughness: 0 }), b.iid, { power: -more, toughness: 0 }), `${a.name} and ${b.name} switch their powers.`, "effect");
  },
  reflectDamage: (ns, { card, caster }) => resolveDamageShieldChoice(ns, { ...card, damageShieldMode: 'reflect' }, caster, null),
  // -- Blue cards of Spectral Chaos --
  damage2Flying: toCreature((c, ns) => hasKw(c, KEYWORDS.FLYING.id, ns), (ns, { card, target }) => hurtCreatures(ns, [target], 2, card)),
  twiddleLandOrArtifact(ns, { card, target }) {
    if (!target || !(isLand(target) || isArt(target))) return fizzles(ns, card);
    const after = dlog(ns, `${card.name} ${target.tapped ? "untaps" : "taps"} ${target.name}.`, "effect");
    return target.tapped ? checkControlGrants(altered(after, target.iid, () => ({ tapped: false }))) : tapPermanent(after, target.controller, target.iid);
  },
  grantFlyingWhite: toCreature(c => hasColor(c, "W"), (ns, { target }) => dlog(buffed(ns, target.iid, { keywords: [KEYWORDS.FLYING.id] }), `${target.name} gains flying until end of turn.`, "effect")),
  grantForestwalkBlack: toCreature((c, ns) => hasColor(c, "B") && getPow(c, ns) <= 3, (ns, { target }) => dlog(buffed(ns, target.iid, { keywords: [KEYWORDS.FORESTWALK.id] }), `${target.name} gains forestwalk until end of turn.`, "effect")),
  drawOnEnter: (ns, { card, caster }) => drawD(dlog(ns, `${card.name}: ${caster} draws a card.`, "draw"), caster),
  // -- Multicolor cards of Spectral Chaos --
  // Solar Flare: "you draw eleven cards and each opponent draws ten cards."
  solarFlare(ns, { card, caster }) {
    const after = dlog(ns, `${card.name}: ${caster} draws eleven cards, and ${foeOf(caster)} ten.`, "draw");
    return drawD(drawD(after, caster, 11), foeOf(caster), 10);
  },
  // Natural Defenses: "Target creature gets +1/+X until end of turn, where X is its toughness."
  naturalDefenses: anyCreature((ns, { card, target }) => {
    const toughness = Math.max(0, getTou(target, ns));
    return dlog(buffed(ns, target.iid, { power: 1, toughness }), `${card.name}: ${target.name} gets +1/+${toughness} until end of turn.`, "effect");
  }),
  // Gybe's Psychic Crush and Grim Reaper, whose text keeps it from regenerating. See destroyPermanent.
  destroyCreature: anyCreature((ns, { card, target }) => destroyIfAble(ns, target, card)),
  rampageAttackers: (ns, { card }) => dlog(everyone(ns).filter(c => c.attacking).reduce((s, c) => buffed(s, c.iid, { power: 1, toughness: 0, keywords: [KEYWORDS.TRAMPLE.id] }), ns),
    `${card.name}: attacking creatures get +1/+0 and trample until end of turn.`, "effect"),
  // The Antimanas: `manaFor` says which color each of the caster's tapped lands of a type gives.
  antimana(ns, { card, caster }) {
    const mana = { ...ns[caster].mana };
    for (const [type, color] of Object.entries(card.manaFor)) mana[color] = (mana[color] || 0) + ns[caster].bf.filter(c => c.tapped && isLandOf(c, type)).length;
    return dlog({ ...ns, [caster]: { ...ns[caster], mana } }, `${card.name} adds mana.`, "mana");
  },
  // Hyperactivity: "Untap enchanted creature, and Hyperactivity deals 1 damage to it."
  untapHostHurt(ns, { card, item }) {
    const host = everyone(ns).find(c => c.enchantments?.some(e => e.iid === card.iid)) ?? getBF(ns, item.hostIid);
    if (!host) return dlog(ns, `${card.name} has no creature to affect.`, "effect");
    const untapped = checkControlGrants(altered(dlog(ns, `${host.name} untaps.`, "effect"), host.iid, () => ({ tapped: false })));
    return hurtCreature(untapped, host.iid, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card), sourceCard: card });
  },
  lifegeyser: (ns, { card }) => ["p", "o"].reduce((s, w) => gainsLife(s, w, 100, card), ns),
  // Total Recall. The spell itself is still on its way, so it stays in the graveyard.
  totalRecall: (ns, { card }) => ["p", "o"].reduce((s, w) => s[w].gy.reduce((t, c) => zMove(t, c.iid, w, w, "hand"), s), dlog(ns, `${card.name}: everybody takes their graveyard back to their hand.`, "effect")),
  // Hellfire & Damnation
  destroyEverything: (ns, { card }) => emptyPools(everyone(ns).reduce((s, c) => (!getBF(s, c.iid) ? s : isLand(c) ? destroyLand(s, c.iid) : destroyIfAble(s, c, card)),
    dlog(ns, `${card.name} destroys everything.`, "effect"))),
  // Temporal Loop. Auras go first, or they would die with what they are on. That can change who controls the rest.
  returnEverything(ns, { card }) {
    const isAura = c => isEnch(c) && Boolean(c.subtype?.includes("Aura"));
    return emptyPools(everyone(ns).sort((a, b) => isAura(b) - isAura(a)).reduce((s, { iid }) => {
      const c = getBF(s, iid);
      return c ? zMove(s, iid, c.controller, c.controller, "hand") : s;
    }, dlog(ns, `${card.name} returns everything to its owner's hand.`, "effect")));
  },
  // Resonance: "Destroy all non-token, non-land permanents with converted mana cost X."
  resonance: (ns, { card, xVal }) => everyone(ns).filter(c => !c.isToken && !isLand(c) && (c.cmc ?? 0) === xVal).reduce((s, c) => (getBF(s, c.iid) ? destroyIfAble(s, c, card) : s),
    dlog(ns, `${card.name} destroys whatever costs ${xVal}.`, "effect")),
  psychicRipple: (ns, { card, tgt }) => (["p", "o"].includes(tgt) ? burn(ns, card, tgt, 2 + ns[tgt].bf.filter(isEnch).length) : fizzles(ns, card)),
  // Daydream: "Each player adds {W} for each tapped creature they control."
  daydream: (ns, { card }) => ["p", "o"].reduce((s, w) => {
    const n = s[w].bf.filter(c => isCre(c) && c.tapped).length;
    return n ? dlog({ ...s, [w]: { ...s[w], mana: { ...s[w].mana, W: (s[w].mana.W || 0) + n } } }, `${card.name}: ${w} gets +${n}W.`, "mana") : s;
  }, ns),
  sayersInfluence: (ns, { card, caster, tgt }) => (["p", "o"].includes(tgt) ? askLater(ns, 'sayers', { source: card, who: caster, owner: tgt }) : fizzles(ns, card)),
  greatFlood(ns, { card }) {
    const after = everyone(ns).filter(c => isCre(c) && !floats(c, ns)).reduce((s, c) => destroyIfAble(s, c, card), ns);
    return dlog(["p", "o"].reduce((s, w) => ({ ...s, [w]: { ...s[w], deepWater: true } }), after), `${card.name}: all lands make blue mana this turn.`, "effect");
  },
  massUnsummon: (ns, { card }) => everyone(ns).filter(isCre).reduce((s, c) => (getBF(s, c.iid) ? zMove(s, c.iid, c.controller, c.controller, "hand") : s),
    dlog(ns, `${card.name} returns all creatures to their owners' hands.`, "effect")),
  massTwiddle(ns, { card }) {
    const all = everyone(ns);
    const untapped = all.filter(c => c.tapped).reduce((s, c) => altered(s, c.iid, () => ({ tapped: false })), dlog(ns, `${card.name}: everything tapped untaps, and everything untapped taps.`, "effect"));
    return checkControlGrants(all.filter(c => !c.tapped).reduce((s, c) => (getBF(s, c.iid) ? tapPermanent(s, getBF(s, c.iid).controller, c.iid) : s), untapped));
  },
  // A card with two sides turns over. It is the same permanent, and keeps everything that happened to it. zMove turns it
  // back when it leaves. CR 701.27: only the card itself can do that, or a token, but not another card that is a copy of it.
  transform(ns, { card }) {
    const self = getBF(ns, card.iid);
    if (!self?.back || self.ownCard) return dlog(ns, `${card.name} has no other side.`, "effect");
    const form = { ...self.back, back: undefined };
    const turned = { ...withoutPrinted(self), ...printedOf(self), ...form, copyValues: form };
    return dlog({ ...ns, [self.controller]: { ...ns[self.controller], bf: ns[self.controller].bf.map(c => (c.iid === self.iid ? turned : c)) } }, `${self.name} becomes ${turned.name}.`, "effect");
  },
  // -- Black cards of Spectral Chaos --
  cremation(ns, { card, caster, item }) {
    const n = item.additionalCostPaid ? fuelIn(item.additionalCostPaid.card) : 0;
    return n > 0 ? dlog({ ...ns, [caster]: { ...ns[caster], mana: { ...ns[caster].mana, U: (ns[caster].mana.U || 0) + n } } }, `${card.name}: ${caster} gets +${n}U.`, "mana") : ns;
  },
  handOfAnubis: anyCreature((ns, { card, target }) => dlog(buffed(ns, target.iid, { anubis: true }), `${card.name} waits for ${target.name} to die this turn.`, "effect")),
  grantTrampleBlue: toCreature(c => hasColor(c, "U"), (ns, { target }) => dlog(buffed(ns, target.iid, { keywords: [KEYWORDS.TRAMPLE.id] }), `${target.name} gains trample until end of turn.`, "effect")),
  grantPlainswalkRed: toCreature((c, ns) => hasColor(c, "R") && getPow(c, ns) <= 3, (ns, { target }) => dlog(buffed(ns, target.iid, { keywords: [KEYWORDS.PLAINSWALK.id] }), `${target.name} gains plainswalk until end of turn.`, "effect")),
  // Rous Eel: "Put a +1/-1 counter on Rous Eel."
  eelCounter: (ns, { card }) => (getBF(ns, card.iid) ? checkDeath(dlog(addCounters(ns, card.iid, "P1M1", 1), `${card.name} gets a +1/-1 counter.`, "effect")) : ns),
  pumpAllBlack: (ns, { card }) => dlog(everyone(ns).filter(c => isCre(c) && hasColor(c, "B")).reduce((s, c) => buffed(s, c.iid, { power: 2, toughness: 2 }), ns), "All black creatures get +2/+2 until end of turn.", "effect"),
  flySelf: (ns, { card }) => (getBF(ns, card.iid) ? dlog(buffed(ns, card.iid, { keywords: [KEYWORDS.FLYING.id] }), `${card.name} gains flying until end of turn.`, "effect") : ns),
  // Martyr: "The next time a source of your choice would deal damage this turn to a creature you control, that damage is dealt to Martyr instead."
  takeTheBlow: (ns, { card, caster, target }) => (target && isCre(target) && target.controller === caster && target.iid !== card.iid && getBF(ns, card.iid)
    ? resolveDamageShieldChoice(ns, card, caster, target, card.iid) : fizzles(ns, card)),
  // Wall of Death. See spiteOf.
  spite(ns, { card, tgt, target }) {
    if (!getBF(ns, card.iid) || spiteOf(ns, card.iid) || tgt === card.iid || !(["p", "o"].includes(tgt) || (target && isCre(target)))) return fizzles(ns, card);
    const shields = ns.turnState.creatureDamageShields ?? {};
    const entry = { mode: 'spite', target: tgt, shieldSourceIid: card.iid, shieldSourceName: card.name };
    return dlog({ ...ns, turnState: { ...ns.turnState, creatureDamageShields: { ...shields, [card.iid]: [...(shields[card.iid] ?? []), entry] } } },
      `${card.name} waits for damage, to pass 1 on to ${target?.name ?? tgt}.`, "effect");
  },
  avenge: (ns, { card, tgt }) => (hasKilled(ns, tgt) ? burn(ns, card, tgt, 2) : fizzles(ns, card)),
  ophionMark: anyCreature((ns, { card, target }) => dlog(altered(ns, target.iid, () => ({ ophionMark: true })), `${card.name} marks ${target.name}. A Zombie takes its place when it would die.`, "effect")),
  // -- Artifacts and lands of Spectral Chaos --
  // Shylock's Mazer, Mana Magnet, Scroll of Papyrus and the flood of Orcish Canal.
  makeMana(ns, { card, caster, item }) {
    const made = manaMade(card, card, item.chosenColor);
    const mana = { ...ns[caster].mana };
    for (const color of made) mana[color] = (mana[color] || 0) + 1;
    const after = dlog({ ...ns, [caster]: { ...ns[caster], mana } }, `${card.name}: ${caster} gets +${made}.`, "mana");
    return card.makes.charges && getBF(after, card.iid) ? addCounters(after, card.iid, "CHARGE", card.makes.charges) : after;
  },
  addOwnCounter: (ns, { card }) => (getBF(ns, card.iid) ? dlog(addCounters(ns, card.iid, card.counts, 1), `${card.name} gets a ${card.counts.toLowerCase()} counter.`, "effect") : ns),
  loseOwnCounter: (ns, { card }) => (getBF(ns, card.iid)?.counters?.[card.counts] > 0 ? dlog(addCounters(ns, card.iid, card.counts, -1), `${card.name} loses a ${card.counts.toLowerCase()} counter.`, "effect") : ns),
  boostSelf(ns, { card }) {
    const { power = 0, toughness = 0 } = card.boost;
    return getBF(ns, card.iid) ? dlog(buffed(ns, card.iid, { power, toughness }), `${card.name} gets +${power}/+${toughness} until end of turn.`, "effect") : ns;
  },
  trampleSelf: (ns, { card }) => (getBF(ns, card.iid) ? dlog(buffed(ns, card.iid, { keywords: [KEYWORDS.TRAMPLE.id] }), `${card.name} gains trample until end of turn.`, "effect") : ns),
  // Sequential: "{U}: Sequential is a flying 2/3 creature." It stays one until it takes another form.
  takeForm(ns, { card }) {
    if (!getBF(ns, card.iid)) return ns;
    const { power, toughness, flies } = card.form;
    const enterTs = (ns.layerClock ?? 0) + 1;
    const forms = [{ layer: "7b", setPower: power, setToughness: toughness }, { layer: 6, [flies ? "addKeywords" : "removeKeywords"]: [KEYWORDS.FLYING.id] }]
      .map(layerDef => ({ until: "gone", form: true, enterTs, layerDef }));
    const changed = altered({ ...ns, layerClock: enterTs }, card.iid, c => ({ eotBuffs: [...(c.eotBuffs ?? []).filter(b => !b.form), ...forms] }));
    return checkDeath(dlog(changed, `${card.name} is a ${flies ? "flying " : ""}${power}/${toughness} now.`, "effect"));
  },
  // Gymnasium: "tap target untapped creature you control: Put a +1/+1 counter on that creature."
  trainPayer(ns, { card, item }) {
    const trained = getBF(ns, item.sacrificedCard?.iid);
    return trained && isCre(trained) ? dlog(addCounters(ns, trained.iid, "P1P1", 1), `${card.name} trains ${trained.name}: a +1/+1 counter.`, "effect") : fizzles(ns, card);
  },
  giveUpSelf: (ns, { card, caster }) => (getBF(ns, card.iid)?.controller === caster ? dlog(zMove(ns, card.iid, caster, caster, "gy"), `${caster} sacrifices ${card.name}.`, "effect") : ns),
  riseVillage: (ns, { card }) => (getBF(ns, card.iid) ? dlog(buffed(becomeCreature(ns, card.iid, { addTypes: ["Creature"], addSubtypes: ["Wall"] }, 0, 1), card.iid, { keywords: [KEYWORDS.FLYING.id, KEYWORDS.DEFENDER.id] }),
    `${card.name} rises: a 0/1 Wall with flying until end of turn.`, "effect") : ns),
  createAnt: (ns, { card, caster }) => dlog(createToken(ns, "ant", 1, caster, card.iid), `${card.name} creates an Ant.`, "effect"),
  growAnt: toCreature(isAnt, (ns, { card, target }) => dlog(addCounters(ns, target.iid, "P1P1", 1), `${card.name} puts a +1/+1 counter on ${target.name}.`, "effect")),
  bounceOwn: toCreature((c, ns) => !c.owner, (ns, { card, caster, target }) => (target.controller !== caster ? fizzles(ns, card)
    : dlog(zMove(ns, target.iid, caster, caster, "hand"), `${card.name} returns ${target.name} to ${caster}'s hand.`, "effect"))),
  annihilate(ns, { card, target }) {
    if (!target) return fizzles(ns, card);
    const gone = zMove(dlog(ns, `${card.name} exiles ${target.name}.`, "effect"), target.iid, target.controller, target.controller, "exile");
    const orb = getBF(gone, card.iid);
    return orb ? zMove(gone, orb.iid, orb.controller, orb.controller, "exile") : gone;
  },
  // Arsonist: "Destroy target forest and add {R}{R}. If that forest was controlled by an opponent, destroy Arsonist."
  burnForest(ns, { card, caster, target }) {
    if (!target || !isLandOf(target, "Forest")) return fizzles(ns, card);
    const burnt = destroyLand(ns, target.iid, card.name);
    const lit = dlog({ ...burnt, [caster]: { ...burnt[caster], mana: { ...burnt[caster].mana, R: (burnt[caster].mana.R || 0) + 2 } } }, `${caster} gets +RR from ${card.name}.`, "mana");
    const self = getBF(lit, card.iid);
    return self && target.controller !== caster ? destroyIfAble(lit, self, card) : lit;
  },
  // Water Lilies: "Create a token that's a copy of Water Lilies."
  copySelf(ns, { card, caster }) {
    const iid = makeId();
    const token = { ...enteringCopy(applyPermanentCopy(ns, iid, getBF(ns, card.iid) ?? card).copied, iid, ns, caster), isToken: true };
    return cursed(dlog({ ...ns, [caster]: { ...ns[caster], bf: [...ns[caster].bf, token] } }, `${card.name} makes a copy of itself.`, "effect"), iid);
  },
  // Poltergeist: the artifact flies as a creature of its mana value and one more, and is destroyed at the end step.
  possess(ns, { card, caster, target }) {
    if (!target || !isArt(target) || target.controller !== caster) return fizzles(ns, card);
    const size = (target.cmc ?? 0) + 1;
    const risen = becomeCreature(ns, target.iid, { addTypes: ["Creature"] }, size, size);
    return dlog(altered(risen, target.iid, c => ({ destroyAtNextEnd: true, cantRegenerateThisTurn: true, eotBuffs: [...c.eotBuffs, { layerDef: { layer: 6, addKeywords: [KEYWORDS.FLYING.id] } }] })),
      `${target.name} becomes a ${size}/${size} flying creature until end of turn.`, "effect");
  },
  // Gremlin: "Counter target activated ability from an artifact source. Then destroy that artifact."
  jamArtifact(ns, { card, tgt, item }) {
    const ability = findStackTarget(ns.stack, tgt, item.id);
    if (!ability?.isAbility || !isArt(ability.card)) return fizzles(ns, card);
    const jammed = dlog({ ...ns, stack: ns.stack.filter(i => i.id !== ability.id) }, `${card.name} counters ${ability.card.name}'s ability.`, "effect");
    const source = getBF(jammed, ability.card.iid);
    return source && isArt(source) ? destroyIfAble(jammed, source, card) : jammed;
  },
  // Elvish Ranger: "Counter target black spell unless that spell's controller pays mana equal to its mana cost, including all colored mana."
  counterUnlessPaidAgain(ns, { card, tgt, item }) {
    const spell = findStackTarget(ns.stack, tgt, item.id);
    if (!spell || spell.isAbility || !spell.card.color?.includes(counterColorOf(card))) return fizzles(ns, card);
    const cost = String(spell.card.cost ?? "");
    const price = `${(parseInt(cost.replace(/X/g, ""), 10) || 0) + (cost.match(/X/g)?.length ?? 0) * (spell.xVal ?? 0) || ""}${cost.replace(/[\dX]/g, "")}` || "0";
    return { ...dlog(ns, `${card.name}: ${spell.caster} may pay ${price} for ${spell.card.name}.`, "effect"), pendingConditionalCounter: {
      cardId: card.id, cardName: card.name, stackItemId: spell.id, targetCaster: spell.caster, cost: spell.card.cmc ?? 0, price, canPay: canPay(ns[spell.caster].mana, price),
    } };
  },
  // Great Bearded Hulker
  destroyAnything(ns, { card, target }) {
    if (!target) return fizzles(ns, card);
    const ruined = isLand(target) ? destroyLand(ns, target.iid, card.name) : destroyIfAble(ns, target, card);
    return altered(ruined, card.iid, () => ({ skipNextUntap: true }));
  },
  // Thief of Baghdad keeps what it takes, and stays tapped as long as its controller has it.
  pilfer(ns, { card, caster, target }) {
    if (!target || !isArt(target)) return fizzles(ns, card);
    if (!isCre(target) && ns[target.controller].bf.some(c => c.id === "guardian_beast" && !c.tapped)) return dlog(ns, `Guardian Beast prevents ${card.name} from stealing ${target.name}.`, "effect");
    return altered(dlog(changeControl(ns, target.iid, caster), `${card.name} takes ${target.name}.`, "effect"), card.iid, c => ({ holdsIids: [...(c.holdsIids ?? []), target.iid] }));
  },
  // -- Spectral Chaos: the hard cards --
  highTreason: (ns, { card, target }) => (target && ns.attackers.includes(target.iid)
    ? dlog({ ...ns, turnState: { ...ns.turnState, traitors: [...(ns.turnState.traitors ?? []), target.iid] } }, `${target.name} turns on ${target.controller}.`, "effect") : fizzles(ns, card)),
  battleSwap: (ns, { card, caster, target }) => (target && inCombat(ns, target) ? askLater(ns, 'battleSwap', { source: card, who: caster, iid: target.iid }) : fizzles(ns, card)),
  instigate: (ns, { card, caster }) => askLater(ns, 'incite', { source: card, who: caster, side: ns.active }),
  maneuvers: (ns, { card, caster }) => askLater(dlog({ ...ns, turnState: { ...ns.turnState, noEvasion: true } }, `${card.name}: every creature can be blocked this turn.`, "effect"),
    'incite', { source: card, who: caster, side: foeOf(ns.active), blocks: true }),
  rearrange: (ns, { card, caster }) => askLater(ns, 'rearrange', { source: card, who: caster }),
  pipe: (ns, { card, caster, tgt }) => (ns.stack.some(i => i.id === tgt) ? askLater(ns, 'pipe', { source: card, who: caster, itemId: tgt }) : fizzles(ns, card)),
  semaphore: (ns, { card, item }) => onceThere(ns, 'setSignals', { iid: card.iid, iids: item.targets }),
  // Fusion: "Enchant two creatures under the same player's control. Enchanted creatures are melded."
  fusion(ns, { card, caster, item }) {
    const [a, b] = (item.targets ?? []).map(id => getBF(ns, id));
    if (!a || !b || a === b || !isCre(a) || !isCre(b) || a.controller !== b.controller) return auraWithoutHost(ns, card, caster);
    return dlog(attachAura(melded(ns, a, b), a.iid, card, caster, { fuses: true }), `${card.name} melds ${a.name} and ${b.name}.`, "effect");
  },
  stuntDouble: (ns, { card, caster, target }) => (target && isCre(target) && ns[caster].hand.some(isCre) ? askLater(ns, 'stunt', { source: card, who: caster, iid: target.iid }) : fizzles(ns, card)),
  polymorph: (ns, { card, caster, target }) => (target ? askLater(ns, 'polymorph', { source: card, who: caster, iid: target.iid }) : fizzles(ns, card)),
  enqueue: (ns, { card }) => onceThere(ns, 'enqueue', { source: card, players: [ns.active, foeOf(ns.active)] }),
  elricsOath: (ns, { card, caster }) => onceThere(ns, 'swearOath', { iid: card.iid, who: caster }),
  // Once the card itself is in the graveyard.
  spectralChaos: (ns, { card }) => onceThere(ns, 'trade', { source: card }),
  // Mind Twister: "Randomly assign control of all non-enchanted creatures, and tap them."
  mindTwister(ns, { card }) {
    const bare = everyone(ns).filter(c => isCre(c) && !c.enchantments?.length);
    const seats = bare.map(c => c.controller);
    const dealt = shuffle(bare).map((c, i) => [c.iid, seats[i]]);
    return dealt.reduce((s, [iid, to]) => tapPermanent(changeControl(s, iid, to), to, iid), dlog(ns, `${card.name} shuffles ${bare.map(c => c.name).join(", ") || "nobody"}.`, "effect"));
  },
  brainwash(ns, { card, caster, target }) {
    if (!target || !isCre(target) || target.controller === caster) return fizzles(ns, card);
    return lentTo(dlog(zMove(ns, target.iid, target.controller, target.controller, "exile"), `${card.name}: ${target.name} is exiled, and ${caster} may play it.`, "effect"), target.iid, caster);
  },
  unnaturalSelection(ns, { card, caster }) {
    const [top] = ns[caster].lib;
    if (!top) return ns;
    const shown = dlog(ns, `${card.name} reveals ${top.name}.`, "effect");
    return isLand(top) ? zMove(shown, top.iid, caster, caster, "bf") : askLater(shown, 'freeCast', { source: card, who: caster, iid: top.iid });
  },
  // It can choose itself, so the question waits until it is on the battlefield.
  guardOne: (ns, { card }) => onceThere(ns, "guardOne", { source: card }),
  equip: (ns, { card }) => onceThere(ns, "equip", { iid: card.iid }),
  aimDoll: (ns, { card, caster }) => onceThere(ns, "aimDoll", { source: { ...card, controller: caster } }),
  luckyNumber: (ns, { card, xVal }) => onceThere(ns, "setNumber", { iid: card.iid, n: xVal || 0 }),
  // Paxin's Gauntlets, and the creature that has them.
  liftAndDoom(ns, { card, target }) {
    if (!target || !isCre(target)) return fizzles(ns, card);
    return altered(dlog(buffed(ns, target.iid, { power: 2, toughness: 0, keywords: [KEYWORDS.FLYING.id] }), `${target.name} gets +2/+0 and flies. It is destroyed at the end of the turn.`, "effect"), target.iid, () => ({ destroyAtNextEnd: true }));
  },
  // Distracting Imp. See the upkeep in advPhase.
  exileAwhile(ns, { card, caster, target }) {
    if (!target || !isCre(target)) return fizzles(ns, card);
    const gone = dlog(zMove(ns, target.iid, target.controller, target.controller, "exile"), `${card.name} distracts ${target.name}, which is gone until ${caster}'s next upkeep.`, "effect");
    return ["p", "o"].reduce((s, w) => ({ ...s, [w]: { ...s[w], exile: s[w].exile.map(c => (c.iid === target.iid ? { ...c, backInUpkeepOf: caster } : c)) } }), gone);
  },
  // Lightning Rod: "only if that player hasn't already targeted the same source".
  rod(ns, { card, caster, tgt }) {
    const source = getBF(ns, tgt) ?? ns.stack.find(i => i.id === tgt || i.card?.iid === tgt)?.card;
    if (!source || hasRod(ns, card.iid, source.iid, caster)) return fizzles(ns, card);
    const rods = [...(ns.turnState.rods ?? []), { iid: card.iid, sourceIid: source.iid, who: caster }];
    return dlog({ ...ns, turnState: { ...ns.turnState, rods } }, `${card.name} will take the next damage that ${source.name} deals outside combat this turn.`, "effect");
  },
  brick: (ns, { card, target }) => (target && isCre(target) ? dlog(addCounters(ns, target.iid, "BRICK", 2), `${card.name} walls in ${target.name}: two brick counters.`, "effect") : fizzles(ns, card)),
  tribute: (ns, { card }) => askLater(ns, "tribute", { source: card, players: [ns.active, foeOf(ns.active)] }),
  landfall: (ns, { card, caster }) => askLater(ns, "landfall", { source: card, who: caster }),
  unrulySummons(ns, { card, caster }) {
    const shown = ns[foeOf(caster)].lib.slice(0, 15);
    const pool = shown.filter(isCre).map(c => c.iid);
    const after = dlog(ns, `${card.name} reveals ${shown.map(c => c.name).join(", ") || "nothing"}.`, "effect");
    return pool.length > 1 ? askLater(after, "summons", { source: card, who: caster, pool }) : summoned(after, card, caster, pool.map(iid => [iid, caster]));
  },
  // Mass Resurrection: "When each such creature enters the battlefield, target opponent draws a card and gains 10 life."
  massResurrection(ns, { card, caster }) {
    const risen = ns[caster].gy.filter(isCre);
    const foe = foeOf(caster);
    const back = risen.reduce((s, c) => zMove(dlog(s, `${card.name} returns ${c.name}.`, "effect"), c.iid, caster, caster, "bf"), ns);
    return risen.reduce(s => gainsLife(drawD(s, foe), foe, 10, card), back);
  },
  sift: (ns, { card }) => dearestArtifacts(ns).reduce((s, c) => destroyIfAble(s, c, card), ns),
  manaExplosion: (ns, { card }) => dlog({ ...ns, turnState: { ...ns.turnState, manaExplosions: (ns.turnState.manaExplosions ?? 0) + 1 } }, `${card.name}: basic lands make three colors of mana this turn.`, "effect"),
  multichannel: (ns, { card, caster }) => dlog({ ...ns, [caster]: { ...ns[caster], multichannel: 0 } }, `${card.name}: ${caster} may pay life for mana of any color this turn.`, "effect"),
  // Undo: "put it into its owner's hand instead of into that player's graveyard, and put Undo into your hand".
  undo: countered((ns, spell, card) => {
    const after = counterSpell(ns, spell);
    const back = spell.isCopy ? after : zMove(after, spell.card.iid, spell.caster, spell.caster, "hand");
    return dlog({ ...back, backToHand: card.iid }, `${card.name} takes back ${spell.card.name}.`, "effect");
  }),
  // Dawn of the Dead: "Each creature put onto the battlefield this way is a black 2/2 zombie with no mana cost, but retains
  // its other abilities and types." It reads as printed once it is anywhere else.
  dawnOfTheDead(ns, { card }) {
    const zombie = c => {
      const { power, toughness, color, cmc, cost, subtype, layerDef } = c;
      return { power: 2, toughness: 2, color: "B", cmc: 0, cost: "", layerDef: undefined, subtype: [...new Set([...(subtype ?? "").split(" ").filter(Boolean), "Zombie"])].join(" "),
        printedWords: { power, toughness, color, cmc, cost, subtype, layerDef, ...c.printedWords } };
    };
    return ["p", "o"].reduce((s, w) => ns[w].gy.filter(isCre).reduce((t, { iid }) => altered(zMove(t, iid, w, w, "bf"), iid, zombie), s), dlog(ns, `${card.name}: the dead rise as Zombies.`, "effect"));
  },
  // Healing Potion: "Choose one". The AI names a creature to save, or else gains the life.
  healingPotion(ns, { card, caster, target, tgt }) {
    if (caster === "o") return target ? MORE_EFFECTS.preventDamageX(ns, { card, tgt, target, xVal: 3 }) : gainsLife(ns, caster, 5, card);
    return createPendingChoice(ns, {
      kind: 'modalChoice', sourceCardId: card.iid, controller: caster, card: { name: card.name, iid: card.iid }, tgt: caster, xVal: 5, prompt: card.name,
      options: [{ id: 'gain', label: 'Gain 5 life', effect: 'gainLifeXTarget' }, { id: 'prevent', label: 'Prevent the next 3 damage, divided as you like', effect: 'healingDrops' }],
    });
  },
  healingDrops: (ns, { card, caster }) => askLater(ns, 'healingDrop', { source: card, who: caster, left: 3 }),
  // Afterlife: the creatures on the battlefield and those in the graveyards trade places.
  afterlife(ns, { card }) {
    const sides = ["p", "o"];
    const dead = sides.map(w => ns[w].gy.filter(isCre).map(c => c.iid));
    const exiled = sides.reduce((s, w, i) => dead[i].reduce((t, iid) => zMove(t, iid, w, w, "exile"), s), dlog(ns, `${card.name}: the living and the dead trade places.`, "effect"));
    const buried = everyone(exiled).filter(isCre).reduce((s, c) => (getBF(s, c.iid) ? zMove(s, c.iid, c.controller, c.controller, "gy") : s), exiled);
    return sides.reduce((s, w, i) => dead[i].reduce((t, iid) => zMove(t, iid, w, w, "bf"), s), buried);
  },
  everyoneDraws: (ns, { card, caster }) => drawD(drawD(dlog(ns, `${card.name}: each player draws a card.`, "draw"), caster), foeOf(caster)),
  preventTwo: (ns, args) => MORE_EFFECTS.preventDamageX(ns, { ...args, xVal: 2 }),
  timeBomb: (ns, { card }) => hurtEveryone(ns, isCre, card.counters?.TIME ?? 0, card),
  returnTwo(ns, { card, caster, item }) {
    const own = item.targets.map(iid => getBF(ns, iid)).filter(c => c && ownsIt(c, caster) && canBeTarget(c, card, ns));
    return own.length ? own.reduce((s, c) => (getBF(s, c.iid) ? zMove(s, c.iid, c.controller, c.controller, "hand") : s), dlog(ns, `${card.name} returns ${own.map(c => c.name).join(" and ")} to ${caster}'s hand.`, "effect")) : fizzles(ns, card);
  },
  pingFoe: (ns, { card, caster }) => burn(ns, card, foeOf(caster), 1),
  drawGame: (ns, { card }) => ({ ...dlog(ns, `${card.name}: the game is a draw.`, "effect"), over: { winner: null, reason: card.name } }),
  chooseSize: (ns, { card }) => askLater(ns, 'chooseSize', { source: card }),
  // -- Red cards of Spectral Chaos --
  // Goblin Foresters: "Add {B/R}{B/R}." Which two is chosen as the ability is used.
  twoMana(ns, { card, caster, item }) {
    const made = ["BB", "BR", "RR"].includes(item.chosenColor) ? item.chosenColor : "RR";
    const mana = { ...ns[caster].mana };
    for (const m of made) mana[m] = (mana[m] || 0) + 1;
    return dlog({ ...ns, [caster]: { ...ns[caster], mana } }, `${card.name}: ${caster} gets +${made}.`, "mana");
  },
  pumpPower2: (ns, { card }) => (getBF(ns, card.iid) ? dlog(buffed(ns, card.iid, { power: 2 }), `${card.name} gets +2/+0 until end of turn.`, "effect") : ns),
  grantFirstStrikeBlack: toCreature(c => hasColor(c, "B"), (ns, { target }) => dlog(buffed(ns, target.iid, { keywords: [KEYWORDS.FIRST_STRIKE.id] }), `${target.name} gains first strike until end of turn.`, "effect")),
  // Avatvian Fakir
  fireGreen: toCreature(c => hasColor(c, "G"), (ns, { target }) => dlog(recomputeTypeEffects(buffed(ns, target.iid,
    { layerDef: { layer: 6, addAbility: { cost: "R", effect: "pumpPower", description: "{R}: +1/+0 until end of turn" } } })), `${target.name} can get +1/+0 for {R} until end of turn.`, "effect")),
  // Efreet
  groundAndBurn: toCreature((c, ns) => hasKw(c, KEYWORDS.FLYING.id, ns), (ns, { card, target }) => hurtCreatures(
    dlog(buffed(ns, target.iid, without([KEYWORDS.FLYING.id])), `${target.name} loses flying until end of turn.`, "effect"), [target], 1, card)),
  // Bog Orcs: "Target land becomes a swamp until the beginning of your next upkeep." See enterPhase and layers.js.
  swampUntilUpkeep: (ns, { card, caster, target }) => (target && isLand(target)
    ? dlog(recomputeTypeEffects(altered(ns, target.iid, c => ({ swampFor: [...new Set([...(c.swampFor ?? []), caster])] }))), `${card.name}: ${target.name} becomes a Swamp until ${caster}'s next upkeep.`, "effect") : fizzles(ns, card)),
  // "Spontaneous Combustion deals damage to each creature equal to that creature's power." All of it at once.
  spontaneousCombustion: (ns, { card }) => checkDeath(everyone(ns).filter(isCre).map(c => [c.iid, Math.max(0, getPow(c, ns))]).filter(([, power]) => power)
    .reduce((s, [iid, power]) => hurtCreature(s, iid, power, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card), sourceCard: card, untargeted: true }, { settle: false }), ns)),
  shockWave: (ns, { card, xVal }) => hurtEveryone(ns, isCre, xVal, card),
  // Grenade, Plasma Balls and Orcish Flamethrower. All of the damage is dealt at once.
  burnEach(ns, { card, caster, item }) {
    const meta = { sourceIid: card.iid, sourceType: inferSourceType(card), sourceCard: card };
    const amounts = burnsOf(card, item.xVal, item.kicked);
    const after = item.targets.reduce((s, tgt, i) => {
      if (tgt === "p" || tgt === "o") return hurt(s, tgt, amounts[i], card.name, meta);
      const c = getBF(s, tgt);
      return c && isCre(c) && !isUntargetable(c, s, true) ? hurtCreature(s, tgt, amounts[i], card.name, meta, { settle: false }) : dlog(s, `${card.name}: one of its targets is gone.`, "effect");
    }, ns);
    return checkDeath(card.selfBurn ? hurt(after, caster, item.xVal + card.selfBurn, card.name, meta) : after);
  },
  energyBoost(ns, { card, caster, tgt, target }) {
    const source = target ? isCre(target) && target : ns.stack.find(i => i.id === tgt && !i.isAbility)?.card;
    if (!source || !hasColor(source, "R")) return fizzles(ns, card);
    const by = ns[caster].bf.filter(c => isCre(c) && hasColor(c, "R")).length;
    return dlog({ ...ns, turnState: { ...ns.turnState, boosts: [...(ns.turnState.boosts ?? []), { iid: source.iid, by }] } }, `${card.name}: the next damage from ${source.name} is ${by} more.`, "effect");
  },
  // Keldon Walker
  walkOfTapped(ns, { card, item }) {
    const walks = BASIC_LAND_TYPES.filter(type => getBF(ns, card.iid) && isLandOf(item.sacrificedCard, type));
    return walks.length ? dlog(buffed(ns, card.iid, { keywords: walks.map(type => KEYWORDS[WALK_OF[type]].id) }), `${card.name} gains landwalk (${walks.join(", ")}) until end of turn.`, "effect") : ns;
  },
  // -- Green cards of Spectral Chaos --
  // Tempest: the Auras go first, so whoever only flew because of one isn't hit.
  tempest(ns, { card }) {
    const auras = everyone(ns).filter(isCre).flatMap(c => c.enchantments ?? []).map(e => e.iid);
    const bare = auras.reduce((s, iid) => (getBF(s, iid) ? destroyIfAble(s, getBF(s, iid), card) : s), ns);
    return hurtCreatures(bare, everyone(bare).filter(c => isCre(c) && hasKw(c, KEYWORDS.FLYING.id, bare)), 1, card);
  },
  regenerateRed: toCreature((c, ns) => hasColor(c, "R") && getPow(c, ns) <= 3, (ns, { target }) => dlog(altered(ns, target.iid, () => ({ regenerating: true })), `${target.name} will regenerate.`, "effect")),
  onlyWallsBlock: toCreature((c, ns) => hasColor(c, "W") && getPow(c, ns) <= 3, (ns, { target }) => dlog(buffed(ns, target.iid, { onlyWallsBlock: true }), `Only Walls can block ${target.name} this turn.`, "effect")),
  // Archdruid
  tapOrUntap(ns, { card, target }) {
    if (!target || !(isLand(target) || isCre(target))) return fizzles(ns, card);
    const after = dlog(ns, `${card.name} ${target.tapped ? "untaps" : "taps"} ${target.name}.`, "effect");
    return target.tapped ? checkControlGrants(altered(after, target.iid, () => ({ tapped: false }))) : tapPermanent(after, target.controller, target.iid);
  },
  // El Timtor's Charm has four of these. `by` is what one use does to the creature that the Aura enchants, or did.
  pumpHostBy(ns, { card, item }) {
    const host = everyone(ns).find(c => c.enchantments?.some(e => e.iid === card.iid)) ?? getBF(ns, item.hostIid);
    if (!host) return dlog(ns, `${card.name} has no creature to affect.`, "effect");
    return checkDeath(dlog(buffed(ns, host.iid, card.by), `${host.name} gets ${signed(card.by.power)}/${signed(card.by.toughness)} until end of turn.`, "effect"));
  },
  // Craw Chameleon has one of these for each color.
  recolorSelf(ns, { card }) {
    if (!getBF(ns, card.iid)) return ns;
    const buff = { enterTs: (ns.layerClock ?? 0) + 1, layerDef: { layer: 5, setColor: card.becomes } };
    return dlog(recomputeTypeEffects(buffed({ ...ns, layerClock: buff.enterTs }, card.iid, buff)), `${card.name} becomes ${COLOR_WORDS[card.becomes]} until end of turn.`, "effect");
  },
  // Fizzle: X is what was chosen, also if some of the targets are gone by now.
  destroyThenSacrifice(ns, { card, caster, item }) {
    const prey = item.targets.map(iid => getBF(ns, iid)).filter(c => c && isEnch(c) && !isProtectedFromSource(c, card, ns));
    if (!prey.length) return fizzles(ns, card);
    return askLater(prey.reduce((s, c) => (getBF(s, c.iid) ? destroyIfAble(s, c, card) : s), ns), 'fizzle', { source: card, who: caster, left: item.xVal });
  },
  // Worshipper of the Holy Flame
  swapWhiteRed: (ns, { card, caster }) => dlog({ ...ns, [caster]: { ...ns[caster], swapsWhiteAndRed: true } }, `${card.name}: white and red mana are the same to ${caster} this turn.`, "effect"),
  // Forbidden Lore
  loreBoost: toCreature(() => true, (ns, { card, caster, target }) => {
    const { toughness } = card.activated?.effect === "loreBoost" ? card.activated : card.lordAbilityGiven;
    return askLater(ns, 'lore', { source: card, who: caster, iid: target.iid, toughness });
  }),
  parch: (ns, { card, caster, xVal }) => askLater(ns, 'parch', { source: card, who: caster, left: xVal }),
  alterLand(ns, { card, item }) {
    const { from, to } = item.hack ?? {};
    const lands = item.targets.map(iid => getBF(ns, iid)).filter(c => c && isLandOf(c, from));
    if (!lands.length || !isBasicType(to) || from === to) return fizzles(ns, card);
    const after = lands.reduce((s, c) => {
      // One that is another land for now, because of a card such as Evil Presence, changes on top of that.
      const now = c.landTypeOverride ? null : hackWord(c, `type:${from}`, to);
      if (!now) return changedForGood(s, c.iid, { layer: 4, removeSubtypes: [from], addSubtypes: [to] });
      return altered(s, c.iid, () => withPrintedWords({ ...now, subtype: [...new Set(now.subtype.split(" "))].join(" ") }, c));
    }, ns);
    return dlog(recomputeTypeEffects(after), `${card.name}: ${lands.map(c => c.name).join(", ")}: ${from} becomes ${to}.`, "effect");
  },
  doubleLifeGain(ns, { card, caster }) {
    const doubled = { ...ns.turnState.lifeDoubled, [caster]: (ns.turnState.lifeDoubled?.[caster] ?? 0) + 1 };
    return dlog({ ...ns, turnState: { ...ns.turnState, lifeDoubled: doubled } }, `${card.name}: ${caster} gains ${2 ** doubled[caster]} times as much life this turn.`, "effect");
  },
  // Lifestealer
  hardenAtACost(ns, { card, caster, target }) {
    if (!target || !isCre(target) || target.controller !== caster || target.iid === card.iid) return fizzles(ns, card);
    const hard = getBF(ns, card.iid) ? dlog(buffed(ns, card.iid, { power: 0, toughness: 3 }), `${card.name} gets +0/+3 until end of turn.`, "effect") : ns;
    return hurtCreatures(hard, [target], 3, card);
  },
  prometheus: (ns, { card, caster, tgt }) => (ns[tgt]?.lib.length ? askLater(ns, 'prometheus', { source: card, who: caster, owner: tgt }) : dlog(ns, `${card.name}: there is no card to look at.`, "effect")),
  regenerateSelf: (ns, { card }) => (getBF(ns, card.iid) ? dlog(altered(ns, card.iid, () => ({ regenerating: true })), `${card.name} will regenerate.`, "effect") : ns),
  vileIncantation: (ns, { card, xVal }) => (xVal > 0 ? hurtEveryone(ns, isCre, xVal, card) : ns),
  // Deathshriek: "Whenever a creature dealt damage by Deathshriek dies this turn, you gain 1 life." See whenCreatureDies.
  deathshriek: (ns, { card, caster }) => hurtCreatures({ ...ns, turnState: { ...ns.turnState, shrieks: [...(ns.turnState.shrieks ?? []), { card, who: caster }] } }, everyone(ns).filter(isCre), 2, card),
  satansReward(ns, { card }) {
    const doomed = everyone(ns).filter(c => isCre(c) && !hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, ns));
    const after = doomed.reduce((s, c) => (getBF(s, c.iid) ? destroyPermanent(s, c, card, null) : s), dlog(ns, `${card.name} destroys all creatures.`, "effect"));
    return ["p", "o"].reduce((s, w) => {
      const n = doomed.filter(c => c.controller === w && !getBF(s, c.iid)).length;
      return n ? gainsLife(s, w, n, card) : s;
    }, after);
  },
  // Imprison of Spectral Chaos: "exile target creature." SIMPLIFICATION: the target is chosen while casting it.
  imprisonCreature: toCreature(() => true, (ns, { card, target }) => heldAway(ns, target.iid, card, "imprisons")),
  spectralShift: (ns, { card, caster, xVal }) => (xVal > 0 ? askLater(ns, 'shift', { source: card, who: caster, left: xVal }) : ns),
  // `item.mark` is what was chosen while casting it: a kind of counter, and how many to add, or to remove if it is negative.
  magicMarker(ns, { card, target, item }) {
    const { kind, by = 0 } = item.mark ?? {};
    const there = target?.counters?.[kind] ?? 0;
    if (!there || !by || Math.abs(by) > 2) return fizzles(ns, card);
    const n = Math.max(-there, by);
    return checkDeath(dlog(addCounters(ns, target.iid, kind, n), `${card.name} ${n < 0 ? "removes" : "adds"} ${Math.abs(n)} counter(s) on ${target.name}.`, "effect"));
  },
  // SIMPLIFICATION: in the text of an instant or a sorcery it finds nothing to change.
  colorHack(ns, { card, tgt, target, item }) {
    const spell = target ? null : ns.stack.find(i => i.id === tgt);
    const was = target ?? spell?.card;
    const now = was && item.hack && hackWord(was, item.hack.place, item.hack.to);
    if (!now) return fizzles(ns, card);
    const hacked = withPrintedWords(now, was);
    const done = target ? { ...ns, [target.controller]: { ...ns[target.controller], bf: ns[target.controller].bf.map(c => (c.iid === target.iid ? hacked : c)) } }
      : { ...ns, stack: ns.stack.map(i => (i.id === tgt ? { ...i, card: hacked } : i)) };
    return dlog(done, `${card.name} changes a word on ${was.name}.`, "effect");
  },
  // SIMPLIFICATION: the creatures are chosen as this resolves, not each time that one of them would be dealt damage.
  martyrdom: (ns, { card, caster }) => askLater(ns, 'martyr', { source: card, who: caster, iids: [] }),
  moveAura: (ns, { card, caster, tgt }) => (newHostsFor(ns, tgt).length ? askLater(ns, 'moveAura', { source: card, who: caster, iid: tgt }) : fizzles(ns, card)),
  eureka: (ns, { card, caster }) => askLater(ns, 'eureka', { source: card, first: caster, who: caster, put: false }),
  falseOrders: toCreature((c, ns) => c.controller !== ns.active, (ns, { card, caster, target }) => askLater(
    outOfCombat(dlog(ns, `${card.name} takes ${target.name} out of combat.`, "effect"), target.iid), 'newBlock', { source: card, who: caster, blId: target.iid })),
  juxtapose: (ns, { card, caster }) => askLater(ns, 'juxtapose', { source: card, who: caster }),
  metamorphosis: (ns, { card, caster, item }) => askLater(ns, 'metamorphosis', { source: card, who: caster, amount: 1 + (item.additionalCostPaid?.card.cmc ?? 0) }),
  // SIMPLIFICATION: the targets are drawn as this resolves.
  orcishCatapult(ns, { card, xVal }) {
    const near = shuffle(everyone(ns).filter(c => isCre(c) && canBeTarget(c, card, ns, true)));
    if (!near.length || !(xVal > 0)) return fizzles(ns, card);
    const hit = near.slice(0, pickRandom(near.slice(0, xVal).map((_, i) => i + 1)));
    const shares = hit.map(() => 1);
    for (let left = xVal - hit.length; left > 0; left--) shares[pickRandom(hit.map((_, i) => i))]++;
    return checkDeath(hit.reduce((s, c, i) => dlog(addCounters(s, c.iid, "M0M1", shares[i]), `${card.name}: ${c.name} gets ${shares[i]} -0/-1 counter(s).`, "effect"), ns));
  },
  reincarnation: anyCreature((ns, { card, caster, target }) => dlog(
    buffed(ns, target.iid, { reincarnation: { source: card, who: caster } }), `${card.name} waits for ${target.name} to die this turn.`, "effect")),

  stitchTogether(ns, { card, caster, xVal }) {
    const bodies = [...ns[caster].gy.filter(isCre)].sort((a, b) => (a.cmc ?? 0) - (b.cmc ?? 0));
    if (bodies.length < xVal) return auraWithoutHost(ns, card, caster, `${card.name}: there aren't ${xVal} creature cards in ${caster}'s graveyard.`);
    // SIMPLIFICATION: the cheapest creature cards go.
    const after = bodies.slice(0, xVal).reduce((s, c) => zMove(dlog(s, `${card.name} takes ${c.name} from the graveyard.`, "effect"), c.iid, caster, caster, "exile"), ns);
    return xVal > 0 ? askLater(after, 'stitch', { source: card, who: caster, left: xVal }) : after;
  },
  payLifeToEnter: (ns, { card, caster }) => askLater(ns, 'payToEnter', { source: card, who: caster }),
  fellForests: (ns, { card, caster }) => askLater(ns, 'payToEnter', { source: card, who: caster }),
  nameAndDiscard: (ns, { card, caster, xVal }) => (ns[foeOf(caster)].hand.length && xVal > 0
    ? askLater(ns, 'nameAndDiscard', { source: card, who: caster, x: xVal }) : dlog(ns, `${card.name}: there is nothing to reveal.`, "effect")),
  riddle: (ns, { card, tgt }) => (ns[tgt]?.lib.length ? askLater(ns, 'riddle', { source: card, who: tgt }) : dlog(ns, `${card.name}: there is no card to reveal.`, "effect")),
  holdUp: (ns, { card, caster, target }) => (target && isArt(target) && target.controller !== caster
    ? askLater(ns, 'holdUp', { source: card, who: caster, iid: target.iid }) : fizzles(ns, card)),
  counterLandDestruction: counters,
  overTheEdge: (ns, { card, tgt, item }) => (isLand(item.sacrificedCard) ? burn(ns, card, tgt, 2) : dlog(ns, `${card.name}: ${item.sacrificedCard.name} wasn't a land card.`, "effect")),

  sylex: (ns, { card }) => sacrificePrintedIn(ns, "antiquities", card),
  // SIMPLIFICATION: what the player gives is chosen as this resolves.
  gauntletsSwap: (ns, { card, caster, target }) => (target && target.controller !== caster && swapsFor(ns, target, caster).length
    ? askLater(ns, 'gauntlets', { source: card, who: caster, iid: target.iid }) : fizzles(ns, card)),
  vaultStore(ns, { card, caster }) {
    const [top] = ns[caster].lib;
    if (!top) return dlog(ns, `${card.name}: the library is empty.`, "effect");
    const moved = zMove(dlog(ns, `${card.name} locks away the top card of ${caster}'s library.`, "effect"), top.iid, caster, caster, "exile");
    const hidden = { ...moved, [caster]: { ...moved[caster], exile: moved[caster].exile.map(c => (c.iid === top.iid ? { ...c, faceDown: true } : c)) } };
    // Without the Vault, nothing would ever bring the card back.
    return altered(hidden, card.iid, c => ({ vaultIids: [...(c.vaultIids ?? []), top.iid] }));
  },
  vaultOpen(ns, { card, caster }) {
    const vault = getBF(ns, card.iid);
    if (vault?.controller !== caster) return dlog(ns, `${card.name} is gone, so nothing happens.`, "effect");
    const { vaultIids = [] } = vault;
    let after = zMove(altered(ns, vault.iid, () => ({ vaultIids: undefined })), vault.iid, caster, caster, "gy");
    for (const c of ns[caster].hand) after = discardCard(after, caster, c.iid, { cause: "effect", sourceName: card.name });
    return emptyVault(dlog(after, `${caster} opens the ${card.name}: ${vaultIids.length} card(s).`, "effect"), vaultIids, "hand");
  },
  northStar: (ns, { card, caster }) => dlog({ ...ns, [caster]: { ...ns[caster], northStar: true } }, `${card.name}: any mana pays for one of ${caster}'s spells this turn.`, "effect"),
  pandorasBox: ns => openPandorasBox(ns),
  reflectSpell(ns, { card, caster, tgt }) {
    const spell = ns.stack.find(i => i.id === tgt);
    if (!spell || !canReflect(spell, caster)) return fizzles(ns, card);
    return dlog({ ...ns, stack: ns.stack.map(i => (i.id === spell.id ? { ...i, targets: [foeOf(caster)] } : i)) }, `${card.name} turns ${spell.card.name} on ${foeOf(caster)}.`, "effect");
  },
  swordOfTheAges(ns, { card, tgt, item, xVal }) {
    if (!["p", "o"].includes(tgt) && !(getBF(ns, tgt) && isCre(getBF(ns, tgt)))) return fizzles(ns, card);
    return [card.iid, ...(item.sacIids ?? [])].reduce((s, iid) => {
      const found = inGraveyard(s, iid);
      return found ? zMove(s, iid, found.who, found.who, "exile") : s;
    }, xVal > 0 ? burn(ns, card, tgt, xVal) : ns);
  },
  wandOfIth(ns, { card, tgt }) {
    const shown = pickRandom(ns[tgt]?.hand ?? []);
    if (!shown) return dlog(ns, `${card.name}: there is no card to reveal.`, "effect");
    const price = isLand(shown) ? 1 : shown.cmc ?? 0;
    const after = dlog(ns, `${card.name}: ${tgt} reveals ${shown.name}.`, "effect");
    if (!price) return dlog(after, `${shown.name} costs nothing to keep.`, "effect");
    return ns[tgt].life < price ? discardCard(after, tgt, shown.iid, { cause: "effect", sourceName: card.name }) : askLater(after, 'wand', { source: card, who: tgt, iid: shown.iid, price });
  },
  // SIMPLIFICATION: the second blocker is chosen as this resolves.
  swapBlockers: (ns, { card, caster, target }) => (target && partnersFor(ns, target).length ? askLater(ns, 'swapBlockers', { source: card, who: caster, iid: target.iid }) : fizzles(ns, card)),

  // -- The last batch --
  createWolf: (ns, { card, caster }) => dlog(createToken(ns, 'wolves_of_the_hunt', 1, caster), `${card.name} creates a 1/1 Wolf token.`, "effect"),
  loseBandsWithOther: anyCreature((ns, { target }) => dlog(buffed(ns, target.iid, { noBandsWithOther: true }), `${target.name} loses "bands with other" until end of turn.`, "effect")),
  camouflage: (ns, { card }) => dlog({ ...ns, turnState: { ...ns.turnState, camouflaged: true } }, `${card.name}: the attackers can't be told apart. Who blocks whom is up to chance.`, "effect"),
  chaosOrb(ns, { card, tgt }) {
    if (!getBF(ns, card.iid)) return dlog(ns, `${card.name} is gone, so nothing happens.`, "effect");
    const { state: after, hit } = flippedOnto(ns, card, tgt);
    const doomed = hit.filter(c => !c.isToken && c.iid !== card.iid).reduce((s, c) => destroyIfAble(s, getBF(s, c.iid), card), after);
    return getBF(doomed, card.iid) ? destroyIfAble(doomed, getBF(doomed, card.iid), card) : doomed;
  },
  fallingStar(ns, { card, tgt }) {
    const { state: after, hit } = flippedOnto(ns, card, tgt);
    return hit.filter(isCre).reduce((s, { iid, controller }) => {
      const damage = getBF(s, iid)?.damage ?? 0;
      const burnt = burn(s, card, iid, 3);
      return getBF(burnt, iid)?.damage > damage ? tapPermanent(burnt, controller, iid) : burnt;
    }, after);
  },
  // It starts once this spell is in the graveyard. See QUESTIONS.subgame.
  subgame: (ns, { card, caster }) => ({ ...ns, waitingQuestions: [...(ns.waitingQuestions ?? []), { kind: 'subgame', args: { who: caster, name: card.name, first: card.youGoFirst && caster } }] }),
  command: (ns, { card, caster }) => askLater(ns, 'command', { source: card, who: caster }),
};

/** What is only aimed, and targets nothing. */
export const FLIPPED = new Set(["chaosOrb", "fallingStar"]);
/**
 * Chaos Orb and Falling Star, flipped from a foot above the table at one permanent. Nine times in ten the card turns
 * over. Then it lands on what it was aimed at three times in four, and on each neighbor in the same row one time in four.
 */
function flippedOnto(state, card, tgt) {
  const oneIn = n => pickRandom(Array.from({ length: n }, (_, i) => i)) === 0;
  const aim = getBF(state, tgt);
  if (oneIn(10)) return { state: dlog(state, `${card.name} doesn't turn over.`, "effect"), hit: [] };
  const rowOf = c => (isCre(c) ? "creatures" : isLand(c) ? "lands" : "others");
  const row = aim ? state[aim.controller].bf.filter(c => rowOf(c) === rowOf(aim) && !c.subtype?.includes("Aura")) : [];
  const at = row.indexOf(aim);
  const hit = [...(aim && !oneIn(4) ? [aim] : []), ...[row[at - 1], row[at + 1]].filter(c => aim && c && oneIn(4))];
  return { state: dlog(state, `${card.name} lands on ${hit.map(c => c.name).join(", ") || "nothing"}.`, "effect"), hit };
}

// --- SHAHRAZAD: A GAME WITHIN THE GAME ----------------------------------------

/**
 * Starts a duel with the libraries as decks. The one that it interrupts waits in `outerGame`, and duelReducer goes on
 * with that once this one is over. Nothing that happens to a card in here lasts.
 */
function startSubgame(state, { who, name = "Shahrazad", first: chosen }) {
  const { log, ...rest } = state;
  const outerGame = { ...rest, subgameOf: name };
  const fresh = buildDuelState([], null, state.ruleset, null, null, false);
  const seat = w => {
    const lib = shuffle(state[w].lib);
    return { ...fresh[w], life: state.ruleset.startingLife, hand: lib.slice(0, state.ruleset.startingHandSize), lib: lib.slice(state.ruleset.startingHandSize), mulliganDecided: true, binderIds: state[w].binderIds };
  };
  const first = chosen || pickRandom(["p", "o"]); // Sheherazad: "You go first."
  const ns = dlog({ ...fresh, p: seat("p"), o: seat("o"), active: first, oppArch: state.oppArch, layerClock: state.layerClock, log, outerGame, spellsThisTurn: state.spellsThisTurn },
    `${who} starts a game within the game. ${first} goes first.`, "effect");
  const short = ["p", "o"].filter(w => state[w].lib.length < state.ruleset.startingHandSize);
  return short.length ? { ...ns, over: { winner: short.length > 1 ? null : foeOf(short[0]), reason: `${short.join(" and ")} drew from empty library` } } : ns;
}

function afterSubgame(state) {
  if (!state.over || !state.outerGame) return state;
  const { winner } = state.over;
  const losers = ["p", "o"].filter(w => w !== winner);
  const { subgameOf = "Shahrazad", ...outer } = state.outerGame;
  const back = { ...outer, log: state.log, subgameWinner: winner ?? "draw" }; // For the hosts to show.
  const ns = losers.reduce((s, w) => loseLife(s, w, Math.ceil(s[w].life / 2), subgameOf),
    dlog({ ...back, p: { ...back.p, lib: shuffle(back.p.lib) }, o: { ...back.o, lib: shuffle(back.o.lib) } }, `The game within the game is over: ${winner ? `${winner} wins it` : "a draw"}.`, "effect"));
  const dead = losers.length > 1 && losers.every(w => ns[w].life <= 0 && !survivesZero(ns, w));
  return dead ? { ...ns, over: { winner: null, reason: subgameOf } } : ns;
}

// --- ILLUSIONARY MASK: FACE-DOWN CREATURES ------------------------------------

/**
 * Casts a creature card face down. It is a 2/2 without a name (`masked`), and `ownCard` is what it really is. duelReducer
 * and hurtCreature turn it up. SIMPLIFICATION: the player pays exactly what the card costs, and the ability itself can't be answered.
 */
export const disguised = real => ({
  ...makeTokenInstance('face_down', real.controller), isToken: undefined, iid: real.iid, cost: real.cost.replace(/X/g, ""), cmc: 0, masked: true, ownCard: real,
});
function castMasked(state, who, mask, iid) {
  const real = state[who].hand.find(c => c.iid === iid);
  if (!real || !isCre(real)) return dlog(state, `${mask.name} needs a creature card in hand.`, "info");
  const disguise = disguised({ ...real, controller: who });
  const cast = reduceAction({ ...state, [who]: { ...state[who], hand: state[who].hand.map(c => (c === real ? disguise : c)) } }, { type: "CAST_SPELL", who, iid });
  if (!cast.stack.some(i => i.card.iid === iid)) return dlog(state, `${mask.name}: ${real.name} can't be cast now.`, "info");
  return processTriggerQueue(emitEvent({ ...cast, masks: true, stack: cast.stack.map(i => (i.card.iid === iid ? { ...i, card: { ...i.card, cost: "" } } : i)) },
    { type: 'ON_ABILITY_ACTIVATED_NO_TAP', payload: { cardId: mask.iid, controller: who } }));
}

/** The creature is itself from now on. It keeps everything that happened to it. */
function turnUp(state, iid) {
  const down = getBF(state, iid);
  if (!down?.masked) return state;
  const { masked: _, ownCard, cost: __, cmc: ___, ...kept } = withoutPrinted(down);
  const up = { ...ownCard, ...kept, isToken: undefined };
  return dlog(recomputeTypeEffects(altered(state, iid, () => ({ ...Object.fromEntries(Object.keys(down).map(key => [key, undefined])), ...up }))), `The face-down creature of ${down.controller} is ${up.name}.`, "effect");
}

/** Turns up what has just become tapped, and gives every card that left the battlefield or the stack its own face back. */
function unmasked(before, state) {
  if (!state.masks) return state;
  let ns = state;
  for (const c of everyone(state).filter(x => x.masked && x.tapped && getBF(before, x.iid)?.tapped === false)) ns = turnUp(ns, c.iid);
  for (const w of ["p", "o"]) for (const zone of ["hand", "gy", "exile", "lib"]) {
    if (ns[w][zone].some(c => c.masked)) ns = { ...ns, [w]: { ...ns[w], [zone]: ns[w][zone].map(c => (c.masked ? c.ownCard : c)) } };
  }
  const count = s => everyone(s).filter(c => c.masked).length;
  return count(ns) < count(before) ? checkLegendRule(ns) : ns;
}

// --- WORD OF COMMAND ----------------------------------------------------------

/** Lands of this player that pay for these mana symbols, "1" for any, as TAP_LAND actions. Null if there are too few. */
function landsFor(state, who, symbols, used = []) {
  const [next, ...rest] = [...symbols].sort((a, b) => (a === "1") - (b === "1"));
  if (!next) return [];
  const free = state[who].bf.filter(c => isLand(c) && !c.tapped && !used.includes(c.iid) && !c.noMana && !(isCre(c) && c.summoningSick)).map(c => ({ iid: c.iid, colors: landColors(c, state) }))
    .filter(({ colors }) => (next === "1" ? colors.length : colors.includes(next))).sort((a, b) => a.colors.length - b.colors.length);
  const tried = new Set(); // Lands that make the same mana are as good as each other.
  for (const { iid, colors } of free) {
    if (tried.has(colors.join())) continue;
    tried.add(colors.join());
    const others = landsFor(state, who, rest, [...used, iid]);
    if (others) return [{ type: "TAP_LAND", who, iid, mana: next === "1" ? colors[0] : next }, ...others];
    if (next === "1") return null; // It doesn't matter which land pays this.
  }
  return null;
}

/** `who` plays this card now, paid for by their own lands, with the largest X that those allow. Null if they can't. */
export function playCommanded(state, who, card, { tgt, tgt2 } = {}) {
  const still = ns => ns[who].hand.some(c => c.iid === card.iid);
  if (isLand(card)) {
    const played = reduceAction(state, { type: "PLAY_LAND", who, iid: card.iid });
    return still(played) ? null : played;
  }
  const { generic, ...colors } = parseMana(applyCostTax(card.cost, card, state));
  const symbols = [...Object.entries(colors).flatMap(([color, n]) => Array(n).fill(color)), ...Array(generic).fill("1")];
  const hasX = card.cost.includes("X");
  for (let x = hasX ? state[who].bf.filter(isLand).length : 1; x > 0; x--) {
    const due = hasX ? xToPay(card, state, x) : 0;
    const forX = hasX && xLimitsOf(card) ? [...xSymbols(card, due, more => landsFor(state, who, [...symbols, ...more]))] : Array(due).fill("1");
    const lands = forX.length === due ? landsFor(state, who, [...symbols, ...forX]) : null;
    if (!lands) continue;
    const paid = lands.reduce(reduceAction, state);
    const cast = reduceAction(paid, { type: "CAST_SPELL", who, iid: card.iid, tgt, tgt2, commanded: true, ...(hasX && { xVal: x }) });
    return still(cast) ? null : cast;
  }
  return null;
}

/** `card` deals damage to a player or to a creature. */
function burn(state, card, tgt, amount) {
  const meta = { sourceIid: card.iid, sourceType: inferSourceType(card), sourceCard: card };
  if (tgt === "p" || tgt === "o") return hurt(state, tgt, amount, card.name, meta);
  return getBF(state, tgt) && isCre(getBF(state, tgt)) ? hurtCreature(state, tgt, amount, card.name, meta) : fizzles(state, card);
}

const wasPrintedIn = (c, set) => !c.isToken && PRINTED_IN[set].has(c.id);
/** City in a Bottle: "Players can't cast spells or play lands with a name originally printed in the Arabian Nights expansion." */
export const isBottled = (card, state) => wasPrintedIn(card, "arabianNights") && everyone(state).some(c => c.id === "city_in_a_bottle" && !c.abilitiesLost);
/** Golgothian Sylex and City in a Bottle: every nontoken permanent of a set is sacrificed by its controller. */
function sacrificePrintedIn(state, set, source, except = null) {
  const doomed = everyone(state).filter(c => c.iid !== except && wasPrintedIn(c, set));
  return doomed.reduce((ns, c) => (getBF(ns, c.iid) ? zMove(ns, c.iid, c.controller, c.controller, "gy") : ns),
    dlog(state, `${source.name}: ${doomed.map(c => c.name).join(", ") || "nothing"} is sacrificed.`, "effect"));
}

/** Puts what a Knowledge Vault held into its owner's hand or graveyard. */
const emptyVault = (state, iids, zone) => iids.reduce((ns, iid) => {
  const who = ["p", "o"].find(w => ns[w].exile?.some(c => c.iid === iid));
  return who ? zMove(ns, iid, who, who, zone) : ns;
}, state);

/** Removes a creature from combat. Imprison and False Orders say that what only this creature was blocking is unblocked then. */
function outOfCombat(state, iid) {
  const others = blocks => Object.fromEntries(Object.entries(blocks ?? {}).filter(([blId]) => blId !== iid));
  return altered({ ...state, attackers: state.attackers.filter(id => id !== iid), blockers: others(state.blockers), ...(state.alsoBlocks && { alsoBlocks: others(state.alsoBlocks) }) },
    iid, () => ({ attacking: false, blocking: null, bandId: null, blocksAllAttackers: false }));
}
const mayBlockAll = (state, blId, attIds) => attIds.every(id => getBF(state, id) && canBlockDuel(getBF(state, blId), getBF(state, id), state[getBF(state, blId).controller].bf, state));
/** Sorrow's Path: the blockers that this one can trade places with. */
export function partnersFor(state, blocker) {
  const own = blocksOf(state, blocker.iid);
  return own.length ? state[blocker.controller].bf.filter(c => c.iid !== blocker.iid && isCre(c) && blocksOf(state, c.iid).length
    && mayBlockAll(state, c.iid, own) && mayBlockAll(state, blocker.iid, blocksOf(state, c.iid))) : [];
}
/** Has creatures block these attackers from now on, by the blocker's iid. What triggers on a block triggers on these. */
function blockAnew(state, blocks) {
  let ns = Object.keys(blocks).reduce(outOfCombat, state);
  for (const [blId, [attId, ...more]] of Object.entries(blocks)) {
    ns = altered({ ...ns, blockers: { ...ns.blockers, [blId]: attId }, ...(more.length && { alsoBlocks: { ...ns.alsoBlocks, [blId]: more } }) }, blId, () => ({ blocking: attId }));
  }
  return whenBlocksAreFinal(ns, currentFights(ns).filter(f => f.blId in blocks));
}

/**
 * Camouflage: the blocks that were declared are the piles. Each pile goes to a random attacker, and who can block that
 * one does. SIMPLIFICATION: a creature that can't block any attacker isn't put into a pile.
 */
function shufflePiles(state) {
  const at = Object.fromEntries(shuffle(state.attackers).map((attId, i) => [state.attackers[i], attId]));
  const piles = everyone(state).flatMap(bl => blocksOf(state, bl.iid).map(attId => ({ blId: bl.iid, attId: at[attId] })));
  const { alsoBlocks: _, ...rest } = piles.reduce((s, { blId }) => altered(s, blId, () => ({ blocking: null })), state);
  return piles.reduce((s, { blId, attId }) => reduceAction(s, { type: "DECLARE_BLOCKER", blId, attId }),
    { ...rest, blockers: {}, turnState: { ...state.turnState, camouflaged: false } });
}

/** The permanent that an Aura is on, and the Aura's record in the enchantments[] of that permanent if it has one. */
function auraOn(state, iid) {
  const host = everyone(state).find(c => c.enchantments?.some(e => e.iid === iid));
  if (host) return { host, record: host.enchantments.find(e => e.iid === iid) };
  const aura = getBF(state, iid);
  const other = aura && getBF(state, aura.enchantedLandIid ?? aura.enchantedCreatureIid);
  return other ? { host: other, record: null } : null;
}
/** Where Enchantment Alteration can put this Aura. SIMPLIFICATION: an Aura that raised the dead (Animate Dead) stays where it is. */
export function newHostsFor(state, iid) {
  const { host, record } = auraOn(state, iid) ?? {};
  if (!host || record?.mod?.raisedHost || record?.mod?.fuses) return [];
  const aura = getBF(state, iid) ?? auraCard(record);
  const fits = isLand(host) && (!isCre(host) || /^Enchant land/i.test(aura.text ?? "")) ? isLand : isCre;
  if (!fits(host)) return [];
  const { enchantWallOnly, enchantOwnOnly } = record?.mod ?? {};
  return everyone(state).filter(c => c.iid !== host.iid && fits(c) && !isProtectedFromSource(c, aura, state) && !(enchantWallOnly && !isWall(c))
    && !(enchantOwnOnly && c.controller !== aura.controller) && !c.enchantments?.some(e => e.mod?.noOtherAuras));
}
// What Regeneration ({G}) and Resummon ({U}) give to the creature.
const regenerationFrom = (mod, iid) => ({ cost: typeof mod.regenerationAura === 'string' ? mod.regenerationAura : 'G', effect: 'regenerate', fromAura: iid });
/** The Aura stops affecting what it is on. Its card stays where it is. */
function letGo(state, host, iid) {
  const ns = altered(state, host.iid, c => ({ enchantments: c.enchantments.filter(e => e.iid !== iid), ...(c.activated?.fromAura === iid && { activated: undefined }) }));
  return getBF(ns, host.iid).controlGrant?.grantorIid === iid ? revertControlGrant(ns, host.iid) : ns;
}
function moveAuraTo(state, iid, toIid) {
  const { host, record } = auraOn(state, iid);
  if (!record) return altered(state, iid, c => (c.enchantedLandIid ? { enchantedLandIid: toIid } : { enchantedCreatureIid: toIid }));
  let ns = letGo(state, host, iid);
  const [falling, mod] = [record.mod?.noOtherAuras ? getBF(ns, toIid).enchantments ?? [] : [], record.mod ?? {}];
  ns = altered(ns, toIid, c => ({ enchantments: [...(c.enchantments ?? []), record],
    ...(mod.regenerationAura && { activated: ownAbility(c) || regenerationFrom(mod, iid) }) }));
  if (mod.givesControl) ns = changeControl(ns, toIid, record.controller, { grantorIid: iid, condition: 'whileGrantorControlled' });
  for (const aura of falling) ns = destroyAura(ns, getBF(ns, toIid), aura);
  return checkDeath(recomputeTypeEffects(ns));
}

/** What Gauntlets of Chaos can give for this permanent of the opponent: it has to share a type with it. */
export const swapsFor = (state, target, who) => state[who].bf.filter(c => [isArt, isCre, isLand].some(is => is(c) && is(target)));
const exchange = (state, a, b) => changeControl(changeControl(state, a.iid, b.controller), b.iid, a.controller);

/** Reflecting Mirror: a spell with a single target, which is the player `who`. */
export const canReflect = (item, who) => !item.isAbility && item.targets?.length === 1 && item.targets[0] === who;
/** What X has to be for it: "twice the mana value of that spell". */
export const mirrorCost = item => 2 * manaValueOf(item);

/** Every name that `who`'s opponent has seen on `who`'s cards, and the basic lands. Nebuchadnezzar's player names one of these. */
export function knownNames(state, who) {
  const shown = state[who].hand.filter(c => isRevealed(c, state, who));
  const seen = [...state[who].bf.filter(c => !c.isToken && !c.owner), ...state[foeOf(who)].bf.filter(c => c.owner === who), ...state[who].gy, ...(state[who].exile ?? []).filter(c => !c.faceDown), ...shown];
  return [...new Set([...seen.map(c => c.name), "Plains", "Island", "Swamp", "Mountain", "Forest"])].sort();
}
/** Whether both players see this card in `who`'s hand: Revelation, and a Firestorm Phoenix that rose. */
export const isRevealed = (card, state, who) => Boolean(state[who].grounded?.includes(card.iid)) || everyone(state).some(c => c.reveals === "hands" && !c.abilitiesLost);
/** Field of Dreams: "Players play with the top card of their libraries revealed." */
export const topIsRevealed = state => everyone(state).some(c => c.reveals === "libraryTops" && !c.abilitiesLost);

// These need what casting them asks for or does. SIMPLIFICATION: Eureka doesn't put them onto the battlefield, and Auras neither.
const ONLY_WHEN_CAST = new Set(["jihadETB", "psychicAllergyETB", "lichETB", "oubliettePhaseOut", "danceOfManyCopy", "imprisonCreature"]);
export const eurekaFits = c => isPerm(c) && !c.subtype?.includes("Aura") && !ONLY_WHEN_CAST.has(c.effect);

/** The most that can be paid for a creature whose size is what was paid as it entered. */
export function mostToEnter(state, card, who) {
  if (card.effect === "fellForests") return state[who].bf.filter(c => isLandOf(c, "Forest") && !c.tapped).length;
  const foe = foeOf(who);
  return Math.min(state[who].life, [...state[foe].bf.filter(c => !c.isToken), ...state[foe].gy].filter(c => hasColor(c, "W")).length);
}

export const blockedByWall = (state, iid) => Boolean(state.turnState.fights?.some(f => f.attId === iid && getBF(state, f.blId) && isWall(getBF(state, f.blId))));
/** Whether an ability of `source`, or a spell, may target this permanent. */
export const canBeTarget = (c, source, state, bySpell = false) => !isProtectedFromSource(c, source, state) && !isUntargetable(c, state, bySpell);

/** Changes a permanent for as long as it stays: "This effect lasts indefinitely." A `tag` replaces the last effect with that tag. */
function changedForGood(state, iid, layerDef, tag = null) {
  const buff = { until: "gone", enterTs: (state.layerClock ?? 0) + 1, layerDef, ...(tag && { [tag]: true }) };
  return recomputeTypeEffects(altered({ ...state, layerClock: buff.enterTs }, iid, c => ({ eotBuffs: [...(c.eotBuffs ?? []).filter(b => !tag || !b[tag]), buff] })));
}

// There is room for one question at a time. One that has to wait is asked as soon as nothing else is.
function askLater(state, kind, args) {
  return state.pendingChoice || state.pendingTriggerTarget
    ? { ...state, waitingQuestions: [...(state.waitingQuestions ?? []), { kind, args }] } : QUESTIONS[kind](state, args);
}
/** The same, but not before what is resolving right now is on the battlefield. */
const onceThere = (state, kind, args) => ({ ...state, waitingQuestions: [...(state.waitingQuestions ?? []), { kind, args }] });
function askWaiting(state) {
  let ns = state;
  while (ns.waitingQuestions?.length && !ns.pendingChoice && !ns.pendingTriggerTarget && !ns.over) {
    const [{ kind, args }, ...rest] = ns.waitingQuestions;
    ns = QUESTIONS[kind]({ ...ns, waitingQuestions: rest }, args);
  }
  return ns;
}
/** Asks for one of these cards. `none` is the label of the way out, if there is one. */
const askWhich = (state, kind, who, source, prompt, cards, args = {}, none = null) => createPendingChoice(state, {
  kind, controller: who, sourceCardId: source.iid, source, prompt: `${source.name}: ${prompt}`, ...args,
  options: [...cards.map(c => ({ id: c.iid, label: c.name })), ...(none ? [{ id: "NONE", label: none }] : [])],
});
/** Asks whether `who` pays. The `price` on the option is what the player has to tap mana for first. See `paidFor`. */
const askToPay = (state, kind, who, source, price, prompt, yes, no, args = {}) => createPendingChoice(state, {
  kind, controller: who, sourceCardId: source.iid, source, prompt: `${source.name}: ${prompt}`, ...args,
  options: [{ id: "PAY", label: yes, price }, { id: "NO", label: no }],
});
/** Takes the price from the mana pool. Null if the answer was no, or if the pool doesn't hold it. */
function paidFor(state, { controller: who, options }, id) {
  const { price } = options.find(o => o.id === id);
  return price && canPay(state[who].mana, price) ? { ...state, [who]: { ...state[who], mana: payMana(state[who].mana, price) } } : null;
}

/** The questions of the second batch, by kind. Each gets the state and its args. The answer goes to SECOND_ANSWERS. */
const QUESTIONS = {
  halfdane(ns, { iid }) {
    const self = getBF(ns, iid);
    if (!self) return ns;
    const models = everyone(ns).filter(c => isCre(c) && c.iid !== iid && canBeTarget(c, self, ns));
    if (models.length) return askWhich(ns, 'halfdane', self.controller, self, "take the size of which creature?", models);
    return self.eotBuffs?.some(b => b.halfdane) ? altered(ns, iid, c => ({ eotBuffs: c.eotBuffs.filter(b => !b.halfdane) })) : ns;
  },
  johan(ns, { iid }) {
    const self = getBF(ns, iid);
    return self && !self.tapped ? createPendingChoice(ns, {
      kind: 'johan', controller: self.controller, sourceCardId: iid, source: self, prompt: "Johan: keep him back, so that attacking doesn't tap your other creatures?",
      options: [{ id: "YES", label: "Keep him back" }, { id: "NO", label: "No, he may attack" }],
    }) : ns;
  },
  spuzzem(ns, { iid }) {
    const self = getBF(ns, iid);
    const artifacts = self ? ns[foeOf(self.controller)].bf.filter(c => isArt(c) && canBeTarget(c, self, ns)) : [];
    return artifacts.length ? askWhich(ns, 'spuzzem', self.controller, self, "destroy an artifact instead of dealing damage?", artifacts, {}, "Deal damage") : ns;
  },
  effigy(ns, { source, who, amount }) {
    const near = everyone(ns).filter(c => isCre(c) && canBeTarget(c, source, ns));
    return near.length ? askWhich(ns, 'effigy', who, source, `${amount} damage to which creature?`, near, { amount }) : ns;
  },
  spit(ns, { iid }) {
    const self = getBF(ns, iid);
    return self ? askToPay(ns, 'spit', self.controller, self, "1G", "pay {1}{G}?", "It gains first strike", "Its foes gain first strike") : ns;
  },
  puppet: (ns, { source }) => (ns[source.controller].gy.some(c => c.iid === source.iid)
    ? askToPay(ns, 'puppet', source.controller, source, "UUU", "pay {U}{U}{U}?", "Take it back to your hand", "Leave it") : ns),
  reincarnate(ns, { source, who, owner }) {
    const bodies = ns[owner].gy.filter(isCre);
    return bodies.length ? askWhich(ns, 'reincarnate', who, source, "return which creature?", bodies, { owner }) : ns;
  },
  // Sayers' Influence: "Put one card on top of their library and the rest in their graveyard."
  sayers: (ns, { source, who, owner }) => (ns[owner].lib.length ? askWhich(ns, 'sayers', who, source, "put which card on top of the library? The rest goes to the graveyard", ns[owner].lib.slice(0, 5), { owner }) : ns),
  // -- The last cards of Spectral Chaos --
  reform(ns, { iid, as }) {
    const self = getBF(ns, iid);
    if (!self) return ns;
    const { controller: who } = self;
    const models = everyone(ns).filter(c => c.iid !== iid && COPIERS[as].legal(c) && canBeTarget(c, self, ns) && (as === 'mimic' || creatureTypes(c) !== creatureTypes(self)));
    if (models.length) return askWhich(ns, 'reform', who, self, "become a copy of which one?", models, { iid, as }, as === 'mimic' ? "Stay as it is" : null);
    return as === 'mimic' ? ns : dlog(zMove(ns, iid, who, who, "gy"), `${self.name} finds nothing else to become, and is sacrificed.`, "death");
  },
  polymorph(ns, { source, who, iid }) {
    const self = getBF(ns, iid);
    const fits = c => c.iid !== iid && printedOf(c) && (!c.subtype?.includes("Aura") || hostsFor(ns, { ...printedOf(c), iid, controller: self.controller }).some(h => h.iid !== iid));
    const models = self ? everyone(ns).filter(fits) : [];
    return models.length ? askWhich(ns, 'polymorph', who, source, `${self.name} becomes a copy of which one?`, models, { iid }) : ns;
  },
  stunt: (ns, { source, who, iid }) => (getBF(ns, iid) && ns[who].hand.some(isCre)
    ? askWhich(ns, 'stunt', who, source, `which creature takes the place of ${getBF(ns, iid).name}?`, ns[who].hand.filter(isCre), { iid }) : ns),
  enqueue(ns, { source, players: [who, ...next], order = [] }) {
    if (!who) return ns;
    const { hand } = ns[who];
    const rest = hand.filter(c => inLine(c) && !order.includes(c.iid));
    if (rest.length > 1) return askWhich(ns, 'enqueue', who, source, order.length ? "which card comes next?" : "which card comes first?", rest, { players: [who, ...next], order });
    const line = [...order.map(id => hand.find(c => c.iid === id)), ...rest];
    return QUESTIONS.enqueue({ ...ns, [who]: { ...ns[who], hand: [...line, ...hand.filter(c => !line.includes(c))] } }, { source, players: next });
  },
  swearOath(ns, { iid, who }) {
    const oath = getBF(ns, iid);
    const { life } = ns[who];
    return oath && life > 0 ? drawD(loseLife(ns, who, life, oath.name), who, life) : ns;
  },
  oathPrice(ns, { source, who, left }) {
    const pool = ns[who].bf.filter(c => !c.isToken);
    if (pool.length < left) return { ...ns, over: { winner: foeOf(who), reason: `${who} could not sacrifice enough permanents (${source.name})` } };
    return left ? askWhich(ns, 'oathPrice', who, source, `sacrifice which permanent? (${left} to go)`, pool, { left }) : ns;
  },
  // The turn ends for the seat that cast it, which the other player sits on now. So the next one belongs to whoever cast it.
  trade: (ns, { source }) => advPhase({ ...dlog(tradedPlaces({ ...ns, stack: [], attackers: [], blockers: {} }), `${source.name}: the players switch places, and the turn ends.`, "effect"), phase: PHASE.END }),
  // Copy Enchantment has become an Aura, or an enchantment that takes a creature.
  copyHost(ns, { iid }) {
    const copy = getBF(ns, iid);
    const hosts = copy ? hostsFor(ns, copy) : [];
    return hosts.length ? askWhich(ns, 'copyHost', copy.controller, copy, copy.subtype?.includes("Aura") ? "enchant which one?" : "which creature?", hosts, { iid }) : ns;
  },
  // Illusion: "Cumulative upkeep - pay {1} or 1 life." In any mix, for each age counter.
  toll(ns, { source, iid }) {
    const host = getBF(ns, iid);
    const n = host?.counters?.AGE ?? 0;
    if (!n) return ns;
    const ways = Array.from({ length: n + 1 }, (_, life) => ({ life, mana: n - life })).filter(({ life }) => life <= ns[host.controller].life);
    return createPendingChoice(ns, {
      kind: 'toll', controller: host.controller, sourceCardId: iid, source, iid, amount: n, prompt: `${source.name}: keep ${host.name}?`,
      options: [...ways.map(({ life, mana }) => ({ id: String(life), label: `Pay ${[mana && `{${mana}}`, life && `${life} life`].filter(Boolean).join(" and ")}`, ...(mana && { price: String(mana) }) })), { id: "NO", label: "Sacrifice it" }],
    });
  },
  // Imprison of Spectral Chaos: "sacrifice Imprison unless any player pays {2}." Its controller is asked first.
  ransom(ns, { iid, who }) {
    const jail = getBF(ns, iid);
    return jail ? askToPay(ns, 'ransom', who, jail, "2", `pay {2} to keep ${jail.name}?`, "Pay {2}", "Don't pay", { iid }) : ns;
  },
  shift: (ns, { source, who, left }) => createPendingChoice(ns, {
    kind: 'shift', controller: who, sourceCardId: source.iid, source, left, prompt: `${source.name}: which mana? (${left} to go)`,
    options: [...Object.entries(COLOR_WORDS), ["C", "colorless"]].map(([id, label]) => ({ id, label })),
  }),
  healingDrop: (ns, { source, who, left }) => createPendingChoice(ns, {
    kind: 'healingDrop', controller: who, sourceCardId: source.iid, source, left, prompt: `${source.name}: prevent the next 1 damage to whom? (${left} to go)`,
    options: [{ id: who, label: "You" }, { id: foeOf(who), label: "Opponent" }, ...everyone(ns).filter(c => isCre(c) && canBeTarget(c, source, ns, true)).map(c => ({ id: c.iid, label: c.name }))],
  }),
  wardColor: (ns, { source, who, iid }) => (auraOn(ns, iid) ? createPendingChoice(ns, {
    kind: 'wardColor', controller: who, sourceCardId: iid, source, iid, prompt: `${source.name}: protection from which color?`,
    options: Object.entries(COLOR_WORDS).map(([id, label]) => ({ id, label })),
  }) : ns),
  // Sanctuary: "you may attach Sanctuary to any target creature."
  moveSanctuary(ns, { iid }) {
    const aura = getBF(ns, iid);
    const hosts = aura ? newHostsFor(ns, iid).filter(c => canBeTarget(c, aura, ns)) : [];
    return hosts.length ? askWhich(ns, 'moveSanctuary', aura.controller, aura, "move to which creature?", hosts, { iid }, "Stay") : ns;
  },
  dreamCoat: (ns, { source, who, iid, colors }) => createPendingChoice(ns, {
    kind: 'dreamCoat', controller: who, sourceCardId: source.iid, source, iid, colors, prompt: colors ? `${source.name}: another color?` : `${source.name}: which color?`,
    options: [...Object.entries(COLOR_WORDS).filter(([c]) => !colors.includes(c)).map(([id, label]) => ({ id, label })), ...(colors ? [{ id: "DONE", label: "No more" }] : [])],
  }),

  sylvan: (ns, { who, before, left }) => offerSylvan(ns, who, before, left),
  chains(ns, { who, left, followUps, chained }) {
    const source = everyone(ns).find(c => c.id === "chains_of_mephistopheles");
    if (!source || !ns[who].hand.length) return performDraws(ns, who, left, followUps, chained);
    return askWhich(ns, 'chains', who, source, "discard which card before you draw?", ns[who].hand, { left, followUps, chained });
  },
  martyr(ns, { source, who, iids }) {
    const own = ns[who].bf.filter(c => isCre(c) && !iids.includes(c.iid));
    const others = ns[foeOf(who)].bf.filter(c => isCre(c) && !iids.includes(c.iid));
    if (!own.length && !others.length) return ns;
    const choice = askWhich(ns, 'martyr', who, source, "take the damage for which creature this turn?", [...own, ...others], { iids }, "No more");
    if (own.length < 2) return choice;
    return { ...choice, pendingChoice: { ...choice.pendingChoice, options: [{ id: "ALL", label: "All of yours" }, ...choice.pendingChoice.options] } };
  },
  moveAura(ns, { source, who, iid }) {
    const hosts = newHostsFor(ns, iid);
    return hosts.length ? askWhich(ns, 'moveAura', who, source, `put ${getBF(ns, iid)?.name ?? "the Aura"} on what?`, hosts, { iid }) : ns;
  },
  // Rounds go on until nobody puts a card onto the battlefield in one.
  eureka(ns, { source, first, who, put }) {
    const cards = ns[who].hand.filter(eurekaFits);
    if (cards.length) return askWhich(ns, 'eureka', who, source, "put which card onto the battlefield?", cards, { first, put }, "None");
    return nextInEureka(ns, { source, first, who, put });
  },
  newBlock(ns, { source, who, blId }) {
    const prey = getBF(ns, blId) ? ns.attackers.filter(id => mayBlockAll(ns, blId, [id])).map(id => getBF(ns, id)) : [];
    return prey.length ? askWhich(ns, 'newBlock', who, source, `${getBF(ns, blId).name} blocks which attacker?`, prey, { blId }, "None") : ns;
  },
  // First the creatures, then the artifacts. Whoever has several with the greatest mana value picks one.
  juxtapose(ns, { source, who, step = 0, picks = {} }) {
    const is = [isCre, isArt][step];
    if (!is) return ns;
    const chosen = { ...picks };
    for (const w of [who, foeOf(who)].filter(x => !picks[x])) {
      const all = ns[w].bf.filter(is);
      const tied = all.filter(c => (c.cmc ?? 0) === Math.max(...all.map(x => x.cmc ?? 0)));
      if (!tied.length) return QUESTIONS.juxtapose(ns, { source, who, step: step + 1 });
      if (tied.length > 1) return askWhich(ns, 'juxtapose', w, source, "exchange which one?", tied, { who, step, picks: chosen });
      chosen[w] = tied[0].iid;
    }
    const [mine, theirs] = [getBF(ns, chosen[who]), getBF(ns, chosen[foeOf(who)])];
    const after = mine && theirs ? dlog(recomputeTypeEffects(exchange(ns, mine, theirs)), `${source.name}: ${mine.name} and ${theirs.name} change sides.`, "effect") : ns;
    return QUESTIONS.juxtapose(after, { source, who, step: step + 1 });
  },
  metamorphosis: (ns, { source, who, amount }) => createPendingChoice(ns, {
    kind: 'metamorphosis', controller: who, sourceCardId: source.iid, source, amount, prompt: `${source.name}: ${amount} mana of which color?`,
    options: Object.entries(COLOR_WORDS).map(([id, label]) => ({ id, label })),
  }),
  stitch: (ns, { source, who, left }) => createPendingChoice(ns, {
    kind: 'stitch', controller: who, sourceCardId: source.iid, source, left, prompt: `${source.name}: which counter? (${left} to go)`,
    options: [{ id: "P2P0", label: "+2/+0" }, { id: "P1P1", label: "+1/+1" }, { id: "P0P2", label: "+0/+2" }],
  }),
  payToEnter(ns, { source, who }) {
    const most = mostToEnter(ns, source, who);
    if (!most) return dlog(ns, `${source.name}: there is nothing to pay with.`, "effect");
    return createPendingChoice(ns, {
      kind: 'payToEnter', controller: who, sourceCardId: source.iid, source,
      prompt: source.effect === "fellForests" ? `${source.name}: sacrifice how many Forests?` : `${source.name}: pay how much life?`,
      options: Array.from({ length: most + 1 }, (_, n) => ({ id: String(n), label: String(n) })),
    });
  },
  nameAndDiscard: (ns, { source, who, x }) => createPendingChoice(ns, {
    kind: 'nameAndDiscard', controller: who, sourceCardId: source.iid, source, x, prompt: `${source.name}: name a card.`,
    options: knownNames(ns, foeOf(who)).map(name => ({ id: name, label: name })),
  }),
  riddle: (ns, { source, who }) => createPendingChoice(ns, {
    kind: 'riddle', controller: who, sourceCardId: source.iid, source, prompt: `${source.name}: name the top card of your library.`,
    options: [...new Set(ns[who].lib.map(c => c.name))].sort().map(name => ({ id: name, label: name })),
  }),
  holdUp: (ns, { source, who, iid }) => (getBF(ns, iid)
    ? askToPay(ns, 'holdUp', foeOf(who), source, "2", `pay {2} to keep ${getBF(ns, iid).name}?`, "Pay {2}", "Let them take it", { who, iid }) : ns),
  gauntlets(ns, { source, who, iid }) {
    const own = getBF(ns, iid) ? swapsFor(ns, getBF(ns, iid), who).filter(c => canBeTarget(c, source, ns)) : [];
    return own.length ? askWhich(ns, 'gauntlets', who, source, `give what for ${getBF(ns, iid).name}?`, own, { iid }) : ns;
  },
  wand: (ns, { source, who, iid, price }) => createPendingChoice(ns, {
    kind: 'wand', controller: who, sourceCardId: source.iid, source, iid, amount: price, prompt: `${source.name}: ${ns[who].hand.find(c => c.iid === iid)?.name}`,
    options: [{ id: "LIFE", label: `Pay ${price} life` }, { id: "DISCARD", label: "Discard it" }],
  }),
  swapBlockers(ns, { source, who, iid }) {
    const partners = getBF(ns, iid) ? partnersFor(ns, getBF(ns, iid)) : [];
    return partners.length ? askWhich(ns, 'swapBlockers', who, source, `trade ${getBF(ns, iid).name} for which blocker?`, partners, { iid }) : ns;
  },
  // Floating Skull. Without a use for it, the mana could burn.
  skull: (ns, { source, who, amount }) => createPendingChoice(ns, {
    kind: 'skull', controller: who, sourceCardId: source.iid, source, amount, prompt: `${source.name}: add ${amount} blue mana?`,
    options: [{ id: "YES", label: `Add ${amount} blue mana` }, { id: "NO", label: "No" }],
  }),
  prometheus(ns, { source, who, owner }) {
    const [top] = ns[owner].lib;
    return top ? createPendingChoice(ns, {
      kind: 'prometheus', controller: who, sourceCardId: source.iid, source, owner, prompt: `${source.name}: ${top.name} is on top of the library. Where does it go?`,
      options: [{ id: "KEEP", label: "Back on top" }, { id: "BURY", label: "Into the graveyard" }],
    }) : ns;
  },
  // Lesser Black Demon, and Lesser Red Demon with a land.
  demonToll(ns, { source, who, land = false }) {
    const prey = ns[who].bf.filter(land ? isLand : isCre);
    return prey.length ? askWhich(ns, 'demonToll', who, source, `sacrifice a ${land ? "land" : "creature"}?`, prey, {}, "Take 5 damage") : SECOND_ANSWERS.demonToll(ns, { controller: who, source }, "NONE");
  },
  whiteDoom(ns, { source, who }) {
    const all = ns[who].bf.filter(c => !c.isToken);
    return all.length && !ns.over && ns[who].life > 0 ? askWhich(ns, 'whiteDoom', who, source, "sacrifice a permanent for 1 life?", all, {}, "No more") : ns;
  },
  subgame: startSubgame,
  command(ns, { source, who }) {
    const foe = foeOf(who);
    if (!ns[foe].hand.length) return dlog(ns, `${source.name}: there is no card to play.`, "effect");
    const choice = askWhich(ns, 'command', who, source, "your opponent plays which card?", ns[foe].hand);
    return { ...choice, pendingChoice: { ...choice.pendingChoice, options: choice.pendingChoice.options.map((o, i) => (playCommanded(ns, foe, ns[foe].hand[i]) ? o : { ...o, label: `${o.label} (can't be played)`, unable: true })) } };
  },
  giveUpLand(ns, { source, who }) {
    const lands = ns[who].bf.filter(isLand);
    return lands.length ? askWhich(ns, 'giveUpLand', who, source, "sacrifice which land?", lands) : ns;
  },
  willow(ns, { iid }) {
    const self = getBF(ns, iid);
    if (!self) return ns;
    const { cost = "G", counter = "P1P1" } = self.growsFor ?? {};
    const size = counter === "P0P1" ? "+0/+1" : "+1/+1";
    // Ice Maiden: {W/U} is either of the two.
    const [first, second] = cost.split("/");
    if (!second) return askToPay(ns, 'willow', self.controller, self, first, `pay ${[...first].map(m => `{${m}}`).join("")} for a ${size} counter?`, "It grows", "Not now", { counter });
    return createPendingChoice(ns, {
      kind: 'willow', controller: self.controller, sourceCardId: iid, source: self, counter, prompt: `${self.name}: pay {${first}} or {${second}} for a ${size} counter?`,
      options: [{ id: "PAY", label: `Pay ${COLOR_WORDS[first]} mana`, price: first }, { id: "PAY2", label: `Pay ${COLOR_WORDS[second]} mana`, price: second }, { id: "NO", label: "Not now" }],
    });
  },
  fizzle(ns, { source, who, left }) {
    const own = ns[who].bf.filter(isEnch);
    if (left < 1 || !own.length) return ns;
    if (own.length > left) return askWhich(ns, 'fizzle', who, source, `sacrifice which enchantment? (${left} to go)`, own, { left });
    return own.reduce((s, c) => (getBF(s, c.iid) ? dlog(zMove(s, c.iid, who, who, "gy"), `${source.name}: ${who} sacrifices ${c.name}.`, "effect") : s), ns);
  },
  lore: (ns, { source, who, iid, toughness }) => (getBF(ns, iid) ? createPendingChoice(ns, {
    kind: 'lore', controller: who, sourceCardId: source.iid, source, iid, toughness, prompt: `Forbidden Lore: what does ${getBF(ns, iid).name} get?`,
    options: [{ id: "POWER", label: "+1/+0" }, { id: "TOUGHNESS", label: `+0/+${toughness}` }],
  }) : ns),
  // Drought
  parch(ns, { source, who, left }) {
    const islands = everyone(ns).filter(c => isLandOf(c, "Island") && !c.parched && canBeTarget(c, source, ns));
    return left > 0 && islands.length ? askWhich(ns, 'parch', who, source, `tap which Island? (${left} to go)`, islands, { left }, "No more") : ns;
  },
  // Terramorph: "choose a basic land you control with a type different than Terramorph. If you can't, sacrifice Terramorph."
  // Greater Demon: "11 damage to you unless you sacrifice a land and a creature."
  greatToll(ns, { source, who, landIid }) {
    const prey = ns[who].bf.filter(landIid ? c => isCre(c) && c.iid !== landIid : isLand);
    if (!prey.length || !ns[who].bf.some(isCre)) return burn(ns, source, who, 11);
    return askWhich(ns, "greatToll", who, source, landIid ? "and which creature?" : "sacrifice a land and a creature? Which land?", prey, { landIid }, "Take 11 damage");
  },
  // Shield Bearer: "choose a target creature."
  guardOne(ns, { source }) {
    const self = getBF(ns, source.iid);
    const able = self ? everyone(ns).filter(c => isCre(c) && canBeTarget(c, self, ns)) : [];
    return able.length ? askWhich(ns, "guardOne", self.controller, self, "which creature gets +0/+4?", able) : ns;
  },
  terramorph(ns, { iid }) {
    const self = getBF(ns, iid);
    if (!self) return ns;
    const { controller: who } = self;
    const types = Object.keys(LAND_TYPE_MANA).filter(type => !isLandOf(self, type) && ns[who].bf.some(c => isBasicLand(c) && isLandOf(c, type)));
    if (!types.length) return dlog(zMove(ns, iid, who, who, "gy"), `${self.name} finds no other land to become, and is sacrificed.`, "effect");
    if (types.length === 1) return SECOND_ANSWERS.terramorph(ns, { source: self }, types[0]);
    return createPendingChoice(ns, { kind: 'terramorph', controller: who, sourceCardId: iid, source: self, prompt: `${self.name}: become which land?`, options: types.map(type => ({ id: type, label: type })) });
  },
  // Perimeterradactyl: "choose a number between 0 and 10", as it enters and in each of its controller's upkeeps.
  chooseSize: (ns, { source }) => createPendingChoice(ns, {
    kind: 'chooseSize', controller: getBF(ns, source.iid)?.controller ?? source.controller, sourceCardId: source.iid, source, prompt: `${source.name}: which size?`,
    options: Array.from({ length: source.sizes + 1 }, (_, n) => ({ id: String(n), label: `${n}/${source.sizes - n}` })),
  }),
  tinkerer: (ns, { source, who }) => (ns[who].lib.length ? askToPay(ns, 'tinkerer', who, source, "U", "pay {U} to draw a card?", "Draw a card", "Not now") : ns),
  imprison: (ns, { source, iid, itemId }) => (getBF(ns, source.iid) && getBF(ns, iid)
    ? askToPay(ns, 'imprison', source.controller, source, "1", `pay {1} to hold ${getBF(ns, iid).name}?`, itemId ? "Counter its ability" : "Take it out of combat", `Lose ${source.name}`, { iid, itemId }) : ns),

  // -- Spectral Chaos: the hard cards --
  setSignals: (ns, { iid, iids }) => altered(ns, iid, () => ({ signals: iids })),
  // High Treason: the attacker's own controller picks who blocks it, before the other player blocks.
  betrayed(ns, { iid }) {
    const traitor = getBF(ns, iid);
    const guards = traitor && ns.attackers.includes(iid) ? ns[traitor.controller].bf.filter(c => isCre(c) && !ns.attackers.includes(c.iid) && !blocksOf(ns, c.iid).length && canBlockDuel(c, traitor, ns[traitor.controller].bf, ns)) : [];
    return guards.length ? askWhich(ns, 'betrayed', traitor.controller, traitor, "attacks its own controller. Who blocks it?", guards, { iid }, "Nobody else") : ns;
  },
  battleSwap(ns, { source, who, iid }) {
    const c = getBF(ns, iid);
    if (!c) return ns;
    if (ns.attackers.includes(iid)) {
      const others = ns.attackers.map(id => getBF(ns, id)).filter(x => x && x.iid !== iid && canBeTarget(x, source, ns, true));
      return others.length ? askWhich(ns, 'battleSwap', who, source, `trade the blockers of ${c.name} with those of whom?`, others, { iid }) : ns;
    }
    const others = ns.attackers.map(id => getBF(ns, id)).filter(x => x && !blocksOf(ns, iid).includes(x.iid) && canBlockDuel(c, x, ns[c.controller].bf, ns));
    return askWhich(ns, 'battleSwap', who, source, `${c.name} leaves combat, or blocks whom?`, others, { iid }, "It leaves combat");
  },
  // Instigator and Defensive Maneuvers: "Any number of target creatures".
  incite(ns, { source, who, side, blocks = false, picks = [] }) {
    const left = ns[side].bf.filter(c => isCre(c) && !c.tapped && !picks.includes(c.iid) && canBeTarget(c, source, ns, blocks) && (blocks || !attackBan(ns, c)));
    if (!left.length) return incited(ns, source, picks, blocks);
    return askWhich(ns, 'incite', who, source, blocks ? "who has to block?" : "who has to attack?", left, { side, blocks, picks }, picks.length ? "Enough" : "None");
  },
  // Mirror. "the defending player chooses which blocker is enchanted by each aura"
  mirror(ns, { source, moves, settled = [] }) {
    if (!moves.length) return settled.reduce((s, [iid, to]) => (newHostsFor(s, iid).some(c => c.iid === to) ? SECOND_ANSWERS.moveAura(s, { iid }, to) : s), ns);
    const [{ iid, to }, ...rest] = moves;
    if (to.length === 1) return QUESTIONS.mirror(ns, { source, moves: rest, settled: [...settled, [iid, to[0]]] });
    return askWhich(ns, 'mirror', foeOf(ns.active), source, `${auraOn(ns, iid)?.record?.name ?? "the Aura"} goes to which creature?`, to.map(id => getBF(ns, id)).filter(Boolean), { moves, settled });
  },
  rearrange(ns, { source, who, settled = [] }) {
    for (const { iid, host, name } of creatureAuras(ns).filter(a => !settled.includes(a.iid))) {
      const hosts = newHostsFor(ns, iid).filter(c => c.controller === host.controller);
      if (hosts.length) return askWhich(ns, 'rearrange', who, source, `${name} on ${host.name} goes where?`, hosts, { iid, settled }, "It stays");
    }
    return ns;
  },
  // Pipe. The host only offers what the spell can really be aimed at.
  pipe(ns, { source, who, itemId }) {
    const item = ns.stack.find(i => i.id === itemId);
    const options = item ? retargets(ns, item) : [];
    return options.length ? createPendingChoice(ns, { kind: 'pipe', controller: who, sourceCardId: source.iid, source, itemId, prompt: `${source.name}: ${item.card.name} is aimed at what instead?`, options }) : ns;
  },
  // Unnatural Selection. The answer brings its target and X along.
  freeCast(ns, { source, who, iid }) {
    const card = ns[who].lib.find(c => c.iid === iid);
    return card ? createPendingChoice(ns, { kind: 'freeCast', controller: who, sourceCardId: source.iid, source, iid, prompt: `${source.name}: cast ${card.name} for free?`,
      options: [{ id: "PLAY", label: `Cast ${card.name}` }, { id: "NO", label: "No" }] }) : ns;
  },
  waltz(ns, { source, who }) {
    const songs = ns[who].gy.filter(c => isInst(c) || isSort(c));
    return askWhich(ns, 'waltz', who, source, "exile which card instead of drawing? You can cast it this turn", songs, {}, "Draw a card");
  },

  // -- Spectral Chaos: the cards that ask for a choice --
  // Paxin's Equipment: "you may attach it to any non-wall creature you control."
  equip(ns, { iid }) {
    const gear = getBF(ns, iid);
    const hosts = gear ? ns[gear.controller].bf.filter(c => isCre(c) && !isWall(c) && c.iid !== gear.equipsIid && !isProtectedFromSource(c, gear, ns)) : [];
    return hosts.length ? askWhich(ns, 'equip', gear.controller, gear, "who gets it?", hosts, { iid }, gear.equipsIid ? "Leave it where it is" : "Nobody") : ns;
  },
  // Lucky Number's X, once it is on the battlefield. Nobody is asked.
  setNumber: (ns, { iid, n }) => altered(ns, iid, () => ({ chosenNumber: n })),
  aimDoll: (ns, { source }) => (getBF(ns, source.iid) ? createPendingChoice(ns, {
    kind: 'aimDoll', controller: source.controller, sourceCardId: source.iid, source, prompt: `${source.name}: who suffers with it?`,
    options: [{ id: foeOf(source.controller), label: "Opponent" }, { id: source.controller, label: "You" }, ...everyone(ns).filter(c => isCre(c) && canBeTarget(c, source, ns)).map(c => ({ id: c.iid, label: c.name }))],
  }) : ns),
  // Weakstone, Lucky Number and Spitting Cobra: may they pay for each of these creatures, to untap it?
  wake(ns, { source, waiting }) {
    const [iid, ...rest] = waiting;
    const c = getBF(ns, iid);
    if (!iid) return ns;
    if (!c?.tapped) return QUESTIONS.wake(ns, { source, waiting: rest });
    const price = source.sleepers === "all" ? Math.max(0, getPow(c, ns)) : source.sleepers === "number" ? 2 : 4;
    if (!price) return QUESTIONS.wake(altered(dlog(ns, `${c.name} untaps for nothing (${source.name}).`, "effect"), iid, () => ({ tapped: false })), { source, waiting: rest });
    return askToPay(ns, 'wake', c.controller, source, String(price), `pay {${price}} to untap ${c.name}?`, "Untap it", "Leave it tapped", { waiting });
  },
  // "Each player sacrifices ... Then everything is sacrificed simultaneously." Those in `players` still have to pick.
  tribute(ns, { source, players, picks = [] }) {
    const { is, due: dueOf } = TRIBUTES[source.id];
    const [who, ...rest] = players;
    if (!who) return offered(ns, source, picks);
    const all = ns[who].bf.filter(is);
    const due = dueOf(all.length);
    const left = all.filter(c => !picks.includes(c.iid));
    const missing = due - (all.length - left.length);
    if (missing <= 0 || missing >= left.length) return QUESTIONS.tribute(ns, { source, players: rest, picks: missing > 0 ? [...picks, ...left.map(c => c.iid)] : picks });
    return askWhich(ns, 'tribute', who, source, `sacrifice what?${missing > 1 ? ` (${missing} to go)` : ""}`, left, { players, picks });
  },
  empathy: (ns, { source, who }) => (getBF(ns, source.iid)
    ? askToPay(ns, 'empathy', who, source, "WW", "pay {W}{W}, or it deals 1 damage to everybody?", "Pay {W}{W}", "Let it happen") : ns),
  chainReaction(ns, { source, who, amount }) {
    const near = everyone(ns).filter(c => isCre(c) && getTou(c, ns) < amount && canBeTarget(c, source, ns));
    return near.length ? askWhich(ns, 'chainReaction', who, source, `${amount} damage to which creature?`, near, { amount }) : ns;
  },
  soulitude(ns, { source, who }) {
    const prey = everyone(ns).filter(c => isEnch(c) && canBeTarget(c, source, ns));
    if (!prey.length) return ns;
    const choice = askWhich(ns, 'soulitude', who, source, "pay {G} to destroy an enchantment?", prey, {}, "No");
    return { ...choice, pendingChoice: { ...choice.pendingChoice, options: choice.pendingChoice.options.map(o => (o.id === "NONE" ? o : { ...o, price: "G" })) } };
  },
  landfall(ns, { source, who, picks = [] }) {
    const lands = ns[who].bf.filter(c => isLand(c) && !picks.includes(c.iid));
    if (!lands.length) return SECOND_ANSWERS.landfall(ns, { controller: who, source, picks }, "NONE");
    return askWhich(ns, 'landfall', who, source, `sacrifice which land? (${picks.length} so far)`, lands, { picks }, picks.length ? "Enough" : "None");
  },
  landfallAim(ns, { source, who, left, hits = [] }) {
    const near = everyone(ns).filter(c => isCre(c) && canBeTarget(c, source, ns, true));
    if (!left || !near.length) return shared(ns, source, hits);
    return askWhich(ns, 'landfallAim', who, source, `1 damage to which creature? (${left} to go)`, near, { left, hits });
  },
  // Antiredundancy Coil. The one of each name that has the most to lose isn't asked for.
  redundant(ns, { source, players, settled = [], doomed = [] }) {
    const [who, ...rest] = players;
    if (!who) return offered(ns, source, doomed);
    const next = twinsOf(ns, who).filter(c => !settled.includes(c.iid));
    if (!next.length) return QUESTIONS.redundant(ns, { source, players: rest, settled, doomed });
    const [c] = next;
    return createPendingChoice(ns, {
      kind: 'redundant', controller: who, sourceCardId: source.iid, source, players, settled, doomed, iid: c.iid, prompt: `${source.name}: keep another ${c.name}? (${next.length} to go)`,
      options: [...(ns[who].life > 0 ? [{ id: "LIFE", label: "Pay 1 life" }] : []), { id: "PAY", label: "Pay {1}", price: "1" }, { id: "NO", label: "Sacrifice it" },
        ...(next.length > 1 && ns[who].life >= next.length ? [{ id: "ALL", label: `Pay ${next.length} life for all of them` }] : [])],
    });
  },
  potato(ns, { iid }) {
    const hot = getBF(ns, iid);
    const n = hot?.counters?.CHARGE ?? 0;
    return n ? askToPay(ns, 'potato', hot.controller, hot, String(n), `pay {${n}}, or take ${n} damage?`, `Pay {${n}}`, `Take ${n} damage`, { iid }) : ns;
  },
  ruin(ns, { source, settled = [] }) {
    const own = getBF(ns, source.iid) ? ns[source.controller].bf.filter(c => isCre(c) && !settled.includes(c.iid)) : [];
    if (!own.length) return ns;
    const choice = askWhich(ns, 'ruin', source.controller, source, "whose ruin counter changes?", own, { settled }, "No more");
    return { ...choice, pendingChoice: { ...choice.pendingChoice, options: choice.pendingChoice.options.map((o, i) => (own[i] ? { ...o, label: `${o.label}: ${own[i].counters?.RUIN ? "take it off" : "add one"}` } : o)) } };
  },
  summons(ns, { source, who, pool, first = null }) {
    const cards = ns[foeOf(who)].lib.filter(c => pool.includes(c.iid) && c.iid !== first);
    return cards.length ? askWhich(ns, 'summons', who, source, first ? "and which one does your opponent get?" : "which creature do you get?", cards, { pool, first }) : ns;
  },
};

/** Every Aura on a creature that can move: { iid, name, host, controller }. */
const creatureAuras = state => everyone(state).filter(isCre).flatMap(host => (host.enchantments ?? []).filter(e => e.iid).map(e => ({ iid: e.iid, name: e.name, controller: e.controller, host })));
/** These creatures have to attack this turn, or block, if they are able to. */
function incited(state, source, iids, blocks) {
  if (!iids.length) return state;
  const names = iids.map(iid => getBF(state, iid)?.name).filter(Boolean).join(", ");
  return iids.reduce((s, iid) => (blocks ? altered(s, iid, () => ({ mustBlock: true }))
    : altered(buffed(s, iid, { keywords: [KEYWORDS.HASTE.id] }), iid, () => ({ mustAttack: true, canAttackDespiteDefender: true }))),
  dlog(state, `${source.name}: ${names} must ${blocks ? "block" : "attack"} this turn if able.`, "effect"));
}
/** What Pipe can offer for this spell: { id: "place:target", label }, for each of its targets and each thing of the same kind. */
export function retargets(state, item) {
  const kinds = [isCre, isArt, isLand, isEnch];
  const name = id => (id === "p" || id === "o" ? { p: "You", o: "Opponent" }[id] : getBF(state, id)?.name ?? state.stack.find(i => i.id === id)?.card.name);
  const atAny = /any target|creature or player|player or creature/i.test(item.card.text ?? "");
  return (item.targets ?? []).flatMap((was, i) => {
    const old = getBF(state, was);
    const isPlayer = was === "p" || was === "o";
    const fits = c => (old && !(atAny && isCre(old)) ? kinds.some(is => is(old) && is(c)) : (isPlayer ? atAny : Boolean(old)) && isCre(c));
    const permanents = isPlayer || old ? everyone(state).filter(c => fits(c) && canBeTarget(c, item.card, state, true)).map(c => c.iid) : [];
    const others = [...(isPlayer || (atAny && old) ? ["p", "o"] : []), ...permanents, ...(isPlayer || old ? [] : state.stack.filter(x => x.id !== item.id).map(x => x.id))];
    return others.filter(id => !item.targets.includes(id)).map(id => ({ id: `${i}:${id}`, label: `${name(id)}${item.targets.length > 1 ? ` instead of ${name(was)}` : ""}` }));
  });
}
/** A card that this player may play from exile: with Brainwash, or this turn with Graveyard Waltz. */
export const lentCards = (state, who) => ["p", "o"].flatMap(w => (state[w].exile ?? []).filter(c => c.playBy === who && !(c.playTurn < state.turn)));
function playedFromExile(state, action) {
  const card = lentCards(state, action.who).find(c => c.iid === action.iid);
  return card ? playedFrom(state, ["p", "o"].find(w => state[w].exile.includes(card)), "exile", card, action) ?? state : state;
}
/** Plays a card that isn't in the player's hand, as `action` says. Null if the rules don't allow it. */
function playedFrom(state, zoneOf, zone, card, action, change = {}) {
  const { who } = action;
  const { playBy, playTurn, ...rest } = card;
  const held = { ...state, [zoneOf]: { ...state[zoneOf], [zone]: state[zoneOf][zone].filter(c => c.iid !== card.iid) } };
  const inHand = { ...held, [who]: { ...held[who], hand: [...held[who].hand, { ...rest, controller: who, ...(zoneOf !== who && { owner: zoneOf }), ...(playTurn && { exiledInstead: true }), ...change }] } };
  const played = reduceAction(inHand, action);
  return played[who].hand.some(c => c.iid === card.iid) ? null : played;
}

/** What each player has to give up, by the card's id: how many (`due`, of so many) of what (`is`). */
export const TRIBUTES = {
  entropys_little_helper: { is: c => !c.isToken, due: n => Math.min(n, 1) },
  population_control: { is: c => isCre(c), due: n => Math.ceil(n / 2), gainPower: true },
  psychic_storm: { is: () => true, due: n => Math.ceil(n / 2) },
};
/** Both players sacrifice what they picked, at once. */
function offered(state, source, iids) {
  const given = iids.map(iid => getBF(state, iid)).filter(Boolean);
  if (!given.length) return state;
  const noted = { ...state, turnState: { ...state.turnState, sacrificedIids: [...(state.turnState.sacrificedIids || []), ...iids] } };
  const gone = given.reduce((s, c) => (getBF(s, c.iid) ? dlog(zMove(s, c.iid, c.controller, c.controller, "gy"), `${source.name}: ${c.controller} sacrifices ${c.name}.`, "death") : s), noted);
  if (!TRIBUTES[source.id]?.gainPower) return gone;
  return ["p", "o"].reduce((s, w) => {
    const power = given.filter(c => c.controller === w).reduce((sum, c) => sum + Math.max(0, getPow(c, state)), 0);
    return power ? gainsLife(s, w, power, source) : s;
  }, gone);
}
/** The permanents of this player that share their name with one that they keep. What is worth least comes first. */
export function twinsOf(state, who) {
  const plain = c => (c.enchantments?.length ? 4 : 0) + (c.tapped ? 0 : 1) + Object.values(c.counters ?? {}).reduce((a, b) => a + b, 0);
  return [...new Set(state[who].bf.map(c => c.name))].flatMap(name => state[who].bf.filter(c => c.name === name).sort((a, b) => plain(a) - plain(b)).slice(0, -1));
}
/** Deals 1 damage for each entry of `iids`, all at the same time. */
function shared(state, source, iids) {
  const meta = { sourceIid: source.iid, sourceType: inferSourceType(source), sourceCard: source };
  return checkDeath([...new Set(iids)].reduce((s, iid) => (getBF(s, iid) ? hurtCreature(s, iid, iids.filter(x => x === iid).length, source.name, meta, { settle: false }) : s), state));
}

function nextInEureka(state, { source, first, who, put }) {
  if (who === first) return askLater(state, 'eureka', { source, first, who: foeOf(who), put });
  return put ? askLater(state, 'eureka', { source, first, who: first, put: false }) : state;
}

const SECOND_ANSWERS = {
  halfdane(ns, { sourceCardId: iid }, id) {
    const model = getBF(ns, id);
    if (!model) return ns;
    const [setPower, setToughness] = [getPow(model, ns), getTou(model, ns)];
    return checkDeath(dlog(changedForGood(ns, iid, { layer: "7b", setPower, setToughness }, 'halfdane'), `Halfdane takes the size of ${model.name}: ${setPower}/${setToughness}.`, "effect"));
  },
  johan: (ns, { sourceCardId: iid }, id) => (id === "YES" ? dlog(buffed(ns, iid, { staysBack: true, scope: "combat" }), "Johan stays back. Attacking doesn't tap the others.", "effect") : ns),
  spuzzem(ns, { sourceCardId: iid, source }, id) {
    const artifact = getBF(ns, id);
    return artifact ? altered(destroyIfAble(ns, artifact, source), iid, () => ({ preventCombatDamageDealt: true })) : ns;
  },
  effigy: (ns, { source, amount }, id) => (getBF(ns, id) ? hurtCreature(ns, id, amount, source.name, { sourceIid: source.iid, sourceType: 'creature', sourceCard: source }) : ns),
  spit(ns, choice, id) {
    const paid = paidFor(ns, choice, id);
    const quick = { keywords: [KEYWORDS.FIRST_STRIKE.id] };
    if (paid) return dlog(buffed(paid, choice.sourceCardId, quick), `${choice.source.name} gains first strike.`, "effect");
    return foesOf(ns, choice.sourceCardId).reduce((s, iid) => buffed(s, iid, quick), dlog(ns, `The foes of ${choice.source.name} gain first strike.`, "effect"));
  },
  puppet(ns, choice, id) {
    const paid = paidFor(ns, choice, id);
    const { controller: who, source } = choice;
    return paid ? dlog(zMove(paid, source.iid, who, who, "hand"), `${source.name} returns to ${who}'s hand.`, "effect") : ns;
  },
  reincarnate(ns, { source, owner }, id) {
    const body = ns[owner].gy.find(c => c.iid === id);
    return body ? zMove(dlog(ns, `${source.name} returns ${body.name}.`, "effect"), id, owner, owner, "bf") : ns;
  },
  dreamCoat(ns, { source, controller: who, iid, colors }, id) {
    const all = id === "DONE" ? colors : colors + id;
    if (id !== "DONE" && all.length < 5) return askLater(ns, 'dreamCoat', { source, who, iid, colors: all });
    return getBF(ns, iid) ? dlog(changedForGood(ns, iid, { layer: 5, setColor: all }), `${getBF(ns, iid).name} becomes ${[...all].map(c => COLOR_WORDS[c]).join(" and ")}.`, "effect") : ns;
  },

  chains(ns, { controller: who, source, left, followUps, chained }, id) {
    return performDraws(discardCard(ns, who, id, { cause: "effect", sourceName: source.name }), who, left, followUps, chained + 1);
  },
  martyr(ns, { source, controller: who, iids }, id) {
    const all = id === "ALL" ? [...iids, ...ns[who].bf.filter(isCre).map(c => c.iid)] : id === "NONE" ? iids : [...iids, id];
    if (id !== "NONE" && id !== "ALL") return askLater(sworn(ns, who, all), 'martyr', { source, who, iids: all });
    return sworn(ns, who, all);
  },
  moveAura: (ns, { iid }, id) => dlog(moveAuraTo(ns, iid, id), `${getBF(ns, iid)?.name ?? "The Aura"} moves to ${getBF(ns, id).name}.`, "effect"),
  sayers(ns, { owner, source, options }, id) {
    const seen = ns[owner].lib.filter(c => options.some(o => o.id === c.iid));
    const rest = seen.filter(c => c.iid !== id);
    return dlog({ ...ns, [owner]: { ...ns[owner], lib: [...seen.filter(c => c.iid === id), ...ns[owner].lib.filter(c => !seen.includes(c))], gy: [...ns[owner].gy, ...rest] } },
      `${source.name} puts ${rest.length} card(s) from ${owner}'s library into the graveyard.`, "effect");
  },
  reform(ns, { iid, as }, id) {
    const model = getBF(ns, id);
    if (!model || !getBF(ns, iid)) return ns;
    const turned = applyPermanentCopy(ns, iid, model, COPIERS[as]).state;
    return checkLegendRule(checkDeath(recomputeTypeEffects(dlog(turned, `${getBF(ns, iid).name} becomes a copy of ${model.name}.`, "effect"))));
  },
  polymorph: (ns, { source, iid }, id) => (getBF(ns, iid) && getBF(ns, id) ? polymorphed(ns, source, iid, getBF(ns, id)) : ns),
  stunt: (ns, { source, controller: who, iid }, id) => (getBF(ns, iid) ? doubled(ns, source, who, iid, id) : ns),
  enqueue: (ns, { source, players, order }, id) => askLater(ns, 'enqueue', { source, players, order: [...order, id] }),
  oathPrice: (ns, { source, controller: who, left }, id) => askLater(dlog(zMove(ns, id, who, who, "gy"), `${source.name}: ${who} sacrifices ${getBF(ns, id).name}.`, "effect"), 'oathPrice', { source, who, left: left - 1 }),
  copyHost(ns, { iid }, id) {
    const copy = getBF(ns, iid);
    return copy ? playedAnew(ns, copy, [id]) : ns;
  },
  toll(ns, choice, id) {
    const { iid, amount, controller: who, source } = choice;
    const host = getBF(ns, iid);
    if (!host) return ns;
    const life = Number(id);
    const paid = id === "NO" ? null : life === amount ? ns : paidFor(ns, choice, id);
    return paid ? loseLife(dlog(paid, `${source.name}: ${who} pays for ${host.name}.`, "effect"), who, life, source.name)
      : dlog(zMove(ns, iid, who, who, "gy"), `${host.name} is sacrificed.`, "death");
  },
  ransom(ns, choice, id) {
    const { iid, controller: who } = choice;
    const jail = getBF(ns, iid);
    if (!jail) return ns;
    const paid = paidFor(ns, choice, id);
    if (paid) return dlog(paid, `${who} pays {2} for ${jail.name}.`, "effect");
    if (who === jail.controller) return askLater(ns, 'ransom', { iid, who: foeOf(who) });
    return dlog(zMove(ns, iid, jail.controller, jail.controller, "gy"), `${jail.name} is sacrificed.`, "death");
  },
  skull: (ns, { controller: who, source, amount }, id) => (id === "YES"
    ? dlog({ ...ns, [who]: { ...ns[who], mana: { ...ns[who].mana, U: (ns[who].mana.U || 0) + amount } } }, `${source.name}: ${who} gets +${amount}U.`, "mana") : ns),
  demonToll(ns, { controller: who, source }, id) {
    const prey = getBF(ns, id);
    if (!prey) return burn(ns, source, who, 5);
    const noted = { ...ns, turnState: { ...ns.turnState, sacrificedIids: [...(ns.turnState.sacrificedIids || []), id] } };
    return dlog(zMove(noted, id, who, who, "gy"), `${who} sacrifices ${prey.name} to ${source.name}.`, "death");
  },
  greatToll(ns, { controller: who, source, landIid }, id) {
    if (!getBF(ns, id)) return burn(ns, source, who, 11);
    if (!landIid) return askLater(ns, "greatToll", { source, who, landIid: id });
    const given = [landIid, id].map(iid => getBF(ns, iid)).filter(Boolean);
    const noted = { ...ns, turnState: { ...ns.turnState, sacrificedIids: [...(ns.turnState.sacrificedIids || []), ...given.map(c => c.iid)] } };
    return given.reduce((s, c) => (getBF(s, c.iid) ? zMove(s, c.iid, who, who, "gy") : s), dlog(noted, `${who} sacrifices ${given.map(c => c.name).join(" and ")} to ${source.name}.`, "death"));
  },
  // The last one loses it, which can be its end.
  guardOne: (ns, { source }, id) => (getBF(ns, source.iid) && getBF(ns, id)
    ? checkDeath(altered(dlog(ns, `${source.name} shields ${getBF(ns, id).name}.`, "effect"), source.iid, () => ({ shieldsIid: id }))) : ns),
  whiteDoom(ns, { controller: who, source }, id) {
    const given = getBF(ns, id);
    if (!given) return ns;
    const noted = { ...ns, turnState: { ...ns.turnState, sacrificedIids: [...(ns.turnState.sacrificedIids || []), id] } };
    return askLater(gainsLife(dlog(zMove(noted, id, who, who, "gy"), `${source.name}: ${who} sacrifices ${given.name}.`, "effect"), who, 1, source), 'whiteDoom', { source, who });
  },
  shift(ns, { controller: who, source, left }, id) {
    const after = dlog({ ...ns, [who]: { ...ns[who], mana: { ...ns[who].mana, [id]: (ns[who].mana[id] || 0) + 1 } } }, `${source.name} adds {${id}} for ${who}.`, "mana");
    return left > 1 ? askLater(after, 'shift', { source, who, left: left - 1 }) : after;
  },
  healingDrop(ns, { controller: who, source, left }, id) {
    const after = MORE_EFFECTS.preventDamageX(ns, { card: source, tgt: id, target: getBF(ns, id), xVal: 1 });
    return left > 1 ? askLater(after, 'healingDrop', { source, who, left: left - 1 }) : after;
  },
  moveSanctuary: (ns, { iid }, id) => (getBF(ns, id) ? SECOND_ANSWERS.moveAura(ns, { iid }, id) : ns),
  wardColor(ns, { iid }, id) {
    const { host } = auraOn(ns, iid) ?? {};
    return host ? dlog(altered(ns, host.iid, c => ({ enchantments: c.enchantments.map(e => (e.iid === iid ? { ...e, mod: { ...e.mod, protection: [id] } } : e)) })),
      `${host.name} has protection from ${COLOR_WORDS[id]}.`, "effect") : ns;
  },
  eureka(ns, { controller: who, source, first, put }, id) {
    const card = ns[who].hand.find(c => c.iid === id);
    const after = card ? zMove(dlog(ns, `${source.name}: ${who} puts ${card.name} onto the battlefield.`, "effect"), id, who, who, "bf") : ns;
    return nextInEureka(after, { source, first, who, put: put || Boolean(card) });
  },
  newBlock: (ns, { blId }, id) => (getBF(ns, id) ? dlog(blockAnew(ns, { [blId]: [id] }), `${getBF(ns, blId).name} now blocks ${getBF(ns, id).name}.`, "effect") : ns),
  juxtapose: (ns, { controller, source, who, step, picks }, id) => QUESTIONS.juxtapose(ns, { source, who, step, picks: { ...picks, [controller]: id } }),
  metamorphosis: (ns, { controller: who, source, amount }, id) => dlog( // SIMPLIFICATION: this mana pays for anything, not only for creature spells.
    { ...ns, [who]: { ...ns[who], mana: { ...ns[who].mana, [id]: (ns[who].mana[id] || 0) + amount } } }, `${source.name} adds {${id}} x${amount} for ${who}.`, "mana"),
  stitch(ns, { source, controller: who, left }, id) {
    const after = addCounters(ns, source.iid, id, 1);
    return left > 1 ? askLater(after, 'stitch', { source, who, left: left - 1 }) : after;
  },
  payToEnter(ns, { source, controller: who }, id) {
    const n = Number(id);
    const sized = altered(ns, source.iid, () => ({ chosenNumber: n }));
    if (source.effect !== "fellForests") return dlog(loseLife(sized, who, n, source.name), `${source.name} is ${n}/${n}.`, "effect");
    // Those that are nothing but a Forest go first.
    const forests = ns[who].bf.filter(c => isLandOf(c, "Forest") && !c.tapped).sort((a, b) => landColors(a, ns).length - landColors(b, ns).length || Boolean(a.enchantments?.length) - Boolean(b.enchantments?.length));
    return dlog(forests.slice(0, n).reduce((s, c) => zMove(s, c.iid, who, who, "gy"), sized), `${source.name} takes ${n} Forest(s) and is ${n}/${n}.`, "effect");
  },
  nameAndDiscard(ns, { controller: who, source, x }, id) {
    const foe = foeOf(who);
    const shown = shuffle(ns[foe].hand).slice(0, x);
    const after = dlog(ns, `${source.name} names ${id}. ${foe} reveals ${shown.map(c => c.name).join(", ")}.`, "effect");
    return shown.filter(c => c.name === id).reduce((s, c) => discardCard(s, foe, c.iid, { cause: "effect", sourceName: source.name }), after);
  },
  prometheus: (ns, { controller: who, source, owner }, id) => (id === "BURY" && ns[owner].lib.length
    ? zMove(dlog(ns, `${source.name} puts ${ns[owner].lib[0].name} into the graveyard.`, "effect"), ns[owner].lib[0].iid, owner, owner, "gy")
    : dlog(ns, `${source.name}: ${who} looks at a card and puts it back.`, "effect")),
  riddle(ns, { controller: who, source }, id) {
    const [top] = ns[who].lib;
    const right = top.name === id;
    return zMove(dlog(ns, `${source.name}: ${who} names ${id} and reveals ${top.name}.`, "effect"), top.iid, who, who, right ? "hand" : "gy");
  },
  holdUp(ns, choice, id) {
    const paid = paidFor(ns, choice, id);
    const { source, who, iid } = choice;
    if (paid) return dlog(paid, `${choice.controller} pays {2} and keeps ${getBF(ns, iid)?.name}.`, "effect");
    if (!getBF(ns, source.iid) || !getBF(ns, iid)) return ns;
    return dlog(changeControl(ns, iid, who, { grantorIid: source.iid, condition: "whileGrantorStays" }), `${source.name} takes ${getBF(ns, iid).name}.`, "effect");
  },
  gauntlets(ns, { source, iid }, id) {
    const [taken, given] = [getBF(ns, iid), getBF(ns, id)];
    if (!taken || !given) return ns;
    const swapped = dlog(exchange(ns, given, taken), `${source.name}: ${given.name} and ${taken.name} change sides.`, "effect");
    return checkDeath([iid, id].flatMap(on => (getBF(swapped, on).enchantments ?? []).map(aura => ({ on, aura })))
      .reduce((s, { on, aura }) => (getBF(s, on) ? destroyAura(s, getBF(s, on), aura) : s), swapped));
  },
  wand: (ns, { controller: who, source, iid, amount }, id) => (id === "LIFE"
    ? loseLife(ns, who, amount, source.name) : discardCard(ns, who, iid, { cause: "effect", sourceName: source.name })),
  swapBlockers: (ns, { iid }, id) => dlog(blockAnew(ns, { [iid]: blocksOf(ns, id), [id]: blocksOf(ns, iid) }), `${getBF(ns, iid).name} and ${getBF(ns, id).name} trade places.`, "effect"),
  // The answer also names the target, `tgt`. SIMPLIFICATION: what the spell asks as it resolves is up to its own caster.
  command(ns, { controller: who, source }, id, action) {
    const foe = foeOf(who);
    const card = ns[foe].hand.find(c => c.iid === id);
    const played = playCommanded(dlog(ns, `${source.name}: ${foe} has to play ${card.name}.`, "effect"), foe, card, action);
    return played ?? dlog(ns, `${source.name}: ${foe} can't play ${card.name}.`, "effect");
  },
  giveUpLand: (ns, { controller: who, source }, id) => dlog(zMove(ns, id, who, who, "gy"), `${source.name}: ${who} sacrifices ${getBF(ns, id).name}.`, "effect"),
  willow(ns, choice, id) {
    const paid = paidFor(ns, choice, id);
    const kind = choice.counter ?? "P1P1";
    return paid && getBF(paid, choice.source.iid) ? dlog(addCounters(paid, choice.source.iid, kind, 1), `${choice.source.name} gets a ${kind === "P0P1" ? "+0/+1" : "+1/+1"} counter.`, "effect") : ns;
  },
  fizzle: (ns, { controller: who, source, left }, id) => askLater(dlog(zMove(ns, id, who, who, "gy"), `${source.name}: ${who} sacrifices ${getBF(ns, id).name}.`, "effect"), 'fizzle', { source, who, left: left - 1 }),
  lore(ns, { iid, toughness }, id) {
    if (!getBF(ns, iid)) return ns;
    const buff = id === "POWER" ? { power: 1, toughness: 0 } : { power: 0, toughness };
    return dlog(buffed(ns, iid, buff), `${getBF(ns, iid).name} gets +${buff.power}/+${buff.toughness} until end of turn.`, "effect");
  },
  parch(ns, { controller: who, source, left }, id) {
    const land = getBF(ns, id);
    if (!land) return ns;
    const dry = altered(tapPermanent(ns, land.controller, id), id, () => ({ parched: true }));
    return askLater(dlog(dry, `${source.name} dries up ${land.name}.`, "effect"), 'parch', { source, who, left: left - 1 });
  },
  terramorph: (ns, { source }, id) => (getBF(ns, source.iid) ? recomputeTypeEffects(altered(dlog(ns, `${source.name} becomes a ${id}.`, "effect"), source.iid, () => ({ isNow: id }))) : ns),
  chooseSize(ns, { source }, id) {
    const n = Number(id);
    return getBF(ns, source.iid) ? checkDeath(dlog(altered(ns, source.iid, () => ({ chosenNumber: n })), `${source.name} is ${n}/${source.sizes - n} now.`, "effect")) : ns;
  },
  tinkerer(ns, choice, id) {
    const paid = paidFor(ns, choice, id);
    return paid ? drawD(dlog(paid, `${choice.source.name}: ${choice.controller} draws a card.`, "draw"), choice.controller) : ns;
  },
  imprison(ns, choice, id) {
    const paid = paidFor(ns, choice, id);
    const { source, iid, itemId } = choice;
    const held = getBF(ns, iid);
    if (!paid) return dlog(destroyPermanent(ns, getBF(ns, source.iid), source, null), `${source.name} breaks.`, "effect");
    if (itemId) return dlog({ ...paid, stack: paid.stack.filter(i => i.id !== itemId) }, `${source.name} counters the ability of ${held.name}.`, "effect");
    return dlog(outOfCombat(tapPermanent(paid, held.controller, iid), iid), `${source.name} takes ${held.name} out of combat.`, "effect");
  },

  // -- Spectral Chaos: the hard cards --
  betrayed(ns, { iid }, id) {
    const guard = getBF(ns, id);
    const blocked = guard ? reduceAction(ns, { type: "DECLARE_BLOCKER", blId: id, attId: iid }) : ns;
    return guard ? askLater(dlog(blocked, `${guard.name} blocks ${getBF(ns, iid).name}.`, "combat"), 'betrayed', { iid }) : ns;
  },
  battleSwap(ns, { source, iid }, id) {
    if (!getBF(ns, iid)) return ns;
    if (ns.attackers.includes(iid)) return tradeBlockers(dlog(ns, `${source.name}: ${getBF(ns, iid).name} and ${getBF(ns, id).name} trade places.`, "effect"), iid, id);
    const free = stillBlocked(ns, iid);
    return id === "NONE" ? dlog(free, `${source.name}: ${getBF(ns, iid).name} leaves combat.`, "effect")
      : blockAnew(dlog(free, `${source.name}: ${getBF(ns, iid).name} blocks ${getBF(ns, id).name} instead.`, "effect"), { [iid]: [id] });
  },
  incite: (ns, { controller: who, source, side, blocks, picks }, id) => (getBF(ns, id)
    ? askLater(ns, 'incite', { source, who, side, blocks, picks: [...picks, id] }) : incited(ns, source, picks, blocks)),
  mirror: (ns, { source, moves: [{ iid }, ...moves], settled }, id) => askLater(ns, 'mirror', { source, moves, settled: [...settled, [iid, id]] }),
  rearrange: (ns, { controller: who, source, iid, settled }, id) => askLater(getBF(ns, id) ? SECOND_ANSWERS.moveAura(ns, { iid }, id) : ns, 'rearrange', { source, who, settled: [...settled, iid] }),
  pipe(ns, { source, itemId }, id) {
    const [place, ...to] = id.split(":");
    const target = to.join(":");
    return dlog({ ...ns, stack: ns.stack.map(i => (i.id === itemId ? { ...i, targets: i.targets.map((t, n) => (n === Number(place) ? target : t)) } : i)) },
      `${source.name} aims ${ns.stack.find(i => i.id === itemId).card.name} at ${getBF(ns, target)?.name ?? target}.`, "effect");
  },
  freeCast(ns, { controller: who, source, iid }, id, { tgt, tgt2, xVal = 0 }) {
    const card = ns[who].lib.find(c => c.iid === iid);
    if (!card || id !== "PLAY") return ns;
    const cast = playedFrom(ns, who, "lib", card, { type: "CAST_SPELL", who, iid, tgt, tgt2, xVal, commanded: true, free: true });
    return cast ?? dlog(zMove(ns, iid, who, who, "gy"), `${source.name}: ${card.name} can't be played and goes to the graveyard.`, "effect");
  },
  waltz(ns, { controller: who, source }, id) {
    const card = ns[who].gy.find(c => c.iid === id);
    if (!card) return drawForTurn(ns, who, false, true);
    const gone = zMove(dlog(ns, `${source.name}: ${who} exiles ${card.name} instead of drawing.`, "effect"), id, who, who, "exile");
    return drawForTurn(lentTo(gone, id, who, { playTurn: ns.turn }), who, false, null);
  },

  // Whoever loses it can die of that.
  equip: (ns, { iid }, id) => (getBF(ns, iid) && getBF(ns, id)
    ? checkDeath(recomputeTypeEffects(altered(dlog(ns, `${getBF(ns, iid).name} goes to ${getBF(ns, id).name}.`, "effect"), iid, () => ({ equipsIid: id })))) : ns),
  aimDoll: (ns, { source }, id) => altered(dlog(ns, `${source.name} is made to look like ${getBF(ns, id)?.name ?? id}.`, "effect"), source.iid, () => ({ hexesIid: id })),
  wake(ns, choice, id) {
    const [iid, ...waiting] = choice.waiting;
    const paid = paidFor(ns, choice, id);
    const after = paid ? altered(dlog(paid, `${choice.controller} pays to untap ${getBF(ns, iid)?.name} (${choice.source.name}).`, "mana"), iid, () => ({ tapped: false })) : ns;
    return waiting.length ? askLater(after, 'wake', { source: choice.source, waiting }) : after;
  },
  tribute: (ns, { source, players, picks }, id) => askLater(ns, 'tribute', { source, players, picks: [...picks, id] }),
  empathy(ns, choice, id) {
    const paid = paidFor(ns, choice, id);
    return paid ? dlog(paid, `${choice.controller} pays {W}{W} for ${choice.source.name}.`, "mana") : hurtEveryone(ns, isCre, 1, choice.source);
  },
  chainReaction: (ns, { source, amount }, id) => (getBF(ns, id) ? hurtCreature(ns, id, amount, source.name, { sourceIid: source.iid, sourceType: inferSourceType(source), sourceCard: source }) : ns),
  soulitude(ns, choice, id) {
    const paid = getBF(ns, id) && paidFor(ns, choice, id);
    return paid ? destroyIfAble(paid, getBF(paid, id), choice.source) : ns;
  },
  landfall(ns, { controller: who, source, picks }, id) {
    if (getBF(ns, id)) return askLater(ns, 'landfall', { source, who, picks: [...picks, id] });
    return picks.length ? askLater(offered(ns, source, picks), 'landfallAim', { source, who, left: picks.length }) : ns;
  },
  landfallAim: (ns, { controller: who, source, left, hits }, id) => (left > 1
    ? askLater(ns, 'landfallAim', { source, who, left: left - 1, hits: [...hits, id] }) : shared(ns, source, [...hits, id])),
  redundant(ns, choice, id) {
    const { controller: who, source, players, iid } = choice;
    const rest = twinsOf(ns, who).filter(c => !choice.settled.includes(c.iid)).map(c => c.iid);
    const paid = id === "ALL" ? loseLife(ns, who, rest.length, source.name) : id === "LIFE" ? loseLife(ns, who, 1, source.name) : paidFor(ns, choice, id);
    const settled = [...choice.settled, ...(id === "ALL" ? rest : [iid])];
    return askLater(paid ?? ns, 'redundant', { source, players, settled, doomed: paid ? choice.doomed : [...choice.doomed, iid] });
  },
  potato(ns, choice, id) {
    const paid = paidFor(ns, choice, id);
    const { controller: who, iid } = choice;
    const hot = getBF(ns, iid);
    if (paid || !hot) return paid ? dlog(paid, `${who} pays to hold on to ${choice.source.name}.`, "mana") : ns;
    const burnt = hurt(ns, who, hot.counters.CHARGE, hot.name, { sourceIid: iid, sourceType: inferSourceType(hot), sourceCard: hot });
    return destroyPermanent(burnt, getBF(burnt, iid), hot, `${hot.name} is destroyed.`);
  },
  ruin(ns, { source, settled }, id) {
    const own = getBF(ns, id);
    if (!own) return ns;
    const after = dlog(addCounters(ns, id, "RUIN", own.counters?.RUIN ? -1 : 1), `${own.name} ${own.counters?.RUIN ? "loses its" : "gets a"} ruin counter.`, "effect");
    return askLater(after, 'ruin', { source, settled: [...settled, id] });
  },
  summons(ns, { controller: who, source, pool, first }, id) {
    if (!first) return askLater(ns, 'summons', { source, who, pool, first: id });
    return summoned(ns, source, who, [[first, who], [id, foeOf(who)]]);
  },
};
/** Marks a card in exile that `who` may play from there. */
const lentTo = (state, iid, who, more = {}) => ["p", "o"].reduce((s, w) => ({ ...s, [w]: { ...s[w], exile: (s[w].exile ?? []).map(c => (c.iid === iid ? { ...c, playBy: who, ...more } : c)) } }), state);
/** Takes a blocker out of combat. What it blocked stays blocked (CR 509.1h). See isBlocked. */
const stillBlocked = (state, iid) => outOfCombat({ ...state, turnState: { ...state.turnState, stayBlocked: [...(state.turnState.stayBlocked ?? []), ...blocksOf(state, iid)] } }, iid);
/** Battle Swap: whoever blocks one of these two attackers blocks the other one now. */
function tradeBlockers(state, a, b) {
  const other = attId => ({ [a]: b, [b]: a })[attId] ?? attId;
  const swapped = blocks => Object.fromEntries(Object.entries(blocks ?? {}).map(([blId, att]) => [blId, Array.isArray(att) ? att.map(other) : other(att)]));
  const ns = { ...state, blockers: swapped(state.blockers), ...(state.alsoBlocks && { alsoBlocks: swapped(state.alsoBlocks) }),
    ...(state.turnState.stayBlocked && { turnState: { ...state.turnState, stayBlocked: state.turnState.stayBlocked.map(other) } }) };
  return Object.entries(ns.blockers).reduce((s, [blId, attId]) => (getBF(s, blId)?.blocking ? altered(s, blId, () => ({ blocking: attId })) : s), ns);
}
/** Unruly Summons: each of these creatures goes from the opponent's library to a player. The library is shuffled. */
function summoned(state, source, who, pairs) {
  const foe = foeOf(who);
  const there = pairs.reduce((s, [iid, to]) => zMove(dlog(s, `${source.name}: ${s[foe].lib.find(c => c.iid === iid).name} goes to ${to}.`, "effect"), iid, foe, to, "bf"), state);
  return { ...there, [foe]: { ...there[foe], lib: shuffle(there[foe].lib) } };
}
const sworn = (state, who, iids) => ({ ...state, turnState: { ...state.turnState, martyrs: [...(state.turnState.martyrs ?? []).filter(m => m.who !== who), { who, iids: [...new Set(iids)] }] } });

/** What the answer to a question from above does, by the kind of the pendingChoice. The state no longer has the question. */
const MORE_ANSWERS = {
  cleansing(ns, { controller: who, source, saved, waiting }, id) {
    if (id === "DONE") return askCleansing(ns, { source, saved, waiting: waiting.slice(1) });
    return askCleansing(loseLife(ns, who, 1, source.name), { source, saved: [...saved, id], waiting });
  },
  recall: (ns, choice, id) => askRecall(ns, { ...choice, left: choice.left - 1, picked: [...choice.picked, id] }),
  putFromHand(ns, { controller: who, source }, id) {
    const card = ns[who].hand.find(c => c.iid === id);
    return card ? zMove(dlog(ns, `${source.name}: ${who} puts ${card.name} onto the battlefield.`, "effect"), id, who, who, "bf") : ns;
  },
  preacher(ns, { source, taker }, id) {
    const taken = changeControl(ns, id, taker, { grantorIid: source.iid, condition: "whileGrantorTapped" });
    return dlog(taken, `${source.name} takes control of ${getBF(taken, id)?.name}.`, "effect");
  },
  ...SECOND_ANSWERS,
};

// What a card does because of something that happens, when its triggeredAbilities can't say it. By the card's id.

/** `card` has just died. It was under `who`, and its card is in the graveyard of `owner`. */
function whenCreatureDies(state, card, who, owner) {
  const hits = (state.turnState.creatureHits ?? []).filter(h => h.on === card.iid);
  let ns = noteKillers(state, hits);
  // Ophion: "When that token dies, put the creature from exile into its owner's graveyard."
  if (card.isToken && card.tokenId === "ophion_zombie" && card.sourceIid) ns = trigger(ns, { card, controller: who, run: 'loseVault' }, { iids: [card.sourceIid] });
  // Axelrod Gunnarson: "Whenever a creature dealt damage by Axelrod Gunnarson this turn dies ..." SIMPLIFICATION: the player is always the opponent.
  for (const axelrod of everyone(state).filter(c => c.id === "axelrod_gunnarson" && !c.abilitiesLost && hits.some(h => h.by === c.iid))) {
    ns = trigger(ns, { card: axelrod, controller: axelrod.controller, run: 'axelrod', targets: [foeOf(axelrod.controller)] }, { source: axelrod, who: axelrod.controller });
  }
  for (const shriek of (state.turnState.shrieks ?? []).filter(x => hits.some(h => h.by === x.card.iid))) ns = triggerDamage(ns, shriek.card, shriek.who, shriek.who, -1);
  if (!card.abilitiesLost && card.id === "blazing_effigy") {
    const fuel = hits.filter(h => h.name === "Blazing Effigy" && h.by !== card.iid).reduce((sum, h) => sum + h.amount, 0);
    ns = trigger(ns, { card, controller: who, run: 'effigy' }, { source: card, who, amount: 3 + fuel });
  }
  // Frumious Bandersnatch: "When Frumious Bandersnatch dies, if it was dealt combat damage this turn ..."
  if (!card.abilitiesLost && card.deathBurst && hits.some(h => h.combat)) {
    const foes = (state.turnState.fights ?? []).flatMap(f => (f.attId === card.iid ? [f.blId] : f.blId === card.iid ? [f.attId] : []));
    ns = trigger(ns, { card, controller: who, run: 'deathBurst' }, { source: card, iids: [...new Set(foes)] });
  }
  // Soul Gate: "Whenever a creature dies, you gain 1 life." Lifegiver: "Whenever Lifegiver dies or is regenerated, you gain 2 life."
  for (const gate of everyone(state).filter(c => c.lifePerDeath && !c.abilitiesLost)) ns = triggerDamage(ns, gate, gate.controller, gate.controller, -gate.lifePerDeath);
  if (!card.abilitiesLost && card.lifeWhenGone) ns = triggerDamage(ns, card, who, who, -card.lifeWhenGone);
  // Empathy, Chain Reaction and Soulitude ask the controller of the creature that died.
  for (const c of everyone(state).filter(x => x.onAnyDeath && !x.abilitiesLost)) {
    ns = trigger(ns, { card: c, controller: c.controller, run: c.onAnyDeath, event: 'ON_CREATURE_DIES' }, { source: c, who, amount: getTou({ ...card, damage: 0 }, state) });
  }
  for (const source of everyone(state).filter(c => c.id === "efficiency" && !c.abilitiesLost)) ns = wastedOn(ns, source, card, hits, state);
  // Paxin's Helm, Armor, Shield and Sword: "If equipped creature dies, destroy" it.
  for (const gear of gearOf(state, card.iid).filter(g => g.fragile)) {
    ns = trigger(ns, { card: gear, controller: gear.controller, run: 'destroy' }, { iid: gear.iid, source: gear, message: `${gear.name} is destroyed along with ${card.name}.` });
  }
  // Wailing Banshee and Moaning Banshee
  if (!card.abilitiesLost && card.lastWail) ns = trigger(ns, { card, controller: who, run: 'burnEverybody' }, { source: card, amount: card.lastWail });
  if (!card.abilitiesLost && card.id === "brine_hag" && hits.length) ns = trigger(ns, { card, controller: who, run: 'brineHag' }, { source: card, iids: [...new Set(hits.map(h => h.by))] });
  for (const aura of (card.enchantments ?? []).filter(e => e.mod?.puppetMaster)) {
    ns = trigger(ns, { card: auraCard(aura), controller: aura.controller, run: 'puppetMaster' }, { source: auraCard(aura), iid: card.iid, owner });
  }
  // Reincarnation: "When that creature dies this turn ..."
  for (const { reincarnation } of (card.eotBuffs ?? []).filter(b => b.reincarnation)) {
    ns = trigger(ns, { card: reincarnation.source, controller: reincarnation.who, run: 'reincarnate' }, { ...reincarnation, owner });
  }
  return ns;
}

/** Efficiency: the damage beyond what killed `card` goes back to whoever dealt it. The last damage is what was too much. */
function wastedOn(state, source, card, hits, before) {
  let excess = (card.damage || 0) - Math.max(0, getTou(card, before));
  let ns = state;
  for (const hit of [...hits].reverse()) {
    const amount = Math.min(excess, hit.amount);
    if (amount <= 0) break;
    excess -= amount;
    const killer = getBF(before, hit.by);
    if (killer && isCre(killer)) ns = trigger(ns, { card: source, controller: source.controller, run: 'hurtOne', event: 'ON_CREATURE_DIES', targets: [killer.iid] }, { source, iid: killer.iid, amount });
    // A creature that has left already is out of reach.
    else if (hit.who && !hit.combat && !["p", "o"].some(w => ["gy", "exile", "hand"].some(z => ns[w][z].some(c => c.iid === hit.by && isCre(c))))) ns = triggerDamage(ns, source, source.controller, hit.who, amount);
  }
  return ns;
}

/** Virus: "A creature can't have more than one virus counter." */
const infected = (state, iid) => (getBF(state, iid).counters?.VIRUS ? state : addCounters(dlog(state, `${getBF(state, iid).name} catches the virus: -2/-2.`, "effect"), iid, "VIRUS", 1));
/** "When no Virus is on the battlefield, remove all virus counters from all creatures." */
function cured(state) {
  const all = everyone(state);
  if (!all.some(c => c.counters?.VIRUS) || all.some(c => c.mod?.virus || c.enchantments?.some(e => e.mod?.virus))) return state;
  return all.filter(c => c.counters?.VIRUS).reduce((s, c) => altered(s, c.iid, x => ({ counters: { ...x.counters, VIRUS: 0 } })), dlog(state, "The last Virus is gone, and so are its counters.", "effect"));
}
/** What this creature is equipped with: Paxin's Gauntlets and their like. */
export const gearOf = (state, iid) => everyone(state).filter(g => g.equipsIid === iid && !g.abilitiesLost);
/** Ruin: how many of them guard this creature, which has a ruin counter, and hold it back. */
const ruinsOver = (state, c) => (c?.counters?.RUIN ? everyone(state).filter(x => x.ruins && !x.abilitiesLost).length : 0);
/** Has this player told this Lightning Rod to catch the damage from that source? */
export const hasRod = (state, iid, sourceIid, who) => Boolean(state.turnState.rods?.some(r => r.iid === iid && r.sourceIid === sourceIid && r.who === who));
/** The damage that a Lightning Rod takes instead, or null. SIMPLIFICATION: of damage to several at once, it takes what the first one gets. */
function drawnToRod(state, amt, src, meta, options) {
  const rod = amt > 0 && !meta?.combat && meta?.sourceIid && state.turnState.rods?.find(r => r.sourceIid === meta.sourceIid && getBF(state, r.iid));
  if (!rod) return null;
  const spent = { ...state, turnState: { ...state.turnState, rods: state.turnState.rods.filter(r => r !== rod) } };
  return hurtCreature(dlog(spent, `${getBF(state, rod.iid).name} takes the damage instead.`, "effect"), rod.iid, amt, src, meta, options);
}

/** Exiles a creature until `source` leaves the battlefield. See whenPermanentLeaves. */
function heldAway(state, iid, source, verb) {
  const prey = getBF(state, iid);
  const gone = dlog(zMove(state, iid, prey.controller, prey.controller, "exile"), `${source.name} ${verb} ${prey.name}.`, "effect");
  return ["p", "o"].reduce((ns, w) => ({ ...ns, [w]: { ...ns[w], exile: ns[w].exile.map(c => (c.iid === iid ? { ...c, heldBy: source.iid } : c)) } }), gone);
}

/** `card` has just left the battlefield, where `who` controlled it. */
function whenPermanentLeaves(state, card, who) {
  let ns = state;
  // It would be a new object if it came back, so what an Equipment, a Voodoo Doll or a Python had of it is over.
  for (const c of everyone(ns)) {
    for (const link of ["equipsIid", "hexesIid", "preyOf"]) if (c[link] === card.iid) ns = altered(ns, c.iid, () => ({ [link]: undefined }));
  }
  if (card.swingsLife && !card.abilitiesLost) ns = trigger(ns, { card, controller: who, run: 'swingLife', event: 'ON_PERMANENT_LEAVES_BF', targets: [who] }, { source: card, who, amount: -card.swingsLife });
  // Stangg: "Exile that token when Stangg leaves the battlefield. Sacrifice Stangg when that token leaves the battlefield."
  for (const twin of card.id === "stangg" ? everyone(ns).filter(c => c.tokenId === "stangg_twin" && c.sourceIid === card.iid) : []) {
    ns = trigger(ns, { card, controller: who, run: 'exile' }, { iid: twin.iid });
  }
  if (card.tokenId === "stangg_twin" && getBF(ns, card.sourceIid)) {
    const stangg = getBF(ns, card.sourceIid);
    ns = trigger(ns, { card: stangg, controller: stangg.controller, run: 'sacrifice' }, { iid: stangg.iid, message: "Stangg follows his twin." });
  }
  // Runesword: "When that creature leaves the battlefield this turn, sacrifice this artifact."
  for (const { runeswordIid } of (card.eotBuffs ?? []).filter(b => b.runeswordIid && getBF(ns, b.runeswordIid))) {
    const sword = getBF(ns, runeswordIid);
    ns = trigger(ns, { card: sword, controller: sword.controller, run: 'sacrifice' }, { iid: runeswordIid, message: `${sword.name} is sacrificed, because ${card.name} is gone.` });
  }
  // Knowledge Vault: "When this artifact leaves the battlefield, put all cards exiled with it into their owner's graveyard."
  // Blue Whale gives back what it swallowed.
  for (const w of ["p", "o"]) {
    for (const { iid } of ns[w].exile.filter(c => c.heldBy === card.iid)) {
      const freed = { ...ns, [w]: { ...ns[w], exile: ns[w].exile.map(c => (c.iid === iid ? { ...c, heldBy: undefined } : c)) } };
      ns = zMove(dlog(freed, `${ns[w].exile.find(c => c.iid === iid).name} returns to the battlefield.`, "effect"), iid, w, w, "bf");
    }
  }
  if (card.vaultIids?.length) ns = trigger(ns, { card, controller: who, run: 'loseVault', event: 'ON_PERMANENT_LEAVES_BF' }, { iids: card.vaultIids });
  return ns;
}

/** `card` has just entered the battlefield. */
function whenPermanentEnters(state, card) {
  if (card.id === "stangg" && !card.isToken) {
    return trigger(state, { card, controller: card.controller, run: 'createTokens', event: 'ON_PERMANENT_ENTERS' },
      { tokenId: "stangg_twin", count: 1, controller: card.controller, sourceIid: card.iid, message: "Stangg is joined by his twin." });
  }
  let ns = state;
  if (card.swingsLife && !card.abilitiesLost) ns = trigger(ns, { card, controller: card.controller, run: 'swingLife', event: 'ON_PERMANENT_ENTERS' }, { source: card, who: card.controller, amount: card.swingsLife });
  // Holy Grail: "you lose 10 life." zMove gives the 20.
  if (card.grail && !card.abilitiesLost) ns = trigger(ns, { card, controller: card.controller, run: 'swingLife', event: 'ON_PERMANENT_ENTERS', targets: [card.controller] }, { source: card, who: card.controller, amount: -card.grail.costs });
  // City in a Bottle: "Whenever one or more other nontoken permanents with a name originally printed in ..."
  for (const bottle of everyone(ns).filter(c => c.id === "city_in_a_bottle" && !c.abilitiesLost)) {
    if (everyone(ns).some(c => c.iid !== bottle.iid && wasPrintedIn(c, "arabianNights"))) {
      ns = trigger(ns, { card: bottle, controller: bottle.controller, run: 'bottle' }, { source: bottle });
    }
  }
  // Sultanic Ardor: "Whenever a creature with power and toughness each 1 or less enters the battlefield ..."
  const body = getBF(ns, card.iid);
  for (const ardor of body && isCre(body) && getPow(body, ns) <= 1 && getTou(body, ns) <= 1 ? everyone(ns).filter(c => c.id === "sultanic_ardor" && !c.abilitiesLost) : []) {
    if (!ns.turnState.ardorDraws?.includes(`${ardor.iid} ${body.controller}`)) ns = trigger(ns, { card: ardor, controller: ardor.controller, run: 'ardor', event: 'ON_PERMANENT_ENTERS' }, { source: ardor, who: body.controller });
  }
  // Land Equilibrium: "If an opponent who controls at least as many lands as you do would put a land onto the battlefield ..."
  const lands = w => ns[w].bf.filter(isLand).length;
  for (const scales of isLand(card) ? ns[foeOf(card.controller)].bf.filter(c => c.id === "land_equilibrium" && !c.abilitiesLost) : []) {
    if (lands(card.controller) - 1 >= lands(scales.controller)) ns = askLater(ns, 'giveUpLand', { source: scales, who: card.controller });
  }
  return ns;
}

/** Imprison: its creature attacks or blocks, or somebody activated its ability `itemId`, which has {T} in its cost. */
function whenImprisonedActs(state, iid, itemId = null) {
  return (getBF(state, iid)?.enchantments ?? []).filter(e => e.mod?.imprisoned).reduce((ns, aura) => trigger(ns,
    { card: auraCard(aura), controller: aura.controller, run: 'imprison' }, { source: auraCard(aura), iid, itemId }), state);
}

/** Mirror: "all auras attached to that creature attach to the creature it's blocking or being blocked by instead, if possible." All at once. */
function mirrored(state, fights) {
  const mirror = everyone(state).find(c => c.mirrors && !c.abilitiesLost);
  if (!mirror) return state;
  const moves = creatureAuras(state).map(({ iid, host }) => ({ iid, to: fights.flatMap(f => (f.attId === host.iid ? [f.blId] : f.blId === host.iid ? [f.attId] : []))
    .filter(foe => newHostsFor(state, iid).some(c => c.iid === foe)) })).filter(m => m.to.length);
  return moves.length ? askLater(dlog(state, `${mirror.name} reflects the Auras of those who fight.`, "effect"), 'mirror', { source: mirror, moves }) : state;
}
/** Blockers have been declared. turnState.fights remembers every block of the turn, for the Glyphs. */
function whenBlocksAreFinal(state, blocks = currentFights(state)) {
  const now = blocks.map(f => ({ ...f, attOwner: getBF(state, f.attId).controller }));
  if (!now.length) return state;
  let ns = mirrored({ ...state, turnState: { ...state.turnState, fights: [...(state.turnState.fights ?? []), ...now] } }, now);
  for (const blId of new Set(now.map(f => f.blId))) ns = whenImprisonedActs(ns, blId);
  const both = now.flatMap(({ blId, attId }) => [[blId, attId], [attId, blId]]);
  for (const [iid, foeIid] of both) {
    const [self, foe] = [getBF(ns, iid), getBF(ns, foeIid)];
    if (!self || !foe) continue;
    // "Whenever this creature blocks or becomes blocked by a creature ..."
    if (self.id === "aisling_leprechaun" && !self.abilitiesLost) ns = trigger(ns, { card: self, controller: self.controller, run: 'turnGreen' }, { iid: foeIid });
    if (self.id === "giant_shark" && !self.abilitiesLost && ns.turnState.creatureHits?.some(h => h.on === foeIid)) {
      ns = trigger(ns, { card: self, controller: self.controller, run: 'grow' }, { iid, buff: { power: 2, keywords: [KEYWORDS.TRAMPLE.id] }, message: `${self.name} smells blood: +2/+0 and trample until end of turn.` });
    }
    if (self.id === "ravenous_shark" && !self.abilitiesLost && ns.turnState.creatureHits?.some(h => h.on === foeIid)) {
      ns = trigger(ns, { card: self, controller: self.controller, run: 'grow' }, { iid, buff: { power: 3, toughness: 1 }, message: `${self.name} smells blood: +3/+1 until end of turn.` });
    }
    if (self.id === "mist" && !self.abilitiesLost && hasColor(foe, "R")) {
      ns = trigger(ns, { card: self, controller: self.controller, run: 'grow' }, { iid, buff: { power: 1, toughness: 1 }, message: `${self.name} gets +1/+1 until end of turn.` });
    }
    // Python: "Whenever Python blocks a creature, tap that creature and put a strangle counter on it, and tap Python."
    if (self.strangles && !self.abilitiesLost && now.some(f => f.blId === iid && f.attId === foeIid)) ns = trigger(ns, { card: self, controller: self.controller, run: 'strangle' }, { iid: foeIid, by: iid });
    // Virus: "Whenever a creature without a virus counter blocks or is blocked by a creature with a virus counter ..."
    if (self.counters?.VIRUS && !foe.counters?.VIRUS) ns = trigger(ns, { card: self, controller: self.controller, run: 'infect', text: "Virus: the creature that it fights gets a virus counter." }, { iid: foeIid });
    // Medusa: "that creature gains defender. (This effect lasts indefinitely.)"
    if (self.id === "medusa" && !self.abilitiesLost) ns = trigger(ns, { card: self, controller: self.controller, run: 'petrify' }, { iid: foeIid });
    for (const aura of (self.enchantments ?? []).filter(e => e.mod?.infiniteAuthority)) {
      if (getTou(foe, ns) <= 3) ns = { ...ns, turnState: { ...ns.turnState, authority: [...(ns.turnState.authority ?? []), { card: auraCard(aura), hostIid: iid, foeIid }] } };
    }
  }
  for (const slug of [...new Set(both.map(([iid]) => iid))].map(iid => getBF(ns, iid)).filter(c => c?.id === "spitting_slug" && !c.abilitiesLost)) {
    ns = trigger(ns, { card: slug, controller: slug.controller, run: 'spit' }, { iid: slug.iid });
  }
  // Wall of Caltrops: "... if at least one other Wall creature is blocking that creature and no non-Wall creatures are ..."
  for (const { blId, attId } of now) {
    const wall = getBF(ns, blId);
    const line = now.filter(f => f.attId === attId).map(f => getBF(ns, f.blId)).filter(Boolean);
    if (wall?.id === "wall_of_caltrops" && !wall.abilitiesLost && line.length > 1 && line.every(isWall)) {
      ns = trigger(ns, { card: wall, controller: wall.controller, run: 'grow' }, { iid: blId, buff: { keywords: [KEYWORDS.BANDING.id] }, message: `${wall.name} gains banding until end of turn.` });
    }
  }
  return ns;
}

/** "At end of combat." */
function whenCombatEnds(state) {
  let ns = state;
  const { lastBlocks = [], fights = [], glyphsOfDoom = [], authority = [] } = state.turnState;
  // The Wretched: "gain control of all creatures blocking this creature for as long as you control this creature."
  for (const wretched of everyone(ns).filter(c => c.id === "the_wretched" && !c.abilitiesLost)) {
    const iids = lastBlocks.filter(f => f.attId === wretched.iid && getBF(ns, f.blId)).map(f => f.blId);
    if (iids.length) ns = trigger(ns, { card: wretched, controller: wretched.controller, run: 'wretched', event: 'ON_COMBAT_END' }, { source: wretched, iids });
  }
  // Blue Whale: "Whenever a creature blocks or is blocked by Blue Whale, exile it at the end of combat until Blue Whale leaves the battlefield."
  for (const whale of everyone(ns).filter(c => c.id === "blue_whale" && !c.abilitiesLost)) {
    const iids = lastBlocks.flatMap(f => (f.attId === whale.iid ? [f.blId] : f.blId === whale.iid ? [f.attId] : [])).filter(iid => getBF(ns, iid));
    if (iids.length) ns = trigger(ns, { card: whale, controller: whale.controller, run: 'swallow', event: 'ON_COMBAT_END' }, { source: whale, iids });
  }
  // Spitting Cobra: "put a paralyzation counter on each creature blocking or blocked by" it.
  for (const cobra of everyone(ns).filter(c => c.spits && !c.abilitiesLost)) {
    for (const iid of new Set(lastBlocks.flatMap(f => (f.attId === cobra.iid ? [f.blId] : f.blId === cobra.iid ? [f.attId] : [])))) {
      if (getBF(ns, iid)) ns = trigger(ns, { card: cobra, controller: cobra.controller, run: 'paralyze', event: 'ON_COMBAT_END' }, { source: cobra, iid });
    }
  }
  // Killer Bee: "If Killer Bee attacks, destroy it at end of combat."
  for (const bee of everyone(ns).filter(c => c.id === "killer_bee" && !c.abilitiesLost && ns.turnState.attackedThisCombat?.includes(c.iid))) {
    ns = trigger(ns, { card: bee, controller: bee.controller, run: 'destroy', event: 'ON_COMBAT_END' }, { iid: bee.iid, source: bee, message: `${bee.name} dies after its attack.` });
  }
  // Vampire Bat: "At end of combat, if Vampire Bat blocked or was blocked this combat, put a +1/+1 counter on it."
  for (const bat of everyone(ns).filter(c => c.id === "vampire_bat" && !c.abilitiesLost && fights.some(f => f.attId === c.iid || f.blId === c.iid))) {
    ns = trigger(ns, { card: bat, controller: bat.controller, run: 'addCounter', event: 'ON_COMBAT_END' }, { iid: bat.iid, kind: "P1P1" });
  }
  // Glyph of Doom: "destroy all creatures that were blocked by that creature this turn."
  for (const { iid, who, card } of glyphsOfDoom) {
    for (const attId of new Set(fights.filter(f => f.blId === iid && getBF(ns, f.attId)).map(f => f.attId))) {
      ns = trigger(ns, { card, controller: who, run: 'destroy' }, { iid: attId, source: card, message: `${card.name} destroys ${getBF(ns, attId).name}.` });
    }
  }
  for (const doom of authority) ns = trigger(ns, { card: doom.card, controller: doom.card.controller, run: 'authority' }, doom);
  return { ...ns, turnState: { ...ns.turnState, lastBlocks: undefined, glyphsOfDoom: undefined, authority: undefined } };
}

// What those triggers do. See TRIGGER_RUNS, which has these too.
const SECOND_RUNS = {
  // Stunt Double, at the end of the turn. The first creature comes back as it was.
  standDown(s, { iid }) {
    const { standsInFor, controller: who, name } = getBF(s, iid) ?? {};
    if (!standsInFor) return s;
    const gone = dlog(zMove(altered(s, iid, () => ({ standsInFor: undefined })), iid, who, who, "gy"), `${name} is sacrificed (Stunt Double).`, "death");
    return altered(tawnosCoffinReturn(gone, { name: "Stunt Double", iid: null, ...standsInFor }), standsInFor.exiledCreatureIid, () => ({ tapped: false }));
  },
  passOn(s, { iid }) {
    const hot = getBF(s, iid);
    if (!hot) return s;
    const to = foeOf(hot.controller);
    return addCounters(changeControl(dlog(s, `${hot.name} goes to ${to}, with one more charge counter.`, "effect"), iid, to), iid, "CHARGE", 1);
  },
  hurtOne: (s, { source, iid, amount }) => (getBF(s, iid) ? hurtCreature(s, iid, amount, source.name, { sourceIid: source.iid, sourceType: inferSourceType(source), sourceCard: source }) : s),
  ...Object.fromEntries(['empathy', 'chainReaction', 'soulitude'].map(kind => [kind, (s, args) => askLater(s, kind, args)])),
  // Distracting Imp
  comeBack: (s, { iid, owner }) => (s[owner].exile.some(c => c.iid === iid) ? zMove(dlog(s, `${s[owner].exile.find(c => c.iid === iid).name} is back.`, "effect"), iid, owner, owner, "bf") : s),
  paralyze: (s, { iid, source }) => (getBF(s, iid) && !getBF(s, iid).counters?.PARALYSIS ? addCounters(dlog(s, `${source.name} paralyzes ${getBF(s, iid).name}.`, "effect"), iid, "PARALYSIS", 1) : s),
  infect: (s, { iid }) => (getBF(s, iid) ? checkDeath(infected(s, iid)) : s),
  strangle(s, { iid, by }) {
    const prey = getBF(s, iid);
    if (!prey || !getBF(s, by)) return s;
    const held = altered(addCounters(tapPermanent(s, prey.controller, iid), iid, "STRANGLE", 1), iid, () => ({ preyOf: by }));
    return dlog(tapPermanent(held, getBF(held, by).controller, by), `${getBF(s, by).name} wraps itself around ${prey.name}.`, "effect");
  },
  // Equilibrium: "where X is that player's maximum hand size (but not more than 10) and Y is the number of cards in their hand".
  fillHand(s, { source, who }) {
    const n = Math.min(10, maxHandSize(s, who)) + 1 - s[who].hand.length;
    return n > 0 ? drawD(dlog(s, `${source.name}: ${who} draws ${n} card(s).`, "draw"), who, n) : s;
  },
  axelrod: (s, { source, who }) => hurt(gainsLife(s, who, 1, source), foeOf(who), 1, source.name, { sourceIid: source.iid, sourceType: 'creature', sourceCard: source }),
  brineHag: (s, { source, iids }) => checkDeath(iids.filter(iid => iid && getBF(s, iid) && isCre(getBF(s, iid)))
    .reduce((ns, iid) => dlog(changedForGood(ns, iid, { layer: "7b", setPower: 0, setToughness: 2 }), `${getBF(ns, iid).name} is 0/2 from now on (${source.name}).`, "effect"), s)),
  turnGreen: (s, { iid }) => (getBF(s, iid) ? dlog(changedForGood(s, iid, { layer: 5, setColor: "G" }), `${getBF(s, iid).name} turns green.`, "effect") : s),
  petrify: (s, { iid }) => (getBF(s, iid) && !hasKw(getBF(s, iid), KEYWORDS.DEFENDER.id, s) ? dlog(changedForGood(s, iid, { layer: 6, addKeywords: [KEYWORDS.DEFENDER.id] }), `${getBF(s, iid).name} has seen Medusa and gains defender.`, "effect") : s),
  injure: (s, { source, iid }) => (getBF(s, iid) ? checkDeath(dlog(addCounters(s, iid, "M1M1", 1), `${getBF(s, iid).name} gets a -1/-1 counter (${source.name}).`, "effect")) : s),
  shadowRises: (s, { who, iid }) => (s[who].gy.some(c => c.iid === iid) ? zMove(dlog(s, "Shadow returns to the battlefield.", "effect"), iid, who, who, "bf") : s),
  exile: (s, { iid }) => (getBF(s, iid) ? dlog(zMove(s, iid, getBF(s, iid).controller, getBF(s, iid).controller, "exile"), `${getBF(s, iid).name} is exiled.`, "effect") : s),
  puppetMaster(s, { source, iid, owner }) {
    if (!s[owner].gy.some(c => c.iid === iid)) return s;
    const { name } = s[owner].gy.find(c => c.iid === iid);
    return askLater(dlog(zMove(s, iid, owner, owner, "hand"), `${source.name} returns ${name} to its owner's hand.`, "effect"), 'puppet', { source });
  },
  authority(s, { card, hostIid, foeIid }) {
    const foe = getBF(s, foeIid);
    if (!foe) return s;
    const ns = destroyIfAble(s, foe, card);
    return getBF(ns, foeIid) ? ns : { ...ns, turnState: { ...ns.turnState, authorityWon: [...(ns.turnState.authorityWon ?? []), { card, hostIid }] } };
  },
  wretched: (s, { source, iids }) => (getBF(s, source.iid)?.controller !== source.controller ? s
    : iids.filter(iid => getBF(s, iid)).reduce((ns, iid) => changeControl(ns, iid, source.controller, { grantorIid: source.iid, condition: "whileGrantorControlled" }),
      dlog(s, `${source.name} takes control of ${iids.map(iid => getBF(s, iid)?.name).filter(Boolean).join(" and ")}.`, "effect"))),
  // Whoever left the battlefield before this resolves can't hold anything (CR 610.3a).
  swallow: (s, { source, iids }) => (!getBF(s, source.iid) ? s : iids.filter(iid => getBF(s, iid)).reduce((ns, iid) => {
    return heldAway(ns, iid, source, "swallows");
  }, s)),
  deathBurst: (s, { source, iids }) => hurtCreatures(s, iids.map(iid => getBF(s, iid)).filter(c => c && isCre(c)), source.deathBurst, source),
  burnEverybody: (s, { source, amount }) => hurtEveryone(s, isCre, amount, source),
  // Illusions of Grandeur, as it enters and as it leaves.
  swingLife: (s, { source, who, amount }) => (amount > 0 ? gainsLife(s, who, amount, source) : loseLife(s, who, -amount, source.name)),
  // Sultanic Ardor: "... if that player hasn't already drawn a card this way this turn."
  ardor(s, { source, who }) {
    const drawn = s.turnState.ardorDraws ?? [];
    const key = `${source.iid} ${who}`;
    return drawn.includes(key) ? s : drawD(dlog({ ...s, turnState: { ...s.turnState, ardorDraws: [...drawn, key] } }, `${source.name}: ${who} draws a card.`, "draw"), who);
  },
  sorrow: (s, { source, who }) => hurtCreatures(burn(s, source, who, 2), s[who].bf.filter(isCre), 2, source),
  bottle: (s, { source }) => (getBF(s, source.iid) ? sacrificePrintedIn(s, "arabianNights", source, source.iid) : s),
  loseVault: (s, { iids }) => emptyVault(s, iids, "gy"),
  // Divine Intervention: "remove an intervention counter", and "when you remove the last ..., the game is a draw."
  intervene(s, { iid }) {
    const card = getBF(s, iid);
    if (!(card?.counters?.INTERVENTION > 0)) return s;
    const left = card.counters.INTERVENTION - 1;
    const ns = dlog(addCounters(s, iid, "INTERVENTION", -1), `${card.name}: ${left} intervention counter(s) left.`, "effect");
    return left ? ns : { ...ns, over: { winner: null, reason: card.name } };
  },
  // All Hallow's Eve, in exile at the beginning of its owner's upkeep.
  scream(s, { who, iid }) {
    const card = s[who].exile.find(c => c.iid === iid);
    if (!(card?.counters?.SCREAM > 0)) return s;
    const left = card.counters.SCREAM - 1;
    if (left) return dlog({ ...s, [who]: { ...s[who], exile: s[who].exile.map(c => (c.iid === iid ? withCounter(c, "SCREAM", -1) : c)) } }, `${card.name}: a scream. ${left} to go.`, "effect");
    const rising = ["p", "o"].flatMap(w => s[w].gy.filter(isCre).map(c => ({ w, iid: c.iid })));
    return rising.reduce((ns, c) => zMove(ns, c.iid, c.w, c.w, "bf"), zMove(dlog(s, `${card.name}: ${rising.length} creature(s) rise from the graveyards.`, "effect"), iid, who, who, "gy"));
  },
  ...Object.fromEntries(Object.keys(QUESTIONS).map(kind => [kind, (s, args) => askLater(s, kind, args)])),
};

/** What one spell or ability does. Nobody loses before it is done, so if it leaves neither player any life, it's a draw. */
export function resolveEff(s, item) {
  return allAtOnce(s, effectOf(s, item));
}

function effectOf(s, item) {
const { card, caster, targets, xVal } = item;
const opp = caster === "p" ? "o" : "p";
let ns = s;
// Source damage meta for the small ping/damage1/damage2 effect keys below. `card`
// here is the spell or activated permanent dealing the damage -- covers artifacts
// (Rod of Ruin, Rocket Launcher, Aladdin's Ring, read by Reverse Polarity/Martyrs
// of Korlis via damageBySourceType.artifact) as well as any other source type.
const srcMeta = { sourceIid: card.iid, sourceType: inferSourceType(card), combat: false };
const tgt = targets?.[0];
const tgtC = tgt ? getBF(ns, tgt) : null;

// Priority 1: custom card handler (spec S7.2). A creature's (Rock Hydra) is for when it
// has entered the battlefield, see RESOLVE_STACK, and not for its abilities.
if (card.name && CARD_HANDLERS[card.name] && !isCre(card)) {
  const result = CARD_HANDLERS[card.name].onResolve(ns, card, targets || []);
  if (result) return result;
}

switch (card.effect) {
// The Hive: "{5}, {T}: Create a 1/1 colorless Insect artifact creature token
// with flying named Wasp."
// Adapted from Card-Forge/forge (t/the_hive.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "createWaspToken": {
  ns = createToken(ns, 'wasp', 1, caster);
  ns = dlog(ns, `${card.name} creates a 1/1 Wasp token.`, 'effect');
  break;
}
// Serpent Generator: "{4}, {T}: Create a 1/1 colorless Snake artifact
// creature token. It has 'Whenever this creature deals damage to a player,
// that player gets a poison counter.'"
// Adapted from Card-Forge/forge (s/serpent_generator.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "createSerpentToken": {
  ns = createToken(ns, 'snake_poison', 1, caster);
  ns = dlog(ns, `${card.name} creates a 1/1 Snake token.`, 'effect');
  break;
}
// Boris Devilboon: "{2}{B}{R}, {T}: Create a 1/1 black and red Demon creature
// token named Minor Demon."
case "borisCreateMinorDemon": {
  ns = createToken(ns, 'minor_demon', 1, caster, card.iid);
  ns = dlog(ns, `${card.name} creates a 1/1 black and red Minor Demon token.`, "effect");
  break;
}
// Rasputin Dreamweaver: "Remove a dream counter from Rasputin Dreamweaver:
// Add {C}." The counter itself is removed by the array-dispatch cost step
// in ACTIVATE_ABILITY before this fires -- this case only applies the effect.
case "rasputinAddMana": {
  ns = { ...ns, [caster]: { ...ns[caster], mana: { ...ns[caster].mana, C: (ns[caster].mana.C || 0) + 1 } } };
  ns = dlog(ns, `${card.name} adds {C}.`, "effect");
  break;
}
// Rasputin Dreamweaver: "Remove a dream counter from Rasputin Dreamweaver:
// Prevent the next 1 damage that would be dealt to Rasputin Dreamweaver this
// turn." Reuses the same flat damageShield field dmgWithShield()/hurtCreature()
// already consume for combat/non-combat damage to this creature.
case "rasputinPreventDamage1Self": {
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c =>
    c.iid === card.iid ? { ...c, damageShield: (c.damageShield || 0) + 1 } : c
  ) } };
  ns = dlog(ns, `${card.name} will have the next 1 damage to it prevented this turn.`, "effect");
  break;
}
case "damage3": {
if (tgt === "p" || tgt === "o") ns = hurt(ns, tgt, 3, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
else if (tgtC) ns = hurtCreature(ns, tgtC.iid, 3, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
if (card.copyFor && (tgtC || tgt === "p" || tgt === "o")) ns = offerCopy(ns, item, tgtC?.controller ?? tgt);
break;
}
case "damage5":   { const t5 = tgt === "p" || tgt === "o" ? tgt : opp; ns = hurt(ns, t5, 5, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) }); break; }
// Fireball / Pyrotechnics. SIMPLIFICATION: one target, not divided among several.
case "damageX": {
const metaX = { sourceIid: card.iid, sourceType: inferSourceType(card) };
const burn = card.fixedX ?? xVal; // Pyrotechnics always deals 4.
if (tgtC && card.burnsForGood) ns = altered(ns, tgtC.iid, () => ({ cantRegenerateThisTurn: true })); // Fireblast
if (tgtC) ns = hurtCreature(ns, tgtC.iid, burn, card.name, metaX);
else if (!tgt || tgt === "p" || tgt === "o") ns = hurt(ns, tgt || opp, burn, card.name, metaX);
else { ns = dlog(ns, `${card.name} fizzles -- its target is gone.`, "effect"); break; }
if (card.selfDamage) ns = hurt(ns, caster, card.selfDamage, card.name, metaX); // Psionic Surge
break;
}
case "psionicBlast": {
if (tgt === "p" || tgt === "o") {
  ns = hurt(ns, tgt, 4, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
} else if (tgtC) {
  ns = hurtCreature(ns, tgtC.iid, 4, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
} else {
  ns = hurt(ns, opp, 4, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
}
ns = hurt(ns, caster, 2, "Psionic Blast", { sourceIid: card.iid, sourceType: inferSourceType(card) });
break;
}
case "counter": {
const top = findStackTarget(ns.stack, tgt, item.id);
if (!top) { ns = dlog(ns, `${card.name} fizzles -- no target on stack.`, "effect"); break; }

// Spell Blast: hard counter, CMC-gated at cast time. No payment interaction.
if (card.id === "spell_blast" && top.card.cmc !== xVal) {
  ns = dlog(ns, `${card.name} fizzles -- target CMC ${top.card.cmc} does not match X=${xVal}.`, "effect");
  break;
}

// Force Spike: counter unless controller pays {1}.
if (card.id === "force_spike") {
  const totalMana = Object.values(ns[top.caster].mana).reduce((acc, v) => acc + v, 0);
  ns = dlog(ns, `Force Spike targets ${top.card?.name}. ${top.caster} may pay {1}.`, "effect");
  return { ...ns, pendingConditionalCounter: {
    cardId: 'force_spike',
    cardName: 'Force Spike',
    stackItemId: top.id,
    targetCaster: top.caster,
    cost: 1,
    canPay: totalMana >= 1,
  }};
}

ns = dlog(counterSpell(ns, top), `${card.name} counters ${top.card?.name}.`, "effect");
break;
}
case "counterCreature": {
const top = findStackTarget(ns.stack, tgt, item.id);
if (!top) { ns = dlog(ns, `${card.name} fizzles -- no target on stack.`, "effect"); break; }
if (!isCre(top.card)) { ns = dlog(ns, `${card.name} fizzles -- target is not a creature spell.`, "effect"); break; }
ns = { ...ns, stack: ns.stack.filter(i => i.id !== top.id),
  [top.caster]: { ...ns[top.caster], gy: [...ns[top.caster].gy, { ...top.card }] } };
ns = dlog(ns, `${card.name} counters ${top.card?.name}.`, "effect");
break;
}
case "powerSink": {
const top = findStackTarget(ns.stack, tgt, item.id);
if (!top) { ns = dlog(ns, `${card.name} fizzles -- no target on stack.`, "effect"); break; }
const totalMana = Object.values(ns[top.caster].mana).reduce((acc, v) => acc + v, 0);
const psX = xVal; // What the caster paid for X. See CAST_SPELL.
ns = dlog(ns, `${card.name} targets ${top.card?.name}. ${top.caster} may pay {${psX}}.`, "effect");
return { ...ns, pendingConditionalCounter: {
  cardId: 'power_sink', // Psychic Leech does the same with its ability, for {1}.
  cardName: card.name,
  stackItemId: top.id,
  targetCaster: top.caster,
  cost: psX,
  canPay: totalMana >= psX,
}};
}
// Ayesha Tanaka: "{T}: Counter target activated ability from an artifact
// source unless that ability's controller pays {W}." Legal target must
// already be an isAbility:true stack item (see ACTIVATE_ABILITY's single-
// card.activated push-to-stack path) whose card is an artifact -- neither
// condition can be true for a spell, so this can never accidentally counter
// one.
case "counterActivatedAbilityUnlessPay": {
  const top = findStackTarget(ns.stack, tgt, item.id);
  if (!top || !top.isAbility || !isArt(top.card)) {
    ns = dlog(ns, `${card.name} fizzles -- no legal target (must be an activated ability from an artifact source).`, "effect");
    break;
  }
  ns = dlog(ns, `${card.name} targets ${top.card?.name}'s ability. Controller may pay {W}.`, "effect");
  return { ...ns, pendingConditionalCounter: {
    cardId: 'ayesha_tanaka', cardName: 'Ayesha Tanaka', stackItemId: top.id, targetCaster: top.caster,
    cost: 1, costColor: 'W', targetIsAbility: true,
    canPay: (ns[top.caster].mana?.W || 0) >= 1,
  }};
}
case "draw3":   ns = drawD(ns, tgt === "p" || tgt === "o" ? tgt : caster, 3); break;
// draw1Tgt (Xira Arien -- "target player draws a card") shares this body with draw1
// (Library of Alexandria/Jayemdae Tome/Jandor's Ring/Book of Rass/Greed, none of which
// pass a tgt), so the caster-only fallback below is unchanged for those cards.
case "draw1Tgt":
case "draw1":   ns = drawD(ns, tgt === "p" || tgt === "o" ? tgt : caster, 1); break;
case "drawX":   ns = drawD(ns, caster, xVal); break;
// Healing Salve: "Choose one -- Target player gains 3 life. / Prevent the next 3 damage
// that would be dealt to any target this turn." The AI gives no target and gains the life.
case "gainLife3": {
if (caster === "p" && (tgt === "p" || tgt === "o")) {
  ns = createPendingChoice(ns, {
    sourceCardId: card.iid, controller: caster, kind: 'modalChoice', card: { name: card.name, iid: card.iid }, tgt, xVal: 3,
    prompt: card.name,
    options: [
      { id: 'gain', label: 'Gain 3 life', effect: 'gainLifeXTarget' },
      { id: 'prevent', label: 'Prevent the next 3 damage', effect: 'preventDamageXAny' },
    ],
  });
} else if (tgt && tgt !== "p" && tgt !== "o") ns = resolveEff(ns, { ...item, card: { ...card, effect: 'preventDamageXAny' }, xVal: 3 });
else ns = hurt(ns, caster, -3, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
break;
}
case "gainLifeX": ns = hurt(ns, tgt === "p" || tgt === "o" ? tgt : caster, -xVal, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) }); break;
case "gainLife1": ns = hurt(ns, caster, -1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) }); break;
case "gainLife2": ns = hurt(ns, caster, -2, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) }); break;
case "gainLife6": ns = hurt(ns, caster, -6, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) }); break;
// Reverse Polarity: "You gain X life, where X is twice the damage dealt to you
// so far this turn by artifacts."
// Adapted from Card-Forge/forge (r/reverse_polarity.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "reversePolarityGain": {
  const artDmg = ns.turnState.damageBySourceType?.[caster]?.artifact || 0;
  ns = hurt(ns, caster, -(artDmg * 2), card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  break;
}
case "bounce": {
if (tgtC) { ns = zMove(ns, tgtC.iid, tgtC.controller, tgtC.controller, "hand"); ns = dlog(ns, `${card.name} returns ${tgtC.name}.`, "effect"); }
break;
}
case "exileCreature": {
if (tgtC) {
const lf = getPow(tgtC, ns);
ns = zMove(ns, tgtC.iid, tgtC.controller, tgtC.controller, "exile");
ns = hurt(ns, tgtC.controller, -lf, "Swords to Plowshares", { sourceIid: card.iid, sourceType: inferSourceType(card) });
ns = dlog(ns, `${card.name} exiles ${tgtC.name}.`, "effect");
}
break;
}
case "destroy": {
if (tgtC) {
const r = card.restriction;
let ok = true;
if (r === "nonArtifactNonBlack" && (hasColor(tgtC, "B") || isArt(tgtC))) ok = false;
if (r === "nonBlack" && hasColor(tgtC, "B")) ok = false;
if (ok) ns = destroyPermanent(ns, tgtC, card);
}
break;
}
case "destroyArtifact": {
if (tgtC && isArt(tgtC)) {
  if (hasKw(tgtC, KEYWORDS.INDESTRUCTIBLE.id, ns)) { ns = dlog(ns, `${tgtC.name} is indestructible.`, 'effect'); break; }
  ns = destroyPermanent(ns, tgtC, card);
}
break;
}
case "destroyArtOrEnch": {
if (tgtC && (isArt(tgtC) || isEnch(tgtC))) {
  if (hasKw(tgtC, KEYWORDS.INDESTRUCTIBLE.id, ns)) { ns = dlog(ns, `${tgtC.name} is indestructible.`, 'effect'); break; }
  ns = destroyPermanent(ns, tgtC, card);
}
break;
}
case "destroyTargetLand": {
if (tgtC && isLand(tgtC)) {
  if (hasKw(tgtC, KEYWORDS.INDESTRUCTIBLE.id, ns)) { ns = dlog(ns, `${tgtC.name} is indestructible.`, 'effect'); break; }
  ns = destroyLand(ns, tgtC.iid, card.name);
}
else { ns = dlog(ns, `${card.name} fizzles -- no valid land target.`, "effect"); }
break;
}
// Cyclopean Tomb: "{2}, {T}: Put a mire counter on target non-Swamp land."
// Also records the land on the source artifact's own mireLandIids list, while
// it's still on the battlefield, for the leaves-battlefield emblem to
// snapshot later. Same land-target fizzle shape as destroyTargetLand above --
// no declarative targetFilter system exists for activated abilities (only
// spell-side effects like destroyTargetLand have this shape), so legality is
// checked here at resolution rather than a pre-activation gate.
// Adapted from Card-Forge/forge (c/cyclopean_tomb.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "cyclopeanTombMireCounter": {
  const alreadySwamp = tgtC && (tgtC.subtypeEff ?? tgtC.subtype ?? '').includes('Swamp');
  if (!tgtC || !isLand(tgtC) || alreadySwamp) {
    ns = dlog(ns, `${card.name} fizzles -- no valid non-Swamp land target.`, "effect");
    break;
  }
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, counters: { ...c.counters, MIRE: (c.counters?.MIRE || 0) + 1 } } : c
  ) } };
  // Record provenance on the Tomb itself (not the emblem yet -- it's still alive).
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c =>
    c.iid === card.iid ? { ...c, mireLandIids: [...(c.mireLandIids || []), tgtC.iid] } : c
  ) } };
  ns = dlog(ns, `${card.name}: put a mire counter on ${tgtC.name}.`, "effect");
  break;
}
case "destroyBlack": {
if (tgtC && hasColor(tgtC, "B")) ns = destroyPermanent(ns, tgtC, card);
break;
}
case "destroyRed": { // Northern Ranger
if (tgtC && hasColor(tgtC, "R")) ns = destroyPermanent(ns, tgtC, card);
break;
}
// Holy Water: "Destroy target chaotic permanent."
case "destroyChaotic": {
if (!tgtC || !isChaotic(tgtC)) ns = dlog(ns, `${card.name} fizzles -- no legal target.`, "effect");
else if (hasKw(tgtC, KEYWORDS.INDESTRUCTIBLE.id, ns)) ns = dlog(ns, `${tgtC.name} can't be destroyed.`, "effect");
else ns = isLand(tgtC) ? destroyLand(ns, tgtC.iid) : destroyPermanent(ns, tgtC, card);
break;
}
// Chaos Curse: as much damage as that player, or the creature's controller, has chaotic permanents.
case "chaosCurse": {
const cursedOne = tgtC?.controller ?? (tgt === "p" || tgt === "o" ? tgt : null);
if (!cursedOne) { ns = dlog(ns, `${card.name} fizzles -- its target is gone.`, "effect"); break; }
const harm = chaosHarm(ns, cursedOne);
const metaC = { sourceIid: card.iid, sourceType: inferSourceType(card) };
if (!harm) ns = dlog(ns, `${card.name}: ${cursedOne} controls no chaotic permanents.`, "effect");
else ns = tgtC ? hurtCreature(ns, tgtC.iid, harm, card.name, metaC) : hurt(ns, tgt, harm, card.name, metaC);
break;
}
// Unnatural Rock Formation: "{B}: Unnatural Rock Formation is 6/1 until end of turn."
case "setOwnPT": {
const { power, toughness } = card.activated;
const self = getBF(ns, card.iid);
if (self) {
  ns = altered(ns, card.iid, c => ({ eotBuffs: [...(c.eotBuffs || []), { layerDef: { layer: "7b", setPower: power, setToughness: toughness } }] }));
  ns = checkDeath(dlog(ns, `${card.name} is ${power}/${toughness} until end of turn.`, "effect"));
}
break;
}
case "destroyBlueOrCounter": {
const permTarget = tgt ? (ns.p.bf.find(c => c.iid === tgt) || ns.o.bf.find(c => c.iid === tgt)) : null;
if (permTarget) {
  if (!hasColor(permTarget, "U")) { ns = dlog(ns, `${card.name} fizzles -- target is not blue.`, "effect"); break; }
  ns = destroyPermanent(ns, permTarget, card);
  break;
}
const stackTarget = findStackTarget(ns.stack, tgt, item.id);
if (!stackTarget) { ns = dlog(ns, `${card.name} fizzles -- no valid target.`, "effect"); break; }
if (!hasColor(stackTarget.card, "U")) { ns = dlog(ns, `${card.name} fizzles -- target spell is not blue.`, "effect"); break; }
ns = counterSpell(ns, stackTarget);
ns = dlog(ns, `${card.name} counters ${stackTarget.card.name}.`, "effect");
break;
}
case "destroyRedOrCounter": {
const permTarget = tgt ? (ns.p.bf.find(c => c.iid === tgt) || ns.o.bf.find(c => c.iid === tgt)) : null;
if (permTarget) {
  if (!hasColor(permTarget, "R")) { ns = dlog(ns, `${card.name} fizzles -- target is not red.`, "effect"); break; }
  ns = destroyPermanent(ns, permTarget, card);
  break;
}
const stackTarget = findStackTarget(ns.stack, tgt, item.id);
if (!stackTarget) { ns = dlog(ns, `${card.name} fizzles -- no valid target.`, "effect"); break; }
if (!hasColor(stackTarget.card, "R")) { ns = dlog(ns, `${card.name} fizzles -- target spell is not red.`, "effect"); break; }
ns = counterSpell(ns, stackTarget);
ns = dlog(ns, `${card.name} counters ${stackTarget.card.name}.`, "effect");
break;
}
case "wrathAll": {
ns = dlog(ns, "Wrath of God — all creatures destroyed!", "effect");
for (const w of ["p","o"]) for (const c of [...ns[w].bf].filter(isCre)) ns = zMove(noteDestroyed(ns, c, card), c.iid, w, w, "gy");
break;
}
case "destroyAllLands": {
ns = dlog(ns, "Armageddon — all lands destroyed!", "effect");
for (const w of ["p","o"]) for (const c of [...ns[w].bf].filter(isLand)) ns = destroyLand(ns, c.iid);
break;
}
case "destroyAllEnchantments": {
for (const w of ["p","o"]) for (const c of [...ns[w].bf].filter(isEnch)) ns = zMove(ns, c.iid, w, w, "gy");
ns = dlog(ns, `${card.name} destroys all enchantments.`, "effect");
break;
}
case "destroyIslands": {
for (const w of ["p","o"]) for (const c of [...ns[w].bf].filter(c => isLandOf(c, "Island"))) ns = destroyLand(ns, c.iid);
ns = dlog(ns, `${card.name} destroys all Islands.`, "effect");
break;
}
case "destroyPlains": {
for (const w of ["p","o"]) for (const c of [...ns[w].bf].filter(c => isLandOf(c, "Plains"))) ns = destroyLand(ns, c.iid);
ns = dlog(ns, `${card.name} destroys all Plains.`, "effect");
break;
}
case "pumpCreature": {
if (card.id === "righteousness" && !tgtC?.blocking) {
ns = dlog(ns, `${card.name} fizzles -- its target isn't blocking.`, "effect");
break;
}
if (tgtC && card.mod) {
// Store in eotBuffs so the boost expires at CLEANUP. SYSTEMS.md S3.1
ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: card.mod.power || 0, toughness: card.mod.toughness || 0 }] } : c) } };
ns = dlog(ns, `${card.name} pumps ${tgtC.name}.`, "effect");
}
break;
}
case "addMana": {
const ms = Array.isArray(card.mana) ? card.mana : [card.mana || "C"];
const mp = { ...ns[caster].mana };
for (const m of ms) if ("WUBRGC".includes(m)) mp[m] = (mp[m] || 0) + 1;
ns = { ...ns, [caster]: { ...ns[caster], mana: mp } };
ns = dlog(ns, `${card.name} adds mana.`, "mana");
break;
}
case "addMana3Any": {
const col = item.chosenColor || "C";
const mp2 = { ...ns[caster].mana };
mp2[col] = (mp2[col] || 0) + 3;
ns = { ...ns, [caster]: { ...ns[caster], mana: mp2 } };
ns = dlog(ns, `Black Lotus adds 3${col}.`, "mana");
break;
}
case "addManaAny": {
// Birds of Paradise: T: Add one mana of any color.
// Color is chosen via BopColorPicker UI and pre-set as item.chosenColor,
// OR dispatched separately via CHOOSE_BOP_COLOR action.
if (item.chosenColor) {
const mp = { ...ns[caster].mana };
mp[item.chosenColor] = (mp[item.chosenColor] || 0) + 1;
ns = { ...ns, [caster]: { ...ns[caster], mana: mp } };
ns = dlog(ns, `${card.name} adds 1${item.chosenColor}.`, "mana");
}
break;
}
case "aladdinsLampCharge": {
// Aladdin's Lamp activation: charge the lamp with X value for a future draw replacement.
const x = xVal ?? 1;
if (x < 1) {
  ns = dlog(ns, `${card.name} fizzles -- X can't be 0.`, "effect");
  break;
}
ns = { ...ns, [caster]: { ...ns[caster], lampCharges: [...(ns[caster].lampCharges || []), x] } };
ns = dlog(ns, `${card.name}: ${caster} charges the Lamp with ${x}.`, "effect");
break;
}
// Adapted from Card-Forge/forge (r/ring_of_maruf.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "marufCharge": {
// Ring of Ma'ruf: the exile-self cost was paid at activation time via the
// existing "exile" cost token (see ACTIVATE_ABILITY). No target, no UI step.
// The charge is consumed by performDraws; the pick resolves via MARUF_PICK.
ns = { ...ns, [caster]: { ...ns[caster], marufCharges: (ns[caster].marufCharges || 0) + 1 } };
ns = dlog(ns, `${card.name}: the next card ${caster} would draw this turn is replaced.`, "effect");
break;
}
case "guardianAngel": {
// Guardian Angel clause 1: prevent X damage to target.
if (tgt === 'p' || tgt === 'o') {
  ns = { ...ns, [tgt]: { ...ns[tgt], damageShield: (ns[tgt].damageShield || 0) + xVal } };
} else if (tgtC) {
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, damageShield: (c.damageShield || 0) + xVal } : c
  ) } };
} else {
  ns = dlog(ns, `${card.name} fizzles -- no valid target.`, "effect");
  break;
}
// Clause 2: grant temporary {1} prevention ability for rest of turn.
// 1994 fast-effect convention: this applies DIRECTLY (no stack, no priority window)
// when activated. It's documented in SYSTEMS.md S12 (Temporary Player Abilities).
ns = { ...ns, [caster]: { ...ns[caster], tempAbilities: [...(ns[caster].tempAbilities || []), {
  id: makeId(),
  source: 'guardian_angel',
  label: 'Guardian Angel — pay {1}: prevent 1',
  cost: '1',
  kind: 'preventOne',
  targetIid: tgtC?.iid || null,
  targetPlayer: (tgt === 'p' || tgt === 'o') ? tgt : null,
}] } };
ns = dlog(ns, `Prevent the next ${xVal} damage to that target this turn. ${caster} gains a temporary {1} prevention ability.`, "effect");
break;
}
case "tutor": {
const lib = ns[caster].lib;
if (!lib.length) break;
const shuttered = shuffle([...lib]);
ns = {
  ...ns,
  [caster]: { ...ns[caster], lib: shuttered },
  pendingTutor: {
    caster,
    filter: card.tutorFilter ?? 'any',
    destination: card.tutorDestination ?? 'hand',
    reveal: card.tutorReveal ?? false,
    shuffledLib: shuttered,
    _transmuteMode: false,
    _sacrificedCmc: 0,
  },
};
ns = dlog(ns, `${card.name} resolves — searching library.`, 'effect');
break;
}
case "discardX": {
for (let i = 0; i < xVal; i++) {
if (!ns[opp].hand.length) break;
const idx = Math.floor(Math.random() * ns[opp].hand.length);
const dc = ns[opp].hand[idx];
ns = discardCard(ns, opp, dc.iid, { cause: 'effect', sourceName: card.name });
ns = dlog(ns, `${opp} discards ${dc.name}.`, "effect");
}
break;
}
// discardOneTgt (Gwendlyn Di Corci -- "target player discards a card at random") shares
// this body with discardOne (Rag Man/Disrupting Scepter, neither of which pass a tgt),
// so the opp-only fallback below is unchanged for those cards.
case "discardOneTgt":
case "discardOne": {
const discTgt = (tgt === "p" || tgt === "o") ? tgt : opp;
// Disrupting Scepter doesn't say "at random", as Rag Man and Gwendlyn do, so the
// player picks the card, through the same prompt as the hand limit. The AI's own
// discard stays automatic.
if (!/at random/i.test(card.text ?? "") && discTgt === "p" && ns.p.hand.length > 1) {
ns = { ...ns, pendingCleanupDiscard: { controller: "p", count: 1, sourceName: card.name } };
break;
}
if (ns[discTgt].hand.length) {
const idx = Math.floor(Math.random() * ns[discTgt].hand.length);
const dc = ns[discTgt].hand[idx];
ns = discardCard(ns, discTgt, dc.iid, { cause: 'effect', sourceName: card.name });
ns = dlog(ns, `${discTgt} discards ${dc.name}.`, "effect");
}
break;
}
case "wheelOfFortune": {
for (const w of ["p","o"]) {
for (const c of ns[w].hand) { ns = discardCard(ns, w, c.iid, { cause: 'effect', sourceName: card.name }); }
ns = drawD(ns, w, 7);
}
ns = dlog(ns, "Wheel of Fortune!", "effect");
break;
}
case "timetwister": {
const shuffleArr = (arr) => {
const r = [...arr];
for (let i = r.length - 1; i > 0; i--) {
const j = Math.floor(Math.random() * (i + 1));
[r[i], r[j]] = [r[j], r[i]];
}
return r;
};
for (const w of ['p', 'o']) {
const newLib = shuffleArr([...ns[w].lib, ...ns[w].hand, ...ns[w].gy]);
ns = { ...ns, [w]: { ...ns[w], lib: newLib, hand: [], gy: [] } };
ns = drawD(ns, w, 7);
}
ns = dlog(ns, 'Timetwister ? all players shuffle and draw 7.', 'effect');
break;
}
case "extraTurn": {
ns = { ...ns, [caster]: { ...ns[caster], extraTurns: (ns[caster].extraTurns || 0) + 1 } };
ns = dlog(ns, `${caster} takes an extra turn!`, "effect");
break;
}
case "regrowth": {
const gyTgt = tgt ? ns[caster].gy.find(c => c.iid === tgt) : null;
if (gyTgt) {
ns = applyRegrowthReturn(ns, gyTgt.iid, caster);
} else if (ns[caster].gy.length > 1) {
// Regrowth/Adun Oakenshield graveyard-card picker: 2+ eligible cards means a
// real choice exists, so present it via the generic pendingChoice/ChoiceModal
// mechanism (kind: 'gyCardChoice') instead of silently taking the most recent
// card. RESOLVE_CHOICE below relocates to applyRegrowthReturn with the chosen iid.
ns = createPendingChoice(ns, {
sourceCardId: card.iid,
controller: caster,
kind: 'gyCardChoice',
mode: 'regrowth',
options: ns[caster].gy.map(c => ({ id: c.iid, label: c.name })),
});
} else if (ns[caster].gy.length === 1) {
ns = applyRegrowthReturn(ns, ns[caster].gy[0].iid, caster);
}
break;
}
case "regrowthCreature": {
const myC = ns[caster].gy.filter(isCre);
const gyTgtC = tgt ? myC.find(c => c.iid === tgt) : null;
if (gyTgtC) {
ns = applyRegrowthCreatureReturn(ns, gyTgtC.iid, caster, card.name);
} else if (myC.length > 1) {
// Same gyCardChoice mechanism as "regrowth" above, restricted to the
// creature-only eligible set.
ns = createPendingChoice(ns, {
sourceCardId: card.iid,
controller: caster,
kind: 'gyCardChoice',
mode: 'regrowthCreature',
cardName: card.name,
options: myC.map(c => ({ id: c.iid, label: c.name })),
});
} else if (myC.length === 1) {
ns = applyRegrowthCreatureReturn(ns, myC[0].iid, caster, card.name);
}
break;
}
case "reanimate": {
const allGY = [...ns[opp].gy, ...ns[caster].gy].filter(isCre);
const chosen = allGY.find(c => c.iid === tgt);
// No target at all, or one that isn't a graveyard card, means the caster was
// never asked (the AI, and the web UI's battlefield targeting). Those still get
// the automatic pick below. A chosen card that has since left its graveyard doesn't.
const gone = tgt && !chosen && !tgtC && tgt !== "p" && tgt !== "o";
if (gone || !allGY.length) {
ns = auraWithoutHost(ns, card, caster, `${card.name} fizzles -- its target is gone.`);
break;
}
const oppCres = ns[opp].gy.filter(isCre);
const target = chosen ?? (oppCres.length ? oppCres[oppCres.length - 1] : allGY[allGY.length - 1]);
const fromWho = ns[opp].gy.find(c => c.iid === target.iid) ? opp : caster;
ns = dlog(ns, `${card.name} returns ${target.name} under ${caster}'s control.`, "effect");
ns = zMove(ns, target.iid, fromWho, caster, "bf");
const raised = getBF(ns, target.iid);
// "Enchanted creature gets -1/-0." A Mold Demon may be gone already, and nothing can enchant a creature with
// protection from black: the Aura falls off, and the creature is sacrificed.
if (raised && !isProtectedFromSource(raised, card, ns)) {
ns = attachAura(ns, raised.iid, card, caster, { power: -1, raisedHost: true });
} else {
if (raised) ns = zMove(dlog(ns, `${card.name} can't enchant ${raised.name}, which is sacrificed.`, "effect"), raised.iid, caster, caster, "gy");
ns = auraWithoutHost(ns, card, caster);
}
break;
}
// Resurrection. The AI doesn't choose, and gets the latest one.
case "reanimateOwn": {
const chosen = tgt ? ns[caster].gy.find(c => c.iid === tgt && isCre(c)) : ns[caster].gy.findLast(isCre);
ns = chosen
? zMove(dlog(ns, `${card.name} returns ${chosen.name}.`, "effect"), chosen.iid, caster, caster, "bf")
: dlog(ns, `${card.name} fizzles -- its target is gone.`, "effect");
break;
}
case "hurricane": {
for (const w of ["p","o"]) ns = hurt(ns, w, xVal, "Hurricane", { sourceIid: card.iid, sourceType: inferSourceType(card) });
ns = hurtCreatures(ns, [...ns.p.bf, ...ns.o.bf].filter(c => isCre(c) && hasKw(c, KEYWORDS.FLYING.id, ns)), xVal, card);
break;
}
case "earthquake": {
for (const w of ["p","o"]) ns = hurt(ns, w, xVal, "Earthquake", { sourceIid: card.iid, sourceType: inferSourceType(card) });
ns = hurtCreatures(ns, [...ns.p.bf, ...ns.o.bf].filter(c => isCre(c) && !hasKw(c, KEYWORDS.FLYING.id, ns)), xVal, card);
break;
}
case "armageddonDisk": {
ns = dlog(ns, "Nevinyrral's Disk fires!", "effect");
for (const w of ["p","o"]) for (const c of [...ns[w].bf].filter(c => isCre(c) || isArt(c) || isEnch(c))) ns = destroyPermanent(ns, c, card, null);
break;
}
case "enchantCreature": {
// Attach aura to target permanent as a static modifier record.
// getPow/getTou/hasKw read enchantments[].mod. Cascade removal handled by zMove.
// SYSTEMS.md S10 (Card System), S5.2 (Damage Rules)
if (tgtC && card.mod) {
  // Bartel Runeaxe: "can't be the target of Aura spells" -- reject before attaching.
  if (tgtC.cantBeTargetOfAuraSpells) {
    return dlog(s, `${tgtC.name} can't be the target of Aura spells.`, 'info');
  }
  // Animate Wall: Wall-only target guard -- reject before attaching.
  if (card.mod.enchantWallOnly && !tgtC.subtype?.includes('Wall')) {
    return dlog(s, `${card.name} can only enchant Walls.`, 'info');
  }
  // Air Turbulence: "Enchant flying creature". SIMPLIFICATION: only as it enters, or it would fall off by itself.
  if (/^Enchant flying creature/m.test(card.text ?? '') && !hasKw(tgtC, KEYWORDS.FLYING.id, ns)) return auraWithoutHost(s, card, caster, `${card.name}: ${tgtC.name} doesn't fly any more.`);
  // Cocoon: "Enchant creature you control" -- reject an opponent's creature
  // before attaching.
  if (card.mod.enchantOwnOnly && tgtC.controller !== caster) {
    return dlog(s, `${card.name} can only enchant a creature you control.`, 'info');
  }
  // Guardian Beast: noncreature artifacts you control can't be enchanted (new auras only --
  // existing auras already attached are unaffected per card text).
  if (isArt(tgtC) && !isCre(tgtC) && ns[tgtC.controller].bf.some(c => c.id === 'guardian_beast' && !c.tapped)) {
    return dlog(s, `Guardian Beast prevents ${card.name} from enchanting ${tgtC.name}.`, 'effect');
  }
  const auraRecord = {
    iid:        card.iid,
    name:       card.name,
    mod:        { ...card.mod },
    controller: caster,
    cardData:   { ...card },
    enterTs:    ns.layerClock ?? 0,
  };
  ns = { ...ns,
    [tgtC.controller]: { ...ns[tgtC.controller],
      bf: ns[tgtC.controller].bf.map(c =>
        c.iid === tgtC.iid
          ? { ...c, enchantments: [...(c.enchantments || []), auraRecord] }
          : c
      ),
    },
  };
  const mods = [];
  if (card.mod.power)           mods.push(`+${card.mod.power}/+0`);
  if (card.mod.toughness)       mods.push(`+0/+${card.mod.toughness}`);
  if (card.mod.keywords)        mods.push(card.mod.keywords.join(', '));
  if (card.mod.removeKeywords)  mods.push(`removes ${card.mod.removeKeywords.join(', ')}`);
  if (card.mod.protection)      mods.push(`protection from ${card.mod.protection}`);
  ns = dlog(ns, `${card.name} enchants ${tgtC.name} (${mods.join(', ') || 'modified'}).`, 'effect');
  // Paralyze, Tangle Kelp and Injury: tap the enchanted creature on entry.
  if (card.mod.paralyzed || card.mod.tangled || card.mod.injures) {
    ns = tapPermanent(ns, tgtC.controller, tgtC.iid);
  }
  // Anti-Magic Aura: the Auras that were there can't stay (CR 704.5m).
  if (card.mod.noOtherAuras) {
    for (const aura of (tgtC.enchantments ?? []).filter(e => getBF(ns, e.iid))) {
      ns = dlog(zMove(ns, aura.iid, aura.controller, aura.controller, "gy"), `${aura.name} falls off ${tgtC.name}.`, "effect");
    }
  }
  // Regeneration Aura: grant {G}: Regenerate activated ability to the host creature.
  if (card.mod.regenerationAura) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, activated: ownAbility(c) || regenerationFrom(card.mod, card.iid) } : c
    )}};
    ns = recomputeTypeEffects(ns); // What Zombie Master gives moves over.
  }
  if (card.mod.virus) ns = infected(ns, tgtC.iid);
  // Page's Ward: "As Page's Ward enters the battlefield ..., choose a color."
  if (card.mod.wardOfChoice) ns = askLater(ns, 'wardColor', { source: card, who: caster, iid: card.iid });
  // Air Turbulence: "deals 2 damage to enchanted creature."
  if (card.mod.hurtsOnEnter) ns = hurtCreature(ns, tgtC.iid, card.mod.hurtsOnEnter, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card), sourceCard: card });
  // Earthbind: if host has flying at attach time, deal 2 damage and gain "loses flying".
  if (card.mod.earthbind && hasKw(tgtC, KEYWORDS.FLYING.id, ns)) {
    ns = hurtCreature(ns, tgtC.iid, 2, 'Earthbind', { sourceIid: card.iid, sourceType: inferSourceType(card) });
    ns = dlog(ns, `Earthbind deals 2 damage to ${tgtC.name}.`, 'effect');
    // Mutate the last-attached aura record to add removeKeywords: [FLYING].
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller],
      bf: ns[tgtC.controller].bf.map(c => {
        if (c.iid !== tgtC.iid) return c;
        const encs = [...c.enchantments];
        const idx = encs.length - 1;
        encs[idx] = { ...encs[idx], mod: { ...encs[idx].mod, removeKeywords: [KEYWORDS.FLYING.id] } };
        return { ...c, enchantments: encs };
      })
    }};
    ns = dlog(ns, `${tgtC.name} loses flying.`, 'effect');
    ns = checkDeath(ns);
  }
  // Cocoon: "When this Aura enters, tap enchanted creature and put three pupa
  // counters on this Aura." Counters live on the aura record itself (not the
  // creature) -- the doesNotUntapNormally-idiom check in the untap step reads
  // them via enchantments?.find(e => e.name === "Cocoon").
  if (card.name === "Cocoon") {
    ns = tapPermanent(ns, tgtC.controller, tgtC.iid);
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller],
      bf: ns[tgtC.controller].bf.map(c => {
        if (c.iid !== tgtC.iid) return c;
        const encs = [...c.enchantments];
        const idx = encs.length - 1;
        encs[idx] = { ...encs[idx], counters: { PUPA: 3 } };
        return { ...c, enchantments: encs };
      })
    }};
    ns = dlog(ns, `Cocoon taps ${tgtC.name} and puts three pupa counters on itself.`, 'effect');
  }
  // Venarian Gold: "When this Aura enters, tap enchanted creature and put X
  // sleep counters on it." Counters live on the CREATURE (not the Aura,
  // unlike Cocoon above) -- the doesNotUntapNormally-idiom check reads
  // c.counters?.SLEEP directly.
  if (card.name === "Venarian Gold") {
    ns = tapPermanent(ns, tgtC.controller, tgtC.iid);
    const vgX = Math.max(0, xVal || 0);
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, counters: { ...c.counters, SLEEP: (c.counters?.SLEEP || 0) + vgX } } : c
    ) } };
    ns = dlog(ns, `Venarian Gold taps ${tgtC.name} and puts ${vgX} sleep counter(s) on it.`, 'effect');
  }
  // Return early -- aura stays attached to the permanent, NOT sent to graveyard.
  // The caller's post-resolution GY logic uses isPerm() which returns true for
  // Enchantments, so the aura card will not be double-added. Verify this holds
  // for both the CAST_SPELL and RESOLVE_STACK handlers.
  return ns;
}
break;
}
case "enchantLand": {
// Attach aura to target land.
if (tgtC && isLand(tgtC)) {
  if (card.mod) {
    // Wild Growth / Overgrowth: embed aura mod record in land's enchantments array.
    const auraRecord = {
      iid:        card.iid,
      name:       card.name,
      mod:        card.mod,
      controller: caster,
      cardData:   { ...card },
    };
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, enchantments: [...(c.enchantments || []), auraRecord] } : c
    )}};
    ns = dlog(ns, `${card.name} enchants ${tgtC.name}.`, "effect");
    // Consecrate Land: the Auras that were there can't stay (CR 704.5m).
    if (card.mod.noOtherAuras) {
      for (const aura of [...ns.p.bf, ...ns.o.bf].filter(c => c.enchantedLandIid === tgtC.iid || tgtC.enchantments?.some(e => e.iid === c.iid))) {
        ns = dlog(zMove(ns, aura.iid, aura.controller, aura.controller, "gy"), `${aura.name} falls off ${tgtC.name}.`, "effect");
      }
    }
    return ns;
  } else {
    // Kudzu-style: card goes on caster's bf and tracks its host via enchantedLandIid.
    const pArr = { ...card, controller: caster, tapped: false, summoningSick: false,
      attacking: false, blocking: null, damage: 0, counters: {}, eotBuffs: [], enchantments: [],
      enchantedLandIid: tgtC.iid };
    ns = { ...ns, [caster]: { ...ns[caster], bf: [...ns[caster].bf, pArr] } };
    ns = dlog(ns, `${card.name} enchants ${tgtC.name}.`, "effect");
  }
}
break;
}
case "enchantArtifact": {
  if (tgtC && isArt(tgtC)) {
    if (card.mod) {
      // Animate Artifact: embed aura mod record in the artifact's enchantments
      // array, same shape as enchantCreature/enchantLand's embedded path.
      // Guardian Beast check ported from enchantCreature -- a genuine "can this
      // permanent be newly enchanted" rule, not specific to that case.
      if (isArt(tgtC) && !isCre(tgtC) && ns[tgtC.controller].bf.some(c => c.id === 'guardian_beast' && !c.tapped)) {
        return dlog(s, `Guardian Beast prevents ${card.name} from enchanting ${tgtC.name}.`, 'effect');
      }
      const auraRecord = {
        iid:        card.iid,
        name:       card.name,
        mod:        { ...card.mod },
        controller: caster,
        cardData:   { ...card },
        enterTs:    ns.layerClock ?? 0,
      };
      ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
        c.iid === tgtC.iid ? { ...c, enchantments: [...(c.enchantments || []), auraRecord] } : c
      )}};
      ns = dlog(ns, `${card.name} enchants ${tgtC.name}.`, 'effect');
      return ns;
    }
    // Living Artifact: Kudzu-style bf-permanent aura -- must remain a first-class
    // permanent (not an embedded enchantments[] record) so its triggeredAbilities
    // (ON_PLAYER_DAMAGED) and its own upkeep field are dispatched normally by the
    // existing per-permanent scan loops (emitEvent, the UPKEEP switch).
    // Adapted from Card-Forge/forge (l/living_artifact.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    const pArr = { ...card, controller: caster, tapped: false, summoningSick: false,
      attacking: false, blocking: null, damage: 0, counters: {}, eotBuffs: [], enchantments: [],
      enchantedArtifactIid: tgtC.iid };
    ns = { ...ns, [caster]: { ...ns[caster], bf: [...ns[caster].bf, pArr] } };
    ns = dlog(ns, `${card.name} enchants ${tgtC.name}.`, "effect");
  }
  break;
}
case "pumpPower": {
if (tgtC) { ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, power: (c.power||0)+1 } : c) } }; ns = dlog(ns, `${tgtC.name} gets +1/+0.`, "effect"); }
break;
}
case "pumpToughness": {
// LEGACY: direct mutation -- bypasses layers. Kept for non-activated-ability call sites.
// All activated-ability calls now route through pumpToughnessEOT via effectOverride.
if (tgtC) { ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, toughness: (c.toughness||0)+1 } : c) } }; }
break;
}
case "pumpSelf": {
// LEGACY: direct mutation -- bypasses layers. Kept for non-activated-ability call sites.
// All activated-ability calls now route through pumpSelfEOT via effectOverride.
if (tgtC) { ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, power: (c.power||0)+1 } : c) } }; }
break;
}
case "pumpX": {
// LEGACY: direct mutation -- bypasses layers. Kept for non-activated-ability call sites.
// All activated-ability calls now route through pumpXEOT via effectOverride.
if (tgtC) { ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, power: (c.power||0)+xVal } : c) } }; }
break;
}
case "gainFlying": {
if (tgtC) {
const kws = [...(tgtC.keywords||[])];
if (!kws.includes(KEYWORDS.FLYING.id)) kws.push(KEYWORDS.FLYING.id);
ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, keywords: kws } : c) } };
ns = dlog(ns, `${tgtC.name} gains flying.`, "effect");
}
break;
}
case "pumpPowerEOT": {
// Shivan Dragon R: +1/+0 until end of turn. Stored in eotBuffs[], purged at CLEANUP.
// SYSTEMS.md S3.1 (End Phase: expire temporary modifiers)
const host = tgtC || ns[caster].bf.find(c => c.iid === item.card.iid);
if (host) {
ns = { ...ns,
[host.controller]: { ...ns[host.controller],
bf: ns[host.controller].bf.map(c =>
c.iid === host.iid
? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: 1 }] }
: c
),
},
};
ns = dlog(ns, `${host.name} gets +1/+0 until end of turn.`, "effect");
}
break;
}
case "nalathniDragonPump": {
// Nalathni Dragon {R}: +1/+0 until end of turn -- same shape as
// pumpPowerEOT above, plus turnState.activationCounts[iid] tracking for the
// "if this ability has been activated four or more times this turn,
// sacrifice this creature at the beginning of the next end step" clause
// (see the activationCountAtLeast condition / nalathniDragonSacrifice
// triggered effect).
// Adapted from Card-Forge/forge (n/nalathni_dragon.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
const self = ns[caster].bf.find(c => c.iid === item.card.iid);
if (self) {
ns = { ...ns,
[caster]: { ...ns[caster],
bf: ns[caster].bf.map(c =>
c.iid === self.iid
? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: 1 }] }
: c
),
},
};
ns = { ...ns, turnState: { ...ns.turnState, activationCounts: { ...ns.turnState.activationCounts, [self.iid]: (ns.turnState.activationCounts?.[self.iid] || 0) + 1 } } };
ns = dlog(ns, `${self.name} gets +1/+0 until end of turn.`, "effect");
}
break;
}
case "gainFlyingEOT": {
// Goblin Balloon Brigade R: gains flying until end of turn.
// Stored in eotBuffs[], purged at CLEANUP. hasKw() reads eotBuffs. SYSTEMS.md S9
const self = ns[caster].bf.find(c => c.iid === item.card.iid);
if (self && !hasKw(self, KEYWORDS.FLYING.id)) {
ns = { ...ns,
[caster]: { ...ns[caster],
bf: ns[caster].bf.map(c =>
c.iid === self.iid
? { ...c, eotBuffs: [...(c.eotBuffs || []), { keywords: [KEYWORDS.FLYING.id] }] }
: c
),
},
};
ns = dlog(ns, `${self.name} gains flying until end of turn.`, "effect");
}
break;
}
case "pumpToughnessEOT": {
// Granite Gargoyle {R}: +0/+1 until end of turn. Stored in eotBuffs[], purged at CLEANUP.
const host = tgtC || ns[caster].bf.find(c => c.iid === item.card.iid);
if (host) {
ns = { ...ns,
[host.controller]: { ...ns[host.controller],
bf: ns[host.controller].bf.map(c =>
c.iid === host.iid
? { ...c, eotBuffs: [...(c.eotBuffs || []), { toughness: 1 }] }
: c
),
},
};
ns = dlog(ns, `${host.name} gets +0/+1 until end of turn.`, "effect");
}
break;
}
case "pumpSelfEOT": {
// Frozen Shade / Vampire Bats {B}: +1/+1 until end of turn.
const self2 = ns[caster].bf.find(c => c.iid === item.card.iid);
if (self2) {
ns = { ...ns,
[caster]: { ...ns[caster],
bf: ns[caster].bf.map(c =>
c.iid === self2.iid
? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: 1, toughness: 1 }] }
: c
),
},
};
ns = dlog(ns, `${self2.name} gets +1/+1 until end of turn.`, "effect");
}
break;
}
case "pumpXEOT": {
// Berserk-style X pump until end of turn.
const hostX = tgtC || ns[caster].bf.find(c => c.iid === item.card.iid);
if (hostX) {
ns = { ...ns,
[hostX.controller]: { ...ns[hostX.controller],
bf: ns[hostX.controller].bf.map(c =>
c.iid === hostX.iid
? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: xVal }] }
: c
),
},
};
ns = dlog(ns, `${hostX.name} gets +${xVal}/+0 until end of turn.`, "effect");
}
break;
}
case "grantFlyingEOT": {
// Jump / Stone Giant: target creature gains flying until end of turn.
// Stone Giant: "Destroy that creature at the beginning of the next end step."
if (tgtC && card.id === "stone_giant") {
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, destroyAtNextEnd: true } : c) } };
}
if (tgtC) {
ns = { ...ns,
[tgtC.controller]: { ...ns[tgtC.controller],
bf: ns[tgtC.controller].bf.map(c =>
c.iid === tgtC.iid
? { ...c, eotBuffs: [...(c.eotBuffs || []), { keywords: [KEYWORDS.FLYING.id] }] }
: c
),
},
};
ns = dlog(ns, `${tgtC.name} gains flying until end of turn.`, "effect");
}
break;
}
case "grantFlying": {
// LEGACY: direct mutation -- bypasses layers. Kept for non-activated-ability call sites.
// All activated-ability calls now route through grantFlyingEOT via effectOverride.
if (tgtC) {
const kws2 = [...(tgtC.keywords||[])];
if (!kws2.includes(KEYWORDS.FLYING.id)) kws2.push(KEYWORDS.FLYING.id);
ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, keywords: kws2 } : c) } };
ns = dlog(ns, `${tgtC.name} gains flying.`, "effect");
}
break;
}
case "ping": {
if (tgt === "p" || tgt === "o") ns = hurt(ns, tgt, 1, card.name, srcMeta);
else if (tgtC) ns = hurtCreature(ns, tgtC.iid, 1, card.name, srcMeta);
break;
}
case "damage1": {
if (tgt === "p" || tgt === "o") ns = hurt(ns, tgt, 1, card.name, srcMeta);
else if (tgtC) ns = hurtCreature(ns, tgtC.iid, 1, card.name, srcMeta);
// Rocket Launcher: "Destroy this artifact at the beginning of the next end step."
if (card.activated?.burnsOut) {
ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c => (c.iid === card.iid ? { ...c, destroyAtNextEnd: true } : c)) } };
}
break;
}
case "damage2": {
if (tgt === "p" || tgt === "o") ns = hurt(ns, tgt, 2, card.name, srcMeta);
else if (tgtC) ns = hurtCreature(ns, tgtC.iid, 2, card.name, srcMeta);
break;
}
case "grantMountainwalkTarget": {
// Cave People: "{1}{R}{R}, {T}: Target creature gains mountainwalk until end of turn."
// Adapted from Card-Forge/forge (c/cave_people.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (tgtC) {
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { keywords: [KEYWORDS.MOUNTAINWALK.id] }] } : c
  ) } };
  ns = dlog(ns, `${card.name}: ${tgtC.name} gains mountainwalk until end of turn.`, 'effect');
}
break;
}
case "destroyTapped": {
if (tgtC && tgtC.tapped) ns = destroyPermanent(ns, tgtC, card);
break;
}
// Merfolk Assassin
case "destroyIslandwalker": {
if (tgtC && isCre(tgtC) && hasKw(tgtC, KEYWORDS.ISLANDWALK.id, ns)) ns = destroyPermanent(ns, tgtC, card);
break;
}
// Ramses Overdark: "Destroy target enchanted creature." Same shape as destroyTapped
// above, restricted to creatures with at least one attached Aura instead of tapped.
case "destroyEnchantedCreature": {
if (tgtC && tgtC.enchantments?.length) ns = destroyPermanent(ns, tgtC, card);
break;
}
// Tetsuo Umezawa: "Destroy target tapped or blocking creature." Same shape as
// destroyTapped/destroyEnchantedCreature above, predicate widened to tapped OR
// currently blocking.
case "destroyTappedOrBlocking": {
if (tgtC && (tgtC.tapped || tgtC.blocking != null)) ns = destroyPermanent(ns, tgtC, card);
break;
}
case "regenerate": {
if (tgtC) { ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, regenerating: true } : c) } }; ns = dlog(ns, `${tgtC.name} will regenerate.`, "effect"); }
break;
}
case "regenerateTarget": {
if (tgtC) { ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, regenerating: true } : c) } }; }
break;
}
case "paralyze": {
if (tgtC) { ns = tapPermanent(ns, tgtC.controller, tgtC.iid); ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, paralyzed: true } : c) } }; ns = dlog(ns, `${tgtC?.name} is paralyzed.`, "effect"); }
break;
}
case "pestilence": {
for (const w of ["p","o"]) ns = hurt(ns, w, 1, "Pestilence", { sourceIid: card.iid, sourceType: inferSourceType(card) });
ns = hurtCreatures(ns, [...ns.p.bf, ...ns.o.bf].filter(isCre), 1, card);
break;
}
// Blessing, Firebreathing, Holy Armor and The Brute: the ability is the Aura's own, so whoever
// controls the Aura uses it, and it reaches the creature without targeting it.
// hostIid is who it enchanted on activation, for an Aura that has left since.
case "pumpHostPP":
case "pumpHostPower":
case "pumpHostToughness":
case "pumpHost": // Enrage has the numbers in its ability.
case "untapHost": // Instill Energy
case "regenerateHost": {
const enchanted = [...ns.p.bf, ...ns.o.bf].find(c => c.enchantments?.some(e => e.iid === card.iid)) ?? getBF(ns, item.hostIid);
if (!enchanted) { ns = dlog(ns, `${card.name} has no creature to affect.`, "effect"); break; }
const change = card.effect === "regenerateHost"
  ? { regenerating: true }
  : card.effect === "untapHost" ? { tapped: false }
  : card.effect === "pumpHost" ? { eotBuffs: [...(enchanted.eotBuffs || []), { power: card.activated.power, toughness: card.activated.toughness }] }
  : { eotBuffs: [...(enchanted.eotBuffs || []), { power: card.effect === "pumpHostToughness" ? 0 : 1, toughness: card.effect === "pumpHostPower" ? 0 : 1 }] };
ns = { ...ns, [enchanted.controller]: { ...ns[enchanted.controller], bf: ns[enchanted.controller].bf.map(c => c.iid === enchanted.iid ? { ...c, ...change } : c) } };
ns = dlog(ns, `${enchanted.name} ${{ pumpHostPP: "gets +1/+1 until end of turn", pumpHostPower: "gets +1/+0 until end of turn", pumpHostToughness: "gets +0/+1 until end of turn", regenerateHost: "will regenerate", untapHost: "untaps",
  pumpHost: `gets ${signed(card.activated?.power)}/${signed(card.activated?.toughness)} until end of turn` }[card.effect]}.`, "effect");
if (card.effect === "pumpHost") ns = checkDeath(ns);
break;
}
// Clockwork Beast: "{X}, {T}: Put up to X +1/+0 counters on this creature", never
// above the number it entered with.
case "rewindSelf": {
const self = getBF(ns, card.iid);
if (!self) break;
const had = self.counters?.P1P0 || 0;
const added = Math.max(0, Math.min(xVal, self.etbCounters.P1P0 - had));
ns = { ...ns, [self.controller]: { ...ns[self.controller], bf: ns[self.controller].bf.map(c => c.iid === self.iid ? { ...c, counters: { ...c.counters, P1P0: had + added } } : c) } };
ns = dlog(ns, `${card.name} gets ${added} +1/+0 counter(s).`, "effect");
break;
}
case "orcishArtillery": {
const metaOA = { sourceIid: card.iid, sourceType: inferSourceType(card) };
if (tgtC) ns = hurtCreature(ns, tgtC.iid, 2, card.name, metaOA);
else if (!tgt || tgt === "p" || tgt === "o") ns = hurt(ns, tgt || opp, 2, card.name, metaOA);
// With its only target gone the whole ability does nothing, so no 3 damage either.
else { ns = dlog(ns, `${card.name} fizzles -- its target is gone.`, "effect"); break; }
ns = hurt(ns, caster, 3, card.name, metaOA);
break;
}
case "fog": {
ns = { ...ns, fogActive: true };
ns = dlog(ns, `${card.name} ? combat damage prevented this turn.`, "effect");
break;
}
// --- GROUP P NEW CASES -------------------------------------------------------
case "pumpAttackersEOT": {
for (const w of ['p', 'o']) {
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c =>
    c.attacking
      ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: 1, toughness: 1 }] }
      : c
  ) } };
}
ns = dlog(ns, `${card.name}: attacking creatures get +1/+1 until end of turn.`, 'effect');
break;
}
case "debuffNonwhiteEOT": {
for (const w of ['p', 'o']) {
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c =>
    isCre(c) && !hasColor(c, 'W')
      ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: -1, toughness: -1 }] }
      : c
  ) } };
}
ns = checkDeath(ns);
ns = dlog(ns, `${card.name}: nonwhite creatures get -1/-1 until end of turn.`, 'effect');
break;
}
case "destroyAllArtifacts": {
for (const w of ['p', 'o']) {
  const arts = [...ns[w].bf.filter(a => isArt(a) && !hasKw(a, KEYWORDS.INDESTRUCTIBLE.id, ns))];
  for (const a of arts) {
    ns = zMove(noteDestroyed(ns, a, card), a.iid, w, w, 'gy');
  }
}
ns = dlog(ns, `${card.name}: all artifacts destroyed.`, 'effect');
break;
}
case "inferno6": {
for (const w of ['p', 'o']) ns = hurt(ns, w, 6, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
ns = hurtCreatures(ns, [...ns.p.bf, ...ns.o.bf].filter(isCre), 6, card);
ns = dlog(ns, `${card.name}: 6 damage to each creature and each player.`, 'effect');
break;
}
case "damageAttackers1": {
ns = hurtCreatures(ns, (ns.attackers || []).map(iid => ({ iid })), 1, card);
ns = dlog(ns, `${card.name}: 1 damage to each attacking creature.`, 'effect');
break;
}
case "jovialEvil": {
const victim = tgt === 'p' || tgt === 'o' ? tgt : opp;
const whiteCount = ns[victim].bf.filter(c => isCre(c) && hasColor(c, 'W')).length;
const dmg = whiteCount * 2;
if (dmg > 0) ns = hurt(ns, victim, dmg, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
ns = dlog(ns, `${card.name}: deals ${dmg} damage to ${victim} (${whiteCount} white creatures x 2).`, 'effect');
break;
}
case "destroyAllBlack": {
for (const w of ['p', 'o']) {
  const blacks = [...ns[w].bf.filter(c => isCre(c) && hasColor(c, 'B'))];
  for (const c of blacks) ns = destroyPermanent(ns, c, card, null);
}
ns = dlog(ns, `${card.name}: all black creatures destroyed.`, 'effect');
break;
}
case "ashesToAshes": {
const exiled = (item.targets || []).slice(0, 2).map(iid => getBF(ns, iid))
  .filter(c => c && isCre(c) && !isArt(c) && !isProtectedFromSource(c, card, ns));
for (const c of exiled) ns = zMove(ns, c.iid, c.controller, c.controller, "exile");
if (!exiled.length) { ns = dlog(ns, `${card.name} fizzles -- no legal targets.`, 'effect'); break; }
ns = hurt(ns, caster, 5, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
ns = dlog(ns, `${card.name} exiles ${exiled.map(c => c.name).join(' and ')}.`, 'effect');
break;
}
case "stormSeeker": {
const victim = tgt === 'p' || tgt === 'o' ? tgt : opp;
const handSize = ns[victim].hand.length;
if (handSize > 0) ns = hurt(ns, victim, handSize, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
ns = dlog(ns, `${card.name}: deals ${handSize} damage to ${victim}.`, 'effect');
break;
}
case "destroyForests": {
for (const w of ['p', 'o']) {
  const forests = [...ns[w].bf.filter(c => isLandOf(c, 'Forest'))];
  for (const f of forests) ns = destroyLand(ns, f.iid);
}
ns = dlog(ns, `${card.name}: all Forests destroyed.`, 'effect');
break;
}
case "typhoon": {
const oppSide = caster === 'p' ? 'o' : 'p';
const islandCount = ns[oppSide].bf.filter(c => isLandOf(c, 'Island')).length;
if (islandCount > 0) ns = hurt(ns, oppSide, islandCount, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
ns = dlog(ns, `${card.name}: ${islandCount} damage to ${oppSide} (${islandCount} islands).`, 'effect');
break;
}
case "bloodLust": {
if (tgtC) {
  const touDelta = -Math.min(4, getTou(tgtC, ns) - 1);
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid
      ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: 4, toughness: touDelta }] }
      : c
  ) } };
  ns = dlog(ns, `${card.name}: ${tgtC.name} gets +4/${touDelta} until end of turn.`, 'effect');
}
break;
}
case "detonate": {
if (tgtC && isArt(tgtC) && (tgtC.cmc || 0) === (item.xVal || 0)) {
  const xDmg = tgtC.cmc || 0;
  const victim = tgtC.controller;
  ns = zMove(noteDestroyed(ns, tgtC, card), tgtC.iid, victim, victim, 'gy');
  if (xDmg > 0) ns = hurt(ns, victim, xDmg, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  ns = dlog(ns, `${card.name}: destroyed ${tgtC.name}; dealt ${xDmg} damage to ${victim}.`, 'effect');
}
break;
}
// Shield Wall: "Creatures you control get +0/+2 until end of turn."
case "pumpOwnToughness2EOT": {
ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c =>
  isCre(c)
    ? { ...c, eotBuffs: [...(c.eotBuffs || []), { toughness: 2 }] }
    : c
) } };
ns = dlog(ns, `${card.name}: creatures get +0/+2 until end of turn.`, 'effect');
break;
}
case "energyTap": {
if (tgtC && !tgtC.tapped) {
  const mv = tgtC.cmc || 0;
  ns = tapPermanent(ns, tgtC.controller, tgtC.iid);
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller],
    mana: { ...ns[tgtC.controller].mana, C: (ns[tgtC.controller].mana.C || 0) + mv }
  } };
  ns = dlog(ns, `${card.name}: tapped ${tgtC.name}; added ${mv} colorless mana.`, 'mana');
}
break;
}
case "gainFirstStrikeEOT": {
const self = ns[caster].bf.find(c => c.iid === item.card.iid);
if (self && !hasKw(self, KEYWORDS.FIRST_STRIKE.id)) {
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c =>
    c.iid === self.iid
      ? { ...c, eotBuffs: [...(c.eotBuffs || []), { keywords: [KEYWORDS.FIRST_STRIKE.id] }] }
      : c
  ) } };
  ns = dlog(ns, `${self.name} gains first strike until end of turn.`, 'effect');
}
break;
}
case "removeFlying": {
if (tgtC && hasKw(tgtC, KEYWORDS.FLYING.id, ns)) {
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid
      ? { ...c, eotBuffs: [...(c.eotBuffs || []), { enterTs: Number.MAX_SAFE_INTEGER, layerDef: { layer: 6, removeKeywords: [KEYWORDS.FLYING.id] } }] }
      : c
  ) } };
  ns = dlog(ns, `${tgtC.name} loses flying until end of turn.`, 'effect');
}
break;
}
case "destroyBlueCreature": {
if (tgtC && isCre(tgtC) && hasColor(tgtC, 'U')) {
  ns = destroyPermanent(ns, tgtC, card);
}
break;
}
case "damage4Any": {
if (tgt === 'p' || tgt === 'o') ns = hurt(ns, tgt, 4, card.name, srcMeta);
else if (tgtC) {
  ns = hurtCreature(ns, tgtC.iid, 4, card.name, srcMeta);
}
ns = dlog(ns, `${card.name}: 4 damage.`, 'effect');
break;
}
case "untapTarget": {
if (tgtC) {
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, tapped: false } : c
  ) } };
  ns = dlog(ns, `${card.name}: untapped ${tgtC.name}.`, 'effect');
}
break;
}
case "psionicEntity": {
if (tgt === 'p' || tgt === 'o') ns = hurt(ns, tgt, 2, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
else if (tgtC) {
  ns = hurtCreature(ns, tgtC.iid, 2, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
}
const pEntity = ns[caster].bf.find(c => c.name === 'Psionic Entity');
if (pEntity) {
  ns = hurtCreature(ns, pEntity.iid, 3, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
}
ns = dlog(ns, `Psionic Entity: 2 damage to target; 3 damage to itself.`, 'effect');
break;
}
case "globalDebuffPower1EOT": {
for (const w of ['p', 'o']) {
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c =>
    isCre(c) ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: -1 }] } : c
  ) } };
}
ns = dlog(ns, `${card.name}: all creatures get -1/-0 until end of turn.`, 'effect');
break;
}
case "debuffTargetPower1EOT": {
if (tgtC) {
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid
      ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: -1 }] }
      : c
  ) } };
  ns = dlog(ns, `${card.name}: ${tgtC.name} gets -1/-0 until end of turn.`, 'effect');
}
break;
}
case "preventDamage1Any":
case "preventDamage1Creature": {
if (tgt === 'p' || tgt === 'o') {
  ns = { ...ns, [tgt]: { ...ns[tgt], damageShield: (ns[tgt].damageShield || 0) + 1 } };
  ns = dlog(ns, `${card.name}: prevented 1 damage to ${tgt}.`, 'effect');
} else if (tgtC) {
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, damageShield: (c.damageShield || 0) + 1 } : c
  ) } };
  ns = dlog(ns, `${card.name}: ${tgtC.name} has 1 damage prevented.`, 'effect');
}
break;
}
// preventDamage2Creature (Kei Takahashi) is a new sibling rather than a parameterized
// preventDamage1Creature -- Oasis relies on the fixed 1-damage amount above.
case "preventDamage2Creature": {
if (tgtC) {
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, damageShield: (c.damageShield || 0) + 2 } : c
  ) } };
  ns = dlog(ns, `${card.name}: ${tgtC.name} has 2 damage prevented.`, 'effect');
} else {
  ns = dlog(ns, `${card.name}'s ability fizzles -- no legal creature target.`, 'effect');
}
break;
}
case "ebonyHorse": {
if (tgtC) {
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, tapped: false, attacking: false, ebonyHorsed: true } : c
  ) } };
  ns = { ...ns, attackers: ns.attackers.filter(id => id !== tgtC.iid) };
  ns = dlog(ns, `${card.name}: ${tgtC.name} untapped and removed from combat.`, 'effect');
}
break;
}
case "fightTargets": {
// Arena: "Tap target creature you control and target creature of an opponent's
// choice they control. Those creatures fight each other."
// SIMPLIFICATION: the opponent picks when this resolves, not when it is activated,
// and never gets asked: chooseFighter picks for either side.
const f1 = tgtC;
const f2 = getBF(ns, item.targets?.[1]) ?? (f1 && chooseFighter(ns, opp, f1));
if (!f1 || !isCre(f1) || !f2) {
  ns = dlog(ns, `${card.name} fizzles -- nobody to fight.`, 'effect');
  break;
}
for (const f of [f1, f2]) ns = tapPermanent(ns, f.controller, f.iid);
const p1 = getPow(f1, ns), p2 = getPow(f2, ns);
ns = dlog(ns, `${card.name}: ${f1.name} and ${f2.name} fight.`, 'effect');
// Both are hurt before either of them can die.
if (p2 > 0 && getBF(ns, f1.iid)) ns = hurtCreature(ns, f1.iid, p2, f2.name, { sourceIid: f2.iid, sourceType: 'creature', sourceCard: f2 }, { settle: false });
if (p1 > 0 && getBF(ns, f2.iid)) ns = hurtCreature(ns, f2.iid, p1, f1.name, { sourceIid: f1.iid, sourceType: 'creature', sourceCard: f1 }, { settle: false });
ns = checkDeath(ns);
break;
}
case "warBarge": {
if (tgtC) {
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid
      ? { ...c, eotBuffs: [...(c.eotBuffs || []), { keywords: [KEYWORDS.ISLANDWALK.id], warBargeIid: card.iid }] } // Read in zMove.
      : c
  ) } };
  ns = dlog(ns, `${card.name}: ${tgtC.name} gains islandwalk until end of turn.`, 'effect');
}
break;
}
case "sandalsOfAbdallah": {
// Grants islandwalk until EOT. zMove destroys the artifact if the creature dies before that.
if (tgtC) {
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid
      ? { ...c, eotBuffs: [...(c.eotBuffs || []), { keywords: [KEYWORDS.ISLANDWALK.id], sandalsIid: card.iid }] }
      : c
  ) } };
  ns = dlog(ns, `${card.name}: ${tgtC.name} gains islandwalk until end of turn.`, 'effect');
}
break;
}
case "destroyLandAura": {
// Targets an Aura attached to a land. Two storage patterns exist:
//   1. BF-standalone cards with enchantedLandIid (Kudzu-style) -- tgtC resolves normally.
//   2. Embedded aura records in land.enchantments[] (Wild Growth-style) -- tgtC is null; match by iid.
if (tgtC && tgtC.enchantedLandIid) {
  ns = zMove(ns, tgtC.iid, tgtC.controller, tgtC.controller, "gy");
  ns = dlog(ns, `${card.name} destroys ${tgtC.name}.`, "effect");
} else if (tgt) {
  // Search all lands for an embedded aura record matching tgt iid.
  let found = false;
  for (const side of ["p", "o"]) {
    const landIdx = ns[side].bf.findIndex(l => isLand(l) && (l.enchantments || []).some(e => e.iid === tgt));
    if (landIdx >= 0) {
      const land = ns[side].bf[landIdx];
      const aura = land.enchantments.find(e => e.iid === tgt);
      ns = destroyAura(ns, land, aura);
      ns = dlog(ns, `${card.name} destroys ${aura.name}.`, "effect");
      found = true;
      break;
    }
  }
  if (!found) ns = dlog(ns, `${card.name} fizzles -- no valid land Aura target.`, "effect");
}
break;
}
// Pyramids mode 2: "The next time target land would be destroyed this turn,
// remove all damage marked on it instead." Pushes a shield entry consumed by
// destroyLand(). Land-only targeting is enforced pre-resolution by
// isLandOnlyTarget's click-routing guard -- this check is defense-in-depth,
// matching the established convention (unreachable through normal play).
case "preventLandDestructionOnce": {
if (!tgtC || !isLand(tgtC)) { ns = dlog(ns, `${card.name} fizzles -- no valid land target.`, "effect"); break; }
ns = { ...ns, turnState: { ...ns.turnState, landDestructionShields: { ...ns.turnState.landDestructionShields, [tgtC.iid]: [...(ns.turnState.landDestructionShields?.[tgtC.iid] || []), { shieldSourceIid: card.iid, shieldSourceName: card.name }] } } };
ns = dlog(ns, `${card.name} shields ${tgtC.name} against destruction.`, "effect");
break;
}
// Jade Statue: "This artifact becomes a 3/6 Golem artifact creature until end of combat."
case "jadeStatue": {
if (!getBF(ns, card.iid)) break;
ns = becomeCreature(ns, card.iid, { addTypes: ['Creature'], setSubtypes: ['Golem'] }, 3, 6, 'combat');
ns = dlog(ns, `${card.name} becomes a 3/6 Golem until end of combat.`, 'effect');
break;
}
case "grantBandingEOT": {
if (tgtC) {
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid
      ? { ...c, eotBuffs: [...(c.eotBuffs || []), { keywords: [KEYWORDS.BANDING.id] }] }
      : c
  ) } };
  ns = dlog(ns, `${tgtC.name} gains banding until end of turn.`, 'effect');
}
break;
}
case "addManaWithSelfDamage": {
const manaColor = item.card.mana || 'B';
const selfDmg = item.card.selfDamage || (item.card.mod?.selfDamage) || 1;
ns = { ...ns, [caster]: { ...ns[caster], mana: { ...ns[caster].mana, [manaColor]: (ns[caster].mana[manaColor] || 0) + 1 } } };
ns = hurt(ns, caster, selfDmg, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
ns = dlog(ns, `${card.name}: added {${manaColor}}; ${caster} takes ${selfDmg} damage.`, 'mana');
break;
}
// --- END GROUP P CASES -------------------------------------------------------
// --- BATCH 1B: Wall destruction, sacrifice-cost abilities --------------------
case "destroyWall": {
if (tgtC && tgtC.subtype?.includes('Wall')) {
  ns = destroyPermanent(ns, tgtC, card);
} else {
  ns = dlog(ns, `${card.name}'s ability fizzles -- no legal Wall target.`, "effect");
}
break;
}
case "destroyArtifactSac": {
if (tgtC && isArt(tgtC)) {
  if (hasKw(tgtC, KEYWORDS.INDESTRUCTIBLE.id, ns)) {
    ns = dlog(ns, `${tgtC.name} is indestructible.`, 'effect');
  } else {
    ns = destroyPermanent(ns, tgtC, card);
  }
} else {
  ns = dlog(ns, `${card.name}'s ability fizzles -- no legal artifact target.`, "effect");
}
break;
}
case "pingCombatant": {
const isAttackingC = (ns.attackers || []).includes(tgtC?.iid);
const isBlockingC = tgtC?.blocking != null;
if (tgtC && (isAttackingC || isBlockingC)) {
  ns = hurtCreature(ns, tgtC.iid, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  ns = dlog(ns, `${card.name} deals 1 damage to ${tgtC.name}.`, "effect");
} else {
  ns = dlog(ns, `${card.name}'s ability fizzles -- target is not attacking or blocking.`, "effect");
}
break;
}
// pingCombatant2/pingCombatant3 (Tor Wauki/Lady Caleria) are new sibling cases rather
// than a parameterized pingCombatant -- D'Avenant Archer relies on the fixed 1-damage
// amount above and is left untouched.
case "pingCombatant2": {
const isAttackingC2 = (ns.attackers || []).includes(tgtC?.iid);
const isBlockingC2 = tgtC?.blocking != null;
if (tgtC && (isAttackingC2 || isBlockingC2)) {
  ns = hurtCreature(ns, tgtC.iid, 2, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  ns = dlog(ns, `${card.name} deals 2 damage to ${tgtC.name}.`, "effect");
} else {
  ns = dlog(ns, `${card.name}'s ability fizzles -- target is not attacking or blocking.`, "effect");
}
break;
}
case "pingCombatant3": {
const isAttackingC3 = (ns.attackers || []).includes(tgtC?.iid);
const isBlockingC3 = tgtC?.blocking != null;
if (tgtC && (isAttackingC3 || isBlockingC3)) {
  ns = hurtCreature(ns, tgtC.iid, 3, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  ns = dlog(ns, `${card.name} deals 3 damage to ${tgtC.name}.`, "effect");
} else {
  ns = dlog(ns, `${card.name}'s ability fizzles -- target is not attacking or blocking.`, "effect");
}
break;
}
case "cuombajjWitches": {
// First damage: player-chosen target (creature or player).
// SIMPLIFICATION: second damage target (opponent's choice) resolved deterministically:
// highest-effective-toughness creature on the caster's side, or the caster player if none.
// True opponent-choice UI is deferred to a future batch.
if (tgt === "p" || tgt === "o") {
  ns = hurt(ns, tgt, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  ns = dlog(ns, `${card.name} deals 1 damage to ${tgt} (player choice).`, "effect");
} else if (tgtC) {
  ns = hurtCreature(ns, tgtC.iid, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  ns = dlog(ns, `${card.name} deals 1 damage to ${tgtC.name} (player choice).`, "effect");
} else {
  ns = dlog(ns, `${card.name}'s first damage fizzles -- no target.`, "effect");
}
// Second damage: deterministic fallback for opponent's choice.
const cwCasterCres = ns[caster].bf.filter(isCre);
if (cwCasterCres.length > 0) {
  const cwOppTgt = cwCasterCres.reduce((best, c) => {
    const eff = (c.toughness || 0) + (c.counters?.P1P1 || 0) - (c.counters?.M1M1 || 0);
    const bestEff = (best.toughness || 0) + (best.counters?.P1P1 || 0) - (best.counters?.M1M1 || 0);
    return eff > bestEff || (eff === bestEff && c.iid < best.iid) ? c : best;
  });
  ns = hurtCreature(ns, cwOppTgt.iid, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  ns = dlog(ns, `${card.name} deals 1 damage to ${cwOppTgt.name} (opponent's choice, deterministic).`, "effect");
} else {
  ns = hurt(ns, caster, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  ns = dlog(ns, `${card.name} deals 1 damage to ${caster} (opponent's choice, deterministic).`, "effect");
}
break;
}
// --- END BATCH 1B CASES ------------------------------------------------------
case "balance": {
  ns = balanceFrom(ns, "land");
  break;
}
case "drainPower": {
const oppLands = ns[opp].bf.filter(c => isLand(c) && !c.tapped);
for (const l of oppLands) ns = tapPermanent(ns, opp, l.iid);
const mp = { ...ns[caster].mana };
oppLands.forEach(l => { const m = l.produces?.[0] || "C"; mp[m] = (mp[m] || 0) + 1; });
// "... and you add the mana lost this way" includes what they already had.
for (const [m, n] of Object.entries(ns[opp].mana)) mp[m] = (mp[m] || 0) + n;
ns = { ...ns, [caster]: { ...ns[caster], mana: mp }, [opp]: { ...ns[opp], mana: { W:0,U:0,B:0,R:0,G:0,C:0 } } };
ns = dlog(ns, `${card.name} drains opponent's mana.`, "effect");
break;
}
case "manaShort": {
const who2 = tgt || opp;
const shortLands = ns[who2].bf.filter(c => isLand(c));
for (const l of shortLands) ns = tapPermanent(ns, who2, l.iid);
ns = { ...ns, [who2]: { ...ns[who2], mana: { W:0,U:0,B:0,R:0,G:0,C:0 } } };
ns = dlog(ns, `${card.name} taps all lands and drains mana pool.`, "effect");
break;
}
case "tapTarget": {
// Twiddle: "You may tap or untap." On something tapped, only untapping it does anything.
if (tgtC?.tapped && card.mayUntap) {
  ns = checkControlGrants(resolveEff(ns, { ...item, card: { ...card, effect: "untapTarget" } }));
  break;
}
if (card.id === "relic_barrier" && !isArt(tgtC)) break; // "Tap target artifact."
if (tgtC) ns = tapPermanent(ns, tgtC.controller, tgtC.iid);
ns = dlog(ns, `${card.name} taps ${tgtC?.name || "target"}.`, "effect");
break;
}
case "mill2": {
for (let i = 0; i < 2; i++) {
if (!ns[opp].lib.length) break;
const [top, ...rest] = ns[opp].lib;
ns = { ...ns, [opp]: { ...ns[opp], lib: rest, gy: [...ns[opp].gy, top] } };
}
ns = dlog(ns, `${card.name} mills 2 cards.`, "effect");
break;
}
// Ashnod's Altar: the creature was sacrificed as the cost. See ACTIVATE_ABILITY.
case "sacrificeForMana": {
ns = { ...ns, [caster]: { ...ns[caster], mana: { ...ns[caster].mana, C: (ns[caster].mana.C || 0) + 2 } } };
ns = dlog(ns, `${card.name} adds CC.`, "mana");
break;
}
case "untapLand": {
const tland = tgtC || ns[caster].bf.filter(isLand)[0];
if (tland) ns = { ...ns, [tland.controller]: { ...ns[tland.controller], bf: ns[tland.controller].bf.map(c => c.iid === tland.iid ? { ...c, tapped: false } : c) } };
break;
}
case "berserk": {
if (!tgtC) {
ns = dlog(ns, `Berserk fizzled — no valid target.`, "effect");
break;
}
const pow = getPow(tgtC, ns);
ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, eotBuffs: [...(c.eotBuffs||[]), { power: pow, keywords: [KEYWORDS.TRAMPLE.id] }], berserked: true } : c) } };
ns = dlog(ns, `Berserk doubles ${tgtC.name}'s power.`, "effect");
break;
}
// Blaze of Glory: "Target creature defending player controls can block any
// number of creatures this turn. It blocks each attacking creature this
// turn if able." Sets a flag only -- no explicit DECLARE_BLOCKER action is
// required or expected for the extra attackers; getEffectiveBlockers (below)
// synthesizes this creature as blocking every attacker it can legally block
// at read time. "If able" falls out of that same canBlockDuel check, so no
// separate must-block enforcement is needed (this is a hard capability
// grant, unlike Lure's must-block requirement, which stays AI-only per
// existing precedent -- see planBlock's lureAttId handling in AI.js).
case "blazeOfGlory": {
if (!tgtC || !isCre(tgtC)) {
ns = dlog(ns, `Blaze of Glory fizzles -- no valid creature target.`, "effect");
break;
}
ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, blocksAllAttackers: true } : c) } };
ns = dlog(ns, `${tgtC.name} can block any number of attacking creatures this turn.`, "effect");
break;
}
case "forkSpell": {
// Fork: a red copy of an instant or sorcery goes on the stack above the original.
// item.copyTgt is the new target that RESOLVE_STACK was given, if any.
const original = findStackTarget(ns.stack, tgt, item.id);
if (!original || original.isAbility || !(isInst(original.card) || isSort(original.card))) {
ns = dlog(ns, `${card.name} fizzles -- no legal target.`, "effect");
break;
}
const copyCard = { ...original.card, iid: makeId(), color: card.copyColor ?? "R" }; // Copy Spell makes a blue one.
const newTgtC = item.copyTgt ? getBF(ns, item.copyTgt) : null;
const retarget = item.copyTgt && !(newTgtC && isProtectedFromSource(newTgtC, copyCard, ns));
ns = { ...ns, stack: [...ns.stack, { ...original, id: makeId(), card: copyCard, caster, isCopy: true,
targets: retarget ? [item.copyTgt, ...original.targets.slice(1)] : original.targets }] };
ns = dlog(ns, `${card.name} copies ${original.card.name}.`, "effect");
break;
}
case "channel": {
  ns = { ...ns, [caster]: { ...ns[caster], channelActive: true }};
  ns = dlog(ns, `${card.name}: ${caster} may pay life for colorless mana this turn.`, "effect");
  break;
}
// Control Magic and Steal Artifact: "You control enchanted creature (artifact)."
case "stealCreature":
case "controlCreature": {
  if (tgtC) {
    ns = attachAura(ns, tgtC.iid, card, caster, { givesControl: true });
    ns = changeControl(ns, tgtC.iid, caster, { grantorIid: card.iid, condition: 'whileGrantorControlled' });
    ns = dlog(ns, `${card.name} takes control of ${tgtC.name}.`, "effect");
    if (card.tapsHost && getBF(ns, tgtC.iid)) ns = tapPermanent(ns, caster, tgtC.iid); // Convert Creature
  }
  break;
}
// Layer 1: Copy Artifact, Clone and Vesuvan Doppelganger. COPIERS has how they differ.
// Vesuvan Doppelganger: "You may have this creature enter as a copy of any
// creature on the battlefield, except it doesn't copy that creature's color
// and it has 'At the beginning of your upkeep, you may have this creature
// become a copy of target creature, except it doesn't copy that creature's
// color and it has this ability.'"
// Adapted from Card-Forge/forge (v/vesuvan_doppelganger.txt), GPL-3.0. See
// THIRD_PARTY_NOTICES.md.
case "copyPermanentCharacteristics":
case "copyEnchantment":
case "copyChaos":
case "clone":
case "changeling":
case "mimic":
case "vesuvanEtbCopy": {
  // Declined, or nothing legal to copy: it enters as itself. Copy Artifact stays inert, and a 0/0
  // Shapeshifter dies to state-based actions.
  if (!tgtC || !COPIERS[card.effect].legal(tgtC)) break;
  // The copy is on the battlefield already, or as a Mold Demon perhaps already gone.
  ns = { ...enterAsCopy(ns, card, tgtC, caster), skipEtbPush: true };
  break;
}
// Dance of Many: "When Dance of Many enters, create a token that's a copy of
// target nontoken creature." Uses the same ETB-copy call shape as
// enterAsCopy (applyPermanentCopy with a
// not-yet-on-any-battlefield sourceCardIid), but the token is a SEPARATE
// permanent from Dance of Many itself (Dance of Many stays on the
// battlefield as its own Enchantment, unlike Copy Artifact which becomes the
// copy). Wires the bidirectional link (linkedTokenIid on Dance of Many,
// sourceIid on the token) so each side's leaves-the-battlefield trigger can
// find the other -- see danceOfManyExileToken/the dance_of_many
// orphan-check in the PHASE.UPKEEP block.
// Adapted from Card-Forge/forge (d/dance_of_many.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "danceOfManyCopy": {
  if (!tgtC || !isCre(tgtC) || tgtC.isToken) { ns = dlog(ns, `${card.name}: no legal nontoken creature target -- fizzles.`, "effect"); break; }
  const tokenIid = makeId();
  const { copied } = applyPermanentCopy(ns, tokenIid, tgtC);
  // The ability belongs to Dance of Many, so it isn't among the values that a copy of the token gets.
  const newToken = { ...enteringCopy(copied, tokenIid, ns, caster), isToken: true, sourceIid: card.iid,
    triggeredAbilities: [...copied.triggeredAbilities, DANCE_OF_MANY_TOKEN_LEAVES_ABILITY] };
  // Dance of Many resolves before RESOLVE_STACK's own ETB push runs (see its
  // alreadyOnBf guard), so its own bf entry -- carrying linkedTokenIid and
  // the leaves-bf trigger -- must be pushed here directly, same as Copy
  // Artifact/Oubliette above, rather than relying on a .map() over an entry
  // that doesn't exist on the battlefield yet.
  const domPerm = {
    ...card, controller: caster, enterTs: ns.layerClock ?? 0,
    tapped: false, summoningSick: true, attacking: false, blocking: null,
    damage: 0, counters: {}, eotBuffs: [], enchantments: [], tokens: [], exerted: false,
    linkedTokenIid: tokenIid,
    triggeredAbilities: [DANCE_OF_MANY_ITSELF_LEAVES_ABILITY],
  };
  // skipEtbPush: if the token goes at once (a Mold Demon without Swamps), Dance of Many has been sacrificed by then.
  ns = { ...ns, skipEtbPush: true, [caster]: { ...ns[caster], bf: [...ns[caster].bf, newToken, domPerm] } };
  ns = cursed(enterEffect(dlog(ns, `${card.name} creates a token copy of ${tgtC.name}.`, "effect"), newToken), tokenIid);
  break;
}
// Hazezon Tamar: "create X Sand Warrior tokens at the beginning of your next
// upkeep, where X is the number of lands you control at that time." Lands
// are counted NOW (at ETB resolution) per the printed wording ("at that
// time" refers to the moment of counting, i.e. resolution, not the later
// upkeep) and queued via pendingUpkeepTokens -- same delayed-token shape as
// Rukh Egg's pendingEndStepTokens, drained in the PHASE.UPKEEP block instead
// of PHASE.END.
// Adapted from Card-Forge/forge (h/hazezon_tamar.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "hazezonTamarEtb": {
  const landCount = ns[caster].bf.filter(isLand).length;
  ns = { ...ns, pendingUpkeepTokens: [...(ns.pendingUpkeepTokens || []), { tokenId: 'sand_warrior', count: landCount, controller: caster, sourceIid: card.iid }] };
  ns = dlog(ns, `${card.name}: will create ${landCount} Sand Warrior token(s) at the beginning of your next upkeep.`, "effect");
  break;
}
// Giant Slug: "{5}: At the beginning of your next upkeep, choose a basic land
// type. This creature gains landwalk of the chosen type until the end of
// that turn." Queued via pendingUpkeepLandwalk -- same delayed-effect shape
// as Hazezon Tamar's pendingUpkeepTokens above, drained in the PHASE.UPKEEP
// block instead of resolving anything here.
// Adapted from Card-Forge/forge (g/giant_slug.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "giantSlugScheduleLandwalk": {
  ns = { ...ns, pendingUpkeepLandwalk: [...(ns.pendingUpkeepLandwalk || []), { controller: caster, sourceIid: card.iid }] };
  ns = dlog(ns, `${card.name}: will choose a basic land type at the beginning of your next upkeep.`, "effect");
  break;
}
case "aladdinsSteal": {
  // Layer 2: Aladdin activated ability. Control change conditional on Aladdin staying in play.
  // Guardian Beast prevents control of noncreature artifacts.
  if (tgtC && isArt(tgtC) && !isCre(tgtC) && ns[tgtC.controller].bf.some(c => c.id === 'guardian_beast' && !c.tapped)) {
    ns = dlog(ns, `Guardian Beast prevents ${card.name} from stealing ${tgtC.name}.`, 'effect');
    break;
  }
  if (!tgtC || !isArt(tgtC)) break;
  ns = changeControl(ns, tgtC.iid, caster, { grantorIid: card.iid, condition: 'whileGrantorControlled' });
  ns = dlog(ns, `${card.name} takes control of ${tgtC.name}.`, 'effect');
  break;
}
case "oldManSteal": {
  // Layer 2: Old Man of the Sea activated ability. Control conditional on Old Man staying tapped
  // and on the stolen creature staying no stronger than him. See checkControlGrants.
  if (!tgtC || !isCre(tgtC)) break;
  const oldMan = ns[caster].bf.find(c => c.iid === card.iid);
  if (!oldMan) break;
  const oldManPow = getPow(oldMan, ns);
  if (getPow(tgtC, ns) > oldManPow) {
    ns = dlog(ns, `${card.name}: ${tgtC.name} has too much power — fizzles.`, 'effect');
    break;
  }
  ns = changeControl(ns, tgtC.iid, caster, { grantorIid: card.iid, condition: 'whileTappedAndPowerLte' });
  ns = dlog(ns, `${card.name} takes control of ${tgtC.name}.`, 'effect');
  break;
}
case "rubiniaSteal": {
  // Layer 2: Rubinia Soulsinger activated ability. Control conditional on
  // Rubinia staying tapped and under the caster's control -- no power
  // ceiling, unlike Old Man of the Sea.
  if (!tgtC || !isCre(tgtC)) break;
  ns = changeControl(ns, tgtC.iid, caster, { grantorIid: card.iid, condition: 'whileGrantorControlledAndTapped' });
  ns = dlog(ns, `${card.name} takes control of ${tgtC.name}.`, 'effect');
  break;
}
case "textSwapColor": {
  // Layer 3: Sleight of Mind. The new word goes straight into the fields that hold the
  // old one, so everything in the engine and the AI sees it. The card's color stays.
  if (!tgtC) break;
  const fromColor = item.fromColor;
  const toColor = item.toColor;
  if (!fromColor || !toColor) { ns = dlog(ns, `${card.name}: no color substitution specified.`, 'info'); break; }
  const reworded = swapColorWord(tgtC, fromColor, toColor);
  if (!reworded) { ns = dlog(ns, `${card.name}: ${tgtC.name} has no such word.`, 'effect'); break; }
  // zMove puts the printed words back when the card leaves the battlefield.
  const { protection, damageShieldColors, targets: lordOf, activated, text } = tgtC;
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid
      ? { ...reworded, printedWords: tgtC.printedWords ?? { protection, damageShieldColors, targets: lordOf, activated, text } }
      : c
  ) } };
  ns = dlog(ns, `${card.name}: ${fromColor} -> ${toColor} on ${tgtC.name}.`, 'effect');
  break;
}
case "textSwapLandtype": {
  // Layer 3: Magical Hack. Baked-in keyword swap so hasKw / AI reads the substituted value.
  if (!tgtC) break;
  const fromKw = item.fromKw;
  const toKw = item.toKw;
  if (!fromKw || !toKw) { ns = dlog(ns, `${card.name}: no land-type substitution specified.`, 'info'); break; }
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid
      ? { ...c, keywords: (c.keywords ?? []).map(kw => kw === fromKw ? toKw : kw),
          textSwap: { type: 'landtype', from: fromKw, to: toKw, enterTs: ns.layerClock ?? 0 } }
      : c
  ) } };
  ns = dlog(ns, `${card.name}: ${fromKw} -> ${toKw} on ${tgtC.name}.`, 'effect');
  break;
}
case "addCounterSelf": {
  const selfCard = tgtC || ns[caster].bf.find(c => c.iid === card.iid);
  if (selfCard) {
    ns = { ...ns, [selfCard.controller]: { ...ns[selfCard.controller], bf: ns[selfCard.controller].bf.map(c =>
      c.iid === selfCard.iid ? { ...c, counters: { ...c.counters, P1P1: (c.counters.P1P1 || 0) + 1 } } : c
    )}};
    ns = dlog(ns, `${card.name} adds a +1/+1 counter.`, "effect");
  }
  break;
}
case "drainLife": {
// Consume Spirit: "you gain X life." Drain Life: "You gain life equal to the damage dealt, but not more life than the
// player's life total before the damage was dealt [...] or the creature's toughness."
const drainMeta = { sourceIid: card.iid, sourceType: inferSourceType(card) };
let gained = xVal;
if (tgtC) {
const toughness = getTou(tgtC, ns);
ns = hurtCreature(ns, tgtC.iid, xVal, card.name, drainMeta);
const alive = getBF(ns, tgtC.iid);
if (card.id === "drain_life") gained = Math.min(alive ? alive.damage - tgtC.damage : xVal, toughness);
} else if (tgt === "p" || tgt === "o") {
const before = ns[tgt].life;
ns = hurt(ns, tgt, xVal, card.name, drainMeta);
if (card.id === "drain_life") gained = Math.min(before - ns[tgt].life, before);
} else break;
if (gained > 0) ns = hurt(ns, caster, -gained, card.name, drainMeta);
break;
}
// Rag Man: "Target opponent reveals their hand and discards a creature card at random."
case "discardRandomCreature": {
const creatureCards = ns[opp].hand.filter(isCre);
ns = dlog(ns, `${card.name}: ${opp} reveals ${ns[opp].hand.map(c => c.name).join(", ") || "an empty hand"}.`, "effect");
if (!creatureCards.length) break;
const [lost] = shuffle(creatureCards);
ns = dlog(discardCard(ns, opp, lost.iid, { cause: 'effect', sourceName: card.name }), `${opp} discards ${lost.name}.`, "effect");
break;
}
// Gaea's Liege: "Target land becomes a Forest until this creature leaves the battlefield." See layers.js.
case "becomeForestWhileHere": {
if (!tgtC || !isLand(tgtC) || !getBF(ns, card.iid)) break;
ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => (c.iid === tgtC.iid ? { ...c, forestWhile: card.iid } : c)) } };
ns = dlog(ns, `${tgtC.name} becomes a Forest.`, "effect");
break;
}
// Witch Hunter
case "pingPlayer": {
if (tgt === "p" || tgt === "o") ns = hurt(ns, tgt, 1, card.name, srcMeta);
break;
}
case "bounceOpposingCreature": {
if (!tgtC || !isCre(tgtC) || tgtC.controller === caster) break;
ns = dlog(zMove(ns, tgtC.iid, tgtC.controller, tgtC.controller, "hand"), `${card.name} returns ${tgtC.name}.`, "effect");
break;
}
// Rock Hydra
case "preventDamage1Self": {
ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c => (c.iid === card.iid ? { ...c, damageShield: (c.damageShield || 0) + 1 } : c)) } };
ns = dlog(ns, `${card.name}: the next 1 damage to it is prevented.`, "effect");
break;
}
case "syphonSoul": ns = hurt(hurt(ns, opp, 2, "Syphon Soul", { sourceIid: card.iid, sourceType: inferSourceType(card) }), caster, -2, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) }); break;
case "shuffleGraveyardIn": {
const who3 = tgt || caster;
ns = { ...ns, [who3]: { ...ns[who3], lib: shuffle([...ns[who3].lib, ...ns[who3].gy]), gy: [] } };
ns = dlog(ns, `${card.name} shuffles graveyard into library.`, "effect");
break;
}
case "bazaarActivate": {
ns = performDraws(ns, caster, 2, [{ id: "discardChosen", count: 3, sourceName: card.name }]);
break;
}
// Lifeforce, Deathgrip, Stromgald Cabal: "Counter target <color> spell."
case "counterBlack":
case "counterGreen":
case "counterWhite": {
const spell = findStackTarget(ns.stack, tgt, item.id);
if (!spell || spell.isAbility || !(spell.card.color ?? "").includes(counterColorOf(card))) {
ns = dlog(ns, `${card.name} fizzles -- no legal target.`, "effect");
break;
}
ns = dlog(counterSpell(ns, spell), `${card.name} counters ${spell.card.name}.`, "effect");
break;
}
case "returnArtifacts": {
const raTgt = tgt === "p" || tgt === "o" ? tgt : opp;
const raArts = [...ns[raTgt].bf.filter(isArt)];
for (const ra of raArts) ns = zMove(ns, ra.iid, raTgt, raTgt, "hand");
ns = dlog(ns, `${card.name} returns all artifacts to ${raTgt}'s hand.`, "effect");
break;
}
case "setPT02": {
if (tgtC && tgtC.iid !== card.iid) {
ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
  c.iid === tgtC.iid
    ? { ...c, eotBuffs: [...(c.eotBuffs || []), { layerDef: { layer: "7b", setPower: 0, setToughness: 2 } }] }
    : c
) } };
ns = dlog(ns, `${tgtC.name} becomes 0/2 until end of turn.`, "effect");
}
break;
}
// Nettling Imp: "Choose target non-Wall creature the active player has controlled
// continuously since the beginning of the turn. That creature attacks this turn if
// able. Destroy it at the beginning of the next end step if it didn't attack this turn."
case "forceAttack": {
if (!tgtC || !isCre(tgtC) || tgtC.subtype?.includes("Wall") || tgtC.controller !== ns.active || tgtC.summoningSick) {
ns = dlog(ns, `${card.name} fizzles -- no legal target.`, "effect");
break;
}
const faCtrl = tgtC.controller;
ns = { ...ns, [faCtrl]: { ...ns[faCtrl], bf: ns[faCtrl].bf.map(c => c.iid === tgtC.iid ? { ...c, mustAttack: true, destroyIfIdleAtEnd: true } : c) } };
ns = dlog(ns, `${tgtC.name} must attack this turn.`, "effect");
break;
}
case "triskelionPing": {
  const tri = ns[caster].bf.find(c => c.iid === card.iid);
  if (tri && (tri.counters?.P1P1 || 0) > 0) {
    ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c =>
      c.iid === card.iid
        ? { ...c, counters: { ...c.counters, P1P1: (c.counters.P1P1 || 0) - 1 } }
        : c
    ) } };
    if (tgt === "p" || tgt === "o") ns = hurt(ns, tgt, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
    else if (tgtC) {
      ns = hurtCreature(ns, tgtC.iid, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
    }
    ns = dlog(ns, `${card.name} removes a counter and deals 1 damage.`, "effect");
  }
  break;
}
// Osai Vultures: "Remove two carrion counters from this creature: This
// creature gets +1/+1 until end of turn." Cost-availability is also gated at
// the ACTIVATE_ABILITY pre-flight step (mirrors the sacArt/sacCre gate); this
// inline check mirrors Triskelion's belt-and-suspenders pattern.
// Adapted from Card-Forge/forge (o/osai_vultures.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "osaiVulturesPump": {
  const ov = ns[caster].bf.find(c => c.iid === card.iid);
  if (ov && (ov.counters?.CARRION || 0) >= 2) {
    ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c =>
      c.iid === card.iid
        ? { ...c, counters: { ...c.counters, CARRION: c.counters.CARRION - 2 }, eotBuffs: [...(c.eotBuffs || []), { power: 1, toughness: 1 }] }
        : c
    ) } };
    ns = dlog(ns, `${card.name} removes two carrion counters and gets +1/+1 until end of turn.`, "effect");
  }
  break;
}
// Scavenging Ghoul: "Remove a corpse counter from this creature: Regenerate
// this creature." Checked inline (Triskelion's counter-cost convention), not
// via a generic pre-flight gate.
// Adapted from Card-Forge/forge (s/scavenging_ghoul.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "scavengingGhoulRegen": {
  const sg = ns[caster].bf.find(c => c.iid === card.iid);
  if (sg && (sg.counters?.CORPSE || 0) > 0) {
    ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c =>
      c.iid === card.iid
        ? { ...c, counters: { ...c.counters, CORPSE: c.counters.CORPSE - 1 }, regenerating: true }
        : c
    ) } };
    ns = dlog(ns, `${card.name} removes a corpse counter and will regenerate.`, "effect");
  }
  break;
}

// -- A9 Upkeep-Restricted Activated-Ability batch (5 cards) -----------------

// Dwarven Weaponsmith: "Put a +1/+1 counter on target creature." Same shape
// as Ashnod's Transmogrant's counterAndArtifactType, minus the artifact-type
// change and the nonartifact restriction (this one can hit any creature).
case "dwarvenWeaponsmithCounter": {
  if (tgtC) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid
        ? { ...c, counters: { ...c.counters, P1P1: (c.counters?.P1P1 || 0) + 1 } }
        : c
    ) } };
    ns = dlog(ns, `${card.name}: ${tgtC.name} gets a +1/+1 counter.`, "effect");
  }
  break;
}

// Hell's Caretaker: "Return target creature card from your graveyard to the
// battlefield." Same gyCardChoice mechanism as regrowth/regrowthCreature
// (Raise Dead, Adun Oakenshield), but returns to "bf" instead of "hand".
// RULING (2018-03-16): Hell's Caretaker can be the creature sacrificed to pay
// its own cost, but can never be the target of its own ability -- so the
// source's own iid is excluded from eligible targets unconditionally, not
// just when it happens to be the sacrificed creature.
case "hellsCaretakerReanimate": {
  const myC = ns[caster].gy.filter(c => isCre(c) && c.iid !== card.iid);
  const gyTgtC = tgt ? myC.find(c => c.iid === tgt) : null;
  if (gyTgtC) {
    ns = applyHellsCaretakerReturn(ns, gyTgtC.iid, caster, card.name);
  } else if (myC.length > 1) {
    ns = createPendingChoice(ns, {
      sourceCardId: card.iid,
      controller: caster,
      kind: 'gyCardChoice',
      mode: 'hellsCaretakerReanimate',
      cardName: card.name,
      options: myC.map(c => ({ id: c.iid, label: c.name })),
    });
  } else if (myC.length === 1) {
    ns = applyHellsCaretakerReturn(ns, myC[0].iid, caster, card.name);
  }
  break;
}

// Life Matrix: puts a matrix counter on target creature and grants it a
// counter-cost regenerate ability. Combines two existing idioms: the
// Regeneration Aura's "c.activated || {...}" grant-if-none-present convention
// (see the Aura-attach code, card.mod.regenerationAura) and the counter-cost
// regen idiom (Scavenging Ghoul's CORPSE counter / Triskelion's convention).
// Same caveat as the Aura precedent: if the target already has an activated
// ability, this does not overwrite it (matches existing behavior, not a new
// limitation introduced here).
case "grantMatrixCounterRegen": {
  if (tgtC) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid
        ? { ...c, counters: { ...c.counters, MATRIX: (c.counters?.MATRIX || 0) + 1 }, activated: ownAbility(c) || { cost: "counter", effect: "matrixRegen" } }
        : c
    ) } };
    ns = recomputeTypeEffects(ns); // What Zombie Master gives moves over.
    ns = dlog(ns, `${card.name} puts a matrix counter on ${tgtC.name}.`, "effect");
  }
  break;
}
// The granted ability itself: "Remove a matrix counter from this creature:
// Regenerate this creature." Once granted, `card` here refers to the
// creature bearing the granted ability, not Life Matrix.
case "matrixRegen": {
  const mc = ns[caster].bf.find(c => c.iid === card.iid);
  if (mc && (mc.counters?.MATRIX || 0) > 0) {
    ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c =>
      c.iid === card.iid
        ? { ...c, counters: { ...c.counters, MATRIX: c.counters.MATRIX - 1 }, regenerating: true }
        : c
    ) } };
    ns = dlog(ns, `${card.name} removes a matrix counter and will regenerate.`, "effect");
  }
  break;
}

// Mirror Universe: "Exchange life totals with target opponent." No prior
// life-exchange effect exists, but both halves are precedented: the
// jovialEvil/revealHand "tgt === 'p' || tgt === 'o' ? tgt : opp" idiom for
// resolving a player target in a 2-player duel, and the T,sac self-sacrifice
// cost shape (Strip Mine, Black Lotus). No "can't lose life" prevention
// system exists anywhere in the engine yet, so none is added here.
case "exchangeLifeTotals": {
  const victim = tgt === 'p' || tgt === 'o' ? tgt : opp;
  const casterLife = ns[caster].life;
  const victimLife = ns[victim].life;
  ns = { ...ns, [caster]: { ...ns[caster], life: victimLife }, [victim]: { ...ns[victim], life: casterLife } };
  ns = dlog(ns, `${card.name}: ${caster} and ${victim} exchange life totals.`, "effect");
  break;
}

// Tolaria: "Target creature loses banding and all "bands with other"
// abilities until end of turn." Exact mirror of the existing removeFlying
// case, targeting BANDING instead of FLYING. noBandsWithOther takes the
// "bands with other" abilities (see bandsWithOther).
case "removeBandingEOT": {
  if (tgtC && (hasKw(tgtC, KEYWORDS.BANDING.id, ns) || hasBandsWithOther(tgtC, ns))) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid
        ? { ...c, eotBuffs: [...(c.eotBuffs || []), { enterTs: Number.MAX_SAFE_INTEGER, noBandsWithOther: true, layerDef: { layer: 6, removeKeywords: [KEYWORDS.BANDING.id] } }] }
        : c
    ) } };
    ns = dlog(ns, `${tgtC.name} loses banding until end of turn.`, 'effect');
  }
  break;
}

// Sage of Lat-Nam: "{T}, Sacrifice an artifact: Draw a card." Same shape as
// Priest of Yawgmoth's addBBySacrificedCmc (cost: T,sacArt), but the drawn
// amount is fixed at 1 -- no CMC scaling.
// Adapted from Card-Forge/forge (s/sage_of_lat_nam.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "drawCardSacArt": {
  ns = drawD(ns, caster, 1);
  ns = dlog(ns, `${card.name} draws a card.`, "effect");
  break;
}
// Island of Wak-Wak: "Target creature with flying has base power 0 until end
// of turn." Same shape as Singing Tree's setAttackerPower0EOT, but the
// legality check is "has flying" instead of "is attacking".
// Adapted from Card-Forge/forge (i/island_of_wak_wak.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "setFlyingCreaturePower0EOT": {
  if (tgtC && isCre(tgtC) && hasKw(tgtC, KEYWORDS.FLYING.id, ns)) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { layerDef: { layer: '7b', setPower: 0 } }] } : c
    ) } };
    ns = dlog(ns, `${card.name}: ${tgtC.name} has base power 0 until end of turn.`, "effect");
  } else {
    ns = dlog(ns, `${card.name}'s ability fizzles -- target does not have flying.`, "effect");
  }
  break;
}
// Urza's Avenger: "{0}: This creature gets -1/-1 and gains your choice of
// banding, flying, first strike, or trample until end of turn." Reuses the
// generic modalChoice pendingChoice kind (Alabaster Potion); each option
// re-enters resolveEff via its own effect id below.
// Adapted from Card-Forge/forge (u/urzas_avenger.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "urzasAvengerChoice": {
  ns = createPendingChoice(ns, {
    sourceCardId: card.iid,
    controller: caster,
    kind: 'modalChoice',
    card: { name: card.name, iid: card.iid },
    tgt: null,
    xVal,
    options: [
      { id: 'banding', label: 'Gains banding', effect: 'urzasAvengerBanding' },
      { id: 'flying', label: 'Gains flying', effect: 'urzasAvengerFlying' },
      { id: 'firststrike', label: 'Gains first strike', effect: 'urzasAvengerFirstStrike' },
      { id: 'trample', label: 'Gains trample', effect: 'urzasAvengerTrample' },
    ],
  });
  break;
}
// Urza's Avenger option resolutions: flat -1/-1 applies regardless of choice.
// Banding itself is a currently-unenforced keyword in this engine (tracked as
// its own batch) -- choosing it is legal and tags the keyword, but it won't
// affect combat damage division yet.
// Adapted from Card-Forge/forge (u/urzas_avenger.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "urzasAvengerBanding": {
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(x => x.iid === card.iid
    ? { ...x, eotBuffs: [...(x.eotBuffs || []), { power: -1, toughness: -1, keywords: [KEYWORDS.BANDING.id] }] } : x) } };
  ns = dlog(ns, `${card.name} gets -1/-1 and gains banding until end of turn.`, "effect");
  break;
}
case "urzasAvengerFlying": {
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(x => x.iid === card.iid
    ? { ...x, eotBuffs: [...(x.eotBuffs || []), { power: -1, toughness: -1, keywords: [KEYWORDS.FLYING.id] }] } : x) } };
  ns = dlog(ns, `${card.name} gets -1/-1 and gains flying until end of turn.`, "effect");
  break;
}
case "urzasAvengerFirstStrike": {
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(x => x.iid === card.iid
    ? { ...x, eotBuffs: [...(x.eotBuffs || []), { power: -1, toughness: -1, keywords: [KEYWORDS.FIRST_STRIKE.id] }] } : x) } };
  ns = dlog(ns, `${card.name} gets -1/-1 and gains first strike until end of turn.`, "effect");
  break;
}
case "urzasAvengerTrample": {
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(x => x.iid === card.iid
    ? { ...x, eotBuffs: [...(x.eotBuffs || []), { power: -1, toughness: -1, keywords: [KEYWORDS.TRAMPLE.id] }] } : x) } };
  ns = dlog(ns, `${card.name} gets -1/-1 and gains trample until end of turn.`, "effect");
  break;
}
// --- GROUP A NEW EFFECTS (Batch 2) -------------------------------------------
case "disintegrate": {
  if (tgt === "p" || tgt === "o") {
    ns = hurt(ns, tgt, xVal, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  } else if (tgtC) {
    ns = { ...ns, exileNextDeath: true };
    ns = hurtCreature(ns, tgtC.iid, xVal, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
    ns = { ...ns, exileNextDeath: false };
  }
  ns = dlog(ns, `${card.name} deals ${xVal} damage${tgtC ? ` to ${tgtC.name}` : ""}.`, "damage");
  break;
}
case "globalPump":
case "lordEffect": {
  // Continuous effect -- applied via getPow/getTou/hasKw lord layer at read time.
  // No state mutation here.
  ns = dlog(ns, `${card.name} is a continuous lord (${card.targets}).`, "effect");
  break;
}
case "globalTypeEffect": {
  // Living Lands, Kormus Bell, Blood Moon: continuous type/color/P-T-changing
  // effect applied via layers.js collectEffects' globalTypeEffect scan at read
  // time (RESOLVE_STACK's recomputeTypeEffects call bakes the result onto every
  // matching land right after this resolves). No state mutation here.
  // See docs/SYSTEMS.md S18.9.
  ns = dlog(ns, `${card.name} is now in effect (${card.globalTypeEffect?.filter}).`, "effect");
  break;
}
case "stub": console.warn(`STUB: ${card.name} not yet implemented`); ns = dlog(ns, `${card.name} resolves (effect pending).`, "effect"); break;
// --- BATCH: SIMPLE-TIER STUB CARDS (Forge reference batch, GPL-3.0) ----------
// Adapted from Card-Forge/forge, GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "tapTargetWall": {
  // Adapted from Card-Forge/forge (a/ali_baba.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC && tgtC.subtype?.includes('Wall')) {
    ns = tapPermanent(ns, tgtC.controller, tgtC.iid);
    ns = dlog(ns, `${card.name} taps ${tgtC.name}.`, "effect");
  } else {
    ns = dlog(ns, `${card.name}'s ability fizzles -- no legal Wall target.`, "effect");
  }
  break;
}
case "discardAllNonland": {
  // Adapted from Card-Forge/forge (a/amnesia.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const dWho = tgt === 'p' || tgt === 'o' ? tgt : opp;
  const nonland = ns[dWho].hand.filter(c => !isLand(c));
  for (const nc of nonland) { ns = discardCard(ns, dWho, nc.iid, { cause: 'effect', sourceName: card.name }); }
  ns = dlog(ns, `${card.name}: ${dWho} reveals hand and discards ${nonland.length} nonland card(s).`, "effect");
  break;
}
case "returnArtifactFromGYToHand": {
  // Adapted from Card-Forge/forge (a/argivian_archaeologist.txt, r/reconstruction.txt), GPL-3.0.
  // See THIRD_PARTY_NOTICES.md.
  const gyArt = tgt ? ns[caster].gy.find(c => c.iid === tgt && isArt(c)) : ns[caster].gy.filter(isArt).slice(-1)[0];
  if (gyArt) {
    ns = zMove(ns, gyArt.iid, caster, caster, "hand");
    ns = dlog(ns, `${card.name} returns ${gyArt.name} to hand.`, "effect");
  } else {
    ns = dlog(ns, `${card.name}'s ability fizzles -- no artifact card in graveyard.`, "effect");
  }
  break;
}
case "preventDamage2ArtifactCreature": {
  // Adapted from Card-Forge/forge (a/argivian_blacksmith.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC && isArt(tgtC) && isCre(tgtC)) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, damageShield: (c.damageShield || 0) + 2 } : c
    ) } };
    ns = dlog(ns, `${card.name}: ${tgtC.name} has 2 damage prevented this turn.`, "effect");
  }
  break;
}
case "pumpAttackersPower2EOT": {
  // Adapted from Card-Forge/forge (a/army_of_allah.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  for (const w of ['p', 'o']) {
    ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c =>
      (ns.attackers || []).includes(c.iid) ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: 2 }] } : c
    ) } };
  }
  ns = dlog(ns, `${card.name}: attacking creatures get +2/+0 until end of turn.`, "effect");
  break;
}
case "counterArtifact": {
  // Adapted from Card-Forge/forge (a/artifact_blast.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const artTop = findStackTarget(ns.stack, tgt, item.id);
  if (!artTop) { ns = dlog(ns, `${card.name} fizzles -- no target on stack.`, "effect"); break; }
  if (!isArt(artTop.card)) { ns = dlog(ns, `${card.name} fizzles -- target is not an artifact spell.`, "effect"); break; }
  ns = { ...ns, stack: ns.stack.filter(i => i.id !== artTop.id),
    [artTop.caster]: { ...ns[artTop.caster], gy: [...ns[artTop.caster].gy, { ...artTop.card }] } };
  ns = dlog(ns, `${card.name} counters ${artTop.card?.name}.`, "effect");
  break;
}
case "addMana3Red": {
  // Adapted from Card-Forge/forge (c/coal_golem.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const cgMp = { ...ns[caster].mana }; cgMp.R = (cgMp.R || 0) + 3;
  ns = { ...ns, [caster]: { ...ns[caster], mana: cgMp } };
  ns = dlog(ns, `${card.name} adds {R}{R}{R}.`, "mana");
  break;
}
case "preventDamage2Self": {
  // Adapted from Card-Forge/forge (c/conservator.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  ns = { ...ns, [caster]: { ...ns[caster], damageShield: (ns[caster].damageShield || 0) + 2 } };
  ns = dlog(ns, `${card.name}: ${caster} has 2 damage prevented this turn.`, "effect");
  break;
}
case "colorLace": {
  // Adapted from Card-Forge/forge (c/chaoslace.txt, d/deathlace.txt, l/lifelace.txt,
  // p/purelace.txt, t/thoughtlace.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const laceTo = card.laceColor ?? item.toColor; // Page's Lace: a color chosen while casting it.
  if (!laceTo) break;
  const permTarget = tgt ? (ns.p.bf.find(c => c.iid === tgt) || ns.o.bf.find(c => c.iid === tgt)) : null;
  if (permTarget) {
    ns = { ...ns, [permTarget.controller]: { ...ns[permTarget.controller], bf: ns[permTarget.controller].bf.map(c =>
      c.iid === permTarget.iid ? { ...c, color: laceTo } : c
    ) } };
    ns = dlog(ns, `${card.name}: ${permTarget.name} becomes ${laceTo}.`, "effect");
    break;
  }
  const laceStackTarget = tgt ? ns.stack.find(i => i.id === tgt) : null;
  if (laceStackTarget) {
    ns = { ...ns, stack: ns.stack.map(i => i.id === laceStackTarget.id ? { ...i, card: { ...i.card, color: laceTo } } : i) };
    ns = dlog(ns, `${card.name}: ${laceStackTarget.card?.name} becomes ${laceTo}.`, "effect");
    break;
  }
  ns = dlog(ns, `${card.name} fizzles -- no valid target.`, "effect");
  break;
}
case "colorChoiceTarget": {
  // Adapted from Card-Forge/forge (a/alchors_tomb.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // Alchor's Tomb: "Target permanent you control becomes the color of your choice."
  // Presents a 5-option pendingChoice (kind: colorChoice); RESOLVE_CHOICE sets
  // the target's color permanently, same field colorLace mutates above.
  if (!tgtC || tgtC.controller !== caster) {
    ns = dlog(ns, `${card.name} fizzles -- no valid target.`, "effect");
    break;
  }
  ns = createPendingChoice(ns, {
    sourceCardId: card.iid,
    controller: caster,
    kind: 'colorChoice',
    targetIid: tgtC.iid,
    sourceCardName: card.name,
    options: [
      { id: 'W', label: 'White' },
      { id: 'U', label: 'Blue' },
      { id: 'B', label: 'Black' },
      { id: 'R', label: 'Red' },
      { id: 'G', label: 'Green' },
    ],
  });
  break;
}
// Primal Clay: "As this creature enters, it becomes your choice of a 3/3
// artifact creature, a 2/2 artifact creature with flying, or a 1/6 Wall
// artifact creature with defender in addition to its other types." A fixed
// three-mode ETB choice, NOT a copy effect (confirmed against current
// Scryfall oracle text -- not routed through applyPermanentCopy). Same
// direct-from-resolveEff pendingChoice convention as colorChoiceTarget above
// (kind: 'primalClayChoice'); no triggered ability involved.
// Adapted from Card-Forge/forge (p/primal_clay.txt), GPL-3.0. See
// THIRD_PARTY_NOTICES.md.
case "primalClayChoice": {
  ns = createPendingChoice(ns, {
    sourceCardId: card.iid,
    controller: caster,
    kind: 'primalClayChoice',
    options: [
      { id: 'vanilla', label: '3/3 artifact creature', power: 3, toughness: 3, keywords: [] },
      { id: 'flying', label: '2/2 artifact creature with flying', power: 2, toughness: 2, keywords: [KEYWORDS.FLYING.id] },
      { id: 'wall', label: '1/6 Wall artifact creature with defender', power: 1, toughness: 6, keywords: [KEYWORDS.DEFENDER.id], subtypeSuffix: 'Wall' },
    ],
  });
  break;
}
case "pumpWhileTapped": {
  // Adapted from Card-Forge/forge (a/ashnods_battle_gear.txt, t/tawnoss_weaponry.txt),
  // GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // "Target creature [you control] gets +X/+Y for as long as this artifact
  // remains tapped." Stored on the source artifact (whileTappedPump) and read
  // by layers.js as a Layer 7c continuous effect gated on source.tapped --
  // the bonus ends automatically the moment the artifact untaps, no separate
  // duration/expiry tracking needed. card.pumpRequiresControl (Ashnod's Battle
  // Gear only) restricts the target to creatures the caster controls.
  if (!tgtC || !isCre(tgtC) || (card.pumpRequiresControl && tgtC.controller !== caster)) {
    ns = dlog(ns, `${card.name} fizzles -- no valid target.`, "effect");
    break;
  }
  const srcOwner = ns.p.bf.some(c => c.iid === card.iid) ? 'p' : 'o';
  ns = { ...ns, [srcOwner]: { ...ns[srcOwner], bf: ns[srcOwner].bf.map(c => c.iid === card.iid
    ? { ...c, whileTappedPump: { targetIid: tgtC.iid, power: card.pumpPower ?? 0, toughness: card.pumpToughness ?? 0 } }
    : c) } };
  const pStr = (card.pumpPower ?? 0) >= 0 ? `+${card.pumpPower ?? 0}` : `${card.pumpPower ?? 0}`;
  const tStr = (card.pumpToughness ?? 0) >= 0 ? `+${card.pumpToughness ?? 0}` : `${card.pumpToughness ?? 0}`;
  ns = dlog(ns, `${card.name}: ${tgtC.name} gets ${pStr}/${tStr} while ${card.name} remains tapped.`, "effect");
  break;
}
case "destroyBlackCreature": {
  // Adapted from Card-Forge/forge (e/exorcist.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC && isCre(tgtC) && hasColor(tgtC, "B")) ns = destroyPermanent(ns, tgtC, card);
  break;
}
case "shuffleGYIntoLibrary": {
  // Adapted from Card-Forge/forge (f/feldons_cane.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const gyCards = ns[caster].gy;
  ns = { ...ns, [caster]: { ...ns[caster], gy: [], lib: shuffle([...ns[caster].lib, ...gyCards]) } };
  ns = dlog(ns, `${card.name}: ${caster} shuffles their graveyard into their library.`, "effect");
  break;
}
case "addManaReflected": {
  // Adapted from Card-Forge/forge (f/fellwar_stone.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const reflectPick = reflectedColor(ns, caster);
  const fwMp = { ...ns[caster].mana }; fwMp[reflectPick] = (fwMp[reflectPick] || 0) + 1;
  ns = { ...ns, [caster]: { ...ns[caster], mana: fwMp } };
  ns = dlog(ns, `${card.name} adds 1${reflectPick} (reflected).`, "mana");
  break;
}
case "revealHand": {
  // Adapted from Card-Forge/forge (g/glasses_of_urza.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const revWho = tgt === 'p' || tgt === 'o' ? tgt : opp;
  const names = ns[revWho].hand.map(c => c.name).join(', ') || '(empty hand)';
  ns = dlog(ns, `${card.name}: ${revWho}'s hand is ${names}.`, "effect");
  break;
}
case "damage1Flying": {
  // Adapted from Card-Forge/forge (g/grapeshot_catapult.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC && isCre(tgtC) && hasKw(tgtC, KEYWORDS.FLYING.id, ns)) {
    ns = hurtCreature(ns, tgtC.iid, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
    ns = dlog(ns, `${card.name} deals 1 damage to ${tgtC.name}.`, "effect");
  }
  break;
}
case "tapOrUntapArtifact": {
  // Adapted from Card-Forge/forge (h/hyperion_blacksmith.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC && isArt(tgtC) && tgtC.controller !== caster) {
    const wasTapped = tgtC.tapped;
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, tapped: !c.tapped } : c) } };
    ns = dlog(ns, `${card.name} ${wasTapped ? 'untaps' : 'taps'} ${tgtC.name}.`, "effect");
  }
  break;
}
case "globalDebuffPower2EOT": {
  // Adapted from Card-Forge/forge (m/marsh_gas.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  for (const w of ['p', 'o']) {
    ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => isCre(c) ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: -2 }] } : c) } };
  }
  ns = dlog(ns, `${card.name}: all creatures get -2/-0 until end of turn.`, "effect");
  break;
}
case "destroyAuraOnOwnCreature": {
  // Adapted from Card-Forge/forge (m/miracle_worker.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  let mwFound = false;
  for (const c of ns[caster].bf.filter(isCre)) {
    const aura = (c.enchantments || []).find(e => e.iid === tgt);
    if (aura) {
      ns = destroyAura(ns, c, aura);
      ns = dlog(ns, `${card.name} destroys ${aura.name}.`, "effect");
      mwFound = true;
      break;
    }
  }
  if (!mwFound) ns = dlog(ns, `${card.name}'s ability fizzles -- no valid Aura target.`, "effect");
  break;
}
case "scryTop3Reveal": {
  // Adapted from Card-Forge/forge (n/natural_selection.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // The player says which card goes on top, one at a time, or shuffles instead. The
  // AI leaves the cards as they are, which is one of the orders it may pick.
  const nsWho = tgt === 'p' || tgt === 'o' ? tgt : opp;
  ns = dlog(ns, `${card.name}: ${caster} looks at the top cards of ${nsWho}'s library.`, "effect");
  if (caster === 'p' && ns[nsWho].lib.length) ns = askLibraryOrder(ns, { cardName: card.name, sourceCardId: card.iid, who: nsWho, looked: 3, placed: [] });
  break;
}
case "bouncePermanentControlled": {
  // Adapted from Card-Forge/forge (o/obelisk_of_undoing.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC && tgtC.controller === caster && !tgtC.owner) {
    ns = zMove(ns, tgtC.iid, caster, caster, "hand");
    ns = dlog(ns, `${card.name} returns ${tgtC.name} to hand.`, "effect");
  } else {
    ns = dlog(ns, `${card.name}'s ability fizzles -- no legal target.`, "effect");
  }
  break;
}
case "damage2Any": {
  // Adapted from Card-Forge/forge (o/orcish_mechanics.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgt === "p" || tgt === "o") { ns = hurt(ns, tgt, 2, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) }); }
  else if (tgtC) {
    ns = hurtCreature(ns, tgtC.iid, 2, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  }
  ns = dlog(ns, `${card.name} deals 2 damage${tgtC ? ` to ${tgtC.name}` : (tgt ? ` to ${tgt}` : '')}.`, "effect");
  break;
}
case "pumpBlockersToughness3EOT": {
  // Adapted from Card-Forge/forge (p/piety.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  for (const w of ['p', 'o']) {
    ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => c.blocking != null ? { ...c, eotBuffs: [...(c.eotBuffs || []), { toughness: 3 }] } : c) } };
  }
  ns = dlog(ns, `${card.name}: blocking creatures get +0/+3 until end of turn.`, "effect");
  break;
}
case "debuffTargetPower2EOT": {
  // Adapted from Card-Forge/forge (p/pradesh_gypsies.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: -2 }] } : c
    ) } };
    ns = dlog(ns, `${card.name}: ${tgtC.name} gets -2/-0 until end of turn.`, "effect");
  }
  break;
}
case "untapAllOwnLands": {
  // Adapted from Card-Forge/forge (r/reset.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c => isLand(c) ? { ...c, tapped: false } : c) } };
  ns = dlog(ns, `${card.name}: ${caster} untaps all lands.`, "effect");
  break;
}
case "tapAllBlueCreatures": {
  // Adapted from Card-Forge/forge (r/riptide.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  for (const w of ['p', 'o']) {
    const blueCreatures = ns[w].bf.filter(c => isCre(c) && hasColor(c, 'U'));
    for (const c of blueCreatures) ns = tapPermanent(ns, w, c.iid);
  }
  ns = dlog(ns, `${card.name}: all blue creatures tapped.`, "effect");
  break;
}
case "setAttackerPower0EOT": {
  // Adapted from Card-Forge/forge (s/singing_tree.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC && (ns.attackers || []).includes(tgtC.iid)) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { layerDef: { layer: '7b', setPower: 0 } }] } : c
    ) } };
    ns = dlog(ns, `${card.name}: ${tgtC.name} has base power 0 until end of turn.`, "effect");
  } else {
    ns = dlog(ns, `${card.name}'s ability fizzles -- target is not attacking.`, "effect");
  }
  break;
}
case "fetchBasicToBf": {
  // Adapted from Card-Forge/forge (u/untamed_wilds.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const basic = ns[caster].lib.find(c => isLand(c) && c.subtype?.startsWith("Basic"));
  if (basic) {
    ns = zMove(ns, basic.iid, caster, caster, "bf");
    ns = { ...ns, [caster]: { ...ns[caster], lib: shuffle(ns[caster].lib) } };
    ns = dlog(ns, `${card.name}: ${caster} fetches ${basic.name} onto the battlefield.`, "effect");
  } else {
    ns = { ...ns, [caster]: { ...ns[caster], lib: shuffle(ns[caster].lib) } };
    ns = dlog(ns, `${card.name}: no basic land found; library shuffled.`, "effect");
  }
  break;
}
// --- END BATCH: SIMPLE-TIER STUB CARDS ---------------------------------------
// --- BEGIN BATCH: MODERATE-TIER STUB CARDS (M1 -- activated abilities/spells) --
case "counterAndArtifactType": {
  // Adapted from Card-Forge/forge (a/ashnods_transmogrant.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC && isCre(tgtC) && !isArt(tgtC)) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid
      ? { ...c, counters: { ...c.counters, P1P1: (c.counters?.P1P1 || 0) + 1 }, type: c.type.includes('Artifact') ? c.type : `Artifact ${c.type}` }
      : c) } };
    ns = dlog(ns, `${card.name}: ${tgtC.name} gets a +1/+1 counter and becomes an artifact.`, "effect");
  } else {
    ns = dlog(ns, `${card.name} fizzles -- no legal nonartifact creature target.`, "effect");
  }
  break;
}
case "skipNextUntap": {
  // Adapted from Card-Forge/forge (b/barls_cage.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, skipNextUntap: true } : c) } };
    ns = dlog(ns, `${card.name}: ${tgtC.name} won't untap during its controller's next untap step.`, "effect");
  }
  break;
}
case "damage1AnySelf1": {
  // Adapted from Card-Forge/forge (b/brothers_of_fire.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgt === "p" || tgt === "o") ns = hurt(ns, tgt, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  else if (tgtC) ns = hurtCreature(ns, tgtC.iid, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  ns = hurt(ns, caster, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  break;
}
case "untapXLands": {
  // Adapted from Card-Forge/forge (c/candelabra_of_tawnos.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // SIMPLIFICATION: no multi-target picker UI for X targets; auto-fills any
  // remaining slots with the activating player's own tapped lands.
  const explicitLands = (item.targets || []).filter(id => isLand(getBF(ns, id) || {}));
  const autoLands = ns[caster].bf.filter(c => isLand(c) && c.tapped && !explicitLands.includes(c.iid)).slice(0, Math.max(0, xVal - explicitLands.length)).map(c => c.iid);
  const toUntap = [...explicitLands, ...autoLands].slice(0, xVal);
  for (const lid of toUntap) {
    const owner = ns.p.bf.some(c => c.iid === lid) ? 'p' : 'o';
    ns = { ...ns, [owner]: { ...ns[owner], bf: ns[owner].bf.map(c => c.iid === lid ? { ...c, tapped: false } : c) } };
  }
  ns = dlog(ns, `${card.name} untaps ${toUntap.length} land(s).`, "effect");
  break;
}
case "destroyArtifactGainCMC": {
  // Adapted from Card-Forge/forge (d/divine_offering.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC && isArt(tgtC)) {
    if (hasKw(tgtC, KEYWORDS.INDESTRUCTIBLE.id, ns)) { ns = dlog(ns, `${tgtC.name} is indestructible.`, 'effect'); break; }
    const cmcGain = tgtC.cmc || 0;
    ns = destroyPermanent(ns, tgtC, card);
    // Crumble gives the life to the artifact's controller.
    const gainer = card.lifeToController ? tgtC.controller : caster;
    ns = hurt(ns, gainer, -cmcGain, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
    ns = dlog(ns, `${gainer} gains ${cmcGain} life.`, "effect");
  }
  break;
}
case "restoreArtifactsFromGYToLibrary": {
  // Adapted from Card-Forge/forge (d/drafnas_restoration.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // SIMPLIFICATION: no multi-select/reorder UI for "any number ... in any order";
  // returns all of the target player's artifact cards from their graveyard to the
  // top of their library, in their existing graveyard order.
  const explicitGYCard = tgt ? (ns.p.gy.find(c => c.iid === tgt) || ns.o.gy.find(c => c.iid === tgt)) : null;
  const drWho = tgt === 'p' || tgt === 'o' ? tgt
              : explicitGYCard ? (ns.p.gy.some(c => c.iid === tgt) ? 'p' : 'o')
              : opp;
  const arts = ns[drWho].gy.filter(isArt);
  if (arts.length) {
    ns = { ...ns, [drWho]: { ...ns[drWho], gy: ns[drWho].gy.filter(c => !isArt(c)), lib: [...arts, ...ns[drWho].lib] } };
    ns = dlog(ns, `${card.name}: ${arts.length} artifact card(s) go to the top of ${drWho}'s library.`, "effect");
  } else {
    ns = dlog(ns, `${card.name} fizzles -- no artifact cards in ${drWho}'s graveyard.`, "effect");
  }
  break;
}
case "tapNonFlyingTarget": {
  // Adapted from Card-Forge/forge (f/flood.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC && isCre(tgtC) && !hasKw(tgtC, KEYWORDS.FLYING.id, ns)) {
    ns = tapPermanent(ns, tgtC.controller, tgtC.iid);
    ns = dlog(ns, `${card.name} taps ${tgtC.name}.`, "effect");
  } else {
    ns = dlog(ns, `${card.name} fizzles -- target has flying or is not a creature.`, "effect");
  }
  break;
}
case "pumpToughnessByTargetCMC": {
  // Adapted from Card-Forge/forge (g/great_defender.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC) {
    const cmcBonus = tgtC.cmc || 0;
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { toughness: cmcBonus }] } : c) } };
    ns = dlog(ns, `${card.name}: ${tgtC.name} gets +0/+${cmcBonus} until end of turn.`, "effect");
  }
  break;
}
case "cantRegenTarget": {
  // Adapted from Card-Forge/forge (h/hurr_jackal.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, cantRegenerateThisTurn: true } : c) } };
    ns = dlog(ns, `${card.name}: ${tgtC.name} can't be regenerated this turn.`, "effect");
  }
  break;
}
case "damageByWhiteCardsInHand": {
  // Adapted from Card-Forge/forge (i/inquisition.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const revWho2 = tgt === 'p' || tgt === 'o' ? tgt : opp;
  const whiteCount = ns[revWho2].hand.filter(c => hasColor(c, 'W')).length;
  const names2 = ns[revWho2].hand.map(c => c.name).join(', ') || '(empty hand)';
  ns = dlog(ns, `${card.name}: ${revWho2} reveals hand (${names2}).`, "effect");
  if (whiteCount > 0) ns = hurt(ns, revWho2, whiteCount, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  break;
}
case "drawThenDiscardOwn": {
  // Adapted from Card-Forge/forge (j/jalum_tome.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  ns = performDraws(ns, caster, 1, [{ id: "discardChosen", count: 1, sourceName: card.name }]);
  break;
}
case "gainLifeSacrificedToughness": {
  // Adapted from Card-Forge/forge (l/life_chisel.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const tou2 = item.sacrificedCard?.toughness || 0;
  if (tou2 > 0) ns = hurt(ns, caster, -tou2, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  ns = dlog(ns, `${card.name}: ${caster} gains ${tou2} life.`, "effect");
  break;
}
case "addBBySacrificedCmc": {
  // Adapted from Card-Forge/forge (p/priest_of_yawgmoth.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const cmcAmt = item.sacrificedCard?.cmc || 0;
  if (cmcAmt > 0) {
    const mp4 = { ...ns[caster].mana }; mp4.B = (mp4.B || 0) + cmcAmt;
    ns = { ...ns, [caster]: { ...ns[caster], mana: mp4 } };
  }
  ns = dlog(ns, `${card.name} adds ${cmcAmt}B.`, "mana");
  break;
}
case "addManaFromSacrificedValue": {
  // Sacrifice: "...Add an amount of {B} equal to the sacrificed creature's mana value."
  const mv = item.additionalCostPaid?.card?.cmc || 0;
  if (mv > 0) {
    const mp5 = { ...ns[caster].mana }; mp5.B = (mp5.B || 0) + mv;
    ns = { ...ns, [caster]: { ...ns[caster], mana: mp5 } };
  }
  ns = dlog(ns, `${card.name} adds ${mv}B.`, "mana");
  break;
}
case "preventDamage1AnyReturnEnd": {
  // Adapted from Card-Forge/forge (r/rakalite.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgt === 'p' || tgt === 'o') {
    ns = { ...ns, [tgt]: { ...ns[tgt], damageShield: (ns[tgt].damageShield || 0) + 1 } };
  } else if (tgtC) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, damageShield: (c.damageShield || 0) + 1 } : c) } };
  }
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c => c.iid === card.iid ? { ...c, returnToHandNextEnd: true } : c) } };
  ns = dlog(ns, `${card.name}: prevents 1 damage; returns to hand at the next end step.`, "effect");
  break;
}
case "gainAndDealDamageThisTurn": {
  // Adapted from Card-Forge/forge (s/simulacrum.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const dmgAmt = ns.turnState.damageTakenThisTurn?.[caster] || 0;
  ns = hurt(ns, caster, -dmgAmt, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  if (tgtC && tgtC.controller === caster && dmgAmt > 0) {
    ns = hurtCreature(ns, tgtC.iid, dmgAmt, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  }
  ns = dlog(ns, `${card.name}: ${caster} gains ${dmgAmt} life; deals ${dmgAmt} to ${tgtC?.name || 'target'}.`, "effect");
  break;
}
case "drawRevealDiscardIfNonland": {
  // Adapted from Card-Forge/forge (s/sindbad.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  ns = performDraws(ns, caster, 1, [{ id: "revealDiscardIfNonland", sourceName: card.name }]);
  break;
}
case "unblockableTargetPowerLE2": {
  // Adapted from Card-Forge/forge (t/tawnoss_wand.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC && isCre(tgtC) && getPow(tgtC, ns) <= 2) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { unblockable: true }] } : c) } };
    ns = dlog(ns, `${card.name}: ${tgtC.name} can't be blocked this turn.`, "effect");
  } else {
    ns = dlog(ns, `${card.name} fizzles -- target has power greater than 2.`, "effect");
  }
  break;
}
case "scryTop5Reveal": {
  // Adapted from Card-Forge/forge (v/visions.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // SIMPLIFICATION: no shuffle-choice UI (same convention as scryTop3Reveal /
  // Natural Selection); "you may shuffle" defaults to declining, which is always
  // a legal choice.
  const nsWho2 = tgt === 'p' || tgt === 'o' ? tgt : opp;
  const top5 = ns[nsWho2].lib.slice(0, 5);
  const top5Names = top5.map(c => c.name).join(', ') || '(empty library)';
  ns = dlog(ns, `${card.name}: top of ${nsWho2}'s library is ${top5Names} (order unchanged).`, "effect");
  break;
}
case "tapXCreatures": {
  // Adapted from Card-Forge/forge (w/word_of_binding.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // SIMPLIFICATION: no multi-target picker UI for X targets; auto-fills any
  // remaining slots with untapped creatures, preferring the opponent's.
  const explicitCres = (item.targets || []).filter(id => { const c = getBF(ns, id); return c && isCre(c) && !c.tapped; });
  const pool = [...ns[opp].bf, ...ns[caster].bf].filter(c => isCre(c) && !c.tapped && !explicitCres.includes(c.iid));
  const autoCres = pool.slice(0, Math.max(0, xVal - explicitCres.length)).map(c => c.iid);
  const toTap = [...explicitCres, ...autoCres].slice(0, xVal);
  for (const cid of toTap) {
    const owner2 = ns.p.bf.some(c => c.iid === cid) ? 'p' : 'o';
    ns = tapPermanent(ns, owner2, cid);
  }
  ns = dlog(ns, `${card.name} taps ${toTap.length} creature(s).`, "effect");
  break;
}
case "animateArtifactUntilEnd": {
  // Adapted from Card-Forge/forge (x/xenic_poltergeist.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // "Until your next upkeep": see the start of PHASE.UPKEEP. layers.js's
  // type-changing layer isn't consulted by isCre/checkDeath/
  // combat eligibility (those read card.type directly), so the change must be a
  // direct, revertible field mutation rather than a layer-4 effect.
  if (tgtC && isArt(tgtC) && !isCre(tgtC)) {
    const amt2 = tgtC.cmc || 0;
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c => c.iid === tgtC.iid
      ? { ...c, type: c.type.includes('Creature') ? c.type : `${c.type} Creature`, power: amt2, toughness: amt2,
          animatedFrom: { until: caster, type: c.type, power: c.power, toughness: c.toughness } }
      : c) } };
    ns = dlog(ns, `${card.name}: ${tgtC.name} becomes a ${amt2}/${amt2} artifact creature until ${caster}'s next upkeep.`, "effect");
  } else {
    ns = dlog(ns, `${card.name} fizzles -- target is not a noncreature artifact.`, "effect");
  }
  break;
}
// --- END BATCH: MODERATE-TIER STUB CARDS (M1) --------------------------------
// --- BEGIN BATCH: MODERATE-TIER STUB CARDS (M2 -- keyword-line cards) --------
case "damage1AttackerOrBlocker": {
  // Adapted from Card-Forge/forge (c/crimson_manticore.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (tgtC && isCre(tgtC) && (tgtC.attacking || tgtC.blocking)) {
    ns = hurtCreature(ns, tgtC.iid, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
    ns = dlog(ns, `${card.name} deals 1 damage to ${tgtC.name}.`, "effect");
  } else {
    ns = dlog(ns, `${card.name} fizzles -- target is not attacking or blocking.`, "effect");
  }
  break;
}
case "pumpSelf21EOT": {
  // Adapted from Card-Forge/forge (f/fallen_angel.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c => c.iid === card.iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: 2, toughness: 1 }] } : c) } };
  ns = dlog(ns, `${card.name} gets +2/+1 until end of turn.`, "effect");
  break;
}
// Atog: "Sacrifice an artifact: This creature gets +2/+2 until end of turn."
case "pumpSelf22EOT": {
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c => c.iid === card.iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: 2, toughness: 2 }] } : c) } };
  ns = dlog(ns, `${card.name} gets +2/+2 until end of turn.`, "effect");
  break;
}
// --- END BATCH: MODERATE-TIER STUB CARDS (M2) --------------------------------
// --- BEGIN BATCH: ANTE CARDS -------------------------------------------------
// Adapted from Card-Forge/forge, GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "contractFromBelow": {
  // Adapted from Card-Forge/forge (c/contract_from_below.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  for (const hc of ns[caster].hand) { ns = discardCard(ns, caster, hc.iid, { cause: 'effect', sourceName: card.name }); }
  if (ns[caster].lib.length) {
    const [anted, ...restLib] = ns[caster].lib;
    const extraKey = caster === 'p' ? 'anteExtraP' : 'anteExtraO';
    ns = { ...ns, [caster]: { ...ns[caster], lib: restLib }, [extraKey]: [...ns[extraKey], anted] };
    ns = dlog(ns, `${card.name}: ${caster} antes ${anted.name}.`, "effect");
  }
  ns = drawD(ns, caster, 7);
  break;
}
case "demonicAttorney": {
  // Adapted from Card-Forge/forge (d/demonic_attorney.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  for (const w of ['p', 'o']) {
    if (!ns[w].lib.length) continue;
    const [anted, ...restLib] = ns[w].lib;
    const extraKey = w === 'p' ? 'anteExtraP' : 'anteExtraO';
    ns = { ...ns, [w]: { ...ns[w], lib: restLib }, [extraKey]: [...ns[extraKey], anted] };
    ns = dlog(ns, `${card.name}: ${w} antes ${anted.name}.`, "effect");
  }
  break;
}
case "rebirthAnte": {
  // Adapted from Card-Forge/forge (r/rebirth.txt), GPL-3.0.
  // SIMPLIFICATION: the real card lets each player individually choose whether
  // to ante (no downside besides the ante risk, upside is a life reset to 20).
  // No per-player yes/no UI exists for this niche legacy ante decision, so each
  // player auto-antes only when it would raise their life (life < 20) --
  // consistent with existing "auto-decide" conventions elsewhere in this file
  // (Brainwash, Hasran Ogress: no UI to decline, decision made automatically).
  for (const w of ['p', 'o']) {
    if (ns[w].life >= 20 || !ns[w].lib.length) continue;
    const [anted, ...restLib] = ns[w].lib;
    const extraKey = w === 'p' ? 'anteExtraP' : 'anteExtraO';
    ns = { ...ns, [w]: { ...ns[w], lib: restLib, life: 20 }, [extraKey]: [...ns[extraKey], anted] };
    ns = dlog(ns, `${card.name}: ${w} antes ${anted.name} -- life becomes 20.`, "effect");
  }
  break;
}
case "jeweledBirdAnte": {
  // Adapted from Card-Forge/forge (j/jeweled_bird.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // "If you do": a Bird that has left the battlefield since can't be anted, and nothing else happens.
  if (!ns[caster].bf.some(c => c.iid === card.iid)) {
    ns = dlog(ns, `${card.name} is no longer in play, so it can't be anted.`, "effect");
    break;
  }
  const extraKey = caster === 'p' ? 'anteExtraP' : 'anteExtraO';
  const anteScalarKey = caster === 'p' ? 'anteP' : 'anteO';
  const oldStake = [...(ns[anteScalarKey] ? [ns[anteScalarKey]] : []), ...ns[extraKey]];
  // By way of exile, so that it leaves the battlefield like any other card and its Auras fall off.
  ns = zMove(ns, card.iid, caster, caster, "exile");
  const bird = ns[caster].exile.find(c => c.iid === card.iid);
  ns = {
    ...ns,
    [caster]: { ...ns[caster], exile: ns[caster].exile.filter(c => c !== bird), gy: [...ns[caster].gy, ...oldStake] },
    [anteScalarKey]: null,
    [extraKey]: [bird],
  };
  ns = drawD(ns, caster, 1);
  ns = dlog(ns, `${card.name}: ${caster} antes it, discards the rest of their ante, and draws a card.`, "effect");
  break;
}
case "bronzeTabletExchange": {
  // Adapted from Card-Forge/forge (b/bronze_tablet.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // SIMPLIFICATION: no per-player yes/no UI exists for this legacy ante decision
  // (same convention as rebirthAnte above); the targeted player auto-pays 10
  // life when it wouldn't be lethal, else declines.
  if (tgtC) {
    const owner = tgtC.controller;
    const willPay = ns[owner].life > 10;
    ns = zMove(ns, card.iid, caster, caster, "exile");
    ns = zMove(ns, tgtC.iid, owner, owner, "exile");
    if (willPay) {
      ns = { ...ns, [owner]: { ...ns[owner], life: ns[owner].life - 10 } };
      ns = zMove(ns, card.iid, caster, caster, "gy");
      ns = dlog(ns, `${owner} pays 10 life -- ${card.name} is put into its owner's graveyard.`, "effect");
    } else {
      ns = {
        ...ns,
        ownershipChanges: [
          ...ns.ownershipChanges,
          { cardId: card.id, card, newOwner: owner },
          { cardId: tgtC.id, card: tgtC, newOwner: caster },
        ],
      };
      ns = dlog(ns, `${owner} declines -- ownership of ${card.name} and ${tgtC.name} is permanently exchanged.`, "effect");
    }
  }
  break;
}
case "tempestEfreetExchange": {
  // Adapted from Card-Forge/forge (t/tempest_efreet.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // Tempest Efreet is already sacrificed to caster's gy as the activation cost
  // (see ACTIVATE_ABILITY's sac-cost handling); this resolves the exchange.
  // SIMPLIFICATION: no per-player yes/no UI exists for this legacy ante
  // decision; the targeted opponent auto-pays 10 life when it wouldn't be
  // lethal, else declines (same convention as bronzeTabletExchange above).
  const willPay = ns[opp].life > 10;
  if (willPay) {
    ns = { ...ns, [opp]: { ...ns[opp], life: ns[opp].life - 10 } };
    ns = dlog(ns, `${opp} pays 10 life to save their hand from ${card.name}.`, "effect");
  } else if (ns[opp].hand.length) {
    // OBSERVED (out of scope for this prompt): Math.random() here violates the
    // project's "all randomness routes through the seeded RNG" rule. Pre-existing,
    // unrelated to the generalized-choice-mechanisms work -- not fixed here.
    const idx = Math.floor(Math.random() * ns[opp].hand.length);
    const revealed = ns[opp].hand[idx];
    ns = { ...ns, [opp]: { ...ns[opp], hand: ns[opp].hand.filter((_, i) => i !== idx) } };
    ns = { ...ns, [caster]: { ...ns[caster], hand: [...ns[caster].hand, revealed], gy: ns[caster].gy.filter(c => c.iid !== card.iid) } };
    ns = { ...ns, [opp]: { ...ns[opp], gy: [...ns[opp].gy, card] } };
    ns = {
      ...ns,
      ownershipChanges: [
        ...ns.ownershipChanges,
        { cardId: revealed.id, card: revealed, newOwner: caster },
        { cardId: card.id, card, newOwner: opp },
      ],
    };
    ns = dlog(ns, `${opp} declines -- reveals ${revealed.name}. Ownership of ${revealed.name} and ${card.name} is permanently exchanged.`, "effect");
  }
  break;
}
case "darkpactExchange": {
  // Adapted from Card-Forge/forge (d/darkpact.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // "You own target card in the ante. Exchange that card with the top card of
  // your library." Read as a targeting restriction ("target card in the ante
  // that you own") rather than an ownership-changing effect -- see completion
  // summary for the Forge-naming (GainOwnership) vs. Oracle-text discrepancy
  // this resolves. Only the caster's own ante contributions are legal targets;
  // picking which one is deferred to pendingAnteExchange (reuses TutorModal).
  const scalarKey = caster === 'p' ? 'anteP' : 'anteO';
  const extraKey  = caster === 'p' ? 'anteExtraP' : 'anteExtraO';
  const ownAnteCards = [...(ns[scalarKey] ? [ns[scalarKey]] : []), ...ns[extraKey]];
  if (!ownAnteCards.length) {
    ns = dlog(ns, `${card.name} fizzles -- ${caster} owns no card in the ante.`, "effect");
    break;
  }
  ns = { ...ns, pendingAnteExchange: { caster, cards: ownAnteCards } };
  break;
}
// --- END BATCH: ANTE CARDS ----------------------------------------------------
// --- BEGIN BATCH: COMPLEX-TIER C1 (activated abilities and spells) -----------
// Adapted from Card-Forge/forge, GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "alabasterPotionChoice": {
  // Alabaster Potion: "Choose one -- target player gains X life. / Prevent the
  // next X damage that would be dealt to any target this turn."
  ns = createPendingChoice(ns, {
    sourceCardId: card.iid,
    controller: caster,
    kind: 'modalChoice',
    card: { name: card.name, iid: card.iid },
    tgt,
    xVal,
    options: [
      { id: 'gain', label: `Target player gains ${xVal} life`, effect: 'gainLifeXTarget' },
      { id: 'prevent', label: `Prevent the next ${xVal} damage to any target`, effect: 'preventDamageXAny' },
    ],
  });
  break;
}
case "gainLifeXTarget": {
  const who = tgt === 'p' || tgt === 'o' ? tgt : (tgtC ? tgtC.controller : null);
  if (who) ns = hurt(ns, who, -xVal, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  else ns = dlog(ns, `${card.name} fizzles -- no valid player target.`, "effect");
  break;
}
case "preventDamageXAny": {
  if (tgt === 'p' || tgt === 'o') {
    ns = { ...ns, [tgt]: { ...ns[tgt], damageShield: (ns[tgt].damageShield || 0) + xVal } };
  } else if (tgtC) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, damageShield: (c.damageShield || 0) + xVal } : c
    ) } };
  } else {
    ns = dlog(ns, `${card.name} fizzles -- no valid target.`, "effect");
    break;
  }
  ns = dlog(ns, `Prevent the next ${xVal} damage to that target this turn.`, "effect");
  break;
}
// Sewers of Estark: "Choose target creature. If it's attacking, it can't be
// blocked this turn. If it's blocking, prevent all combat damage that would be
// dealt this combat by it and each creature it's blocking."
case "sewersOfEstark": {
  if (!tgtC) { ns = dlog(ns, `${card.name} fizzles -- no valid target.`, "effect"); break; }
  if (tgtC.attacking) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { unblockable: true }] } : c
    ) } };
    ns = dlog(ns, `${tgtC.name} can't be blocked this turn.`, "effect");
  } else if (tgtC.blocking) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, preventCombatDamageDealt: true } : c
    ) } };
    for (const atkC of [tgtC.blocking, ...(ns.alsoBlocks?.[tgtC.iid] ?? [])].map(iid => getBF(ns, iid)).filter(Boolean)) {
      ns = { ...ns, [atkC.controller]: { ...ns[atkC.controller], bf: ns[atkC.controller].bf.map(c =>
        c.iid === atkC.iid ? { ...c, preventCombatDamageDealt: true } : c
      ) } };
    }
    ns = dlog(ns, `${tgtC.name}: prevents combat damage this combat between it and what it's blocking.`, "effect");
  } else {
    ns = dlog(ns, `${card.name} fizzles -- ${tgtC.name} is neither attacking nor blocking.`, "effect");
  }
  break;
}
// Lady Evangela: "Prevent all combat damage that would be dealt by target creature
// this turn." One-shot, unconditional version of the preventCombatDamageDealt flag
// Sewers of Estark sets on blockers/attackers above -- same flag, same combat-damage
// checkpoints, same CLEANUP expiry, just set directly on the chosen target instead
// of derived from attacking/blocking state.
case "preventCombatDamageDealtTarget": {
  if (tgtC) {
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, preventCombatDamageDealt: true } : c
    ) } };
    ns = dlog(ns, `${card.name}: prevents all combat damage ${tgtC.name} would deal this turn.`, "effect");
  } else {
    ns = dlog(ns, `${card.name} fizzles -- no valid creature target.`, "effect");
  }
  break;
}
// Subdue: "Prevent all combat damage that would be dealt by target creature
// this turn. That creature gets +0/+X until end of turn, where X is its
// mana value." Reuses the existing preventCombatDamageDealt flag/checkpoints
// (dealt BY, combat only -- matches the oracle text exactly, no
// simplification needed) plus a CMC-scaled pump.
case "preventCombatDamageDealtPumpByCMC": {
  if (!tgtC || !isCre(tgtC)) { ns = dlog(ns, `${card.name} fizzles -- no legal creature target.`, "effect"); break; }
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, preventCombatDamageDealt: true, eotBuffs: [...(c.eotBuffs || []), { power: 0, toughness: tgtC.cmc || 0 }] } : c
  ) } };
  ns = dlog(ns, `${card.name}: ${tgtC.name}'s combat damage is prevented this turn; gets +0/+${tgtC.cmc || 0}.`, "effect");
  break;
}
// Feint: "Tap all creatures blocking target attacking creature. Prevent all
// combat damage that would be dealt this turn by that creature and each
// creature blocking it." Only the blockers get tapped -- the attacker itself
// is not tapped by this effect. Both directions of combat damage between the
// attacker and its blockers are prevented via the existing
// preventCombatDamageDealt flag on BOTH sides.
case "feintTapBlockersPreventDamage": {
  if (!tgtC || !tgtC.attacking) { ns = dlog(ns, `${card.name} fizzles -- no legal attacking creature target.`, "effect"); break; }
  const blockerIids = allBlocks(ns).filter(([, atkId]) => atkId === tgtC.iid).map(([blId]) => blId);
  for (const w of ['p', 'o']) {
    ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => {
      if (c.iid === tgtC.iid) return { ...c, preventCombatDamageDealt: true };
      if (blockerIids.includes(c.iid)) return { ...c, preventCombatDamageDealt: true };
      return c;
    }) } };
  }
  // Tap centralization: the blockers are already on the battlefield, so this is
  // a real untapped->tapped transition and must emit ON_TAP (CR 603.2e). This
  // used to set the tapped flag inline above, bypassing tapPermanent entirely.
  // tapPermanent no-ops on an already-tapped permanent, which is why the
  // preventCombatDamageDealt flags are applied separately just above.
  for (const blId of blockerIids) {
    const bw = ['p', 'o'].find(x => ns[x].bf.some(c => c.iid === blId));
    if (bw) ns = tapPermanent(ns, bw, blId);
  }
  ns = dlog(ns, `${card.name}: taps ${tgtC.name}'s blockers; combat damage between them is prevented this turn.`, "effect");
  break;
}
// Reverberation: "All damage that would be dealt this turn by target
// sorcery spell is dealt to that spell's controller instead." Targets a
// spell already on the stack -- reuses findStackTarget (the same helper
// counter-type effects use) rather than tgtC/getBF, since the target is a
// stack item, not a battlefield permanent. The redirect shield is pushed to
// BOTH players' turnState.damageShields, since which player the sorcery
// ends up damaging isn't known until it resolves; only the matching side
// will ever consume it. Uses the 'redirectInstead' mode (not 'redirect' --
// Eye for an Eye's mode also deals the primary damage to the original
// target, which is wrong for Reverberation's "instead" wording).
case "reverberateSorceryRedirect": {
  const targetStackItem = findStackTarget(ns.stack, tgt, null);
  if (!targetStackItem || !isSort(targetStackItem.card)) {
    ns = dlog(ns, `${card.name} fizzles -- no legal sorcery spell on the stack.`, "effect");
    break;
  }
  const entry = {
    chosenSourceIid: targetStackItem.card.iid,
    chosenSourceController: targetStackItem.caster,
    mode: 'redirectInstead',
    shieldSourceIid: card.iid,
    shieldSourceName: card.name,
  };
  ns = { ...ns, turnState: { ...ns.turnState, damageShields: {
    p: [...(ns.turnState.damageShields?.p || []), entry],
    o: [...(ns.turnState.damageShields?.o || []), entry],
  } } };
  ns = dlog(ns, `${card.name}: ${targetStackItem.card.name}'s damage will be redirected to its controller this turn.`, "effect");
  break;
}
// Indestructible Aura / Silhouette: "Prevent all damage that would be dealt
// to target creature this turn." SIMPLIFICATION for Silhouette (narrows to
// damage from a spell/ability that targets the creature in the real oracle
// text; approximated here as "all damage this turn" since there is no
// existing mechanism to track targeting provenance through to the damage
// event) -- both cards share this exact case.
case "preventAllDamageToTarget": {
  if (!tgtC || !isCre(tgtC)) { ns = dlog(ns, `${card.name} fizzles -- no legal creature target.`, "effect"); break; }
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, preventAllDamageToThisTurn: true } : c
  ) } };
  ns = dlog(ns, `${card.name}: all damage to ${tgtC.name} is prevented this turn.`, "effect");
  break;
}
// Kry Shield: "Prevent all damage that would be dealt this turn by target
// creature you control. That creature gets +0/+X until end of turn, where X
// is its mana value." Broader than Subdue -- ALL damage, not just combat --
// so sets both the existing combat-only flag (leaves the ~14 existing
// combat checkpoints untouched) and the new general source-side flag (for
// any non-combat damage the creature might deal via an ability).
case "kryShieldPreventAndPump": {
  if (!tgtC || !isCre(tgtC) || tgtC.controller !== caster) {
    ns = dlog(ns, `${card.name} fizzles -- target must be a creature you control.`, "effect");
    break;
  }
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, preventCombatDamageDealt: true, preventAllDamageByThisTurn: true, eotBuffs: [...(c.eotBuffs || []), { power: 0, toughness: tgtC.cmc || 0 }] } : c
  ) } };
  ns = dlog(ns, `${card.name}: ${tgtC.name}'s damage is prevented this turn; gets +0/+${tgtC.cmc || 0}.`, "effect");
  break;
}
// Maze of Ith: "Untap target attacking creature. Prevent all combat damage
// that would be dealt to and dealt by that creature this turn."
case "mazeOfIthUntapAndPrevent": {
  if (!tgtC || !tgtC.attacking) { ns = dlog(ns, `${card.name} fizzles -- no legal attacking creature target.`, "effect"); break; }
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, tapped: false, preventCombatDamageDealt: true, preventAllDamageToThisTurn: true } : c
  ) } };
  ns = dlog(ns, `${card.name}: untaps ${tgtC.name}; combat damage to and from it is prevented this turn.`, "effect");
  break;
}
// Al-abara's Carpet: "{5}, {T}: Prevent all damage that would be dealt to
// you this turn by attacking creatures without flying." Adapted from
// Card-Forge/forge (a/al_abaras_carpet.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "preventDamageFromAttackingNonFlying": {
  ns = { ...ns, turnState: { ...ns.turnState, filteredDamagePrevention: {
    ...ns.turnState.filteredDamagePrevention,
    [caster]: [...(ns.turnState.filteredDamagePrevention?.[caster] || []), { filter: 'attackingNonFlying', shieldSourceName: card.name }],
  } } };
  ns = dlog(ns, `${card.name}: damage from attacking creatures without flying is prevented this turn.`, "effect");
  break;
}
// Scarecrow: "{6}, {T}: Prevent all damage that would be dealt to you this
// turn by creatures with flying." Adapted from Card-Forge/forge
// (s/scarecrow.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "preventDamageFromFlying": {
  ns = { ...ns, turnState: { ...ns.turnState, filteredDamagePrevention: {
    ...ns.turnState.filteredDamagePrevention,
    [caster]: [...(ns.turnState.filteredDamagePrevention?.[caster] || []), { filter: 'flying', shieldSourceName: card.name }],
  } } };
  ns = dlog(ns, `${card.name}: damage from creatures with flying is prevented this turn.`, "effect");
  break;
}
// Whippoorwill: "{G}{G}, {T}: Target creature can't be regenerated this
// turn. Damage that would be dealt to that creature this turn can't be
// prevented or dealt instead to another permanent or player. When the
// creature dies this turn, exile the creature." cantRegenerateThisTurn
// already exists (Hurr Jackal). cantPreventOrRedirectDamage and
// exileOnDeathThisTurn are new. Adapted from Card-Forge/forge
// (w/whippoorwill.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "whippoorwillCurse": {
  if (!tgtC) { ns = dlog(ns, `${card.name} fizzles -- no legal creature target.`, "effect"); break; }
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, cantRegenerateThisTurn: true, cantPreventOrRedirectDamage: true, exileOnDeathThisTurn: true } : c
  ) } };
  ns = dlog(ns, `${card.name}: ${tgtC.name} can't be regenerated this turn; damage to it can't be prevented or redirected this turn; it will be exiled if it dies this turn.`, "effect");
  break;
}
// Glyph of Destruction: "Target blocking Wall you control gets +10/+0 until
// end of combat. Prevent all damage that would be dealt to it this turn.
// Destroy it at the beginning of the next end step." destroyAtNextEnd is a
// new field, checked in the PHASE.END block alongside the existing
// returnToHandNextEnd. The pump uses scope:'combat' so it expires at
// COMBAT_END rather than lingering to CLEANUP, matching "until end of combat".
case "glyphOfDestructionPumpPreventDestroy": {
  if (!tgtC || !tgtC.subtype?.includes("Wall") || tgtC.controller !== caster || tgtC.blocking == null) {
    ns = dlog(ns, `${card.name} fizzles -- target must be a blocking Wall you control.`, "effect");
    break;
  }
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: 10, toughness: 0, scope: 'combat' }], preventAllDamageToThisTurn: true, destroyAtNextEnd: true } : c
  ) } };
  ns = dlog(ns, `${card.name}: ${tgtC.name} gets +10/+0 until end of combat, all damage to it is prevented this turn, and it will be destroyed at the next end step.`, "effect");
  break;
}
// Nova Pentacle: "The next time a source of your choice would deal damage
// to you this turn, that damage is dealt to target creature of an
// opponent's choice instead." SIMPLIFICATION: no "opponent chooses a target
// for my spell" UI exists anywhere in this codebase, so the redirect
// destination is what an opponent would pick: the caster's biggest creature, or
// their own smallest one if the caster has none.
case "novaPentacleRedirect": {
  const size = c => getPow(c, ns) + getTou(c, ns);
  const bySize = w => ns[w].bf.filter(c => isCre(c) && !isProtectedFromSource(c, card, ns)).sort((a, b) => size(b) - size(a));
  const victim = bySize(caster)[0] ?? bySize(opp).at(-1);
  if (!victim) { ns = dlog(ns, `${card.name} fizzles -- there is no creature.`, "effect"); break; }
  ns = resolveDamageShieldChoice(ns, card, caster, null, victim.iid);
  break;
}
// Telekinesis: "Tap target creature. Prevent all combat damage that would
// be dealt by that creature this turn. It doesn't untap during its
// controller's next two untap steps." untapStepsSkipRemaining is a new
// counter field, checked/decremented in the untap phase computation, sibling
// to the existing single-use skipNextUntap.
case "telekinesisTapPreventUntapSkip": {
  if (!tgtC || !isCre(tgtC)) { ns = dlog(ns, `${card.name} fizzles -- no legal creature target.`, "effect"); break; }
  ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, preventCombatDamageDealt: true, untapStepsSkipRemaining: 2 } : c
  ) } };
  // Tap centralization: "Tap target creature" on a permanent already on the
  // battlefield is a real untapped->tapped transition and must emit ON_TAP
  // (CR 603.2e). This used to set the tapped flag inline above, bypassing
  // tapPermanent. tapPermanent no-ops if the target is already tapped, so the
  // two flags above are applied separately.
  ns = tapPermanent(ns, tgtC.controller, tgtC.iid);
  ns = dlog(ns, `${card.name}: taps ${tgtC.name}; its combat damage is prevented this turn and it won't untap for its controller's next two untap steps.`, "effect");
  break;
}
// Siren's Call: "Creatures the active player controls attack this turn if
// able. At the beginning of the next end step, destroy all non-Wall creatures
// that player controls that didn't attack this turn." SIMPLIFICATION: the
// "cast only during an opponent's turn, before attackers are declared" timing
// restriction is not hard-enforced at cast time (no CAST_SPELL timing-gate
// mechanism exists yet); the effect below is only meaningful if cast legally.
case "sirensCall": {
  const activeWho = ns.active;
  const eligible = ns[activeWho].bf.filter(c => isCre(c) && !c.summoningSick);
  // The declare-attackers step sends in whatever is able to attack, as for Nettling Imp.
  ns = { ...ns, [activeWho]: { ...ns[activeWho], bf: ns[activeWho].bf.map(x => eligible.includes(x) ? { ...x, mustAttack: true } : x) } };
  ns = { ...ns, pendingSirenSweep: { activePlayer: activeWho, eligibleIids: eligible.map(c => c.iid) } };
  ns = dlog(ns, `${card.name}: ${activeWho}'s creatures attack this turn if able.`, "effect");
  break;
}
// Tracker: "{G}{G}, {T}: This creature deals damage equal to its power to
// target creature. That creature deals damage equal to its power to this
// creature." Both powers read before either damage instance is applied.
case "trackerDamageExchange": {
  if (tgtC) {
    const selfPow = getPow(card, ns);
    const tgtPow = getPow(tgtC, ns);
    let selfPowRemaining, tgtPowRemaining;
    ({ state: ns, remainingAmt: selfPowRemaining } = consumeCreatureDamageShields(ns, tgtC.iid, selfPow, { sourceIid: card.iid, sourceType: inferSourceType(card) }));
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, ...dmgWithShield(c, selfPowRemaining) } : c
    ) } };
    ({ state: ns, remainingAmt: tgtPowRemaining } = consumeCreatureDamageShields(ns, card.iid, tgtPow, { sourceIid: tgtC.iid, sourceType: 'creature' }));
    ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c =>
      c.iid === card.iid ? { ...c, ...dmgWithShield(c, tgtPowRemaining) } : c
    ) } };
    ns = dlog(ns, `${card.name} and ${tgtC.name} trade damage.`, "damage");
    ns = checkDeath(ns);
  } else {
    ns = dlog(ns, `${card.name} fizzles -- no valid target.`, "effect");
  }
  break;
}
// Winter Blast: "Tap X target creatures. Winter Blast deals 2 damage to each
// of those creatures with flying." SIMPLIFICATION: no multi-target picker UI
// for X targets (same convention as tapXCreatures/untapXLands above);
// auto-fills remaining slots with untapped creatures, preferring the opponent's.
case "winterBlastTapX": {
  const explicitCres = (targets || []).filter(id => { const c = getBF(ns, id); return c && isCre(c) && !c.tapped; });
  const pool = [...ns[opp].bf, ...ns[caster].bf].filter(c => isCre(c) && !c.tapped && !explicitCres.includes(c.iid));
  const autoCres = pool.slice(0, Math.max(0, xVal - explicitCres.length)).map(c => c.iid);
  const toTap = [...explicitCres, ...autoCres].slice(0, xVal);
  for (const cid of toTap) {
    const owner = ns.p.bf.some(c => c.iid === cid) ? 'p' : 'o';
    ns = tapPermanent(ns, owner, cid);
  }
  for (const cid of toTap) {
    const owner = ns.p.bf.some(c => c.iid === cid) ? 'p' : 'o';
    const c = ns[owner].bf.find(x => x.iid === cid);
    if (c && hasKw(c, KEYWORDS.FLYING.id, ns)) {
      let wbRemaining;
      ({ state: ns, remainingAmt: wbRemaining } = consumeCreatureDamageShields(ns, cid, 2, { sourceIid: card.iid, sourceType: inferSourceType(card) }));
      ns = { ...ns, [owner]: { ...ns[owner], bf: ns[owner].bf.map(x => x.iid === cid ? { ...x, ...dmgWithShield(x, wbRemaining) } : x) } };
    }
  }
  ns = dlog(ns, `${card.name}: taps ${toTap.length} creature(s), damages fliers among them.`, "effect");
  ns = checkDeath(ns);
  break;
}
// Banshee: "{X}, {T}: This creature deals half X damage, rounded down, to any
// target, and half X damage, rounded up, to you."
case "bansheeDrain": {
  const down = Math.floor(xVal / 2);
  const up = Math.ceil(xVal / 2);
  if (tgt === 'p' || tgt === 'o') {
    ns = hurt(ns, tgt, down, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  } else if (tgtC) {
    let bansheeRemaining;
    ({ state: ns, remainingAmt: bansheeRemaining } = consumeCreatureDamageShields(ns, tgtC.iid, down, { sourceIid: card.iid, sourceType: inferSourceType(card) }));
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, ...dmgWithShield(c, bansheeRemaining) } : c
    ) } };
    ns = checkDeath(ns);
  } else {
    ns = dlog(ns, `${card.name} fizzles -- no valid target.`, "effect");
  }
  ns = hurt(ns, caster, up, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  break;
}
// Eternal Flame: "deals X damage to target opponent or planeswalker and half X
// damage, rounded up, to you, where X is the number of Mountains you control."
// No planeswalkers in this engine -- target is always the opponent player.
case "eternalFlameDrain": {
  const mountains = ns[caster].bf.filter(c => isLandOf(c, "Mountain")).length;
  ns = hurt(ns, opp, mountains, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  ns = hurt(ns, caster, Math.ceil(mountains / 2), card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  break;
}
// Martyr's Cry: "Exile all white creatures. For each creature exiled this way,
// its controller draws a card."
case "martyrsCry": {
  const whites = [...ns.p.bf, ...ns.o.bf].filter(c => isCre(c) && hasColor(c, "W"));
  for (const c of whites) {
    const owner = ns.p.bf.some(x => x.iid === c.iid) ? 'p' : 'o';
    ns = zMove(ns, c.iid, owner, owner, "exile");
    ns = drawD(ns, owner);
  }
  ns = dlog(ns, `${card.name}: exiles ${whites.length} white creature(s); controllers draw.`, "effect");
  break;
}
// Volcanic Eruption: "Destroy X target Mountains. Volcanic Eruption deals
// damage to each creature and each player equal to the number of Mountains put
// into a graveyard this way." SIMPLIFICATION: no multi-target picker UI for X
// targets (same convention as tapXCreatures/untapXLands above).
case "volcanicEruption": {
  const explicitMtn = (targets || []).filter(id => { const c = getBF(ns, id); return c && isLandOf(c, "Mountain"); });
  const pool = [...ns.p.bf, ...ns.o.bf].filter(c => isLandOf(c, "Mountain") && !explicitMtn.includes(c.iid));
  const autoMtn = pool.slice(0, Math.max(0, xVal - explicitMtn.length)).map(c => c.iid);
  const toDestroy = [...explicitMtn, ...autoMtn].slice(0, xVal);
  let destroyedCount = 0;
  for (const lid of toDestroy) {
    const owner = ns.p.bf.some(c => c.iid === lid) ? 'p' : 'o';
    ns = zMove(ns, lid, owner, owner, "gy");
    destroyedCount++;
  }
  if (destroyedCount > 0) {
    for (const c of [...ns.p.bf, ...ns.o.bf].filter(isCre)) {
      const owner = ns.p.bf.some(x => x.iid === c.iid) ? 'p' : 'o';
      let veRemaining;
      ({ state: ns, remainingAmt: veRemaining } = consumeCreatureDamageShields(ns, c.iid, destroyedCount, { sourceIid: card.iid, sourceType: inferSourceType(card) }));
      ns = { ...ns, [owner]: { ...ns[owner], bf: ns[owner].bf.map(x => x.iid === c.iid ? { ...x, ...dmgWithShield(x, veRemaining) } : x) } };
    }
    ns = hurt(ns, 'p', destroyedCount, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
    ns = hurt(ns, 'o', destroyedCount, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
    ns = checkDeath(ns);
  }
  ns = dlog(ns, `${card.name}: destroys ${destroyedCount} Mountain(s), deals ${destroyedCount} damage to each creature and player.`, "effect");
  break;
}
// Winds of Change: "Each player shuffles the cards from their hand into their
// library, then draws that many cards."
case "windsOfChange": {
  for (const w of ["p", "o"]) {
    const n = ns[w].hand.length;
    ns = { ...ns, [w]: { ...ns[w], lib: shuffle([...ns[w].lib, ...ns[w].hand]), hand: [] } };
    ns = drawD(ns, w, n);
  }
  ns = dlog(ns, `${card.name}: each player shuffles their hand into their library and draws that many cards.`, "effect");
  break;
}
// Mana Clash: "You and target opponent each flip a coin. Mana Clash deals 1
// damage to each player whose coin comes up tails. Repeat this process until
// both players' coins come up heads on the same flip." No flipCoin primitive
// exists in this engine; Math.random() follows the same already-flagged
// idiom used elsewhere (e.g. tempestEfreetExchange above) for coin-flip-shaped
// randomness pending a seeded-RNG migration (out of scope for this batch).
case "manaClash": {
  let bothHeads = false;
  let rounds = 0;
  while (!bothHeads && rounds < 100) {
    rounds++;
    const casterHeads = Math.random() < 0.5;
    const oppHeads = Math.random() < 0.5;
    if (!casterHeads) ns = hurt(ns, caster, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
    if (!oppHeads) ns = hurt(ns, opp, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
    bothHeads = casterHeads && oppHeads;
    if (ns.over) break;
  }
  ns = dlog(ns, `${card.name}: ${rounds} round(s) of coin flips.`, "effect");
  break;
}
// Mind Bomb: "Each player may discard up to three cards. Mind Bomb deals
// damage to each player equal to 3 minus the number of cards they discarded
// this way." Chained numberChoice per player (caster first, then opponent).
case "mindBomb": {
  ns = createPendingChoice(ns, {
    sourceCardId: card.iid,
    controller: caster,
    kind: 'numberChoice',
    handlerKey: 'mindBombDiscard',
    sourceCardName: card.name,
    forPlayer: caster,
    nextPlayer: opp,
    options: [0, 1, 2, 3].map(n => ({ id: String(n), label: `Discard ${n}` })),
  });
  break;
}
// Forcefield: "{1}: The next time an unblocked creature of your choice would
// deal combat damage to you this turn, prevent all but 1 of that damage."
case "forcefieldShield": {
  const isUnblocked = tgtC && tgtC.attacking && !isBlocked(ns, tgtC.iid);
  if (isUnblocked) {
    ns = { ...ns, [caster]: { ...ns[caster], combatDamageShield: { sourceIid: tgtC.iid, allowThrough: 1, cardName: card.name } } };
    ns = dlog(ns, `${card.name}: shields against ${tgtC.name} (all but 1 damage prevented).`, "effect");
  } else {
    ns = dlog(ns, `${card.name} fizzles -- target is not an unblocked attacker.`, "effect");
  }
  break;
}
// Circle of Protection (all six) / Greater Realm of Preservation (activated
// ability, {1}/{2}/{1}{W} per card) and Eye for an Eye (cast trigger, no
// activation): "The next time a [color/type] source of your choice would deal
// damage to you this turn, prevent that damage [or redirect it, for Eye for an
// Eye]." Opens a TutorModal-style picker over every matching permanent plus
// every matching spell on the stack; RESOLVE_DAMAGE_SHIELD_CHOICE records the
// specific chosen iid in turnState.damageShields, checked by exact-identity
// match in hurt() (see docs/SYSTEMS.md -- Damage Shields). `card` here is
// either the CoP/Greater Realm permanent itself (activated ability) or Eye for
// an Eye (still resolving as an Instant, before it moves to the graveyard) --
// card.iid is stable across both and becomes shieldSourceIid.
case "chooseDamageShieldSource": {
  ns = resolveDamageShieldChoice(ns, card, caster, null);
  break;
}
// Jade Monolith: "{1}: The next time a source of your choice would deal
// damage to target creature this turn, that source deals that damage to you
// instead." Same picker machinery as chooseDamageShieldSource (pool-building,
// AI-vs-human branching), but the resulting shield lands on the TARGET
// creature in turnState.creatureDamageShields, not on the caster in
// turnState.damageShields, and always redirects to the caster regardless of
// which source is chosen. Click-routing already restricts this ability's
// target to a creature (see isCreatureOnlyTarget in useDuelController.ts);
// the isCre(tgtC) check below is defense-in-depth, not the primary enforcement.
case "chooseDamageShieldSourceForTarget": {
  if (!tgtC || !isCre(tgtC)) {
    ns = dlog(ns, `${card.name} fizzles -- no legal creature target.`, "effect");
    break;
  }
  ns = resolveDamageShieldChoice(ns, card, caster, tgtC);
  break;
}
// Personal Incarnation: "{0}: The next 1 damage that would be dealt to this
// creature this turn is dealt to its owner instead." Self-only, no target.
// Freely repeatable in the same window -- no per-activation limiter exists in
// this engine (see docs/SYSTEMS.md), so each activation pushes one more
// one-point shield onto the stack for this turn.
case "addCreatureDamageShieldSelf": {
  const entry = { mode: 'redirectPoint', redirectToPlayer: card.controller, shieldSourceIid: card.iid, shieldSourceName: card.name };
  ns = { ...ns, turnState: { ...ns.turnState, creatureDamageShields: { ...ns.turnState.creatureDamageShields, [card.iid]: [...(ns.turnState.creatureDamageShields?.[card.iid] || []), entry] } } };
  ns = dlog(ns, `${card.name}: the next 1 damage to it this turn is redirected to its owner.`, "effect");
  break;
}
// --- END BATCH: COMPLEX-TIER C1 ----------------------------------------------
// --- BEGIN BATCH: COMPLEX-TIER C2 (keyword-line cards) -----------------------
// Adapted from Card-Forge/forge, GPL-3.0. See THIRD_PARTY_NOTICES.md.
// Phyrexian Gremlins: "{T}: Tap target artifact. It doesn't untap during its
// controller's untap step for as long as this creature remains tapped."
// The "you may choose not to untap" clause is handled by optionalUntapAlways
// (set on the card in cards.js) via the UNTAP-phase optionalUntap machinery.
case "lockArtifactWhileTapped": {
  if (tgtC && isArt(tgtC)) {
    ns = tapPermanent(ns, tgtC.controller, tgtC.iid);
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, lockedByIid: card.iid } : c
    ) } };
    ns = dlog(ns, `${card.name} taps and locks ${tgtC.name}.`, "effect");
  } else {
    ns = dlog(ns, `${card.name} fizzles -- no valid artifact target.`, "effect");
  }
  break;
}
// Tawnos's Coffin: "{3}, {T}: Exile target creature and all Auras attached
// to it. Note the number and kind of counters that were on that creature."
// zMove unconditionally strips counters and cascades embedded Auras to their
// controller's graveyard whenever a permanent leaves the battlefield (S10) --
// neither of which this card wants -- so the snapshot happens BEFORE zMove is
// called, onto Tawnos's Coffin itself. The return (leaves-bf trigger, or
// becomes-untapped via the two insertion points in the UNTAP phase block) is
// handled by the shared tawnosCoffinReturn() helper. See
// docs/ENGINE_CONTRACT_SPEC.md -- Tawnos's Coffin Exile/Return.
case "tawnosCoffinExile": {
  if (!tgtC || !isCre(tgtC)) {
    ns = dlog(ns, `${card.name} fizzles -- no valid creature target.`, "effect");
    break;
  }
  const { state: nsExiled, tracking } = snapshotAndExileCreature(ns, tgtC);
  ns = nsExiled;
  const srcOwner = ns.p.bf.some(c => c.iid === card.iid) ? 'p' : 'o';
  ns = { ...ns, [srcOwner]: { ...ns[srcOwner], bf: ns[srcOwner].bf.map(c => c.iid === card.iid
    ? { ...c, ...tracking }
    : c) } };
  ns = dlog(ns, `${card.name} exiles ${tgtC.name}${tracking.exiledAuraRecords.length ? " and its Auras" : ""}.`, "effect");
  break;
}
// Oubliette: "When this enchantment enters, target creature phases out until
// this enchantment leaves the battlefield. Tap that creature as it phases in
// this way." One-shot phasing built on the Tawnos's Coffin snapshot/exile/
// return machinery: the phase-out leg suppresses ON_PERMANENT_LEAVES_BF
// (phasing fires no leave triggers, CR 702.26), and the phase-in leg
// ('oubliettePhaseIn' below) returns the creature tapped WITHOUT summoning
// sickness. Oubliette places itself on the battlefield here carrying the
// tracking fields (RESOLVE_STACK's alreadyOnBf guard then skips the normal
// ETB push) -- the effect resolves before that push, so the fields must ride
// in on the object placed here. The fizzle branch does NOT place Oubliette:
// the normal ETB push handles it, like any other fizzled targeted permanent.
// See docs/ENGINE_CONTRACT_SPEC.md -- One-Shot Phasing (Oubliette).
// Adapted from Card-Forge/forge (o/oubliette.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "oubliettePhaseOut": {
  if (!tgtC || !isCre(tgtC)) {
    ns = dlog(ns, `${card.name} fizzles -- no valid creature target.`, "effect");
    break;
  }
  const { state: nsPhased, tracking } = snapshotAndExileCreature(ns, tgtC, { suppressLeaveEvent: true });
  const newPerm = {
    ...card, controller: caster, enterTs: nsPhased.layerClock ?? 0,
    tapped: false, summoningSick: false, attacking: false, blocking: null,
    damage: 0, counters: {}, eotBuffs: [], enchantments: [],
    ...tracking,
  };
  ns = { ...nsPhased, [caster]: { ...nsPhased[caster], bf: [...nsPhased[caster].bf, newPerm] } };
  ns = dlog(ns, `${card.name}: ${tgtC.name} phases out${tracking.exiledAuraRecords.length ? " with its Auras" : ""}.`, "effect");
  break;
}
// Wall of Wonder: "gets +4/-4 until end of turn and can attack this turn as
// though it didn't have defender."
case "wallOfWonderPump": {
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c =>
    c.iid === card.iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: 4, toughness: -4 }], canAttackDespiteDefender: true } : c
  ) } };
  ns = dlog(ns, `${card.name} gets +4/-4 and can attack this turn.`, "effect");
  break;
}
// --- END BATCH: COMPLEX-TIER C2 ----------------------------------------------
// --- BEGIN BATCH: COMPLEX-TIER C3 (static/continuous) ------------------------
// Adapted from Card-Forge/forge, GPL-3.0. See THIRD_PARTY_NOTICES.md.
// Phantasmal Terrain: "Enchant land. As this Aura enters, choose a basic land
// type. Enchanted land is the chosen type." Attach first (empty mod), then
// present the basic-land-type choice; RESOLVE_CHOICE fills in mod.layerDef.
case "phantasmalTerrainEnchant": {
  if (tgtC && isLand(tgtC)) {
    const auraRecord = { iid: card.iid, name: card.name, mod: {}, controller: caster, cardData: { ...card } };
    ns = { ...ns, [tgtC.controller]: { ...ns[tgtC.controller], bf: ns[tgtC.controller].bf.map(c =>
      c.iid === tgtC.iid ? { ...c, enchantments: [...(c.enchantments || []), auraRecord] } : c
    ) } };
    ns = dlog(ns, `${card.name} enchants ${tgtC.name}.`, "effect");
    ns = createPendingChoice(ns, {
      sourceCardId: card.iid,
      controller: caster,
      kind: 'basicLandTypeChoice',
      targetIid: tgtC.iid,
      options: [
        { id: 'Plains', label: 'Plains' },
        { id: 'Island', label: 'Island' },
        { id: 'Swamp', label: 'Swamp' },
        { id: 'Mountain', label: 'Mountain' },
        { id: 'Forest', label: 'Forest' },
      ],
    });
  } else {
    ns = dlog(ns, `${card.name} fizzles -- no valid land target.`, "effect");
  }
  break;
}
// --- END BATCH: COMPLEX-TIER C3 ----------------------------------------------
// --- BEGIN BATCH: COMPLEX-TIER C4 (triggered abilities) ----------------------
// Adapted from Card-Forge/forge, GPL-3.0. See THIRD_PARTY_NOTICES.md.
// Mold Demon: "When this creature enters, sacrifice it unless you sacrifice
// two Swamps." Places the permanent on the battlefield itself (mirroring the
// RESOLVE_STACK ETB-push guard) so the sacrifice condition can be checked
// immediately after entry, then removes it again if the condition fails.
// A copy of it (enterEffect) is there already.
case "moldDemonETB": {
  const pArr = { ...card, controller: caster, tapped: kismetTaps(ns, card, caster), summoningSick: !hasKw(card, KEYWORDS.HASTE.id), attacking: false, blocking: null, damage: 0, counters: {} };
  if (!getBF(ns, card.iid)) ns = { ...ns, skipEtbPush: true, [caster]: { ...ns[caster], bf: [...ns[caster].bf, pArr] } };
  const swamps = ns[caster].bf.filter(c => isLandOf(c, "Swamp") && c.iid !== pArr.iid);
  if (swamps.length >= 2) {
    for (const sw of swamps.slice(0, 2)) ns = zMove(ns, sw.iid, caster, caster, "gy");
    ns = dlog(ns, `${card.name}: sacrifices two Swamps to remain on the battlefield.`, "effect");
  } else {
    ns = zMove(ns, pArr.iid, caster, caster, "gy");
    ns = dlog(ns, `${card.name}: sacrificed (not enough Swamps to sacrifice).`, "death");
  }
  break;
}
// Time Elemental: "Return target permanent that isn't enchanted to its owner's hand."
case "bounceUnenchanted": {
  if (tgtC && !tgtC.enchantments?.length) {
    ns = zMove(ns, tgtC.iid, tgtC.controller, tgtC.controller, "hand");
    ns = dlog(ns, `${card.name} returns ${tgtC.name}.`, "effect");
  } else {
    ns = dlog(ns, `${card.name} fizzles -- target is enchanted or no longer exists.`, "effect");
  }
  break;
}
// Shapeshifter: "As this creature enters, choose a number between 0 and 7."
// Places itself on the battlefield (mirroring Mold Demon's ETB pattern above)
// then queues the choice; power/toughness read the result via CDA.
case "shapeshifterETB": {
  const pArr = { ...card, controller: caster, tapped: kismetTaps(ns, card, caster), summoningSick: !hasKw(card, KEYWORDS.HASTE.id), attacking: false, blocking: null, damage: 0, counters: {}, chosenNumber: 0 };
  if (!getBF(ns, card.iid)) ns = { ...ns, skipEtbPush: true, [caster]: { ...ns[caster], bf: [...ns[caster].bf, pArr] } };
  ns = createPendingChoice(ns, {
    sourceCardId: pArr.iid,
    controller: caster,
    kind: 'numberChoice',
    handlerKey: 'shapeshifterChoose',
    iid: pArr.iid,
    options: [0, 1, 2, 3, 4, 5, 6, 7].map(n => ({ id: String(n), label: String(n) })),
  });
  break;
}
// Jihad: "As this enchantment enters, choose a color and an opponent."
case "jihadETB": {
  const pArr = { ...card, controller: caster, tapped: false, summoningSick: false, attacking: false, blocking: null, damage: 0, counters: {} };
  ns = { ...ns, [caster]: { ...ns[caster], bf: [...ns[caster].bf, pArr] } };
  ns = { ...ns, skipEtbPush: true };
  ns = createPendingChoice(ns, {
    sourceCardId: pArr.iid,
    controller: caster,
    kind: 'jihadColorChoice',
    options: [
      { id: 'W', label: 'White' },
      { id: 'U', label: 'Blue' },
      { id: 'B', label: 'Black' },
      { id: 'R', label: 'Red' },
      { id: 'G', label: 'Green' },
    ],
  });
  break;
}
// Psychic Allergy: "As this enchantment enters, choose a color." Reuses the
// jihadColorChoice pendingChoice kind (sets chosenColor on this card, plus
// an unused chosenPlayer field) rather than a new one-off kind -- Jihad's
// kind is already generic enough ("set chosenColor on the source card") to
// cover this without any new plumbing. The AI falls through to
// useDuelController.ts's generic pendingChoice options[0] fallback (same as
// Jihad already does), so it always picks White.
case "psychicAllergyETB": {
  const pArr = { ...card, controller: caster, tapped: false, summoningSick: false, attacking: false, blocking: null, damage: 0, counters: {} };
  ns = { ...ns, [caster]: { ...ns[caster], bf: [...ns[caster].bf, pArr] } };
  ns = { ...ns, skipEtbPush: true };
  ns = createPendingChoice(ns, {
    sourceCardId: pArr.iid,
    controller: caster,
    kind: 'jihadColorChoice',
    options: [
      { id: 'W', label: 'White' },
      { id: 'U', label: 'Blue' },
      { id: 'B', label: 'Black' },
      { id: 'R', label: 'Red' },
      { id: 'G', label: 'Green' },
    ],
  });
  break;
}
// Lich: "As this enchantment enters, you lose life equal to your life
// total." Sets lichActive on the controller, read by hurt()'s overrides.
case "lichETB": {
  const pArr = { ...card, controller: caster, tapped: false, summoningSick: false, attacking: false, blocking: null, damage: 0, counters: {} };
  ns = { ...ns, [caster]: { ...ns[caster], bf: [...ns[caster].bf, pArr], lichActive: true } };
  ns = { ...ns, skipEtbPush: true };
  ns = hurt(ns, caster, ns[caster].life, card.name, { isLifeLoss: true, sourceIid: card.iid, sourceType: inferSourceType(card) });
  break;
}
// Goblin Artisans: "{T}: Flip a coin. If you win the flip, draw a card. If
// you lose the flip, counter target artifact spell you control..."
// SIMPLIFICATION: the "...that isn't the target of an ability from another
// creature named Goblin Artisans" clause is not enforced (multi-copy edge
// case). Adapted from Card-Forge/forge (g/goblin_artisans.txt), GPL-3.0. See
// THIRD_PARTY_NOTICES.md.
case "coinFlipDrawOrCounterArtifact": {
  // OBSERVED (out of scope for this prompt): Math.random() here follows the
  // same already-flagged coin-flip idiom used elsewhere (Mana Clash, Ydwen
  // Efreet) pending a seeded-RNG migration.
  const won = Math.random() < 0.5;
  if (won) {
    ns = drawD(ns, caster);
    ns = dlog(ns, `${card.name}: wins the flip -- draws a card.`, "effect");
  } else {
    const stackItem = ns.stack.find(i => i.id === tgt && i.caster === caster && isArt(i.card));
    if (stackItem) {
      ns = { ...ns, stack: ns.stack.filter(i => i.id !== tgt) };
      ns = dlog(ns, `${card.name}: loses the flip -- counters ${stackItem.card.name}.`, "effect");
    } else {
      ns = dlog(ns, `${card.name}: loses the flip -- no valid artifact spell to counter.`, "effect");
    }
  }
  break;
}
// --- END BATCH: COMPLEX-TIER C4 ----------------------------------------------
// --- BEGIN BATCH: THE LAST CARDS WITHOUT RULES -------------------------------
// King Suleiman: "Destroy target Djinn or Efreet."
case "destroyDjinnOrEfreet":
  ns = /Djinn|Efreet/.test(tgtC?.subtypeEff ?? tgtC?.subtype ?? "") ? destroyPermanent(ns, tgtC, card)
    : dlog(ns, `${card.name} fizzles -- no legal target.`, "effect");
  break;
// Aswan Jaguar: "Bury target creature of the chosen type."
case "buryChosenType":
  ns = tgtC && isCre(tgtC) && card.chosenType && (tgtC.subtypeEff ?? tgtC.subtype ?? "").split(" ").includes(card.chosenType)
    ? destroyPermanent(ns, tgtC, { ...card, text: "It can't be regenerated." })
    : dlog(ns, `${card.name} fizzles -- no legal target.`, "effect");
  break;
// Apprentice Wizard and Celestial Prism: mana for mana.
case "paidMana": {
  const made = card.mana === "any" ? (item.chosenColor ?? "C") : card.mana;
  const pool = { ...ns[caster].mana };
  for (const m of made) pool[m] = (pool[m] || 0) + 1;
  ns = dlog({ ...ns, [caster]: { ...ns[caster], mana: pool } }, `${card.name} adds ${made}.`, "mana");
  break;
}
case "batteryMana":
  ns = { ...ns, [caster]: { ...ns[caster], mana: { ...ns[caster].mana, [card.batteryColor]: (ns[caster].mana[card.batteryColor] || 0) + xVal } } };
  ns = dlog(ns, `${card.name} adds ${card.batteryColor.repeat(xVal)}.`, "mana");
  break;
case "chargeBattery": ns = dlog(addCounters(ns, card.iid, "CHARGE", 1), `${card.name} gets a charge counter.`, "effect"); break;
case "removeDoomCounter": ns = dlog(addCounters(ns, card.iid, "DOOM", -1), `${card.name} loses a doom counter.`, "effect"); break;
case "randomColorSelf": ns = recolorAtRandom(ns, card.iid); break;
// Ifh-Biff Efreet: "deals 1 damage to each creature with flying and each player."
case "damage1FlyersAndPlayers": ns = hurtEveryone(ns, c => isCre(c) && hasKw(c, KEYWORDS.FLYING.id, ns), 1, card); break;
// Rainbow Knights: "+0/+0, +1/+0 or +2/+0 until end of turn chosen at random."
case "pumpRandomPowerEOT": {
  const power = pickRandom([0, 1, 2]);
  ns = { ...ns, [caster]: { ...ns[caster], bf: ns[caster].bf.map(c => c.iid === card.iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power }] } : c) } };
  ns = dlog(ns, `${card.name} gets +${power}/+0 until end of turn.`, "effect");
  break;
}
// Necropolis of Azar: a black Spawn of Azar with swampwalk, "random power and toughness,
// each no less than 1 and no greater than 3".
case "createSpawnOfAzar":
  ns = createToken(ns, "spawn_of_azar", 1, caster, card.iid, { power: pickRandom([1, 2, 3]), toughness: pickRandom([1, 2, 3]) });
  ns = dlog(ns, `${card.name} creates a Spawn of Azar.`, "effect");
  break;
// Goblin Polka Band: X random creatures are tapped, "Goblins tapped in this way do not
// untap during their controllers' next untap phases."
case "tapRandomCreatures": {
  const dancers = shuffle([...ns.p.bf, ...ns.o.bf].filter(c => isCre(c) && !isProtectedFromSource(c, card, ns))).slice(0, xVal);
  for (const c of dancers.filter(x => !x.tapped)) {
    ns = tapPermanent(ns, c.controller, c.iid);
    if (!(c.subtypeEff ?? c.subtype ?? "").includes("Goblin")) continue;
    ns = { ...ns, [c.controller]: { ...ns[c.controller], bf: ns[c.controller].bf.map(x => x.iid === c.iid ? { ...x, skipNextUntap: true } : x) } };
  }
  ns = dlog(ns, `${card.name} makes ${dancers.map(c => c.name).join(", ") || "nobody"} dance.`, "effect");
  break;
}
// Bottle of Suleiman: "Flip a coin. If you win the flip, create a 5/5 colorless Djinn artifact
// creature token with flying. If you lose the flip, this artifact deals 5 damage to you."
case "bottleOfSuleiman":
  if (flipCoin()) ns = dlog(createToken(ns, "djinn_suleiman", 1, caster), `${card.name}: a Djinn appears.`, "effect");
  else ns = hurt(dlog(ns, `${card.name}: the flip is lost.`, "effect"), caster, 5, card.name, srcMeta);
  break;
// Call from the Grave: "Put a random creature from a random graveyard into play under your
// control. Call from the Grave deals to you an amount of damage equal to that creature's casting cost."
case "callFromTheGrave": {
  const from = pickRandom(["p", "o"].filter(w => ns[w].gy.some(isCre)));
  if (!from) { ns = dlog(ns, `${card.name}: no creature answers.`, "effect"); break; }
  const called = pickRandom(ns[from].gy.filter(isCre));
  ns = dlog(zMove(ns, called.iid, from, caster, "bf"), `${card.name} returns ${called.name}.`, "effect");
  if (called.cmc) ns = hurt(ns, caster, called.cmc, card.name, srcMeta);
  break;
}
case "deepWater":
  ns = dlog({ ...ns, [caster]: { ...ns[caster], deepWater: true } }, `${card.name}: ${caster}'s lands make blue mana this turn.`, "effect");
  break;
case "minusToughnessCounter":
  if (tgtC) ns = checkDeath(dlog(addCounters(ns, tgtC.iid, "M0M1", 1), `${tgtC.name} gets a -0/-1 counter.`, "effect"));
  break;
case "faerieDragon": {
  const victim = pickRandom([...ns.p.bf, ...ns.o.bf].filter(c => isCre(c) && !isProtectedFromSource(c, card, ns)));
  if (!victim) { ns = dlog(ns, `${card.name} finds nobody to play with.`, "effect"); break; }
  const { as, ...whim } = pickRandom(FAERIE_DRAGON_WHIMS);
  ns = { ...ns, whims: [{ as, on: victim.name }] };
  if (whim.effect === "tapTarget" && caster === "p") {
    ns = createPendingChoice(ns, {
      sourceCardId: card.iid, controller: caster, kind: 'modalChoice', card: { name: card.name, iid: card.iid }, tgt: victim.iid, xVal: 1,
      prompt: `${card.name}: ${victim.name}`,
      options: [{ id: 'tap', label: 'Tap it', effect: 'tapTarget' }, { id: 'untap', label: 'Untap it', effect: 'untapTarget' }],
    });
    break;
  }
  if (whim.effect === "tapTarget" && victim.controller === caster) whim.effect = "untapTarget";
  ns = resolveEff(ns, { ...item, card: { ...card, ...whim }, targets: [victim.iid], xVal: 1 });
  break;
}
case "whimsy":
  ns = { ...ns, whims: [] };
  for (let i = 0; i < xVal; i++) ns = playWhim(ns, item);
  break;
// --- END BATCH: THE LAST CARDS WITHOUT RULES ---------------------------------
default:
  ns = card.effect in MORE_EFFECTS ? MORE_EFFECTS[card.effect](ns, { card, caster, tgt, target: tgtC, xVal, item })
    : dlog(ns, `${card.name} resolves.`, "effect");
}
return ns;
}

// --- BANDING (CR 702.22) -----------------------------------------------------
// Band membership is looked up live against s.attackers/bandId rather than
// cached at declaration time, so CR 702.22f ("a creature removed from combat
// is also removed from its band") and 702.22e ("a band lasts the rest of
// combat even if banding is later removed from a member") both fall out for
// free -- membership only depends on (a) still being in s.attackers and
// (b) still carrying the bandId assigned at FORM_BAND time, never on still
// having the banding keyword.
// "Bands with other [quality]" (702.22b/c) is in bandsWithOther below.
// SIMPLIFICATION: banding does not
// let a band satisfy a blocker's "must block a specific creature" restriction
// -- out of scope for this phase. See docs/SYSTEMS.md Banding section.

// getBandMemberIds: all currently-attacking iids sharing attId's bandId (or
// just [attId] if it isn't banded). Dead/removed members drop out naturally
// because getBF returns null for them and null?.bandId never matches.
// If attId itself has left combat, its band is still the one it was in: who
// blocked it still blocks the others (CR 702.22h).
function getBandMemberIds(ns, attId) {
  const att = ns.attackers.includes(attId) ? getBF(ns, attId) : null;
  const bandId = att ? att.bandId : ns.turnState?.bandOf?.[attId];
  if (!bandId) return [attId];
  return ns.attackers.filter(id => getBF(ns, id)?.bandId === bandId);
}

// Two-Headed Giant of Foriys: "This creature can block an additional creature each combat." The first creature that
// it blocks is in `blockers`, like everybody's, and the others are a list in `alsoBlocks`, which only exists if there are any.
// Three-Headed Cyclops: "can block up to two additional creatures."
export const mostBlocks = card => (card.abilitiesLost ? 1 : 1 + (card.blocksMore ?? (/this creature can block an additional creature/i.test(card.text ?? '') ? 1 : 0)));

/** The attackers that this creature was declared to block, also if it has left combat since. */
export const blocksOf = (state, blId) => [state.blockers?.[blId], ...(state.alsoBlocks?.[blId] ?? [])].filter(Boolean);

/** Every declared block, as [blocker, attacker]. */
export const allBlocks = state => [...Object.entries(state.blockers ?? {}), ...Object.entries(state.alsoBlocks ?? {}).flatMap(([blId, attIds]) => attIds.map(attId => [blId, attId]))];

// getBlockerRecipients: every attacker iid that `bl` is currently blocking --
// its own explicit single-value block assignment (extended to that
// attacker's whole band, CR 702.22h/i), UNION, for a Blaze of Glory-flagged
// creature, every OTHER attacker canBlockDuel says it could legally block
// ("if able" -- computed live so a mid-combat legality change, e.g. a
// Twiddle tapping bl, is picked up for free, same as banding's live
// recompute). The `explicit` set already covers band-membership fully, so a
// BoG creature that's ALSO an explicit blocker of a banded attacker doesn't
// get double-counted for that one attacker -- it's excluded from the BoG
// half by the `explicit.includes(attId)` check.
function getBlockerRecipients(ns, bl) {
  const first = getBandMemberIds(ns, bl.blocking).filter(id => ns.attackers.includes(id));
  const more = bl.blocking && ns.alsoBlocks?.[bl.iid];
  const explicit = more ? [...new Set([...first, ...more.flatMap(attId => getBandMemberIds(ns, attId)).filter(id => ns.attackers.includes(id))])] : first;
  if (!bl.blocksAllAttackers) return explicit;
  const bogExtra = ns.attackers.filter(attId => {
    if (explicit.includes(attId)) return false;
    const att = getBF(ns, attId);
    return att && canBlockDuel(bl, att, ns[bl.controller].bf, ns);
  });
  return [...explicit, ...bogExtra];
}

// getEffectiveBlockers (CR 702.22h/i, plus Blaze of Glory): every creature
// that getBlockerRecipients says is blocking attId. Recomputing this live on
// every call (rather than caching at block-declaration time) is what makes
// it cover 702.22i ("becomes blocked due to an effect") and Blaze of Glory's
// live legality re-check for free.
// Combat damage from one creature to another. `dealt` is what is left of it after everything that prevents or
// redirects damage, and what looks at damage goes by that.
function strike(state, from, to, amount) {
  if (amount <= 0) return { state, dealt: 0 };
  const plain = { state, amt: amount, meta: { sourceIid: from.iid, sourceType: 'creature', combat: true } };
  const hit = boosted(state, plain.amt, plain.meta) ?? plain;
  const { state: shielded, remainingAmt } = consumeCreatureDamageShields(hit.state, to.iid, hit.amt, hit.meta);
  const before = getBF(shielded, to.iid);
  if (!before) return { state: shielded, dealt: 0 };
  const after = { ...before, ...dmgWithShield(before, remainingAmt) };
  const dealt = after.damage - before.damage;
  const w = before.controller;
  let ns = { ...shielded, [w]: { ...shielded[w], bf: shielded[w].bf.map(c => (c.iid === to.iid ? after : c)) } };
  if (dealt <= 0) return { state: ns, dealt: 0 };
  ns = { ...ns, turnState: { ...ns.turnState,
    damageLog: [...ns.turnState.damageLog, { sourceId: from.iid, targetId: to.iid, amount: dealt, turnId: ns.turn }],
    ...(from.name === "Sengir Vampire" && { sengirDamagedIids: [...(ns.turnState.sengirDamagedIids || []), to.iid] }),
  } };
  ns = noteHit(ns, from.iid, to.iid, dealt, "", true);
  return { state: emitEvent(ns, { type: 'ON_DAMAGE_DEALT', payload: { sourceId: from.iid, targetId: to.iid, amount: dealt, combat: true } }), dealt };
}

export function getEffectiveBlockers(ns, attId) {
  return [...ns.p.bf, ...ns.o.bf].filter(c => getBlockerRecipients(ns, c).includes(attId));
}

// Whether this attacker is blocked. It stays so when everything that blocked it has left combat (CR 509.1h).
// `blockers` still has those, except a Ydwen Efreet that lost its coin flip: what it blocked becomes unblocked.
export function isBlocked(ns, attId) {
  return Boolean(ns.turnState?.stayBlocked?.includes(attId)) || allBlocks(ns).some(([, iid]) => iid === attId || getBandMemberIds(ns, iid).includes(attId)) || getEffectiveBlockers(ns, attId).length > 0;
}

const needsToDie = (c, ns) => Math.max(0, getTou(c, ns) - (c.damage || 0));

// The blockers in the order an attacker damages them if nobody chooses. The one
// that needs the least to die comes first, so the attacker kills as many as it
// can (CR 510.1c lets its controller divide the damage). On a tie the more
// expensive creature comes first. SYSTEMS.md S5.
const orderBlockersForDamage = (ns, blockers) =>
  [...blockers].sort((a, b) => needsToDie(a, ns) - needsToDie(b, ns) || (b.cmc || 0) - (a.cmc || 0));

// Lethal damage to one of `takers` after the other. All of it is assigned (CR 510.1c, d), so the last one takes the rest.
function shareInTurn(damage, takers) {
  let left = Math.max(0, damage);
  return Object.fromEntries(takers.map(({ iid, lethal }, i) => {
    const share = i === takers.length - 1 ? left : Math.min(left, lethal);
    left -= share;
    return [iid, share];
  }));
}

const asTakers = (ns, creatures) => creatures.map(c => ({ iid: c.iid, lethal: needsToDie(c, ns) }));

// How much of its combat damage `from` deals to each of `recipients`, by iid: what somebody chose, or else in turn.
const divideDamage = (ns, from, recipients) => ns.turnState?.combatDamageShares?.[from.iid] ?? shareInTurn(getPow(from, ns), asTakers(ns, recipients));

const blockedCreatures = (ns, bl) => getBlockerRecipients(ns, bl).map(iid => getBF(ns, iid)).filter(Boolean);

// What every blocker deals to the creatures it blocks. All damage of a step is dealt at once, so this is worked out before any of it.
const blockerShares = ns => Object.fromEntries([...ns.p.bf, ...ns.o.bf].map(bl => [bl.iid, blockedCreatures(ns, bl)])
  .filter(([, blocked]) => blocked.length).map(([iid, blocked]) => [iid, divideDamage(ns, getBF(ns, iid), blocked)]));

// Asks `controller` how `from` divides its damage among `recipients`. The answer is RESOLVE_CHOICE with `shares`. Any
// division will do, also all of it to one of them (CR 510.1c, d, 702.22j, k). The one option is what happens in turn.
function askDivision(ns, from, recipients, controller, kind) {
  if (recipients.length < 2 || ns.turnState?.combatDamageShares?.[from.iid]) return null;
  const damage = getPow(from, ns);
  const shares = shareInTurn(damage, recipients);
  const name = r => (r.player ? (r.iid === 'p' ? 'you' : 'the opponent') : getBF(ns, r.iid).name);
  return {
    sourceCardId: from.iid, controller, kind, damage, recipients,
    prompt: `Divide ${damage} damage from ${from.name}`,
    options: [{ id: 'usual', shares, label: recipients.filter(r => shares[r.iid]).map(r => `${shares[r.iid]} to ${name(r)}`).join(', ') }],
  };
}

// All of the damage, in whole points, and only to who can get some. A player gets some once every blocker has lethal
// damage (CR 702.19b).
const isDivision = (shares, { recipients, damage }) => Object.keys(shares).length === recipients.length
  && recipients.every(({ iid }) => Number.isInteger(shares[iid]) && shares[iid] >= 0)
  && Object.values(shares).reduce((a, b) => a + b, 0) === damage
  && (!recipients.some(r => r.player && shares[r.iid] > 0) || recipients.every(r => r.player || shares[r.iid] >= r.lethal));

const isGaseous = c => c.enchantments?.some(e => e.mod?.gaseousForm);
const dealsNone = c => isGaseous(c) || c.preventCombatDamageDealt || !!c.enchantments?.some(e => e.mod?.preventCombatDamageBySelf);

// "Bands with other [quality]" (CR 702.22b), by the quality. A creature has it from its own text (`bandsWithOther`, Wolves
// of the Hunt) or from a land of its controller that names its color (`bandsLegends`, Cathedral of Serra and its like).
const BAND_QUALITIES = { legends: c => isCre(c) && isLegendary(c), wolves: c => c.name === "Wolves of the Hunt" };
const bandsWithOther = (c, quality, state) => BAND_QUALITIES[quality](c) && !c.eotBuffs?.some(b => b.noBandsWithOther)
  && ((c.bandsWithOther === quality && !c.abilitiesLost)
    || (quality === "legends" && state[c.controller].bf.some(l => l.bandsLegends && !l.landTypeOverride && !l.abilitiesLost && hasColor(c, l.bandsLegends))));
/** Has this creature any "bands with other" ability? */
export const hasBandsWithOther = (c, state) => Object.keys(BAND_QUALITIES).some(quality => bandsWithOther(c, quality, state));
/** Which of these creatures can band together because of such an ability, as { all, able }. One of the `able` has to be among them. */
export const bandGroups = (creatures, state) => Object.entries(BAND_QUALITIES)
  .map(([quality, is]) => ({ all: creatures.filter(is), able: creatures.filter(c => bandsWithOther(c, quality, state)) }))
  .filter(({ all, able }) => able.length > 0 && all.length > 1);

// The next question about the damage of this combat damage step, or null. Only creatures that deal damage in it divide
// any (CR 510.4). The answers are in turnState.combatDamageShares.
//   510.1c   An attacker with several blockers: its controller divides its damage. With trample, the player it attacks
//            can take what the blockers don't need to die (702.19b), also from a single blocker.
//   702.22j  An attacker blocked by a creature with banding: the defending player does, among the blockers.
//   702.22k  A blocker that blocks a creature with banding: the active player does.
//   510.1d   Any other blocker of several creatures (Blaze of Glory, Two-Headed Giant): its own controller does.
function getNextDamageChoice(ns, firstStrike) {
  const deals = c => isCre(c) && getPow(c, ns) > 0 && !dealsNone(c) && Boolean(hasKw(c, KEYWORDS.FIRST_STRIKE.id, ns)) === firstStrike;
  // With "bands with other", it takes two of the kind.
  const shareDamage = list => list.some(c => hasKw(c, KEYWORDS.BANDING.id, ns)) || bandGroups(list, ns).length > 0;
  const tramples = c => Boolean(hasKw(c, KEYWORDS.TRAMPLE.id, ns));
  const attackers = ns.attackers.map(iid => getBF(ns, iid)).filter(c => c && deals(c));
  // Tramplers come last. What other attackers deal to the same blocker in this step counts as lethal damage for them.
  const settled = [];
  for (const att of [...attackers.filter(c => !tramples(c)), ...attackers.filter(tramples)]) {
    const defender = att.controller === 'p' ? 'o' : 'p';
    const blockers = getEffectiveBlockers(ns, att.iid);
    const others = c => settled.reduce((sum, shares) => sum + (shares[c.iid] ?? 0), 0);
    const inOrder = orderBlockersForDamage(ns, blockers);
    let choice;
    if (shareDamage(blockers)) choice = askDivision(ns, att, asTakers(ns, blockers), defender, 'bandAttackerDamageOrder');
    else {
      const takers = asTakers(ns, inOrder).map((r, i) => (tramples(att) ? { ...r, lethal: Math.max(0, r.lethal - others(inOrder[i])) } : r));
      if (takers.length && tramples(att) && getPow(att, ns) > takers.reduce((sum, r) => sum + r.lethal, 0)) {
        takers.push({ iid: defender, lethal: Math.max(0, ns[defender].life), player: true });
      }
      choice = askDivision(ns, att, takers, att.controller, 'attackerDamageOrder');
    }
    if (choice) return choice;
    settled.push(divideDamage(ns, att, inOrder));
  }
  for (const bl of [...ns.p.bf, ...ns.o.bf]) {
    const blocked = blockedCreatures(ns, bl);
    if (blocked.length < 2 || !deals(bl)) continue;
    const choice = shareDamage(blocked) ? askDivision(ns, bl, asTakers(ns, blocked), ns.active, 'bandBlockerDamageOrder')
      : askDivision(ns, bl, asTakers(ns, blocked), bl.controller, 'blazeOfGloryDamageOrder');
    if (choice) return choice;
  }
  return null;
}

// --- COMBAT RESOLUTION -------------------------------------------------------

// Who blocks whom right now, as { blId, attId }, with bands and Blaze of Glory taken into account.
const currentFights = ns => everyone(ns).filter(isCre).flatMap(bl => getBlockerRecipients(ns, bl).map(attId => ({ blId: bl.iid, attId })));

export function resolveCombat(s) {
let ns = s;
if (!ns.attackers.length) return ns;

if (ns.fogActive) {
ns = dlog(ns, "Fog prevents all combat damage!", "effect");
ns = { ...ns, turnState: { ...ns.turnState, lastBlocks: currentFights(ns), foughtIids: [...(ns.turnState.foughtIids ?? []), ...ns.attackers, ...Object.keys(ns.blockers)], lastAttackers: ns.attackers }, attackers:[], blockers:{}, ...(ns.alsoBlocks && { alsoBlocks: {} }), fogActive:false };
for (const w of ["p","o"]) ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => ({ ...c, attacking:false, blocking:null })) } };
return ns;
}

// Illusionary Mask: who fights is about to deal damage or to be dealt some.
for (const c of ns.masks ? everyone(ns).filter(x => x.masked && (ns.attackers.includes(x.iid) || blockedCreatures(ns, x).length)) : []) ns = turnUp(ns, c.iid);

// Each of the two damage steps first asks how damage is divided, if anybody can choose. RESOLVE_CHOICE stores the
// answer and calls resolveCombat again, so this pauses once per question. A pause in the second step remembers that
// the first one is over.
const firstStepOver = Boolean(ns.turnState?.firstStrikeDealt);
const firstChoice = !firstStepOver && getNextDamageChoice(ns, true);
if (firstChoice) return createPendingChoice(ns, firstChoice);

// Only announce the first-strike step if someone in this combat actually has
// first strike -- the pass below is already a correctly-gated no-op otherwise,
// but logging "First strike damage." unconditionally read as a bug report
// (see: Goblin King mountainwalk block investigation, no first-strike
// creatures involved at all).
const anyFirstStrike = !firstStepOver && ns.attackers.some(attId => {
  const att = getBF(ns, attId);
  if (att && hasKw(att, KEYWORDS.FIRST_STRIKE.id, ns)) return true;
  return getEffectiveBlockers(ns, attId).some(bl => hasKw(bl, KEYWORDS.FIRST_STRIKE.id, ns));
});
if (anyFirstStrike) ns = dlog(ns, "First strike damage.", "combat");
// Bricklayer: "prevent all combat damage it would deal and instead its controller removes up to one brick counter from it
// for each point of combat damage prevented this way."
for (const c of ns.attackers.map(iid => getBF(ns, iid)).filter(x => x?.counters?.BRICK && !x.preventCombatDamageDealt && getPow(x, ns) > 0)) {
  const n = Math.min(c.counters.BRICK, getPow(c, ns));
  ns = altered(dlog(addCounters(ns, c.iid, "BRICK", -n), `${c.name} knocks ${n} brick counter(s) out of its wall instead of dealing damage.`, "effect"), c.iid, () => ({ preventCombatDamageDealt: true }));
}

// A9 Damage Prevention/Redirect sub-batch 3: three related static combat-
// damage preventions, checked once per attacker/blocker pairing alongside
// the existing protection checks below. Adapted from Card-Forge/forge,
// GPL-3.0. See THIRD_PARTY_NOTICES.md.
//   - Enchanted Being / Wall of Putrid Flesh: recipient can't be dealt
//     combat damage by a creature with an Aura attached ("enchanted"). Both
//     cards' `preventDamageFromEnchanted` value ('combat' or 'all') gates
//     combat damage identically here; 'all' additionally gates non-combat
//     damage in hurtCreature() (see 2b below).
//   - Wall of Shadows / Wall of Vapor: recipient can't be dealt damage by
//     the specific creature it's blocking (`preventDamageFromBlocked`).
//   - Demonic Torment: source can't deal combat damage while enchanted with
//     it, read from the aura's enchantments[].mod entry (same convention as
//     Brainwash's mod.cantAttackUnlessPay).
//   - Uncle Istvan: creatures can't damage the recipient at all.
//   - Gaseous Form: no combat damage to the creature or by it.
const staticDamagePrevented = (recipient, source) =>
  isGaseous(recipient) || dealsNone(source) || gearOf(ns, recipient.iid).some(g => g.equip?.armored) || // Paxin's Armor
  !!recipient.preventDamageFromCreatures ||
  (!!(recipient.preventDamageFromArtifactCreatures || recipient.preventDamageFromArtifacts) && isArt(source)) || // Argothian Pixies and Treefolk
  (!!recipient.preventDamageFromEnchanted && (source.enchantments?.length > 0)) ||
  (!!recipient.preventDamageFromBlocked && recipient.blocking === source.iid) ||
  (!!recipient.preventDamageFromWalls && source.subtype?.includes('Wall'));
const fsBlockerShares = blockerShares(ns);

// First-strike pass: only combatants with FIRST_STRIKE deal their damage here.
for (const attId of firstStepOver ? [] : ns.attackers) {
const att = getBF(ns, attId);
// A permanent that stopped being a creature (e.g. an animated land reverting
// mid-combat when its animating enchantment left) can't deal or receive combat
// damage. See docs/SYSTEMS.md S18.9.
if (!att || !isCre(att)) continue;
const ap = getPow(att, ns);
const actrl = att.controller;
const defW = isTraitor(ns, attId) ? actrl : foeOf(actrl);
const hasLifelink = hasKw(att, KEYWORDS.LIFELINK.id, ns) || (ns.castleMod?.name === "Death's Embrace" && actrl === "o");
const blockers = orderBlockersForDamage(ns, getEffectiveBlockers(ns, attId));
const tramples = hasKw(att, KEYWORDS.TRAMPLE.id, ns);
const attFS = hasKw(att, KEYWORDS.FIRST_STRIKE.id, ns);

if (!isBlocked(ns, attId)) {
  if (!dealsNone(att) && attFS) {
    ns = hurt(ns, defW, ap, att.name, { sourceIid: att.iid, sourceType: 'creature', combat: true, unblocked: true });
    if (hasLifelink) ns = hurt(ns, actrl, -(ap + boostOf(ns, att.iid)), att.name, { sourceIid: att.iid, sourceType: 'creature', combat: true });
    // Merchant Ship: "Whenever this creature attacks and isn't blocked, you gain 2 life."
    // Adapted from Card-Forge/forge (m/merchant_ship.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    if (att.unblockedAttackGainLife) ns = triggerDamage(ns, att, actrl, actrl, -att.unblockedAttackGainLife);
  }
} else {
  let rem = ap;
  const shares = divideDamage(ns, att, blockers);
  for (const bl of blockers) {
    const bpForAtt = fsBlockerShares[bl.iid]?.[attId] ?? 0;
    const dbl = shares[bl.iid] ?? 0;
    const blFS = hasKw(bl, KEYWORDS.FIRST_STRIKE.id, ns);

    // S17.6.3: protection enforced inline, no trigger queue
    const blockerProtectsFromAtt = isProtectedFromSource(bl, att, ns);
    const attackerProtectsFromBl = isProtectedFromSource(att, bl, ns);

    let toAtt = 0;
    let toBl = 0;
    if (!attackerProtectsFromBl && !staticDamagePrevented(att, bl) && blFS) {
      ({ state: ns, dealt: toAtt } = strike(ns, bl, att, bpForAtt));
    }
    if (!blockerProtectsFromAtt && !staticDamagePrevented(bl, att) && attFS) {
      ({ state: ns, dealt: toBl } = strike(ns, att, bl, dbl));
    }
    // Damage that something prevents was still assigned, so it can't trample over.
    if (attFS) rem = Math.max(0, rem - dbl);
    if (hasLifelink && toBl > 0) ns = hurt(ns, actrl, -toBl, att.name, { sourceIid: att.iid, sourceType: 'creature', combat: true });
    ns = spiritLinkGain(ns, att.iid, toBl);
    ns = spiritLinkGain(ns, bl.iid, toAtt);
    if (hasKw(att, KEYWORDS.DEATHTOUCH.id, ns) && ns.ruleset.deathtouch && toBl > 0) ns = { ...ns, [defW]: { ...ns[defW], bf: ns[defW].bf.map(c => c.iid === bl.iid ? { ...c, damage: Math.max(c.toughness, c.damage+1) } : c) } };
  }
  if (tramples && rem > 0 && !dealsNone(att) && attFS) ns = hurt(ns, defW, rem, `${att.name} (trample)`, { sourceIid: att.iid, sourceType: 'creature', combat: true, unblocked: false });
}

}

// State-based actions between first-strike and regular damage passes.
ns = checkDeath(ns);
if (!firstStepOver) ns = { ...ns, turnState: { ...ns.turnState, combatDamageShares: {} } };

// Whoever died to first strike takes no part in the second division (CR 510.4).
const secondChoice = getNextDamageChoice(ns, false);
if (secondChoice) return createPendingChoice({ ...ns, turnState: { ...ns.turnState, firstStrikeDealt: true } }, secondChoice);

// Regular damage pass: combatants without FIRST_STRIKE deal their damage here.
ns = dlog(ns, "Combat damage resolving.", "combat");
const regBlockerShares = blockerShares(ns);

for (const attId of ns.attackers) {
const att = getBF(ns, attId);
// A permanent that stopped being a creature (e.g. an animated land reverting
// mid-combat when its animating enchantment left) can't deal or receive combat
// damage. See docs/SYSTEMS.md S18.9.
if (!att || !isCre(att)) continue;
const ap = getPow(att, ns);
const actrl = att.controller;
const defW = isTraitor(ns, attId) ? actrl : foeOf(actrl);
const hasLifelink = hasKw(att, KEYWORDS.LIFELINK.id, ns) || (ns.castleMod?.name === "Death's Embrace" && actrl === "o");
const blockers = orderBlockersForDamage(ns, getEffectiveBlockers(ns, attId));
const tramples = hasKw(att, KEYWORDS.TRAMPLE.id, ns);
const attFS = hasKw(att, KEYWORDS.FIRST_STRIKE.id, ns);

if (!isBlocked(ns, attId)) {
  if (!dealsNone(att) && !attFS) {
    ns = hurt(ns, defW, ap, att.name, { sourceIid: att.iid, sourceType: 'creature', combat: true, unblocked: true });
    if (hasLifelink) ns = hurt(ns, actrl, -(ap + boostOf(ns, att.iid)), att.name, { sourceIid: att.iid, sourceType: 'creature', combat: true });
    // Merchant Ship: "Whenever this creature attacks and isn't blocked, you gain 2 life."
    // Adapted from Card-Forge/forge (m/merchant_ship.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    if (att.unblockedAttackGainLife) ns = triggerDamage(ns, att, actrl, actrl, -att.unblockedAttackGainLife);
  }
} else {
  let rem = ap;
  const shares = divideDamage(ns, att, blockers);
  for (const bl of blockers) {
    const bpForAtt = regBlockerShares[bl.iid]?.[attId] ?? 0;
    const dbl = shares[bl.iid] ?? 0;
    const blFS = hasKw(bl, KEYWORDS.FIRST_STRIKE.id, ns);

    // S17.6.3: protection enforced inline, no trigger queue
    const blockerProtectsFromAtt = isProtectedFromSource(bl, att, ns);
    const attackerProtectsFromBl = isProtectedFromSource(att, bl, ns);

    let toAtt = 0;
    let toBl = 0;
    if (!attackerProtectsFromBl && !staticDamagePrevented(att, bl) && !blFS) {
      ({ state: ns, dealt: toAtt } = strike(ns, bl, att, bpForAtt));
    }
    if (!blockerProtectsFromAtt && !staticDamagePrevented(bl, att) && !attFS) {
      ({ state: ns, dealt: toBl } = strike(ns, att, bl, dbl));
    }
    if (!attFS) rem = Math.max(0, rem - dbl);
    if (hasLifelink && toBl > 0) ns = hurt(ns, actrl, -toBl, att.name, { sourceIid: att.iid, sourceType: 'creature', combat: true });
    ns = spiritLinkGain(ns, att.iid, toBl);
    ns = spiritLinkGain(ns, bl.iid, toAtt);
    if (hasKw(att, KEYWORDS.DEATHTOUCH.id, ns) && ns.ruleset.deathtouch && toBl > 0) ns = { ...ns, [defW]: { ...ns[defW], bf: ns[defW].bf.map(c => c.iid === bl.iid ? { ...c, damage: Math.max(c.toughness, c.damage+1) } : c) } };
  }
  if (tramples && rem > 0 && !dealsNone(att) && !attFS) ns = hurt(ns, defW, rem, `${att.name} (trample)`, { sourceIid: att.iid, sourceType: 'creature', combat: true, unblocked: false });
}

}

ns = checkDeath(ns);
// The end of combat still has to know who fought (Clockwork Beast) and who attacked (Desert).
ns = { ...ns, turnState: { ...ns.turnState, lastBlocks: currentFights(ns), combatDamageShares: {}, firstStrikeDealt: false, foughtIids: [...(ns.turnState.foughtIids ?? []), ...ns.attackers, ...Object.keys(ns.blockers)], lastAttackers: ns.attackers }, attackers:[], blockers:{}, ...(ns.alsoBlocks && { alsoBlocks: {} }) };
for (const w of ["p","o"]) ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => ({ ...c, attacking:false, blocking:null })) } };
return ns;
}

// Runs once combat damage has actually resolved (resolveCombat returned with
// no pendingChoice) -- shared by advPhase's normal COMBAT_DAMAGE transition
// and by RESOLVE_CHOICE, which re-invokes resolveCombat after storing a
// answer about dividing damage and must run these same post-steps once no
// further choice is pending.
function finishCombatDamagePostSteps(ns) {
  // ON_DAMAGE_DEALT triggers (El-Hajjaj, "whenever this creature deals damage,
  // you gain that much life") are queued by emitEvent() calls inside
  // resolveCombat() but were never actually processed anywhere -- this is the
  // first card needing that queue drained. Safe to add unconditionally: no
  // pre-existing triggeredAbilities entry keys off ON_DAMAGE_DEALT (Sengir
  // Vampire's counter uses a separate hardcoded ON_CREATURE_DIES path).
  ns = processTriggerQueue(ns);
  for (const iid of ns.turnState.mustAttackEligible ?? []) {
    if (!ns.turnState.attackedThisCombat.includes(iid)) {
      const who = ['p','o'].find(w => ns[w].bf.some(c => c.iid === iid));
      if (who) {
        const c = ns[who].bf.find(x => x.iid === iid);
        ns = destroyPermanent(ns, c, null, `${c.name} destroyed for failing to attack.`);
      }
    }
  }
  // Check win conditions after combat damage resolves.
  const combatWin = checkWinConditions(ns);
  if (combatWin && !ns.over) ns = { ...ns, over: { winner: combatWin.winner, reason: combatWin.reason } };
  return ns;
}

// Is there a permanent that is something else for a while? See becomeCreature.
const changesType = state => [...state.p.bf, ...state.o.bf].some(c => c.eotBuffs?.some(b => b.layerDef?.layer === 4 || b.layerDef?.layer === 5 || b.layerDef?.addAbility));

const tappedVaultOf = (state, who) => state[who].bf.find(x => x.id === "time_vault" && x.tapped);

// Old Man of the Sea has a reason to stay tapped only while he holds a creature.
const holdsNobody = (state, c) => ["oldManSteal", "stealLegend", "preach"].includes(c.activated?.effect)
  && ![...state.p.bf, ...state.o.bf].some(x => x.controlGrant?.grantorIid === c.iid);

/** Does this Weakstone or Lucky Number keep the creature from untapping? "unless they have power and/or toughness equal to X" */
const sleepsBy = (state, src, c) => isCre(c) && (src.sleepers === "all" || (getPow(c, state) !== (src.chosenNumber ?? 0) && getTou(c, state) !== (src.chosenNumber ?? 0)));
/** Is this creature in the grip of a Python, or the Python that holds it? SIMPLIFICATION: each Python has its own prey. */
const isPrey = (state, c) => (Boolean(c.preyOf && c.counters?.STRANGLE) && Boolean(getBF(state, c.preyOf)) && !getBF(state, c.preyOf).abilitiesLost)
  || (Boolean(c.strangles) && !c.abilitiesLost && everyone(state).some(x => x.preyOf === c.iid && x.counters?.STRANGLE));

/** This player's maximum hand size. */
export function maxHandSize(state, who) {
  // Library of Leng: "You have no maximum hand size." See docs/MECHANICS_INDEX.md.
  if (state[who].bf.some(c => c.id === 'library_of_leng' || (c.noMaxHandSize && !c.abilitiesLost))) return Infinity;
  // Cursed Rack: "The chosen player's maximum hand size is four."
  const racked = state[foeOf(who)].bf.some(c => c.id === 'cursed_rack');
  // Solar Flare: "Each player's maximum hand size is increased by three."
  return Math.max(0, (racked ? 4 : state.ruleset.maxHandSize) + everyone(state).reduce((sum, c) => sum + (c.abilitiesLost ? 0 : c.moreHandSize ?? 0), 0));
}

// The draw of the draw step, or Island Sanctuary's protection instead of it.
// Graveyard Waltz asks before it. `waltz` is true if they draw after all, and null if they exiled a card instead.
function drawForTurn(state, who, skip, waltz) {
  const source = waltz === undefined && !skip && !state.turnState.waltzed && everyone(state).find(c => c.id === "graveyard_waltz" && !c.abilitiesLost);
  if (source && state[who].gy.some(c => isInst(c) || isSort(c))) return askLater(state, 'waltz', { source, who });
  let ns = waltz === null ? { ...state, turnState: { ...state.turnState, waltzed: true } } : skip
    ? dlog({ ...state, [who]: { ...state[who], islandSanctuaryProtected: true } }, `${who} skips their draw (Island Sanctuary) -- protected until their next turn.`, "effect")
    : drawD(state, who);
  // Howling Mine: "At the beginning of each player's draw step, if this artifact is untapped, that player draws an additional card."
  for (const mine of [...ns.p.bf, ...ns.o.bf].filter(c => c.drawStep === "howlingMine" && !c.tapped && !c.abilitiesLost)) {
    ns = drawD(dlog(ns, `${mine.name}: ${who} draws an additional card.`, "draw"), who);
  }
  ns = offerSylvan(ns, who, state[who].hand.map(c => c.iid), ns[who].bf.filter(c => c.drawStep === "sylvanLibrary").length);
  // SBE: check deck-out
  const drawWin = checkWinConditions(ns);
  return drawWin && !ns.over ? { ...ns, over: { winner: drawWin.winner, reason: drawWin.reason } } : ns;
}

// Sylvan Library: "At the beginning of your draw step, you may draw two additional cards. If you do, choose two cards
// in your hand drawn this turn. For each of those cards, pay 4 life or put the card on top of your library."
// `before` is the hand before this draw step, so cards drawn earlier in the turn don't count (SIMPLIFICATION).
// `left` libraries are still to come. The AI always draws, and never pays.
function offerSylvan(state, who, before, left) {
  if (!left || state.over) return state;
  if (state.pendingChoice) return askLater(state, 'sylvan', { who, before, left }); // Chains of Mephistopheles is asking.
  if (who === "o") return performDraws(state, who, 2, [{ id: "sylvanReturn", before, left: left - 1, toReturn: 2 }]);
  return createPendingChoice(state, {
    kind: 'sylvanDraw', controller: who, before, left: left - 1, sourceCardId: state[who].bf.find(c => c.drawStep === "sylvanLibrary")?.iid,
    prompt: 'Sylvan Library: draw two more cards?',
    options: [{ id: 'DRAW', label: 'Draw two. Then put two back, or pay 4 life for each' }, { id: 'NO', label: 'No' }],
  });
}

function sylvanReturn(state, who, { before, left, toReturn }) {
  const drawn = state[who].hand.filter(c => !before.includes(c.iid));
  if (!toReturn || !drawn.length || state.over) return offerSylvan(state, who, before, left);
  if (who === "o") {
    // It keeps a land while it is short of them, and otherwise the biggest spell that it can cast soon.
    const lands = state.o.bf.filter(isLand).length;
    const worth = c => (isLand(c) ? (lands < 4 ? 20 : 0) : c.cmc <= lands + 1 ? 5 + c.cmc : 1);
    const back = [...drawn].sort((a, b) => worth(a) - worth(b))[0];
    return sylvanReturn(putOnLibrary(state, who, back), who, { before, left, toReturn: toReturn - 1 });
  }
  return createPendingChoice(state, {
    kind: 'sylvanReturn', controller: who, before, left, toReturn,
    prompt: `Sylvan Library: put a card back (${toReturn} to go)`,
    options: [
      ...drawn.map(c => ({ id: c.iid, label: c.name })),
      ...(state[who].life >= 4 ? [{ id: 'PAY', label: 'Pay 4 life instead' }] : []),
    ],
  });
}

function putOnLibrary(state, who, card) {
  const ns = { ...state, [who]: { ...state[who], hand: state[who].hand.filter(c => c.iid !== card.iid), lib: [card, ...state[who].lib] } };
  return dlog(ns, `${who} puts a card on top of their library.`, "effect");
}

function recolorAtRandom(state, iid) {
  const card = getBF(state, iid);
  if (!card) return state;
  const [color] = randomColor();
  const w = card.controller;
  const ns = recomputeTypeEffects({ ...state, [w]: { ...state[w], bf: state[w].bf.map(c => c.iid === iid ? { ...c, color } : c) } });
  return dlog(ns, `${card.name} becomes ${COLOR_WORDS[color]}.`, "effect");
}

const weakestOf = (s, creatures) => creatures.reduce((a, b) => (getPow(b, s) + getTou(b, s) < getPow(a, s) + getTou(a, s) ? b : a));

// Lord of the Pit: what its controller, whose upkeep it is, can sacrifice to it.
export const pitVictims = (s, lordIid) => s[s.active].bf.filter(c => isCre(c) && c.iid !== lordIid);

function pitDevours(state, creature) {
  const w = state.active;
  const ns = { ...state, turnState: { ...state.turnState, sacrificedIids: [...(state.turnState.sacrificedIids || []), creature.iid] } };
  return dlog(zMove(ns, creature.iid, w, w, "gy"), `Lord of the Pit devours ${creature.name}.`, "death");
}

// Erhnam Djinn: "target non-Wall creature an opponent controls gains forestwalk until your next upkeep."
export const erhnamTargets = (s, djinn) => s[s.active === "p" ? "o" : "p"].bf
  .filter(c => isCre(c) && !c.subtype?.includes("Wall") && !isProtectedFromSource(c, djinn, s));

function grantForestwalk(state, creature, who) {
  const w = creature.controller;
  const ns = { ...state, [w]: { ...state[w], bf: state[w].bf.map(c => c.iid === creature.iid
    ? { ...c, eotBuffs: [...(c.eotBuffs || []), { keywords: [KEYWORDS.FORESTWALK.id], until: who }] } : c) } };
  return dlog(ns, `Erhnam Djinn grants forestwalk to ${creature.name}.`, "effect");
}

function skipDrawToFast(state, who) {
  return dlog(hurt(state, who, -2, "Fasting"), `${who} skips their draw (Fasting) -- gains 2 life.`, "effect");
}

// The Abyss: the nonartifact creatures of the player whose upkeep it is that it can target.
export const abyssTargets = (s, abyss) => s[s.active].bf.filter(c => isCre(c) && !isArt(c) && !isProtectedFromSource(c, abyss, s));

function abyssDestroys(state, creature) {
  if (hasKw(creature, KEYWORDS.INDESTRUCTIBLE.id, state)) return dlog(state, `${creature.name} is indestructible.`, "effect");
  const w = creature.controller;
  return dlog(zMove(noteDestroyed(state, creature, everyone(state).find(c => c.name === "The Abyss")), creature.iid, w, w, "gy"), `The Abyss destroys ${creature.name} (can't be regenerated).`, "death");
}

// Power Struggle: the player whose upkeep it is gives a random artifact, creature or
// land for a random permanent of the opponent's that shares one of those types with it.
const EXCHANGED_KINDS = [isArt, isCre, isLand];
const exchangeable = (state, who, source) => state[who].bf.filter(c => EXCHANGED_KINDS.some(is => is(c)) && !isProtectedFromSource(c, source, state));
function exchangeAtRandom(state, source) {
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
function flipForAttackers(state) {
  let ns = state;
  for (const iid of state.attackers) {
    const c = getBF(ns, iid);
    if (!c?.flipsToAttack) continue;
    if (flipCoin()) { ns = dlog(ns, `${c.name} wins the flip and attacks.`, "effect"); continue; }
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
const forcedBlocks = state => (state.phase !== PHASE.COMBAT_BLOCKERS ? state
  : state[foeOf(state.active)].bf.filter(c => c.mustBlock && isCre(c) && !blocksOf(state, c.iid).length).reduce((s, c) => {
    const [foe] = s.attackers.map(iid => getBF(s, iid)).filter(at => at && canBlockDuel(c, at, s[c.controller].bf, s)).sort((a, b) => getPow(a, s) - getPow(b, s));
    return foe ? reduceAction(dlog(s, `${c.name} has to block ${foe.name}.`, "combat"), { type: "DECLARE_BLOCKER", blId: c.iid, attId: foe.iid }) : s;
  }, state));
/**
 * Lemming: "If you declare attackers, Lemming attacks if able. If you declare blockers, Lemming blocks if able."
 * An ordinary declaration judges whether it is able to, and it never has to pay for it. It blocks the weakest attacker that it can.
 */
function lemmingsJoin(state) {
  const attacks = state.phase === PHASE.COMBAT_ATTACKERS && state.attackers.length > 0;
  const fighters = state.phase === PHASE.COMBAT_BLOCKERS ? Object.keys(state.blockers ?? {}).map(iid => getBF(state, iid)?.controller) : [];
  let ns = state;
  for (const c of everyone(state).filter(x => x.joinsFights && !x.tapped && !x.abilitiesLost)) {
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
  const vault = comingUp === "p" && tappedVaultOf(s, "p");
  if (vault) {
    return createPendingChoice(s, {
      kind: 'timeVaultSkip', controller: 'p', sourceCardId: vault.iid,
      prompt: 'Time Vault: skip your turn to untap it?',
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
  ns = emitEvent(ns, { type: 'ON_ATTACKS_DECLARED', payload: { attackerIids: [...s.attackers], attackingPlayer: s.active, activePlayer: s.active } });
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
    .filter(c => c.keywords?.includes(KEYWORDS.MUST_ATTACK.id) && !c.tapped && !c.summoningSick && !attackBan(ns, c))
    .map(c => c.iid);
  ns = { ...ns, turnState: { ...ns.turnState, mustAttackEligible: eligibleIids } };
  ns[activeWho].bf.forEach(c => {
    const mustAttack = c.keywords?.includes(KEYWORDS.MUST_ATTACK.id);
    if (mustAttack && !c.tapped && !c.summoningSick && !ns.attackers.includes(c.iid) && !attackBan(ns, c)) {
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
      && (!hasKw(c, KEYWORDS.DEFENDER.id, ns) || c.canAttackDespiteDefender) && !attackBan(ns, c) ? { ...c, mustAttack: true } : c)) } };
  }
  // The victims of Nettling Imp and Siren's Call attack if they are able to, which an ordinary declaration
  // judges. Nobody has to pay a cost for it.
  for (const c of ns[activeWho].bf) {
    if (!c.mustAttack || ns.attackers.includes(c.iid) || c.attackCostSacLands || c.attackPrice || c.enchantments?.some(e => e.mod?.cantAttackUnlessPay)) continue;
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
  for (const [blId, attId] of allBlocks(s)) {
    const bl = getBF(ns, blId);
    const att = getBF(ns, attId);
    if (bl?.onBlock === 'grow') {
      ns = trigger(ns, { card: bl, controller: bl.controller, run: 'grow' }, { iid: blId, buff: { power: 2, toughness: 2 }, message: `${bl.name} gets +2/+2 until end of turn.` });
    } else if (bl?.onBlock === 'banBlockedAttacker' && att) {
      ns = trigger(ns, { card: bl, controller: bl.controller, run: 'banAttack' }, { iid: attId, name: bl.name });
    }
  }
  ns = whenBlocksAreFinal(ns);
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
  for (const w of ['p', 'o']) {
    for (const c of [...ns[w].bf].filter(x => x.returnToHandNextEnd)) {
      ns = trigger(ns, { card: c, controller: w, run: 'returnToHand', text: "It returns to its owner's hand at the beginning of the end step." }, { iid: c.iid });
    }
    for (const c of ns[w].bf.filter(x => x.standsInFor)) {
      ns = trigger(ns, { card: c, controller: w, run: 'standDown', text: "It is sacrificed at the beginning of the end step, and the creature it stands in for returns." }, { iid: c.iid });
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
  turnState: { ...ns.turnState, noEvasion: undefined, traitors: undefined, stayBlocked: undefined, waltzed: undefined, lifeDoubled: undefined, sorceries: undefined, martyrs: undefined, drewInDrawStep: undefined, creatureHits: undefined, shrieks: undefined, killers: undefined, fights: undefined, lastBlocks: undefined, glyphsOfLife: undefined, glyphsOfDoom: undefined, authority: undefined, didSomething: undefined, noAttacks: undefined, tabernacleSettled: undefined, damageTakers: undefined, instantsCast: undefined, rods: undefined, manaExplosions: undefined, tappedBasics: undefined, lastAttackers: [], sengirDamagedIids: [], powerSurgeUntappedCount: 0, attackedThisCombat: [], mustAttackEligible: [], venomTargets: [], combatDamageShares: {}, bandOf: {} } };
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
const meekstoneOut = allBF_s.some(x => x.id === "meekstone");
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
if (c.counters?.GLYPH > 0 || (c.attackedLastTurn && c.enchantments?.some(e => e.mod?.tangled))) return base;
if (c.doesNotUntapNormally || (c.counters?.SLEEP || 0) > 0 || c.enchantments?.some(e => e.name === "Cocoon" && (e.counters?.PUPA || 0) > 0)) return base;
if (c.holdsIids?.some(iid => getBF(ns, iid)?.controller === c.controller) && !c.abilitiesLost) return base; // Thief of Baghdad
if (isCre(c)) {
// Barl's Cage: skip this creature's untap once, then clear the flag.
if (c.skipNextUntap) return { ...base, skipNextUntap: false };
// Telekinesis: doesn't untap during its controller's next two untap steps.
if (c.untapStepsSkipRemaining > 0) return { ...base, untapStepsSkipRemaining: c.untapStepsSkipRemaining - 1 };
if (meekstoneOut && getPow(c, ns) >= 3) return base;
if (magneticMountainOut && hasColor(c, "U")) return base;
if (arenaOut && isLegendary(c)) return base;
// Paralyze: doesn't untap here, only when its controller pays {4} in the upkeep (auraUpkeep)
if (c.paralyzed || c.counters?.PARALYSIS > 0 || c.enchantments?.some(e => e.mod?.paralyzed)) return base;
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
const untapLimits = [winterOrbOut && ["Winter Orb", isLand], smokeOut && ["Smoke", isCre], dampingFieldOut && ["Damping Field", isArt]].filter(Boolean);
const wasTapped = new Set(tappedBefore);
for (const [cardName, limited] of untapLimits) {
  const w = ns.active;
  const freed = ns[w].bf.filter(c => limited(c) && !c.tapped && wasTapped.has(c.iid));
  if (freed.length < 2) continue;
  const looksOf = c => [c.name, c.enchantments?.length ? c.iid : '', isCre(c) ? c.iid : ''].join();
  const choices = freed.filter((c, i) => freed.findIndex(x => looksOf(x) === looksOf(c)) === i);
  const worth = c => (isCre(c) ? getPow(c, ns) + getTou(c, ns) : c.cmc ?? 0);
  const asks = w === "p" && choices.length > 1;
  const best = asks ? null : choices.reduce((a, b) => (worth(b) > worth(a) ? b : a)).iid;
  const stays = new Set(freed.map(c => c.iid).filter(iid => iid !== best));
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => (wasTapped.has(c.iid) ? { ...c, tapped: c.tapped || stays.has(c.iid) } : c)) } };
  if (asks) ns = queueUpkeepChoice(ns, { cardName, handlerKey: "untapOne", iids: choices.map(c => c.iid) });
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

// The upkeep abilities of one permanent, in three parts: what Energy Flux gives it (here), what its
// auras do (auraUpkeep) and its own (ownUpkeep). See upkeepAbilities.
// The Tabernacle at Pendrell Vale: "All creatures have 'At the beginning of your upkeep, destroy this creature unless
// you pay {1}.'" Two of them ask for {2} at once.
function tabernacleUpkeep(ns, w, c) {
  const count = everyone(ns).filter(x => x.id === "the_tabernacle_at_pendrell_vale" && !x.landTypeOverride).length;
  if (w !== ns.active || !isCre(c) || !count) return ns;
  if (w === "p") return queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "tabernacleUpkeep", iid: c.iid, upkeepCost: String(count) });
  // The AI keeps its best creatures: this one has to go if the mana only reaches for stronger ones that are still to come.
  const settled = [...(ns.turnState.tabernacleSettled ?? []), c.iid];
  const worth = x => getPow(x, ns) + getTou(x, ns) + (x.isToken ? 0 : 1);
  const better = ns.o.bf.filter(x => isCre(x) && !settled.includes(x.iid) && worth(x) > worth(c)).length;
  const lands = ns.o.bf.filter(x => isLand(x) && !x.tapped && !makesNoMana(x)).length;
  const paid = lands >= (better + 1) * count ? aiPaysUpkeep(ns, String(count)) : null;
  const after = paid ? dlog(paid, `${c.name}: opponent pays {${count}} (The Tabernacle at Pendrell Vale).`, "mana")
    : destroyPermanent(ns, c, null, `${c.name} is destroyed (The Tabernacle at Pendrell Vale).`);
  return { ...after, turnState: { ...after.turnState, tabernacleSettled: settled } };
}

function fluxUpkeep(ns, w, c) {
// Energy Flux: "All artifacts have 'At the beginning of your upkeep, sacrifice
// this artifact unless you pay {2}.'" Global grant to every artifact regardless
// of its own card.upkeep field -- checked here rather than via the switch below.
// Adapted from Card-Forge/forge (e/energy_flux.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (w === ns.active && isArt(c) && [...ns.p.bf, ...ns.o.bf].some(x => x.name === "Energy Flux")) {
  if (w === "o") {
    // The AI lets go of a Mox or another artifact that costs less than its keep.
    const paid = c.cmc >= 2 ? aiPaysUpkeep(ns, "2") : null;
    if (paid) {
      ns = dlog(paid, `${c.name}: opponent pays {2} (Energy Flux).`, "mana");
    } else {
      ns = zMove(ns, c.iid, w, w, "gy");
      ns = dlog(ns, `${c.name} sacrificed (Energy Flux).`, "death");
    }
  } else {
    ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "energyFluxUpkeep", iid: c.iid });
  }
}
return ns;
}

function auraUpkeep(ns, w, c) {
// Farmstead: "Enchanted land has 'At the beginning of your upkeep, you may pay
// {W}{W}. If you do, you gain 1 life.'" Checked via the attached aura's name
// rather than the land's own card.upkeep field.
// Adapted from Card-Forge/forge (f/farmstead.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
const farmsteadAura = c.enchantments?.find(e => e.name === "Farmstead");
if (w === ns.active && isLand(c) && farmsteadAura) {
  if (w === "o") {
    const paid = aiPaysUpkeep(ns, "WW", { spare: 2 });
    if (paid) {
      ns = hurt(paid, "o", -1, "Farmstead", { sourceIid: farmsteadAura.iid, sourceType: 'enchantment' });
    }
  } else {
    ns = queueUpkeepChoice(ns, { cardName: "Farmstead", handlerKey: "farmsteadUpkeep", iid: c.iid });
  }
}
// Feedback/Wanderlust/Warp Artifact: "Enchant [enchantment/creature/artifact].
// At the beginning of the upkeep of enchanted permanent's controller, this
// Aura deals 1 damage to that player." Same "checked via attached aura name"
// idiom as Farmstead above -- these enchant enchantments/creatures/artifacts
// rather than lands, and deal a fixed (non-optional) 1 damage, so no upkeep
// choice is needed.
// Cursed Land joins this same array (Legends, A9 batch) -- identical "1 fixed
// damage to enchanted permanent's controller" shape, enchanting a land.
// Adapted from Card-Forge/forge (f/feedback.txt, w/wanderlust.txt,
// w/warp_artifact.txt, c/cursed_land.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (w === ns.active) {
  const curses = (c.enchantments ?? []).filter(e => ["Feedback", "Wanderlust", "Warp Artifact", "Cursed Land"].includes(e.name));
  for (const curseAura of curses) ns = hurt(ns, w, 1, curseAura.name, { sourceIid: curseAura.iid, sourceType: 'enchantment' });
}
// Illusion: "Enchanted creature has 'Cumulative upkeep - pay {1} or 1 life.'"
for (const aura of w === ns.active ? (c.enchantments ?? []).filter(e => e.mod?.toll) : []) {
  if (getBF(ns, c.iid)) ns = askLater(addCounters(ns, c.iid, "AGE", 1), 'toll', { source: auraCard(aura), iid: c.iid });
}
// Unstable Mutation: "At the beginning of the upkeep of enchanted creature's
// controller, put a -1/-1 counter on that creature."
const mutations = w === ns.active ? (c.enchantments ?? []).filter(e => e.name === "Unstable Mutation").length : 0;
if (mutations) ns = checkDeath(dlog(addCounters(ns, c.iid, "M1M1", mutations), `${c.name} gets a -1/-1 counter (Unstable Mutation).`, "effect"));
// Paralyze: "At the beginning of the upkeep of enchanted creature's controller,
// that player may pay {4}. If the player does, untap the creature." The AI pays
// from its lands if two of them stay untapped, as for payToUntapSelf in ownUpkeep.
if (w === ns.active && c.tapped && c.enchantments?.some(e => e.mod?.paralyzed)) {
  if (w === "p") {
    ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "payToUntapSelf", iid: c.iid, untapCost: "4" });
  } else {
    const paid = aiPaysUpkeep(ns, "4", { spare: 2, landsOnly: true });
    if (paid) {
      ns = { ...paid, o: { ...paid.o, bf: paid.o.bf.map(x => x.iid === c.iid ? { ...x, tapped: false } : x) } };
      ns = dlog(ns, `${c.name}: opponent pays {4} to untap (Paralyze).`, "mana");
    }
  }
}
// Power Leak: "that player may pay any amount of mana. This Aura deals 2
// damage to that player. Prevent X of that damage, where X is the amount
// paid this way." SIMPLIFICATION: the AI pays only what leaves it two lands;
// human is queued via pendingUpkeepChoice first (mana burns at this very
// transition, so the actual numberChoice -- and its affordability-based
// option list -- can only be built once the player has had a chance to add
// mana in response; see powerLeakPrompt in UPKEEP_CHOICE_HANDLERS).
// Adapted from Card-Forge/forge (p/power_leak.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
const powerLeakAura = c.enchantments?.find(e => e.name === "Power Leak");
if (w === ns.active && powerLeakAura) {
  if (w === "o") {
    const x = [2, 1].find(n => aiPaysUpkeep(ns, String(n), { spare: 2 })) ?? 0;
    if (x) ns = dlog(aiPaysUpkeep(ns, String(x), { spare: 2 }), `Power Leak: opponent pays {${x}}.`, "mana");
    if (x < 2) ns = hurt(ns, "o", 2 - x, "Power Leak", { sourceIid: powerLeakAura.iid, sourceType: 'enchantment' });
  } else {
    ns = queueUpkeepChoice(ns, { cardName: "Power Leak", handlerKey: "powerLeakPrompt", iid: c.iid });
  }
}
// Erosion: "Enchant land. At the beginning of the upkeep of enchanted land's
// controller, destroy that land unless that player pays {1} or 1 life."
// Adapted from Card-Forge/forge (e/erosion.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
const erosionAura = c.enchantments?.find(e => e.name === "Erosion");
if (w === ns.active && isLand(c) && erosionAura) {
  if (w === "o") {
    // Mana it can spare, then life, and its last mana only when life won't do.
    const paid = aiPaysUpkeep(ns, "1", { spare: ns.o.life > 1 ? 2 : 0 });
    if (paid) {
      ns = dlog(paid, "Erosion: opponent pays {1}.", "mana");
    } else if (ns.o.life > 1) {
      ns = hurt(ns, "o", 1, "Erosion", { sourceIid: erosionAura.iid, sourceType: 'enchantment' });
    } else {
      ns = destroyLand(ns, c.iid, "", { message: "Erosion destroys the enchanted land." });
    }
  } else {
    ns = queueUpkeepChoice(ns, { cardName: "Erosion", handlerKey: "erosionUpkeep", iid: c.iid });
  }
}
// Curse Artifact: "Enchant artifact. At the beginning of the upkeep of
// enchanted artifact's controller, Curse Artifact deals 2 damage to that
// player unless they sacrifice that artifact." Same "checked via attached
// aura name" idiom as Farmstead/Power Leak/Erosion above.
// Adapted from Card-Forge/forge (c/curse_artifact.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
const curseArtifactAura = c.enchantments?.find(e => e.name === "Curse Artifact");
if (w === ns.active && isArt(c) && curseArtifactAura) {
  if (w === "o") {
    // AI auto-sacrifices the enchanted artifact -- guaranteed-safe line over
    // a 2-damage cost, same "AI takes the safe line" convention as Erosion's
    // own AI branch above (which prefers paying {1}/1 life over losing the land).
    ns = zMove(ns, c.iid, w, w, "gy");
    ns = dlog(ns, `${c.name} sacrificed (Curse Artifact).`, "death");
  } else {
    ns = queueUpkeepChoice(ns, { cardName: "Curse Artifact", handlerKey: "curseArtifactUpkeep", iid: c.iid });
  }
}
// Takklemaggot: "At the beginning of the upkeep of enchanted creature's
// controller, put a -0/-1 counter on that creature." Same "checked via
// attached aura name" idiom as Farmstead/Power Leak/Erosion/Curse Artifact
// above. computeCharacteristics takes the counters off the toughness.
const takklemaggotAura = c.enchantments?.find(e => e.name === "Takklemaggot");
if (w === ns.active && isCre(c) && takklemaggotAura) {
  ns = addCounters(ns, c.iid, "M0M1", 1);
  ns = dlog(ns, `Takklemaggot puts a -0/-1 counter on ${c.name}.`, "effect");
  ns = checkDeath(ns);
}
// Venarian Gold: "At the beginning of the upkeep of enchanted creature's
// controller, remove a sleep counter from that creature." Counters live on
// the creature itself (see the Venarian Gold ETB block in the
// "enchantCreature" case), so this reads c.counters?.SLEEP directly rather
// than a counter on the aura record -- still gated on the aura's presence
// (same "checked via attached aura name" idiom) for correctness.
const venarianGoldAura = c.enchantments?.find(e => e.name === "Venarian Gold");
if (w === ns.active && venarianGoldAura && (c.counters?.SLEEP || 0) > 0) {
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x => x.iid === c.iid
    ? { ...x, counters: { ...x.counters, SLEEP: x.counters.SLEEP - 1 } }
    : x) } };
  ns = dlog(ns, `Venarian Gold removes a sleep counter from ${c.name}.`, "effect");
}
// Cocoon: "At the beginning of your upkeep, remove a pupa counter from this
// Aura. If you can't, sacrifice it, put a +1/+1 counter on enchanted
// creature, and that creature gains flying." "Your" is Cocoon's own
// controller (matches Kudzu/Living Artifact's "own controller's upkeep"
// shape, not Farmstead/Venarian Gold/Takklemaggot's "enchanted permanent's
// controller" shape) -- since Cocoon can only enchant a creature its own
// controller controls (mod.enchantOwnOnly), the two are always the same
// player in practice, so `w === ns.active` covers both readings identically.
// Counters live on the Aura record itself (see the Cocoon ETB block).
const cocoonAura = c.enchantments?.find(e => e.name === "Cocoon");
if (w === ns.active && cocoonAura) {
  if ((cocoonAura.counters?.PUPA || 0) > 0) {
    ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x => {
      if (x.iid !== c.iid) return x;
      const encs = x.enchantments.map(e => e.iid === cocoonAura.iid ? { ...e, counters: { PUPA: e.counters.PUPA - 1 } } : e);
      return { ...x, enchantments: encs };
    }) } };
    ns = dlog(ns, `Cocoon removes a pupa counter from itself.`, "effect");
  } else {
    // Cocoon is an embedded enchantments[] record, not a top-level
    // battlefield card -- zMove can't find it by iid (it only searches
    // hand/bf/gy/exile/lib arrays), so it's removed from the host's
    // enchantments array and its cardData pushed to graveyard directly, same
    // as the generic aura-falls-off cascade in zMove itself.
    const cocoonOwner = cocoonAura.controller || w;
    ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x => x.iid === c.iid
      ? { ...x, counters: { ...x.counters, P1P1: (x.counters?.P1P1 || 0) + 1 }, keywords: x.keywords.includes(KEYWORDS.FLYING.id) ? x.keywords : [...x.keywords, KEYWORDS.FLYING.id], enchantments: x.enchantments.filter(e => e.iid !== cocoonAura.iid) }
      : x) } };
    ns = withoutAuraCard(ns, cocoonAura.iid);
    ns = { ...ns, [cocoonOwner]: { ...ns[cocoonOwner], gy:[...ns[cocoonOwner].gy, { ...cocoonAura.cardData }] } };
    ns = dlog(ns, `Cocoon is sacrificed -- ${c.name} gets a +1/+1 counter and gains flying.`, "effect");
  }
}
return ns;
}

function ownUpkeep(ns, w, c) {
// Spitting Cobra: "{4}: Untap this creature. Activate this ability only during your upkeep and only once per turn."
if (w === ns.active && c.tapped && c.counters?.PARALYSIS > 0) ns = askLater(ns, 'wake', { source: { ...c, sleepers: undefined }, waiting: [c.iid] });
// Glyph of Delusion: "At the beginning of your upkeep, remove a glyph counter from this creature."
if (w === ns.active && c.counters?.GLYPH > 0) ns = dlog(addCounters(ns, c.iid, "GLYPH", -1), `${c.name} loses a glyph counter.`, "effect");
// Copper Tablet: "At the beginning of each player's upkeep, Copper Tablet
// deals 1 damage to that player." Not gated by controller the way
// blackVise/rackUpkeep are (which fire only on a specific OTHER player's
// upkeep) -- this fires on whoever's upkeep is currently active regardless
// of who controls the permanent, so no `w === ns.active` guard on the
// permanent's controller is used; the target is always ns.active, not w.
// Adapted from Card-Forge/forge (c/copper_tablet.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (c.name === "Copper Tablet") {
  ns = hurt(ns, ns.active, 1, "Copper Tablet", { sourceIid: c.iid, sourceType: inferSourceType(c) });
}
// Storm World: "At the beginning of each player's upkeep, Storm World deals
// X damage to that player, where X is 4 minus the number of cards in their
// hand." Same "each player's upkeep, target is always ns.active" shape as
// Copper Tablet above.
// Adapted from Card-Forge/forge (s/storm_world.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (c.name === "Storm World") {
  const handSize = ns[ns.active].hand.length;
  const dmg = Math.max(0, 4 - handSize);
  if (dmg > 0) ns = hurt(ns, ns.active, dmg, "Storm World", { sourceIid: c.iid, sourceType: inferSourceType(c) });
}
// Mana Vortex: "At the beginning of each player's upkeep, that player
// sacrifices a land." Same "each player's upkeep" shape as Copper Tablet/
// Storm World above. Distinct in scope from Serendib Djinn's "you control no
// lands" (single-player, sacrificeIfNoLands) check below -- this is a
// mandatory sacrifice that fires every upkeep regardless of land count.
// Adapted from Card-Forge/forge (m/mana_vortex.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (c.name === "Mana Vortex") {
  const mvLands = ns[ns.active].bf.filter(isLand);
  if (mvLands.length) {
    if (ns.active === "o") {
      const mvBasics = mvLands.filter(l => l.subtype?.includes("Basic"));
      const mvChosen = mvBasics[0] || mvLands[0];
      ns = zMove(ns, mvChosen.iid, ns.active, ns.active, "gy");
      ns = dlog(ns, `Mana Vortex: ${ns.active} sacrifices ${mvChosen.name}.`, "effect");
    } else {
      ns = queueUpkeepChoice(ns, { cardName: "Mana Vortex", handlerKey: "manaVortexUpkeep", iid: c.iid });
    }
  }
  // "When there are no lands on the battlefield, sacrifice Mana Vortex" --
  // a GLOBAL check across both players' battlefields combined, distinct from
  // the single-player checks above.
  if (![...ns.p.bf, ...ns.o.bf].some(isLand)) {
    ns = zMove(ns, c.iid, w, w, "gy");
    ns = dlog(ns, "Mana Vortex: no lands remain on the battlefield -- sacrificed.", "effect");
  }
}
// Gabriel Angelfire: "At the beginning of your upkeep, choose flying, first
// strike, trample, or rampage 3. Gabriel Angelfire gains that ability until
// your next upkeep." An eotBuffs entry with `until` (see CLEANUP) lapses as
// that upkeep begins, before this choice is made again.
// AI ('o') auto-picks rampage 3 (no UI needed for the opponent); human ('p')
// gets the upkeep-choice modal via gabrielAngelfireUpkeep below.
if (c.name === "Gabriel Angelfire") {
  if (w === "o") {
    ns = { ...ns, o: { ...ns.o, bf: ns.o.bf.map(x => x.iid === c.iid
      ? { ...x, eotBuffs: [...(x.eotBuffs || []), { keywords: [KEYWORDS.RAMPAGE.id], rampageBonus: 3, until: w }] }
      : x
    ) } };
    ns = dlog(ns, "Gabriel Angelfire gains rampage 3 until its controller's next upkeep.", "effect");
  } else {
    ns = queueUpkeepChoice(ns, { cardName: "Gabriel Angelfire", handlerKey: "gabrielAngelfireUpkeep", iid: c.iid });
  }
}
// The Abyss: "At the beginning of each player's upkeep, destroy target
// nonartifact creature that player controls of their choice. It can't be
// regenerated." Same "each player's upkeep, target is always ns.active"
// shape as Copper Tablet/Storm World/Mana Vortex above -- no `w === ns.active`
// guard on the enchantment's own controller. The player chooses. The AI gives
// up its creature with the least power.
if (c.name === "The Abyss") {
  const doomed = abyssTargets(ns, c);
  if (ns.active === "p" && doomed.length > 1) {
    ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "abyssUpkeep", iid: c.iid });
  } else if (doomed.length) {
    ns = abyssDestroys(ns, doomed.reduce((a, b) => getPow(b, ns) < getPow(a, ns) ? b : a));
  }
}
// Worms of the Earth: "At the beginning of each upkeep, any player may
// sacrifice two lands of their choice or have this enchantment deal 5
// damage to that player. If a player does either, destroy this
// enchantment." SIMPLIFICATION: "any player" narrows to "the player whose
// upkeep it is" -- same "each player's upkeep, target is always ns.active"
// shape as The Abyss/Copper Tablet/Storm World/Mana Vortex above. AI never
// opts in (same "AI never opts in" convention as Magnetic Mountain/Tetravus
// elsewhere in this file) -- declining costs the AI nothing since the land
// lock is symmetric for both players.
if (c.name === "Worms of the Earth" && ns.active === "p") {
  ns = queueUpkeepChoice(ns, { cardName: "Worms of the Earth", handlerKey: "wormsOfTheEarthUpkeep", iid: c.iid });
}
// Psychic Allergy: "At the beginning of each opponent's upkeep, this
// enchantment deals X damage to that player, where X is the number of
// nontoken permanents of the chosen color they control." Same "fires only on
// a specific OTHER player's upkeep" shape as blackVise/rackUpkeep (switch
// case below) -- checked here (not via c.upkeep) since Psychic Allergy also
// carries a *second*, independent upkeep effect on its own controller's
// upkeep (see psychicAllergyUpkeep in the switch below).
if (c.name === "Psychic Allergy" && c.chosenColor) {
  const paOpp = w === "p" ? "o" : "p";
  if (ns.active === paOpp) {
    const paCount = ns[paOpp].bf.filter(x => !x.isToken && hasColor(x, c.chosenColor)).length;
    if (paCount > 0) ns = hurt(ns, paOpp, paCount, "Psychic Allergy", { sourceIid: c.iid, sourceType: inferSourceType(c) });
  }
}
// Dance of Many: "When the token leaves the battlefield, sacrifice Dance of
// Many." The token's own trigger does that at once. This is a second look for
// a token that went some other way than through zMove. Returning
// skips the rest of this card's per-upkeep checks (including the
// sacrificeUnless_UU switch case below) once it's already been sacrificed
// this way, so that case can't also fire a stale double-sacrifice/mana-pay.
if (w === ns.active && c.id === "dance_of_many" && c.linkedTokenIid && !ns[w].bf.some(x => x.iid === c.linkedTokenIid)) {
  ns = zMove(ns, c.iid, w, w, "gy");
  return dlog(ns, "Dance of Many: linked token is gone -- sacrificed.", "effect");
}
// Shapeshifter: "At the beginning of your upkeep, you may choose a number
// between 0 and 7." SIMPLIFICATION: only re-prompts the human player -- the
// AI keeps its current chosenNumber rather than being re-prompted every turn.
// Adapted from Card-Forge/forge (s/shapeshifter.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (w === ns.active && w === 'p' && c.id === "shapeshifter") {
  ns = createPendingChoice(ns, {
    sourceCardId: c.iid,
    controller: w,
    kind: 'numberChoice',
    handlerKey: 'shapeshifterChoose',
    iid: c.iid,
    options: [0, 1, 2, 3, 4, 5, 6, 7].map(n => ({ id: String(n), label: String(n) })),
  });
}
// Magnetic Mountain: "each player may choose any number of tapped blue
// creatures they control and pay {4} for each. If so, untap those creatures."
// SIMPLIFICATION: the AI never opts in (auto-chooses 0, no queued choice);
// the human is queued via pendingUpkeepChoice first -- mana burns at this
// very transition, so affordability (and thus the numberChoice option list)
// can only be computed once the player has had a chance to add mana in
// response; see magneticMountainPrompt in UPKEEP_CHOICE_HANDLERS. Auto-selects
// which eligible creatures untap (same auto-fill convention as the C1
// X-target spells).
// Adapted from Card-Forge/forge (m/magnetic_mountain.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (w === ns.active && w === 'p' && c.id === "magnetic_mountain") {
  const eligible = ns.p.bf.filter(x => isCre(x) && x.tapped && hasColor(x, "U"));
  if (eligible.length > 0) {
    ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "magneticMountainPrompt", iid: c.iid });
  }
}
// Tetravus: "At the beginning of your upkeep, you may remove any number of
// +1/+1 counters from this creature. If you do, create that many 1/1
// colorless Tetravite artifact creature tokens." SIMPLIFICATION: only the
// human player is prompted, same "AI never opts in" convention as
// Shapeshifter/Magnetic Mountain above.
// Adapted from Card-Forge/forge (t/tetravus.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (w === ns.active && w === 'p' && c.id === "tetravus" && (c.counters?.P1P1 || 0) > 0) {
  ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "tetravusRemoveCountersPrompt", iid: c.iid });
}
// Tetravus: "At the beginning of your upkeep, you may exile any number of
// tokens created with this creature. If you do, put that many +1/+1 counters
// on this creature."
// Adapted from Card-Forge/forge (t/tetravus.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
if (w === ns.active && w === 'p' && c.id === "tetravus") {
  const tetraviteCount = ns.p.bf.filter(x => x.isToken && x.tokenId === "tetravite" && x.sourceIid === c.iid).length;
  if (tetraviteCount > 0) {
    ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "tetravusExileTokensPrompt", iid: c.iid });
  }
}
switch (c.abilitiesLost ? undefined : c.upkeep) {
case "selfDamage1": if (w === ns.active) ns = hurt(ns, w, c.upkeepDamage ?? 1, c.name, { sourceIid: c.iid, sourceType: inferSourceType(c) }); break;
// Rasputin Dreamweaver: "At the beginning of your upkeep, if Rasputin
// Dreamweaver started the turn untapped, put a dream counter on it." Read
// live at upkeep time rather than a true start-of-turn snapshot -- Rasputin
// has no {T} in either activated ability, so nothing it can do under its own
// power taps it between UNTAP and UPKEEP, making "started the turn untapped"
// and "is untapped right now" equivalent in every normal line of play.
case "rasputinUpkeep": {
  if (w !== ns.active || c.tapped) break;
  const dream = c.counters?.DREAM || 0;
  if (dream >= 7) break;
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x => x.iid === c.iid ? { ...x, counters: { ...x.counters, DREAM: dream + 1 } } : x) } };
  break;
}
case "forceOfNatureUpkeep": {
if (w !== ns.active) break;
if (w === "o") {
  const paid = aiPaysUpkeep(ns, "GGGG");
  if (paid) {
    ns = dlog(paid, "Force of Nature: opponent paid GGGG upkeep.", "mana");
  } else {
    ns = hurt(ns, "o", 8, "Force of Nature", { sourceIid: c.iid, sourceType: inferSourceType(c) });
    ns = dlog(ns, "Force of Nature: opponent takes 8 damage (could not pay GGGG).", "damage");
  }
} else {
  ns = queueUpkeepChoice(ns, {
    cardName: "Force of Nature",
    handlerKey: "forceOfNatureUpkeep",
    iid: c.iid,
    options: ["PAY_GGGG", "TAKE_DAMAGE"],
  });
}
break;
}
case "lordsUpkeep": {
// The player chooses. The AI gives up its smallest creature.
if (w !== ns.active) break;
const others = pitVictims(ns, c.iid);
if (w === "p" && others.length > 1) ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "lordsUpkeep", iid: c.iid });
else if (others.length) ns = pitDevours(ns, weakestOf(ns, others));
else ns = hurt(ns, w, 7, "Lord of the Pit", { sourceIid: c.iid, sourceType: inferSourceType(c) });
break;
}
// "At the beginning of your upkeep, sacrifice this unless you pay <cost>."
// The cost is the end of the name. Mana has just burned, so the player is
// asked and can tap lands first, like Cosmic Horror below. The AI pays if it can.
// sacrificeUnless_BB adapted from Card-Forge/forge (j/junun_efreet.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "sacrificeUnless_U":     // Phantasmal Forces, Stasis
case "sacrificeUnless_WW":    // Conversion
case "sacrificeUnless_BB":    // Junun Efreet
case "sacrificeUnless_UU":    // Dance of Many
case "sacrificeUnless_3":     // Forethought Amulet
case "sacrificeUnless_RGW":   // Palladia-Mors
case "sacrificeUnless_UBR":   // Nicol Bolas
case "sacrificeUnless_BRG":   // Vaevictis Asmadi
case "sacrificeUnless_WUB":   // Chromium
case "sacrificeUnless_GWU":   // Arcades Sabboth
case "sacrificeUnless_G":     // Convert Creature
case "demonicHordesUpkeep": { // BBB, or tap it and lose a land
  if (w !== ns.active) break;
  const hordes = c.upkeep === "demonicHordesUpkeep";
  const upkeepCost = hordes ? "BBB" : c.upkeep.slice("sacrificeUnless_".length);
  ns = w === "o"
    ? settleUpkeepCost(ns, w, c, upkeepCost, true)
    : queueUpkeepChoice(ns, { cardName: c.name, handlerKey: hordes ? "demonicHordesUpkeep" : "sacrificeUnlessPaid", iid: c.iid, upkeepCost });
  break;
}
// Cyclone: "put a wind counter on this enchantment, then sacrifice this enchantment unless
// you pay {G} for each wind counter on it." The AI doesn't pay for a storm that would kill it.
case "cycloneUpkeep": {
  if (w !== ns.active) break;
  ns = addCounters(ns, c.iid, "WIND", 1);
  const cyclone = getBF(ns, c.iid);
  const upkeepCost = "G".repeat(cyclone.counters.WIND);
  ns = w === "o"
    ? settleUpkeepCost(ns, w, cyclone, upkeepCost, ns.o.life > cyclone.counters.WIND)
    : queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "sacrificeUnlessPaid", iid: c.iid, upkeepCost });
  break;
}
// Cumulative upkeep (CR 702.24): an age counter first, then the cost for each of them, or it is sacrificed.
case "cumulative_U": { // Illusions of Grandeur
  if (w !== ns.active) break;
  ns = addCounters(ns, c.iid, "AGE", 1);
  const aged = getBF(ns, c.iid);
  const upkeepCost = c.upkeep.slice("cumulative_".length).repeat(aged.counters.AGE);
  ns = w === "o"
    ? settleUpkeepCost(ns, w, aged, upkeepCost, true)
    : queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "sacrificeUnlessPaid", iid: c.iid, upkeepCost });
  break;
}
// -- Black cards of Spectral Chaos --
case "slimeUpkeep": // Slimeballs
  if (w === ns.active && ns[w].bf.some(x => isLandOf(x, "Forest"))) ns = dlog(addCounters(ns, c.iid, "P1P1", 1), `${c.name} grow: a +1/+1 counter.`, "effect");
  break;
case "shrinkUpkeep": // Pteryx
  if (w === ns.active) ns = checkDeath(dlog(addCounters(ns, c.iid, "M1M1", 1), `${c.name} gets a -1/-1 counter.`, "effect"));
  break;
case "willowUpkeep": if (w === ns.active) ns = askLater(ns, 'willow', { iid: c.iid }); break; // Old Man Willow, Mildeworm, Ice Maiden
// Screaming Meemies and Screeching Meemies
case "meemiesUpkeep": if (w === ns.active) ns = hurtEveryone(ns, isCre, c.upkeepDamage, c); break;
// Fidget: "deals 1 damage to you if it was untapped at the beginning of this turn."
case "fidgetUpkeep": if (w === ns.active && c.beganTurnUntapped) ns = hurt(ns, w, 1, c.name, { sourceIid: c.iid, sourceType: inferSourceType(c) }); break;
// -- Artifacts and lands of Spectral Chaos --
case "terramorphUpkeep": if (w === ns.active) ns = askLater(ns, 'terramorph', { iid: c.iid }); break;
case "chooseSizeUpkeep": if (w === ns.active) ns = askLater(ns, 'chooseSize', { source: c }); break; // Perimeterradactyl
// Unstable Terrain: with five or more seismic counters, "remove them all". layers.js says what land it is with each number.
case "seismicUpkeep":
  if (w === ns.active) ns = recomputeTypeEffects(dlog(addCounters(ns, c.iid, "SEISMIC", (c.counters?.SEISMIC ?? 0) >= 4 ? -c.counters.SEISMIC : 1), `${c.name} shifts.`, "effect"));
  break;
case "countUpkeep": // Time Bomb: one more each time. Shylock's Mazer: "if there are any charge counters on" it.
  if (w === ns.active && (!c.onlyIfAny || c.counters?.[c.counts] > 0)) ns = dlog(addCounters(ns, c.iid, c.counts, 1), `${c.name} gets a ${c.counts.toLowerCase()} counter.`, "effect");
  break;
case "guardUpkeep": if (w === ns.active) ns = askLater(ns, 'guardOne', { source: c }); break; // Shield Bearer
case "equipUpkeep": if (w === ns.active) ns = askLater(ns, 'equip', { iid: c.iid }); break; // Paxin's Equipment
case "potatoUpkeep": if (w === ns.active) ns = askLater(ns, 'potato', { iid: c.iid }); break; // Hot Potato
case "ruinUpkeep": if (w === ns.active) ns = askLater(ns, 'ruin', { source: c }); break;
case "tributeUpkeep": if (w === ns.active) ns = askLater(ns, 'tribute', { source: c, players: [w, foeOf(w)] }); break; // Entropy's Little Helper
case "coilUpkeep": if (w === ns.active) ns = askLater(ns, 'redundant', { source: c, players: [w, foeOf(w)] }); break; // Antiredundancy Coil
// Weakstone and Lucky Number, at the beginning of each player's upkeep.
case "wakeUpkeep": {
  const asleep = ns[ns.active].bf.filter(x => isCre(x) && x.tapped && sleepsBy(ns, c, x)).map(x => x.iid);
  if (asleep.length) ns = askLater(ns, 'wake', { source: c, waiting: asleep });
  break;
}
// Python: "add a strangle counter to each prey, then each prey deals damage equal to its power to Python and Python deals
// damage to each prey equal to Python's power multiplied by the number of the strangle counters on that prey".
case "strangleUpkeep": {
  const preys = w === ns.active ? everyone(ns).filter(x => x.preyOf === c.iid && x.counters?.STRANGLE) : [];
  if (!preys.length) break;
  ns = preys.reduce((s, prey) => addCounters(s, prey.iid, "STRANGLE", 1), dlog(ns, `${c.name} tightens its grip.`, "effect"));
  const strikes = preys.flatMap(prey => [
    { from: prey, to: c.iid, amount: getPow(prey, ns) },
    { from: c, to: prey.iid, amount: getPow(c, ns) * getBF(ns, prey.iid).counters.STRANGLE },
  ]).filter(x => x.amount > 0);
  ns = checkDeath(strikes.reduce((s, { from, to, amount }) => (getBF(s, to) ? hurtCreature(s, to, amount, from.name, { sourceIid: from.iid, sourceType: 'creature', sourceCard: from }, { settle: false }) : s), ns));
  break;
}
case "greatTollUpkeep": if (w === ns.active) ns = askLater(ns, 'greatToll', { source: c, who: w }); break; // Greater Demon
case "acidUpkeep": // Acid Rain
  if (w === ns.active) ns = hurtEveryone(addCounters(ns, c.iid, "POLLUTION", 1), isCre, (c.counters?.POLLUTION ?? 0) + 1, c);
  break;
case "demonTollUpkeep": if (w === ns.active) ns = askLater(ns, 'demonToll', { source: c, who: w, land: c.eatsLands }); break;
// Lunacy: "put a shock counter on Lunacy. When there are four or more shock counters on Lunacy, remove them all."
case "shockUpkeep": {
  if (w !== ns.active) break;
  const shocks = (c.counters?.SHOCK ?? 0) + 1;
  ns = checkDeath(dlog(addCounters(ns, c.iid, "SHOCK", shocks >= 4 ? 1 - shocks : 1), shocks >= 4 ? `${c.name} loses all of its shock counters.` : `${c.name} has ${shocks} shock counter(s).`, "effect"));
  break;
}
// Punishment: "that player loses 4 life and gains X life where X is the number of colors of permanents that player controls."
case "punishmentUpkeep": ns = swungLife(ns, ns.active, [..."WUBRG"].filter(color => ns[ns.active].bf.some(x => hasColor(x, color))).length - 4, c); break;
// Manaddiction, at the beginning of each opponent's upkeep. See the untap step.
case "manaddictionUpkeep": if (w !== ns.active) ns = swungLife(ns, ns.active, (ns.turnState.tappedBasics ?? 0) - 4, c); break;
// White Doom, at the beginning of each player's upkeep.
case "whiteDoomUpkeep": {
  const n = ns[ns.active].bf.filter(x => hasColor(x, "W")).length;
  if (n) ns = loseLife(ns, ns.active, n, c.name);
  ns = askLater(ns, 'whiteDoom', { source: c, who: ns.active });
  break;
}
case "ransomUpkeep": if (w === ns.active) ns = askLater(ns, 'ransom', { iid: c.iid, who: w }); break;
case "wardUpkeep": if (w === ns.active) ns = askLater(ns, 'wardColor', { source: c, who: w, iid: c.iid }); break;
case "sanctuaryUpkeep": if (w === ns.active) ns = askLater(ns, 'moveSanctuary', { iid: c.iid }); break;
case "halfdaneUpkeep": if (w === ns.active) ns = askLater(ns, 'halfdane', { iid: c.iid }); break;
// Armageddon Clock: "put a doom counter on this artifact."
case "doomUpkeep": if (w === ns.active) ns = dlog(addCounters(ns, c.iid, "DOOM", 1), `${c.name} gets a doom counter.`, "effect"); break;
// Prismatic Dragon: "becomes a random color permanently."
case "randomColorSelf": if (w === ns.active) ns = recolorAtRandom(ns, c.iid); break;
// The Fallen: "deals 1 damage to each opponent it has dealt damage to this
// game." hasDamagedPlayers is recorded by the theFallenRecordDamage
// triggered-ability effect (ON_PLAYER_DAMAGED). This engine has no
// planeswalker card type, so the oracle's "or planeswalker" clause is a
// permanent no-op here -- omitted from the implementation, kept in the
// printed text for accuracy.
case "theFallenUpkeep": {
if (w !== ns.active) break;
const tfOpp = w === "p" ? "o" : "p";
if (c.hasDamagedPlayers?.[tfOpp]) {
  ns = hurt(ns, tfOpp, 1, c.name, { sourceIid: c.iid, sourceType: inferSourceType(c) });
}
break;
}
// Serendib Djinn: "sacrifice a land. If you sacrifice an Island this way,
// Serendib Djinn deals 3 damage to you." Human picks via queueUpkeepChoice
// (a genuine land-picker, unlike Elder Spawn's auto-picked-first-Island
// shape above, since this card has no non-Island lands to fall back to
// unconditionally); AI auto-picks a non-Island land if one exists, to avoid
// the 3-damage clause.
case "serendibDjinnUpkeep": {
if (w !== ns.active) break;
if (w === "o") {
  const sdLands = ns.o.bf.filter(isLand);
  if (!sdLands.length) break; // sacrificeIfNoLands loop handles this creature separately
  const sdNonIsland = sdLands.find(l => !isLandOf(l, "Island"));
  const sdChosen = sdNonIsland || sdLands[0];
  ns = zMove(ns, sdChosen.iid, w, w, "gy");
  ns = dlog(ns, `${c.name}: opponent sacrifices ${sdChosen.name}.`, "effect");
  if (isLandOf(sdChosen, "Island")) {
    ns = hurt(ns, "o", 3, c.name, { sourceIid: c.iid, sourceType: inferSourceType(c) });
  }
} else {
  const humanLands = ns.p.bf.filter(isLand);
  if (!humanLands.length) break;
  ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "serendibDjinnUpkeep", iid: c.iid });
}
break;
}
// Rohgahh of Kher Keep: "you may pay {R}{R}{R}. If you don't, tap Rohgahh
// and all Kobolds of Kher Keep, then an opponent gains control of them."
// AI auto-pays if affordable (demonicHordesUpkeep-style "pay if you can"
// convention above), else calls rohgahhTapAndTransfer.
case "rohgahhUpkeep": {
if (w !== ns.active) break;
if (w === "o") {
  const paid = aiPaysUpkeep(ns, "RRR");
  if (paid) {
    ns = dlog(paid, `${c.name}: opponent pays RRR upkeep.`, "mana");
  } else {
    ns = rohgahhTapAndTransfer(ns, w, c.iid);
  }
} else {
  ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "rohgahhUpkeep", iid: c.iid });
}
break;
}
case "blackVise": {
const opp2 = w === "p" ? "o" : "p";
if (ns.active !== opp2) break;
const over = Math.max(0, ns[opp2].hand.length - 4);
if (over > 0) ns = hurt(ns, opp2, over, "Black Vise", { sourceIid: c.iid, sourceType: inferSourceType(c) });
break;
}
case "rackUpkeep": {
// The Rack: SIMPLIFICATION -- "choose an opponent" as this artifact enters
// is hardcoded as "opponent of controller" (this engine's 2-player duel has
// only one possible choice). Both blackVise above and this case need an
// active-player guard for the same reason: the chosen player and the
// artifact's controller are never the same player. blackVise fires only
// on the chosen player's own upkeep; The Rack fires only on the chosen
// opponent's upkeep, never the controller's own.
const rackOpp = w === "p" ? "o" : "p";
if (ns.active !== rackOpp) break;
const rackDmg = Math.max(0, 3 - ns[rackOpp].hand.length);
if (rackDmg > 0) ns = hurt(ns, rackOpp, rackDmg, c.name, { sourceIid: c.iid, sourceType: inferSourceType(c) });
break;
}
case "ivoryTower": { if (w !== ns.active) break; const gain = Math.max(0, ns[w].hand.length - 4); if (gain > 0) ns = hurt(ns, w, -gain, "Ivory Tower", { sourceIid: c.iid, sourceType: inferSourceType(c) }); break; }
case "healthUpkeep": { // Health: "each player that controls any plains gains 1 life."
if (w !== ns.active) break;
for (const who of [w, foeOf(w)]) if (ns[who].bf.some(x => isLandOf(x, "Plains"))) ns = gainsLife(ns, who, 1, c);
break;
}
case "karmaUpkeep": { // each player's upkeep, whoever controls Karma
const kSwamps = ns[ns.active].bf.filter(x => isLandOf(x, "Swamp")).length;
if (kSwamps > 0) ns = hurt(ns, ns.active, kSwamps, "Karma", { sourceIid: c.iid, sourceType: inferSourceType(c) });
break;
}
case "landTax": {
  if (w !== ns.active) break;
  const ltOpp = w === "p" ? "o" : "p";
  if (ns[ltOpp].bf.filter(isLand).length > ns[w].bf.filter(isLand).length) {
    const basics = ns[w].lib.filter(lc => isLand(lc) && lc.subtype?.startsWith("Basic"));
    const fetched = basics.slice(0, 3);
    for (const land of fetched) ns = zMove(ns, land.iid, w, w, "hand");
    if (fetched.length) {
      ns = { ...ns, [w]: { ...ns[w], lib: shuffle(ns[w].lib) } };
      ns = dlog(ns, `Land Tax: ${w} fetches ${fetched.length} basic land(s).`, "effect");
    }
  }
  break;
}
case "erhnamsUpkeep": {
  // The player chooses. The AI helps the creature that does it the least harm.
  if (w !== ns.active) break;
  const erTargets = erhnamTargets(ns, c);
  if (w === "p" && erTargets.length > 1) ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "erhnamsUpkeep", iid: c.iid });
  else if (erTargets.length) ns = grantForestwalk(ns, weakestOf(ns, erTargets), w);
  break;
}
case "powerSurgeUpkeep": {
  const dmg = ns.turnState.powerSurgeUntappedCount ?? 0;
  if (dmg > 0) {
    ns = hurt(ns, ns.active, dmg, "Power Surge", { sourceIid: c.iid, sourceType: inferSourceType(c) });
    ns = dlog(ns, `Power Surge: ${ns.active} takes ${dmg} damage (${dmg} untapped land(s) as the turn began).`, "damage");
  } else {
    ns = dlog(ns, "Power Surge: no damage (no untapped lands as the turn began).", "effect");
  }
  break;
}
// Living Artifact: "At the beginning of your upkeep, you may remove a
// vitality counter from this Aura. If you do, you gain 1 life." "Your" is the
// Aura's own controller (this Aura can legally be cast on an opponent's
// artifact), matching Kudzu's "own controller's upkeep" shape above rather
// than the Farmstead/Power Leak "enchanted permanent's controller" shape.
// Adapted from Card-Forge/forge (l/living_artifact.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "livingArtifactUpkeep": {
  if (w !== ns.active) break;
  const enchArt = [...ns.p.bf, ...ns.o.bf].find(a => isArt(a) && a.iid === c.enchantedArtifactIid);
  if (!enchArt) {
    ns = zMove(ns, c.iid, w, w, "gy");
    ns = dlog(ns, "Living Artifact: not attached to an artifact — goes to graveyard.", "effect");
    break;
  }
  if ((c.counters?.VITALITY || 0) <= 0) break;
  if (w === "o") {
    ns = { ...ns, o: { ...ns.o, bf: ns.o.bf.map(x => x.iid === c.iid ? { ...x, counters: { ...x.counters, VITALITY: x.counters.VITALITY - 1 } } : x) } };
    ns = hurt(ns, "o", -1, c.name, { sourceIid: c.iid, sourceType: 'enchantment' });
  } else {
    ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "livingArtifactUpkeep", iid: c.iid });
  }
  break;
}
// Kudzu-style orphan cleanup for Blight/Psychic Venom/Relic Bind: these Auras
// have no ongoing upkeep effect of their own (unlike Kudzu/Living Artifact
// above), but need the SAME reactive "no legal host -> graveyard" self-check --
// there is no general SBA sweep for orphaned Kudzu-style Auras in this engine
// (confirmed by reading zMove's aura-cascade, which only handles the OTHER
// embedded-record Aura shape, e.g. Wild Growth). Mirrors kudzuUpkeep/
// livingArtifactUpkeep's own orphan-check exactly; not a new mechanism.
case "kudzuStyleLandOrphanCheck": {
  if (w !== ns.active) break;
  const enchLand = [...ns.p.bf, ...ns.o.bf].find(l => isLand(l) && l.iid === c.enchantedLandIid);
  if (!enchLand) {
    ns = zMove(ns, c.iid, w, w, "gy");
    ns = dlog(ns, `${c.name}: not attached to a land -- goes to graveyard.`, "effect");
  }
  break;
}
case "kudzuStyleArtifactOrphanCheck": {
  if (w !== ns.active) break;
  const enchArt = [...ns.p.bf, ...ns.o.bf].find(a => isArt(a) && a.iid === c.enchantedArtifactIid);
  if (!enchArt) {
    ns = zMove(ns, c.iid, w, w, "gy");
    ns = dlog(ns, `${c.name}: not attached to an artifact -- goes to graveyard.`, "effect");
  }
  break;
}
// Elder Spawn: "unless you sacrifice an Island, sacrifice this creature and
// it deals 6 damage to you."
// Adapted from Card-Forge/forge (e/elder_spawn.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "elderSpawnUpkeep": {
  if (w !== ns.active) break;
  if (w === "o") {
    const islands = ns.o.bf.filter(x => isLandOf(x, "Island"));
    if (islands.length) {
      ns = zMove(ns, islands[0].iid, w, w, "gy");
      ns = dlog(ns, `${c.name}: opponent sacrifices an Island.`, "effect");
    } else {
      ns = zMove(ns, c.iid, w, w, "gy");
      ns = hurt(ns, "o", 6, c.name, { sourceIid: c.iid, sourceType: inferSourceType(c) });
    }
  } else {
    ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "elderSpawnUpkeep", iid: c.iid });
  }
  break;
}
// Wall of Tombstones: "change this creature's base toughness to 1 plus the
// number of creature cards in your graveyard. (This effect lasts indefinitely.)"
// Directly mutates the base toughness field rather than a continuous buff --
// matches "change base toughness ... lasts indefinitely" exactly.
// Adapted from Card-Forge/forge (w/wall_of_tombstones.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "wallOfTombstonesUpkeep": {
  if (w !== ns.active) break;
  const gyCreatures = ns[w].gy.filter(isCre).length;
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x => x.iid === c.iid ? { ...x, toughness: 1 + gyCreatures } : x) } };
  break;
}
// Cosmic Horror: "destroy this creature unless you pay {3}{B}{B}{B}. If it's
// destroyed this way, it deals 7 damage to you."
// Adapted from Card-Forge/forge (c/cosmic_horror.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
// SIMPLIFICATION: mana burns at every phase boundary (classic rule), so a
// player can never have floating mana at the exact instant this check would
// run inline mid-transition -- queued via UPKEEP_CHOICE_HANDLERS for the human
// player (who taps lands in response to the prompt), same as Farmstead/Energy
// Flux; the AI auto-decides immediately since it has no such UI step anyway.
case "cosmicHorrorUpkeep": {
  if (w !== ns.active) break;
  if (w === "o") {
    const paid = aiPaysUpkeep(ns, "3BBB");
    if (paid) {
      ns = dlog(paid, `${c.name}: opponent pays {3}{B}{B}{B}.`, "mana");
    } else {
      ns = zMove(ns, c.iid, w, w, "gy");
      ns = hurt(ns, w, 7, c.name, { sourceIid: c.iid, sourceType: inferSourceType(c) });
      ns = dlog(ns, `${c.name}: destroyed -- deals 7 damage to you.`, "death");
    }
  } else {
    ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "cosmicHorrorUpkeep", iid: c.iid });
  }
  break;
}
// Sunken City: "sacrifice this enchantment unless you pay {U}{U}." (The
// "Blue creatures get +1/+1" static half is a separate lordEffect field.)
// Adapted from Card-Forge/forge (s/sunken_city.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "sunkenCityUpkeep": {
  if (w !== ns.active) break;
  if (w === "o") {
    const paid = aiPaysUpkeep(ns, "UU");
    if (paid) {
      ns = dlog(paid, `${c.name}: opponent pays {U}{U}.`, "mana");
    } else {
      ns = zMove(ns, c.iid, w, w, "gy");
      ns = dlog(ns, `${c.name}: sacrificed (could not pay {U}{U}).`, "death");
    }
  } else {
    ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "sunkenCityUpkeep", iid: c.iid });
  }
  break;
}
// Drop of Honey: "destroy the creature with the least power. It can't be
// regenerated. If two or more creatures are tied for least power, you choose
// one of them." SIMPLIFICATION: ties broken deterministically (first found in
// p-then-o battlefield order) rather than a real choice UI.
// Adapted from Card-Forge/forge (d/drop_of_honey.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "dropOfHoneyUpkeep": {
  if (w !== ns.active) break;
  const allCreatures = [...ns.p.bf, ...ns.o.bf].filter(isCre);
  if (allCreatures.length) {
    const minPow = Math.min(...allCreatures.map(x => getPow(x, ns)));
    const target = allCreatures.find(x => getPow(x, ns) === minPow);
    const tw = ns.p.bf.some(x => x.iid === target.iid) ? 'p' : 'o';
    ns = zMove(noteDestroyed(ns, target, c), target.iid, tw, tw, "gy");
    ns = dlog(ns, `Drop of Honey destroys ${target.name} (least power).`, "effect");
  }
  break;
}
// Island Fish Jasconius / Leviathan: "doesn't untap during your untap step.
// At the beginning of your upkeep, you may pay [cost]. If you do, untap this
// creature." SIMPLIFICATION: auto-pays when affordable (same convention as
// other such "may pay" upkeep effects elsewhere in this file).
// Adapted from Card-Forge/forge (i/island_fish_jasconius.txt, l/leviathan.txt),
// GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "payToUntapSelf": {
  if (w !== ns.active || !c.tapped) break;
  if (w === "o") {
    // SIMPLIFICATION: the AI pays (Mana Vault, Brass Man) from its lands whenever two
    // of them stay untapped. A big attacker (Colossus of Sardia) is worth all its mana.
    const big = isCre(c) && c.power >= 5;
    const paid = aiPaysUpkeep(ns, c.untapCost, big ? {} : { spare: 2, landsOnly: true });
    if (paid) {
      ns = paid;
      ns = { ...ns, o: { ...ns.o, bf: ns.o.bf.map(x => x.iid === c.iid ? { ...x, tapped: false } : x) } };
      ns = dlog(ns, `${c.name}: opponent pays {${c.untapCost}} to untap.`, "mana");
    }
  } else {
    ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "payToUntapSelf", iid: c.iid, untapCost: c.untapCost });
  }
  break;
}
// Leviathan: "you may sacrifice two Islands. If you do, untap this creature."
// Adapted from Card-Forge/forge (l/leviathan.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "sacIslandsToUntapSelf": {
  if (w !== ns.active || !c.tapped) break;
  if (w === "o") {
    const islands = ns.o.bf.filter(x => isLandOf(x, "Island"));
    if (islands.length >= 2) {
      for (const isl of islands.slice(0, 2)) ns = zMove(ns, isl.iid, w, w, "gy");
      ns = { ...ns, o: { ...ns.o, bf: ns.o.bf.map(x => x.iid === c.iid ? { ...x, tapped: false } : x) } };
      ns = dlog(ns, `${c.name}: opponent sacrifices two Islands to untap.`, "effect");
    }
  } else {
    ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "sacIslandsToUntapSelf", iid: c.iid });
  }
  break;
}
// Yawgmoth Demon: "you may sacrifice an artifact. If you don't, tap this
// creature and it deals 2 damage to you."
// Adapted from Card-Forge/forge (y/yawgmoth_demon.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "yawgmothDemonUpkeep": {
  if (w !== ns.active) break;
  if (w === "o") {
    const arts = ns.o.bf.filter(x => isArt(x) && x.iid !== c.iid);
    if (arts.length) {
      ns = zMove(ns, arts[0].iid, w, w, "gy");
      ns = dlog(ns, `${c.name}: opponent sacrifices an artifact.`, "effect");
    } else {
      ns = tapPermanent(ns, "o", c.iid);
      ns = hurt(ns, "o", 2, c.name, { sourceIid: c.iid, sourceType: inferSourceType(c) });
    }
  } else {
    ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "yawgmothDemonUpkeep", iid: c.iid });
  }
  break;
}
// Mishra's War Machine: "this creature deals 3 damage to you unless you
// discard a card. If it deals damage to you this way, tap it." Direct
// structural copy of yawgmothDemonUpkeep above, substituting discard-a-card
// for sacrifice-an-artifact -- including the "no cards means the damage is
// unavoidable" ruling (mirrors Yawgmoth Demon's "no artifacts means the
// damage is unavoidable" case).
// Adapted from Card-Forge/forge (m/mishras_war_machine.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
case "mishrasWarMachineUpkeep": {
  if (w !== ns.active) break;
  if (w === "o") {
    const h = ns.o.hand;
    if (h.length) {
      const disc = h[h.length - 1];
      ns = discardCard(ns, "o", disc.iid, { cause: 'effect', sourceName: c.name });
      ns = dlog(ns, `${c.name}: opponent discards ${disc.name}.`, "effect");
    } else {
      ns = tapPermanent(ns, "o", c.iid);
      ns = hurt(ns, "o", 3, c.name, { sourceIid: c.iid, sourceType: inferSourceType(c) });
    }
  } else {
    ns = queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "mishrasWarMachineUpkeep", iid: c.iid });
  }
  break;
}
// Fasting: "put a hunger counter on this enchantment. Then destroy this
// enchantment if it has five or more hunger counters on it." The draw-step
// skip-and-gain-2-life replacement lives in the DRAW phase block (same
// "if ns[ns.active].bf.some(name)" shape as Island Sanctuary); the "when you
// draw a card, destroy this enchantment" trigger lives in performDraws
// (the single choke point for every draw).
case "fastingUpkeep": {
  if (w !== ns.active) break;
  const hunger = (c.counters?.HUNGER || 0) + 1;
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x => x.iid === c.iid ? { ...x, counters: { ...x.counters, HUNGER: hunger } } : x) } };
  ns = dlog(ns, `Fasting puts a hunger counter on itself (${hunger}).`, "effect");
  if (hunger >= 5) {
    ns = zMove(ns, c.iid, w, w, "gy");
    ns = dlog(ns, "Fasting has five or more hunger counters -- destroyed.", "death");
  }
  break;
}
// Primordial Ooze: "put a +1/+1 counter on this creature. Then you may pay
// {X}, where X is the number of +1/+1 counters on it. If you don't, tap this
// creature and it deals X damage to you." X is fixed by the counter count at
// queue time (not freely chosen), so the human branch stores it on the
// queued choice (payCost) same as payToUntapSelf's untapCost field --
// no numberChoice sub-flow needed since there's nothing left to compute at
// resolve time.
case "primordialOozeUpkeep": {
  if (w !== ns.active) break;
  const newCount = (c.counters?.P1P1 || 0) + 1;
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x => x.iid === c.iid ? { ...x, counters: { ...x.counters, P1P1: newCount } } : x) } };
  ns = dlog(ns, `Primordial Ooze puts a +1/+1 counter on itself (${newCount}).`, "effect");
  if (w === "o") {
    const paid = aiPaysUpkeep(ns, String(newCount));
    if (paid) {
      ns = dlog(paid, `Primordial Ooze: opponent pays {${newCount}}.`, "mana");
    } else {
      ns = tapPermanent(ns, "o", c.iid);
      ns = hurt(ns, "o", newCount, "Primordial Ooze", { sourceIid: c.iid, sourceType: inferSourceType(c) });
    }
  } else {
    ns = queueUpkeepChoice(ns, { cardName: "Primordial Ooze", handlerKey: "primordialOozeUpkeep", iid: c.iid, payCost: String(newCount) });
  }
  break;
}
// Psychic Allergy: "At the beginning of your upkeep, destroy this
// enchantment unless you sacrifice two Islands." Its OTHER upkeep effect
// ("each opponent's upkeep, deal damage") is checked earlier in this loop
// (name-based, each-player idiom) since it isn't scoped to this card's own
// controller. Same "auto-slice first N" shape as Leviathan's
// sacIslandsToUntapSelf, substituting "sacrifice Psychic Allergy" for
// "leave the creature tapped" as the failure consequence.
case "psychicAllergyUpkeep": {
  if (w !== ns.active) break;
  const paIslands = ns[w].bf.filter(x => isLandOf(x, "Island"));
  if (w === "o") {
    if (paIslands.length >= 2) {
      for (const isl of paIslands.slice(0, 2)) ns = zMove(ns, isl.iid, w, w, "gy");
      ns = dlog(ns, "Psychic Allergy: opponent sacrifices two Islands.", "effect");
    } else {
      ns = zMove(ns, c.iid, w, w, "gy");
      ns = dlog(ns, "Psychic Allergy sacrificed -- could not sacrifice two Islands.", "death");
    }
  } else {
    ns = queueUpkeepChoice(ns, { cardName: "Psychic Allergy", handlerKey: "psychicAllergyUpkeep", iid: c.iid });
  }
  break;
}
// Safe Haven: "you may sacrifice this land. If you do, return each card
// exiled with this land to the battlefield under its owner's control."
// AI never opts in (same convention as Magnetic Mountain/Tetravus/Worms of
// the Earth above) -- sacrificing only returns creatures it chose to exile
// via its own {2},{T} ability, so there's no forced-upside case to automate.
case "interventionUpkeep": {
  if (w === ns.active) ns = trigger(ns, { card: c, controller: w, run: 'intervene' }, { iid: c.iid });
  break;
}
case "safeHavenUpkeep": {
  if (w !== ns.active) break;
  if (w === "p") {
    ns = queueUpkeepChoice(ns, { cardName: "Safe Haven", handlerKey: "safeHavenUpkeep", iid: c.iid });
  }
  break;
}
// Voodoo Doll: "put a pin counter on this artifact." The end-step
// destroy-if-untapped check lives in the END phase block; the {X}{X},{T}
// activated ability lives in ACTIVATE_ABILITY's activatedAbilities dispatch.
case "voodooDollUpkeep": {
  if (w !== ns.active) break;
  const pin = (c.counters?.PIN || 0) + 1;
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(x => x.iid === c.iid ? { ...x, counters: { ...x.counters, PIN: pin } } : x) } };
  ns = dlog(ns, `Voodoo Doll puts a pin counter on itself (${pin}).`, "effect");
  break;
}
// Season of the Witch: "sacrifice this enchantment unless you pay 2 life."
// Same "unless you pay" shape as sacrificeUnless_X above, substituting life
// for mana (hurt() with a positive amount is this codebase's existing
// "pay life" idiom -- see Erosion's PAY_1_LIFE branch). The end-step
// creature sweep lives in the END phase block.
case "seasonOfTheWitchUpkeep": {
  if (w !== ns.active) break;
  if (w === "o") {
    if (ns.o.life > 2) {
      ns = hurt(ns, "o", 2, "Season of the Witch", { sourceIid: c.iid, sourceType: inferSourceType(c) });
      ns = dlog(ns, "Season of the Witch: opponent pays 2 life.", "effect");
    } else {
      ns = zMove(ns, c.iid, w, w, "gy");
      ns = dlog(ns, "Season of the Witch sacrificed -- could not pay 2 life.", "death");
    }
  } else {
    ns = queueUpkeepChoice(ns, { cardName: "Season of the Witch", handlerKey: "seasonOfTheWitchUpkeep", iid: c.iid });
  }
  break;
}
// Takklemaggot (post-death pinger form): "At the beginning of that player's
// upkeep, this enchantment deals 1 damage to that player." "That player"
// (c.pingerVictim) is fixed at the moment Takklemaggot's controller declined
// to reattach it (see the takklemaggotReattachChoice RESOLVE_CHOICE branch)
// and need not match this permanent's current controller w -- same
// unconditional-on-w, target-is-fixed shape as Copper Tablet/blackVise above.
case "takklemaggotPingerUpkeep": {
  if (ns.active === c.pingerVictim) {
    ns = hurt(ns, c.pingerVictim, 1, "Takklemaggot", { sourceIid: c.iid, sourceType: 'enchantment' });
  }
  break;
}
default: break;
}
return ns;
}

// Upkeep damage and the like that happens even if its source is gone by the time it resolves,
// by card.upkeep or by name. Everything else needs its permanent in play.
const OUTLIVES_SOURCE = new Set([
  "selfDamage1", "blackVise", "rackUpkeep", "ivoryTower", "karmaUpkeep", "healthUpkeep", "landTax",
  "erhnamsUpkeep", "powerSurgeUpkeep", "theFallenUpkeep", "lordsUpkeep", "takklemaggotPingerUpkeep", "demonTollUpkeep", "greatTollUpkeep", "whiteDoomUpkeep", "punishmentUpkeep", "manaddictionUpkeep", "meemiesUpkeep", "fidgetUpkeep",
  "Copper Tablet", "Storm World", "The Abyss", "Feedback", "Wanderlust", "Warp Artifact", "Cursed Land",
]);

// One upkeep ability. part: 'flux', 'aura' (then `aura` is its iid) or 'own'. host is the permanent as it was when this triggered.
function resolveUpkeep(state, { part, side, host, aura }) {
  const live = state[side].bf.find(c => c.iid === host.iid);
  if (part === 'aura') {
    const on = c => c?.enchantments?.find(e => e.iid === aura);
    const c = on(live) ? live : OUTLIVES_SOURCE.has(on(host).name) ? host : null;
    return c ? auraUpkeep(state, side, { ...c, enchantments: [on(c)] }) : state;
  }
  const outlives = part === 'own' && (OUTLIVES_SOURCE.has(host.upkeep) || OUTLIVES_SOURCE.has(host.name));
  const c = live ?? (outlives ? host : null);
  if (!c) return state;
  if (part === 'tabernacle') return tabernacleUpkeep(state, side, c);
  return part === 'flux' ? fluxUpkeep(state, side, c) : ownUpkeep(state, side, c);
}

// Everything that happens at the beginning of this upkeep. Under triggersOnStack each ability that would do
// something goes on the stack by itself. Which ones those are is found by trying them out.
function upkeepAbilities(state) {
  let ns = state;
  for (const w of ["p", "o"]) {
    for (const c of [...ns[w].bf]) {
      if (c.controller !== w) continue;
      if (!stacksTriggers(ns)) { ns = ownUpkeep(auraUpkeep(fluxUpkeep(tabernacleUpkeep(ns, w, c), w, c), w, c), w, c); continue; }
      const parts = [
        { part: 'tabernacle', card: c, controller: w, text: "The Tabernacle at Pendrell Vale: destroy this creature unless you pay {1}." },
        { part: 'flux', card: c, controller: w, text: "Energy Flux: sacrifice this artifact unless you pay {2}." },
        ...(c.enchantments ?? []).map(e => ({ part: 'aura', aura: e.iid, card: auraCard(e), controller: e.controller ?? w })),
        { part: 'own', card: c, controller: w },
      ];
      for (const { part, aura, ...source } of parts) {
        const args = { part, side: w, host: c, aura };
        const after = resolveUpkeep(state, args);
        if (!Object.keys(after).some(key => key !== 'log' && after[key] !== state[key])) continue;
        const targets = ["p", "o"].filter(who => after[who].life < state[who].life);
        ns = trigger(ns, { ...source, run: 'upkeep', event: 'ON_UPKEEP_START', targets }, args);
      }
    }
  }
  return ns;
}

// The rest of what happens on entering a phase. advPhase has done everything up to the upkeep abilities.
function enterPhase(ns, next) {
if (next === PHASE.MAIN_1) ns = manaSurge(ns);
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
  if (sanctuary && ns.active === 'p') {
    ns = createPendingChoice(ns, {
      kind: 'islandSanctuaryDraw', controller: 'p', sourceCardId: sanctuary.iid,
      prompt: 'Island Sanctuary: skip your draw?',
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
      prompt: 'Fasting: skip your draw?',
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
  ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => (c.damageShield || c.preventCombatDamageDealt || c.preventAllDamageToThisTurn || c.preventAllDamageByThisTurn || c.cantPreventOrRedirectDamage || c.exileOnDeathThisTurn) ? { ...c, damageShield: 0, preventCombatDamageDealt: false, preventAllDamageToThisTurn: false, preventAllDamageByThisTurn: false, cantPreventOrRedirectDamage: false, exileOnDeathThisTurn: false } : c) } };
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
// Castle Inferno modifier
if (ns.castleMod?.name === "Inferno") { ns = hurt(ns, "p", 1, "Inferno"); ns = hurt(ns, "o", 1, "Inferno"); }
}

return ns;
}

// --- TRIGGERED ABILITY PIPELINE ----------------------------------------------
// S17 (SYSTEMS.md): deterministic trigger detection, queuing, and resolution.
// All helpers are pure functions: (GameState, ...) ? GameState.

function evaluateCondition(state, card, condition, payload) {
  // ON_PERMANENT_ENTERS: Ankh of Mishra and Electric Eel.
  if (condition.type === 'landEnters') return isLand(getBF(state, payload.cardId));
  if (condition.type === 'selfEnters') return payload.cardId === card.iid;
  if (condition.type === 'damagedByThisTurn') {
    return state.turnState.damageLog.some(
      entry => entry.sourceId === card.iid && entry.targetId === payload.cardId
    );
  }
  // ON_ATTACKS_DECLARED: restricts a "whenever this creature attacks" ability to
  // firing only for the card that is itself among the declared attackers.
  // Cave People, Hasran Ogress.
  if (condition.type === 'selfIsAttacker') {
    return !!payload.attackerIids?.includes(card.iid);
  }
  // ON_DAMAGE_DEALT: restricts a "whenever this creature deals damage" ability
  // to firing only for the card that was itself the damage source. scope:'self'
  // can't be reused here -- it's derived from ON_CREATURE_DIES's dyingCardId
  // specifically, so any other event type needs an explicit condition instead.
  // El-Hajjâj.
  if (condition.type === 'selfIsDamageSource') {
    return payload.sourceId === card.iid;
  }
  // ON_DAMAGE_DEALT: restricts a "whenever this creature deals damage to a
  // player" ability to firing only when the damage target was a player, not a
  // creature. Marsh Viper, Pit Scorpion, Serpent Generator's Snake token.
  if (condition.type === 'selfIsDamageSourceToPlayer') {
    return payload.sourceId === card.iid && (payload.targetId === 'p' || payload.targetId === 'o');
  }
  // ON_PLAYER_DAMAGED: restricts a "whenever this deals damage to a player"
  // ability to firing only for the permanent that was itself the damage
  // source (meta.sourceIid on hurt()'s emitted payload). The Fallen.
  if (condition.type === 'selfIsPlayerDamageSource') {
    return payload.sourceIid === card.iid;
  }
  // ON_PLAYER_DAMAGED: "whenever this creature deals damage to an opponent".
  // Prevented damage never gets this far. Hypnotic Specter.
  if (condition.type === 'selfHurtOpponent') {
    return payload.sourceIid === card.iid && payload.who !== card.controller;
  }
  // ON_END_STEP: "if this creature dealt damage to an opponent this turn" -- Whirling Dervish.
  if (condition.type === 'hurtOpponentThisTurn') {
    return Boolean(state.turnState.playersHurt?.some(hit => hit.sourceId === card.iid && hit.who !== card.controller));
  }
  // ON_END_STEP: "if this creature didn't attack this turn ... unless it came under
  // your control this turn" -- Erg Raiders.
  if (condition.type === 'stayedHome') {
    return !card.summoningSick && !state.turnState.attackedThisCombat?.includes(card.iid);
  }
  // ON_SPELL_CAST: "whenever you cast an enchantment spell" -- Verduran Enchantress.
  if (condition.type === 'controllerCastEnchantment') {
    return payload.casterId === card.controller && /Enchantment/.test(payload.cardType ?? '');
  }
  // ON_PERMANENT_LEAVES_BF: "put into a graveyard" -- Dingus Egg.
  if (condition.type === 'permanentWasLand') {
    return !!payload.wasLand && payload.destination === 'gy';
  }
  // ON_PERMANENT_LEAVES_BF: restricts to the "...from the battlefield" case
  // being a destroy/sacrifice (destination gy), not a bounce/exile. Lich.
  if (condition.type === 'destinationIsGY') {
    return payload.destination === 'gy';
  }
  // ON_PERMANENT_LEAVES_BF: "an artifact you control is put into a graveyard" -- Tablet of Epityr.
  if (condition.type === 'ownArtifactLeftBf') {
    return !!payload.wasArtifact && payload.previousController === card.controller && payload.destination === 'gy';
  }
  // ON_PERMANENT_LEAVES_BF: "an artifact you control ... if it wasn't sacrificed" -- Urza's Miter.
  if (condition.type === 'ownArtifactDiedNotSacrificed') {
    return !!payload.wasArtifact
      && payload.previousController === card.controller
      && payload.destination === 'gy'
      && !(state.turnState.sacrificedIids || []).includes(payload.cardIid);
  }
  // ON_SPELL_CAST: "a player casts a spell of color X" -- Throne of Bone (black).
  if (condition.type === 'spellColorIncludes') {
    return !!payload.colors?.includes(condition.color);
  }
  // ON_SPELL_CAST: "a player casts an artifact spell" -- Urza's Chalice.
  if (condition.type === 'spellIsArtifact') {
    return !!payload.isArtifact;
  }
  // ON_SPELL_CAST: "an opponent casts an artifact spell" -- Citanul Druid.
  if (condition.type === 'opponentCastArtifactSpell') {
    return !!payload.isArtifact && payload.casterId !== card.controller;
  }
  // ON_PLAYER_DAMAGED: "whenever you're dealt damage" -- Living Artifact.
  // Adapted from Card-Forge/forge (l/living_artifact.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (condition.type === 'auraControllerWasDamaged') {
    return payload.who === card.controller;
  }
  // ON_END_STEP: "if this ability has been activated four or more times this
  // turn" -- Nalathni Dragon. turnState.activationCounts is incremented by
  // nalathniDragonPump (see resolveEff) and reset to {} at CLEANUP.
  // Adapted from Card-Forge/forge (n/nalathni_dragon.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (condition.type === 'activationCountAtLeast') {
    return (state.turnState.activationCounts?.[card.iid] || 0) >= (condition.amount ?? 0);
  }
  // ON_TAP: restricts an Aura's "whenever enchanted permanent becomes tapped"
  // ability to firing only when ITS OWN specific host (not any other permanent
  // of the same type) is the one that tapped. Works for both enchantedArtifactIid
  // and enchantedLandIid Kudzu-style host references. Relic Bind, Blight,
  // Psychic Venom.
  if (condition.type === 'enchantedHostTapped') {
    const hostIid = card.enchantedArtifactIid ?? card.enchantedLandIid;
    return !!hostIid && payload.cardId === hostIid;
  }
  // ON_TAP / ON_ABILITY_ACTIVATED_NO_TAP: restricts a "whenever an artifact..."
  // ability to firing only when the affected permanent is actually an artifact.
  // Haunting Wind.
  if (condition.type === 'affectedPermanentIsArtifact') {
    const target = state[payload.controller]?.bf.find(c => c.iid === payload.cardId);
    return !!target && isArt(target);
  }
  // Same as above, additionally restricted to an artifact controlled by an
  // opponent of THIS card's controller. Powerleech.
  if (condition.type === 'affectedPermanentIsOpponentArtifact') {
    const target = state[payload.controller]?.bf.find(c => c.iid === payload.cardId);
    return !!target && isArt(target) && payload.controller !== card.controller;
  }
  // Lifetap: "Whenever a Forest an opponent controls becomes tapped".
  if (condition.type === 'affectedPermanentIsOpponentForest') {
    const target = state[payload.controller]?.bf.find(c => c.iid === payload.cardId);
    return !!target && isLand(target) && (target.subtypeEff ?? target.subtype ?? '').includes('Forest') && payload.controller !== card.controller;
  }
  return true; // unknown conditions pass by default; add stricter handling as needed
}

// Leaves-the-battlefield events (ON_CREATURE_DIES): checkDeath moves the dying
// card to the graveyard/exile *before* calling emitEvent, so by the time this
// runs the source card is no longer on the battlefield. Find it there using
// last-known information (CR 603.6d) so self-scoped "when this dies" triggers
// (Abu Ja'far, Cyclopean Mummy, Onulet, etc.) can still fire.
function findLeftBattlefieldCard(state, iid) {
  for (const who of ['p', 'o']) {
    const found = state[who].gy.find(c => c.iid === iid) || state[who].exile.find(c => c.iid === iid);
    if (found) return found.lastForm ?? found;
  }
  return null;
}

function emitEvent(state, event) {
  const newTriggers = [];
  const allPlayers = ['p', 'o'];
  let ts = 0; // tie-breaking integer only. No clock time: it would end up in the state, and seeded games must match.

  // dyingCardId: the card (if any) that just left the battlefield as part of
  // this event, so self-scoped triggers on IT can still fire even though it's
  // no longer in state[who].bf by the time this runs. Originally
  // ON_CREATURE_DIES-only (Abu Ja'far etc.); extended to ON_PERMANENT_LEAVES_BF
  // for Lich's "when this is put into a graveyard, you lose the game" --
  // same shape, different event/payload field name.
  // event.leaver is that card as it last was on the battlefield (CR 603.10a), also for a token that is gone now
  // and for a card that went to an owner who didn't control it.
  const dyingCard = event.leaver ?? null;
  const dyingCardId = dyingCard?.iid;

  for (const who of allPlayers) {
    for (const card of state[who].bf) {
      if (!card.triggeredAbilities || card.abilitiesLost) continue;
      for (const ability of card.triggeredAbilities) {
        if (ability.trigger.event !== event.type) continue;
        if (ability.trigger.scope === 'self' && card.iid !== dyingCardId) continue;
        if (ability.trigger.scope === 'controller' && card.controller !== event.payload?.activePlayer) continue;
        if (ability.condition && !evaluateCondition(state, card, ability.condition, event.payload)) continue;
        newTriggers.push({
          triggerId: ability.id,
          sourceCardId: card.iid,
          controller: who,
          eventPayload: event.payload,
          timestamp: ts++,
        });
      }
    }
  }

  // Self-scoped death triggers on the dying card itself -- it's already off
  // the battlefield, so the loop above never sees it.
  if (dyingCard?.triggeredAbilities && !dyingCard.abilitiesLost) {
    for (const ability of dyingCard.triggeredAbilities) {
      if (ability.trigger.event !== event.type) continue;
      if (ability.trigger.scope !== 'self') continue;
      if (ability.condition && !evaluateCondition(state, dyingCard, ability.condition, event.payload)) continue;
      newTriggers.push({
        triggerId: ability.id,
        sourceCardId: dyingCard.iid,
        leaver: dyingCard,
        controller: dyingCard.controller,
        eventPayload: event.payload,
        timestamp: ts++,
      });
    }
  }

  // Emblem-sourced triggered abilities (Titania's Song / Cyclopean Tomb after
  // their source leaves the battlefield -- see docs/MECHANICS_INDEX.md). No
  // scope:'self' handling needed here -- emblems are never the direct object
  // of an event the way a dying permanent is, so only 'controller'-scoped and
  // unscoped triggers are relevant.
  for (const who of allPlayers) {
    for (const emblem of state[who]?.emblems ?? []) {
      if (!emblem.triggeredAbilities) continue;
      for (const ability of emblem.triggeredAbilities) {
        if (ability.trigger.event !== event.type) continue;
        if (ability.trigger.scope === 'controller' && emblem.controller !== event.payload?.activePlayer) continue;
        if (ability.condition && !evaluateCondition(state, emblem, ability.condition, event.payload)) continue;
        newTriggers.push({
          triggerId: ability.id,
          sourceCardId: emblem.id,
          controller: who,
          eventPayload: event.payload,
          timestamp: ts++,
        });
      }
    }
  }

  if (event.type === 'ON_CREATURE_DIES') {
    for (const who of allPlayers) {
      for (const card of state[who].bf) {
        if (card.triggered === 'sengirCounter' &&
            (state.turnState.sengirDamagedIids || []).includes(event.payload.cardId)) {
          newTriggers.push({
            triggerId: 'sengirCounter',
            sourceCardId: card.iid,
            controller: who,
            eventPayload: event.payload,
            timestamp: ts++,
          });
        }
      }
    }
  }

  if (!newTriggers.length) return state;
  // APNAP ordering: active player's triggers first
  const sorted = [
    ...newTriggers.filter(t => t.controller === state.active),
    ...newTriggers.filter(t => t.controller !== state.active),
  ];
  return { ...state, triggerQueue: [...state.triggerQueue, ...sorted.map(t => ({ ...t, event: event.type }))] };
}

// Shared snapshot-and-exile helper for the Tawnos's Coffin exile machinery
// (and Oubliette's one-shot phase-out, which reuses it with suppressed leave
// events). zMove unconditionally strips counters and cascades embedded Auras
// to their controller's graveyard whenever a permanent leaves the battlefield
// (S10) -- neither of which these cards want -- so the snapshot happens
// BEFORE zMove is called. Returns the post-exile state plus the tracking
// fields the caller writes onto its own source permanent. The
// suppressLeaveEvent option is threaded into EVERY zMove performed here (the
// creature's and each Kudzu-style aura's): Tawnos's Coffin calls with the
// default (false -- its exile leg keeps emitting ON_PERMANENT_LEAVES_BF,
// byte-identical to shipped behavior); Oubliette passes true (phasing fires
// no leave triggers). See docs/ENGINE_CONTRACT_SPEC.md.
function snapshotAndExileCreature(state, tgtC, { suppressLeaveEvent = false } = {}) {
  // SIMPLIFICATION: only the first of two fused creatures goes, with the Auras.
  if (tgtC.fusedWith) return snapshotAndExileCreature(...(s => [s, getBF(s, tgtC.iid)])(parted(state, tgtC.iid)), { suppressLeaveEvent });
  const tgtOwner = tgtC.controller;
  const counters = { ...tgtC.counters };
  // An Aura is a record on its creature and a card of its own. Both go, and both come back.
  const embeddedAuras = (tgtC.enchantments || []).map(aura => {
    const auraOnBf = getBF(state, aura.iid);
    return { kind: 'embedded', record: { ...aura }, ...(auraOnBf && { card: auraOnBf }) };
  });
  const kudzuAuras = [...state.p.bf, ...state.o.bf]
    .filter(c => c.enchantedCreatureIid === tgtC.iid)
    .map(c => ({ kind: 'kudzu', iid: c.iid, controller: c.controller }));
  const auraRecords = [...embeddedAuras, ...kudzuAuras];

  // Strip enchantments before zMove so its cascade-to-graveyard block has
  // nothing left to cascade -- the data is already captured above.
  let ns = { ...state, [tgtOwner]: { ...state[tgtOwner], bf: state[tgtOwner].bf.map(c =>
    c.iid === tgtC.iid ? { ...c, enchantments: [] } : c
  ) } };
  for (const { record } of embeddedAuras) ns = withoutAuraCard(ns, record.iid);
  ns = zMove(ns, tgtC.iid, tgtOwner, tgtOwner, "exile", { suppressLeaveEvent });
  for (const rec of kudzuAuras) {
    ns = zMove(ns, rec.iid, rec.controller, rec.controller, "exile", { suppressLeaveEvent });
  }
  return { state: ns, tracking: {
    exiledCreatureIid: tgtC.iid,
    exiledCreatureOwner: suppressLeaveEvent ? tgtOwner : tgtC.owner ?? tgtOwner, // Whose exile it is in.
    exiledCreatureCounters: counters,
    exiledAuraRecords: auraRecords,
  } };
}

// Takklemaggot: "When enchanted creature dies, that creature's controller
// chooses a creature that this card could enchant. If the player does,
// return this card to the battlefield under your control attached to that
// creature. If they don't, return this card to the battlefield under your
// control as a non-Aura enchantment..." Called from zMove's aura-cascade once
// the generic "falls off into its controller's graveyard" step has already
// run. Presents a pendingChoice (kind: 'takklemaggotReattachChoice') to the
// dying creature's controller, same "created directly, not a triggered
// ability" convention as Alchor's Tomb's colorChoice -- Takklemaggot itself
// has no triggeredAbilities entry to hang this off of, since as an embedded
// enchantments[] record it isn't a top-level battlefield permanent the
// emitEvent/triggeredAbilities scan would ever find.
// deadCreatureController: fw from the zMove call -- the player who controlled
// the creature that just died (makes the choice, and is the eventual pinger
// target if they decline). auraRecord: the embedded enchantments[] record
// (name/mod/controller/cardData) captured before it fell off.
function takklemaggotDeathTrigger(state, deadCreatureController, auraRecord) {
  const eligible = [...state.p.bf, ...state.o.bf].filter(isCre);
  const options = [
    { id: 'NONE', label: "Don't reattach (Takklemaggot becomes a pinger)" },
    ...eligible.map(c => ({ id: c.iid, label: c.name })),
  ];
  return createPendingChoice(state, {
    sourceCardId: auraRecord.iid,
    controller: deadCreatureController,
    kind: 'takklemaggotReattachChoice',
    options,
    originalController: auraRecord.controller,
    cardData: auraRecord.cardData,
    victimController: deadCreatureController,
  });
}

// Tawnos's Coffin: shared exile-return resolver. Called from three sites --
// the ON_PERMANENT_LEAVES_BF triggered ability ('tawnosCoffinReturn' case
// below), and the two untap-detection insertion points (untap-step map,
// optionalUntap choice handler) in the UNTAP phase block above. sourceCard is
// Tawnos's Coffin itself: either still live on the battlefield (untap path)
// or already departed (findLeftBattlefieldCard, leaves-bf path) -- either way
// it still carries the exiledCreatureIid/exiledCreatureOwner/
// exiledCreatureCounters/exiledAuraRecords fields set by tawnosCoffinExile.
// See docs/ENGINE_CONTRACT_SPEC.md -- Tawnos's Coffin Exile/Return.
// opts.phasing (Oubliette's 'oubliettePhaseIn'): the creature phases in
// rather than returning -- it additionally gets summoningSick: false (a
// phased-in permanent was never gone for sickness purposes, CR 702.26) and
// the log verb becomes "phases in". The default wording and behavior are
// byte-identical to shipped Tawnos's Coffin.
function tawnosCoffinReturn(state, sourceCard, opts = {}) {
  if (!sourceCard.exiledCreatureIid) return state;
  const owner = sourceCard.exiledCreatureOwner;
  const exiled = state[owner].exile.find(c => c.iid === sourceCard.exiledCreatureIid);
  const counters = sourceCard.exiledCreatureCounters || {};
  const auraRecords = sourceCard.exiledAuraRecords || [];
  const auraCards = auraRecords.filter(r => r.card).map(r => r.card);
  if (!exiled) {
    // A token doesn't come back. Its Auras have nothing to return to.
    const left = dlog(state, `${sourceCard.name}: the exiled creature is no longer in exile.`, "effect");
    return auraCards.reduce((st, aura) => ({ ...st, [aura.controller]: { ...st[aura.controller], gy: [...st[aura.controller].gy, aura] } }), left);
  }
  const embeddedAuras = auraRecords.filter(r => r.kind === 'embedded').map(r => r.record);

  let ns = zMove(state, sourceCard.exiledCreatureIid, owner, owner, "bf", { phasing: opts.phasing });
  ns = { ...ns, [owner]: { ...ns[owner], bf: ns[owner].bf.map(c =>
    c.iid === sourceCard.exiledCreatureIid
      ? { ...c, tapped: true, counters: { ...counters }, enchantments: embeddedAuras, ...(opts.phasing ? { summoningSick: false } : {}) }
      : c
  ) } };
  const returned = ns[owner].bf.find(c => c.iid === sourceCard.exiledCreatureIid);
  ns = dlog(ns, opts.phasing
    ? `${returned?.name ?? exiled.name} phases in tapped${embeddedAuras.length ? " with its Auras" : ""}.`
    : `${returned?.name ?? exiled.name} returns to the battlefield tapped${embeddedAuras.length ? " with its Auras" : ""}.`, "effect");

  for (const aura of auraCards) ns = { ...ns, [aura.controller]: { ...ns[aura.controller], bf: [...ns[aura.controller].bf, aura] } };
  // Control Magic takes a creature again that came back to its owner. One that phased in never stopped being taken.
  for (const { iid, controller } of embeddedAuras.filter(e => e.mod?.givesControl)) {
    ns = changeControl(ns, sourceCard.exiledCreatureIid, controller, { grantorIid: iid, condition: 'whileGrantorControlled' });
  }

  for (const rec of auraRecords) {
    if (rec.kind === 'kudzu') {
      ns = zMove(ns, rec.iid, rec.controller, rec.controller, "bf");
      ns = { ...ns, [rec.controller]: { ...ns[rec.controller], bf: ns[rec.controller].bf.map(c =>
        c.iid === rec.iid ? { ...c, enchantedCreatureIid: sourceCard.exiledCreatureIid } : c
      ) } };
    }
  }

  // Clear Tawnos's Coffin's own tracking fields, if it's still on the
  // battlefield (the untap-detection path). If it already left the
  // battlefield (the ON_PERMANENT_LEAVES_BF path), there's nothing to clear
  // -- its tracking fields simply stop mattering once it's gone.
  for (const w of ['p', 'o']) {
    if (ns[w].bf.some(c => c.iid === sourceCard.iid)) {
      ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c =>
        c.iid === sourceCard.iid
          ? { ...c, exiledCreatureIid: undefined, exiledCreatureOwner: undefined, exiledCreatureCounters: undefined, exiledAuraRecords: undefined }
          : c
      ) } };
    }
  }
  // CR 704.5j: single insertion point covering all 3 call sites that share
  // this helper (UNTAP-phase untap detection, the 'tawnosCoffinReturn' and
  // 'oubliettePhaseIn' resolveTriggeredEffect cases below) -- the returned/
  // phased-in creature (and any returned Kudzu-style aura) could collide with
  // a same-named legendary permanent played while it was away.
  return checkLegendRule(ns);
}

function resolveTriggeredEffect(state, sourceCard, effect, payload) {
  switch (effect.type) {
    case 'damagePlayerOfEvent':
      return hurt(state, payload.who, effect.amount, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: inferSourceType(sourceCard) });
    case 'addCounter': {
      // Map declarative counter names to the internal keys used by getPow/getTou
      const counterKey = effect.counter === '+1/+1' ? 'P1P1'
                       : effect.counter === '-1/-1' ? 'M1M1'
                       : effect.counter;
      const who = sourceCard.controller;
      const updated = state[who].bf.map(c =>
        c.iid === sourceCard.iid
          ? { ...c, counters: { ...c.counters, [counterKey]: (c.counters?.[counterKey] || 0) + effect.amount } }
          : c
      );
      return dlog(
        { ...state, [who]: { ...state[who], bf: updated } },
        `${sourceCard.name} gets a +1/+1 counter.`,
        'effect'
      );
    }
    case 'dealDamageToController': {
      const who = sourceCard.controller;
      const newLife = state[who].life - effect.amount;
      let s = { ...state, [who]: { ...state[who], life: newLife } };
      if (newLife <= 0) s = { ...s, over: { winner: who === 'p' ? 'o' : 'p', reason: `${sourceCard.name} triggered damage` } };
      return dlog(s, `${sourceCard.name} deals ${effect.amount} damage to ${who}.`, 'damage');
    }
    case 'payMana': {
      const who = sourceCard.controller;
      const cost = effect.cost;
      const pool = { ...state[who].mana };
      let canAfford = true;
      for (const [color, amount] of Object.entries(cost)) {
        if ((pool[color] || 0) < amount) { canAfford = false; break; }
      }
      if (!canAfford) {
        const newLife = state[who].life - 8;
        let s = { ...state, [who]: { ...state[who], life: newLife } };
        if (newLife <= 0) s = { ...s, over: { winner: who === 'p' ? 'o' : 'p', reason: 'Force of Nature upkeep' } };
        return dlog(s, `Force of Nature: ${who} could not pay GGGG — takes 8 damage.`, 'damage');
      }
      for (const [color, amount] of Object.entries(cost)) {
        pool[color] = pool[color] - amount;
      }
      return dlog(
        { ...state, [who]: { ...state[who], mana: pool } },
        `Force of Nature: ${who} pays GGGG.`,
        'effect'
      );
    }
    // Abu Ja'far: destroys creatures blocking or blocked by it (payload captured
    // pre-zMove in checkDeath, since the dying card's own fields are cleared by
    // the time this trigger resolves). No regeneration check -- direct zMove.
    // Adapted from Card-Forge/forge (a/abu_jafar.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'destroyCombatPartners': {
      const ids = [...(payload.blockedByIds || []), ...[payload.blockingId, ...(payload.alsoBlockingIds ?? [])].filter(Boolean)];
      let s = state;
      for (const id of ids) {
        const c = getBF(s, id);
        if (c) s = zMove(noteDestroyed(s, c, sourceCard), id, c.controller, c.controller, 'gy');
      }
      if (ids.length) s = dlog(s, `${sourceCard.name}: destroys creatures blocking or blocked by it.`, 'effect');
      return s;
    }
    // Cyclopean Mummy: moves itself from graveyard to exile after dying.
    // Adapted from Card-Forge/forge (c/cyclopean_mummy.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'exileSelfFromGY': {
      const who = ['p', 'o'].find(w => state[w].gy.some(c => c.iid === sourceCard.iid)); // Its owner's.
      if (!who) return state;
      const inGY = state[who].gy.find(c => c.iid === sourceCard.iid);
      const s = { ...state, [who]: { ...state[who], gy: state[who].gy.filter(c => c.iid !== sourceCard.iid), exile: [...(state[who].exile || []), inGY] } };
      return dlog(s, `${sourceCard.name} is exiled.`, 'effect');
    }
    // Ghazbán Ogre: control changes to whichever player has strictly more life
    // than the other (2-player simplification of "more than each other player").
    // Adapted from Card-Forge/forge (g/ghazban_ogre.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'controlToHighestLife': {
      if (state.p.life === state.o.life) return state;
      const winner = state.p.life > state.o.life ? 'p' : 'o';
      if ((getBF(state, sourceCard.iid)?.controller ?? winner) === winner) return state;
      let s = changeControl(state, sourceCard.iid, winner);
      s = dlog(s, `${sourceCard.name}: control changes to ${winner} (most life).`, 'effect');
      // CR 704.5j: this control-change is triggered-ability-driven, not routed
      // through RESOLVE_STACK's post-resolveEff check -- thread explicitly.
      return checkLegendRule(s);
    }
    // Onulet: gains its controller a fixed amount of life on death.
    // Adapted from Card-Forge/forge (o/onulet.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'gainLifeController': {
      const who = sourceCard.controller;
      return hurt(state, who, -effect.amount, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: inferSourceType(sourceCard) });
    }
    // Sol'kanar the Swamp King: "Whenever a player casts a black spell, you
    // gain 1 life." Unconditional -- no requiresChoice wrapper needed, unlike
    // Throne of Bone's optional-pay version of the same trigger.
    case 'gainLife1': {
      const who = sourceCard.controller;
      return hurt(state, who, -1, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: inferSourceType(sourceCard) });
    }
    // Soul Net: optional-cost trigger, resolved via the RESOLVE_CHOICE/pendingChoice
    // pipeline (options presented through the existing ChoiceModal UI).
    // Adapted from Card-Forge/forge (s/soul_net.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'payGenericGainLife': {
      const who = sourceCard.controller;
      const totalMana = Object.values(state[who].mana).reduce((a, b) => a + b, 0);
      if (totalMana < effect.cost) return dlog(state, `${sourceCard.name}: not enough mana to pay.`, 'effect');
      const paid = payMana(state[who].mana, String(effect.cost));
      const s = { ...state, [who]: { ...state[who], mana: paid } };
      return hurt(s, who, -effect.amount, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: inferSourceType(sourceCard) });
    }
    case 'noop':
      return state;
    // Cave People: "Whenever this creature attacks, it gets +1/-2 until end of turn."
    // Adapted from Card-Forge/forge (c/cave_people.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'pumpSelfEOT': {
      const who = sourceCard.controller;
      const s = { ...state, [who]: { ...state[who], bf: state[who].bf.map(c =>
        c.iid === sourceCard.iid
          ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: effect.power || 0, toughness: effect.toughness || 0 }] }
          : c
      ) } };
      return dlog(s, `${sourceCard.name} gets ${effect.power >= 0 ? '+' : ''}${effect.power}/${effect.toughness >= 0 ? '+' : ''}${effect.toughness} until end of turn.`, 'effect');
    }
    // Hasran Ogress: "unless you pay {2}" -- the pay branch (no further effect).
    // Adapted from Card-Forge/forge (h/hasran_ogress.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'payGenericNoEffect': {
      const who = sourceCard.controller;
      const totalMana = Object.values(state[who].mana).reduce((a, b) => a + b, 0);
      if (totalMana < effect.cost) return dlog(state, `${sourceCard.name}: not enough mana to pay.`, 'effect');
      const paid = payMana(state[who].mana, String(effect.cost));
      return dlog({ ...state, [who]: { ...state[who], mana: paid } }, `${sourceCard.name}: paid {${effect.cost}}.`, 'effect');
    }
    // Hasran Ogress: "unless you pay {2}" -- the decline branch (fixed damage,
    // routed through hurt() so it's tagged as creature-source combat-trigger damage).
    // Adapted from Card-Forge/forge (h/hasran_ogress.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'dealFixedDamageToController': {
      const who = sourceCard.controller;
      return hurt(state, who, effect.amount, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: 'creature', combat: false });
    }
    // Dingus Egg: deals damage to the controller of the land that just died.
    // Routed through hurt() with an artifact-source meta tag so it's counted by
    // Reverse Polarity and eligible for Martyrs of Korlis redirection.
    // Adapted from Card-Forge/forge (d/dingus_egg.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'damagePermanentControllerFromArtifact': {
      const who = payload.previousController;
      if (!who) return state;
      return hurt(state, who, effect.amount, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: 'artifact', combat: false });
    }
    // Ball Lightning: "At the beginning of the end step, sacrifice this creature."
    // Nobody can sacrifice what they don't control, so nothing happens if somebody else took it since.
    case 'sacrificeSelf': {
      const who = payload.abilityController;
      if (!state[who].bf.some(c => c.iid === sourceCard.iid)) return state;
      const s = { ...state, turnState: { ...state.turnState, sacrificedIids: [...(state.turnState.sacrificedIids || []), sourceCard.iid] } };
      return dlog(zMove(s, sourceCard.iid, who, who, "gy"), `${sourceCard.name} is sacrificed.`, 'death');
    }
    // Khabál Ghoul: "put a +1/+1 counter for each creature that died this turn."
    // Adapted from Card-Forge/forge (k/khabal_ghoul.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'addCounterEqualToCreatureDeaths': {
      const who = sourceCard.controller;
      const amount = (state.turnState.creaturesDiedThisTurn || []).length;
      if (amount === 0) return state;
      const s = { ...state, [who]: { ...state[who], bf: state[who].bf.map(c =>
        c.iid === sourceCard.iid ? { ...c, counters: { ...c.counters, P1P1: (c.counters?.P1P1 || 0) + amount } } : c
      ) } };
      return dlog(s, `${sourceCard.name} gets ${amount} +1/+1 counter${amount === 1 ? '' : 's'} (creatures died this turn).`, 'effect');
    }
    // Living Artifact: "put that many vitality counters on this Aura" -- amount
    // comes from the ON_PLAYER_DAMAGED payload, not a computed board count.
    // Adapted from Card-Forge/forge (l/living_artifact.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'addVitalityCounters': {
      const who = sourceCard.controller;
      const amount = payload.amount || 0;
      if (amount <= 0) return state;
      const s = { ...state, [who]: { ...state[who], bf: state[who].bf.map(c =>
        c.iid === sourceCard.iid ? { ...c, counters: { ...c.counters, VITALITY: (c.counters?.VITALITY || 0) + amount } } : c
      ) } };
      return dlog(s, `${sourceCard.name} gets ${amount} vitality counter${amount === 1 ? '' : 's'}.`, 'effect');
    }
    // Blight: "When enchanted land becomes tapped, destroy it." A ONE-TIME trigger
    // (unlike Relic Bind/Psychic Venom's "whenever") -- destroying the host also
    // removes Blight itself as a state-based consequence (an Aura with no legal
    // host), so no explicit cleanup of Blight is needed here; the existing
    // SBA/enchantment-cleanup sweep handles it.
    // Adapted from Card-Forge/forge (b/blight.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'blightDestroyHost': {
      const hostIid = sourceCard.enchantedLandIid;
      const hostOwner = ['p','o'].find(w => state[w].bf.some(c => c.iid === hostIid));
      if (!hostOwner) return state;
      return destroyLand(state, hostIid, "", { message: "Blight destroys the enchanted land." });
    }
    // Kudzu: "When enchanted land becomes tapped, destroy it. That land's controller may attach this Aura to a land
    // of their choice." The AI puts it on a land of the player's, or on none.
    case 'kudzuSpread': {
      const host = getBF(state, sourceCard.enchantedLandIid);
      if (!host || !getBF(state, sourceCard.iid)) return state;
      // Blight of Spectral Chaos: "If that land's controller controls any lands that share a basic land type with the
      // land that was destroyed, attach Blight to one of those lands of that player's choice."
      const spreadsTo = sourceCard.spreadsAlike && { who: host.controller, types: BASIC_LAND_TYPES.filter(type => isLandOf(host, type)) };
      const s = altered(destroyLand(state, host.iid, sourceCard.name), sourceCard.iid, () => (spreadsTo ? { spreadsTo } : {}));
      if (getBF(s, host.iid)) return s; // Pyramids kept it.
      const hosts = kudzuHosts(s, getBF(s, sourceCard.iid));
      if (host.controller === 'p' && hosts.length) return queueUpkeepChoice(s, { cardName: sourceCard.name, handlerKey: 'kudzuSpread', iid: sourceCard.iid });
      return attachKudzu(s, sourceCard.iid, spreadsTo ? hosts.find(c => c.tapped) ?? hosts[0] : worstLandToLose(hosts.filter(c => c.controller === 'p')));
    }
    // Psychic Venom: "Whenever enchanted land becomes tapped, this Aura deals
    // 2 damage to that land's controller."
    // Adapted from Card-Forge/forge (p/psychic_venom.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'psychicVenomDamage': {
      const hostIid = sourceCard.enchantedLandIid;
      const hostOwner = ['p','o'].find(w => state[w].bf.some(c => c.iid === hostIid));
      if (!hostOwner) return state;
      const s = hurt(state, hostOwner, 2, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: 'enchantment' });
      return dlog(s, `Psychic Venom deals 2 damage to ${hostOwner === 'p' ? 'you' : 'opponent'}.`, 'damage');
    }
    // Relic Bind: "Whenever enchanted artifact becomes tapped, choose one --
    // deal 1 damage to target player, or target player gains 1 life." No
    // planeswalkers implemented in this engine (scope-appropriate simplification
    // of "target player or planeswalker" -- see docs/SYSTEMS.md).
    // SIMPLIFICATION: "target player" has no further target-selection step here
    // -- this engine's triggered-ability infrastructure (requiresChoice: a fixed
    // options list resolved immediately from the event payload; requiresTarget:
    // a battlefield-permanent picker only) does not compose a "pick a mode, then
    // pick a player" flow, and building a parallel targeting mechanism for this
    // one card was explicitly out of scope for this pass. Following the same
    // 2-player convention already used by Jihad/The Rack/Black Vise (hardcoded
    // "opponent of controller" rather than a live picker), the damage mode
    // targets the artifact's controller (always Relic Bind's controller's
    // opponent, since Relic Bind can only enchant an opponent's artifact) and
    // the lifegain mode targets Relic Bind's own controller.
    // Adapted from Card-Forge/forge (r/relic_bind.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'relicBindDamage': {
      const hostIid = sourceCard.enchantedArtifactIid;
      const hostOwner = ['p','o'].find(w => state[w].bf.some(c => c.iid === hostIid));
      if (!hostOwner) return state;
      const s = hurt(state, hostOwner, 1, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: 'enchantment' });
      return dlog(s, `Relic Bind deals 1 damage to ${hostOwner === 'p' ? 'you' : 'opponent'}.`, 'damage');
    }
    case 'relicBindLifegain': {
      const who = sourceCard.controller;
      const s = hurt(state, who, -1, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: 'enchantment' });
      return dlog(s, `Relic Bind: ${who} gains 1 life.`, 'effect');
    }
    // Artifact Possession: "Whenever enchanted artifact becomes tapped or a
    // player activates an ability of enchanted artifact without {T} in its
    // activation cost, this Aura deals 2 damage to that artifact's
    // controller." Shared by both the ON_TAP and ON_ABILITY_ACTIVATED_NO_TAP
    // triggers (tap centralization Phase 2).
    // Adapted from Card-Forge/forge (a/artifact_possession.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'artifactPossessionDamage': {
      const hostIid = sourceCard.enchantedArtifactIid;
      const hostOwner = ['p','o'].find(w => state[w].bf.some(c => c.iid === hostIid));
      if (!hostOwner) return state;
      const s = hurt(state, hostOwner, 2, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: 'enchantment' });
      return dlog(s, `Artifact Possession deals 2 damage to ${hostOwner === 'p' ? 'you' : 'opponent'}.`, 'damage');
    }
    // Haunting Wind: "Whenever an artifact becomes tapped or a player
    // activates an artifact's ability without {T} in its activation cost,
    // this enchantment deals 1 damage to that artifact's controller." Not
    // host-scoped (plain Enchantment, not an Aura) -- fires for ANY artifact,
    // including one controlled by Haunting Wind's own controller.
    // Adapted from Card-Forge/forge (h/haunting_wind.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'hauntingWindDamage': {
      const targetOwner = payload.controller;
      const s = hurt(state, targetOwner, 1, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: 'enchantment' });
      return dlog(s, `Haunting Wind deals 1 damage to ${targetOwner === sourceCard.controller ? 'its controller' : "its controller's opponent"}.`, 'damage');
    }
    // Powerleech: "Whenever an artifact an opponent controls becomes tapped
    // or an opponent activates an artifact's ability without {T} in its
    // activation cost, you gain 1 life." Opponent-only, enforced by the
    // affectedPermanentIsOpponentArtifact condition, not here.
    // Adapted from Card-Forge/forge (p/powerleech.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'powerleechLifeGain': {
      const who = sourceCard.controller;
      const s = hurt(state, who, -1, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: 'enchantment' });
      return dlog(s, `Powerleech: ${who === 'p' ? 'you gain' : 'opponent gains'} 1 life.`, 'life');
    }
    // Osai Vultures: "put a carrion counter on this creature" -- ONE counter
    // per end step regardless of how many creatures died (ruling: "Only gets
    // one counter per turn, not one per creature"), unlike Khabál Ghoul/
    // Scavenging Ghoul's per-death count below.
    // Adapted from Card-Forge/forge (o/osai_vultures.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'addCarrionCounterIfDeath': {
      if (!(state.turnState.creaturesDiedThisTurn || []).length) return state;
      const who = sourceCard.controller;
      const s = { ...state, [who]: { ...state[who], bf: state[who].bf.map(c =>
        c.iid === sourceCard.iid ? { ...c, counters: { ...c.counters, CARRION: (c.counters?.CARRION || 0) + 1 } } : c
      ) } };
      return dlog(s, `${sourceCard.name} gets a carrion counter.`, 'effect');
    }
    // Scavenging Ghoul: "put a corpse counter on this creature for each
    // creature that died this turn" -- same per-death shape as Khabál Ghoul's
    // addCounterEqualToCreatureDeaths above, writing CORPSE instead of P1P1.
    // Adapted from Card-Forge/forge (s/scavenging_ghoul.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'addCorpseCounterEqualToCreatureDeaths': {
      const who = sourceCard.controller;
      const amount = (state.turnState.creaturesDiedThisTurn || []).length;
      if (amount === 0) return state;
      const s = { ...state, [who]: { ...state[who], bf: state[who].bf.map(c =>
        c.iid === sourceCard.iid ? { ...c, counters: { ...c.counters, CORPSE: (c.counters?.CORPSE || 0) + amount } } : c
      ) } };
      return dlog(s, `${sourceCard.name} gets ${amount} corpse counter${amount === 1 ? '' : 's'} (creatures died this turn).`, 'effect');
    }
    // Urza's Miter: optional-cost trigger that draws a card instead of gaining life.
    // Adapted from Card-Forge/forge (u/urzas_miter.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'payGenericDrawCard': {
      const who = sourceCard.controller;
      const totalMana = Object.values(state[who].mana).reduce((a, b) => a + b, 0);
      if (totalMana < effect.cost) return dlog(state, `${sourceCard.name}: not enough mana to pay.`, 'effect');
      const paid = payMana(state[who].mana, String(effect.cost));
      const s = { ...state, [who]: { ...state[who], mana: paid } };
      return drawD(s, who);
    }
    // Spiritual Sanctuary: fires for each player's upkeep, using the upkeep
    // event's activePlayer (not sourceCard.controller) as the life-gain recipient.
    // Adapted from Card-Forge/forge (s/spiritual_sanctuary.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'gainLifeIfControlsPlains': {
      const who = payload.activePlayer;
      if (!who || !state[who].bf.some(c => isLandOf(c, 'Plains'))) return state;
      return hurt(state, who, -1, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: inferSourceType(sourceCard) });
    }
    // El-Hajjâj: "Whenever this creature deals damage, you gain that much life."
    // Adapted from Card-Forge/forge (e/el_hajjaj.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'gainLifeEqualToDamageDealt': {
      const amount = payload.amount ?? 0;
      if (amount <= 0) return state;
      return hurt(state, sourceCard.controller, -amount, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: inferSourceType(sourceCard) });
    }
    // Personal Incarnation: "When this creature dies, its owner loses half
    // their life, rounded up."
    // Adapted from Card-Forge/forge (p/personal_incarnation.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'loseHalfLifeRoundedUp': {
      const who = sourceCard.owner ?? sourceCard.controller;
      return loseLife(state, who, Math.ceil(state[who].life / 2), sourceCard.name);
    }
    // Lich: "When this enchantment is put into a graveyard from the
    // battlefield, you lose the game."
    // Adapted from Card-Forge/forge (l/lich.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'losesGameController': {
      const who = sourceCard.controller;
      return { ...state, over: { winner: who === 'p' ? 'o' : 'p', reason: `${sourceCard.name} left the battlefield` } };
    }
    // Nafs Asp: "Whenever this creature deals damage to a player, that player
    // loses 1 life at the beginning of their next draw step unless they pay
    // {1} before that draw step." Queues a counter consumed at PHASE.DRAW.
    // Adapted from Card-Forge/forge (n/nafs_asp.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'queueDrainAtNextDraw': {
      const target = payload.targetId;
      if (target !== 'p' && target !== 'o') return state;
      return { ...state, [target]: { ...state[target], pendingDrainAtNextDraw: (state[target].pendingDrainAtNextDraw || 0) + 1 } };
    }
    // Rukh Egg: "When this creature dies, create a 4/4 red Bird creature token
    // with flying at the beginning of the next end step." Queued here since
    // sourceCard is already off the battlefield; drained by PHASE.END.
    // Adapted from Card-Forge/forge (r/rukh_egg.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'queueEndStepToken': {
      return { ...state, pendingEndStepTokens: [...(state.pendingEndStepTokens || []), { tokenId: effect.tokenId, count: effect.count, controller: sourceCard.controller }] };
    }
    // The Fallen: "deals 1 damage to each opponent it has dealt damage to
    // this game." Records the damaged player onto the card instance
    // (merged, never overwritten) so theFallenUpkeep can read it back later.
    // Adapted from Card-Forge/forge (t/the_fallen.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'theFallenRecordDamage': {
      const who = sourceCard.controller;
      const target = payload.who;
      if (target !== 'p' && target !== 'o') return state;
      return { ...state, [who]: { ...state[who], bf: state[who].bf.map(c =>
        c.iid === sourceCard.iid ? { ...c, hasDamagedPlayers: { ...c.hasDamagedPlayers, [target]: true } } : c
      ) } };
    }
    // Dance of Many: "When the token leaves the battlefield, sacrifice Dance
    // of Many." sourceCard here is the token as it last was.
    case 'danceOfManySacrificeSource': {
      const doManyIid = sourceCard.sourceIid;
      if (!doManyIid) return state;
      const doMany = getBF(state, doManyIid);
      if (!doMany) return state;
      const who = doMany.controller;
      return zMove(state, doManyIid, who, who, 'gy');
    }
    // Dance of Many: "When Dance of Many leaves the battlefield, exile the
    // token." sourceCard here is the just-departed Dance of Many, found via
    // findLeftBattlefieldCard (a normal, non-token permanent, so this path
    // works correctly), still carrying its linkedTokenIid.
    // Adapted from Card-Forge/forge (d/dance_of_many.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'danceOfManyExileToken': {
      const tokenIid = sourceCard.linkedTokenIid;
      if (!tokenIid) return state;
      const token = getBF(state, tokenIid);
      if (!token) return state;
      const who = token.controller;
      return zMove(state, tokenIid, who, who, 'exile');
    }
    // Hazezon Tamar: "When Hazezon Tamar leaves the battlefield, exile all
    // Sand Warriors." sourceCard here is the just-departed Hazezon Tamar,
    // found via findLeftBattlefieldCard (a normal, non-token permanent).
    // Adapted from Card-Forge/forge (h/hazezon_tamar.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'hazezonTamarExileSandWarriors': {
      const who = sourceCard.controller;
      const warriors = state[who].bf.filter(x => x.isToken && x.sourceIid === sourceCard.iid);
      let s = state;
      for (const t of warriors) s = zMove(s, t.iid, who, who, 'exile');
      if (warriors.length) s = dlog(s, `${sourceCard.name} leaves the battlefield -- exiles all its Sand Warrior tokens.`, 'effect');
      return s;
    }
    // Raging River: "Whenever one or more creatures you control attack, each
    // defending player divides all creatures without flying they control into
    // 'left' and 'right' piles. Then, for each attacking creature you control,
    // choose 'left' or 'right.'"
    // Adapted from Card-Forge/forge (r/raging_river.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    // DEVIATION: only the first River trigger per combat applies (turnState.riverAppliedThisCombat latch).
    case 'ragingRiverDivide': {
      // Guard: must be the River controller's attack.
      if (payload.attackingPlayer !== sourceCard.controller) return state;
      // Guard: already applied once this combat.
      if (state.turnState.riverAppliedThisCombat) return state;
      // Guard: no pending divisions or siding yet.
      if (state.pendingRiverDivide || state.pendingRiverSides) return state;

      const defender = payload.attackingPlayer === 'p' ? 'o' : 'p';
      const nonFlyers = state[defender].bf.filter(c => !hasKw(c, KEYWORDS.FLYING.id, state));

      if (!nonFlyers.length) {
        // No non-flying defenders: all attackers get 'left' side, latch is set.
        let s = state;
        for (const aiid of s.attackers) {
          s = { ...s, [s.active]: { ...s[s.active], bf: s[s.active].bf.map(c =>
            c.iid === aiid ? { ...c, riverSide: 'left' } : c
          ) } };
        }
        s = { ...s, turnState: { ...s.turnState, riverAppliedThisCombat: true } };
        return dlog(s, `Raging River: no non-flying defenders -- all attackers sided left.`, 'effect');
      }

      // Suspend with pending division for defender to choose piles.
      return { ...state, pendingRiverDivide: { defender, nonFlyerIids: nonFlyers.map(c => c.iid), attackingPlayer: payload.attackingPlayer } };
    }
    // Marsh Viper / Pit Scorpion / Serpent Generator's Snake token: "Whenever
    // this creature deals damage to a player, that player gets N poison
    // counter(s)." A player with poisonLimit (10) or more poison counters loses.
    // Adapted from Card-Forge/forge (m/marsh_viper.txt, p/pit_scorpion.txt,
    // s/serpent_generator.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'grantPoisonCounters': {
      const target = payload.targetId;
      if (target !== 'p' && target !== 'o') return state;
      const amount = effect.amount ?? 1;
      return dlog(
        { ...state, [target]: { ...state[target], poisonCounters: (state[target].poisonCounters || 0) + amount } },
        `${sourceCard.name} gives ${target} ${amount} poison counter(s).`,
        'effect'
      );
    }
    // Nicol Bolas: "Whenever this creature deals damage to an opponent, that
    // player discards their hand." Same ON_DAMAGE_DEALT + selfIsDamageSourceToPlayer
    // generic trigger pipeline as Marsh Viper/Pit Scorpion's grantPoisonCounters
    // above; the discard-per-card loop mirrors Wheel of Fortune's (see
    // case "wheelOfFortune" in resolveEff), just with no redraw.
    case 'discardHandOnDamage': {
      const target = payload.targetId;
      if (target !== 'p' && target !== 'o') return state;
      let s = state;
      for (const hc of s[target].hand) { s = discardCard(s, target, hc.iid, { cause: 'effect', sourceName: sourceCard.name }); }
      return dlog(s, `${sourceCard.name}: ${target} discards their hand.`, 'effect');
    }
    // Hypnotic Specter: "that player discards a card at random."
    case 'discardAtRandom': {
      const { who } = payload;
      if (!state[who].hand.length) return state;
      const lost = pickRandom(state[who].hand);
      return dlog(discardCard(state, who, lost.iid, { cause: 'effect', sourceName: sourceCard.name }), `${who} discards ${lost.name}.`, 'effect');
    }
    // Su-Chi: "add {C}{C}{C}{C}." It burns like any other mana if nobody uses it.
    case 'addManaController': {
      const who = sourceCard.controller;
      const mana = { ...state[who].mana };
      for (const m of effect.mana) mana[m] = (mana[m] || 0) + 1;
      return dlog({ ...state, [who]: { ...state[who], mana } }, `${sourceCard.name} adds ${effect.mana}.`, 'mana');
    }
    // Mana Crypt: "flip a coin. If you lose the flip, this artifact deals 3 damage to you."
    case 'flipOrDamageController': {
      if (flipCoin()) return dlog(state, `${sourceCard.name}: the flip is won.`, 'effect');
      return hurt(state, sourceCard.controller, effect.amount, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: inferSourceType(sourceCard) });
    }
    // Verduran Enchantress: "you may draw a card."
    case 'drawCardController':
      return drawD(state, sourceCard.controller);
    // Vesuvan Doppelganger's upkeep re-copy. payload.tgtC is attached by the
    // RESOLVE_TRIGGER_TARGET action (see below) once the controller picks a
    // fresh target creature -- this is the first triggered ability in the
    // codebase to prompt for a battlefield target at trigger-resolution time
    // rather than from a fixed option list (see ability.requiresTarget in
    // resolveTrigger). Uses the same applyPermanentCopy helper as the ETB
    // copy and Copy Artifact; since sourceCard is already on the battlefield,
    // applyPermanentCopy takes the merge-in-place path, preserving iid,
    // counters, and battlefield state (tapped/damage/etc.). This ability comes
    // along as one of the copy's ownAbilities.
    // Adapted from Card-Forge/forge (v/vesuvan_doppelganger.txt), GPL-3.0.
    // See THIRD_PARTY_NOTICES.md.
    case 'vesuvanRecopy': {
      const tgtC = payload?.tgtC;
      if (!tgtC || !isCre(tgtC)) return dlog(state, `${sourceCard.name} fizzles -- no legal creature target.`, 'effect');
      const { state: ns, copied } = applyPermanentCopy(state, sourceCard.iid, tgtC, COPIERS.vesuvanEtbCopy);
      // As or no longer as Zombie Master, it changes what other permanents can do.
      return dlog(recomputeTypeEffects(ns), `${sourceCard.name} becomes a copy of ${copied.name}.`, 'effect');
    }
    // Changeling and Mimic
    case 'reform':
      return askLater(state, 'reform', { iid: sourceCard.iid, as: effect.as });
    // Battering Ram: "at the beginning of combat on your turn, this creature
    // gains banding until end of combat." Stored as a scope:'combat' eotBuff
    // so it's stripped at PHASE.COMBAT_END rather than lingering to CLEANUP
    // (see the scope:'combat' handling there).
    // Adapted from Card-Forge/forge (b/battering_ram.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'grantBandingUntilEndOfCombat': {
      const who = sourceCard.controller;
      const s = { ...state, [who]: { ...state[who], bf: state[who].bf.map(c =>
        c.iid === sourceCard.iid
          ? { ...c, eotBuffs: [...(c.eotBuffs || []), { keywords: [KEYWORDS.BANDING.id], scope: 'combat' }] }
          : c
      ) } };
      return dlog(s, `${sourceCard.name} gains banding until end of combat.`, 'effect');
    }
    // Nalathni Dragon: "if this ability has been activated four or more times
    // this turn, sacrifice this creature at the beginning of the next end
    // step." turnState.activationCounts is incremented by nalathniDragonPump
    // (see resolveEff) and checked by the activationCountAtLeast condition
    // below. NOTE: Dragon Whelp has the identical printed ability
    // ("{R}: +1/+0... activated four or more times...") but its cards.js
    // entry still routes through the generic pumpPower/pumpPowerEOT effect
    // with no activation counting -- a pre-existing gap, out of scope here
    // (not one of this batch's 4 cards); a future batch could point it at
    // nalathniDragonPump/this trigger instead.
    // Adapted from Card-Forge/forge (n/nalathni_dragon.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'nalathniDragonSacrifice': {
      const current = getBF(state, sourceCard.iid);
      if (!current) return state;
      const who = current.controller;
      const s = zMove(state, current.iid, who, who, 'gy');
      return dlog(s, `${sourceCard.name} is sacrificed (activated four or more times this turn).`, 'effect');
    }
    // Titania's Song: "If this enchantment leaves the battlefield, this effect
    // continues until end of turn." Creates an endOfTurn emblem carrying the
    // same globalTypeEffect the card itself had while on the battlefield --
    // consumed by layers.js collectEffects step 14b.
    // Adapted from Card-Forge/forge (t/titanias_song.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'titaniasSongPersist': {
      const who = sourceCard.controller;
      const emblem = {
        id: makeId(),
        source: 'titanias_song',
        name: "Titania's Song (emblem)",
        controller: who,
        duration: 'endOfTurn',
        enterTs: Date.now(),
        globalTypeEffect: sourceCard.globalTypeEffect,
      };
      return dlog(
        { ...state, [who]: { ...state[who], emblems: [...(state[who].emblems ?? []), emblem] } },
        "Titania's Song leaves the battlefield -- its effect continues until end of turn.",
        'effect'
      );
    }
    // Tawnos's Coffin: "When this artifact leaves the battlefield or becomes
    // untapped, return that exiled card..." This is the leaves-bf half of the
    // return trigger (scope:'self' on ON_PERMANENT_LEAVES_BF); sourceCard here
    // is the just-departed Coffin, found via findLeftBattlefieldCard, still
    // carrying its exiledCreatureIid/exiledCreatureOwner/exiledCreatureCounters/
    // exiledAuraRecords tracking fields. Shared with the two untap-detection
    // insertion points via the tawnosCoffinReturn() helper above. See
    // docs/ENGINE_CONTRACT_SPEC.md -- Tawnos's Coffin Exile/Return.
    case 'tawnosCoffinReturn': {
      return tawnosCoffinReturn(state, sourceCard);
    }
    // Oubliette: "target creature phases out until this enchantment leaves
    // the battlefield. Tap that creature as it phases in this way." The
    // leaves-bf half of the one-shot phasing pair ('oubliettePhaseOut' in
    // resolveEff). Delegates to the shared return helper with phasing
    // semantics: tapped, NOT summoning sick, "phases in" log wording.
    // Adapted from Card-Forge/forge (o/oubliette.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'oubliettePhaseIn': {
      return tawnosCoffinReturn(state, sourceCard, { phasing: true });
    }
    // Cyclopean Tomb: "When this artifact is put into a graveyard from the
    // battlefield, at the beginning of each of your upkeeps for the rest of
    // the game, remove all mire counters..." sourceCard here is the
    // just-departed Tomb, found via findLeftBattlefieldCard, still carrying
    // its accumulated mireLandIids.
    // Adapted from Card-Forge/forge (c/cyclopean_tomb.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'createCyclopeanTombEmblem': {
      const who = sourceCard.controller;
      const emblem = {
        id: makeId(),
        source: 'cyclopean_tomb',
        name: 'Cyclopean Tomb (emblem)',
        controller: who,
        duration: 'permanent',
        mireLandIids: sourceCard.mireLandIids || [],
        mireRemovedIids: [],
        triggeredAbilities: [{ id: 'cyclopean_tomb_emblem_upkeep', trigger: { event: 'ON_UPKEEP_START', scope: 'controller' }, effect: { type: 'cyclopeanTombRemoveMire' } }],
      };
      return dlog(
        { ...state, [who]: { ...state[who], emblems: [...(state[who].emblems ?? []), emblem] } },
        'Cyclopean Tomb is put into a graveyard -- its mire effect persists for the rest of the game.',
        'effect'
      );
    }
    // Cyclopean Tomb's persistent upkeep effect, firing from its own emblem
    // (sourceCard here is an emblem object, not a card -- found via findEmblem
    // in resolveTrigger). Picks the next mire-landed land not yet cleared by
    // this specific instance, removes all its mire counters. Once
    // mireLandIids is exhausted, this is permanently a harmless no-op --
    // matching the real card's behavior of persisting forever. recomputeTypeEffects
    // is called explicitly since this pipeline (emitEvent -> processTriggerQueue,
    // invoked from ADVANCE_PHASE's UPKEEP block) has no automatic recompute
    // afterward the way RESOLVE_STACK does.
    // Adapted from Card-Forge/forge (c/cyclopean_tomb.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'cyclopeanTombRemoveMire': {
      const emblem = sourceCard;
      const next = (emblem.mireLandIids || []).find(iid => !(emblem.mireRemovedIids || []).includes(iid));
      if (!next) return state;
      const who = emblem.controller;
      // The mired land can belong to either player (Cyclopean Tomb targets
      // "target non-Swamp land", not "target land you control") -- find
      // whichever side actually has it rather than assuming the emblem
      // controller's own battlefield.
      const landSide = state.p.bf.some(c => c.iid === next) ? 'p'
                      : state.o.bf.some(c => c.iid === next) ? 'o'
                      : null;
      let ns = state;
      if (landSide) {
        ns = { ...ns, [landSide]: { ...ns[landSide], bf: ns[landSide].bf.map(c =>
          c.iid === next ? { ...c, counters: { ...c.counters, MIRE: 0 } } : c
        ) } };
      }
      ns = {
        ...ns,
        [who]: {
          ...ns[who],
          emblems: ns[who].emblems.map(e => e.id === emblem.id ? { ...e, mireRemovedIids: [...(e.mireRemovedIids || []), next] } : e),
        },
      };
      ns = recomputeTypeEffects(ns);
      return dlog(ns, "Cyclopean Tomb's mire effect removes all mire counters from a land.", 'effect');
    }
    default:
      console.warn(`[DuelCore] Unknown triggered effect type: ${effect.type}`);
      return state;
  }
}

// applyRegrowthReturn/applyRegrowthCreatureReturn: the actual "move this
// graveyard card to hand" effect shared by Regrowth's (and Adun Oakenshield's)
// two arrival paths for the chosen card -- a directly-passed tgt (case
// "regrowth"/"regrowthCreature" above) or a resolved gyCardChoice pendingChoice
// (RESOLVE_CHOICE below). Extracted so neither path duplicates the zMove/dlog call.
function applyRegrowthReturn(ns, iid, caster) {
  const gyCard = ns[caster].gy.find(c => c.iid === iid);
  if (!gyCard) return ns;
  ns = zMove(ns, gyCard.iid, caster, caster, "hand");
  return dlog(ns, `Regrowth returns ${gyCard.name}.`, "effect");
}

function applyRegrowthCreatureReturn(ns, iid, caster, cardName) {
  const gyCard = ns[caster].gy.find(c => c.iid === iid && isCre(c));
  if (!gyCard) return ns;
  ns = zMove(ns, gyCard.iid, caster, caster, "hand");
  return dlog(ns, `${cardName} returns ${gyCard.name} to hand.`, "effect");
}

function applyHellsCaretakerReturn(ns, iid, caster, cardName) {
  const gyCard = ns[caster].gy.find(c => c.iid === iid && isCre(c));
  if (!gyCard) return ns;
  ns = zMove(ns, gyCard.iid, caster, caster, "bf");
  return dlog(ns, `${cardName} returns ${gyCard.name} to the battlefield.`, "effect");
}

// createPendingChoice: the single place that sets state.pendingChoice. Callable
// from resolveTrigger() (triggered abilities) or directly from resolveEff()
// (e.g. Alchor's Tomb's color choice, which has no triggered ability at all).
// `kind` tags how RESOLVE_CHOICE should resolve the answer -- see that case.
function createPendingChoice(state, { sourceCardId, controller, options, kind = 'triggered_ability_choice', ...extra }) {
  return {
    ...state,
    pendingChoice: {
      id: `choice_${sourceCardId}_${makeId()}`,
      kind,
      sourceCardId,
      controller,
      options,
      required: true,
      ...extra,
    },
  };
}

// Chain Lightning: `who` may pay `card.copyFor` for a copy of the spell that just resolved, with a target of their
// choice. The answer says both: 'NO', or the copy's target. It isn't asked without two sources of mana.
function offerCopy(state, item, who) {
  const mana = Object.values(state[who].mana).reduce((sum, n) => sum + n, 0) + state[who].bf.filter(c => !c.tapped && (isLand(c) || c.activated?.effect?.startsWith('addMana'))).length;
  if (state.over || mana < item.card.copyFor.length) return state;
  const foe = who === 'p' ? 'o' : 'p';
  const effect = { type: 'payGenericForCopy', cost: item.card.copyFor };
  const copied = { ...item.card, controller: who };
  const targets = [
    { id: foe, label: 'Your opponent' },
    ...[...state[foe].bf, ...state[who].bf].filter(c => isCre(c) && !isProtectedFromSource(c, copied, state))
      .map(c => ({ id: c.iid, label: `${c.name}${c.controller === who ? ' (yours)' : ''}` })),
    { id: who, label: 'You' },
  ];
  return createPendingChoice(state, {
    kind: 'copyOffer', controller: who, sourceCardId: item.card.iid, spell: item,
    prompt: `Pay ${item.card.copyFor} to copy ${item.card.name}? Choose the copy's target`,
    options: [{ id: 'NO', label: "Don't copy it" }, ...targets.map(t => ({ ...t, effect }))],
  });
}

// Natural Selection: asks which of the looked-at cards goes on top, then which goes
// next. `placed` holds the iids picked so far. See RESOLVE_CHOICE's libraryOrder.
function askLibraryOrder(state, { cardName, sourceCardId, who, looked, placed }) {
  const left = state[who].lib.slice(0, looked).filter(c => !placed.includes(c.iid));
  return createPendingChoice(state, {
    kind: 'libraryOrder', controller: 'p', cardName, sourceCardId, who, looked, placed,
    prompt: `${cardName}: which card goes ${placed.length ? 'next' : 'on top'}?`,
    options: [
      ...left.map(c => ({ id: c.iid, label: c.name })),
      ...(placed.length ? [] : [{ id: 'SHUFFLE', label: 'Shuffle the library' }]),
    ],
  });
}

// Balance: lands first, then hands, then creatures. The player chooses what to
// give up, so this stops with a prompt and is called again from the answer. The
// player with more is the only one who loses anything at a stage, so the count to
// match never changes in between. The AI's own losses stay automatic.
const BALANCE_STAGES = ["land", "hand", "creature"];
function balanceFrom(state, stage) {
  let ns = state;
  for (const what of BALANCE_STAGES.slice(BALANCE_STAGES.indexOf(stage))) {
    const has = w => (what === "hand" ? ns[w].hand : ns[w].bf.filter(what === "land" ? isLand : isCre));
    const keep = Math.min(has("p").length, has("o").length);
    const lose = (w, c) => (what === "hand"
      ? discardCard(ns, w, c.iid, { cause: 'effect', sourceName: "Balance" })
      : zMove(ns, c.iid, w, w, "gy"));
    for (const c of has("o").slice(keep)) ns = lose("o", c);
    const excess = has("p").length - keep;
    if (excess > 0 && keep > 0) {
      if (what === "hand") return { ...ns, pendingCleanupDiscard: { controller: "p", count: excess, sourceName: "Balance", thenBalance: "creature" } };
      return createPendingChoice(ns, {
        sourceCardId: "balance",
        controller: "p",
        kind: "balanceSacrifice",
        stage: what,
        prompt: `Balance: sacrifice a ${what}, ${excess} to go`,
        options: has("p").map(c => ({ id: c.iid, label: c.name })),
      });
    }
    // Nothing to choose when everything goes.
    for (const c of has("p").slice(keep)) ns = lose("p", c);
  }
  return dlog(checkDeath(ns), "Balance: permanents and hands equalized.", "effect");
}

// Finds an emblem by id on either player (Titania's Song / Cyclopean Tomb
// persistent effects -- see docs/MECHANICS_INDEX.md).
function findEmblem(state, id) {
  for (const who of ['p', 'o']) {
    const found = (state[who]?.emblems ?? []).find(e => e.id === id);
    if (found) return found;
  }
  return null;
}

function resolveTrigger(state, inst) {
  const allBf = [...state.p.bf, ...state.o.bf];
  const sourceCard = inst.leaver ?? allBf.find(c => c.iid === inst.sourceCardId)
    ?? findLeftBattlefieldCard(state, inst.sourceCardId)
    ?? findEmblem(state, inst.sourceCardId)
    ?? inst.card; // As it was when this went on the stack: a token, or a card that is back in a hand.
  if (!sourceCard?.triggeredAbilities) return state;
  const ability = sourceCard.triggeredAbilities.find(a => a.id === inst.triggerId);
  if (!ability) return state;

  if (ability.requiresChoice) {
    // Suspend queue and present choice to the controlling player
    return {
      ...createPendingChoice(state, {
        sourceCardId: inst.sourceCardId,
        controller: inst.controller,
        options: ability.effect.options,
        kind: 'triggered_ability_choice',
      }),
      // Re-insert at front so it is re-resolved once the choice is made
      triggerQueue: [inst, ...state.triggerQueue],
    };
  }

  if (ability.requiresTarget) {
    // Suspend queue and prompt the controller to click a fresh battlefield
    // target, same suspend/re-insert shape as requiresChoice above but for a
    // permanent target instead of a fixed option list. RESOLVE_TRIGGER_TARGET
    // (below) resumes it. The UI side extends the existing cast/activate
    // targeting flow (castFlow kind:'trigger' in useDuelController.ts) rather
    // than a parallel targeting mechanism.
    return {
      ...state,
      pendingTriggerTarget: {
        sourceCardId: inst.sourceCardId,
        controller: inst.controller,
        triggerId: inst.triggerId,
        eventPayload: inst.eventPayload,
      },
      triggerQueue: [inst, ...state.triggerQueue],
    };
  }

  return resolveTriggeredEffect(state, sourceCard, ability.effect, { ...inst.eventPayload, abilityController: inst.controller });
}

function processTriggerQueue(state) {
  let s = state;
  while (s.triggerQueue.length > 0 && !s.pendingChoice && !s.pendingTriggerTarget) {
    const [next, ...rest] = s.triggerQueue;
    // The rest wait for stackTriggers. Only the one that is resolving off the stack happens now.
    if (stacksTriggers(s) && !next.resolving) break;
    s = { ...s, triggerQueue: rest };
    if (next.run) {
      s = TRIGGER_RUNS[next.run](s, next.args);
    } else if (next.triggerId === 'sengirCounter') {
      const allBf = [...s.p.bf, ...s.o.bf];
      const sengir = allBf.find(c => c.name === "Sengir Vampire");
      if (sengir) {
        const who = sengir.controller;
        s = { ...s, [who]: { ...s[who], bf: s[who].bf.map(c =>
          c.iid === sengir.iid
            ? { ...c, counters: { ...c.counters, P1P1: (c.counters?.P1P1 || 0) + 1 } }
            : c
        ) } };
        s = dlog(s, "Sengir Vampire: +1/+1 counter (creature it damaged died).", "effect");
      }
    } else {
      s = resolveTrigger(s, next);
    }
  }
  return s;
}

// --- TRIGGERS ON THE STACK (SYSTEMS.md S17.4.4) ------------------------------
// Under a ruleset with triggersOnStack, no trigger resolves where it happens. It waits in triggerQueue
// until the action that set it off is over. Then stackTriggers puts it on the stack as an item with a
// `trigger`, and RESOLVE_STACK resolves it like anything else there. Without it, triggers resolve at once.

const stacksTriggers = state => Boolean(state.ruleset?.triggersOnStack);

// Triggered abilities that aren't in a card's triggeredAbilities. Each gets the state and the args from trigger().
const TRIGGER_RUNS = {
  upkeep: resolveUpkeep,
  hurtGoblins: (s, { source }) => hurtCreatures(s, everyone(s).filter(c => isCre(c) && isOfType(c, "Goblin")), 1, source),
  // Mana Drain: "At the beginning of your next main phase, add an amount of {C} equal to that spell's mana value."
  drainedMana: (s, { who, source, amount }) => dlog({ ...s, [who]: { ...s[who], mana: { ...s[who].mana, C: (s[who].mana.C || 0) + amount } } },
    `${source.name} adds {C} x${amount} for ${who}.`, "mana"),
  // Nether Void, In the Eye of Chaos, Presence of the Master. Without a cost there is no way out.
  taxSpell(s, { itemId, source, cost }) {
    const spell = s.stack.find(i => i.id === itemId);
    if (!spell || cost === 0) return s;
    if (cost === null) return dlog(counterSpell(s, spell), `${source.name} counters ${spell.card.name}.`, "effect");
    const inPool = Object.values(s[spell.caster].mana).reduce((sum, v) => sum + v, 0);
    return { ...dlog(s, `${source.name}: ${spell.caster} may pay {${cost}} for ${spell.card.name}.`, "effect"), pendingConditionalCounter: {
      cardId: source.id, cardName: source.name, stackItemId: itemId, targetCaster: spell.caster, cost, canPay: inPool >= cost,
    } };
  },
  shackle: (s, { iid }) => addShackleCounters(s, iid),
  exchangeAtRandom: (s, { source }) => exchangeAtRandom(s, source),
  addCounter: (s, { iid, kind }) => addCounters(s, iid, kind, 1),
  damage: (s, { source, who, amount }) => hurt(s, who, amount, source.name, { sourceIid: source.iid, sourceType: inferSourceType(source) }),
  loseLife: (s, { who, amount, name }) => loseLife(s, who, amount, name),
  hurtPlayers: (s, { source, amount }) => hurtEveryone(s, () => false, amount, source),
  destroy: (s, { iid, message, source = null }) => (getBF(s, iid) ? destroyPermanent(s, getBF(s, iid), source, message) : s),
  sacrifice(s, { iid, message }) {
    const w = getBF(s, iid)?.controller;
    return w ? dlog(zMove(s, iid, w, w, 'gy'), message, 'effect') : s;
  },
  createTokens: (s, { tokenId, count, controller, sourceIid, message }) => dlog(createToken(s, tokenId, count, controller, sourceIid), message, 'effect'),

  returnToHand(s, { iid }) {
    const c = getBF(s, iid);
    return c ? dlog(zMove(s, iid, c.controller, c.controller, 'hand'), `${c.name} returns to its owner's hand.`, 'effect') : s;
  },
  sacrificeAndHurt(s, { source, who, amount }) {
    return TRIGGER_RUNS.damage(zMove(s, source.iid, who, who, 'gy'), { source, who, amount });
  },
  destroyFasting(s, { who, iid }) {
    return getBF(s, iid) ? dlog(zMove(s, iid, who, who, "gy"), "Fasting is destroyed -- a card was drawn.", "effect") : s;
  },
  // Rampage, Giant Badger, Murk Dwellers
  grow(s, { iid, buff, message }) {
    const w = getBF(s, iid)?.controller;
    if (!w) return s;
    return dlog({ ...s, [w]: { ...s[w], bf: s[w].bf.map(c =>
      c.iid === iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), buff] } : c
    ) } }, message, "effect");
  },
  // Wall of Dust: "that creature can't attack during its controller's next turn", which is two turns on.
  banAttack(s, { iid, name }) {
    const c = getBF(s, iid);
    if (!c) return s;
    return dlog({ ...s, [c.controller]: { ...s[c.controller], bf: s[c.controller].bf.map(x =>
      x.iid === iid ? { ...x, cantAttackTurn: s.turn + 2 } : x
    ) } }, `${name}: ${c.name} can't attack next turn.`, "effect");
  },
  unwind(s, { iid }) {
    const c = getBF(s, iid);
    return c?.counters?.P1P0 > 0 ? dlog(addCounters(s, iid, "P1P0", -1), `${c.name} loses a +1/+0 counter.`, 'effect') : s;
  },
  venom(s, { iid }) {
    const c = getBF(s, iid);
    if (!c) return s;
    if (willRegenerate(c, s)) return regenerateNow(s, c);
    return zMove(noteDestroyed(dlog(s, `Venom destroys ${c.name}.`, 'effect'), c), iid, c.controller, c.controller, 'gy');
  },
  berserkEnds(s, { iid }) {
    const c = getBF(s, iid);
    if (!c || hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, s)) return s;
    if (willRegenerate(c, s)) return regenerateNow(s, c);
    return zMove(noteDestroyed(dlog(s, `${c.name} is destroyed (Berserk).`, 'death'), c), iid, c.controller, c.controller, 'gy');
  },
  voodooDoll(s, { source, who }) {
    if (getBF(s, source.iid)?.tapped ?? true) return s;
    const ns = dlog(zMove(s, source.iid, who, who, "gy"), "Voodoo Doll is destroyed (untapped at end step).", "death");
    const amount = source.counters?.PIN || 0;
    return amount > 0 ? TRIGGER_RUNS.damage(ns, { source, who, amount }) : ns;
  },
  netherShadow(s, { who, iid }) {
    const card = s[who].gy.find(c => c.iid === iid);
    if (!card) return s;
    return dlog(zMove(s, iid, who, who, "bf"), "Nether Shadow returns to the battlefield.", "effect");
  },
  ...SECOND_RUNS,
};

// Sets off one of the TRIGGER_RUNS: at once, or on the stack under triggersOnStack. card is what the
// ability belongs to. A host shows its printed text, or `text` for one that isn't printed on it.
function trigger(state, { card, controller, run, event, targets = [], text }, args) {
  if (!stacksTriggers(state)) return TRIGGER_RUNS[run](state, args);
  const inst = { triggerId: run, run, args, card, sourceCardId: card.iid, controller, event, targets, text };
  return { ...state, triggerQueue: [...state.triggerQueue, inst] };
}

// The most common of them: this card deals damage to a player, or with a negative amount gives them life.
function triggerDamage(state, card, controller, who, amount, extra = {}) {
  return trigger(state, { card, controller, run: 'damage', targets: amount > 0 ? [who] : [], ...extra }, { source: card, who, amount });
}

// An aura as a card, from its record in its host's enchantments[].
const auraCard = aura => ({ type: 'Enchantment', subtype: 'Aura', ...aura.cardData, iid: aura.iid, name: aura.name, controller: aura.controller });

// The card behind a delayed trigger that didn't keep it: the one that went to a graveyard, or a fresh look at it.
function delayedSource(state, id) {
  return [...state.p.bf, ...state.o.bf, ...state.p.gy, ...state.o.gy].findLast(c => c.id === id) ?? { ...getCardById(id), iid: id };
}

// Nobody gets priority after these, so what they set off waits: mana is part of paying for something, and
// attackers and blockers are all declared at once.
const NO_PRIORITY_AFTER = new Set([
  'TAP_LAND', 'TAP_ART_MANA', 'UNDO_MANA_TAPS', 'SET_X', 'CHOOSE_LOTUS_COLOR', 'CHOOSE_BOP_COLOR',
  'DECLARE_ATTACKER', 'DECLARE_BLOCKER', 'FORM_BAND',
]);

// Puts the waiting triggers on the stack, the active player's first, so that they resolve last.
function stackTriggers(state) {
  const waiting = (state.triggerQueue ?? []).filter(t => !t.resolving);
  if (!waiting.length || state.over) return state;
  const inOrder = [...waiting.filter(t => t.controller === state.active), ...waiting.filter(t => t.controller !== state.active)];
  const items = inOrder.flatMap(t => {
    const source = t.leaver ?? t.card ?? getBF(state, t.sourceCardId) ?? findLeftBattlefieldCard(state, t.sourceCardId) ?? findEmblem(state, t.sourceCardId);
    if (!source) return [];
    // An emblem (Cyclopean Tomb's) looks like the card it came from.
    const card = { ...(source.source ? { ...getCardById(source.source), iid: source.id } : source), effect: 'trigger' };
    return [{ id: makeId(), card, caster: t.controller, targets: t.targets ?? [], xVal: 1, isAbility: true, trigger: t }];
  });
  return {
    ...state, triggerQueue: state.triggerQueue.filter(t => t.resolving), stack: [...state.stack, ...items],
    ...(items.length && { priorityPasser: null }),
  };
}

// Small handlerKey-keyed registry for pendingUpkeepChoice, mirroring the
// CARD_HANDLERS pattern in cardHandlers.js. pendingUpkeepChoice always holds
// the front slot of the queue; pendingUpkeepChoiceQueue holds any additional
// choices queued in the same untap step. Add an entry here for every new
// handlerKey queued via queueUpkeepChoice -- do not add another hardcoded
// UPKEEP_CHOICE_RESOLVE branch.
const UPKEEP_CHOICE_HANDLERS = {
  forceOfNatureUpkeep: {
    resolve(s, choice, action) {
      if (action.choice === "PAY_GGGG") {
        let ns = { ...s, p: { ...s.p, mana: { ...s.p.mana, G: (s.p.mana.G ?? 0) - 4 } } };
        return dlog(ns, "Force of Nature: paid GGGG upkeep.", "mana");
      }
      const ns = hurt(s, "p", 8, "Force of Nature", choice?.iid ? { sourceIid: choice.iid, sourceType: 'creature' } : null);
      return dlog(ns, "Force of Nature: player takes 8 damage.", "damage");
    },
  },
  // Ashnod's Battle Gear / Tawnos's Weaponry: "You may choose not to untap
  // this artifact during your untap step." choice.iid is the artifact.
  optionalUntap: {
    resolve(s, choice, action) {
      if (action.choice !== "UNTAP") {
        return dlog(s, `${choice.cardName} remains tapped.`, "info");
      }
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      let ns = { ...s, [owner]: { ...s[owner], bf: s[owner].bf.map(c => c.iid === choice.iid ? { ...c, tapped: false } : c) } };
      ns = dlog(ns, `${choice.cardName} untaps.`, "info");
      // Tawnos's Coffin: insertion point 2 of 2 -- see
      // docs/ENGINE_CONTRACT_SPEC.md -- Tawnos's Coffin Exile/Return.
      const untappedCoffin = ns[owner].bf.find(c => c.iid === choice.iid);
      if (untappedCoffin && untappedCoffin.id === 'tawnos_coffin' && untappedCoffin.exiledCreatureIid) {
        ns = tawnosCoffinReturn(ns, untappedCoffin);
      }
      // Whatever it only held while tapped goes back now.
      return checkControlGrants(ns);
    },
  },
  // Energy Flux: "sacrifice this artifact unless you pay {2}." choice.iid is the artifact.
  // Adapted from Card-Forge/forge (e/energy_flux.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  energyFluxUpkeep: {
    resolve(s, choice, action) {
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      if (action.choice !== "PAY") {
        return dlog(zMove(s, choice.iid, owner, owner, "gy"), `${choice.cardName} sacrificed (Energy Flux).`, "death");
      }
      const totalMana = Object.values(s[owner].mana).reduce((a, b) => a + b, 0);
      if (totalMana < 2) {
        return dlog(zMove(s, choice.iid, owner, owner, "gy"), `${choice.cardName} sacrificed -- could not pay {2}.`, "death");
      }
      const ns = { ...s, [owner]: { ...s[owner], mana: payMana(s[owner].mana, "2") } };
      return dlog(ns, `${choice.cardName}: paid {2} (Energy Flux).`, "mana");
    },
  },
  tabernacleUpkeep: {
    resolve(s, choice, action) {
      const c = getBF(s, choice.iid);
      if (!c) return s;
      const who = c.controller;
      if (action.choice === "PAY" && canPay(s[who].mana, choice.upkeepCost)) return { ...s, [who]: { ...s[who], mana: payMana(s[who].mana, choice.upkeepCost) } };
      return hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, s) ? s : destroyPermanent(s, c, null, `${c.name} is destroyed (The Tabernacle at Pendrell Vale).`);
    },
  },
  // Farmstead: "you may pay {W}{W}. If you do, you gain 1 life." choice.iid is the enchanted land.
  // Adapted from Card-Forge/forge (f/farmstead.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  farmsteadUpkeep: {
    resolve(s, choice, action) {
      if (action.choice !== "PAY") return dlog(s, "Farmstead: declines to pay.", "info");
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      if ((s[owner].mana.W ?? 0) < 2) return dlog(s, "Farmstead: not enough mana to pay {W}{W}.", "info");
      const ns = { ...s, [owner]: { ...s[owner], mana: { ...s[owner].mana, W: s[owner].mana.W - 2 } } };
      const farmsteadAura = getBF(ns, choice.iid)?.enchantments?.find(e => e.name === "Farmstead");
      return hurt(ns, owner, -1, "Farmstead", farmsteadAura ? { sourceIid: farmsteadAura.iid, sourceType: 'enchantment' } : null);
    },
  },
  // Erosion: "destroy that land unless that player pays {1} or 1 life." choice.iid is the enchanted land.
  // Adapted from Card-Forge/forge (e/erosion.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  erosionUpkeep: {
    resolve(s, choice, action) {
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      if (action.choice === "PAY_1" && canPay(s[owner].mana, "1")) {
        return { ...s, [owner]: { ...s[owner], mana: payMana(s[owner].mana, "1") } };
      }
      if (action.choice === "PAY_1_LIFE") {
        const erosionAura = getBF(s, choice.iid)?.enchantments?.find(e => e.name === "Erosion");
        return hurt(s, owner, 1, "Erosion", erosionAura ? { sourceIid: erosionAura.iid, sourceType: 'enchantment' } : null);
      }
      return destroyLand(s, choice.iid, "", { message: "Erosion destroys the enchanted land." });
    },
  },
  // Cosmic Horror: "destroy unless pay {3}{B}{B}{B}." choice.iid is the creature.
  // Adapted from Card-Forge/forge (c/cosmic_horror.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  cosmicHorrorUpkeep: {
    resolve(s, choice, action) {
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      if (action.choice === "PAY" && canPay(s[owner].mana, "3BBB")) {
        return { ...s, [owner]: { ...s[owner], mana: payMana(s[owner].mana, "3BBB") } };
      }
      const chSrc = getBF(s, choice.iid);
      const ns = zMove(s, choice.iid, owner, owner, "gy");
      return hurt(ns, owner, 7, choice.cardName, chSrc ? { sourceIid: chSrc.iid, sourceType: inferSourceType(chSrc) } : null);
    },
  },
  // Sunken City: "sacrifice unless pay {U}{U}." choice.iid is the enchantment.
  // Adapted from Card-Forge/forge (s/sunken_city.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  sunkenCityUpkeep: {
    resolve(s, choice, action) {
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      if (action.choice === "PAY" && canPay(s[owner].mana, "UU")) {
        return { ...s, [owner]: { ...s[owner], mana: payMana(s[owner].mana, "UU") } };
      }
      return zMove(s, choice.iid, owner, owner, "gy");
    },
  },
  // Every sacrificeUnless_<cost> card, and Demonic Hordes. choice.iid is the
  // permanent, choice.upkeepCost the mana it wants. See settleUpkeepCost.
  sacrificeUnlessPaid: { resolve: resolveUpkeepCost },
  demonicHordesUpkeep: { resolve: resolveUpkeepCost },
  // Kudzu: action.choice is the land that it goes to, or anything else to let it go.
  kudzuSpread: { resolve: (s, choice, action) => attachKudzu(s, choice.iid, kudzuHosts(s, getBF(s, choice.iid) ?? {}).find(c => c.iid === action.choice)) },
  // The Abyss: action.choice is the creature that the player gives up.
  abyssUpkeep: {
    resolve(s, choice, action) {
      const abyss = getBF(s, choice.iid);
      const doomed = abyss ? abyssTargets(s, abyss) : [];
      const chosen = doomed.find(c => c.iid === action.choice) ?? doomed[0];
      return chosen ? abyssDestroys(s, chosen) : s;
    },
  },
  // Winter Orb, Smoke and Damping Field: action.choice is the one permanent that untaps.
  untapOne: {
    resolve(s, { iids }, action) {
      const card = getBF(s, iids.includes(action.choice) ? action.choice : iids[0]);
      return card ? UPKEEP_CHOICE_HANDLERS.optionalUntap.resolve(s, { iid: card.iid, cardName: card.name }, { choice: "UNTAP" }) : s;
    },
  },
  // Lord of the Pit: action.choice is the creature.
  lordsUpkeep: {
    resolve(s, choice, action) {
      const victims = pitVictims(s, choice.iid);
      const chosen = victims.find(c => c.iid === action.choice) ?? victims[0];
      return chosen ? pitDevours(s, chosen) : s;
    },
  },
  // Erhnam Djinn: action.choice is the creature.
  erhnamsUpkeep: {
    resolve(s, choice, action) {
      const djinn = getBF(s, choice.iid);
      const targets = djinn ? erhnamTargets(s, djinn) : [];
      const chosen = targets.find(c => c.iid === action.choice) ?? targets[0];
      return chosen ? grantForestwalk(s, chosen, s.active) : s;
    },
  },
  // The AI's Demonic Hordes: action.choice is the land that the player takes from it.
  chooseOpponentsLand: {
    resolve(s, choice, action) {
      const lands = s.o.bf.filter(isLand);
      const land = lands.find(c => c.iid === action.choice) ?? lands[0];
      return land ? dlog(zMove(s, land.iid, "o", "o", "gy"), `${choice.cardName}: ${land.name} is sacrificed.`, "death") : s;
    },
  },
  // Island Fish Jasconius / Leviathan: "may pay [cost] to untap." choice.iid is the creature.
  // Adapted from Card-Forge/forge (i/island_fish_jasconius.txt, l/leviathan.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  payToUntapSelf: {
    resolve(s, choice, action) {
      if (action.choice !== "PAY") return s;
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      if (!canPay(s[owner].mana, choice.untapCost)) return s;
      const ns = { ...s, [owner]: { ...s[owner], mana: payMana(s[owner].mana, choice.untapCost) } };
      return { ...ns, [owner]: { ...ns[owner], bf: ns[owner].bf.map(c => c.iid === choice.iid ? { ...c, tapped: false } : c) } };
    },
  },
  // Leviathan: "you may sacrifice two Islands. If you do, untap this creature." choice.iid is the creature.
  // Adapted from Card-Forge/forge (l/leviathan.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  sacIslandsToUntapSelf: {
    resolve(s, choice, action) {
      if (action.choice !== "PAY") return s;
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      const islands = s[owner].bf.filter(x => isLandOf(x, "Island"));
      if (islands.length < 2) return s;
      let ns = s;
      for (const isl of islands.slice(0, 2)) ns = zMove(ns, isl.iid, owner, owner, "gy");
      return { ...ns, [owner]: { ...ns[owner], bf: ns[owner].bf.map(c => c.iid === choice.iid ? { ...c, tapped: false } : c) } };
    },
  },
  // Yawgmoth Demon: "you may sacrifice an artifact. If you don't, tap this
  // creature and it deals 2 damage to you." choice.iid is the creature.
  // Adapted from Card-Forge/forge (y/yawgmoth_demon.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  yawgmothDemonUpkeep: {
    resolve(s, choice, action) {
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      if (action.choice === "SACRIFICE") {
        const arts = s[owner].bf.filter(x => isArt(x) && x.iid !== choice.iid);
        if (!arts.length) return s;
        return zMove(s, arts[0].iid, owner, owner, "gy");
      }
      const ns = tapPermanent(s, owner, choice.iid);
      const ydSrc = getBF(ns, choice.iid);
      return hurt(ns, owner, 2, choice.cardName, ydSrc ? { sourceIid: ydSrc.iid, sourceType: inferSourceType(ydSrc) } : null);
    },
  },
  // Mishra's War Machine: "this creature deals 3 damage to you unless you
  // discard a card. If it deals damage to you this way, tap it." Direct
  // structural copy of yawgmothDemonUpkeep above (discard-a-card in place of
  // sacrifice-an-artifact). choice.iid is the creature.
  // Adapted from Card-Forge/forge (m/mishras_war_machine.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  mishrasWarMachineUpkeep: {
    resolve(s, choice, action) {
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      if (action.choice === "DISCARD") {
        const h = s[owner].hand;
        if (!h.length) return s;
        const disc = h[h.length - 1];
        return discardCard(s, owner, disc.iid, { cause: 'effect', sourceName: choice.cardName });
      }
      const ns = tapPermanent(s, owner, choice.iid);
      const mwmSrc = getBF(ns, choice.iid);
      return hurt(ns, owner, 3, choice.cardName, mwmSrc ? { sourceIid: mwmSrc.iid, sourceType: inferSourceType(mwmSrc) } : null);
    },
  },
  // Living Artifact: "you may remove a vitality counter. If you do, you gain
  // 1 life." choice.iid is the Aura itself.
  // Adapted from Card-Forge/forge (l/living_artifact.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  livingArtifactUpkeep: {
    resolve(s, choice, action) {
      if (action.choice !== "PAY") return dlog(s, `${choice.cardName}: declines to remove a counter.`, "info");
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      const laSrc = getBF(s, choice.iid);
      if (!laSrc || (laSrc.counters?.VITALITY || 0) <= 0) return s;
      const ns = { ...s, [owner]: { ...s[owner], bf: s[owner].bf.map(c => c.iid === choice.iid ? { ...c, counters: { ...c.counters, VITALITY: c.counters.VITALITY - 1 } } : c) } };
      return hurt(ns, owner, -1, choice.cardName, { sourceIid: laSrc.iid, sourceType: 'enchantment' });
    },
  },
  // Elder Spawn: "unless you sacrifice an Island, sacrifice this creature and
  // it deals 6 damage to you." choice.iid is the creature.
  // Adapted from Card-Forge/forge (e/elder_spawn.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  elderSpawnUpkeep: {
    resolve(s, choice, action) {
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      if (action.choice === "SACRIFICE_ISLAND") {
        const islands = s[owner].bf.filter(x => isLandOf(x, "Island"));
        if (!islands.length) return s;
        return zMove(s, islands[0].iid, owner, owner, "gy");
      }
      const esSrc = getBF(s, choice.iid);
      const ns = zMove(s, choice.iid, owner, owner, "gy");
      return hurt(ns, owner, 6, choice.cardName, esSrc ? { sourceIid: esSrc.iid, sourceType: inferSourceType(esSrc) } : null);
    },
  },
  // Curse Artifact: "deals 2 damage to that player unless they sacrifice that
  // artifact." choice.iid is the enchanted artifact.
  // Adapted from Card-Forge/forge (c/curse_artifact.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  curseArtifactUpkeep: {
    resolve(s, choice, action) {
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      if (action.choice === "SACRIFICE") {
        return dlog(zMove(s, choice.iid, owner, owner, "gy"), `${choice.cardName} sacrificed (Curse Artifact).`, "death");
      }
      const caSrc = getBF(s, choice.iid)?.enchantments?.find(e => e.name === "Curse Artifact");
      return hurt(s, owner, 2, "Curse Artifact", caSrc ? { sourceIid: caSrc.iid, sourceType: 'enchantment' } : null);
    },
  },
  // Serendib Djinn: "sacrifice a land. If you sacrifice an Island this way,
  // Serendib Djinn deals 3 damage to you." choice.iid is the creature;
  // action.choice carries the chosen land's iid directly (a genuine
  // land-picker, not a fixed enum -- see the SerendibDjinnUpkeepModal UI).
  // Adapted from Card-Forge/forge (s/serendib_djinn.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  serendibDjinnUpkeep: {
    resolve(s, choice, action) {
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      const land = getBF(s, action.choice);
      if (!land || !isLand(land)) return s;
      const wasIsland = isLandOf(land, "Island");
      let ns = zMove(s, land.iid, owner, owner, "gy");
      ns = dlog(ns, `${choice.cardName}: sacrifices ${land.name}.`, "effect");
      if (wasIsland) {
        const djSrc = getBF(ns, choice.iid);
        ns = hurt(ns, owner, 3, choice.cardName, djSrc ? { sourceIid: djSrc.iid, sourceType: inferSourceType(djSrc) } : null);
      }
      return ns;
    },
  },
  // Rohgahh of Kher Keep: "you may pay {R}{R}{R}. If you don't, tap Rohgahh
  // and all Kobolds of Kher Keep, then an opponent gains control of them."
  // choice.iid is Rohgahh itself.
  // Adapted from Card-Forge/forge (r/rohgahh_of_kher_keep.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  rohgahhUpkeep: {
    resolve(s, choice, action) {
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      if (action.choice === "PAY" && canPay(s[owner].mana, "RRR")) {
        return { ...s, [owner]: { ...s[owner], mana: payMana(s[owner].mana, "RRR") } };
      }
      return rohgahhTapAndTransfer(s, owner, choice.iid);
    },
  },
  // Mana Vortex: "that player sacrifices a land." choice.iid is Mana Vortex
  // itself; action.choice carries the chosen land's iid directly, same
  // land-picker shape as serendibDjinnUpkeep above.
  // Adapted from Card-Forge/forge (m/mana_vortex.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  manaVortexUpkeep: {
    resolve(s, choice, action) {
      const land = getBF(s, action.choice);
      if (!land || !isLand(land)) return s;
      const owner = land.controller;
      return dlog(zMove(s, land.iid, owner, owner, "gy"), `Mana Vortex: ${owner} sacrifices ${land.name}.`, "effect");
    },
  },
  // Gabriel Angelfire: choice.iid is Gabriel itself; action.choice is one of
  // 'flying' | 'first_strike' | 'trample' | 'rampage_3'.
  gabrielAngelfireUpkeep: {
    resolve(s, choice, action) {
      const self = getBF(s, choice.iid);
      if (!self) return s;
      const owner = self.controller;
      const grants = {
        flying: { keywords: [KEYWORDS.FLYING.id] },
        first_strike: { keywords: [KEYWORDS.FIRST_STRIKE.id] },
        trample: { keywords: [KEYWORDS.TRAMPLE.id] },
        rampage_3: { keywords: [KEYWORDS.RAMPAGE.id], rampageBonus: 3 },
      };
      const grant = grants[action.choice];
      if (!grant) return s;
      let ns = { ...s, [owner]: { ...s[owner], bf: s[owner].bf.map(c =>
        c.iid === self.iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { ...grant, until: owner }] } : c
      ) } };
      const label = { flying: 'flying', first_strike: 'first strike', trample: 'trample', rampage_3: 'rampage 3' }[action.choice];
      return dlog(ns, `Gabriel Angelfire gains ${label} until its controller's next upkeep.`, "effect");
    },
  },
  // Magnetic Mountain: computes the eligible/affordable count at resolve time
  // (not when the pendingUpkeepChoice was queued) since mana burns at the
  // UPKEEP transition itself -- the player only has real mana to spend once
  // they respond to this prompt. Opens the numberChoice for how many to untap.
  // Adapted from Card-Forge/forge (m/magnetic_mountain.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  magneticMountainPrompt: {
    resolve(s, choice) {
      const eligible = s.p.bf.filter(x => isCre(x) && x.tapped && hasColor(x, "U"));
      const maxAffordable = Math.floor(Object.values(s.p.mana).reduce((a, b) => a + b, 0) / 4);
      const max = Math.min(eligible.length, maxAffordable);
      if (max <= 0) return s;
      return createPendingChoice(s, {
        sourceCardId: choice.iid,
        controller: 'p',
        kind: 'numberChoice',
        handlerKey: 'magneticMountainUntap',
        options: Array.from({ length: max + 1 }, (_, n) => ({ id: String(n), label: `Untap ${n}` })),
      });
    },
  },
  // Power Leak: same "compute at resolve time" reasoning as Magnetic Mountain
  // above -- only the human is queued this way (the AI auto-decides 0
  // synchronously). forPlayer is always 'p' here.
  // Adapted from Card-Forge/forge (p/power_leak.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  powerLeakPrompt: {
    resolve(s, choice) {
      const totalMana = Object.values(s.p.mana).reduce((a, b) => a + b, 0);
      return createPendingChoice(s, {
        sourceCardId: choice.iid,
        controller: 'p',
        kind: 'numberChoice',
        handlerKey: 'powerLeakPay',
        forPlayer: 'p',
        options: Array.from({ length: Math.min(totalMana, 2) + 1 }, (_, n) => ({ id: String(n), label: `Pay ${n}` })),
      });
    },
  },
  // Tetravus: "you may remove any number of +1/+1 counters from this
  // creature." Computed at resolve time so the option range reflects the
  // counter count as of upkeep, mirroring Magnetic Mountain/Power Leak above.
  // Adapted from Card-Forge/forge (t/tetravus.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  tetravusRemoveCountersPrompt: {
    resolve(s, choice) {
      const card = getBF(s, choice.iid);
      const max = card?.counters?.P1P1 || 0;
      if (max <= 0) return s;
      return createPendingChoice(s, {
        sourceCardId: choice.iid,
        controller: 'p',
        kind: 'numberChoice',
        handlerKey: 'tetravusCreateTokens',
        options: Array.from({ length: max + 1 }, (_, n) => ({ id: String(n), label: `Remove ${n}` })),
      });
    },
  },
  // Tetravus: "you may exile any number of tokens created with this
  // creature." Only tokens tagged with this Tetravus's iid as sourceIid count.
  // Adapted from Card-Forge/forge (t/tetravus.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  tetravusExileTokensPrompt: {
    resolve(s, choice) {
      const max = s.p.bf.filter(x => x.isToken && x.tokenId === "tetravite" && x.sourceIid === choice.iid).length;
      if (max <= 0) return s;
      return createPendingChoice(s, {
        sourceCardId: choice.iid,
        controller: 'p',
        kind: 'numberChoice',
        handlerKey: 'tetravusExileTokens',
        options: Array.from({ length: max + 1 }, (_, n) => ({ id: String(n), label: `Exile ${n}` })),
      });
    },
  },
  // Primordial Ooze: "may pay {X}" (X fixed to the current +1/+1 counter
  // count -- see choice.payCost, set when the choice was queued). choice.iid
  // is the creature.
  primordialOozeUpkeep: {
    resolve(s, choice, action) {
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      if (action.choice === "PAY" && canPay(s[owner].mana, choice.payCost)) {
        return { ...s, [owner]: { ...s[owner], mana: payMana(s[owner].mana, choice.payCost) } };
      }
      const ns = tapPermanent(s, owner, choice.iid);
      const pooSrc = getBF(ns, choice.iid);
      return hurt(ns, owner, Number(choice.payCost), choice.cardName, pooSrc ? { sourceIid: pooSrc.iid, sourceType: inferSourceType(pooSrc) } : null);
    },
  },
  // Safe Haven: "you may sacrifice this land. If you do, return each card
  // exiled with this land to the battlefield under its owner's control."
  // choice.iid is Safe Haven itself; exiledIids is populated by the
  // safeHavenExile ACTIVATE_ABILITY case.
  safeHavenUpkeep: {
    resolve(s, choice, action) {
      if (action.choice !== "SACRIFICE") return dlog(s, "Safe Haven remains on the battlefield.", "info");
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      const src = getBF(s, choice.iid);
      const exiledIids = src?.exiledIids || [];
      let ns = zMove(s, choice.iid, owner, owner, "gy");
      let returned = 0;
      for (const iid of exiledIids) {
        // "Return each card exiled with this land to the battlefield under its owner's control."
        const whose = ['p', 'o'].find(w => ns[w].exile.some(c => c.iid === iid));
        if (whose) { ns = zMove(ns, iid, whose, whose, "bf"); returned++; }
      }
      return dlog(ns, `Safe Haven is sacrificed -- returns ${returned} exiled card(s) to the battlefield.`, "effect");
    },
  },
  // Psychic Allergy: "sacrifice this enchantment unless you sacrifice two
  // Islands." Same auto-slice shape as sacIslandsToUntapSelf above. choice.iid
  // is Psychic Allergy itself.
  psychicAllergyUpkeep: {
    resolve(s, choice, action) {
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      if (action.choice === "SACRIFICE_ISLANDS") {
        const islands = s[owner].bf.filter(x => isLandOf(x, "Island"));
        if (islands.length < 2) return s;
        let ns = s;
        for (const isl of islands.slice(0, 2)) ns = zMove(ns, isl.iid, owner, owner, "gy");
        return dlog(ns, "Psychic Allergy: sacrifices two Islands.", "effect");
      }
      return dlog(zMove(s, choice.iid, owner, owner, "gy"), "Psychic Allergy sacrificed.", "death");
    },
  },
  // Season of the Witch: "sacrifice this enchantment unless you pay 2 life."
  // choice.iid is the enchantment itself.
  seasonOfTheWitchUpkeep: {
    resolve(s, choice, action) {
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      if (action.choice === "PAY_LIFE" && s[owner].life > 2) {
        const swSrc = getBF(s, choice.iid);
        return hurt(s, owner, 2, choice.cardName, swSrc ? { sourceIid: swSrc.iid, sourceType: 'enchantment' } : null);
      }
      return dlog(zMove(s, choice.iid, owner, owner, "gy"), "Season of the Witch sacrificed.", "death");
    },
  },
  // Worms of the Earth: "any player may sacrifice two lands of their choice
  // or have this enchantment deal 5 damage to that player. If a player does
  // either, destroy this enchantment." Only ever queued for 'p' (this
  // choice's controller is always the acting player, ns.active at queue
  // time -- NOT necessarily Worms of the Earth's own controller, since this
  // is an each-upkeep effect like The Abyss, not a self-controller-scoped
  // one), so `owner` is hardcoded rather than derived from the card's
  // controller.
  wormsOfTheEarthUpkeep: {
    resolve(s, choice, action) {
      const owner = 'p';
      if (action.choice === "SAC_LANDS") {
        const lands = s[owner].bf.filter(isLand);
        if (lands.length < 2) return s;
        let ns = s;
        for (const l of lands.slice(0, 2)) ns = zMove(ns, l.iid, owner, owner, "gy");
        ns = dlog(ns, "Worms of the Earth: sacrifices two lands.", "effect");
        return zMove(ns, choice.iid, getBF(ns, choice.iid)?.controller ?? owner, getBF(ns, choice.iid)?.controller ?? owner, "gy");
      }
      if (action.choice === "TAKE_DAMAGE") {
        const wSrc = getBF(s, choice.iid);
        let ns = hurt(s, owner, 5, choice.cardName, wSrc ? { sourceIid: wSrc.iid, sourceType: 'enchantment' } : null);
        return zMove(ns, choice.iid, wSrc?.controller ?? owner, wSrc?.controller ?? owner, "gy");
      }
      return dlog(s, "Worms of the Earth remains on the battlefield.", "info");
    },
  },
};

// Registry for kind:'numberChoice' pendingChoice resolution, mirroring
// UPKEEP_CHOICE_HANDLERS. handler(state, choice, n) -> state.
// Adapted from Card-Forge/forge (m/mind_bomb.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
const NUMBER_CHOICE_HANDLERS = {
  mindBombDiscard: (s, choice, n) => {
    const who = choice.forPlayer;
    const hand = s[who].hand;
    const discarded = hand.slice(Math.max(0, hand.length - n));
    let ns = s;
    for (const dc of discarded) { ns = discardCard(ns, who, dc.iid, { cause: 'effect', sourceName: choice.sourceCardName || 'Mind Bomb' }); }
    ns = dlog(ns, `${who} discards ${discarded.length} card(s) to Mind Bomb.`, "effect");
    const dmg = Math.max(0, 3 - discarded.length);
    if (dmg > 0) ns = hurt(ns, who, dmg, choice.sourceCardName || "Mind Bomb", choice.sourceCardId ? { sourceIid: choice.sourceCardId, sourceType: 'spell' } : null);
    return ns;
  },
  // Shapeshifter: "choose a number between 0 and 7" -- sets chosenNumber on the
  // specific card instance (choice.iid), read by the shapeshifterPower/
  // shapeshifterToughness CDA evaluators.
  // Adapted from Card-Forge/forge (s/shapeshifter.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  shapeshifterChoose: (s, choice, n) => {
    const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : (s.o.bf.some(c => c.iid === choice.iid) ? 'o' : null);
    if (!owner) return s;
    const ns = { ...s, [owner]: { ...s[owner], bf: s[owner].bf.map(c => c.iid === choice.iid ? { ...c, chosenNumber: n } : c) } };
    return settled(dlog(ns, `Shapeshifter becomes ${n}/${7 - n}.`, "effect"), choice.iid);
  },
  // Magnetic Mountain: untaps N tapped blue creatures the player controls
  // (auto-selected), paying {4} per creature.
  // Adapted from Card-Forge/forge (m/magnetic_mountain.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  magneticMountainUntap: (s, choice, n) => {
    if (n <= 0) return s;
    const who = choice.controller;
    const eligible = s[who].bf.filter(x => isCre(x) && x.tapped && hasColor(x, "U")).slice(0, n);
    if (!canPay(s[who].mana, String(n * 4))) return s;
    let ns = { ...s, [who]: { ...s[who], mana: payMana(s[who].mana, String(n * 4)) } };
    const ids = eligible.map(x => x.iid);
    ns = { ...ns, [who]: { ...ns[who], bf: ns[who].bf.map(c => ids.includes(c.iid) ? { ...c, tapped: false } : c) } };
    return dlog(ns, `Magnetic Mountain: untaps ${ids.length} blue creature(s).`, "effect");
  },
  // Power Leak: "that player may pay any amount of mana. This Aura deals 2
  // damage to that player. Prevent X of that damage, where X is the amount
  // paid this way." choice.iid is the enchanted enchantment.
  // Adapted from Card-Forge/forge (p/power_leak.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  powerLeakPay: (s, choice, n) => {
    const who = choice.forPlayer;
    const plAura = getBF(s, choice.sourceCardId)?.enchantments?.find(e => e.name === "Power Leak");
    const plMeta = plAura ? { sourceIid: plAura.iid, sourceType: 'enchantment' } : null;
    if (n <= 0) return hurt(s, who, 2, "Power Leak", plMeta);
    if (!canPay(s[who].mana, String(n))) return hurt(s, who, 2, "Power Leak", plMeta);
    const paid = Math.min(n, 2);
    const ns = { ...s, [who]: { ...s[who], mana: payMana(s[who].mana, String(n)) } };
    const remaining = Math.max(0, 2 - paid);
    return remaining > 0 ? hurt(ns, who, remaining, "Power Leak", plMeta) : ns;
  },
  // Tetravus: removes N +1/+1 counters, creates N Tetravite tokens tagged
  // with this Tetravus's iid (remembered-token tracking for the exile ability
  // below). choice.sourceCardId is Tetravus's iid.
  // Adapted from Card-Forge/forge (t/tetravus.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  tetravusCreateTokens: (s, choice, n) => {
    if (n <= 0) return s;
    const owner = s.p.bf.some(c => c.iid === choice.sourceCardId) ? 'p' : (s.o.bf.some(c => c.iid === choice.sourceCardId) ? 'o' : null);
    if (!owner) return s;
    const card = getBF(s, choice.sourceCardId);
    const have = card?.counters?.P1P1 || 0;
    const removed = Math.min(n, have);
    if (removed <= 0) return s;
    let ns = { ...s, [owner]: { ...s[owner], bf: s[owner].bf.map(c => c.iid === choice.sourceCardId
      ? { ...c, counters: { ...c.counters, P1P1: have - removed } } : c) } };
    ns = createToken(ns, 'tetravite', removed, owner, choice.sourceCardId);
    return dlog(ns, `Tetravus removes ${removed} +1/+1 counter(s) to create ${removed} Tetravite token(s).`, "effect");
  },
  // Tetravus: exiles N of its own Tetravite tokens (tokens cease to exist per
  // CR 111.7 -- zMove handles this), puts that many +1/+1 counters back on
  // Tetravus. choice.sourceCardId is Tetravus's iid.
  // Adapted from Card-Forge/forge (t/tetravus.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  tetravusExileTokens: (s, choice, n) => {
    if (n <= 0) return s;
    const owner = s.p.bf.some(c => c.iid === choice.sourceCardId) ? 'p' : (s.o.bf.some(c => c.iid === choice.sourceCardId) ? 'o' : null);
    if (!owner) return s;
    const eligible = s[owner].bf.filter(x => x.isToken && x.tokenId === "tetravite" && x.sourceIid === choice.sourceCardId).slice(0, n);
    if (!eligible.length) return s;
    let ns = s;
    for (const t of eligible) ns = zMove(ns, t.iid, owner, owner, "exile");
    ns = { ...ns, [owner]: { ...ns[owner], bf: ns[owner].bf.map(c => c.iid === choice.sourceCardId
      ? { ...c, counters: { ...c.counters, P1P1: (c.counters?.P1P1 || 0) + eligible.length } } : c) } };
    return dlog(ns, `Tetravus exiles ${eligible.length} Tetravite token(s), gaining that many +1/+1 counters.`, "effect");
  },
};

// Rohgahh of Kher Keep: taps Rohgahh and every creature the same controller
// controls named "Kobolds of Kher Keep", then transfers control of all of
// them to the opponent. Without a controlGrant: this is a one-time,
// non-reverting transfer, matching the printed text.
// Adapted from Card-Forge/forge (r/rohgahh_of_kher_keep.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
function rohgahhTapAndTransfer(state, owner, rohgahhIid) {
  const opp = owner === 'p' ? 'o' : 'p';
  const targets = state[owner].bf.filter(c => c.iid === rohgahhIid || c.name === "Kobolds of Kher Keep");
  if (!targets.length) return state;
  let s = state;
  for (const t of targets) s = tapPermanent(s, owner, t.iid);
  for (const t of targets) s = changeControl(s, t.iid, opp);
  return dlog(s, `Rohgahh of Kher Keep: taps and transfers control of ${targets.length} permanent(s) to ${opp}.`, "effect");
}

// The colors one tap of this permanent could give the AI, or none if it has no mana to
// give now. Black Lotus is left out, because an upkeep isn't worth sacrificing it for.
function aiManaColors(c, s) {
  if (c.tapped) return "";
  if (isLand(c)) {
    if (c.landTypeOverride) return { Plains: "W", Island: "U", Swamp: "B", Mountain: "R", Forest: "G" }[c.landTypeOverride];
    // Maze of Ith and Safe Haven, for example, make no mana.
    return c.produces?.join("") ?? (c.activated || c.activatedAbilities ? "" : "C");
  }
  if (isCre(c) && c.summoningSick) return "";
  switch (c.activated?.effect) {
    case "addMana": return c.activated.mana || "";
    case "addManaAny": return "WUBRG";
    case "addManaReflected": return reflectedColor(s, "o") || "";
    default: return "";
  }
}

// Pays an upkeep cost for the AI, or returns null if it can't. Mana has just burned, so
// the AI taps for the cost here, while the player gets a prompt and taps lands first.
// `spare` is how many lands have to stay untapped, for a cost that isn't worth a whole
// turn. `landsOnly` keeps its artifacts and creatures out of it.
function aiPaysUpkeep(state, cost, { spare = 0, landsOnly = false } = {}) {
  const need = parseMana(cost);
  const sum = pool => Object.values(pool).reduce((a, b) => a + b, 0);
  let s = state;
  while (!canPay(s.o.mana, cost)) {
    const sources = s.o.bf.filter(c => !landsOnly || isLand(c)).map(card => ({ card, colors: aiManaColors(card, s) })).filter(x => x.colors);
    const makers = m => sources.filter(x => x.colors.includes(m));
    // The missing color with the fewest sources goes first, so nothing else takes them.
    const color = [..."WUBRG"].filter(m => (s.o.mana[m] || 0) < need[m]).sort((a, b) => makers(a).length - makers(b).length)[0];
    const owed = sum(need) - sum(s.o.mana);
    const amount = x => (isLand(x.card) || x.card.activated.effect !== "addMana" ? 1 : x.colors.length);
    // Creatures have other work to do. Then comes the source that wastes least: the one with
    // the fewest colors for a colored cost, and the most mana that fits for the rest. Among
    // equals, a color that plenty of others make.
    const rank = x => [
      isCre(x.card) ? 1 : 0,
      color ? new Set(x.colors).size : amount(x) <= owed ? -amount(x) : amount(x),
      -makers(x.colors[0]).length,
    ];
    const pick = (color ? makers(color) : sources).map(x => ({ ...x, rank: rank(x) }))
      .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2])[0];
    if (!pick) return null;
    const { iid } = pick.card;
    const mana = color ?? pick.colors[0];
    s = isLand(pick.card) ? applyOvergrowthTap(s, "o", iid, mana) : duelReducer(s, { type: "TAP_ART_MANA", who: "o", iid, mana });
    if (s.o.bf.some(c => c.iid === iid && !c.tapped)) return null;
  }
  if (spare && s.o.bf.filter(c => isLand(c) && !c.tapped).length < spare) return null;
  return { ...s, o: { ...s.o, mana: payMana(s.o.mana, cost) } };
}

// Pays a permanent's upkeep cost, or applies what happens if it isn't paid: Demonic
// Hordes taps and costs its controller a land, any other permanent is sacrificed.
function settleUpkeepCost(s, who, card, cost, pay) {
  const paid = !pay ? null
    : who === "o" ? aiPaysUpkeep(s, cost)
    : canPay(s.p.mana, cost) ? { ...s, p: { ...s.p, mana: payMana(s.p.mana, cost) } } : null;
  if (paid) {
    const ns = dlog(paid, `${card.name}: paid ${cost} upkeep.`, "mana");
    // Cyclone: "If you pay, this enchantment deals damage equal to the number of
    // wind counters on it to each creature and each player."
    return card.upkeep === "cycloneUpkeep" ? hurtEveryone(ns, isCre, card.counters?.WIND ?? 0, card) : ns;
  }
  if (card.upkeep === "demonicHordesUpkeep") {
    return sacrificeLandOfOpponentsChoice(dlog(tapPermanent(s, who, card.iid), `${card.name}: BBB not paid, so it taps.`, "effect"), who, card);
  }
  return dlog(zMove(s, card.iid, who, who, "gy"), `${card.name} sacrificed.`, "death");
}

// Demonic Hordes: "sacrifice a land of an opponent's choice." The player is asked which
// land the AI loses. The AI takes a land that makes several colors, or else one of the
// color that the player has the fewest lands for.
function sacrificeLandOfOpponentsChoice(s, who, card) {
  const lands = s[who].bf.filter(isLand);
  if (!lands.length) return s;
  if (who === "o" && lands.length > 1) {
    return queueUpkeepChoice(s, { cardName: card.name, handlerKey: "chooseOpponentsLand", iid: card.iid });
  }
  const land = worstLandToLose(lands);
  return dlog(zMove(s, land.iid, who, who, "gy"), `${card.name}: ${land.name} is sacrificed.`, "death");
}

// What the AI takes from the player, if it may take one of these lands. Undefined if there are none.
function worstLandToLose(lands) {
  const colors = l => l.produces ?? ["C"];
  const alike = l => lands.filter(x => colors(x)[0] === colors(l)[0]).length;
  return lands.reduce((a, b) => (!a || (colors(b).length - colors(a).length || alike(a) - alike(b)) > 0 ? b : a), undefined);
}

const BASIC_LAND_TYPES = ["Plains", "Island", "Swamp", "Mountain", "Forest"];
/** The lands that Kudzu, or the Blight of Spectral Chaos, could spread to. */
export const kudzuHosts = (s, { spreadsTo } = {}) => [...s.p.bf, ...s.o.bf].filter(c => isLand(c) && !c.enchantments?.some(e => e.mod?.noOtherAuras)
  && (!spreadsTo || (c.controller === spreadsTo.who && spreadsTo.types.some(type => isLandOf(c, type)))));

// Puts Kudzu on this land, or into the graveyard if there is none.
function attachKudzu(s, iid, land) {
  const kudzu = getBF(s, iid);
  if (!kudzu) return s;
  const w = kudzu.controller;
  if (!land) return dlog(zMove(s, iid, w, w, "gy"), `${kudzu.name} has no land to grow on.`, "effect");
  return dlog({ ...s, [w]: { ...s[w], bf: s[w].bf.map(c => (c.iid === iid ? { ...c, enchantedLandIid: land.iid } : c)) } }, `${kudzu.name} spreads to ${land.name}.`, "effect");
}

function resolveUpkeepCost(s, choice, action) {
  const card = getBF(s, choice.iid);
  if (!card) return s; // It left while another upkeep choice was being answered.
  const who = s.p.bf.some(c => c.iid === card.iid) ? 'p' : 'o';
  return settleUpkeepCost(s, who, card, choice.upkeepCost, action.choice === "PAY");
}

// Appends an upkeep choice to the queue: sets pendingUpkeepChoice directly if
// the front slot is empty, else appends to pendingUpkeepChoiceQueue. Existing
// `if (s.pendingUpkeepChoice) ...` null checks (ADVANCE_PHASE gate, UI render
// gate) stay correct unchanged -- they're non-null exactly when the queue is
// non-empty.
function queueUpkeepChoice(state, choice) {
  if (!state.pendingUpkeepChoice) return { ...state, pendingUpkeepChoice: choice };
  return { ...state, pendingUpkeepChoiceQueue: [...state.pendingUpkeepChoiceQueue, choice] };
}

// --- DUEL STATE BUILDER -------------------------------------------------------

// dungeonMod: the id of a rule in MapGenerator.js's DUNGEON_MODIFIERS. It goes for both players.
export function buildDuelState(pDeckIds, oppArchKey, ruleset, overworldHP, castleMod, anteEnabled, oppLife, binderIds = [], handBonus = 0, dungeonMod = null) {
const pd = shuffle(pDeckIds.map(id => makeCardInstance(id, "p")).filter(Boolean));
const od = shuffle((ARCHETYPES[oppArchKey]?.deck || ARCHETYPES.RED_BURN.deck).map(id => makeCardInstance(id, "o")).filter(Boolean));
// handBonus: Mage's Focus, extra cards in the player's opening hand and after each mulligan.
const ph = pd.splice(0, ruleset.startingHandSize + handBonus);
const oh = od.splice(0, ruleset.startingHandSize);
const startLife = overworldHP ?? ruleset.startingLife;
const anteP = anteEnabled && pd.length ? pd[0] : null;
const anteO = anteEnabled && od.length ? od[0] : null;
// The anted card is set aside for the duel: remove it from the library so it
// can never be drawn or played while it is at stake (Part 1 fix -- previously
// the card stayed in pd/od and remained fully drawable).
if (anteP) pd.splice(0, 1);
if (anteO) od.splice(0, 1);

// The duel begins in a main phase.
return manaSurge({
ruleset,
...(dungeonMod && { dungeonMod }),
phase: PHASE.MAIN_1,
active: "p",
turn: 1,
landsPlayed: 0,
spellsThisTurn: 0,
totalCardsCast: 0,
peakDamage: 0,
// binderIds: Ring of Ma'ruf's "outside the game". The player's is a snapshot of
// the overworld binder (card IDs, crossing the World Map / Duel boundary the same
// way pDeckIds does); the opponent's is a pseudo-binder snapshotted from its
// archetype deck list. Read-only except for MARUF_PICK fetch-removal.
p: { life: startLife, lib: pd, hand: ph, bf: [], gy: [], exile: [], mana: { W:0,U:0,B:0,R:0,G:0,C:0 }, extraTurns: 0, mulls: 0, lifeAnim: null, poisonCounters: 0, channelActive: false, mulliganDecided: false, emblems: [], binderIds: [...binderIds], handBonus },
o: { life: oppLife ?? ruleset.startingLife, lib: od, hand: oh, bf: [], gy: [], exile: [], mana: { W:0,U:0,B:0,R:0,G:0,C:0 }, extraTurns: 0, mulls: 0, lifeAnim: null, poisonCounters: 0, channelActive: false, mulliganDecided: false, emblems: [], binderIds: [...(ARCHETYPES[oppArchKey]?.deck || ARCHETYPES.RED_BURN.deck)] },
stack: [],
attackers: [],
blockers: {},
selCard: null,
selTgt: null,
xVal: 1,
log: [{ text: "The duel begins.", type: "info", turn: 1 }],
over: null,
oppArch: ARCHETYPES[oppArchKey],
castleMod: castleMod || null,
anteP,
anteO,
// Additional ante-zone cards contributed mid-game (Contract from Below,
// Demonic Attorney, Rebirth, Jeweled Bird, Darkpact). anteExtraP holds cards
// the player owns; anteExtraO cards the opponent owns. Reconciled together
// with anteP/anteO by handleDuelEnd (winner takes the whole ante zone).
anteExtraP: [],
anteExtraO: [],
// Permanent ownership exchanges (Bronze Tablet, Tempest Efreet, Darkpact
// cross-ownership). Entries: { cardId, card, newOwner: 'p'|'o' }. Swept
// unconditionally by handleDuelEnd regardless of duel outcome.
ownershipChanges: [],
anteEnabled,
// Pending ante-related player decision (Rebirth ante choice, Bronze Tablet /
// Tempest Efreet pay-10-life choice, Darkpact ante-card pick). Shape:
// { kind, decider: 'p'|'o', data, queue }. Resolved via ANTE_CHOICE_RESOLVE.
pendingAnteChoice: null,
fogActive: false,
exileNextDeath: false,
pendingLotus: false,
pendingLotusIid: null,
pendingBop: false,
turnState: { damageLog: [], sengirDamagedIids: [], powerSurgeUntappedCount: 0, attackedThisCombat: [], mustAttackEligible: [], venomTargets: [], damageTakenThisTurn: {}, damageBySourceType: {}, damageShields: { p: [], o: [] }, filteredDamagePrevention: { p: [], o: [] }, creatureDamageShields: {}, landDestructionShields: {}, creaturesDiedThisTurn: [], sacrificedIids: [], activatedOnceIids: [], activationCounts: {}, endOfCombatDestroy: [], endOfCombatSacrifice: [], combatDamageShares: {} },
triggerQueue: [],
pendingChoice: null,
// Suspends processTriggerQueue for a triggered ability that needs a fresh
// battlefield target (Vesuvan Doppelganger's upkeep re-copy) rather than a
// fixed option list -- see ability.requiresTarget in resolveTrigger() and
// the RESOLVE_TRIGGER_TARGET action.
pendingTriggerTarget: null,
pendingUpkeepChoice: null,
// Extra queued upkeep choices for the same untap step (Part 3: upkeep-choice
// registry). pendingUpkeepChoice always holds the front slot; the null check
// on it (ADVANCE_PHASE gate, UI render gate) is unchanged -- when it resolves,
// UPKEEP_CHOICE_RESOLVE shifts the next entry (if any) off this queue.
pendingUpkeepChoiceQueue: [],
// Rukh Egg: "create a token at the beginning of the next end step." Drained
// in the PHASE.END block alongside returnToHandNextEnd.
pendingEndStepTokens: [],
// Hazezon Tamar: "create X Sand Warrior tokens at the beginning of your next
// upkeep." Same delayed-token shape as pendingEndStepTokens above, but keyed
// to upkeep and filtered by controller (see PHASE.UPKEEP) since -- unlike
// Rukh Egg's single-END-phase-per-turn-cycle assumption -- both players
// eventually get their own upkeep and this must only fire once, on the
// entering player's own next upkeep.
pendingUpkeepTokens: [],
// Giant Slug: "{5}: At the beginning of your next upkeep, choose a basic
// land type. This creature gains landwalk of the chosen type until the end
// of that turn." Sibling to pendingUpkeepTokens above -- same delayed
// one-shot-at-your-next-upkeep pattern, filtered by controller in
// PHASE.UPKEEP, but presents a basicLandTypeChoice instead of auto-creating
// tokens since the land type is the player's choice.
pendingUpkeepLandwalk: [],
// Darkpact: { caster, cards } where cards are the caster's own ante
// contributions (anteP/anteExtraP or anteO/anteExtraO). Resolved via
// RESOLVE_ANTE_EXCHANGE / DECLINE_ANTE_EXCHANGE. Distinct from the unused
// pendingAnteChoice scaffold above (never wired to a reducer case).
pendingAnteExchange: null,
// Circle of Protection / Eye for an Eye / Greater Realm of Preservation:
// { caster, mode, shieldSourceIid, shieldSourceName, pool } where pool is
// every legal "source of your choice" (matching permanents + stack spells).
// Resolved via RESOLVE_DAMAGE_SHIELD_CHOICE / DECLINE_DAMAGE_SHIELD_CHOICE.
pendingDamageShieldChoice: null,
pendingConditionalCounter: null,
// Cleanup-step hand-limit discard: { controller: 'p', count: number }. See
// docs/SYSTEMS.md Section 29. AI ('o') never sets this -- see the CLEANUP
// branch above.
pendingCleanupDiscard: null,
priorityWindow: false,
priorityPasser: null,
manaTapSnapshot: null,
additionalCostSnapshot: null,
pendingTutor: null,
pendingTransmuteSacrifice: null,
pendingTransmutePay: null,
pendingSphereTrigger: null,
});
}

// Phases where mana tapping and non-mana ability activation are illegal.
// Players declare attackers/blockers only; no priority is held.
const DECLARE_ONLY_PHASES = new Set([
  PHASE.COMBAT_ATTACKERS,
  PHASE.COMBAT_BLOCKERS,
]);

// --- DUEL REDUCER ------------------------------------------------------------
// Pure function: (GameState, GameAction) ? GameState
// This is the ONLY place GameState mutations are valid.

// Bad Karma: "Whenever a swamp is untapped, Bad Karma deals 1 damage to that swamp's controller."
// Injury: "Whenever enchanted creature becomes untapped, put a -1/-1 counter on it."
// Many things untap a permanent, so this compares before and after. Taking back a tap for mana is no untapping.
function whenUntapped(before, state, action) {
  const karmas = everyone(state).filter(c => c.id === "bad_karma" && !c.abilitiesLost);
  const injured = everyone(state).filter(c => !c.tapped && c.enchantments?.some(e => e.mod?.injures));
  const hexed = everyone(state).filter(c => !c.tapped && c.enchantments?.some(e => e.mod?.hex));
  if (!(karmas.length || injured.length || hexed.length) || state.over || /^(UNDO|LOAD|RESET|DEBUG)/.test(action.type)) return state;
  const wereTapped = new Set(everyone(before).filter(c => c.tapped).map(c => c.iid));
  const untapped = everyone(state).filter(c => !c.tapped && wereTapped.has(c.iid) && isLandOf(c, "Swamp"));
  const punished = untapped.reduce((s, swamp) => karmas.reduce((ns, karma) => triggerDamage(ns, karma, karma.controller, swamp.controller, 1), s), state);
  // Pettey's Hex: "Whenever enchanted permanent becomes untapped, Pettey's Hex deals 2 damage to that permanent's controller."
  const cursedToo = hexed.filter(c => wereTapped.has(c.iid)).flatMap(c => c.enchantments.filter(e => e.mod?.hex).map(aura => ({ c, aura })))
    .reduce((s, { c, aura }) => triggerDamage(s, auraCard(aura), aura.controller, c.controller, aura.mod.hex), punished);
  return injured.filter(c => wereTapped.has(c.iid)).flatMap(c => c.enchantments.filter(e => e.mod?.injures).map(aura => ({ c, aura })))
    .reduce((s, { c, aura }) => trigger(s, { card: auraCard(aura), controller: aura.controller, run: 'injure' }, { source: auraCard(aura), iid: c.iid }), cursedToo);
}

// Shadow: "Whenever Shadow is in your graveyard with two or more non-Shadow creature cards above it, return Shadow to the
// battlefield under its owner's control." What was put there later is above it. It doesn't trigger again while it waits (CR 603.8).
function raiseShadows(state) {
  if (state.over) return state;
  const waits = iid => [...(state.triggerQueue ?? []), ...state.stack.map(i => i.trigger)].some(t => t?.run === 'shadowRises' && t.args.iid === iid);
  return ["p", "o"].reduce((ns, w) => state[w].gy.reduce((s, card, i) => (card.id === "shadow"
    && state[w].gy.slice(i + 1).filter(c => isCre(c) && c.name !== card.name).length >= 2 && !waits(card.iid)
    ? trigger(s, { card, controller: w, run: 'shadowRises' }, { who: w, iid: card.iid }) : s), ns), state);
}

// Acid Rain: "When there are no creatures on the battlefield, sacrifice" it. The same way, it triggers once.
function dryAcidRain(state) {
  const rains = everyone(state).filter(c => c.sacrificeIfNoCreatures && !c.abilitiesLost);
  if (!rains.length || state.over || everyone(state).some(isCre)) return state;
  const waits = iid => [...(state.triggerQueue ?? []), ...state.stack.map(i => i.trigger)].some(t => t?.run === 'sacrifice' && t.args.iid === iid);
  return rains.filter(c => !waits(c.iid)).reduce((s, c) => trigger(s, { card: c, controller: c.controller, run: 'sacrifice', text: "When there are no creatures on the battlefield, sacrifice it." },
    { iid: c.iid, message: `${c.name} is sacrificed, because there are no creatures.` }), state);
}

// Reflection only catches damage once: what one action dealt.
// The same goes for Energy Boost.
const withoutSpent = state => ['reflections', 'boosts'].reduce((ns, kind) => (ns.turnState?.[kind]?.some(r => r.used)
  ? { ...ns, turnState: { ...ns.turnState, [kind]: ns.turnState[kind].filter(r => !r.used) } } : ns), state);

export function duelReducer(before, action) {
  const state = withColorBlindness(before);
  const ns = withColorBlindness(afterSubgame(unmasked(state, outOfLife(dryAcidRain(raiseShadows(buryShrunken(signaled(staffed(askWaiting(whenUntapped(state, cured(withoutSpent(moonlit(state, reduceAction(state, action), action))), action)))), action)))))));
  if (!stacksTriggers(ns) || NO_PRIORITY_AFTER.has(action.type)) return ns;
  // An ability that resolved without the stack was for mana.
  if (action.type === 'ACTIVATE_ABILITY' && ns.stack.length <= state.stack.length) return ns;
  return stackTriggers(ns);
}

/** Moonstone: gives back what the ability that was just activated cost too little. What was refused changes nothing. */
function moonlit(before, state, action) {
  const w = action.who || 'p';
  const isLotus = action.type === "CHOOSE_LOTUS_COLOR";
  if (state === before || state.pendingLotus || !(isLotus || action.type === "ACTIVATE_ABILITY" || action.type === "TAP_ART_MANA")) return state;
  const card = getBF(before, isLotus ? before.pendingLotusIid : action.iid);
  const gift = card && moonsOver(card, before) && (state.p !== before.p || state.o !== before.o || state.stack !== before.stack)
    ? moonGift(card, card.activatedAbilities?.find(a => a.id === action.abilityId) ?? (action.abilityId && card.lordAbilityGiven?.id === action.abilityId ? card.lordAbilityGiven : card.activated), before) : 0;
  return gift ? dlog({ ...state, [w]: { ...state[w], mana: { ...state[w].mana, C: (state[w].mana.C || 0) + gift } } }, `Moonstone: ${w} gets ${gift} colorless mana.`, "mana") : state;
}

/** El Timtor's Tiny Staff: "All auras attached to creatures lose all abilities and have 'Enchanted creature gets +1/+1.'" `quiet` keeps what an Aura did. */
function staffed(state) {
  const rules = everyone(state).some(c => c.quietsAuras && !c.abilitiesLost);
  const changes = e => c => (rules && isCre(c) ? !e.quiet : Boolean(e.quiet));
  const hosts = everyone(state).filter(c => c.enchantments?.some(e => changes(e)(c)));
  if (!hosts.length) return state;
  let ns = dlog(state, rules ? "The Auras on creatures only give +1/+1 now (El Timtor's Tiny Staff)." : "The Auras do what they did before.", "effect");
  for (const host of hosts) {
    for (const e of host.enchantments.filter(x => changes(x)(host))) {
      const { quiet, ...record } = e;
      const own = quiet ?? e.mod ?? {};
      const mod = quiet ? own : { power: 1, toughness: 1 };
      ns = altered(ns, host.iid, c => ({ enchantments: c.enchantments.map(x => (x.iid === e.iid ? { ...record, mod, ...(!quiet && { quiet: own }) } : x)),
        ...(!quiet && c.activated?.fromAura === e.iid && { activated: undefined }), ...(quiet && own.regenerationAura && { activated: ownAbility(c) || regenerationFrom(own, e.iid) }) }));
      ns = altered(ns, e.iid, c => (quiet ? (c.quieted ? { abilitiesLost: undefined, quieted: undefined } : {}) : c.abilitiesLost ? {} : { abilitiesLost: true, quieted: true }));
      if (!quiet && getBF(ns, host.iid).controlGrant?.grantorIid === e.iid) ns = revertControlGrant(ns, host.iid);
      if (quiet && own.givesControl) ns = changeControl(ns, host.iid, e.controller, { grantorIid: e.iid, condition: 'whileGrantorControlled' });
    }
  }
  return checkDeath(recomputeTypeEffects(ns));
}

/** Stunt Double: `newIid` from `who`'s hand takes the place of a creature, in combat and as a target too. */
function doubled(state, source, who, iid, newIid) {
  const old = getBF(state, iid);
  const swap = id => (id === iid ? newIid : id);
  const rekeyed = blocks => blocks && Object.fromEntries(Object.entries(blocks).map(([k, v]) => [swap(k), Array.isArray(v) ? v.map(swap) : swap(v)]));
  const { state: gone, tracking } = snapshotAndExileCreature(state, old);
  let ns = zMove(gone, newIid, who, old.controller, "bf");
  const fresh = getBF(ns, newIid);
  if (!fresh) return ns;
  ns = altered(ns, newIid, c => ({ standsInFor: tracking, tapped: c.tapped || Boolean(old.tapped) }));
  ns = { ...ns, stack: ns.stack.map(i => (i.targets?.includes(iid) ? { ...i, targets: i.targets.map(swap) } : i)) };
  // "If able": a Wall doesn't attack, and nobody blocks what they can't.
  const able = old.attacking ? !hasKw(fresh, KEYWORDS.DEFENDER.id, ns) : Boolean(old.blocking && getBF(ns, old.blocking) && canBlockDuel(fresh, getBF(ns, old.blocking), ns[old.controller].bf, ns));
  if (able) {
    for (const foe of everyone(state).filter(c => c.blocking === iid)) ns = altered(ns, foe.iid, () => ({ blocking: newIid }));
    const { fights, stayBlocked } = state.turnState;
    ns = { ...altered(ns, newIid, () => ({ attacking: old.attacking, blocking: old.blocking })), attackers: state.attackers.map(swap), blockers: rekeyed(state.blockers), ...(state.alsoBlocks && { alsoBlocks: rekeyed(state.alsoBlocks) }),
      turnState: { ...ns.turnState, ...(fights && { fights: fights.map(f => ({ ...f, attId: swap(f.attId), blId: swap(f.blId) })) }), ...(stayBlocked && { stayBlocked: stayBlocked.map(swap) }) } };
  }
  return checkDeath(recomputeTypeEffects(dlog(ns, `${source.name}: ${fresh.name} takes the place of ${old.name}.`, "effect")));
}
/** The stand-in has left before the end of the turn: what it stood in for goes to the graveyard with its Auras. */
function neverBack(state, { exiledCreatureIid: iid, exiledCreatureOwner: who, exiledAuraRecords }) {
  return exiledAuraRecords.reduce((s, aura) => (aura.kind === "kudzu" ? zMove(s, aura.iid, aura.controller, aura.controller, "gy")
    : aura.card ? { ...s, [aura.card.controller]: { ...s[aura.card.controller], gy: [...s[aura.card.controller].gy, aura.card.ownCard ?? aura.card] } } : s), zMove(state, iid, who, who, "gy"));
}
/** Enqueue: whether a card in `who`'s hand has to wait for another one. Lands and instants never do. */
const inLine = c => !isLand(c) && !isInst(c);
export const waitsInLine = (card, state, who) => inLine(card) && state[who].hand.some(c => c.iid === card.iid) && state[who].hand.find(inLine).iid !== card.iid
  && everyone(state).some(c => c.id === "enqueue" && !c.abilitiesLost);
/** Polymorph: `iid` is a copy of `model` from now on, for as long as it stays. */
function polymorphed(state, source, iid, model) {
  const self = getBF(state, iid);
  const on = auraOn(state, iid);
  let ns = on?.record ? letGo(state, on.host, iid) : altered(state, iid, () => ({ enchantedLandIid: undefined, enchantedCreatureIid: undefined }));
  ns = applyPermanentCopy(ns, iid, model).state;
  if (!self.isToken) ns = altered(ns, iid, () => ({ ownCard: self.ownCard ?? { ...printedOf(self), iid } }));
  ns = recomputeTypeEffects(dlog(ns, `${source.name}: ${self.name} becomes a copy of ${model.name}.`, "effect"));
  if (!isCre(getBF(ns, iid))) ns = outOfCombat(ns, iid);
  // An Aura on it stays only if it could go there.
  for (const aura of getBF(ns, iid).enchantments ?? []) {
    const fits = ENCHANTABLE[/^Enchant (\w+)/im.exec(auraCard(aura).text ?? "")?.[1].toLowerCase()] ?? isCre;
    if (!fits(getBF(ns, iid))) ns = destroyAura(ns, getBF(ns, iid), aura);
  }
  if (getBF(ns, iid)?.subtype?.includes("Aura")) ns = askLater(ns, 'copyHost', { iid });
  return checkLegendRule(checkDeath(checkControlGrants(ns)));
}
/** Spectral Chaos: every "p" of the duel becomes an "o" and the other way round, except what is about the people and not about the game. */
const KEPT_BY_PLAYERS = ["handBonus", "binderIds", "mulls", "mulliganDecided"];
const KEPT_BY_DUEL = new Set(["log", "ruleset", "oppArch", "castleMod", "dungeonMod", "over", "anteP", "anteO", "anteExtraP", "anteExtraO", "ownershipChanges", "manaTapSnapshot", "additionalCostSnapshot"]);
export function tradedPlaces(state) {
  const other = { p: "o", o: "p" };
  const turned = x => (typeof x === "string" ? other[x] ?? x : Array.isArray(x) ? x.map(turned) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [other[k] ?? k, turned(v)])) : x);
  const ns = Object.fromEntries(Object.entries(state).map(([k, v]) => [other[k] ?? k, KEPT_BY_DUEL.has(k) ? v : turned(v)]));
  for (const who of ["p", "o"]) ns[who] = { ...ns[who], ...Object.fromEntries(KEPT_BY_PLAYERS.map(key => [key, state[who][key]])) };
  return { ...ns, manaTapSnapshot: null, additionalCostSnapshot: null };
}

/** Semaphore, whenever state-based actions are checked: destroys its two permanents if both are tapped, and goes once one of them has left. */
function signaled(state) {
  return everyone(state).filter(c => c.signals && !c.abilitiesLost).reduce((s, source) => {
    if (!getBF(s, source.iid)) return s;
    const two = source.signals.map(iid => getBF(s, iid));
    const doomed = two.every(c => c?.tapped) ? two.filter(c => !hasKw(c, KEYWORDS.INDESTRUCTIBLE.id, s)) : [];
    const ns = doomed.reduce((acc, c) => (getBF(acc, c.iid) ? destroyPermanent(acc, getBF(acc, c.iid), source) : acc), s);
    return source.signals.every(iid => getBF(ns, iid)) || !getBF(ns, source.iid) ? ns : dlog(zMove(ns, source.iid, source.controller, source.controller, "gy"), `${source.name} is sacrificed.`, "effect");
  }, state);
}

function reduceAction(state, action) {
if (state.over && action.type !== "RESET" && action.type !== "LOAD_STATE") return state;
let s = state;

switch (action.type) {

case "LOAD_STATE": return action.state;

case "TAP_LAND": {
  if (DECLARE_ONLY_PHASES.has(s.phase)) return dlog(s, "Cannot tap mana during declare phase.", "rule");
  let ns = s;
  if (action.who === 'p' && ns.manaTapSnapshot === null && (ns.stack?.length ?? 0) === 0) {
    ns = {
      ...ns,
      manaTapSnapshot: {
        pBfTapped: ns.p.bf.map(c => ({ iid: c.iid, tapped: c.tapped })),
        pMana: { ...ns.p.mana },
      },
    };
  }
  return applyOvergrowthTap(ns, action.who, action.iid, action.mana);
}

case "TAP_ART_MANA": {
  if (DECLARE_ONLY_PHASES.has(s.phase)) return dlog(s, "Cannot tap mana during declare phase.", "rule");
  const w = action.who;
  const c = s[w].bf.find(x => x.iid === action.iid);
  if (!c || c.tapped || c.abilitiesLost || !c.activated?.effect?.startsWith("addMana") || !isTimeFor(c.activated, s, w) || isMad(c)) return s; // Lunar Ring, Madness
  let ns = s;
  if (action.who === 'p' && ns.manaTapSnapshot === null && (ns.stack?.length ?? 0) === 0) {
    ns = {
      ...ns,
      manaTapSnapshot: {
        pBfTapped: ns.p.bf.map(card => ({ iid: card.iid, tapped: card.tapped })),
        pMana: { ...ns.p.mana },
      },
    };
  }
  // Birds of Paradise and Black Lotus make whichever color the action asks for, as
  // TAP_LAND does. The player's Lotus goes through ACTIVATE_ABILITY and its picker.
  const asked = "WUBRG".includes(action.mana) ? action.mana : "";
  const ms = { addManaAny: asked, addMana3Any: asked.repeat(3), addManaReflected: reflectedColor(s, w) }[c.activated.effect]
    ?? (c.activated.mana || "");
  ns = tapPermanent(ns, w, action.iid);
  if (makesHalf(c)) return withHalf(ns, w, asked || "W", c); // Mox Diamond
  if (c.activated.effect === "addMana3Any" && asked) {
    ns = zMove(ns, c.iid, w, w, "gy");
    if (w === 'p') ns = { ...ns, manaTapSnapshot: null }; // A sacrifice can't be undone.
  }
  const mp = { ...ns[w].mana };
  for (const ch of ms) if ("WUBRGC".includes(ch)) mp[ch] = (mp[ch] || 0) + 1;
  mp.C = (mp.C || 0) + dolphinHelp(c, s);
  return dlog({ ...ns, [w]: { ...ns[w], mana: mp } }, `${w} taps ${c.name} for mana.`, "mana");
}

case "UNDO_MANA_TAPS": {
  if (s.pendingLotus) return s; // cancel path owns rollback while picker is open
  const snap = s.manaTapSnapshot;
  if (!snap) return s;
  const restoredBf = s.p.bf.map(c => {
    const snapEntry = snap.pBfTapped.find(e => e.iid === c.iid);
    if (!snapEntry) return c;
    return { ...c, tapped: snapEntry.tapped };
  });
  let ns = {
    ...s,
    p: { ...s.p, bf: restoredBf, mana: { ...snap.pMana } },
    manaTapSnapshot: null,
  };
  return dlog(ns, "Mana taps undone.", "mana");
}

case "UNDO_ADDITIONAL_COST": {
  const snap = s.additionalCostSnapshot;
  if (!snap) return s;
  if (snap.type === 'sacrificeCreature') {
    const w = snap.card.controller ?? 'p';
    const bf = [...s[w].bf];
    let idx = snap.bfIndex;
    if (idx < 0 || idx > bf.length) {
      console.warn(`[DuelCore] UNDO_ADDITIONAL_COST: bfIndex ${snap.bfIndex} out of range, clamping`);
      idx = Math.max(0, Math.min(idx, bf.length));
    }
    bf.splice(idx, 0, snap.card);
    const gy = s[w].gy.filter(x => x.iid !== snap.card.iid);
    const ns = { ...s, [w]: { ...s[w], bf, gy }, additionalCostSnapshot: null };
    return dlog(ns, "Sacrifice undone.", "effect");
  }
  if (snap.type === 'sacrificeLand') {
    const w = snap.card.controller ?? 'p';
    const bf = [...s[w].bf];
    let idx = snap.bfIndex;
    if (idx < 0 || idx > bf.length) {
      console.warn(`[DuelCore] UNDO_ADDITIONAL_COST: bfIndex ${snap.bfIndex} out of range, clamping`);
      idx = Math.max(0, Math.min(idx, bf.length));
    }
    bf.splice(idx, 0, snap.card);
    const gy = s[w].gy.filter(x => x.iid !== snap.card.iid);
    const ns = { ...s, [w]: { ...s[w], bf, gy }, additionalCostSnapshot: null };
    return dlog(ns, "Sacrifice undone.", "effect");
  }
  return s;
}

case "PLAY_LAND": {
  const w = action.who;
  const c = s[w].hand.find(x => x.iid === action.iid);
  const fastbonds = s[w].bf.filter(x => x.id === "fastbond");
  const fastbondActive = fastbonds.length > 0;
  if (s.stack?.length > 0) return dlog(s, 'Cannot play a land while spells are on the stack.', 'rule');
  // Worms of the Earth: "Players can't play lands." (The other half of its
  // text -- "Lands can't enter the battlefield" -- is covered by the
  // matching guard at the top of zMove.)
  if ([...s.p.bf, ...s.o.bf].some(x => x.name === "Worms of the Earth")) {
    return dlog(s, "Worms of the Earth: players can't play lands.", "rule");
  }
  if (c && isBottled(c, s)) return dlog(s, `City in a Bottle: ${c.name} can't be played.`, "rule");
  if (c && isOneTooMany(c, s, w)) return dlog(s, `${w} can't play ${c.name} now.`, "rule");
  if (!c) return playedFromExile(s, action);
  if (!isLand(c) || s.active !== w || (s.phase !== PHASE.MAIN_1 && s.phase !== PHASE.MAIN_2) || (s.landsPlayed >= landDrops(s, w) && !fastbondActive)) return s;
  const prevLandsPlayed = s.landsPlayed;
  // summoningSick was previously hardcoded false here (lands had no {T}-ability
  // sickness restriction). Now that a land can be animated into a creature
  // (Living Lands, Kormus Bell) it must track sickness like any other permanent --
  // see docs/SYSTEMS.md S18.9.
  const lArr = { ...c, controller: w, tapped: kismetTaps(s, c, w), summoningSick: !hasKw(c, KEYWORDS.HASTE.id), attacking: false, blocking: null, damage: 0, counters: {},
    ...randomTraits(c, s, w) };
  s = { ...s, [w]: { ...s[w], hand: s[w].hand.filter(x => x.iid !== action.iid), bf: [...s[w].bf, lArr] }, landsPlayed: s.landsPlayed + 1 };
  if (prevLandsPlayed >= 1) for (const fastbondCard of fastbonds) {
    s = hurt(s, w, 1, "Fastbond", { sourceIid: fastbondCard.iid, sourceType: inferSourceType(fastbondCard) });
    s = dlog(s, `Fastbond: ${w} takes 1 damage for playing an extra land.`, "damage");
  }
  s = recomputeTypeEffects(s);
  s = checkLegendRule(s);
  return processTriggerQueue(entered(dlog(s, `${w} plays ${c.name}.`, "play"), c.iid));
}

case "CAST_SPELL": {
  const w = action.who;
  const c = s[w].hand.find(x => x.iid === action.iid);
  if (!c) return playedFromExile(s, action);
  // Word of Command has it cast while that resolves, whatever its type (CR 608.2g).
  const isSorcerySpeed = !isQuick(c) && !action.commanded;
  if (isSorcerySpeed) {
    if (s.active !== w) {
      console.warn(`[DuelCore] CAST_SPELL blocked: ${c.name} is sorcery speed and ${w} is not active player`);
      return s;
    }
    if (!SORCERY_SPEED_PHASES.includes(s.phase)) {
      console.warn(`[DuelCore] CAST_SPELL blocked: ${c.name} requires sorcery speed (phase=${s.phase})`);
      return s;
    }
    if (s.stack && s.stack.length > 0) {
      console.warn(`[DuelCore] CAST_SPELL blocked: ${c.name} requires sorcery speed (stack=${s.stack.length})`);
      return s;
    }
  }
  // Counter-spell legality: must have a valid target on the stack at cast time.
  const COUNTER_EFFECTS = new Set(['counter','counterCreature','powerSink']);
  if (COUNTER_EFFECTS.has(c.effect)) {
    const eligible = s.stack.filter(i => {
      if (c.effect === 'counterCreature') return isCre(i.card);
      return true;
    });
    if (!eligible.length) {
      console.warn(`[DuelCore] CAST_SPELL blocked: ${c.name} requires a spell on the stack`);
      return s;
    }
    if (c.id === 'spell_blast') {
      const xSpendCheck = action.xVal || s.xVal || 1;
      if (!s.stack.some(i => i.card.cmc === xSpendCheck)) {
        console.warn(`[DuelCore] CAST_SPELL blocked: Spell Blast X=${xSpendCheck} but no matching CMC on stack`);
        return s;
      }
    }
  }
  if (c.effect in CAN_COUNTER && !s.stack.some(i => CAN_COUNTER[c.effect](i, s, w) && (!action.tgt || action.tgt === i.id))) {
    return dlog(s, `${c.name} has nothing to counter.`, "rule");
  }
  if (!castableNow(c, s, w)) return dlog(s, `${c.name} can't be cast now.`, "rule");
  // Semaphore: "As you cast Semaphore, choose two untapped permanents."
  if (c.effect === "semaphore" && (action.tgt === action.tgt2 || ![action.tgt, action.tgt2].every(t => getBF(s, t) && !getBF(s, t).tapped))) return dlog(s, `${c.name} needs two untapped permanents.`, "rule");
  // BEB/REB legality: must have a red/blue spell on stack OR a red/blue permanent on bf.
  if (c.effect === 'destroyRedOrCounter') {
    const hasRedSpell = s.stack.some(i => hasColor(i.card, 'R'));
    const hasRedPerm = [...s.p.bf, ...s.o.bf].some(i => hasColor(i, 'R'));
    if (!hasRedSpell && !hasRedPerm) {
      console.warn(`[DuelCore] CAST_SPELL blocked: Blue Elemental Blast requires a red target`);
      return s;
    }
  }
  if (c.effect === 'destroyBlueOrCounter') {
    const hasBlueSpell = s.stack.some(i => hasColor(i.card, 'U'));
    const hasBluePerm = [...s.p.bf, ...s.o.bf].some(i => hasColor(i, 'U'));
    if (!hasBlueSpell && !hasBluePerm) {
      console.warn(`[DuelCore] CAST_SPELL blocked: Red Elemental Blast requires a blue target`);
      return s;
    }
  }
  // Relic Bind: "Enchant artifact an opponent controls." No existing declarative
  // convention restricts an Aura's legal host by controller (Living Artifact's
  // "enchant artifact" and Kudzu's "enchant land" both accept any host), so this
  // is a small card-specific addition to the same per-card CAST_SPELL gate
  // pattern used by BEB/REB/Reset above, rather than a new general mechanism.
  if (c.id === 'relic_bind') {
    const rbTgt = [...s.p.bf, ...s.o.bf].find(x => x.iid === action.tgt);
    if (!rbTgt || rbTgt.controller === w) {
      console.warn(`[DuelCore] CAST_SPELL blocked: Relic Bind must enchant an artifact an opponent controls`);
      return s;
    }
  }
  // Reset: "Cast this spell only during an opponent's turn after their upkeep step."
  // Adapted from Card-Forge/forge (r/reset.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (c.id === 'reset') {
    if (s.active === w) {
      console.warn(`[DuelCore] CAST_SPELL blocked: Reset can only be cast during an opponent's turn`);
      return s;
    }
    if (s.phase === PHASE.UNTAP || s.phase === PHASE.UPKEEP) {
      console.warn(`[DuelCore] CAST_SPELL blocked: Reset can only be cast after the upkeep step`);
      return s;
    }
  }
  // Blaze of Glory: "Cast this spell only during combat before blockers are
  // declared." The only priority window that falls before blockers are
  // declared AND after attackers are known is COMBAT_AFTER_ATTACKERS
  // (COMBAT_ATTACKERS itself has no priority window -- see PRIORITY_PHASES
  // in phases.js). Target must be a creature the DEFENDING player controls;
  // either player may be the caster (the attacker can force an overextended
  // chump block, the defender can consolidate blocks onto one creature --
  // both are legal per the oracle text, which doesn't restrict the caster).
  if (c.id === 'blaze_of_glory') {
    if (s.phase !== PHASE.COMBAT_AFTER_ATTACKERS || !s.attackers.length) {
      console.warn(`[DuelCore] CAST_SPELL blocked: Blaze of Glory can only be cast during combat before blockers are declared`);
      return s;
    }
    const bogTgt = [...s.p.bf, ...s.o.bf].find(x => x.iid === action.tgt);
    const bogDefender = s.active === 'p' ? 'o' : 'p';
    if (!bogTgt || !isCre(bogTgt) || bogTgt.controller !== bogDefender) {
      console.warn(`[DuelCore] CAST_SPELL blocked: Blaze of Glory must target a creature the defending player controls`);
      return s;
    }
  }
  // Protection-from-targeting legality (S17.6.3/T extension): if the chosen
  // target resolves to a permanent with protection from this spell's source,
  // reject the cast outright -- no stack item, no mana spent. action.tgt2 is the
  // second target of a spell with two (Ashes to Ashes), action.moreTgts the others of one with any number (Dwarven Song).
  const chosenTargets = [...new Set([action.tgt, action.tgt2, ...(action.moreTgts ?? [])].filter(Boolean))];
  for (const chosen of chosenTargets) {
    const tgtPerm = chosen && getBF(s, chosen);
    // Clone and its like only choose what they copy, so neither rule is about them.
    if (!tgtPerm || c.effect in COPIERS || FLIPPED.has(c.effect) || c.effect === "semaphore") continue;
    if (isProtectedFromSource(tgtPerm, c, s)) {
      const quality = isArt(c) ? 'artifact' : ({ W:'white', U:'blue', B:'black', R:'red', G:'green' }[computeCharacteristics(c, s).color] || 'colorless');
      return dlog(s, `${c.name} can't target ${tgtPerm.name} (protection from ${quality}).`, 'rule');
    }
    if (isUntargetable(tgtPerm, s, true)) return dlog(s, `${tgtPerm.name} can't be the target of ${c.name}.`, 'rule');
  }
  const hasX = c.cost?.toUpperCase().includes('X');
  let chosenX = action.xVal || s.xVal || 1;
  // Part Water: "X target creatures".
  if (c.moreTargets === 'X') chosenX = chosenTargets.length;
  // Unnatural Selection: "without paying its mana cost", so X is 0 unless they pay for it.
  if (action.free) chosenX = action.xVal ?? 0;
  if (hasX) chosenX = fixedXOf(c, s, w) ?? chosenX;
  // Word of Command names one target at most, so that is all such a spell has then.
  const burns = c.effect === 'burnEach' ? burnsOf(c, chosenX, action.kicked)?.length ?? NaN : 0;
  if (c.effect === 'burnEach' && (!(action.commanded ? chosenTargets.length <= burns : chosenTargets.length === burns) || !chosenTargets.every(t => t === 'p' || t === 'o' || isCre(getBF(s, t) ?? {})))) {
    return dlog(s, `${c.name}: not the right targets.`, 'rule');
  }
  if (c.effect === 'alterLand' && !chosenTargets.every(t => getBF(s, t) && isLandOf(getBF(s, t), action.hack?.from))) return dlog(s, `${c.name}: not the right targets.`, 'rule');
  // Swarm: "Multikicker {G}{W}", any number of times.
  if (c.multikicker && action.kicked && action.kicked !== c.multikicker.repeat(action.kicked.length / c.multikicker.length)) return dlog(s, `${c.name} can't be kicked like that.`, 'rule');
  const printedCost = c.ways || c.multikicker ? c.cost + (action.kicked ?? '') : c.cost; // Plasma Balls, "Kicker {B} or {G}"
  // North Star isn't used up by a spell that doesn't need it.
  const ownCost = applyCostTax(printedCost, c, { ...s, [w]: { ...s[w], northStar: undefined } });
  const guided = Boolean(s[w].northStar) && !canPay(s[w].mana, ownCost, hasX ? xToPay(c, s, chosenX) : 0);
  const taxedCastCost = action.free ? "0" : guided ? applyCostTax(printedCost, c, s) : ownCost;
  let xSpend = hasX ? xToPay(c, s, chosenX) : 0;
  if (c.id === 'power_sink') {
    // The caster pays for X like any other X spell, but never more than is left in
    // the pool. The web UI has no X step for this card and may have tapped only {U}.
    const pool = Object.values(s[w].mana).reduce((a, v) => a + v, 0);
    const fixed = Object.values(parseMana(taxedCastCost)).reduce((a, v) => a + v, 0);
    const free = 99 - xToPay(c, s, 99); // With a Stone Calendar.
    chosenX = Math.max(0, Math.min(action.xVal ?? pool, pool - fixed + free));
    xSpend = xToPay(c, s, chosenX);
  }
  if (!canPay(s[w].mana, taxedCastCost, xSpend)) return s;
  const onlyX = hasX && xLimitsOf(c) ? xSymbols(c, xSpend, symbols => canPay(s[w].mana, taxedCastCost + symbols)) : null;
  if (onlyX !== null && onlyX.length < xSpend) return dlog(s, `${c.name}: not enough of the mana that can pay for X.`, "rule");
  const castCost = taxedCastCost + (onlyX ?? "");
  if (w === "p" && s.castleMod?.name === "Tidal Lock" && (s.spellsThisTurn || 0) >= 1) return dlog(s, "Tidal Lock: only one spell per turn.", "effect");
  // Additional cost to cast (Sacrifice): paid atomically as part of this same
  // CAST_SPELL transaction, before mana payment. See ENGINE_CONTRACT_SPEC.md.
  let additionalCostPaid = null;
  if (c.additionalCost?.type === 'sacrificeCreature') {
    const sacIdx = s[w].bf.findIndex(x => x.iid === action.additionalCostIid);
    const sacCard = sacIdx >= 0 ? s[w].bf[sacIdx] : null;
    if (!sacCard || !isCre(sacCard)) {
      console.warn(`[DuelCore] CAST_SPELL blocked: ${c.name} additional cost requires a creature the caster controls`);
      return s;
    }
    s = { ...s, additionalCostSnapshot: { type: 'sacrificeCreature', card: { ...sacCard }, bfIndex: sacIdx } };
    s = zMove(s, sacCard.iid, w, w, "gy");
    s = dlog(s, `${w} sacrifices ${sacCard.name} as an additional cost.`, "effect");
    additionalCostPaid = { type: 'sacrificeCreature', card: { ...sacCard } };
  }
  // Mana Vortex: "When you cast this spell, counter it unless you sacrifice a
  // land." SIMPLIFICATION -- this is technically a cast trigger with its own
  // counter effect, not a hard additional cost, but folding it into the same
  // additionalCost gate as sacrificeCreature above (atomic, pre-mana-payment)
  // produces the same practical result ("you cannot finish casting this
  // spell without giving up a land") with no new mechanism. The zero-lands
  // legality gate (see beginCastFlow in useDuelController.ts) prevents even
  // starting the cast rather than casting-then-countering.
  if (c.additionalCost?.type === 'sacrificeLand') {
    const sacIdx = s[w].bf.findIndex(x => x.iid === action.additionalCostIid);
    const sacCard = sacIdx >= 0 ? s[w].bf[sacIdx] : null;
    if (!sacCard || !isLand(sacCard)) {
      console.warn(`[DuelCore] CAST_SPELL blocked: ${c.name} additional cost requires a land the caster controls`);
      return s;
    }
    s = { ...s, additionalCostSnapshot: { type: 'sacrificeLand', card: { ...sacCard }, bfIndex: sacIdx } };
    s = zMove(s, sacCard.iid, w, w, "gy");
    s = dlog(s, `${w} sacrifices ${sacCard.name} as an additional cost.`, "effect");
    additionalCostPaid = { type: 'sacrificeLand', card: { ...sacCard } };
  }
  // Arizona Phoenix: "exile a creature card from your graveyard."
  if (c.additionalCost?.type === 'exileCreature') {
    const fuel = s[w].gy.find(x => x.iid === action.additionalCostIid);
    if (!fuel || !isCre(fuel)) return dlog(s, `${c.name} needs a creature card from ${w}'s graveyard.`, "rule");
    s = dlog(zMove(s, fuel.iid, w, w, "exile"), `${w} exiles ${fuel.name} for ${c.name}.`, "effect");
    additionalCostPaid = { type: 'exileCreature', card: { ...fuel } };
  }
  s = { ...s, manaTapSnapshot: null };
  let manaAfterPay = payMana(s[w].mana, castCost);
  if (xSpend > 0 && onlyX === null) {
    let remaining = xSpend;
    const xmp = { ...manaAfterPay };
    for (const col of ['W','U','B','R','G','C']) {
      if (remaining <= 0) break;
      const take = Math.min(xmp[col] || 0, remaining);
      xmp[col] = (xmp[col] || 0) - take;
      remaining -= take;
    }
    manaAfterPay = xmp;
  }
  s = { ...s, [w]: { ...s[w], mana: manaAfterPay, hand: s[w].hand.filter(x => x.iid !== action.iid), ...(guided && { northStar: undefined }) } };
  const item = { id: makeId(), card: c, caster: w, targets: chosenTargets, xVal: chosenX,
    fromColor: action.fromColor, toColor: action.toColor, fromKw: action.fromKw, toKw: action.toKw, additionalCostPaid,
    ...(action.hack && { hack: action.hack }), ...(action.mark && { mark: action.mark }), ...(action.kicked && { kicked: action.kicked }) };
  if (w === "p") s = { ...s, spellsThisTurn: (s.spellsThisTurn || 0) + 1 };
  if (w === "p") s = { ...s, totalCardsCast: (s.totalCardsCast || 0) + 1 };
  const xSuffix = hasX && chosenX > 0 ? ` (X=${chosenX})` : '';
  const tgtLabel = (() => {
    const t = action.tgt;
    if (!t) return '';
    if (t === 'p' || t === 'player' || t === 'player-p') return ' targeting Player';
    if (t === 'o' || t === 'opponent' || t === 'player-o') return ' targeting Opponent';
    const tgtCard = s.p.bf.find(x => x.iid === t) || s.o.bf.find(x => x.iid === t)
                 || s.p.gy.find(x => x.iid === t) || s.o.gy.find(x => x.iid === t);
    if (tgtCard) return ` targeting ${tgtCard.name}`;
    const stackItem = s.stack.find(i => i.id === t);
    if (stackItem) return ` targeting ${stackItem.card?.name ?? 'stack spell'}`;
    return '';
  })();
  let castState = dlog(
    { ...s, stack: [...s.stack, item], priorityWindow: true, priorityPasser: null, additionalCostSnapshot: null },
    `${w} casts ${c.name}${xSuffix}${tgtLabel}.`,
    "play"
  );
  // ON_SPELL_CAST: generic cast-triggered event, emitted after the spell is legally
  // placed on the stack (not at resolution). `colors` splits the single-string
  // `color` field (e.g. "UB" for multicolor) into an array for condition matching.
  castState = emitEvent(castState, { type: 'ON_SPELL_CAST', payload: {
    casterId: w,
    cardIid: c.iid,
    cardType: c.type,
    isArtifact: isArt(c),
    isCreature: isCre(c),
    colors: c.color ? c.color.split('') : [],
  } });
  castState = notedDeed(processTriggerQueue(castState), w);
  if (isInst(c)) {
    // Ichneumon Druid: "Whenever an opponent casts an instant spell other than the first instant spell that player casts
    // each turn, this creature deals 4 damage to that player."
    const before = castState.turnState.instantsCast?.[w] ?? 0;
    castState = { ...castState, turnState: { ...castState.turnState, instantsCast: { ...castState.turnState.instantsCast, [w]: before + 1 } } };
    const foe = w === 'p' ? 'o' : 'p';
    for (const druid of before ? castState[foe].bf.filter(x => x.id === 'ichneumon_druid' && !x.abilitiesLost) : []) {
      castState = triggerDamage(castState, druid, foe, w, 4, { event: 'ON_SPELL_CAST' });
    }
  }
  for (const { source, cost } of spellTaxes(castState, item)) {
    castState = trigger(castState, { card: source, controller: source.controller, run: 'taxSpell', event: 'ON_SPELL_CAST' }, { itemId: item.id, source, cost });
  }
  // Sphere lifegain cycle: scan battlefields for matching artifact triggers.
  // Fires on cast (not resolution), includes caster's own spells per oracle text.
  const SPHERE_COLOR_MAP = { crystal_rod: 'U', iron_star: 'R', ivory_cup: 'W', wooden_sphere: 'G' };
  const castColor = c.color;
  if (castColor) {
    const triggers = [];
    for (const who of ['p', 'o']) {
      for (const perm of castState[who].bf) {
        if (castColor.includes(SPHERE_COLOR_MAP[perm.id])) {
          const totalMana = Object.values(castState[who].mana).reduce((acc, v) => acc + v, 0);
          if (totalMana >= 1) {
            triggers.push({ sphereCardId: perm.id, sphereCardName: perm.name, controller: who });
          }
        }
      }
    }
    if (triggers.length > 0) {
      const [first, ...rest] = triggers;
      return { ...castState, pendingSphereTrigger: { sphereCardId: first.sphereCardId, sphereCardName: first.sphereCardName, controller: first.controller, queue: rest } };
    }
  }
  return castState;
}

case "RESOLVE_STACK": {
  if (!s.stack.length) return s;
  const top = s.stack[s.stack.length - 1];
  // Close the priority window when resolving; DuelScreen stack-length watcher reopens it
  // if more items remain.
  s = { ...s, stack: s.stack.slice(0, -1), priorityWindow: false, priorityPasser: null, turnState: { ...s.turnState,
    actor: top.caster, // Psychic Purge asks whose spell or ability causes a discard.
    acting: { iid: top.card.iid, who: top.caster }, // Until it has resolved. See noteDestroyed.
    ...(isSort(top.card) && !top.isAbility && !top.isCopy && { sorceries: [...(s.turnState.sorceries ?? []), { iid: top.card.iid, who: top.caster, damage: 0 }] }) } };
  // action.copyTgt: the new target for the copy that Fork makes.
  const lostHost = !top.isAbility && top.card.subtype?.includes("Aura") && top.card.effect !== "reanimate" && top.targets?.[0] && !getBF(s, top.targets[0]);
  // Lurker, Anti-Magic Aura and Spectral Cloak: what can't be targeted any more is no longer a legal target.
  const hidden = !top.trigger && !lostHost && !(top.card.effect in COPIERS) && top.card.effect !== "semaphore" && !FLIPPED.has(top.card.effect) &&top.targets?.length > 0
    && top.targets.every(t => getBF(s, t) && t !== top.card.iid && isUntargetable(getBF(s, t), s, !top.isAbility));
  const foiled = `${top.card.name} fizzles -- its target can't be targeted.`;
  // Helm of Disorder and Helm of Order: they only have to be there as the spell starts to resolve.
  // Crystal Sceptre and its like: "Whenever a blue spell resolves, you gain 1 life." Rainbow Orb: a multicolor one.
  const spellColors = [..."WUBRG"].filter(color => hasColor(top.card, color));
  const heeds = c => (c.onChaoticSpell && isChaotic(top.card) && !(c.onChaoticSpell.foesOnly && c.controller === top.caster))
    || (c.lifePerSpell && (c.lifePerSpell === "multicolor" ? spellColors.length > 1 : spellColors.includes(c.lifePerSpell)));
  const helms = !top.isAbility && !lostHost && !hidden ? everyone(s).filter(c => heeds(c) && !c.abilitiesLost) : [];
  // Tinkerer: "Whenever an artifact spell you control resolves". The same way.
  const tinkerers = !top.isAbility && !lostHost && !hidden && isArt(top.card) ? s[top.caster].bf.filter(c => c.drawsOnArtifact && !c.abilitiesLost) : [];
  s = lostHost ? auraWithoutHost(s, top.card, top.caster, `${top.card.name} fizzles -- its target is gone.`)
    : hidden ? (isPerm(top.card) && !top.isAbility ? auraWithoutHost(s, top.card, top.caster, foiled) : dlog(s, foiled, 'effect'))
    : top.trigger
    ? processTriggerQueue({ ...s, triggerQueue: [{ ...top.trigger, card: top.trigger.card ?? top.card, resolving: true }, ...s.triggerQueue] })
    : resolveEff(s, action.copyTgt ? { ...top, copyTgt: action.copyTgt } : top);
  if (isPerm(top.card) && !isLand(top.card) && !top.isAbility) {
    // Guard: if resolveEff already placed the permanent on the bf (e.g. copyPermanentCharacteristics),
    // skip the normal ETB push so we don't double-add the original card object.
    // Mold Demon: skipEtbPush additionally covers "placed then immediately
    // removed" (sacrificed itself as its own ETB condition) -- alreadyOnBf alone
    // can't distinguish that from "never placed yet" since both read false.
    // Adapted from Card-Forge/forge (m/mold_demon.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    const alreadyOnBf = s[top.caster].bf.some(c => c.iid === top.card.iid);
    const skipEtbPush = s.skipEtbPush;
    if (skipEtbPush) s = { ...s, skipEtbPush: false };
    if (!alreadyOnBf && !skipEtbPush) {
      const pArr = {
        ...top.card,
        controller: top.caster,
        // Bronze Tablet: "This artifact enters tapped."
        tapped: kismetTaps(s, top.card, top.caster) || !!top.card.entersTapped,
        summoningSick: !hasKw(top.card, KEYWORDS.HASTE.id),
        attacking: false,
        blocking: null,
        damage: 0,
        counters: { ...(top.card.etbCounters || {}), ...(top.card.entersWithX && { [top.card.entersWithX === true ? "P1P1" : top.card.entersWithX]: top.xVal || 0 }), // Swamp Hydra, Viscous Blob
          ...(top.card.multikicker && top.kicked && { P1P1: top.kicked.length / top.card.multikicker.length }) }, // Swarm, Army Ants
        enterTs: (s.layerClock ?? 0) + 1,
        ...randomTraits(top.card, s, top.caster),
        // Arizona Phoenix. In any other zone it reads as printed.
        ...(top.additionalCostPaid?.type === 'exileCreature' && { power: sizeFrom(top.additionalCostPaid.card), toughness: sizeFrom(top.additionalCostPaid.card),
          printedWords: { power: top.card.power, toughness: top.card.toughness } }),
      };
      s = { ...s, layerClock: pArr.enterTs, [top.caster]: { ...s[top.caster], bf: [...s[top.caster].bf, pArr] } };
    }
    if (!lostHost && CARD_HANDLERS[top.card.name]?.onResolve) {
      const pOnBf = s[top.caster].bf.find(x => x.iid === top.card.iid) || pArr;
      const result = CARD_HANDLERS[top.card.name].onResolve(s, pOnBf, top.targets || [], top.xVal);
      if (result) s = result;
    }
  } else if (!isPerm(top.card) && !top.isAbility && !top.isCopy) {
    const zone = top.card.exilesItself ? "exile" : s.backToHand === top.card.iid ? "hand" : "gy"; // Recall, Undo
    if (s.backToHand) s = { ...s, backToHand: undefined };
    s = putAway(s, { ...top.card, ...(top.card.exiledWith && { counters: { ...top.card.exiledWith } }) }, top.caster, zone);
  }
  for (const source of tinkerers) s = askLater(s, 'tinkerer', { source, who: top.caster });
  for (const helm of helms) {
    const { life, damage } = helm.onChaoticSpell ?? { life: 1 };
    s = triggerDamage(s, helm, helm.controller, life ? helm.controller : top.caster, life ? -life : damage, { event: 'ON_SPELL_RESOLVED' });
  }
  // A resolving permanent may itself be a type-changing static effect (Living
  // Lands, Kormus Bell, Blood Moon) or an aura that just attached one (Evil
  // Presence, via resolveEff's enchantLand case above) -- recompute for the
  // whole battlefield now that it's live.
  s = recomputeTypeEffects(s);
  // CR 704.5j: single insertion point for every resolveEff() case that can
  // place or change control of a permanent (normal ETB above, plus
  // stealCreature/copyPermanentCharacteristics/vesuvanEtbCopy/aladdinsSteal/
  // oldManSteal/enchantLand/enchantArtifact/oubliettePhaseOut/moldDemonETB/
  // shapeshifterETB/jihadETB/lichETB/reanimate/reanimateOwn/controlCreature/
  // fetchBasicToBf inside resolveEff -- every one of those is only ever
  // reached via this case, so checking once here after recomputeTypeEffects
  // covers all of them without threading each individually).
  s = checkLegendRule(checkWorldRule(s));
  // Old Man of the Sea loses a creature that this made stronger than him.
  s = checkControlGrants(s);
  const { acting: _acting, ...turnState } = s.turnState;
  s = { ...s, turnState };
  return isPerm(top.card) && !top.isAbility ? processTriggerQueue(entered(s, top.card.iid)) : s;
}

case "DECLARE_ATTACKER": {
  if (s.phase !== PHASE.COMBAT_ATTACKERS) return s;
  const side = s.active;
  const c = s[side].bf.find(x => x.iid === action.iid);
  if (!c || !isCre(c) || c.tapped || (c.summoningSick && !hasKw(c, KEYWORDS.HASTE.id, s))) return s;
  // Declaring an attacker again takes it back, but not one that has to attack.
  if (c.mustAttack && s.attackers.includes(c.iid)) return s;
  // Wall of Wonder: "...can attack this turn as though it didn't have defender."
  // Adapted from Card-Forge/forge (w/wall_of_wonder.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (hasKw(c, KEYWORDS.DEFENDER.id, s) && !c.canAttackDespiteDefender) return dlog(s, `${c.name} has defender and cannot attack.`, "rule");
  if (c.cantAttackTurn && c.cantAttackTurn >= s.turn) return dlog(s, `${c.name} can't attack this turn (Wall of Dust effect).`, 'rule');
  if (c.resting) return dlog(s, `${c.name} can't attack -- it attacked last turn.`, 'rule');
  const ban = !s.attackers.includes(c.iid) && attackBan(s, c);
  if (ban) return dlog(s, `${c.name} can't attack -- ${ban}.`, 'rule');
  // Moat: "Creatures without flying can't attack."
  // Adapted from Card-Forge/forge (m/moat.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if ([...s.p.bf, ...s.o.bf].some(m => m.name === 'Moat') && !hasKw(c, KEYWORDS.FLYING.id, s)) {
    return dlog(s, `${c.name} can't attack -- Moat allows only creatures with flying to attack.`, 'rule');
  }
  // Demonic Torment: "Enchanted creature can't attack." Read from the
  // aura's enchantments[].mod entry (same convention as Brainwash's own
  // mod.cantAttackUnlessPay check just below). Adapted from Card-Forge/forge
  // (d/demonic_torment.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const cantAttackAura = c.enchantments?.find(e => e.mod?.cantAttack);
  if (cantAttackAura) return dlog(s, `${c.name} can't attack -- enchanted with ${cantAttackAura.name}.`, 'rule');
  // Brainwash: "Enchanted creature can't attack unless its controller pays {3}."
  // SIMPLIFICATION: no "decline to pay" UI -- auto-pays if able (same convention
  // as Demonic Hordes' "unless you pay" upkeep cost), otherwise blocks the attack.
  // Adapted from Card-Forge/forge (b/brainwash.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const brainwashAura = c.enchantments?.find(e => e.mod?.cantAttackUnlessPay);
  let sPay = s;
  if (brainwashAura) {
    const cost = brainwashAura.mod.cantAttackUnlessPay;
    if (!canPay(sPay[side].mana, String(cost))) {
      return dlog(sPay, `${c.name} can't attack -- ${side} can't pay {${cost}} (Brainwash).`, 'rule');
    }
    sPay = { ...sPay, [side]: { ...sPay[side], mana: payMana(sPay[side].mana, String(cost)) } };
    sPay = dlog(sPay, `${side} pays {${cost}} so ${c.name} can attack (Brainwash).`, 'mana');
  }
  s = sPay;
  // Goblin Rock Sled: "can't attack unless defending player controls a Mountain."
  // Adapted from Card-Forge/forge (g/goblin_rock_sled.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (c.attackRequiresDefenderLand) {
    const defSide = side === 'p' ? 'o' : 'p';
    if (!s[defSide].bf.some(l => isLandOf(l, c.attackRequiresDefenderLand))) {
      return dlog(s, `${c.name} can't attack -- defending player doesn't control a ${c.attackRequiresDefenderLand}.`, 'rule');
    }
  }
  // Leviathan: "can't attack unless you sacrifice two Islands. (This cost is
  // paid as attackers are declared.)" Only charged on a NEW attack declaration.
  // Adapted from Card-Forge/forge (l/leviathan.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (c.attackCostSacLands && !s.attackers.includes(action.iid)) {
    const { count, subtype } = c.attackCostSacLands;
    const matching = s[side].bf.filter(l => isLandOf(l, subtype));
    if (matching.length < count) {
      return dlog(s, `${c.name} can't attack -- you don't control ${count} ${subtype}s to sacrifice.`, 'rule');
    }
    for (const land of matching.slice(0, count)) {
      s = zMove(s, land.iid, side, side, 'gy');
    }
    s = dlog(s, `${side} sacrifices ${count} ${subtype}(s) so ${c.name} can attack.`, 'effect');
  }
  if (c.attackPrice && !s.attackers.includes(action.iid)) {
    const paid = paidToAttack(s, c);
    if (!paid) return dlog(s, `${c.name} can't attack -- ${side} can't pay {${c.attackPrice}}.`, 'rule');
    s = dlog(paid, `${side} pays {${c.attackPrice}} so ${c.name} can attack.`, 'mana');
  }
  const att = s.attackers.includes(action.iid);
  const atts = att ? s.attackers.filter(id => id !== action.iid) : [...s.attackers, action.iid];
  const atc = att
    ? (s.turnState.attackedThisCombat || []).filter(id => id !== action.iid)
    : [...(s.turnState.attackedThisCombat || []), action.iid];
  // Goblin Rock Sled: mark it so it skips its controller's next untap step.
  const goblinRockSledFlag = !att && c.doesNotUntapIfAttacked ? { skipNextUntap: true } : {};
  // Time Elemental: "When this creature attacks or blocks, at end of combat,
  // sacrifice it and it deals 5 damage to you." Only queued on a NEW attack
  // declaration (not when un-declaring via the toggle above).
  // Adapted from Card-Forge/forge (t/time_elemental.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // CR 702.22f: un-declaring an attacker removes it from combat, so any band
  // it had joined this combat is left behind too. Declaring one clears the band
  // it was in on an earlier turn, which nothing else does.
  const bandIdReset = att || c.bandId ? { bandId: null } : {};
  let ns3 = { ...s, attackers: atts, turnState: { ...s.turnState, attackedThisCombat: atc }, [side]: { ...s[side], bf: s[side].bf.map(x => x.iid === action.iid ? { ...x, attacking: !att, tapped: !att && !hasKw(x, KEYWORDS.VIGILANCE.id, s),...(x.restsAfterAttacking && { attackedThisTurn: !att }), ...goblinRockSledFlag,...bandIdReset } : x) } };
  if (!att && c.sacrificeAtEndOfCombat) {
    ns3 = { ...ns3, turnState: { ...ns3.turnState, endOfCombatSacrifice: [...(ns3.turnState.endOfCombatSacrifice || []), c.iid] } };
  }
  return ns3;
}

// CR 702.22c: declares one new band from a set of currently-declared attacker
// iids, all controlled by the active player. One call = one band; a player
// may call this repeatedly during the same declare-attackers step to form
// several bands. Membership itself is looked up live elsewhere (see the
// banding helpers above resolveCombat) -- this action only records the
// grouping via a shared bandId.
case "FORM_BAND": {
  if (s.phase !== PHASE.COMBAT_ATTACKERS) return s;
  const iids = Array.isArray(action.iids) ? [...new Set(action.iids)] : [];
  if (iids.length < 1) return s;
  const side = s.active;
  const members = iids.map(iid => s[side].bf.find(c => c.iid === iid));
  if (members.some(c => !c)) return dlog(s, "Can't form a band -- a selected creature isn't on the battlefield.", "rule");
  if (members.some(c => !s.attackers.includes(c.iid))) return dlog(s, "Can't form a band -- every member must be a declared attacker.", "rule");
  if (members.some(c => c.bandId)) return dlog(s, "Can't form a band -- a selected creature is already in a band this combat.", "rule");
  const withBanding = members.filter(c => hasKw(c, KEYWORDS.BANDING.id, s));
  const withoutBanding = members.filter(c => !hasKw(c, KEYWORDS.BANDING.id, s));
  const alike = bandGroups(members, s).some(g => g.all.length === members.length);
  if (!alike && withBanding.length < 1) return dlog(s, "Can't form a band -- at least one member must have banding.", "rule");
  if (!alike && withoutBanding.length > 1) return dlog(s, "Can't form a band -- at most one member may lack banding.", "rule");
  const bandId = `band_${makeId()}`;
  let ns = { ...s, [side]: { ...s[side], bf: s[side].bf.map(c => iids.includes(c.iid) ? { ...c, bandId } : c) },
    turnState: { ...s.turnState, bandOf: { ...s.turnState?.bandOf, ...Object.fromEntries(iids.map(iid => [iid, bandId])) } } };
  ns = dlog(ns, `${side} forms a band: ${members.map(c => c.name).join(', ')}.`, "effect");
  return ns;
}

case "DECLARE_BLOCKER": {
  const blOnP = s.p.bf.find(x => x.iid === action.blId);
  const blOnO = s.o.bf.find(x => x.iid === action.blId);
  const bl = blOnP || blOnO;
  const blSide = blOnP ? 'p' : 'o';
  const att = getBF(s, action.attId);
  if (!bl || !att || !s.attackers.includes(action.attId)) return s;
  // S17.6.2B: explicit protection enforcement with log message. Reads through
  // computeCharacteristics (not the raw att.protection field) so Aura-granted
  // protection (Artifact Ward, the Ward cycle) is caught here too.
  {
    const prot = computeCharacteristics(att, s).protection;
    const PROT_COLOR_MAP = { black:'B', white:'W', blue:'U', red:'R', green:'G', colorless:'C' };
    for (const quality of s.turnState.noEvasion ? [] : prot) {
      const matches = quality === 'artifact' ? isArt(bl) : quality === 'colorless' ? isColorless(bl) : hasColor(bl, PROT_COLOR_MAP[quality] || quality);
      if (matches) {
        return dlog(s, `${bl.name} cannot block ${att.name} (protection from ${quality}).`, 'rule');
      }
    }
  }
  if (!canBlockDuel(bl, att, s[blSide].bf, s)) return s;
  if (!(bl.iid in s.blockers) && Object.keys(s.blockers).length >= fightersAllowed(s)) {
    return dlog(s, `${bl.name} can't block -- no more than two creatures can (Caverns of Despair).`, 'rule');
  }
  // Venom: if either attacker or blocker has a Venom aura, record the other creature
  // for destruction at COMBAT_END. Non-Wall check is per oracle.
  let ns2 = s;
  const attHasVenom = att.enchantments?.some(e => e.mod?.venom);
  const blHasVenom  = bl.enchantments?.some(e => e.mod?.venom);
  const blIsWall    = bl.subtype?.includes('Wall');
  const attIsWall   = att.subtype?.includes('Wall');
  if (attHasVenom && !blIsWall) {
    ns2 = { ...ns2, turnState: { ...ns2.turnState, venomTargets: [...(ns2.turnState.venomTargets || []), bl.iid] } };
  }
  if (blHasVenom && !attIsWall) {
    ns2 = { ...ns2, turnState: { ...ns2.turnState, venomTargets: [...(ns2.turnState.venomTargets || []), att.iid] } };
  }
  // Abomination/Infernal Medusa/Cockatrice: "whenever this creature blocks or
  // becomes blocked by [a filtered creature], destroy that creature at end of
  // combat." card.blocksDestroyFilter checks the OTHER creature when THIS one
  // is declared as a blocker; card.blockedByDestroyFilter checks the blocker
  // when THIS one is the attacker being blocked. Battering Ram reuses this
  // same mechanism with the 'wall' filter ("whenever this creature becomes
  // blocked by a Wall, destroy that Wall at end of combat").
  // Adapted from Card-Forge/forge (b/battering_ram.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // Only fires on a new block
  // (not when un-declaring one via the toggle below).
  // Adapted from Card-Forge/forge (a/abomination.txt, i/infernal_medusa.txt,
  // c/cockatrice.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const matchesDestroyFilter = (card, filter) => {
    if (filter === 'any') return true;
    if (filter === 'nonWall') return !card.subtype?.includes('Wall');
    if (filter === 'wall') return !!card.subtype?.includes('Wall');
    if (filter === 'greenOrWhite') return hasColor(card, 'G') || hasColor(card, 'W');
    return false;
  };
  const before = blocksOf(ns2, action.blId);
  const already = before.includes(action.attId);
  if (!already) {
    if (bl.blocksDestroyFilter && matchesDestroyFilter(att, bl.blocksDestroyFilter)) {
      ns2 = { ...ns2, turnState: { ...ns2.turnState, endOfCombatDestroy: [...(ns2.turnState.endOfCombatDestroy || []), att.iid] } };
    }
    if (att.blockedByDestroyFilter && matchesDestroyFilter(bl, att.blockedByDestroyFilter)) {
      ns2 = { ...ns2, turnState: { ...ns2.turnState, endOfCombatDestroy: [...(ns2.turnState.endOfCombatDestroy || []), bl.iid] } };
    }
    // Time Elemental: "When this creature attacks or blocks..." -- the blocks half.
    if (bl.sacrificeAtEndOfCombat) {
      ns2 = { ...ns2, turnState: { ...ns2.turnState, endOfCombatSacrifice: [...(ns2.turnState.endOfCombatSacrifice || []), bl.iid] } };
    }
  }
  // With Camouflage this is only a pile so far, and nothing has been blocked. See shufflePiles.
  if (s.turnState.camouflaged) ns2 = s;
  // Declaring the same block again takes it back. Another one replaces the last one, or is added.
  const [finalBlocking = null, ...more] = already ? before.filter(iid => iid !== action.attId) : [...before.slice(0, mostBlocks(bl) - 1), action.attId];
  const nb = { ...ns2.blockers };
  if (finalBlocking) nb[action.blId] = finalBlocking; else delete nb[action.blId];
  if (more.length || ns2.alsoBlocks?.[action.blId]) {
    const { [action.blId]: _, ...others } = ns2.alsoBlocks ?? {};
    ns2 = { ...ns2, alsoBlocks: more.length ? { ...others, [action.blId]: more } : others };
  }
  let ns4 = { ...ns2, blockers: nb, [blSide]: { ...ns2[blSide], bf: ns2[blSide].bf.map(x => x.iid === action.blId ? { ...x, blocking: finalBlocking } : x) } };
  // Ydwen Efreet: "Whenever this creature blocks, flip a coin. If you lose the
  // flip, remove this creature from combat and it can't block this turn."
  // Clearing `blocking` here means the attacker it was blocking is automatically
  // treated as unblocked by resolveCombat -- no extra bookkeeping needed.
  // Adapted from Card-Forge/forge (y/ydwen_efreet.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (!already && bl.coinFlipOnBlock && !s.turnState.camouflaged) {
    // OBSERVED (out of scope for this prompt): Math.random() here follows the
    // same already-flagged coin-flip idiom used elsewhere (Mana Clash) pending
    // a seeded-RNG migration.
    const won = Math.random() < 0.5;
    if (!won) {
      delete nb[action.blId];
      ns4 = { ...ns4, blockers: nb, [blSide]: { ...ns4[blSide], bf: ns4[blSide].bf.map(x => x.iid === action.blId ? { ...x, blocking: null, cantBlockThisTurn: true } : x) } };
      ns4 = dlog(ns4, `${bl.name} loses the coin flip -- removed from combat.`, 'effect');
    }
  }
  return ns4;
}

case "OPEN_PRIORITY_WINDOW":
  return { ...s, priorityWindow: true, priorityPasser: null };

case "PASS_PRIORITY": {
  const who = action.who;
  if (!s.priorityWindow) return s;
  if (s.priorityPasser === who) return s;
  if (s.priorityPasser !== null) {
    return { ...s, priorityWindow: false, priorityPasser: null };
  }
  return { ...s, priorityPasser: who };
}

case "ADVANCE_PHASE": {
  if (s.priorityWindow) {
    console.warn('[DuelCore] ADVANCE_PHASE blocked: priority window open');
    return s;
  }
  if (s.stack && s.stack.length > 0) {
    console.warn('[DuelCore] ADVANCE_PHASE blocked: stack is not empty');
    return s;
  }
  if (s.pendingUpkeepChoice) return s;
  if (s.pendingConditionalCounter) return s;
  if (s.pendingSphereTrigger) return s;
  if (s.pendingCleanupDiscard) return s;
  if (s.pendingLampPicks?.length) {
    console.warn('[DuelCore] ADVANCE_PHASE blocked: lamp pick pending');
    return s;
  }
  if (s.pendingMarufPicks?.length) {
    console.warn('[DuelCore] ADVANCE_PHASE blocked: maruf pick pending');
    return s;
  }
  if (s.pendingRiverDivide || s.pendingRiverSides) {
    console.warn('[DuelCore] ADVANCE_PHASE blocked: river division or siding pending');
    return s;
  }
  s = { ...s, manaTapSnapshot: null };
  s = forcedBlocks(lemmingsJoin(s));
  return advPhase(s.phase === PHASE.COMBAT_BLOCKERS && s.turnState.camouflaged ? shufflePiles(s) : s);
}

case "RESOLVE_CLEANUP_DISCARD": {
  const pcd = s.pendingCleanupDiscard;
  if (!pcd) return s;
  const iids = Array.isArray(action.iids) ? action.iids : [];
  if (iids.length !== pcd.count) return s;
  if (new Set(iids).size !== iids.length) return s;
  const handIids = new Set(s[pcd.controller].hand.map(c => c.iid));
  if (!iids.every(iid => handIids.has(iid))) return s;
  let ns = s;
  if (pcd.sourceName) {
    // Asked for by a card (Disrupting Scepter), not by the hand limit.
    for (const iid of iids) {
      const { name } = ns[pcd.controller].hand.find(c => c.iid === iid);
      ns = discardCard(ns, pcd.controller, iid, { cause: 'effect', sourceName: pcd.sourceName });
      ns = dlog(ns, `${pcd.controller} discards ${name}.`, 'effect');
    }
    ns = { ...ns, pendingCleanupDiscard: null };
    return pcd.thenBalance ? balanceFrom(ns, pcd.thenBalance) : ns;
  }
  for (const iid of iids) ns = discardCard(ns, pcd.controller, iid, { cause: 'gameRule' });
  ns = { ...ns, pendingCleanupDiscard: null };
  return dlog(ns, `${pcd.controller} discards ${iids.length} card(s) to hand size.`, 'effect');
}

case "SEL_CARD": return { ...s, selCard: action.iid };
case "SEL_TGT":  return { ...s, selTgt: action.iid };
case "SET_X":    return { ...s, xVal: action.val };

case "AI_ACTS": {
  let ns = s;
  for (const a of action.acts) ns = duelReducer(ns, a);
  return ns;
}

case "MULLIGAN": {
  const w = action.who || "p";
  if (w === "o" && s.o.mulliganDecided) return s;
  if (w === "p" && (s.turn > 1 || s.p.bf.length > 0 || s.landsPlayed > 0)) return s;
  const mulls = (s[w].mulls || 0) + 1;
  const lib = shuffle([...s[w].lib, ...s[w].hand]);
  let ns = { ...s, [w]: { ...s[w], lib, hand: [], mulls, ...(w === "o" ? { mulliganDecided: true } : {}) } };
  ns = drawD(ns, w, s.ruleset.startingHandSize + (s[w].handBonus || 0));
  if (s.ruleset.londonMulligan) {
    for (let i = 0; i < mulls && ns[w].hand.length > 0; i++) {
      const sorted = [...ns[w].hand].sort((a, b) => b.cmc - a.cmc);
      const put = sorted[0];
      ns = { ...ns, [w]: { ...ns[w], hand: ns[w].hand.filter(x => x.iid !== put.iid), lib: [...ns[w].lib, put] } }; // The bottom.
    }
  }
  return dlog(ns, `${w} mulligans (${ns[w].hand.length} cards).`, "info");
}

case "MULLIGAN_KEEP": {
  if (s.o.mulliganDecided) return s;
  return { ...s, o: { ...s.o, mulliganDecided: true } };
}

case "ACTIVATE_ABILITY": {
  if (DECLARE_ONLY_PHASES.has(s.phase)) return dlog(s, "Cannot activate abilities during declare phase.", "rule");
  const { iid, tgt, chosenColor, abilityId } = action;
  const w = action.who || 'p';
  // Fusion: the main ability of the second creature. It works once the two abilities have traded places.
  if (abilityId === "second") {
    const turned = state => altered(state, iid, c => ({ activated: c.secondAbility, secondAbility: c.activated }));
    return getBF(s, iid)?.secondAbility ? turned(reduceAction(turned(s), { ...action, abilityId: undefined })) : s;
  }
  // "Exile Mana Beetle from your graveyard: Add {B}{B}{R}."
  const spent = s[w].gy.find(c => c.iid === iid && c.graveMana);
  if (spent) {
    const mana = { ...s[w].mana };
    for (const m of spent.graveMana) mana[m] = (mana[m] || 0) + 1;
    return dlog(zMove({ ...s, manaTapSnapshot: null, [w]: { ...s[w], mana } }, iid, w, w, "exile"), `${w} exiles ${spent.name} from the graveyard for +${spent.graveMana}.`, "mana");
  }
  // "Any player may activate this ability": Ifh-Biff Efreet, Armageddon Clock, Land's Edge.
  const card = s[w].bf.find(c => c.iid === iid) ?? s[w === 'p' ? 'o' : 'p'].bf.find(c => c.iid === iid
    && (abilityId ? c.activatedAbilities?.find(a => a.id === abilityId) : c.activated)?.anyPlayer);
  if (!card) return s;
  if (isMad(card) && tapsToUse(abilityId ? card.activatedAbilities?.find(a => a.id === abilityId) : card.activated)) return dlog(s, `Madness: ${card.name} can't use an ability with {T}.`, "rule");
  if (tgt && tgt !== iid && getBF(s, tgt) && !FLIPPED.has(card.activated?.effect) && isUntargetable(getBF(s, tgt), s, false)) return dlog(s, `${getBF(s, tgt).name} can't be the target of ${card.name}.`, 'rule');
  // Blood Moon / Evil Presence: a land whose subtype was fully replaced (landTypeOverride)
  // loses its printed abilities -- it's just a copy of that basic land type now. The
  // land's own basic-land-type mana ability is granted separately (TAP_LAND /
  // applyOvergrowthTap), never routed through ACTIVATE_ABILITY, so this guard safely
  // blocks every case below (activatedAbilities array and the single card.activated
  // field) without needing a per-case check. See docs/SYSTEMS.md S18.9.
  // What Forbidden Lore lends isn't one of its own.
  const lent = abilityId ? abilityId === card.lordAbilityGiven?.id : card.activated?.fromLord;
  if (card.landTypeOverride && !lent) {
    return dlog(s, `${card.name}'s abilities are lost -- it's just a ${card.landTypeOverride} now.`, 'rule');
  }
  if (card.abilitiesLost) return dlog(s, `${card.name} has lost its abilities.`, 'rule');
  // X-cost activated abilities (e.g. Candelabra of Tawnos: "{X}, {T}: ..."), same
  // xVal source CAST_SPELL uses for X spells.
  const xValPaid = action.xVal ?? s.xVal ?? 1;

  // What a lord gives to a permanent that has another ability of its own is paid for like a main ability.
  const given = abilityId && abilityId === card.lordAbilityGiven?.id ? card.lordAbilityGiven : null;

  // Handle cards with activatedAbilities array (e.g. Mishra's Factory).
  if (card.activatedAbilities && abilityId && !given) {
    const ab = card.activatedAbilities.find(a => a.id === abilityId);
    if (!ab) return s;

    if (ab.effect === "animateLand") {
      const cost = String(ab.cost.generic);
      if (isCre(card)) return dlog(s, `${card.name} is already a creature.`, "info");
      if (!canPay(s[w].mana, cost)) return dlog(s, `Not enough mana to activate ${card.name}.`, "info");
      const ns = becomeCreature({ ...s, [w]: { ...s[w], mana: payMana(s[w].mana, cost) } }, iid,
        { addTypes: ['Artifact', 'Creature'], addSubtypes: ['Assembly-Worker'] }, 2, 2);
      return dlog(ns, `${card.name} becomes a 2/2 Assembly-Worker until end of turn.`, "effect");
    }

    if (ab.effect === "pumpAssemblyWorker") {
      if (card.tapped) return dlog(s, `${card.name} is already tapped.`, "info");
      // {T} is a cost, so a creature has to be past its summoning sickness.
      if (isCre(card) && card.summoningSick && !hasKw(card, KEYWORDS.HASTE.id, s)) return dlog(s, `${card.name} has summoning sickness.`, "info");
      const worker = getBF(s, tgt);
      if (!worker || !isCre(worker) || !(worker.subtypeEff ?? worker.subtype ?? "").includes("Assembly-Worker")) {
        return dlog(s, `${card.name} needs an Assembly-Worker to pump.`, "info");
      }
      let ns = tapPermanent(s, w, iid);
      const side = worker.controller;
      ns = { ...ns, [side]: { ...ns[side], bf: ns[side].bf.map(c => c.iid === tgt
        ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: 1, toughness: 1 }] } : c) } };
      return dlog(ns, `${card.name} gives ${worker.name} +1/+1 until end of turn.`, "effect");
    }

    if (ab.effect === "regenerateElephant") {
      if (card.tapped) return dlog(s, `${card.name} is already tapped.`, "info");
      if (isCre(card) && card.summoningSick && !hasKw(card, KEYWORDS.HASTE.id, s)) return dlog(s, `${card.name} has summoning sickness.`, "info");
      const elephant = getBF(s, tgt);
      if (!elephant || !isCre(elephant) || !(elephant.subtypeEff ?? elephant.subtype ?? "").includes("Elephant")) {
        return dlog(s, `${card.name} needs an Elephant to regenerate.`, "info");
      }
      const ns = tapPermanent(s, w, iid);
      const side = elephant.controller;
      return dlog({ ...ns, [side]: { ...ns[side], bf: ns[side].bf.map(c => c.iid === tgt ? { ...c, regenerating: true } : c) } },
        `${card.name} regenerates ${elephant.name}.`, "effect");
    }

    if (ab.effect === "desertPing") {
      if (s.phase !== PHASE.COMBAT_END) return dlog(s, "Desert's damage ability can only be activated during the end of combat step.", "info");
      if (card.tapped) return dlog(s, "Desert is already tapped.", "info");
      if (!tgt) return dlog(s, "No target selected for Desert.", "info");
      const allBf = [...s.p.bf, ...s.o.bf];
      const targetC = allBf.find(c => c.iid === tgt);
      if (!targetC) return dlog(s, "Desert: target not found.", "info");
      // Dealing combat damage empties s.attackers, so what attacked is kept in turnState.
      const attacked = [...(s.attackers || []), ...(s.turnState?.lastAttackers || [])];
      if (!attacked.includes(tgt)) return dlog(s, "Desert can only target an attacking creature.", "info");
      if (targetC.preventsDesertDamage) return dlog(s, `${card.name} is prevented from damaging ${targetC.name}.`, "effect");
      // Camel guards itself and whoever it is banded with.
      if (allBf.some(c => c.preventsDesertDamageWhileAttacking && attacked.includes(c.iid)
        && (c.iid === tgt || (c.bandId && c.bandId === targetC.bandId)))) {
        return dlog(s, `${card.name} is prevented from damaging ${targetC.name} (camel protection).`, "effect");
      }
      let ns = tapPermanent(s, w, iid);
      ns = hurtCreature(ns, tgt, 1, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
      return dlog(ns, `${card.name} deals 1 damage to ${targetC.name}.`, "effect");
    }

    if (ab.effect === "grantWalkSelfDamage2") {
      // Adapted from Card-Forge/forge (w/wormwood_treefolk.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
      if (!canPay(s[w].mana, ab.mana)) return dlog(s, `Not enough mana to activate ${card.name}.`, "info");
      let ns = { ...s, [w]: { ...s[w], mana: payMana(s[w].mana, ab.mana) } };
      ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => c.iid === iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { keywords: [ab.walkKeyword] }] } : c) } };
      ns = hurt(ns, w, 2, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
      return dlog(ns, `${card.name} gains ${ab.walkName} until end of turn.`, "effect");
    }

    // Pyramids: "{2}: Choose one -- Destroy target Aura attached to a land. /
    // The next time target land would be destroyed this turn, remove all damage
    // marked on it instead." Both modes resolve immediately (no stack), matching
    // this array branch's convention for its other members, and dispatch through
    // resolveEff's shared destroyLandAura/preventLandDestructionOnce cases so the
    // targeting/fizzle logic isn't duplicated here.
    if (ab.effect === "destroyLandAura" || ab.effect === "preventLandDestructionOnce") {
      const cost = cheaperAbility(String(ab.cost?.generic ?? 0), card, s);
      if (!canPay(s[w].mana, cost)) return dlog(s, `Not enough mana to activate ${card.name}.`, "info");
      if (!tgt) return dlog(s, `No target selected for ${card.name}.`, "info");
      const ns = { ...s, [w]: { ...s[w], mana: payMana(s[w].mana, cost) } };
      const abItem = { id: makeId(), card: { ...card, effect: ab.effect }, caster: w, targets: [tgt], xVal: 1 };
      return resolveEff(ns, abItem);
    }

    // Vaevictis Asmadi: three independently repeatable "{B}/{R}/{G}: gets
    // +1/+0 until end of turn" abilities on one card -- the first card in the
    // codebase needing more than one activated pump ability, so it's modeled
    // as three activatedAbilities[] entries (same array already used for
    // Wormwood Treefolk's two walk abilities) rather than extending the
    // single-object card.activated shape, which has no precedent for holding
    // more than one ability.
    if (ab.effect === "pumpPowerSelf") {
      if (!canPay(s[w].mana, ab.mana)) return dlog(s, `Not enough mana to activate ${card.name}.`, "info");
      let ns = { ...s, [w]: { ...s[w], mana: payMana(s[w].mana, ab.mana) } };
      ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => c.iid === iid ? { ...c, eotBuffs: [...(c.eotBuffs || []), { power: 1 }] } : c) } };
      return dlog(ns, `${card.name} gets +1/+0 until end of turn.`, "effect");
    }

    // Basalt Monolith: "{3}: Untap this artifact."
    if (ab.effect === "payToUntapSelf") {
      const cost = cheaperAbility(String(ab.cost?.generic ?? 0), card, s);
      if (!card.tapped) return dlog(s, `${card.name} is already untapped.`, "info");
      if (!canPay(s[w].mana, cost)) return dlog(s, `Not enough mana to untap ${card.name}.`, "info");
      let ns = { ...s, [w]: { ...s[w], mana: payMana(s[w].mana, cost) } };
      // Haunting Wind and Powerleech watch for an artifact's ability without {T}.
      ns = emitEvent(ns, { type: 'ON_ABILITY_ACTIVATED_NO_TAP', payload: { cardId: iid, controller: w } });
      ns = processTriggerQueue(ns);
      ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => c.iid === iid ? { ...c, tapped: false } : c) } };
      return dlog(ns, `${w} pays {${cost}} to untap ${card.name}.`, "mana");
    }

    // Safe Haven: "{2}, {T}: Exile target creature you control." Tracks the
    // exiled iid in exiledIids (an array, unlike Tawnos's Coffin's single
    // exiledCreatureIid, since Safe Haven can exile several creatures across
    // multiple activations before it's finally sacrificed) so
    // safeHavenUpkeep can return them all.
    if (ab.effect === "safeHavenExile") {
      const cost = String(ab.cost?.generic ?? 0);
      if (card.tapped) return dlog(s, `${card.name} is already tapped.`, "info");
      if (!canPay(s[w].mana, cost)) return dlog(s, `Not enough mana to activate ${card.name}.`, "info");
      if (!tgt) return dlog(s, `No target selected for ${card.name}.`, "info");
      const tgtC = s[w].bf.find(c => c.iid === tgt && isCre(c));
      if (!tgtC || tgtC.controller !== w) return dlog(s, `${card.name} can only exile a creature you control.`, "info");
      let ns = { ...s, [w]: { ...s[w], mana: payMana(s[w].mana, cost) } };
      ns = tapPermanent(ns, w, iid);
      ns = zMove(ns, tgt, w, w, "exile");
      ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => c.iid === iid ? { ...c, exiledIids: [...(c.exiledIids || []), tgt] } : c) } };
      return dlog(ns, `${card.name} exiles ${tgtC.name}.`, "effect");
    }

    // Voodoo Doll: "{X}{X}, {T}: deals damage equal to the number of pin
    // counters on it to any target. X is the number of pin counters on this
    // artifact." X isn't freely player-chosen -- it's derived from the
    // counter count, so the generic cost is computed inline from
    // card.counters.PIN rather than through the normal player-chosen-X cost
    // path (same "compute a bespoke generic cost inline" idiom as Pyramids'
    // destroyLandAura/preventLandDestructionOnce case above).
    if (ab.effect === "voodooDollPing") {
      const pin = card.counters?.PIN || 0;
      if (card.tapped) return dlog(s, `${card.name} is already tapped.`, "info");
      if (pin <= 0) return dlog(s, `${card.name} has no pin counters.`, "info");
      const cost = cheaperAbility(String(pin * 2), card, s);
      if (!canPay(s[w].mana, cost)) return dlog(s, `Not enough mana to activate ${card.name}.`, "info");
      if (!tgt) return dlog(s, `No target selected for ${card.name}.`, "info");
      let ns = { ...s, [w]: { ...s[w], mana: payMana(s[w].mana, cost) } };
      ns = tapPermanent(ns, w, iid);
      if (tgt === "p" || tgt === "o") {
        ns = hurt(ns, tgt, pin, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
      } else {
        ns = hurtCreature(ns, tgt, pin, card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
      }
      return dlog(ns, `${card.name} deals ${pin} damage.`, "effect");
    }

    // Rasputin Dreamweaver: two independently repeatable "Remove a dream
    // counter: ..." abilities on one card -- same activatedAbilities[] shape
    // as Vaevictis Asmadi's three pump abilities above, since a card can
    // have only one card.activated object. Cost is paid by removing a DREAM
    // counter (Triskelion/Osai Vultures' counter-cost convention -- checked
    // and paid inline here, not via the generic mana-cost string parsing the
    // single-card.activated path uses), then dispatched through resolveEff
    // (Pyramids' destroyLandAura/preventLandDestructionOnce precedent) so
    // the actual effect isn't duplicated inline.
    if (ab.effect === "rasputinAddMana" || ab.effect === "rasputinPreventDamage1Self") {
      const dream = card.counters?.DREAM || 0;
      if (dream <= 0) return dlog(s, `${card.name} has no dream counters to remove.`, "info");
      const ns = { ...s, [w]: { ...s[w], bf: s[w].bf.map(c =>
        c.iid === iid ? { ...c, counters: { ...c.counters, DREAM: dream - 1 } } : c
      ) } };
      const abItem = { id: makeId(), card: { ...card, effect: ab.effect }, caster: w, targets: [], xVal: 1 };
      return resolveEff(ns, abItem);
    }

    // Everything else pays `mana`, {T} and counters of the kind in `removes`, and uses the
    // stack: Rainbow Knights, Necropolis of Azar and the mana batteries. A battery gives
    // up xVal - 1 counters for xVal mana, which doesn't use the stack (rule 605.3b).
    if (SIDE_ABILITIES.has(ab.effect)) {
      const payer = ab.price ? payersFor(card, ab, s, w).find(c => c.iid === action.sacIid) : null;
      const mana = applyCostTax(payer ? abilityManaWith(ab, payer, s) : ab.mana ?? "", card, s, true);
      const has = ab.removes ? (card.counters?.[ab.removes] ?? 0) : 0;
      const isMana = SIDE_MANA.has(ab.effect);
      if (!isTimeFor(ab, s, w)) return dlog(s, `${card.name}: not now.`, "info");
      const spent = ab.effect === "batteryMana" ? Math.min(has, Math.max(0, (action.xVal ?? 1) - 1)) : ab.removes ? 1 : 0;
      if (ab.cost?.tap && card.tapped) return dlog(s, `${card.name} is already tapped.`, "info");
      // Discovered Country
      if (ab.cost?.untap && !card.tapped) return dlog(s, `${card.name} is already untapped.`, "info");
      if (ab.foesOnly && card.controller === w) return dlog(s, `${card.name}: only an opponent can do that.`, "rule");
      if (ab.cost?.tap && isCre(card) && card.summoningSick && !hasKw(card, KEYWORDS.HASTE.id, s)) return dlog(s, `${card.name} has summoning sickness.`, "info");
      const lacks = Object.entries(ab.needs ?? {}).find(([kind, n]) => (card.counters?.[kind] ?? 0) < n);
      if (lacks) return dlog(s, `${card.name} needs ${lacks[1]} ${lacks[0].toLowerCase()} counters.`, "info");
      if (ab.sorceryOnly && !(s.active === w && SORCERY_SPEED_PHASES.includes(s.phase) && !s.stack.length)) return dlog(s, `${card.name}: only as a sorcery.`, "info");
      if (isUsedUp(card, ab, s)) return dlog(s, `${card.name} can't be activated again this turn.`, "info");
      if (ab.price && !payer) return dlog(s, `${card.name}: nothing chosen to pay with.`, "info");
      if (ab.myUpkeepOnly && (s.phase !== PHASE.UPKEEP || s.active !== w)) return dlog(s, `${card.name}: only during your upkeep.`, "info");
      if (ab.targets && !tgt) return dlog(s, `No target selected for ${card.name}.`, "info");
      if (ab.targets && getBF(s, tgt) && isProtectedFromSource(getBF(s, tgt), card, s)) return dlog(s, `${card.name} can't target ${getBF(s, tgt).name} (protection).`, "rule");
      if (spent > has) return dlog(s, `${card.name} has no counter to remove.`, "info");
      if (!canPay(s[w].mana, mana)) return dlog(s, `Not enough mana to activate ${card.name}.`, "info");
      let ns = { ...s, manaTapSnapshot: null, [w]: { ...s[w], mana: payMana(s[w].mana, mana) } };
      ns = ab.cost?.tap ? tapPermanent(ns, w, iid) : ab.cost?.untap ? altered(ns, iid, () => ({ tapped: false }))
        : processTriggerQueue(emitEvent(ns, { type: 'ON_ABILITY_ACTIVATED_NO_TAP', payload: { cardId: iid, controller: w } }));
      if (spent) ns = addCounters(ns, iid, ab.removes, -spent);
      const noteSacrifice = id => { ns = { ...ns, turnState: { ...ns.turnState, sacrificedIids: [...(ns.turnState.sacrificedIids || []), id] } }; };
      if (payer) {
        const { to } = ABILITY_PRICES[ab.price];
        if (to === "gy") noteSacrifice(payer.iid);
        if (to === "tapped") ns = dlog(tapPermanent(ns, w, payer.iid), `${w} taps ${payer.name} for ${card.name}.`, "info");
        else if (to === "discard") ns = dlog(discardCard(ns, w, payer.iid, { cause: 'cost', sourceName: card.name }), `${card.name}: ${w} discards ${payer.name}.`, "info");
        else ns = dlog(zMove(ns, payer.iid, w, w, to),`${w} ${to === "gy" ? "sacrifices" : "exiles"} ${payer.name} for ${card.name}.`, "info");
      }
      if (ab.cost?.sac) {
        noteSacrifice(iid);
        ns = dlog(zMove(ns, iid, w, w, "gy"), `${w} sacrifices ${card.name}.`, "info");
      }
      if (ab.onceEachTurn) ns = { ...ns, turnState: { ...ns.turnState, activatedOnceIids: [...(ns.turnState.activatedOnceIids || []), usedAs(card, ab)] } };
      const host = ab.by && everyone(s).find(c => c.enchantments?.some(e => e.iid === iid));
      const abItem = { id: makeId(), card: { ...card, effect: ab.effect, ...Object.fromEntries(ABILITY_DATA.filter(key => ab[key]).map(key => [key, ab[key]])) }, ...(host && { hostIid: host.iid }), caster: w, targets: ab.targets ? [tgt] : [], xVal: ab.xIsToughness ? Math.max(0, getTou(payer, s)) : spent + 1, isAbility: true, ...(payer && { sacrificedCard: payer }), ...(action.chosenColor && { chosenColor: action.chosenColor }) };
      if (isMana) return resolveEff(ns, abItem);
      if (ab.cost?.tap) ns = whenImprisonedActs(ns, iid, abItem.id);
      return dlog({ ...ns, stack: [...ns.stack, abItem], priorityWindow: true, priorityPasser: null }, `${card.name}: activated ${ab.effect}.`, "effect");
    }

    return s;
  }

  const act = given ?? card.activated;
  if (!act) return s;
  if (act.effect === "maskCreature") return castMasked(s, w, card, action.handIid);
  // Birds of Paradise: tap the bird, set pendingBop flag, UI shows BopColorPicker.
  if (act.effect === "addManaAny" && !action.chosenColor) {
    if (card.tapped) return dlog(s, `${card.name} is already tapped.`, "info");
    s = tapPermanent(s, 'p', action.iid);
    s = { ...s, pendingBop: true };
    return dlog(s, `${card.name} tapped ? choose a color.`, "mana");
  }
  // Black Lotus: tap, set pendingLotus + pendingLotusIid, UI shows LotusColorPicker.
  // Sacrifice is deferred to CHOOSE_LOTUS_COLOR so Cancel can restore untapped state.
  if (act.effect === "addMana3Any") {
    if (card.tapped) return dlog(s, `${card.name} is already tapped.`, "info");
    const snapshot = s.manaTapSnapshot ?? {
      pBfTapped: s.p.bf.map(c => ({ iid: c.iid, tapped: c.tapped })),
      pMana: { ...s.p.mana },
    };
    s = tapPermanent(s, 'p', action.iid);
    s = {
      ...s,
      pendingLotus: true,
      pendingLotusIid: action.iid,
      manaTapSnapshot: snapshot,
    };
    return dlog(s, `${card.name} tapped -- choose a color.`, "mana");
  }
  // Mana abilities resolve immediately without using the stack (rule 605.3b).
  if (act.effect === "addMana") {
    if (act.cost.includes("T")) {
      if (card.tapped) return dlog(s, `${card.name} is already tapped.`, "info");
      // Take snapshot before tapping so UNDO_MANA_TAPS can restore this creature
      // alongside any lands already recorded. Guard: only if no snapshot yet and
      // stack is empty (same guard as TAP_LAND / TAP_ART_MANA).
      if (s.manaTapSnapshot === null && (s.stack?.length ?? 0) === 0) {
        s = {
          ...s,
          manaTapSnapshot: {
            pBfTapped: s.p.bf.map(c => ({ iid: c.iid, tapped: c.tapped })),
            pMana: { ...s.p.mana },
          },
        };
      }
      s = tapPermanent(s, 'p', iid);
    } else {
      // Tap centralization Phase 2: this mana ability has no {T} in its cost.
      // Artifact Possession / Haunting Wind / Powerleech watch for this.
      s = emitEvent(s, { type: 'ON_ABILITY_ACTIVATED_NO_TAP', payload: { cardId: iid, controller: 'p' } });
      s = processTriggerQueue(s);
    }
    const manaItem = { id: makeId(), card: { ...card, effect: act.effect, mana: act.mana }, caster: "p", targets: [], xVal: 1, chosenColor };
    s = resolveEff(s, manaItem);
    return dlog(s, `${card.name} adds mana.`, "mana");
  }
  // Fellwar Stone: T: Add one mana of any color a land an opponent controls could
  // produce. A mana ability (rule 605.3b) -- resolves immediately, same as addMana.
  // Adapted from Card-Forge/forge (f/fellwar_stone.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (act.effect === "addManaReflected") {
    if (card.tapped) return dlog(s, `${card.name} is already tapped.`, "info");
    s = tapPermanent(s, 'p', iid);
    const reflectedItem = { id: makeId(), card: { ...card, effect: act.effect }, caster: "p", targets: [], xVal: 1 };
    s = resolveEff(s, reflectedItem);
    return s;
  }

  // ── Non-mana activated abilities: pay cost, push to stack, open priority window ──
  // From here on the case is who-aware (w) to support AI ('o') activation.

  // 0. Additional-cost preflight: reject activation before paying ANY cost if a
  // required additional cost cannot be paid (e.g. Orcish Mechanics: "sacrifice an
  // artifact" with none available). Must run before the tap/mana cost below so a
  // failed activation leaves the permanent untouched.
  if (act.cost.includes("sacArt") && !s[w].bf.some(c => isArt(c))) {
    return dlog(s, `${card.name}: no artifact available to sacrifice.`, "info");
  }
  if (act.cost.includes("sacCre") && !s[w].bf.some(c => isCre(c))) {
    return dlog(s, `${card.name}: no creature available to sacrifice.`, "info");
  }
  if (act.cost.includes("discardLastDrawn") && !s[w].hand.length) {
    return dlog(s, `${card.name}: no card to discard.`, "info");
  }
  if (act.cost.includes("discardRandom") && !s[w].hand.length) {
    return dlog(s, `${card.name}: no card to discard.`, "info");
  }
  // Osai Vultures: "Remove two carrion counters..." -- same pre-flight shape
  // as sacArt/sacCre above, gating on counter availability instead.
  // Adapted from Card-Forge/forge (o/osai_vultures.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (act.cost.includes("counter2") && (card.counters?.CARRION || 0) < 2) {
    return dlog(s, `${card.name}: not enough carrion counters to activate.`, "info");
  }
  // Gate to Phyrexia / Life Chisel: "Activate only during your upkeep".
  if (act.myUpkeepOnly && (s.phase !== PHASE.UPKEEP || s.active !== w)) {
    return dlog(s, `${card.name} can only be activated during your upkeep.`, "info");
  }
  // Tolaria: "Activate only during any upkeep step" -- unlike myUpkeepOnly,
  // this doesn't require it be the activating player's own upkeep, just that
  // the game is currently in an upkeep step (either player's). Same
  // each-player-upkeep idiom as Copper Tablet/Storm World/Mana Vortex, applied
  // to an activation gate instead of a trigger.
  if (act.anyUpkeepOnly && s.phase !== PHASE.UPKEEP) {
    return dlog(s, `${card.name} can only be activated during any upkeep step.`, "info");
  }
  if (!isTimeFor(act, s, w)) return dlog(s, `${card.name} can't be activated now.`, "info");
  // Clergy of the Holy Nimbus: "Only your opponents may activate this ability."
  if (act.opponentsOnly && card.controller === w) return dlog(s, `Only an opponent can activate ${card.name}.`, "info");
  // "Activate only during your turn."
  if (act.myTurnOnly && s.active !== w) {
    return dlog(s, `${card.name} can only be activated during your turn.`, "info");
  }
  // Angus Mackenzie: "Activate only before the combat damage step." Blocks once
  // the current turn has reached (or passed) COMBAT_DAMAGE in PHASE_SEQUENCE;
  // resets naturally next turn when the phase cycles back to UNTAP.
  if (act.beforeCombatDamageOnly && PHASE_SEQUENCE.indexOf(s.phase) >= PHASE_SEQUENCE.indexOf(PHASE.COMBAT_DAMAGE)) {
    return dlog(s, `${card.name} can only be activated before the combat damage step.`, "info");
  }
  // Jade Statue: "Activate only during combat."
  if (act.combatOnly && !COMBAT_PHASES.includes(s.phase)) {
    return dlog(s, `${card.name} can only be activated during combat.`, "info");
  }
  // Lesser Werewolf: "Activate only during the declare blockers step."
  if (act.blockersStepOnly && s.phase !== PHASE.COMBAT_AFTER_BLOCKERS) {
    return dlog(s, `${card.name} can only be activated once blockers are declared.`, "info");
  }
  // Nettling Imp: "Activate only during an opponent's turn, before attackers are declared."
  if (act.beforeOpponentAttacksOnly && (s.active === w || PHASE_SEQUENCE.indexOf(s.phase) >= PHASE_SEQUENCE.indexOf(PHASE.COMBAT_ATTACKERS))) {
    return dlog(s, `${card.name} can only be activated on an opponent's turn, before they attack.`, "info");
  }
  // Gate to Phyrexia: "and only once each turn". Vampire Bats: "no more than twice each turn".
  if (isUsedUp(card, act, s)) {
    return dlog(s, `${card.name} can't be activated again this turn.`, "info");
  }
  // Library of Alexandria: "Activate only if you have exactly seven cards in hand."
  if (act.handSize !== undefined && s[w].hand.length !== act.handSize) {
    return dlog(s, `${card.name} can only be activated with ${act.handSize} cards in hand.`, "info");
  }
  // Rocket Launcher: "only if you've controlled this artifact continuously since the beginning of your most recent turn."
  if (act.notNew && card.summoningSick) {
    return dlog(s, `${card.name} can't be activated on the turn it comes in.`, "info");
  }
  // Protection-from-targeting legality (S17.6.3/T extension): reject before
  // paying any cost if the chosen target has protection from this permanent.
  if (tgt) {
    const tgtPerm = getBF(s, tgt);
    if (tgtPerm && !FLIPPED.has(act.effect) && isProtectedFromSource(tgtPerm, card, s)) {
      const quality = isArt(card) ? 'artifact' : ({ W:'white', U:'blue', B:'black', R:'red', G:'green' }[computeCharacteristics(card, s).color] || 'colorless');
      return dlog(s, `${card.name} can't target ${tgtPerm.name} (protection from ${quality}).`, 'rule');
    }
  }

  // Hyperion: "Two target attacking and/or blocking creatures". action.tgt2 is the second one.
  // Ring of Undoing: "Return two target other permanents you own to your hand."
  const fitsBoth = { swapPowers: c => inCombat(s, c), returnTwo: c => c.iid !== iid && ownsIt(c, w) }[act.effect];
  const both = fitsBoth ? [...new Set([tgt, action.tgt2])].map(id => getBF(s, id)).filter(c => c && fitsBoth(c) && canBeTarget(c, card, s)) : null;
  if (both && both.length < 2) return dlog(s, `${card.name} needs two targets.`, "info");

  // Blessing, Firebreathing, Holy Armor, The Brute: remember what the Aura enchants now.
  const isHostAbility = ["pumpHost", "pumpHostPP", "pumpHostPower", "pumpHostToughness", "regenerateHost", "untapHost", "untapHostHurt", "recolorHost"].includes(act.effect);
  const hostIid = isHostAbility
    ? [...s.p.bf, ...s.o.bf].find(c => c.enchantments?.some(e => e.iid === iid))?.iid : undefined;
  if (isHostAbility && !hostIid) return dlog(s, `${card.name} isn't enchanting anything.`, "info");

  // Sacrificed-card capture (Priest of Yawgmoth, Life Chisel): the resolving
  // effect needs the sacrificed permanent's stats, so it's threaded through
  // the ability item rather than re-derived after zMove strips it.
  let sacrificedCard = null;

  // The mana in the cost: strip 'T', 'sac'-family tokens, and commas, parse remainder.
  // Any literal "X" is replaced with the paid xVal (Candelabra of Tawnos).
  // Gloom tax is applied to the raw cost string before stripping -- the
  // appended digit run survives every replace() below and lands safely in
  // the final generic bucket. See applyCostTax and docs/ENGINE_CONTRACT_SPEC.md.
  const taxedActCost = applyCostTax(act.cost, card, s, true);
  const manaPart = taxedActCost
    .replace(/discardLastDrawn/g, "")
    .replace(/discardRandom/g, "")
    .replace(/sacArt/g, "")
    .replace(/sacCre/g, "")
    .replace(/payLife\d/g, "")
    .replace(/exile/g, "")
    .replace(/T/g, "")
    .replace(/sac/g, "")
    .replace(/,/g, "")
    .replace(/X/g, act.xMana ? act.xMana.repeat(xValPaid) : String(xValPaid)) // Goblin Polka Band's X is all red.
    .trim();
  // Counter-cost abilities (e.g. Triskelion, Osai Vultures): cost is paid by
  // removing counter(s), not by spending mana. The effect handler (and, for
  // Osai Vultures, the pre-flight gate above) validates and removes the counter(s).
  const needsMana = manaPart && manaPart !== 'counter' && manaPart !== 'counter2';
  // Before any other cost is paid.
  if (needsMana && !canPay(s[w].mana, manaPart)) return dlog(s, `Not enough mana to activate ${card.name}.`, "info");

  // Reflecting Mirror: "Change the target of target spell with a single target if that target is you. X is twice the mana value of that spell."
  if (act.effect === "reflectSpell") {
    const spell = s.stack.find(i => i.id === tgt);
    if (!spell || !canReflect(spell, w) || xValPaid !== mirrorCost(spell)) return dlog(s, `${card.name} needs a spell that is aimed at ${w} alone, and twice its mana value.`, "info");
  }
  // Sword of the Ages: "Sacrifice this artifact and any number of creatures you control". action.sacIids are the creatures.
  const before = s;
  const company = act.sacAny ? s[w].bf.filter(c => isCre(c) && c.iid !== iid && action.sacIids?.includes(c.iid)) : [];

  // 1. Tap cost
  if (act.cost.includes("T")) {
    if (card.tapped) return dlog(s, `${card.name} is already tapped.`, "info");
    s = tapPermanent(s, w, iid);
  } else {
    // Tap centralization Phase 2: this activated ability has no {T} in its cost.
    s = emitEvent(s, { type: 'ON_ABILITY_ACTIVATED_NO_TAP', payload: { cardId: iid, controller: w } });
    s = processTriggerQueue(s);
  }

  // 2. Sacrifice cost (e.g. Strip Mine: "T,sac"). Sacrifices the activating
  // permanent itself. Must happen before pushing to the stack so the source
  // is already gone by the time the ability resolves.
  if (act.cost.includes("sac") && !act.cost.includes("sacArt") && !act.cost.includes("sacCre")) {
    s = { ...s, turnState: { ...s.turnState, sacrificedIids: [...(s.turnState.sacrificedIids || []), iid] } };
    s = zMove(s, iid, w, w, "gy");
    s = dlog(s, `${card.name} sacrificed to activate its ability.`, "info");
    for (const c of company) {
      s = { ...s, turnState: { ...s.turnState, sacrificedIids: [...s.turnState.sacrificedIids, c.iid] } };
      s = dlog(zMove(s, c.iid, w, w, "gy"), `${c.name} is sacrificed with ${card.name}.`, "info");
    }
  }

  // 2b. Sacrifice an artifact you control, not necessarily the activating
  // permanent itself (e.g. Orcish Mechanics: "T, Sacrifice an artifact:").
  // Adapted from Card-Forge/forge (o/orcish_mechanics.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // action.sacIid is the one to sacrifice. Without it, the first one found goes.
  const offered = is => s[w].bf.find(c => c.iid === action.sacIid && is(c));
  if (act.cost.includes("sacArt")) {
    const art = offered(isArt) ?? s[w].bf.find(c => isArt(c));
    sacrificedCard = art;
    s = { ...s, turnState: { ...s.turnState, sacrificedIids: [...(s.turnState.sacrificedIids || []), art.iid] } };
    s = zMove(s, art.iid, w, w, "gy");
    s = dlog(s, `${art.name} sacrificed to activate ${card.name}.`, "info");
  }

  // 2b'. Sacrifice a creature you control, not necessarily the activating
  // permanent itself (e.g. Gate to Phyrexia, Life Chisel, Fallen Angel:
  // "Sacrifice a creature:"). action.sacIid is the one to sacrifice. Without it,
  // any creature other than the activating permanent goes first (so, e.g., Fallen
  // Angel doesn't sacrifice itself when another creature is available).
  if (act.cost.includes("sacCre")) {
    const cre = offered(isCre) ?? s[w].bf.find(c => isCre(c) && c.iid !== iid) ?? s[w].bf.find(isCre);
    sacrificedCard = cre;
    s = { ...s, turnState: { ...s.turnState, sacrificedIids: [...(s.turnState.sacrificedIids || []), cre.iid] } };
    s = zMove(s, cre.iid, w, w, "gy");
    s = dlog(s, `${cre.name} sacrificed to activate ${card.name}.`, "info");
  }

  // 2e. Pay life as an additional cost (Book of Rass, Greed: "Pay 2 life:"; Stromgald Cabal pays 1).
  const lifeCost = Number(act.cost.match(/payLife(\d)/)?.[1] ?? 0);
  if (lifeCost) {
    if (s[w].life < lifeCost) return dlog(s, `${card.name}: not enough life to pay the cost.`, "info");
    const newLife = s[w].life - lifeCost;
    s = { ...s, [w]: { ...s[w], life: newLife } };
    s = dlog(s, `${w} pays ${lifeCost} life to activate ${card.name}.`, "info");
    if (newLife <= 0 && !s.over) s = { ...s, over: { winner: w === 'p' ? 'o' : 'p', reason: `${w} paid life down to 0` } };
  }

  // 2c. Exile this permanent as a cost (e.g. Feldon's Cane: "T, Exile this artifact:").
  // Adapted from Card-Forge/forge (f/feldons_cane.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (act.cost.includes("exile")) {
    s = zMove(s, iid, w, w, "exile");
    s = dlog(s, `${card.name} exiled to activate its ability.`, "info");
  }

  // 2d. Discard the last card drawn this turn as a cost (Jandor's Ring).
  // Adapted from Card-Forge/forge (j/jandors_ring.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // SIMPLIFICATION: approximated as "the last card in the hand array" (hand is
  // append-only on draw) rather than tracking a dedicated per-turn lastDrawn field.
  if (act.cost.includes("discardLastDrawn")) {
    const h = s[w].hand;
    const last = h[h.length - 1];
    s = discardCard(s, w, last.iid, { cause: 'cost', sourceName: card.name });
    s = dlog(s, `${card.name}: ${w} discards ${last.name}.`, "info");
  }

  // 2d'. Discard a card at random as a cost (Coral Helm).
  // Math.random() here: same flagged violation as discardX/discardOne/coinFlip sites.
  // Pending seeded-RNG migration (Milestone B).
  if (act.cost.includes("discardRandom")) {
    const h = s[w].hand;
    const idx = Math.floor(Math.random() * h.length);
    const dc = h[idx];
    s = discardCard(s, w, dc.iid, { cause: 'cost', sourceName: card.name });
    s = dlog(s, `${card.name}: ${w} discards ${dc.name} at random.`, "info");
  }

  // 3. Mana cost
  if (needsMana) {
    s = { ...s, [w]: { ...s[w], mana: payMana(s[w].mana, manaPart) } };
  }
  // Mana has been spent to activate a non-mana ability -- the snapshot is now
  // stale (it predates this payment). Clear it so UNDO_MANA_TAPS cannot refund
  // mana that was legitimately consumed by this activation.
  s = { ...s, manaTapSnapshot: null };

  // 4. Route EOT variants so CLEANUP expires them correctly.
  const effectOverride = act.effect === "pumpPower"     ? "pumpPowerEOT"
                       : act.effect === "pumpToughness" ? "pumpToughnessEOT"
                       : act.effect === "pumpSelf"      ? "pumpSelfEOT"
                       : act.effect === "pumpX"         ? "pumpXEOT"
                       : act.effect === "gainFlying"    ? "gainFlyingEOT"
                       : act.effect === "grantFlying"   ? "grantFlyingEOT"
                       : act.effect;

  // 5. Push to stack and open priority window (same pattern as CAST_SPELL).
  const abilityItem = {
    id: makeId(),
    card: { ...card, effect: effectOverride, mana: act.mana },
    caster: w,
    targets: both ? both.map(c => c.iid) : tgt ? [tgt] : [],
    xVal: act.cost.includes("X") ? xValPaid : 1,
    chosenColor,
    isAbility: true,
    sacrificedCard,
    ...(hostIid && { hostIid }),
    ...(act.sacAny && { sacIids: company.map(c => c.iid), xVal: company.reduce((sum, c) => sum + getPow(c, before), 0) }),
  };
  if (act.onceEachTurn || act.usesEachTurn) {
    s = { ...s, turnState: { ...s.turnState, activatedOnceIids: [...(s.turnState.activatedOnceIids || []), iid] } };
  }
  // Ashnod's Altar, Celestial Prism and Apprentice Wizard have a mana ability, which doesn't use the stack (rule 605.3b).
  if (act.effect === "sacrificeForMana" || act.effect === "paidMana") return resolveEff(s, abilityItem);
  if (act.cost.includes("T")) s = whenImprisonedActs(s, iid, abilityItem.id);
  s = { ...s, stack: [...s.stack, abilityItem], priorityWindow: true, priorityPasser: null };
  return dlog(s, `${card.name}: activated ${act.effect}.`, "effect");
}

case "ACTIVATE_TEMP_ABILITY": {
  if (DECLARE_ONLY_PHASES.has(s.phase)) return dlog(s, "Cannot activate abilities during declare phase.", "rule");
  const { who, tempId } = action;
  const entry = s[who].tempAbilities?.find(a => a.id === tempId);
  if (!entry) return s;

  // Guard: if stored creature target has left the battlefield, refuse activation.
  if (entry.targetIid) {
    const targetStillThere = [...s.p.bf, ...s.o.bf].some(c => c.iid === entry.targetIid);
    if (!targetStillThere) {
      return dlog(s, `Target creature has left the battlefield -- ${entry.label} not activated.`, "rule");
    }
  }

  // Check mana: entry.cost is always "1" for Guardian Angel temp abilities.
  if (!canPay(s[who].mana, entry.cost)) {
    return dlog(s, `Not enough mana to activate ${entry.label}.`, "info");
  }

  let ns = { ...s, [who]: { ...s[who], mana: payMana(s[who].mana, entry.cost) } };
  ns = { ...ns, manaTapSnapshot: null }; // stale snapshot after mana spend

  // Apply +1 damageShield to stored target.
  if (entry.targetPlayer) {
    ns = { ...ns, [entry.targetPlayer]: { ...ns[entry.targetPlayer], damageShield: (ns[entry.targetPlayer].damageShield || 0) + 1 } };
  } else if (entry.targetIid) {
    const tgtCreature = [...ns.p.bf, ...ns.o.bf].find(c => c.iid === entry.targetIid);
    if (tgtCreature) {
      const tgtController = ns.p.bf.some(c => c.iid === entry.targetIid) ? 'p' : 'o';
      ns = { ...ns, [tgtController]: { ...ns[tgtController], bf: ns[tgtController].bf.map(c =>
        c.iid === entry.targetIid ? { ...c, damageShield: (c.damageShield || 0) + 1 } : c
      ) } };
    }
  }

  ns = dlog(ns, `${entry.label}: prevented 1 damage.`, "effect");
  return ns;
}

case "CHOOSE_LOTUS_COLOR": {
  if (!s.pendingLotusIid) return s;
  const mp = { ...s.p.mana };
  mp[action.color] = (mp[action.color] || 0) + 3;
  let ns = { ...s, p: { ...s.p, mana: mp }, pendingLotus: false, pendingLotusIid: null, manaTapSnapshot: null };
  ns = zMove(ns, s.pendingLotusIid, 'p', 'p', 'gy');
  return dlog(ns, `Black Lotus adds 3${action.color}.`, "mana");
}

case "CANCEL_LOTUS": {
  if (!s.pendingLotus || !s.pendingLotusIid) return s;
  const ns = {
    ...s,
    p: {
      ...s.p,
      bf: s.p.bf.map(c => c.iid === s.pendingLotusIid ? { ...c, tapped: false } : c),
    },
    pendingLotus: false,
    pendingLotusIid: null,
    manaTapSnapshot: null,
  };
  return dlog(ns, "Black Lotus activation cancelled.", "info");
}

case "SET_PENDING_LOTUS": return { ...s, pendingLotus: true, pendingLotusIid: action.iid };

case "CITY_OF_BRASS_DAMAGE": {
  const cobCard = s.p.bf.find(c => c.id === 'city_of_brass');
  const ns = hurt(s, 'p', 1, 'City of Brass', cobCard ? { sourceIid: cobCard.iid, sourceType: inferSourceType(cobCard) } : null);
  return dlog(ns, 'City of Brass deals 1 damage to you.', 'damage');
}

case "CHOOSE_BOP_COLOR": {
  // Birds of Paradise color resolution. Adds 1 mana of chosen color. SYSTEMS.md S10
  const mp = { ...s.p.mana };
  mp[action.color] = (mp[action.color] || 0) + 1;
  return dlog({ ...s, p: { ...s.p, mana: mp }, pendingBop: false }, `Birds of Paradise adds 1${action.color}.`, "mana");
}

case "SET_PENDING_BOP": return { ...s, pendingBop: true };

case "CHOOSE_TUTOR": {
  const pt = s.pendingTutor;
  if (!pt) return s;
  const { caster, destination, reveal, shuffledLib } = pt;
  const chosen = shuffledLib.find(c => c.iid === action.iid);
  if (!chosen) return s;
  const remaining = shuffledLib.filter(c => c.iid !== action.iid);

  let ns = { ...s, pendingTutor: null };

  if (destination === 'hand') {
    ns = {
      ...ns,
      [caster]: {
        ...ns[caster],
        lib: remaining,
        hand: [...ns[caster].hand, { ...chosen, controller: caster }],
      },
    };
    const logMsg = reveal
      ? `${caster} tutors ${chosen.name} into hand.`
      : `${caster} searches their library and puts a card into hand.`;
    ns = dlog(ns, logMsg, 'effect');
  } else {
    const reshuffled = shuffle([...remaining]);
    ns = {
      ...ns,
      [caster]: {
        ...ns[caster],
        lib: [{ ...chosen, controller: caster }, ...reshuffled],
      },
    };
    const logMsg = reveal
      ? `${caster} tutors ${chosen.name} to top of library.`
      : `${caster} searches their library and places a card on top.`;
    ns = dlog(ns, logMsg, 'effect');
  }
  return ns;
}

case "DECLINE_TUTOR": {
  if (!s.pendingTutor) return s;
  const caster = s.pendingTutor.caster;
  let ns = { ...s, pendingTutor: null };
  ns = dlog(ns, `${caster} declines to find a card.`, 'effect');
  return ns;
}

case "LAMP_PICK": {
  const head = s.pendingLampPicks?.[0];
  if (!head) return s;
  // Integrity check: library top must match the shown cards.
  const expectedIids = head.cardIids;
  const actualIids = s[head.who].lib.slice(0, head.x).map(c => c.iid);
  if (JSON.stringify(expectedIids) !== JSON.stringify(actualIids)) {
    throw new Error('[DuelCore] LAMP_PICK: library changed while pick pending');
  }
  if (!expectedIids.includes(action.iid)) return s;

  // Reorder: chosen card on top, others to bottom in shuffled order.
  const lib = s[head.who].lib;
  const chosenIdx = lib.findIndex(c => c.iid === action.iid);
  const chosen = lib[chosenIdx];
  const others = [...lib.slice(head.x).reverse(), ...lib.slice(0, head.x).filter((_, i) => i !== chosenIdx)].reverse();
  const newLib = [chosen, ...shuffle(others)];

  let ns = {
    ...s,
    [head.who]: { ...s[head.who], lib: newLib },
    pendingLampPicks: s.pendingLampPicks.slice(1),
  };
  ns = dlog(ns, `Aladdin's Lamp: ${head.who} drew ${chosen.name}.`, 'effect');

  // Continue drawing: 1 more card from the remaining draw count, then re-enter for nested charges.
  return performDraws(ns, head.who, 1 + head.remainingDraws, head.followUps);
}

case "MARUF_PICK": {
  // Ring of Ma'ruf: resolve a suspended draw-replacement pick from the binder.
  // Adapted from Card-Forge/forge (r/ring_of_maruf.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const head = s.pendingMarufPicks?.[0];
  if (!head) return s;
  const binder = s[head.who].binderIds || [];
  const idx = binder.indexOf(action.id);
  if (idx === -1) return s;
  // Mint a fresh instance: the fetched card joins the duel ephemerally; the
  // overworld binder itself is never mutated (the duel only holds a snapshot).
  const fetched = makeCardInstance(action.id, head.who);
  if (!fetched) return s;
  let ns = {
    ...s,
    [head.who]: {
      ...s[head.who],
      hand: [...s[head.who].hand, fetched],
      // Remove ONE occurrence: duplicate ids stay individually fetchable.
      binderIds: binder.filter((_, i) => i !== idx),
    },
    pendingMarufPicks: s.pendingMarufPicks.slice(1),
  };
  ns = dlog(ns, `Ring of Ma'r\u00fbf: ${head.who} reveals ${fetched.name} and puts it into their hand.`, 'effect');

  // The fetched card satisfied the replaced draw itself, so resume with only
  // the remaining draws -- no `+ 1`, unlike LAMP_PICK above.
  return performDraws(ns, head.who, head.remainingDraws, head.followUps);
}

case "RIVER_DIVIDE": {
  const div = s.pendingRiverDivide;
  if (!div || div.defender !== action.who) return s;

  const { leftIids, rightIids } = action;
  const allNonFlyers = new Set(div.nonFlyerIids);
  const leftSet = new Set(leftIids);
  const rightSet = new Set(rightIids);

  // Validate: left + right must equal allNonFlyers, disjoint.
  if (leftSet.size + rightSet.size !== allNonFlyers.size ||
      [...leftSet].some(iid => rightSet.has(iid))) {
    console.error('[DuelCore] RIVER_DIVIDE: invalid partition');
    return s;
  }

  // Stamp riverPile onto each creature.
  let ns = s;
  for (const iid of leftIids) {
    ns = { ...ns, [action.who]: { ...ns[action.who], bf: ns[action.who].bf.map(c =>
      c.iid === iid ? { ...c, riverPile: 'left' } : c
    ) } };
  }
  for (const iid of rightIids) {
    ns = { ...ns, [action.who]: { ...ns[action.who], bf: ns[action.who].bf.map(c =>
      c.iid === iid ? { ...c, riverPile: 'right' } : c
    ) } };
  }

  ns = { ...ns, pendingRiverDivide: null, pendingRiverSides: { chooser: div.attackingPlayer, attackerIids: [...s.attackers], sides: {} } };

  // Log the piles.
  const leftCreatures = ns[action.who].bf.filter(c => c.riverPile === 'left').map(c => c.name).join(', ') || '(none)';
  const rightCreatures = ns[action.who].bf.filter(c => c.riverPile === 'right').map(c => c.name).join(', ') || '(none)';
  ns = dlog(ns, `Raging River: left pile (${leftCreatures}), right pile (${rightCreatures}).`, 'effect');

  return ns;
}

case "RIVER_SIDES": {
  const sides = s.pendingRiverSides;
  if (!sides || sides.chooser !== action.who) return s;

  const { sides: sideMap } = action;
  // Validate: all attackers must have a side assignment.
  for (const aiid of sides.attackerIids) {
    if (!sideMap[aiid] || !['left', 'right'].includes(sideMap[aiid])) {
      console.error('[DuelCore] RIVER_SIDES: invalid side assignment');
      return s;
    }
  }

  // Stamp riverSide onto each attacker.
  let ns = s;
  for (const aiid of sides.attackerIids) {
    ns = { ...ns, [action.who]: { ...ns[action.who], bf: ns[action.who].bf.map(c =>
      c.iid === aiid ? { ...c, riverSide: sideMap[aiid] } : c
    ) } };
  }

  ns = { ...ns, pendingRiverSides: null, turnState: { ...ns.turnState, riverAppliedThisCombat: true } };

  // Log each attacker's side choice.
  for (const aiid of sides.attackerIids) {
    const attacker = ns[action.who].bf.find(c => c.iid === aiid);
    if (attacker) {
      ns = dlog(ns, `${attacker.name} charges to the ${sideMap[aiid]} of the river.`, 'effect');
    }
  }

  return ns;
}

case "RESOLVE_ANTE_EXCHANGE": {
  // Darkpact: reuses TutorModal for the picker (see pendingAnteExchange.cards),
  // but resolves differently -- the chosen ante card is exchanged with the top
  // card of the caster's library, not moved to hand. The exchanged-out ante
  // card is appended to the caster's library (not shuffled in -- the exact
  // insertion point isn't meaningfully random since only the top card of a
  // library is ever observable/exchangeable by existing effects).
  const pae = s.pendingAnteExchange;
  if (!pae) return s;
  const { caster, cards } = pae;
  const chosen = cards.find(c => c.iid === action.iid);
  if (!chosen) return s;
  const lib = s[caster].lib;
  if (!lib.length) {
    return dlog({ ...s, pendingAnteExchange: null }, `${caster}'s library is empty -- Darkpact's exchange fizzles.`, 'effect');
  }
  const [topCard, ...restLib] = lib;
  const scalarKey = caster === 'p' ? 'anteP' : 'anteO';
  const extraKey  = caster === 'p' ? 'anteExtraP' : 'anteExtraO';
  const chosenInScalar = s[scalarKey]?.iid === chosen.iid;
  const ns = {
    ...s,
    pendingAnteExchange: null,
    [caster]: { ...s[caster], lib: [...restLib, chosen] },
    [scalarKey]: chosenInScalar ? topCard : s[scalarKey],
    [extraKey]: chosenInScalar ? s[extraKey] : s[extraKey].map(c => c.iid === chosen.iid ? topCard : c),
  };
  return dlog(ns, `${caster} exchanges ${chosen.name} (ante) with ${topCard.name} (top of library).`, 'effect');
}

case "DECLINE_ANTE_EXCHANGE": {
  if (!s.pendingAnteExchange) return s;
  const { caster } = s.pendingAnteExchange;
  return dlog({ ...s, pendingAnteExchange: null }, `${caster} declines Darkpact's exchange.`, 'effect');
}

case "RESOLVE_DAMAGE_SHIELD_CHOICE": {
  // Circle of Protection / Eye for an Eye / Greater Realm of Preservation:
  // reuses TutorModal for the picker (see pendingDamageShieldChoice.pool).
  // Records the exact chosen iid (and its controller, needed for Eye for an
  // Eye's redirect) in turnState.damageShields, checked by hurt(). Jade
  // Monolith's variant carries tgtIid, which redirects the write to
  // turnState.creatureDamageShields[tgtIid] with the creature-shield entry
  // shape instead (see resolveDamageShieldChoice / chooseDamageShieldSourceForTarget).
  const pdsc = s.pendingDamageShieldChoice;
  if (!pdsc) return s;
  const { caster, mode, shieldSourceIid, shieldSourceName, gainLifeOnPrevent, tgtIid, pool, redirectToCreatureIid } = pdsc;
  const chosen = pool.find(c => c.iid === action.iid);
  if (!chosen) return s;
  if (tgtIid) {
    const entry = { mode: 'redirect', chosenSourceIid: chosen.iid, redirectToPlayer: caster, shieldSourceIid, shieldSourceName, ...(redirectToCreatureIid && { redirectToCreatureIid }), ...(mode === 'burst' && { mode, shieldCard: pdsc.shieldCard }) };
    const ns = {
      ...s,
      pendingDamageShieldChoice: null,
      turnState: { ...s.turnState, creatureDamageShields: { ...s.turnState.creatureDamageShields, [tgtIid]: [...(s.turnState.creatureDamageShields?.[tgtIid] || []), entry] } },
    };
    return dlog(ns, `${shieldSourceName}: shields against ${chosen.name}.`, 'effect');
  }
  const entry = {
    chosenSourceIid: chosen.iid,
    chosenSourceController: chosen.controller,
    mode,
    shieldSourceIid,
    shieldSourceName,
    ...(redirectToCreatureIid ? { redirectToCreatureIid } : {}),
    ...(gainLifeOnPrevent ? { gainLifeOnPrevent: true } : {}),
  };
  const ns = storeShield({ ...s, pendingDamageShieldChoice: null }, caster, entry);
  return dlog(ns, `${shieldSourceName}: shields against ${chosen.name}.`, 'effect');
}

case "DECLINE_DAMAGE_SHIELD_CHOICE": {
  if (!s.pendingDamageShieldChoice) return s;
  const { shieldSourceName } = s.pendingDamageShieldChoice;
  return dlog({ ...s, pendingDamageShieldChoice: null }, `${shieldSourceName}: no source chosen.`, 'effect');
}

case "CONFIRM_TRANSMUTE_SACRIFICE": {
  const pts = s.pendingTransmuteSacrifice;
  if (!pts) return s;
  const { caster } = pts;
  const art = s[caster].bf.find(c => c.iid === action.iid);
  if (!art) return s;

  let ns = { ...s, turnState: { ...s.turnState, sacrificedIids: [...(s.turnState.sacrificedIids || []), art.iid] } };
  ns = zMove(ns, art.iid, caster, caster, 'gy');
  const sacrificedCmc = art.cmc ?? 0;
  const shuttered = shuffle([...ns[caster].lib]);

  ns = {
    ...ns,
    [caster]: { ...ns[caster], lib: shuttered },
    pendingTransmuteSacrifice: null,
    pendingTutor: {
      caster,
      filter: 'artifact',
      destination: 'hand',
      reveal: true,
      shuffledLib: shuttered,
      _transmuteMode: true,
      _sacrificedCmc: sacrificedCmc,
    },
  };
  ns = dlog(ns, `${art.name} (CMC ${sacrificedCmc}) is sacrificed. Searching library for an artifact.`, 'effect');
  return ns;
}

case "DECLINE_TRANSMUTE_SACRIFICE": {
  if (!s.pendingTransmuteSacrifice) return s;
  let ns = { ...s, pendingTransmuteSacrifice: null };
  ns = dlog(ns, 'Transmute Artifact fizzles — no artifact sacrificed.', 'effect');
  return ns;
}

case "CHOOSE_TUTOR_TRANSMUTE": {
  const pt = s.pendingTutor;
  if (!pt || !pt._transmuteMode) return s;
  const { caster, shuffledLib, _sacrificedCmc } = pt;
  const chosen = shuffledLib.find(c => c.iid === action.iid);
  if (!chosen) return s;
  const remaining = shuffledLib.filter(c => c.iid !== action.iid);
  const chosenCmc = chosen.cmc ?? 0;
  const diff = chosenCmc - (_sacrificedCmc ?? 0);

  let ns = {
    ...s,
    pendingTutor: null,
    [caster]: { ...s[caster], lib: remaining },
  };
  ns = dlog(ns, `${chosen.name} (CMC ${chosenCmc}) found via Transmute Artifact.`, 'effect');

  if (diff <= 0) {
    const pArr = {
      ...chosen,
      controller: caster,
      tapped: !!chosen.entersTapped || kismetTaps(ns, chosen, caster),
      summoningSick: !hasKw(chosen, 'HASTE'),
      attacking: false,
      blocking: null,
      damage: 0,
      counters: { ...(chosen.etbCounters || {}) },
    };
    ns = { ...ns, [caster]: { ...ns[caster], bf: [...ns[caster].bf, pArr] } };
    ns = dlog(ns, `${chosen.name} enters the battlefield (no additional payment required).`, 'effect');
    // CR 704.5j: Transmute Artifact's direct tutor-to-bf push isn't routed
    // through zMove or RESOLVE_STACK -- thread explicitly.
    return checkLegendRule(cursed(ns, chosen.iid));
  }

  ns = {
    ...ns,
    pendingTransmutePay: { caster, tutored: chosen, required: diff },
  };
  ns = dlog(ns, `${diff} additional mana required to put ${chosen.name} onto the battlefield.`, 'effect');
  return ns;
}

case "CONFIRM_TRANSMUTE_PAY": {
  const ptp = s.pendingTransmutePay;
  if (!ptp) return s;
  const { caster, tutored, required } = ptp;
  const pool = s[caster].mana;
  const totalMana = Object.values(pool).reduce((a, b) => a + b, 0);
  if (totalMana < required) return s;

  const drainedPool = { ...pool };
  let toDrain = required;
  for (const c of ['C', 'G', 'R', 'B', 'U', 'W']) {
    const take = Math.min(drainedPool[c] ?? 0, toDrain);
    drainedPool[c] = (drainedPool[c] ?? 0) - take;
    toDrain -= take;
    if (toDrain === 0) break;
  }

  const pArr = {
    ...tutored,
    controller: caster,
    tapped: !!tutored.entersTapped || kismetTaps(s, tutored, caster),
    summoningSick: !hasKw(tutored, 'HASTE'),
    attacking: false,
    blocking: null,
    damage: 0,
    counters: { ...(tutored.etbCounters || {}) },
  };
  let ns = {
    ...s,
    [caster]: {
      ...s[caster],
      mana: drainedPool,
      bf: [...s[caster].bf, pArr],
    },
    pendingTransmutePay: null,
    manaTapSnapshot: null,
  };
  ns = dlog(ns, `${tutored.name} enters the battlefield. (${required} mana paid.)`, 'effect');
  // CR 704.5j: same direct tutor-to-bf push as CHOOSE_TUTOR_TRANSMUTE's
  // diff<=0 branch above, just on the paid-the-difference path.
  return checkLegendRule(cursed(ns, tutored.iid));
}

case "DECLINE_TRANSMUTE_PAY": {
  const ptp = s.pendingTransmutePay;
  if (!ptp) return s;
  const { caster, tutored } = ptp;

  let ns = s;
  if (ns.manaTapSnapshot) {
    const snap = ns.manaTapSnapshot;
    const restoredBf = ns[caster].bf.map(c => {
      const e = snap.pBfTapped.find(x => x.iid === c.iid);
      return e ? { ...c, tapped: e.tapped } : c;
    });
    ns = { ...ns, [caster]: { ...ns[caster], bf: restoredBf, mana: { ...snap.pMana } }, manaTapSnapshot: null };
  }

  ns = {
    ...ns,
    [caster]: { ...ns[caster], gy: [...ns[caster].gy, { ...tutored, controller: caster }] },
    pendingTransmutePay: null,
  };
  ns = dlog(ns, `${tutored.name} is put into the graveyard.`, 'effect');
  return ns;
}

case "USE_CHANNEL": {
  const w = action.who;
  // Multichannel: "you may pay 0 life the first time this turn, then 2 life any number of additional times this turn.
  // For each time you do, add 1 mana of any color."
  if (action.color) {
    if (s[w]?.multichannel === undefined || !(action.color in COLOR_WORDS)) return s;
    const price = s[w].multichannel > 0 ? 2 : 0;
    if (price && s[w].life <= price) return dlog(s, "Multichannel: not enough life.", "effect");
    s = loseLife(s, w, price, "Multichannel");
    s = { ...s, [w]: { ...s[w], multichannel: s[w].multichannel + 1, mana: { ...s[w].mana, [action.color]: (s[w].mana[action.color] || 0) + 1 } } };
    return dlog(s, `${w} adds {${action.color}} (Multichannel).`, "mana");
  }
  if (!s[w]?.channelActive) return s;
  if (s[w].life <= 1) return dlog(s, "Channel: not enough life.", "effect");
  s = hurt(s, w, 1, "Channel");
  s = { ...s, [w]: { ...s[w], mana: { ...s[w].mana, C: (s[w].mana.C || 0) + 1 } } };
  return dlog(s, `${w} pays 1 life to add {C} (Channel).`, "mana");
}

case "RESOLVE_CHOICE": {
  if (!s.pendingChoice) return s;
  const choice = s.pendingChoice;

  if (choice.kind in MORE_ANSWERS) {
    if (!choice.options.some(o => o.id === action.optionId)) return s;
    return processTriggerQueue(checkLegendRule(recomputeTypeEffects(MORE_ANSWERS[choice.kind]({ ...s, pendingChoice: null }, choice, action.optionId, action))));
  }

  // Regrowth/Adun Oakenshield graveyard-card picker (kind: 'gyCardChoice'),
  // created directly from resolveEff (case "regrowth"/"regrowthCreature")
  // when 2+ eligible cards exist. Relocates to the same
  // applyRegrowthReturn/applyRegrowthCreatureReturn call the directly-passed-tgt
  // path already uses -- see those functions above createPendingChoice.
  if (choice.kind === 'gyCardChoice') {
    let ns = { ...s, pendingChoice: null };
    if (choice.mode === 'regrowthCreature') {
      return applyRegrowthCreatureReturn(ns, action.optionId, choice.controller, choice.cardName);
    }
    if (choice.mode === 'hellsCaretakerReanimate') {
      return applyHellsCaretakerReturn(ns, action.optionId, choice.controller, choice.cardName);
    }
    return applyRegrowthReturn(ns, action.optionId, choice.controller);
  }

  // Balance: give up the chosen permanent, then ask for the next one or move on.
  // Natural Selection
  if (choice.kind === 'libraryOrder') {
    if (!choice.options.some(o => o.id === action.optionId)) return s;
    const { who, looked, cardName } = choice;
    const { lib } = s[who];
    const ns = { ...s, pendingChoice: null };
    if (action.optionId === 'SHUFFLE') {
      return dlog({ ...ns, [who]: { ...ns[who], lib: shuffle(lib) } }, `${cardName}: ${who}'s library is shuffled.`, 'effect');
    }
    const placed = [...choice.placed, action.optionId];
    const top = lib.slice(0, looked);
    const left = top.filter(c => !placed.includes(c.iid));
    if (left.length > 1) return askLibraryOrder(ns, { ...choice, placed });
    const ordered = [...placed.map(iid => top.find(c => c.iid === iid)), ...left];
    return dlog({ ...ns, [who]: { ...ns[who], lib: [...ordered, ...lib.slice(looked)] } }, `${cardName}: the cards go back on top.`, 'effect');
  }

  // Chain Lightning. See offerCopy.
  if (choice.kind === 'copyOffer') {
    const { controller: who, spell, options } = choice;
    const ns = { ...s, pendingChoice: null };
    const cost = options.find(o => o.id === action.optionId)?.effect?.cost;
    if (!cost || !canPay(ns[who].mana, cost)) return ns;
    const copy = { ...spell, id: makeId(), card: { ...spell.card, iid: makeId(), controller: who }, caster: who, isCopy: true, targets: [action.optionId] };
    return dlog({
      ...ns, [who]: { ...ns[who], mana: payMana(ns[who].mana, cost) }, stack: [...ns.stack, copy], priorityWindow: true, priorityPasser: null,
    }, `${who} pays ${cost} and copies ${spell.card.name}.`, 'effect');
  }

  // Island Sanctuary
  if (choice.kind === 'islandSanctuaryDraw') {
    return drawForTurn({ ...s, pendingChoice: null }, choice.controller, action.optionId === 'SKIP');
  }

  if (choice.kind === 'sylvanDraw') {
    const { controller: who, before, left } = choice;
    const ns = { ...s, pendingChoice: null };
    return action.optionId === 'DRAW' ? performDraws(ns, who, 2, [{ id: 'sylvanReturn', before, left, toReturn: 2 }]) : ns;
  }

  if (choice.kind === 'sylvanReturn') {
    const { controller: who, toReturn, options } = choice;
    const ns = { ...s, pendingChoice: null };
    const card = ns[who].hand.find(c => c.iid === action.optionId);
    if (!options.some(o => o.id === action.optionId)) return s;
    return sylvanReturn(card ? putOnLibrary(ns, who, card) : loseLife(ns, who, 4, 'Sylvan Library'), who, { ...choice, toReturn: toReturn - 1 });
  }

  if (choice.kind === 'fastingDraw') {
    const ns = { ...s, pendingChoice: null };
    return action.optionId === 'SKIP' ? skipDrawToFast(ns, choice.controller) : drawForTurn(ns, choice.controller, false);
  }

  // Time Vault: the answer is read when the turn begins. See advPhase.
  if (choice.kind === 'timeVaultSkip') {
    return { ...s, pendingChoice: null, timeVaultAnswer: action.optionId === 'SKIP' ? 'SKIP' : 'TAKE' };
  }

  if (choice.kind === 'balanceSacrifice') {
    if (!choice.options.some(o => o.id === action.optionId)) return s;
    return balanceFrom(zMove({ ...s, pendingChoice: null }, action.optionId, 'p', 'p', 'gy'), choice.stage);
  }

  // How combat damage is divided (CR 510.1c, d, 702.22j/k), asked directly by
  // resolveCombat (getNextDamageChoice) rather than from a triggered ability.
  // Stores the chosen shares in turnState.combatDamageShares,
  // then re-invokes resolveCombat -- either another still-unanswered choice
  // comes back (kind/options differ, same pendingChoice shape) or combat
  // actually resolves, in which case the post-steps normally run from
  // advPhase's COMBAT_DAMAGE transition run here instead.
  if (choice.recipients) {
    if (action.shares && !isDivision(action.shares, choice)) return s;
    let ns = {
      ...s,
      pendingChoice: null,
      turnState: { ...s.turnState, combatDamageShares: { ...s.turnState.combatDamageShares, [choice.sourceCardId]: action.shares ?? choice.options[0].shares } },
    };
    ns = resolveCombat(ns);
    if (!ns.pendingChoice) ns = finishCombatDamagePostSteps(ns);
    return ns;
  }

  // Alchor's Tomb: color choice created directly from resolveEff (colorChoiceTarget),
  // not a triggered ability. Resolves by setting the targeted permanent's color
  // permanently, same field colorLace mutates.
  if (choice.kind === 'colorChoice') {
    let ns = { ...s, pendingChoice: null };
    const targetIid = choice.targetIid;
    const owner = ns.p.bf.some(c => c.iid === targetIid) ? 'p'
                : ns.o.bf.some(c => c.iid === targetIid) ? 'o'
                : null;
    if (!owner) return dlog(ns, `${choice.sourceCardName ?? 'Effect'} fizzles -- target no longer exists.`, "effect");
    const targetCard = ns[owner].bf.find(c => c.iid === targetIid);
    ns = { ...ns, [owner]: { ...ns[owner], bf: ns[owner].bf.map(c => c.iid === targetIid ? { ...c, color: action.optionId } : c) } };
    return dlog(ns, `${targetCard.name} becomes ${action.optionId}.`, "effect");
  }

  // Primal Clay: ETB choice created directly from resolveEff (primalClayChoice),
  // not a triggered ability. Sets the entering permanent's power/toughness/
  // keywords (and, for the Wall mode, appends a subtype) in place -- same
  // find-by-iid-and-map shape as colorChoice above, applied to different fields.
  if (choice.kind === 'primalClayChoice') {
    let ns = { ...s, pendingChoice: null };
    const targetIid = choice.sourceCardId;
    const owner = ns.p.bf.some(c => c.iid === targetIid) ? 'p'
                : ns.o.bf.some(c => c.iid === targetIid) ? 'o'
                : null;
    if (!owner) return dlog(ns, "Primal Clay fizzles -- it's no longer on the battlefield.", "effect");
    const mode = choice.options.find(m => m.id === action.optionId);
    if (!mode) return ns;
    // A copy already has the wings, or the Wall type, of the Primal Clay that it copied.
    const form = c => ({
      power: mode.power,
      toughness: mode.toughness,
      keywords: [...new Set([...(c.keywords || []), ...mode.keywords])],
      subtype: [...new Set(`${c.subtype ?? ''} ${mode.subtypeSuffix ?? ''}`.split(' ').filter(Boolean))].join(' '),
    });
    ns = { ...ns, [owner]: { ...ns[owner], bf: ns[owner].bf.map(c => c.iid === targetIid ? {
      ...c, ...form(c), copyValues: { ...c.copyValues, ...form(c) },
    } : c) } };
    return settled(dlog(ns, `Primal Clay becomes a ${mode.label}.`, "effect"), targetIid);
  }

  // A Clone, Doppelganger or Copy Artifact that came back without being cast. See askWhatToCopy.
  if (choice.kind === 'enterAsCopy') {
    if (!choice.options.some(o => o.id === action.optionId)) return s;
    const ns = { ...s, pendingChoice: null };
    const card = getBF(ns, choice.sourceCardId);
    const target = getBF(ns, action.optionId);
    if (!card || !target) return processTriggerQueue(ns);
    const copied = enterAsCopy(ns, card, target, card.controller);
    // It counted as entering before it was the copy. A copied enchantment still has to do what it does then.
    const copy = COPIERS[card.effect].asIfCast && getBF(copied, card.iid);
    return processTriggerQueue(checkLegendRule(settled(recomputeTypeEffects(copy ? whenPermanentEnters(copied, copy) : copied), card.iid)));
  }

  // Modal spells ("choose one --"): created directly from resolveEff (modalChoice),
  // not a triggered ability. Unlike 'triggered_ability_choice' below (which resolves
  // through the narrower resolveTriggeredEffect vocabulary), this re-enters resolveEff
  // itself so modal spells can use any existing spell-effect case by id.
  // Adapted from Card-Forge/forge (a/alabaster_potion.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (choice.kind === 'modalChoice') {
    const ns = { ...s, pendingChoice: null };
    const mode = choice.options.find(m => m.id === action.optionId);
    if (!mode) return ns;
    const resolved = resolveEff(ns, {
      card: { ...choice.card, effect: mode.effect },
      caster: choice.controller,
      targets: choice.tgt ? [choice.tgt] : [],
      xVal: choice.xVal,
    });
    // CR 704.5j: this re-enters resolveEff() directly (not via RESOLVE_STACK,
    // so its blanket post-resolveEff check doesn't cover this path) -- the
    // chosen mode could in principle be one of resolveEff's bf-affecting
    // cases (reanimate, controlCreature, ...), so thread explicitly.
    return checkLegendRule(resolved);
  }

  // Phantasmal Terrain: "As this Aura enters, choose a basic land type.
  // Enchanted land is the chosen type." Same shape as colorChoice above, applied
  // to the already-attached aura's mod.layerDef instead of the card's own color.
  // Adapted from Card-Forge/forge (p/phantasmal_terrain.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (choice.kind === 'basicLandTypeChoice') {
    let ns = { ...s, pendingChoice: null };
    const targetIid = choice.targetIid;
    const owner = ns.p.bf.some(c => c.iid === targetIid) ? 'p'
                : ns.o.bf.some(c => c.iid === targetIid) ? 'o'
                : null;
    // Giant Slug: "gains landwalk of the chosen type until the end of that
    // turn." Same basicLandTypeChoice request shape as Phantasmal Terrain
    // below, distinguished by the grantsLandwalkEOT flag set when the choice
    // was created (PHASE.UPKEEP drain of pendingUpkeepLandwalk) -- grants
    // itself the *WALK keyword via eotBuffs (same shape as grantFlyingEOT)
    // instead of recoloring an enchanted land.
    // Adapted from Card-Forge/forge (g/giant_slug.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    if (choice.grantsLandwalkEOT) {
      if (!owner) return dlog(ns, "Giant Slug fizzles -- it's no longer on the battlefield.", "effect");
      const WALK_KW = {
        Plains: KEYWORDS.PLAINSWALK.id, Island: KEYWORDS.ISLANDWALK.id,
        Swamp: KEYWORDS.SWAMPWALK.id, Mountain: KEYWORDS.MOUNTAINWALK.id,
        Forest: KEYWORDS.FORESTWALK.id,
      };
      const kwId = WALK_KW[action.optionId];
      const slugName = ns[owner].bf.find(c => c.iid === targetIid)?.name || 'Giant Slug';
      ns = { ...ns, [owner]: { ...ns[owner], bf: ns[owner].bf.map(c => c.iid === targetIid
        ? { ...c, eotBuffs: [...(c.eotBuffs || []), { keywords: [kwId] }] }
        : c) } };
      return dlog(ns, `${slugName} gains ${action.optionId}walk until end of turn.`, "effect");
    }
    if (!owner) return dlog(ns, "Phantasmal Terrain fizzles -- target no longer exists.", "effect");
    ns = { ...ns, [owner]: { ...ns[owner], bf: ns[owner].bf.map(c => c.iid === targetIid ? {
      ...c, enchantments: (c.enchantments || []).map(e => e.iid === choice.sourceCardId
        ? { ...e, mod: { ...e.mod, layerDef: { layer: 4, setSubtypes: [action.optionId] } } }
        : e),
    } : c) } };
    ns = recomputeTypeEffects(ns);
    return dlog(ns, `Phantasmal Terrain: the enchanted land is now a ${action.optionId}.`, "effect");
  }

  // Jihad: "As this enchantment enters, choose a color and an opponent." The
  // opponent half is trivial in a 2-player duel (SIMPLIFICATION, same
  // convention as The Rack/Black Vise's hardcoded "opponent of controller").
  // Sets chosenColor/chosenPlayer on the source card itself, unlike
  // colorChoice (which recolors a separate target).
  // Adapted from Card-Forge/forge (j/jihad.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (choice.kind === 'jihadColorChoice') {
    let ns = { ...s, pendingChoice: null };
    const owner = choice.controller;
    const opp = owner === 'p' ? 'o' : 'p';
    ns = { ...ns, [owner]: { ...ns[owner], bf: ns[owner].bf.map(c => c.iid === choice.sourceCardId
      ? { ...c, chosenColor: action.optionId, chosenPlayer: opp }
      : c) } };
    return dlog(ns, `Jihad: chooses ${action.optionId} and targets the opponent.`, "effect");
  }

  // Takklemaggot: resolves the death-triggered choice created by
  // takklemaggotDeathTrigger() from zMove's aura-cascade -- created directly,
  // same convention as jihadColorChoice above (not a triggered ability, since
  // an embedded enchantments[] record has nowhere to hang a triggeredAbilities
  // entry the emitEvent scan would find). action.optionId is either a chosen
  // creature's iid or 'NONE' (decline -- becomes a pinger).
  if (choice.kind === 'takklemaggotReattachChoice') {
    let ns = { ...s, pendingChoice: null };
    const originalController = choice.originalController;
    const removeFromGy = (state) => ({ ...state, [originalController]: { ...state[originalController], gy: state[originalController].gy.filter(c => c.iid !== choice.sourceCardId) } });

    if (action.optionId !== 'NONE') {
      const targetIid = action.optionId;
      const tgtOwner = ns.p.bf.some(c => c.iid === targetIid) ? 'p' : ns.o.bf.some(c => c.iid === targetIid) ? 'o' : null;
      if (tgtOwner) {
        ns = removeFromGy(ns);
        const auraRecord = {
          iid: choice.sourceCardId, name: "Takklemaggot", mod: {},
          controller: originalController, cardData: choice.cardData,
          enterTs: (ns.layerClock ?? 0) + 1,
        };
        ns = { ...ns, layerClock: auraRecord.enterTs, [tgtOwner]: { ...ns[tgtOwner], bf: ns[tgtOwner].bf.map(c =>
          c.iid === targetIid ? { ...c, enchantments: [...(c.enchantments || []), auraRecord] } : c
        ) } };
        return dlog(ns, `Takklemaggot reattaches to ${getBF(ns, targetIid)?.name ?? 'the chosen creature'}.`, "effect");
      }
      return dlog(ns, "Takklemaggot: the chosen creature is no longer on the battlefield -- stays in the graveyard.", "effect");
    }

    ns = removeFromGy(ns);
    const ts = (ns.layerClock ?? 0) + 1;
    const pinger = {
      ...choice.cardData,
      iid: choice.sourceCardId, controller: originalController, type: "Enchantment", subtype: undefined,
      tapped: false, summoningSick: false, attacking: false, blocking: null, damage: 0, counters: {},
      eotBuffs: [], enchantments: [], enterTs: ts,
      upkeep: "takklemaggotPingerUpkeep", pingerVictim: choice.victimController,
    };
    ns = { ...ns, layerClock: ts, [originalController]: { ...ns[originalController], bf: [...ns[originalController].bf, pinger] } };
    return dlog(ns, "Takklemaggot returns to the battlefield as a non-Aura enchantment.", "effect");
  }

  // Numeric choices ("choose a number between 0 and N"): Mind Bomb chains this
  // choice per-player (forPlayer/nextPlayer), Shapeshifter uses it standalone.
  // Adapted from Card-Forge/forge (m/mind_bomb.txt, s/shapeshifter.txt), GPL-3.0.
  // See THIRD_PARTY_NOTICES.md.
  if (choice.kind === 'numberChoice') {
    let ns = { ...s, pendingChoice: null };
    const n = Number(action.optionId) || 0;
    const handler = NUMBER_CHOICE_HANDLERS[choice.handlerKey];
    if (handler) ns = handler(ns, choice, n);
    if (choice.nextPlayer) {
      ns = createPendingChoice(ns, { ...choice, controller: choice.nextPlayer, forPlayer: choice.nextPlayer, nextPlayer: null });
    }
    return ns;
  }

  // Library of Leng: created directly from DISCARD_REPLACEMENTS['library_of_leng']
  // (see discardCard above), not a triggered ability. `queuedIids` chains a
  // multi-card discard (Wheel of Fortune, Mind Bomb, ...) through one
  // pendingChoice, one card at a time -- see docs/ENGINE_CONTRACT_SPEC.md S7.7.
  if (choice.kind === 'discardToLibraryChoice') {
    const controller = choice.controller;
    const cardInGy = s[controller].gy.find(c => c.iid === choice.cardIid);
    let ns = s;
    if (!cardInGy) {
      ns = dlog(ns, `Library of Leng: the discarded card is no longer in the graveyard -- choice fizzles.`, 'effect');
    } else if (action.optionId === 'library') {
      ns = {
        ...ns,
        [controller]: {
          ...ns[controller],
          gy: ns[controller].gy.filter(c => c.iid !== choice.cardIid),
          lib: [cardInGy, ...ns[controller].lib],
        },
      };
      ns = dlog(ns, `${controller} puts ${cardInGy.name} on top of their library.`, 'effect');
    } else {
      ns = dlog(ns, `${controller} keeps ${cardInGy.name} in their graveyard.`, 'effect');
    }

    if (choice.queuedIids.length) {
      const [nextIid, ...restQueue] = choice.queuedIids;
      const nextCard = ns[controller].gy.find(c => c.iid === nextIid);
      const nextName = nextCard?.name ?? 'the card';
      ns = {
        ...ns,
        pendingChoice: {
          ...choice,
          cardIid: nextIid,
          queuedIids: restQueue,
          options: [
            { id: 'graveyard', label: `Put ${nextName} into your graveyard` },
            { id: 'library', label: `Put ${nextName} on top of your library` },
          ],
        },
      };
    } else {
      ns = { ...ns, pendingChoice: null };
    }
    return ns;
  }

  // CR 704.5j (legend rule): the chosen permanent (action.optionId) stays;
  // every other permanent this controller has sharing choice.legendName goes
  // to its owner's graveyard. A legend-rule loss is a graveyard move, not a
  // destroy (CR 704.5j says "put into their owners' graveyards"), so this
  // uses zMove directly rather than checkDeath's destroy-and-log path.
  if (choice.kind === 'legendRuleChoice') {
    const controller = choice.controller;
    const rivals = s[controller].bf.filter(c => c.name === choice.legendName && c.iid !== action.optionId);
    let ns = { ...s, pendingChoice: null };
    for (const c of rivals) {
      ns = zMove(ns, c.iid, controller, controller, 'gy');
    }
    const kept = getBF(ns, action.optionId);
    ns = dlog(ns, rivals.length
      ? `Legend rule: ${controller} keeps ${kept?.name ?? choice.legendName} -- ${rivals.length} other cop${rivals.length === 1 ? 'y' : 'ies'} of ${choice.legendName} put into the graveyard.`
      : `Legend rule: ${controller} keeps ${kept?.name ?? choice.legendName}.`, 'effect');
    // Re-check: pendingChoice is now free, so if the OTHER player independently
    // has their own same-name violation (simultaneous, e.g. both players cast
    // the same legendary in quick succession), it gets queued here instead of
    // waiting for some unrelated later SBA-triggering event to find it.
    return checkLegendRule(ns);
  }

  // Default / 'triggered_ability_choice': resolve back through the triggered
  // ability that suspended the trigger queue (Soul Net and similar).
  // The re-inserted trigger sits at the front of the queue (put there by resolveTrigger)
  const [pendingTrigger, ...remainingQueue] = s.triggerQueue;
  const sourceCard = [...s.p.bf, ...s.o.bf].find(c => c.iid === choice.sourceCardId);
  const ability = sourceCard?.triggeredAbilities?.find(a => pendingTrigger?.triggerId === a.id);

  if (!ability) return { ...s, pendingChoice: null, triggerQueue: remainingQueue };

  const selectedOption = ability.effect.options?.find(o => o.id === action.optionId);
  if (!selectedOption) return s;

  let ns = resolveTriggeredEffect(
    { ...s, pendingChoice: null, triggerQueue: remainingQueue },
    sourceCard,
    selectedOption.effect,
    pendingTrigger?.eventPayload || {}
  );
  return processTriggerQueue(ns);
}

// Resumes a triggered ability suspended by ability.requiresTarget (see
// resolveTrigger) once the controller has picked a battlefield target --
// or declined, if action.iid is null (the ability is always optional,
// mirroring the printed "you may" wording on every card that currently uses
// this mechanism). Same suspend/re-insert/resume shape as RESOLVE_CHOICE's
// 'triggered_ability_choice' path above, but for a permanent target instead
// of a fixed option list.
case "RESOLVE_TRIGGER_TARGET": {
  if (!s.pendingTriggerTarget) return s;
  const pend = s.pendingTriggerTarget;
  const [pendingTrigger, ...remainingQueue] = s.triggerQueue;
  let ns = { ...s, pendingTriggerTarget: null, triggerQueue: remainingQueue };
  const sourceCard = [...ns.p.bf, ...ns.o.bf].find(c => c.iid === pend.sourceCardId);
  const ability = sourceCard?.triggeredAbilities?.find(a => a.id === pend.triggerId);
  if (!sourceCard || !ability) return processTriggerQueue(ns);
  if (!action.iid) return processTriggerQueue(ns);
  const tgtC = getBF(ns, action.iid);
  ns = resolveTriggeredEffect(ns, sourceCard, ability.effect, { ...(pendingTrigger?.eventPayload ?? {}), tgtC });
  return processTriggerQueue(ns);
}

case "UPKEEP_CHOICE_RESOLVE": {
  if (!s.pendingUpkeepChoice) return s;
  const choice = s.pendingUpkeepChoice;
  const handler = UPKEEP_CHOICE_HANDLERS[choice.handlerKey];
  let ns = handler ? handler.resolve(s, choice, action) : s;
  const queue = ns.pendingUpkeepChoiceQueue || [];
  ns = { ...ns, pendingUpkeepChoice: queue[0] ?? null, pendingUpkeepChoiceQueue: queue.slice(1) };
  return ns;
}

case "CONDITIONAL_COUNTER_CHOICE": {
  // action.paid: boolean
  if (!s.pendingConditionalCounter) return s;
  const { cardId, cardName, stackItemId, targetCaster, cost, costColor, price, targetIsAbility } = s.pendingConditionalCounter;
  let ns = { ...s, pendingConditionalCounter: null };

  if (action.paid) {
    // Ayesha Tanaka: a specific colored cost ({W}), not generic -- deduct
    // from that color's pool only, not the cheapest-first generic loop below.
    const pool = price ? payMana(ns[targetCaster].mana, price) : { ...ns[targetCaster].mana }; // Elvish Ranger: colors and all
    if (price) {
      if (!canPay(ns[targetCaster].mana, price)) return s;
    } else if (costColor) {
      pool[costColor] = (pool[costColor] || 0) - cost;
    } else {
      // Deduct `cost` generic mana from cheapest available colors (C first, then GRBUOW)
      let remaining = cost;
      for (const col of ['C','G','R','B','U','W']) {
        if (remaining <= 0) break;
        const take = Math.min(pool[col] || 0, remaining);
        pool[col] = (pool[col] || 0) - take;
        remaining -= take;
      }
    }
    ns = { ...ns, [targetCaster]: { ...ns[targetCaster], mana: pool } };
    ns = dlog(ns, `${targetCaster} pays ${price ?? (costColor ? `{${costColor}}` : `{${cost}}`)}. ${cardName} is countered.`, "effect");
    // Targeted spell remains on stack; Force Spike / Power Sink already removed by RESOLVE_STACK.
  } else {
    // Ayesha Tanaka: the countered target is an activated ability, not a
    // spell -- its source permanent is not exiled/binned, only the stack
    // item (the ability itself) is removed.
    if (targetIsAbility) {
      ns = { ...ns, stack: ns.stack.filter(i => i.id !== stackItemId) };
      ns = dlog(ns, `${targetCaster} does not pay. ${cardName} counters the ability.`, "effect");
    } else {
      // Targeted spell is countered
      const top = ns.stack.find(i => i.id === stackItemId);
      if (top) {
        ns = dlog(counterSpell(ns, top), `${targetCaster} does not pay. ${cardName} counters ${top.card?.name}.`, "effect");
      }
    }
    // Power Sink additional effect: tap all lands and drain mana if player declined
    if (cardId === 'power_sink') {
      const sinkLands = ns[targetCaster].bf.filter(c => isLand(c));
      for (const l of sinkLands) ns = tapPermanent(ns, targetCaster, l.iid);
      ns = { ...ns, [targetCaster]: { ...ns[targetCaster], mana: { W:0, U:0, B:0, R:0, G:0, C:0 } } };
      ns = dlog(ns, `${cardName} taps all ${targetCaster}'s lands and drains their mana pool.`, "effect");
    }
  }
  return ns;
}

case "SPHERE_TRIGGER_RESOLVE": {
  if (!s.pendingSphereTrigger) return s;
  const { sphereCardId, sphereCardName, controller, queue } = s.pendingSphereTrigger;
  const nextTrigger = queue && queue.length > 0
    ? { sphereCardId: queue[0].sphereCardId, sphereCardName: queue[0].sphereCardName, controller: queue[0].controller, queue: queue.slice(1) }
    : null;
  let ns = { ...s, pendingSphereTrigger: nextTrigger };
  if (action.paid) {
    let remaining = 1;
    const pool = { ...ns[controller].mana };
    for (const col of ['C','G','R','B','U','W']) {
      if (remaining <= 0) break;
      const take = Math.min(pool[col] || 0, remaining);
      pool[col] = (pool[col] || 0) - take;
      remaining -= take;
    }
    ns = { ...ns, [controller]: { ...ns[controller], mana: pool } };
    ns = dlog(ns, `${controller} pays {1} for ${sphereCardName}.`, "effect");
    const sphereCard = [...ns.p.bf, ...ns.o.bf].find(c => c.id === sphereCardId);
    ns = hurt(ns, controller, -1, sphereCardName, sphereCard ? { sourceIid: sphereCard.iid, sourceType: inferSourceType(sphereCard) } : null);
  } else {
    ns = dlog(ns, `${controller} declines ${sphereCardName} trigger.`, "effect");
  }
  return ns;
}

case 'SANDBOX_FORCE_HAND': {
  // Sandbox-only: inject cards into a player's hand and optionally set mana.
  // action.who:          'p' | 'o'  (defaults to 'p')
  // action.iids:         string[]   -- iids of cards in that player's lib to move to hand
  // action.cards:        object[]   -- full card objects to add directly to hand
  // action.cardIds:      string[]   -- CARD_DB ids to instantiate and add to hand
  // action.mana:         ManaPool   -- set (not add) specific mana amounts for that player
  // action.withManaSupport: boolean -- auto-add 5 of each color to cover injected cards
  const who = action.who || 'p';
  let ns = s;
  if (action.iids && action.iids.length) {
    const iidSet = new Set(action.iids);
    const moved  = ns[who].lib.filter(c => iidSet.has(c.iid));
    const newLib = ns[who].lib.filter(c => !iidSet.has(c.iid));
    ns = { ...ns, [who]: { ...ns[who], hand: [...ns[who].hand, ...moved], lib: newLib } };
  }
  if (action.cards && action.cards.length) {
    ns = { ...ns, [who]: { ...ns[who], hand: [...ns[who].hand, ...action.cards] } };
  }
  if (action.cardIds && action.cardIds.length) {
    const newCards = action.cardIds.map(id => makeCardInstance(id, who)).filter(Boolean);
    ns = { ...ns, [who]: { ...ns[who], hand: [...ns[who].hand, ...newCards] } };
  }
  if (action.mana) {
    ns = { ...ns, [who]: { ...ns[who], mana: { ...ns[who].mana, ...action.mana } } };
  }
  if (action.withManaSupport) {
    ns = { ...ns, [who]: { ...ns[who], mana: { W:5, U:5, B:5, R:5, G:5, C:5 } } };
  }
  return ns;
}

case 'DEBUG_SET_ACTIVE': {
  // Sandbox-only: force arbitrary state patches. Used by e2e tests.
  // action.who   -- sets active player (legacy, still supported)
  // action.patch -- spread into state (new; used by tutor/transmute tests)
  if (action.patch) return { ...s, ...action.patch };
  if (action.who) return { ...s, active: action.who };
  return s;
}

case 'SET_PHASE_FOR_TEST': {
  // Also clears priorityWindow and stack so ADVANCE_PHASE is not blocked.
  return { ...s, phase: action.phase, active: action.active ?? s.active,
           priorityWindow: false, stack: [], priorityPasser: null };
}

case 'DEBUG_SET_CONDITIONAL_COUNTER': {
  if (process.env.NODE_ENV !== 'test' && !import.meta.env?.DEV) return s;
  return { ...s, pendingConditionalCounter: {
    cardId: action.cardId,
    cardName: action.cardName,
    stackItemId: action.stackItemId,
    targetCaster: action.targetCaster,
    cost: action.cost,
    canPay: action.canPay,
  }};
}

case 'DEBUG_PATCH_CARD': {
  // Sandbox/dev-only: patch arbitrary fields onto a card on the battlefield.
  if (process.env.NODE_ENV !== 'development' && !import.meta.env?.DEV) return s;
  const { iid, patch } = action;
  for (const who of ['p', 'o']) {
    if (s[who].bf.some(c => c.iid === iid)) {
      return { ...s, [who]: { ...s[who], bf: s[who].bf.map(c => c.iid === iid ? { ...c, ...patch } : c) } };
    }
  }
  return s;
}

default: return s;

}
}

export function activateAbility(gameState, creatureId, ability, targetOrChoice) {
  const newState = JSON.parse(JSON.stringify(gameState));
  const creature = newState.p_battlefield.find(c => c.id === creatureId);

  if (!creature) {
    console.error(`activateAbility: creature ${creatureId} not found on p_battlefield`);
    return newState;
  }

  // Tap the creature as part of the cost
  creature.isTapped = true;

  // Resolve the effect
  if (ability.type === 'damage_target') {
    const target = targetOrChoice;
    if (target.type === 'creature') {
      const targetCreature =
        newState.p_battlefield.find(c => c.id === target.id) ||
        newState.a_battlefield.find(c => c.id === target.id);
      if (targetCreature) {
        targetCreature.damage = (targetCreature.damage || 0) + 1;
      } else {
        console.error(`activateAbility: target creature ${target.id} not found`);
      }
    } else if (target.type === 'player') {
      const playerKey = target.player === 'p' ? 'p' : 'a';
      newState[`${playerKey}_hp`] -= 1;
    }
  } else if (ability.type === 'mana_any_color') {
    const color = targetOrChoice?.color;
    if (!color) {
      console.error('activateAbility: mana_any_color called without a color choice');
      return newState;
    }
    newState.p_mana_pool[color] = (newState.p_mana_pool[color] || 0) + 1;
  } else if (ability.type === 'mana_green') {
    newState.p_mana_pool.G = (newState.p_mana_pool.G || 0) + 1;
  } else {
    console.error(`activateAbility: unknown ability type "${ability.type}"`);
  }

  return newState;
}

export default { duelReducer, buildDuelState, PHASE_SEQ, PHASE_LBL, COMBAT_PHASES };
