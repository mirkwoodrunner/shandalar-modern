// src/engine/core/effects.js
// Effects, by name, that resolveEff looks up when it has no case of its own.
// Part of DuelCore: see docs/DUELCORE_SPLIT_PLAN.md. Code outside src/engine imports from DuelCore.js.

import { everyone, hasColor, hasKw, inferSourceType, isArt, isCre, isEnch, isLand, isLandOf, isLegendary, isOfType, isPerm, isWall } from './cardTypes.js';
import { BASIC_LAND_TYPES, CAN_COUNTER, COLOR_WORDS, altered, applyPermanentCopy, askCleansing, askLater, askRecall, becomeCreature, buffAll, buffed, burn, burnsOf, canBeTarget, canReflect, changedForGood, counterColorOf, counterSpell, createToken, dearestArtifacts, destroyIfAble, doubled, emptyVault, enteringCopy, findStackTarget, fizzles, foeOf, foesOf, gainsLife, heldAway, inCombat, lentTo, makeId, manaValueOf, newHostsFor, openPandorasBox, outOfCombat, ownsIt, pairText, partnersFor, pickRandom, printedOf, sacrificePrintedIn, shuffle, signed, summoned, swapColorWord, swapsFor, withoutPrinted } from '../DuelCore.js';
import { LAND_TYPE_MANA } from './lands.js';
import { changeNumber, changedInTheEvening, numberOn, numberPlaces, pairOn, rewritten, undoubled } from './numbers.js';
import { createPendingChoice } from './triggers.js';
import { UNTIL_END_OF_TURN, addCounters, attachAura, auraWithoutHost, burnMana, changeControl, checkControlGrants, checkDeath, cursed, destroyLand, destroyPermanent, discardCard, dlog, drawD, getBF, getPow, getTou, hurt, hurtCreature, hurtCreatures, hurtEveryone, isProtectedFromSource, isUntargetable, parted, recomputeTypeEffects, resolveDamageShieldChoice, spiteOf, tapPermanent, zMove } from './state.js';
import KEYWORDS from '../../data/keywords.js';
import { computeCharacteristics } from '../layers.js';
import { canPay } from './mana.js';
import { runScript } from './scripts.js';

/** Whom Avenger can hurt: a creature that killed another one this turn, or a player who controlled what did. */
export const hasKilled = (state, id) => Boolean(state.turnState.killers?.some(k => k.who === id || k.by === id));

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

export function melded(state, a, b) {
  const { controller: who } = a;
  const to = c => ({ ...(c.enchantedCreatureIid === b.iid && { enchantedCreatureIid: a.iid }), ...Object.fromEntries(["equipsIid", "hexesIid", "preyOf"].filter(k => c[k] === b.iid).map(k => [k, a.iid])) });
  const ns = everyone(state).reduce((s, c) => altered(s, c.iid, to), state);
  return recomputeTypeEffects({ ...ns, [who]: { ...ns[who], bf: ns[who].bf.filter(c => c.iid !== b.iid).map(c => (c.iid === a.iid ? meldedOf(getBF(ns, a.iid), getBF(ns, b.iid)) : c)) } });
}

// The color words Sleight of Mind could replace on this card.
export const colorWordsOf = card => Object.keys(COLOR_WORDS).filter(from => swapColorWord(card, from, from === "W" ? "U" : "W"));

// --- COLOR HACK ---------------------------------------------------------------
// It changes one word or symbol, in the places this engine reads. The new one goes straight into the field that
// holds the old one, as with Sleight of Mind. See docs/SYSTEMS.md S8.5.
export const HACKED_FIELDS = ["mod", "steps", "protection", "damageShieldColors", "targets", "activated", "activatedAbilities", "text", "keywords", "landwalkType", "landhome", "attackRequiresDefenderLand", "subtype", "produces", "nums", "pairs"];

export const WALK_TYPES = { PLAINSWALK: "Plains", ISLANDWALK: "Island", SWAMPWALK: "Swamp", MOUNTAINWALK: "Mountain", FORESTWALK: "Forest" };

export const isBasicType = word => word in LAND_TYPE_MANA;

// The field of an ability that holds its mana cost. One with an id may have it in `mana`.
// Craw Chameleon (`becomes`) says {1}, whatever pays for it.
export const costField = ab => (ab?.fromLord || ab?.fromAura || ab?.becomes ? null : ab?.id && /^[\dXWUBRGC]+$/.test(ab.mana ?? "") ? "mana" : typeof ab?.cost === "string" ? "cost" : null);

export const costParts = cost => cost.split(",").filter(part => /^[\dXWUBRGC]+$/.test(part));

/** The words and symbols that Color Hack can change on this card: { id, kind, from, label }. */
export function hackPlaces(card, change) {
  // Whim of Volrath: color words and basic land types, but no mana symbols.
  if (change === "word") return hackPlaces(card).filter(p => p.kind === "color" || p.kind === "land");
  // Negate and Numerical Hack: a sign or a number instead of a word.
  if (change) return numberPlaces(card, change);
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
export const hackChoices = place => (place.kind === "number" ? [place.to] : place.kind === "land" ? Object.keys(LAND_TYPE_MANA) : place.kind === "mana" ? [..."WUBRGC"] : [..."WUBRG"]).filter(x => x !== place.from);

/** The card with that one word or symbol changed. Null if it isn't there, or can't become that. `shown`: see changeNumber. */
export function hackWord(card, id, to, shown = card) {
  if (/^(sign|raise):/.test(id)) return changeNumber(card, id, shown);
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
export const withPrintedWords = (card, was) => ({ ...card, printedWords: { ...Object.fromEntries(HACKED_FIELDS.map(field => [field, was[field]])), ...was.printedWords } });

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

// What takes an ability away comes after everything that gives it.
export const without = keywords => ({ enterTs: Number.MAX_SAFE_INTEGER, layerDef: { layer: 6, removeKeywords: keywords } });

export const LANDWALKS = ["LANDWALK", "PLAINSWALK", "ISLANDWALK", "SWAMPWALK", "MOUNTAINWALK", "FORESTWALK"];

/** "Empty all mana pools." Nothing of it burns. */
export const emptyPools = state => ["p", "o"].reduce((s, w) => burnMana(s, w, { manaBurn: false }), state);

/** Great Flood: "creatures that don't have islandwalk, islandhome or flying" are destroyed. These have. */
export const floats = (c, state) => hasKw(c, KEYWORDS.FLYING.id, state) || hasKw(c, KEYWORDS.ISLANDWALK.id, state) || computeCharacteristics(c, state).landhomes.includes("Island");

/** Cremation: how much mana exiling this card makes. The same rule, for its toughness. */
export const fuelIn = card => (card.layerDef?.toughnessFn || card.variableSize ? 3 : card.toughness ?? 0);

/** "You may put a ... card from your hand onto the battlefield." */
export function askFromHand(state, who, source, fits) {
  const cards = state[who].hand.filter(fits);
  if (!cards.length) return dlog(state, `${source.name}: there is no such card in ${who}'s hand.`, "effect");
  return createPendingChoice(state, {
    kind: "putFromHand", controller: who, sourceCardId: source.iid, source,
    prompt: `${source.name}: you may choose a card to put onto the battlefield`, options: [...cards.map(c => ({ id: c.iid, label: c.name })), { id: "NONE", label: "None" }],
  });
}

/** Remove Enchantments. `who` cast it. */
export function removeEnchantments(state, who, card) {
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

export const WALK_OF = { Plains: "PLAINSWALK", Island: "ISLANDWALK", Swamp: "SWAMPWALK", Mountain: "MOUNTAINWALK", Forest: "FORESTWALK" };

/** The rest of what `card.effect` does to one creature, or nothing if it is gone. */
export const toCreature = (fits, what) => (ns, use) => (use.target && isCre(use.target) && fits(use.target, ns) ? what(ns, use) : fizzles(ns, use.card));

export const anyCreature = what => toCreature(() => true, what);

/** The tokens of The Hill, which are named Ant. */
export const isAnt = c => isCre(c) && c.name === "Ant";

export const countered = what => (ns, { card, caster, tgt, item }) => {
  const spell = findStackTarget(ns.stack, tgt, item.id);
  return spell && CAN_COUNTER[card.effect](spell, ns, caster) ? what(ns, spell, card, caster) : dlog(ns, `${card.name} fizzles -- no legal target on the stack.`, "effect");
};

export const counters = countered((ns, spell, card) => dlog(counterSpell(ns, spell), spell.card.uncounterable ? `${card.name} does nothing.` : `${card.name} counters ${spell.card.name}.`, "effect"));

export const inGraveyard = (state, iid) => { const who = ["p", "o"].find(w => state[w].gy.some(c => c.iid === iid)); return who ? { who, card: state[who].gy.find(c => c.iid === iid) } : null; };

/** Each gets the state and { card, caster, tgt, target, xVal, item }: `target` is the permanent that `tgt` names, if it is still there. */
export const MORE_EFFECTS = {
  // A card script: the spell or ability brings its own steps.
  script: (ns, { card, caster, item }) => runScript(ns, card, { card, caster, targets: item.targets, xVal: item.xVal, paid: item.additionalCostPaid?.card ?? item.sacrificedCard, shares: item.shares }),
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
    return hurt(after, caster, died + numberOn(card, 0, 3), card.name, { sourceIid: card.iid, sourceType: inferSourceType(card) });
  },
  fireAndBrimstone(ns, { card, caster, tgt }) {
    if (tgt !== ns.active || !ns.turnState.attackedThisCombat?.length) return fizzles(ns, card);
    const meta = { sourceIid: card.iid, sourceType: inferSourceType(card) };
    return hurt(hurt(ns, tgt, numberOn(card, 0, 4), card.name, meta), caster, numberOn(card, 1, 4), card.name, meta);
  },
  removeEnchantments: (ns, { card, caster }) => removeEnchantments(ns, caster, card),
  recallCards: (ns, { card, caster, xVal }) => askRecall(ns, { who: caster, source: card, stage: "discard", left: xVal }),

  counterInstant: counters,
  counterNoncreature: counters,
  counterAimedAtYours: counters,
  // Interdict: "That permanent's activated abilities can't be activated this turn. Draw a card."
  counterActivated: countered((ns, ability, card, caster) => drawD(altered(dlog({ ...ns, stack: ns.stack.filter(i => i.id !== ability.id) }, `${card.name} counters the ability of ${ability.card.name}.`, "effect"), ability.card.iid, () => ({ hushed: true })), caster)),
  // Volrath's Curse: "That creature's controller may sacrifice a permanent of their choice for that player to ignore this effect until end of turn."
  ignoreCurse(ns, { card, caster }) {
    const host = everyone(ns).find(c => c.enchantments?.some(e => e.iid === card.iid));
    return host ? altered(dlog(ns, `${caster} ignores ${card.name} on ${host.name} until end of turn.`, "effect"), host.iid, c => ({ ignoredCurses: [...(c.ignoredCurses ?? []), card.iid] })) : ns;
  },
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
  gainThreeLife: (ns, { card, caster }) => gainsLife(ns, caster, numberOn(card, 0, 3), card),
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
      prompt: `${card.name}: choose one of your creatures to follow it`, options: flock.map(c => ({ id: c.iid, label: c.name })),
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
  hardenAll: (ns, { card }) => dlog(buffAll(ns, isCre, pairOn(card, 0, 0, card.hardens)), `All creatures get ${pairText(pairOn(card, 0, 0, card.hardens))} until end of turn.`, "effect"),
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
    const mine = numberOn(card, 0, 11), theirs = numberOn(card, 1, 10);
    const after = dlog(ns, `${card.name}: ${caster} draws ${mine} cards, and ${foeOf(caster)} ${theirs}.`, "draw");
    return drawD(drawD(after, caster, mine), foeOf(caster), theirs);
  },
  // Natural Defenses: "Target creature gets +1/+X until end of turn, where X is its toughness."
  naturalDefenses: anyCreature((ns, { card, target }) => {
    const toughness = Math.max(0, getTou(target, ns));
    return dlog(buffed(ns, target.iid, { power: 1, toughness }), `${card.name}: ${target.name} gets +1/+${toughness} until end of turn.`, "effect");
  }),
  // Gybe's Psychic Crush and Grim Reaper, whose text keeps it from regenerating. See destroyPermanent.
  destroyCreature: anyCreature((ns, { card, target }) => destroyIfAble(ns, target, card)),
  rampageAttackers: (ns, { card }) => dlog(buffAll(ns, c => c.attacking, { ...pairOn(card, 0, 1, 0), keywords: [KEYWORDS.TRAMPLE.id] }),
    `${card.name}: attacking creatures get ${pairText(pairOn(card, 0, 1, 0))} and trample until end of turn.`, "effect"),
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
    return hurtCreature(untapped, host.iid, numberOn(card, 0, 1), card.name,{ sourceIid: card.iid, sourceType: inferSourceType(card), sourceCard: card });
  },
  lifegeyser: (ns, { card }) => ["p", "o"].reduce((s, w) => gainsLife(s, w, numberOn(card, 0, 100), card), ns),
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
  psychicRipple: (ns, { card, tgt }) => (["p", "o"].includes(tgt) ? burn(ns, card, tgt, numberOn(card, 0, 2) + ns[tgt].bf.filter(isEnch).length) : fizzles(ns, card)),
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
  pumpAllBlack: (ns, { card }) => dlog(buffAll(ns, c => isCre(c) && hasColor(c, "B"), pairOn(card, 0, 2, 2)), `All black creatures get ${pairText(pairOn(card, 0, 2, 2))} until end of turn.`, "effect"),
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
    return risen.reduce(s => gainsLife(drawD(s, foe), foe, numberOn(card, 0, 10), card), back);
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
    const [life, drops] = [numberOn(card, 1, 5), numberOn(card, 2, 3)];
    if (caster === "o") return target ? MORE_EFFECTS.preventDamageX(ns, { card, tgt, target, xVal: drops }) : gainsLife(ns, caster, life, card);
    return createPendingChoice(ns, {
      kind: 'modalChoice', sourceCardId: card.iid, controller: caster, card: { name: card.name, iid: card.iid, nums: card.nums }, tgt: caster, xVal: life, prompt: card.name,
      options: [{ id: 'gain', label: `Gain ${life} life`, effect: 'gainLifeXTarget' }, { id: 'prevent', label: `Prevent the next ${drops} damage, divided as you like`, effect: 'healingDrops' }],
    });
  },
  healingDrops: (ns, { card, caster }) => askLater(ns, 'healingDrop', { source: card, who: caster, left: numberOn(card, 2, 3) }),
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
    return hurtCreatures(bare, everyone(bare).filter(c => isCre(c) && hasKw(c, KEYWORDS.FLYING.id, bare)), numberOn(card, 0, 1), card);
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
  deathshriek: (ns, { card, caster }) => hurtCreatures({ ...ns, turnState: { ...ns.turnState, shrieks: [...(ns.turnState.shrieks ?? []), { card, who: caster }] } }, everyone(ns).filter(isCre), numberOn(card, 0, 2), card),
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
    // Under Some Enchanted Evening the same place also changes in the text that the card goes back to.
    const plain = undoubled(was);
    const hacked = was.evening ? changedInTheEvening(now, withPrintedWords(hackWord(plain, item.hack.place, item.hack.to, was) ?? plain, plain)) : withPrintedWords(now, was);
    const before = card.textChange === "word" && (was.wordsBefore ?? { ...Object.fromEntries(HACKED_FIELDS.map(field => [field, was[field]])), printedWords: was.printedWords });
    const done = target ? recomputeTypeEffects(rewritten(ns, before ? { ...hacked, wordsBefore: before } : hacked))
      : { ...ns, stack: ns.stack.map(i => (i.id === tgt ? { ...i, card: hacked } : i)) };
    return dlog(done, `${card.name} changes the text of ${was.name}.`, "effect");
  },
  // Some Enchanted Evening does its work for as long as it is out (eveningFalls).
  doubleText: ns => ns,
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
  overTheEdge: (ns, { card, tgt, item }) => (isLand(item.sacrificedCard) ? burn(ns, card, tgt, numberOn(card, 0, 2)) : dlog(ns, `${card.name}: ${item.sacrificedCard.name} wasn't a land card.`, "effect")),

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
      const burnt = burn(s, card, iid, numberOn(card, 1, 3));
      return getBF(burnt, iid)?.damage > damage ? tapPermanent(burnt, controller, iid) : burnt;
    }, after);
  },
  // It starts once this spell is in the graveyard. See QUESTIONS.subgame.
  subgame: (ns, { card, caster }) => ({ ...ns, waitingQuestions: [...(ns.waitingQuestions ?? []), { kind: 'subgame', args: { who: caster, name: card.name, first: card.youGoFirst && caster } }] }),
  command: (ns, { card, caster }) => askLater(ns, 'command', { source: card, who: caster }),
};

/**
 * Chaos Orb and Falling Star, flipped from a foot above the table at one permanent. Nine times in ten the card turns
 * over. Then it lands on what it was aimed at three times in four, and on each neighbor in the same row one time in four.
 */
export function flippedOnto(state, card, tgt) {
  const oneIn = n => pickRandom(Array.from({ length: n }, (_, i) => i)) === 0;
  const aim = getBF(state, tgt);
  if (oneIn(10)) return { state: dlog(state, `${card.name} doesn't turn over.`, "effect"), hit: [] };
  const rowOf = c => (isCre(c) ? "creatures" : isLand(c) ? "lands" : "others");
  const row = aim ? state[aim.controller].bf.filter(c => rowOf(c) === rowOf(aim) && !c.subtype?.includes("Aura")) : [];
  const at = row.indexOf(aim);
  const hit = [...(aim && !oneIn(4) ? [aim] : []), ...[row[at - 1], row[at + 1]].filter(c => aim && c && oneIn(4))];
  return { state: dlog(state, `${card.name} lands on ${hit.map(c => c.name).join(", ") || "nothing"}.`, "effect"), hit };
}

export const blockedByWall = (state, iid) => Boolean(state.turnState.fights?.some(f => f.attId === iid && getBF(state, f.blId) && isWall(getBF(state, f.blId))));

/** The same, but not before what is resolving right now is on the battlefield. */
export const onceThere = (state, kind, args) => ({ ...state, waitingQuestions: [...(state.waitingQuestions ?? []), { kind, args }] });

/** Has this player told this Lightning Rod to catch the damage from that source? */
export const hasRod = (state, iid, sourceIid, who) => Boolean(state.turnState.rods?.some(r => r.iid === iid && r.sourceIid === sourceIid && r.who === who));
