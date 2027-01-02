// src/engine/core/questions.js
// The questions that effects put to a player, and what each answer does.
// Part of DuelCore: see docs/DUELCORE_SPLIT_PLAN.md. Code outside src/engine imports from DuelCore.js.

import { COLOR_WORDS, COPIERS, flipFor, ENCHANTABLE, ONLY_WHEN_CAST, TRIBUTES, altered, applyPermanentCopy, askCleansing, askLater, askRecall, attackBan, auraOn, buffed, buildDuelState, burn, canBeTarget, changedForGood, createToken, creatureAuras, destroyIfAble, doubled, emptyVault, foeOf, foesOf, gainsLife, heldAway, hostsFor, inLine, infected, lentTo, mayBlockAll, newHostsFor, offered, outOfCombat, partnersFor, pickRandom, playedAnew, playedFrom, printedOf, reduceAction, regenerationFrom, sacrificePrintedIn, shuffle, summoned, swapsFor, whenBlocksAreFinal } from '../DuelCore.js';
import { LAND_TYPE_MANA, isBasicLand, landColors, makesNoMana } from './lands.js';
import { advPhase, drawForTurn, maxHandSize, offerSylvan } from './turn.js';
import { blocksOf, currentFights } from './combat.js';
import { auraCard, createPendingChoice, tawnosCoffinReturn } from './triggers.js';
import { addCounters, buildDamageShieldPool, canBlockDuel, changeControl, checkControlGrants, checkDeath, checkLegendRule, destroyAura, destroyPermanent, discardCard, dlog, drawD, getBF, getPow, getTou, hurt, hurtCreature, hurtCreatures, hurtEveryone, isProtectedFromSource, loseLife, ownAbility, performDraws, recomputeTypeEffects, revertControlGrant, settled, tapPermanent, withCounter, zMove } from './state.js';
import { MORE_EFFECTS } from './effects.js';
import { aimsOf, fits, givenUp, holdFaceDown, revealable, runScript } from './scripts.js';
import { ALL_CARDS } from '../../data/cards.js';
import { everyone, hasColor, hasKw, inferSourceType, isArt, isCre, isEnch, isInst, isLand, isLandOf, isOfType, isPerm, isSort, isWall } from './cardTypes.js';
import { numberOn } from './numbers.js';
import { applyCostTax, canPay, parseMana, payMana, xLimitsOf, xSymbols, xToPay } from './mana.js';
import { PHASE } from '../phases.js';
import KEYWORDS from '../../data/keywords.js';

export const creatureTypes = c => (c.subtypeEff ?? c.subtype ?? '').split(' ').sort().join(' ');
/** The creature types of all the cards of both players. Goblin is always there, so there is always one. */
const creatureTypesKnown = state => [...new Set(['Goblin', ...['p', 'o'].flatMap(w => ['bf', 'hand', 'lib', 'gy'].flatMap(zone => state[w][zone] ?? []))
  .filter(isCre).flatMap(c => (c.subtype ?? '').split(' ').filter(Boolean))])].sort();

// --- SHAHRAZAD: A GAME WITHIN THE GAME ----------------------------------------

/**
 * Starts a duel with the libraries as decks. The one that it interrupts waits in `outerGame`, and duelReducer goes on
 * with that once this one is over. Nothing that happens to a card in here lasts.
 */
export function startSubgame(state, { who, name = "Shahrazad", first: chosen }) {
  const { log, ...rest } = state;
  const outerGame = { ...rest, subgameOf: name };
  const fresh = buildDuelState([], null, state.ruleset, null, null, false);
  const seat = w => {
    const lib = shuffle(state[w].lib);
    return { ...fresh[w], life: state.ruleset.startingLife, hand: lib.slice(0, state.ruleset.startingHandSize), lib: lib.slice(state.ruleset.startingHandSize), mulliganDecided: true, binderIds: state[w].binderIds };
  };
  const first = chosen || pickRandom(["p", "o"]); // Sheherazad: "You go first."
  const ns = dlog({ ...fresh, p: seat("p"), o: seat("o"), active: first, oppArch: state.oppArch, layerClock: state.layerClock, log, outerGame, spellsThisTurn: state.spellsThisTurn },
    `${who} starts a subgame. ${first} goes first.`, "effect");
  const short = ["p", "o"].filter(w => state[w].lib.length < state.ruleset.startingHandSize);
  return short.length ? { ...ns, over: { winner: short.length > 1 ? null : foeOf(short[0]), reason: `${short.join(" and ")} drew from empty library` } } : ns;
}

// --- WORD OF COMMAND ----------------------------------------------------------

/** Lands of this player that pay for these mana symbols, "1" for any, as TAP_LAND actions. Null if there are too few. */
export function landsFor(state, who, symbols, used = []) {
  const [next, ...rest] = [...symbols].sort((a, b) => (a === "1") - (b === "1"));
  if (!next) return [];
  const free = state[who].bf.filter(c => isLand(c) && !c.tapped && !used.includes(c.iid) && !makesNoMana(c) && !(isCre(c) && c.summoningSick)).map(c => ({ iid: c.iid, colors: landColors(c, state) }))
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

/** Has creatures block these attackers from now on, by the blocker's iid. What triggers on a block triggers on these. */
export function blockAnew(state, blocks) {
  let ns = Object.keys(blocks).reduce(outOfCombat, state);
  for (const [blId, [attId, ...more]] of Object.entries(blocks)) {
    ns = altered({ ...ns, blockers: { ...ns.blockers, [blId]: attId }, ...(more.length && { alsoBlocks: { ...ns.alsoBlocks, [blId]: more } }) }, blId, () => ({ blocking: attId }));
  }
  return whenBlocksAreFinal(ns, currentFights(ns).filter(f => f.blId in blocks));
}

/** The Aura stops affecting what it is on. Its card stays where it is. */
export function letGo(state, host, iid) {
  const ns = altered(state, host.iid, c => ({ enchantments: c.enchantments.filter(e => e.iid !== iid), ...(c.activated?.fromAura === iid && { activated: undefined }) }));
  return getBF(ns, host.iid).controlGrant?.grantorIid === iid ? revertControlGrant(ns, host.iid) : ns;
}

export function moveAuraTo(state, iid, toIid) {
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

export const exchange = (state, a, b) => changeControl(changeControl(state, a.iid, b.controller), b.iid, a.controller);

/** Every name that `who`'s opponent has seen on `who`'s cards, and the basic lands. Nebuchadnezzar's player names one of these. */
export function knownNames(state, who) {
  const shown = state[who].hand.filter(c => isRevealed(c, state, who));
  const seen = [...state[who].bf.filter(c => !c.isToken && !c.owner), ...state[foeOf(who)].bf.filter(c => c.owner === who), ...state[who].gy, ...(state[who].exile ?? []).filter(c => !c.faceDown), ...shown];
  return [...new Set([...seen.map(c => c.name), "Plains", "Island", "Swamp", "Mountain", "Forest"])].sort();
}

/** Whether both players see this card in `who`'s hand: Revelation, and a Firestorm Phoenix that rose. */
export const isRevealed = (card, state, who) => Boolean(state[who].grounded?.includes(card.iid)) || everyone(state).some(c => c.reveals === "hands" && !c.abilitiesLost)
  // Telepathy: "Your opponents play with their hands revealed."
  || state[foeOf(who)].bf.some(c => c.reveals === "opponentHand" && !c.abilitiesLost);

export const eurekaFits = c => isPerm(c) && !c.subtype?.includes("Aura") && !ONLY_WHEN_CAST.has(c.effect);

/** The most that can be paid for a creature whose size is what was paid as it entered. */
export function mostToEnter(state, card, who) {
  if (card.effect === "fellForests") return state[who].bf.filter(c => isLandOf(c, "Forest") && !c.tapped).length;
  if (card.paysAnyLife) return Math.max(0, state[who].life); // Minion of the Wastes
  const foe = foeOf(who);
  return Math.min(state[who].life, [...state[foe].bf.filter(c => !c.isToken), ...state[foe].gy].filter(c => hasColor(c, "W")).length);
}

/** Asks for one of these cards. `none` is the label of the way out, if there is one. */
export const askWhich = (state, kind, who, source, prompt, cards, args = {}, none = null) => createPendingChoice(state, {
  kind, controller: who, sourceCardId: source.iid, source, prompt: `${source.name}: ${prompt}`, ...args,
  options: [...cards.map(c => ({ id: c.iid, label: c.name })), ...(none ? [{ id: "NONE", label: none }] : [])],
});

/** What a card that takes a card from a hand may take: Duress, Encroach. */
// A triggered ability on the stack: it takes the target that was chosen for it, or leaves the stack without one.
const aimStacked = (state, itemId, id) => ({ ...state, stack: state.stack.map(i => (i.id === itemId ? { ...i, targets: [id], aimed: true } : i)) });
const unstack = (state, itemId) => ({ ...state, stack: state.stack.filter(i => i.id !== itemId) });
const TAKEABLE = { creature: isCre, noncreatureNonland: c => !isCre(c) && !isLand(c),nonbasicLand: c => isLand(c) && !c.subtype?.startsWith("Basic") };

/** What "up to X targets" allows, for `upTo`. */
const UP_TO = {
  permanent: () => true, land: isLand, artifactOrEnchantment: c => isArt(c) || isEnch(c),
  nonblack: c => isCre(c) && !hasColor(c, "B"), any: isCre,
};

/** Oracle en-Vec: what `who` has to do on their next turn. See ordersNow. */
const ordered = (state, source, who, iids) => dlog({ ...state, orders: [...(state.orders ?? []), { who, iids, since: state.turn }] },
  `${source.name}: ${iids.length ? iids.map(iid => getBF(state, iid)?.name).join(", ") : "nobody"} will attack on ${who}'s next turn.`, "effect");

/** Asks whether `who` pays. The `price` on the option is what the player has to tap mana for first. See `paidFor`. */
export const askToPay = (state, kind, who, source, price, prompt, yes, no, args = {}) => createPendingChoice(state, {
  kind, controller: who, sourceCardId: source.iid, source, prompt: `${source.name}: ${prompt}`, ...args,
  options: [{ id: "PAY", label: yes, price }, { id: "NO", label: no }],
});

/** Takes the price from the mana pool. Null if the answer was no, or if the pool doesn't hold it. */
export function paidFor(state, { controller: who, options }, id) {
  const { price } = options.find(o => o.id === id);
  return price && canPay(state[who].mana, price) ? { ...state, [who]: { ...state[who], mana: payMana(state[who].mana, price) } } : null;
}

/** The questions of the second batch, by kind. Each gets the state and its args. The answer goes to SECOND_ANSWERS. */
export const QUESTIONS = {
  // Land Tax and Harrow: which basic land, one at a time. `left` is how many more may be taken, `taken`
  // how many were. `may`: they can stop before that.
  // `land`: Wood Elves look for a Forest, which doesn't have to be basic. `named`: Welkin Hawk looks for another one.
  // `creature`: Survival of the Fittest looks for any creature card.
  searchLand(ns, { source, who, to, left, may, tapped, land, named, creature, any, type, atMost, taken = 0 }) {
    const found = ns[who].lib.filter(c => (atMost === undefined || (c.cmc ?? 0) <= atMost) && (named? c.name === named : creature ? isCre(c) : type === 'Artifact' ? isArt(c) : type === 'Enchantment' ? isEnch(c) &&(!c.subtype?.includes('Aura') || hostsFor(ns, { ...c, controller: who }).length > 0) : type ? isOfType(c, type) : isLand(c) && (any || (land ? c.subtype?.split(" ").includes(land) : c.subtype?.startsWith("Basic")))));
    const what = named ?? (creature ? "creature card" : type ? `${type.toLowerCase()} card` : any ? "land card" : land ? `${land} card` : "basic land card");
    const args = { to, left, may, tapped, land, named, creature, any, type, atMost, taken };
    // Whoever finds nothing still gets to see that.
    if (!found.length && !taken && ns[who].lib.length && left) return askWhich(ns, 'searchLand', who, source, `no ${what} in your library`, [], args, "Done");
    if (!left || !found.length) {
      return dlog({ ...ns, [who]: { ...ns[who], lib: shuffle(ns[who].lib) } }, `${source.name}: ${who} takes ${taken} ${what}(s) and shuffles.`, "effect");
    }
    const prompt = `choose ${/^[aeiou]/i.test(what) ? "an" : "a"} ${what}${taken + left > 1 ? ` (${taken + 1} of ${taken + left})` : ""}`;
    return askWhich(ns, 'searchLand', who, source, prompt, found, args, may ? (taken ? "Done" : "None") : null);
  },
  halfdane(ns, { iid }) {
    const self = getBF(ns, iid);
    if (!self) return ns;
    const models = everyone(ns).filter(c => isCre(c) && c.iid !== iid && canBeTarget(c, self, ns));
    if (models.length) return askWhich(ns, 'halfdane', self.controller, self, "choose a creature to copy the power and toughness of", models);
    return self.eotBuffs?.some(b => b.halfdane) ? altered(ns, iid, c => ({ eotBuffs: c.eotBuffs.filter(b => !b.halfdane) })) : ns;
  },
  johan(ns, { iid }) {
    const self = getBF(ns, iid);
    return self && !self.tapped ? createPendingChoice(ns, {
      kind: 'johan', controller: self.controller, sourceCardId: iid, source: self, prompt: "Johan: you may keep him back, so that attacking doesn't tap your other creatures",
      options: [{ id: "YES", label: "Keep him back" }, { id: "NO", label: "No, he may attack" }],
    }) : ns;
  },
  spuzzem(ns, { iid }) {
    const self = getBF(ns, iid);
    const artifacts = self ? ns[foeOf(self.controller)].bf.filter(c => isArt(c) && canBeTarget(c, self, ns)) : [];
    return artifacts.length ? askWhich(ns, 'spuzzem', self.controller, self, "you may destroy an artifact instead of dealing damage", artifacts, {}, "Deal damage") : ns;
  },
  effigy(ns, { source, who, amount }) {
    const near = everyone(ns).filter(c => isCre(c) && canBeTarget(c, source, ns));
    return near.length ? askWhich(ns, 'effigy', who, source, `choose a creature to deal ${amount} damage to`, near, { amount }) : ns;
  },
  spit(ns, { iid }) {
    const self = getBF(ns, iid);
    return self ? askToPay(ns, 'spit', self.controller, self, "1G", "you may pay {1}{G}", "It gains first strike", "Its foes gain first strike") : ns;
  },
  puppet: (ns, { source }) => (ns[source.controller].gy.some(c => c.iid === source.iid)
    ? askToPay(ns, 'puppet', source.controller, source, "UUU", "you may pay {U}{U}{U}", "Take it back to your hand", "Leave it") : ns),
  reincarnate(ns, { source, who, owner }) {
    const bodies = ns[owner].gy.filter(isCre);
    return bodies.length ? askWhich(ns, 'reincarnate', who, source, "choose a creature to return", bodies, { owner }) : ns;
  },
  // Sayers' Influence: "Put one card on top of their library and the rest in their graveyard."
  sayers: (ns, { source, who, owner }) => (ns[owner].lib.length ? askWhich(ns, 'sayers', who, source, "choose a card to put on top of the library. The rest go to the graveyard", ns[owner].lib.slice(0, 5), { owner }) : ns),
  // -- The last cards of Spectral Chaos --
  reform(ns, { iid, as }) {
    const self = getBF(ns, iid);
    if (!self) return ns;
    const { controller: who } = self;
    const models = everyone(ns).filter(c => c.iid !== iid && COPIERS[as].legal(c) && canBeTarget(c, self, ns) && (as === 'mimic' || creatureTypes(c) !== creatureTypes(self)));
    if (models.length) return askWhich(ns, 'reform', who, self, "choose a permanent to become a copy of", models, { iid, as }, as === 'mimic' ? "Stay as it is" : null);
    return as === 'mimic' ? ns : dlog(zMove(ns, iid, who, who, "gy"), `${self.name} finds nothing else to become, and is sacrificed.`, "death");
  },
  polymorph(ns, { source, who, iid }) {
    const self = getBF(ns, iid);
    const fits = c => c.iid !== iid && printedOf(c) && (!c.subtype?.includes("Aura") || hostsFor(ns, { ...printedOf(c), iid, controller: self.controller }).some(h => h.iid !== iid));
    const models = self ? everyone(ns).filter(fits) : [];
    return models.length ? askWhich(ns, 'polymorph', who, source, `choose a permanent for ${self.name} to become a copy of`, models, { iid }) : ns;
  },
  stunt: (ns, { source, who, iid }) => (getBF(ns, iid) && ns[who].hand.some(isCre)
    ? askWhich(ns, 'stunt', who, source, `choose a creature card to take the place of ${getBF(ns, iid).name}`, ns[who].hand.filter(isCre), { iid }) : ns),
  enqueue(ns, { source, players: [who, ...next], order = [] }) {
    if (!who) return ns;
    const { hand } = ns[who];
    const rest = hand.filter(c => inLine(c) && !order.includes(c.iid));
    if (rest.length > 1) return askWhich(ns, 'enqueue', who, source, order.length ? "choose the next card" : "choose the first card", rest, { players: [who, ...next], order });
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
    return left ? askWhich(ns, 'oathPrice', who, source, `choose a permanent to sacrifice (${left} to go)`, pool, { left }) : ns;
  },
  // The turn ends for the seat that cast it, which the other player sits on now. So the next one belongs to whoever cast it.
  trade: (ns, { source }) => advPhase({ ...dlog(tradedPlaces({ ...ns, stack: [], attackers: [], blockers: {} }), `${source.name}: the players switch places, and the turn ends.`, "effect"), phase: PHASE.END }),
  // Copy Enchantment has become an Aura, or an enchantment that takes a creature.
  copyHost(ns, { iid }) {
    const copy = getBF(ns, iid);
    const hosts = copy ? hostsFor(ns, copy) : [];
    return hosts.length ? askWhich(ns, 'copyHost', copy.controller, copy, copy.subtype?.includes("Aura") ? "choose a permanent to enchant" : "choose a creature", hosts, { iid }) : ns;
  },
  // -- Red cards of Urza's block --
  // "Search your library for a card, put that card into your hand, discard a card at random, then shuffle."
  gamble: (ns, { source, who }) => (ns[who].lib.length ? askWhich(ns, 'gamble', who, source, "choose a card", ns[who].lib) : ns),
  putFromHand(ns, { source, who, subtype, creature, artifact, sneak }) {
    const cards = ns[who].hand.filter(c => (creature ? isCre(c) : artifact ? isArt(c) : isPerm(c)) &&(!subtype || (c.subtype ?? '').includes(subtype)));
    return cards.length ? askWhich(ns, 'putFromHand', who, source, "you may choose a card to put onto the battlefield", cards, { sneak }, "None") : ns;
  },
  weld(ns, { source, who, target }) {
    const old = getBF(ns, target);
    const cards = old && isArt(old) ? ns[old.controller].gy.filter(isArt) : [];
    return cards.length ? askWhich(ns, 'weld', who, source, `choose the artifact card to swap for ${old.name}`, cards, { target }) : ns;
  },
  incendiary(ns, { source, who, amount }) {
    if (amount < 1) return ns;
    const players = [foeOf(who), who].map(w => ({ iid: w, name: w === 'p' ? 'Player' : 'Opponent' }));
    return askWhich(ns, 'incendiary', who, source, `choose where ${amount} damage goes`, [...players, ...everyone(ns).filter(isCre)], { amount });
  },
  loseLand(ns, { source, who, left }) {
    const own = ns[who].bf.filter(isLand);
    if (left < 1 || !own.length) return ns;
    if (own.length > left) return askWhich(ns, 'loseLand', who, source, `choose a land to sacrifice${left > 1 ? ` (${left} to go)` : ""}`, own, { left });
    return own.reduce((s, c) => (getBF(s, c.iid) ? dlog(zMove(s, c.iid, who, c.owner ?? who, "gy"), `${who} sacrifices ${c.name}.`, "effect") : s), ns);
  },
  // Each player's lands first, and then the damage.
  wildfire(ns, { source, players: [who, ...rest], left }) {
    if (!who) return hurtCreatures(ns, everyone(ns).filter(isCre), 4, source);
    const own = ns[who].bf.filter(isLand);
    if (left > 0 && own.length > left) return askWhich(ns, 'wildfire', who, source, `choose a land to sacrifice (${left} to go)`, own, { players: [who, ...rest], left });
    const gone = left > 0 ? own.reduce((s, c) => (getBF(s, c.iid) ? zMove(s, c.iid, who, c.owner ?? who, "gy") : s), ns) : ns;
    return askLater(gone, 'wildfire', { source, players: rest, left: 4 });
  },
  // -- Black cards of Urza's block --
  plagueType: (ns, { source, who }) => createPendingChoice(ns, {
    kind: 'plagueType', controller: who, sourceCardId: source.iid, source, prompt: `${source.name}: choose a creature type`,
    options: creatureTypesKnown(ns).map(type => ({ id: type, label: type })),
  }),
  // "Each player puts a creature card from their graveyard onto the battlefield."
  exhume(ns, { source, players: [who, ...rest] }) {
    if (!who) return ns;
    const dead = ns[who].gy.filter(isCre);
    return dead.length ? askWhich(ns, 'exhume', who, source, "choose a creature card to return to the battlefield", dead, { rest }) : askLater(ns, 'exhume', { source, players: rest });
  },
  illGotten(ns, { source, players: [who, ...rest], left }) {
    if (!who) return ns;
    const cards = ns[who].gy.filter(c => c.iid !== source.iid);
    return left > 0 && cards.length ? askWhich(ns, 'illGotten', who, source, `choose a card to return to your hand (${left} left)`, cards, { players: [who, ...rest], left }, "Done")
      : askLater(ns, 'illGotten', { source, players: rest, left: 3 });
  },
  // Body Snatcher: "exile it unless you discard a creature card."
  snatch(ns, { source, who }) {
    const self = getBF(ns, source.iid);
    if (!self) return ns;
    const cards = ns[who].hand.filter(isCre);
    if (!cards.length) return dlog(zMove(ns, self.iid, who, self.owner ?? who, "exile"), `${source.name} is exiled.`, "effect");
    return askWhich(ns, 'snatch', who, source, "choose a creature card to discard", cards, {}, `Exile ${source.name}`);
  },
  beetles(ns, { source, who, from, left }) {
    const cards = ns[from].gy;
    return left > 0 && cards.length ? askWhich(ns, 'beetles', who, source, "choose a card to exile", cards, { from, left }, "Done") : ns;
  },
  contaminationToll(ns, { source, who }) {
    const self = getBF(ns, source.iid);
    if (!self) return ns;
    const own = ns[who].bf.filter(isCre);
    if (!own.length) return dlog(zMove(ns, self.iid, who, self.owner ?? who, "gy"), `${source.name} is sacrificed.`, "effect");
    return askWhich(ns, 'contaminationToll', who, source, "choose a creature to sacrifice", own, {}, `Sacrifice ${source.name}`);
  },
  forfeit(ns, { source, who, left }) {
    const own = ns[who].bf;
    return left > 0 && own.length ? askWhich(ns, 'forfeit', who, source, `choose a permanent to sacrifice (${left} to go)`, own, { left }) : ns;
  },
  // "Sacrifice a creature. If you do, return the chosen cards to the battlefield tapped."
  victimize(ns, { source, who, iids }) {
    const own = ns[who].bf.filter(isCre);
    return own.length ? askWhich(ns, 'victimize', who, source, "choose a creature to sacrifice", own, { iids }) : ns;
  },
  taint(ns, { source, who }) {
    const own = ns[who].bf.filter(c => isCre(c) || isLand(c));
    return own.length ? askWhich(ns, 'taint', who, source, "choose a creature or land to sacrifice", own) : ns;
  },
  // -- Blue cards of Urza's block --
  dressSelf(ns, { source, who, from }) {
    const self = getBF(ns, source.iid);
    const cards = from === 'hand' ? ns[who].hand : [...ns.p.gy, ...ns.o.gy];
    const auras = self ? cards.filter(c => c.subtype?.includes('Aura') && hostsFor(ns, { ...c, controller: who }).some(h => h.iid === self.iid)) : [];
    return auras.length ? askWhich(ns, 'dressSelf', who, source, "you may choose an Aura to put on it", auras, {}, "None") : ns;
  },
  // "Each player returns a creature they control to its owner's hand."
  curfew(ns, { source, players: [who, ...rest] }) {
    if (!who) return ns;
    const own = ns[who].bf.filter(isCre);
    return own.length ? askWhich(ns, 'curfew', who, source, "choose a creature to return", own, { rest }) : askLater(ns, 'curfew', { source, players: rest });
  },
  // Gilded Drake: "exchange control of this creature and up to one target creature an opponent controls. If you don't or
  // can't make an exchange, sacrifice this creature." SIMPLIFICATION: the creature is chosen as the ability resolves.
  drake(ns, { source, who }) {
    const self = getBF(ns, source.iid);
    if (!self) return ns;
    const theirs = ns[foeOf(who)].bf.filter(c => isCre(c) && canBeTarget(c, self, ns));
    if (!theirs.length) return dlog(zMove(ns, self.iid, who, self.owner ?? who, "gy"), `${source.name} is sacrificed.`, "effect");
    return askWhich(ns, 'drake', who, source, "choose a creature to exchange it for", theirs, {}, "Sacrifice it");
  },
  showAndTell(ns, { source, players: [who, ...rest] }) {
    if (!who) return ns;
    const cards = ns[who].hand.filter(c => isPerm(c) && (!c.subtype?.includes("Aura") || hostsFor(ns, { ...c, controller: who }).length));
    return cards.length ? askWhich(ns, 'showAndTell', who, source, "you may choose a card to put onto the battlefield", cards, { rest }, "None") : askLater(ns, 'showAndTell', { source, players: rest });
  },
  peekHand: (ns, { source, who }) => (ns[foeOf(who)].hand.length
    ? askWhich(dlog(ns, `${source.name}: ${who} looks at ${foeOf(who)}'s hand.`, "effect"), 'look', who, source, "your opponent's hand", ns[foeOf(who)].hand) : ns),
  turnabout: (ns, { source, who, target }) => createPendingChoice(ns, {
    kind: 'turnabout', controller: who, sourceCardId: source.iid, source, target, prompt: `${source.name}: tap or untap the ${target === who ? "permanents you control" : "permanents your opponent controls"}`,
    options: [['tap', 'Tap'], ['untap', 'Untap']].flatMap(([id, verb]) => ['artifacts', 'creatures', 'lands'].map(kind => ({ id: `${id}:${kind}`, label: `${verb} all ${kind}` }))),
  }),
  // "Destroy all lands or all creatures." Chosen as it resolves.
  catastrophe: (ns, { source, who }) => createPendingChoice(ns, {
    kind: 'catastrophe', controller: who, sourceCardId: source.iid, source, prompt: `${source.name}: destroy all lands or all creatures`,
    options: [{ id: 'creatures', label: 'All creatures' }, { id: 'lands', label: 'All lands' }],
  }),
  // Illusion: "Cumulative upkeep - pay {1} or 1 life." In any mix, for each age counter.
  toll(ns, { source, iid }) {
    const host = getBF(ns, iid);
    const n = host?.counters?.AGE ?? 0;
    if (!n) return ns;
    const each = numberOn(source, 0, 1); // The life that stands in for {1}.
    const ways = Array.from({ length: n + 1 }, (_, life) => ({ life, mana: n - life })).filter(({ life }) => life * each <= ns[host.controller].life);
    return createPendingChoice(ns, {
      kind: 'toll', controller: host.controller, sourceCardId: iid, source, iid, amount: n, prompt: `${source.name}: pay to keep ${host.name}, or sacrifice it`,
      options: [...ways.map(({ life, mana }) => ({ id: String(life), label: `Pay ${[mana && `{${mana}}`, life && `${life * each} life`].filter(Boolean).join(" and ")}`, ...(mana && { price: String(mana) }) })), { id: "NO", label: "Sacrifice it" }],
    });
  },
  // Imprison of Spectral Chaos: "sacrifice Imprison unless any player pays {2}." Its controller is asked first.
  ransom(ns, { iid, who }) {
    const jail = getBF(ns, iid);
    return jail ? askToPay(ns, 'ransom', who, jail, "2", `you may pay {2} to keep ${jail.name}`, "Pay {2}", "Don't pay", { iid }) : ns;
  },
  shift: (ns, { source, who, left }) => createPendingChoice(ns, {
    kind: 'shift', controller: who, sourceCardId: source.iid, source, left, prompt: `${source.name}: choose a type of mana (${left} to go)`,
    options: [...Object.entries(COLOR_WORDS), ["C", "colorless"]].map(([id, label]) => ({ id, label })),
  }),
  healingDrop: (ns, { source, who, left }) => createPendingChoice(ns, {
    kind: 'healingDrop', controller: who, sourceCardId: source.iid, source, left, prompt: `${source.name}: choose a target. The next 1 damage to it is prevented (${left} to go)`,
    options: [{ id: who, label: "You" }, { id: foeOf(who), label: "Opponent" }, ...everyone(ns).filter(c => isCre(c) && canBeTarget(c, source, ns, true)).map(c => ({ id: c.iid, label: c.name }))],
  }),
  wardColor: (ns, { source, who, iid }) => (auraOn(ns, iid) ? createPendingChoice(ns, {
    kind: 'wardColor', controller: who, sourceCardId: iid, source, iid, prompt: `${source.name}: choose a color to have protection from`,
    options: Object.entries(COLOR_WORDS).map(([id, label]) => ({ id, label })),
  }) : ns),
  // Knight of Dawn: "gains protection from the color of your choice until end of turn."
  protectColor: (ns, { source, who, iid }) => (getBF(ns, iid) ? createPendingChoice(ns, {
    kind: 'protectColor', controller: who, sourceCardId: source.iid, source, iid, prompt: `${source.name}: choose a color to have protection from`,
    options: Object.entries(COLOR_WORDS).map(([id, label]) => ({ id, label })),
  }) : ns),
  // Pursuit of Knowledge: "If you would draw a card, you may put a study counter on this enchantment instead."
  study: (ns, { who, iid, left, followUps, chained }) => (getBF(ns, iid) ? createPendingChoice(ns, {
    kind: 'study', controller: who, sourceCardId: iid, source: getBF(ns, iid), iid, left, followUps, chained, prompt: `${getBF(ns, iid).name}: you may put a study counter on it instead of drawing a card`,
    options: [{ id: "STUDY", label: "Put a study counter on it" }, { id: "DRAW", label: "Draw a card" }],
  }) : performDraws(ns, who, left, followUps, chained)),
  // Abundance: the choice is made before each draw.
  abundance: (ns, { who, left, followUps, chained, studied }) => {
    const source = ns[who].bf.find(c => c.drawsByKind && !c.abilitiesLost);
    return source ? createPendingChoice(ns, {
      kind: 'abundance', controller: who, sourceCardId: source.iid, source, left, followUps, chained, studied, prompt: `${source.name}: draw a card, or reveal until you find a land or a nonland card`,
      options: [{ id: "DRAW", label: "Draw a card" }, { id: "LAND", label: "A land card" }, { id: "NONLAND", label: "A nonland card" }],
    }) : performDraws(ns, who, left, followUps, chained, studied, true);
  },
  // Scrying Glass: "Choose a number greater than 0 and a color."
  glassNumber: (ns, { source, who }) => createPendingChoice(ns, {
    kind: 'glassNumber', controller: who, sourceCardId: source.iid, source, prompt: `${source.name}: choose a number of cards`,
    options: Array.from({ length: Math.max(3, ns[foeOf(who)].hand.length) }, (_, n) => ({ id: String(n + 1), label: String(n + 1) })),
  }),
  // Oracle en-Vec: "Target opponent chooses any number of creatures they control."
  orders(ns, { source, who, iids = [] }) {
    const own = ns[who].bf.filter(c => isCre(c) && !iids.includes(c.iid));
    return own.length ? askWhich(ns, 'orders', who, source, "choose the creatures that attack on your next turn. The others can't", own, { iids }, iids.length ? "Done" : "None") : ordered(ns, source, who, iids);
  },
  // Cataclysm and Limited Resources: one of each of these kinds to keep. All of them leave together at the end.
  keepOnly(ns, { source, players, kinds, among, step = 0, kept = [] }) {
    const [who, ...later] = players;
    if (!who) {
      const lost = everyone(ns).filter(c => (among === 'land' ? isLand(c) : true) && !kept.includes(c.iid));
      const noted = { ...ns, turnState: { ...ns.turnState, sacrificedIids: [...(ns.turnState.sacrificedIids || []), ...lost.map(c => c.iid)] } };
      return lost.reduce((s, c) => (getBF(s, c.iid) ? zMove(s, c.iid, c.controller, c.owner ?? c.controller, "gy") : s), dlog(noted, `${source.name}: ${lost.length} permanent(s) are sacrificed.`, "effect"));
    }
    if (step >= kinds.length) return QUESTIONS.keepOnly(ns, { source, players: later, kinds, among, kept });
    const is = { artifact: isArt, creature: isCre, enchantment: isEnch, land: isLand }[kinds[step]];
    const able = ns[who].bf.filter(c => is(c) && !kept.includes(c.iid));
    const left = kinds.slice(step).filter(k => k === kinds[step]).length;
    // No choice if there are no more of them than may stay.
    if (able.length <= left) return QUESTIONS.keepOnly(ns, { source, players, kinds, among, step: step + left, kept: [...kept, ...able.map(c => c.iid)] });
    return askWhich(ns, 'keepOnly', who, source, `choose ${/^[ae]/.test(kinds[step]) ? "an" : "a"} ${kinds[step]} to keep${left > 1 ? ` (${left} left)` : ""}`, able, { players, kinds, among, step, kept });
  },
  // Samite Blessing, Penance, Kor Chant: "a source of your choice". What is on the stack counts as well.
  guardSource(ns, { source, who, guard }) {
    const pool = buildDamageShieldPool(ns, { damageShieldColors: guard.colors });
    return pool.length ? askWhich(ns, 'guardSource', who, source, guard.to ? "choose a source to redirect the damage of" : "choose a source to prevent the damage of", pool, { guard }) : dlog(ns, `${source.name}: there is no source to choose.`, "effect");
  },
  // Sanctuary: "you may attach Sanctuary to any target creature."
  moveSanctuary(ns, { iid }) {
    const aura = getBF(ns, iid);
    const hosts = aura ? newHostsFor(ns, iid).filter(c => canBeTarget(c, aura, ns)) : [];
    return hosts.length ? askWhich(ns, 'moveSanctuary', aura.controller, aura, "you may choose a creature to move it to", hosts, { iid }, "Stay") : ns;
  },
  dreamCoat: (ns, { source, who, iid, colors }) => createPendingChoice(ns, {
    kind: 'dreamCoat', controller: who, sourceCardId: source.iid, source, iid, colors, prompt: colors ? `${source.name}: you may choose another color` : `${source.name}: choose a color`,
    options: [...Object.entries(COLOR_WORDS).filter(([c]) => !colors.includes(c)).map(([id, label]) => ({ id, label })), ...(colors ? [{ id: "DONE", label: "Done" }] : [])],
  }),

  sylvan: (ns, { who, before, left }) => offerSylvan(ns, who, before, left),
  chains(ns, { who, left, followUps, chained }) {
    const source = everyone(ns).find(c => c.id === "chains_of_mephistopheles");
    if (!source || !ns[who].hand.length) return performDraws(ns, who, left, followUps, chained);
    return askWhich(ns, 'chains', who, source, "choose a card to discard before you draw", ns[who].hand, { left, followUps, chained });
  },
  martyr(ns, { source, who, iids }) {
    const own = ns[who].bf.filter(c => isCre(c) && !iids.includes(c.iid));
    const others = ns[foeOf(who)].bf.filter(c => isCre(c) && !iids.includes(c.iid));
    if (!own.length && !others.length) return ns;
    const choice = askWhich(ns, 'martyr', who, source, "choose a creature to take the damage for this turn", [...own, ...others], { iids }, "Done");
    if (own.length < 2) return choice;
    return { ...choice, pendingChoice: { ...choice.pendingChoice, options: [{ id: "ALL", label: "All of yours" }, ...choice.pendingChoice.options] } };
  },
  moveAura(ns, { source, who, iid }) {
    const hosts = newHostsFor(ns, iid);
    return hosts.length ? askWhich(ns, 'moveAura', who, source, `choose what to attach ${getBF(ns, iid)?.name ?? "the Aura"} to`, hosts, { iid }) : ns;
  },
  // Rounds go on until nobody puts a card onto the battlefield in one.
  eureka(ns, { source, first, who, put }) {
    const cards = ns[who].hand.filter(eurekaFits);
    if (cards.length) return askWhich(ns, 'eureka', who, source, "you may choose a card to put onto the battlefield", cards, { first, put }, "None");
    return nextInEureka(ns, { source, first, who, put });
  },
  newBlock(ns, { source, who, blId }) {
    const prey = getBF(ns, blId) ? ns.attackers.filter(id => mayBlockAll(ns, blId, [id])).map(id => getBF(ns, id)) : [];
    return prey.length ? askWhich(ns, 'newBlock', who, source, `choose an attacker for ${getBF(ns, blId).name} to block`, prey, { blId }, "None") : ns;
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
      if (tied.length > 1) return askWhich(ns, 'juxtapose', w, source, "choose one to exchange", tied, { who, step, picks: chosen });
      chosen[w] = tied[0].iid;
    }
    const [mine, theirs] = [getBF(ns, chosen[who]), getBF(ns, chosen[foeOf(who)])];
    const after = mine && theirs ? dlog(recomputeTypeEffects(exchange(ns, mine, theirs)), `${source.name}: ${mine.name} and ${theirs.name} change sides.`, "effect") : ns;
    return QUESTIONS.juxtapose(after, { source, who, step: step + 1 });
  },
  metamorphosis: (ns, { source, who, amount }) => createPendingChoice(ns, {
    kind: 'metamorphosis', controller: who, sourceCardId: source.iid, source, amount, prompt: `${source.name}: choose a color for the ${amount} mana`,
    options: Object.entries(COLOR_WORDS).map(([id, label]) => ({ id, label })),
  }),
  stitch: (ns, { source, who, left }) => createPendingChoice(ns, {
    kind: 'stitch', controller: who, sourceCardId: source.iid, source, left, prompt: `${source.name}: choose a counter (${left} to go)`,
    options: [{ id: "P2P0", label: "+2/+0" }, { id: "P1P1", label: "+1/+1" }, { id: "P0P2", label: "+0/+2" }],
  }),
  payToEnter(ns, { source, who }) {
    const most = mostToEnter(ns, source, who);
    if (!most) return dlog(ns, `${source.name}: there is nothing to pay with.`, "effect");
    return createPendingChoice(ns, {
      kind: 'payToEnter', controller: who, sourceCardId: source.iid, source,
      prompt: source.effect === "fellForests" ? `${source.name}: choose how many Forests to sacrifice` : `${source.name}: choose how much life to pay`,
      options: Array.from({ length: most + 1 }, (_, n) => ({ id: String(n), label: source.effect === "fellForests" ? `Sacrifice ${n} Forest${n === 1 ? "" : "s"}` : `Pay ${n} life` })),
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
    ? askToPay(ns, 'holdUp', foeOf(who), source, "2", `you may pay {2} to keep ${getBF(ns, iid).name}`, "Pay {2}", "Let them take it", { who, iid }) : ns),
  gauntlets(ns, { source, who, iid }) {
    const own = getBF(ns, iid) ? swapsFor(ns, getBF(ns, iid), who).filter(c => canBeTarget(c, source, ns)) : [];
    return own.length ? askWhich(ns, 'gauntlets', who, source, `choose what to give for ${getBF(ns, iid).name}`, own, { iid }) : ns;
  },
  wand: (ns, { source, who, iid, price }) => createPendingChoice(ns, {
    kind: 'wand', controller: who, sourceCardId: source.iid, source, iid, amount: price, prompt: `${source.name}: ${ns[who].hand.find(c => c.iid === iid)?.name}`,
    options: [{ id: "LIFE", label: `Pay ${price} life` }, { id: "DISCARD", label: "Discard it" }],
  }),
  swapBlockers(ns, { source, who, iid }) {
    const partners = getBF(ns, iid) ? partnersFor(ns, getBF(ns, iid)) : [];
    return partners.length ? askWhich(ns, 'swapBlockers', who, source, `choose a blocker to trade ${getBF(ns, iid).name} for`, partners, { iid }) : ns;
  },
  // Floating Skull. Without a use for it, the mana could burn.
  skull: (ns, { source, who, amount }) => createPendingChoice(ns, {
    kind: 'skull', controller: who, sourceCardId: source.iid, source, amount, prompt: `${source.name}: you may add ${amount} blue mana`,
    options: [{ id: "YES", label: `Add ${amount} blue mana` }, { id: "NO", label: "No" }],
  }),
  prometheus(ns, { source, who, owner }) {
    const [top] = ns[owner].lib;
    return top ? createPendingChoice(ns, {
      kind: 'prometheus', controller: who, sourceCardId: source.iid, source, owner, prompt: `${source.name}: ${top.name} is on top of the library. Choose where it goes`,
      options: [{ id: "KEEP", label: "Back on top" }, { id: "BURY", label: "Into the graveyard" }],
    }) : ns;
  },
  // Lesser Black Demon, and Lesser Red Demon with a land.
  demonToll(ns, { source, who, land = false }) {
    const prey = ns[who].bf.filter(land ? isLand : isCre);
    return prey.length ? askWhich(ns, 'demonToll', who, source, `you may choose a ${land ? "land" : "creature"} to sacrifice`, prey, {}, "Take 5 damage") : SECOND_ANSWERS.demonToll(ns, { controller: who, source }, "NONE");
  },
  whiteDoom(ns, { source, who }) {
    const all = ns[who].bf.filter(c => !c.isToken);
    return all.length && !ns.over && ns[who].life > 0 ? askWhich(ns, 'whiteDoom', who, source, "you may sacrifice a permanent for 1 life", all, {}, "Done") : ns;
  },
  subgame: startSubgame,
  command(ns, { source, who }) {
    const foe = foeOf(who);
    if (!ns[foe].hand.length) return dlog(ns, `${source.name}: there is no card to play.`, "effect");
    const choice = askWhich(ns, 'command', who, source, "choose a card for your opponent to play", ns[foe].hand);
    return { ...choice, pendingChoice: { ...choice.pendingChoice, options: choice.pendingChoice.options.map((o, i) => (playCommanded(ns, foe, ns[foe].hand[i]) ? o : { ...o, label: `${o.label} (can't be played)`, unable: true })) } };
  },
  giveUpLand(ns, { source, who }) {
    const lands = ns[who].bf.filter(isLand);
    return lands.length ? askWhich(ns, 'giveUpLand', who, source, "choose a land to sacrifice", lands) : ns;
  },
  // Diabolic Edict: "Target player sacrifices a creature of their choice."
  edict(ns, { source, who, left }) {
    const own = ns[who].bf.filter(isCre);
    if (left < 1 || !own.length) return ns;
    if (own.length > left) return askWhich(ns, 'edict', who, source, "choose a creature to sacrifice", own, { left });
    return own.reduce((s, c) => (getBF(s, c.iid) ? dlog(zMove(s, c.iid, who, who, "gy"), `${source.name}: ${who} sacrifices ${c.name}.`, "effect") : s), ns);
  },
  // Mogg Assassin: the other target, and then the flip.
  assassinate(ns, { source, who, first }) {
    const able = everyone(ns).filter(c => isCre(c) && canBeTarget(c, source, ns));
    return able.length ? askWhich(ns, 'assassinate', who, source, `choose the creature that is destroyed if the flip is lost${getBF(ns, first) ? `, instead of ${getBF(ns, first).name}` : ""}`, able, { first }) : ns;
  },
  // Rathi Dragon: two Mountains.
  sacrificeUnless(ns, { source, who, land, left, picks = [] }) {
    const lands = ns[who].bf.filter(c => isLandOf(c, land) && !picks.includes(c.iid));
    return lands.length < left ? SECOND_ANSWERS.sacrificeUnless(ns, { controller: who, source }, "NONE")
      : askWhich(ns, 'sacrificeUnless', who, source, `you may choose a ${land} to sacrifice${left > 1 ? ` (${left} to go)` : ""}`, lands, { land, left, picks }, `Sacrifice ${source.name}`);
  },
  // The target of a trigger with a script. With an itemId it is on the stack and takes its target there. Without
  // triggersOnStack, or with a price to pay first, the target is chosen as it resolves.
  aimTrigger(ns, { source, who, script, event, itemId }) {
    const able = aimsOf(ns, script.aim, source, who).filter(c => c.iid !== script.not);
    if (!able.length) return dlog(itemId ? unstack(ns, itemId) : ns, `${source.name}: there is no target.`, "effect");
    if (able.length === 1 && !script.may) {
      return itemId ? aimStacked(ns, itemId, able[0].iid) : runScript(ns, script, { card: source, caster: who, targets: [able[0].iid], event });
    }
    return askWhich(ns, 'aimTrigger', who, source, script.ask ?? "choose a target", able, { script, event, itemId }, script.may ? "None" : null);
  },
  // Coercion: "You choose a card from it." Abandon Hope: X cards.
  takeCard: (ns, { source, who, from, left = 1, only, upTo }) => {
    const cards = ns[from].hand.filter(c => !only || TAKEABLE[only](c));
    if (left <= 0 || !ns[from].hand.length) return ns;
    // Duress and Encroach show the hand even if nothing in it can be taken.
    const seen = only ? dlog(ns, `${source.name} shows ${from}'s hand: ${ns[from].hand.map(c => c.name).join(", ")}.`, "effect") : ns;
    return cards.length ? askWhich(seen, 'takeCard', who, source, `choose a card to discard${left > 1 ? ` (${Math.min(left, cards.length)} to go)` : ""}`, cards, { from, left, only, upTo }, upTo ? "Done" : undefined) : seen;
  },
  // The artifacts and lands of Urza's block.
  gix: (ns, { source, who }) => (ns[who].bf.length ? askWhich(ns, 'gix', who, source, "choose a permanent to sacrifice", ns[who].bf, {}, "None") : ns),
  undamp: (ns, { source, who }) => (ns[who].bf.length ? askWhich(ns, 'undamp', who, source, "choose a permanent to sacrifice", ns[who].bf, {}, "None") : ns),
  anyLife: (ns, { source, who }) => createPendingChoice(ns, { kind: 'anyLife', controller: who, sourceCardId: source.iid, source,
    prompt: `${source.name}: choose how much life to pay`, options: Array.from({ length: Math.max(1, ns[who].life) }, (_, n) => ({ id: String(n), label: String(n) })) }),
  scythe: (ns, { source, who, tied }) => askWhich(ns, 'scythe', who, source, "choose the creature that takes 2 damage", everyone(ns).filter(c => tied.includes(c.iid))),
  aperture(ns, { source, who, iid }) {
    const top = ns[who].lib.find(c => c.iid === iid);
    return top ? createPendingChoice(ns, { kind: 'aperture', controller: who, sourceCardId: source.iid, source, iid, prompt: `${source.name}: you may play ${top.name} without paying its mana cost`,
      options: [{ id: "PLAY", label: `Play ${top.name}` }, { id: "NO", label: "No" }] }) : ns;
  },
  feedCard(ns, { source, who }) {
    const go = getBF(ns, source.iid);
    if (!go) return ns;
    return ns[who].hand.length ? askWhich(ns, 'feedCard', who, source, `you may discard a card. If you don't, you sacrifice ${source.name}`, ns[who].hand, {}, `Sacrifice ${source.name}`)
      : dlog(zMove(ns, go.iid, go.controller, go.owner ?? go.controller, "gy"), `${who} sacrifices ${go.name}.`, "effect");
  },
  smoke: (ns, { source, who, left }) => (left > 0 && ns[who].bf.length
    ? askWhich(ns, 'smoke', who, source, `choose a permanent to sacrifice${left > 1 ? ` (${left} to go)` : ""}`, ns[who].bf, { left }) : ns),
  umbilicus: (ns, { source, who }) => (ns[who].bf.length ? askWhich(ns, 'umbilicus', who, source, "choose a permanent to return to hand, or pay 2 life", ns[who].bf, {}, ns[who].life >= 2 ? "Pay 2 life" : null) : ns),
  // The green cards of Urza's block.
  wurm(ns, { source, who, owner, next }) {
    const lands = ns[who].bf.filter(c => isLand(c));
    if (!lands.length) return next ? askLater(ns, 'wurm', { source, who: foeOf(who), owner, next: false }) : ns;
    return askWhich(ns, 'wurm', who, source, `you may sacrifice a land to put ${source.name} on top of its owner's library`, lands, { owner, next }, "No");
  },
  carpet: (ns, { source, who, amount }) => createPendingChoice(ns, { kind: 'carpet', controller: who, sourceCardId: source.iid, source, amount,
    prompt: `${source.name}: choose a color to add ${amount} mana, or nothing`,
    options: [...['W', 'U', 'B', 'R', 'G'].map(id => ({ id, label: COLOR_WORDS[id] })), { id: "NONE", label: "Nothing" }] }),
  mayDraw: (ns, { source, who }) => createPendingChoice(ns, { kind: 'mayDraw', controller: who, sourceCardId: source.iid, source,
    prompt: `${source.name}: you may draw a card`, options: [{ id: "yes", label: "Draw a card" }, { id: "NONE", label: "No" }] }),
  feedWurm(ns, { source, who }) {
    const able = ns[who].bf.filter(c => isEnch(c));
    const go = getBF(ns, source.iid);
    if (!go) return ns;
    return able.length ? askWhich(ns, 'feedWurm', who, source, `you may sacrifice an enchantment. If you don't, you sacrifice ${source.name}`, able, {}, `Sacrifice ${source.name}`)
      : dlog(zMove(ns, go.iid, go.controller, go.owner ?? go.controller, "gy"), `${who} sacrifices ${go.name}.`, "effect");
  },
  // "Destroy up to X target lands": the next one, or a target for the next point of damage to prevent.
  upTo(ns, { source, who, kind, does, steps, left }) {
    const pool = everyone(ns).filter(c => UP_TO[kind](c) && canBeTarget(c, source, ns));
    const ids = kind === 'any' ? [who, foeOf(who), ...pool.map(c => c.iid)] : pool.map(c => c.iid);
    if (left <= 0 || !ids.length) return ns;
    const options = ids.map(id => (id === "p" || id === "o" ? { id, label: id === who ? "You" : "Your opponent" } : { id, label: getBF(ns, id).name }));
    const ask = { tap: "choose a land to tap", destroy: "choose a permanent to destroy",return: "choose a permanent to return", protect: "choose what to prevent 1 damage to" }[does];
    return createPendingChoice(ns, { kind: 'upTo', controller: who, sourceCardId: source.iid, source, upToKind: kind, does, steps, left,
      prompt: `${source.name}: ${ask} (${left} to go)`, options: [...options, { id: "NONE", label: "Done" }] });
  },
  keepOrSacrifice: (ns, { source, who, mana, iid }) => (getBF(ns, iid)
    ? askToPay(ns, 'keepOrSacrifice', who, source, mana, `you may pay {${[...mana].join('}{')}}. If you don't, you sacrifice ${getBF(ns, iid).name}`, `Pay {${[...mana].join('}{')}}`, 'Sacrifice it', { iid })
    : ns),
  // Cloud of Faeries: "untap up to two lands". With no more tapped lands than that, there is nothing to pick.
  untapLands(ns, { source, who, left }) {
    const tapped = ns[who].bf.filter(c => isLand(c) && c.tapped);
    if (!left || !tapped.length) return ns;
    if (tapped.length <= left) return tapped.reduce((s, c) => altered(s, c.iid, () => ({ tapped: false })), dlog(ns, `${source.name} untaps ${tapped.length} land(s).`, "effect"));
    return askWhich(ns, 'untapLands', who, source, `choose a land to untap (${left} to go)`, tapped, { left }, "Done");
  },
  // Rapid Decay: "up to three" cards of the graveyard that was targeted.
  decay(ns, { source, who, from, left }) {
    const cards = ns[from].gy;
    return left && cards.length ? askWhich(ns, 'decay', who, source, `choose a card to exile (${left} to go)`, cards, { from, left }, "Done") : ns;
  },
  // Raven Familiar: the top cards, and one of them for the hand.
  impulse: (ns, { source, who, amount }) => askWhich(ns, 'impulse', who, source, "choose a card to put into your hand", ns[who].lib.slice(0, amount), { amount }),
  // Power Taint
  payOrLose: (ns, { source, who, mana, amount }) => askToPay(ns, 'payOrLose', who, source, mana, `you may pay {${mana}}. If you don't, you lose ${amount} life`, `Pay {${mana}}`, `Lose ${amount} life`, { amount }),
  // Urza's block. "Reveal any number": how many, with the slider.
  revealCount(ns, { source, who, of, steps, aimed }) {
    const most = revealable(ns, who, of).length;
    return createPendingChoice(ns, {
      kind: 'revealCount', controller: who, sourceCardId: source.iid, source, of, steps, aimed, prompt: `${source.name}: choose how many ${of === "artifact" ? "artifact" : COLOR_WORDS[of].toLowerCase()} cards to reveal`,
      options: Array.from({ length: most + 1 }, (_, n) => ({ id: String(n), label: String(n) })),
    });
  },
  sacrificeAny(ns, { source, who, of, steps, aimed, taken }) {
    const cards = givenUp(ns, who, of);
    if (!cards.length) return runScript(ns, { steps, aim: source.aim }, { card: source, caster: who, targets: aimed, xVal: taken });
    return askWhich(ns, 'sacrificeAny', who, source, `choose ${of === "creature" ? "a creature" : of === "thing" ? "an artifact, creature or land" : `a ${of}`} to sacrifice (${taken} so far)`, cards, { of, steps, aimed, taken }, "Done");
  },
  takeBack: (ns, { source, who, left }) => {
    const cards = ns[who].gy.filter(isEnch);
    return left > 0 && cards.length ? askWhich(ns, 'takeBack', who, source, `choose an enchantment card to return to your hand (${Math.min(left, cards.length)} to go)`, cards, { left }) : ns;
  },
  persecute: (ns, { source, who, from }) => createPendingChoice(ns, {
    kind: 'persecute', controller: who, sourceCardId: source.iid, source, from, prompt: `${source.name}: choose a color`,
    options: Object.entries(COLOR_WORDS).map(([id, label]) => ({ id, label })),
  }),
  willow(ns, { iid }) {
    const self = getBF(ns, iid);
    if (!self) return ns;
    const { cost = "G", counter = "P1P1" } = self.growsFor ?? {};
    const size = counter === "P0P1" ? "+0/+1" : "+1/+1";
    // Ice Maiden: {W/U} is either of the two.
    const [first, second] = cost.split("/");
    if (!second) return askToPay(ns, 'willow', self.controller, self, first, `you may pay ${[...first].map(m => `{${m}}`).join("")} for a ${size} counter`, "Pay", "Don't pay", { counter });
    return createPendingChoice(ns, {
      kind: 'willow', controller: self.controller, sourceCardId: iid, source: self, counter, prompt: `${self.name}: you may pay {${first}} or {${second}} for a ${size} counter`,
      options: [{ id: "PAY", label: `Pay ${COLOR_WORDS[first]} mana`, price: first }, { id: "PAY2", label: `Pay ${COLOR_WORDS[second]} mana`, price: second }, { id: "NO", label: "Not now" }],
    });
  },
  fizzle(ns, { source, who, left }) {
    const own = ns[who].bf.filter(isEnch);
    if (left < 1 || !own.length) return ns;
    if (own.length > left) return askWhich(ns, 'fizzle', who, source, `choose an enchantment to sacrifice (${left} to go)`, own, { left });
    return own.reduce((s, c) => (getBF(s, c.iid) ? dlog(zMove(s, c.iid, who, who, "gy"), `${source.name}: ${who} sacrifices ${c.name}.`, "effect") : s), ns);
  },
  lore: (ns, { source, who, iid, toughness }) => (getBF(ns, iid) ? createPendingChoice(ns, {
    kind: 'lore', controller: who, sourceCardId: source.iid, source, iid, toughness, prompt: `Forbidden Lore: choose what ${getBF(ns, iid).name} gets`,
    options: [{ id: "POWER", label: "+1/+0" }, { id: "TOUGHNESS", label: `+0/+${toughness}` }],
  }) : ns),
  // Drought
  parch(ns, { source, who, left }) {
    const islands = everyone(ns).filter(c => isLandOf(c, "Island") && !c.parched && canBeTarget(c, source, ns));
    return left > 0 && islands.length ? askWhich(ns, 'parch', who, source, `choose an Island to tap (${left} to go)`, islands, { left }, "Done") : ns;
  },
  // Terramorph: "choose a basic land you control with a type different than Terramorph. If you can't, sacrifice Terramorph."
  // Greater Demon: "11 damage to you unless you sacrifice a land and a creature."
  greatToll(ns, { source, who, landIid }) {
    const prey = ns[who].bf.filter(landIid ? c => isCre(c) && c.iid !== landIid : isLand);
    if (!prey.length || !ns[who].bf.some(isCre)) return burn(ns, source, who, 11);
    return askWhich(ns, "greatToll", who, source, landIid ? "now choose a creature to sacrifice" : "you may sacrifice a land and a creature. Choose the land", prey, { landIid }, "Take 11 damage");
  },
  // Shield Bearer: "choose a target creature."
  guardOne(ns, { source }) {
    const self = getBF(ns, source.iid);
    const able = self ? everyone(ns).filter(c => isCre(c) && canBeTarget(c, self, ns)) : [];
    return able.length ? askWhich(ns, "guardOne", self.controller, self, "choose a creature to get +0/+4", able) : ns;
  },
  terramorph(ns, { iid }) {
    const self = getBF(ns, iid);
    if (!self) return ns;
    const { controller: who } = self;
    const types = Object.keys(LAND_TYPE_MANA).filter(type => !isLandOf(self, type) && ns[who].bf.some(c => isBasicLand(c) && isLandOf(c, type)));
    if (!types.length) return dlog(zMove(ns, iid, who, who, "gy"), `${self.name} finds no other land to become, and is sacrificed.`, "effect");
    if (types.length === 1) return SECOND_ANSWERS.terramorph(ns, { source: self }, types[0]);
    return createPendingChoice(ns, { kind: 'terramorph', controller: who, sourceCardId: iid, source: self, prompt: `${self.name}: choose a land type`, options: types.map(type => ({ id: type, label: type })) });
  },
  // Perimeterradactyl: "choose a number between 0 and 10", as it enters and in each of its controller's upkeeps.
  chooseSize: (ns, { source }) => createPendingChoice(ns, {
    kind: 'chooseSize', controller: getBF(ns, source.iid)?.controller ?? source.controller, sourceCardId: source.iid, source, prompt: `${source.name}: choose a size`,
    options: Array.from({ length: source.sizes + 1 }, (_, n) => ({ id: String(n), label: `${n}/${source.sizes - n}` })),
  }),
  tinkerer: (ns, { source, who }) => (ns[who].lib.length ? askToPay(ns, 'tinkerer', who, source, "U", "you may pay {U} to draw a card", "Draw a card", "Not now") : ns),
  imprison: (ns, { source, iid, itemId }) => (getBF(ns, source.iid) && getBF(ns, iid)
    ? askToPay(ns, 'imprison', source.controller, source, "1", `you may pay {1} to hold ${getBF(ns, iid).name}`, itemId ? "Counter its ability" : "Take it out of combat", `Lose ${source.name}`, { iid, itemId }) : ns),

  // -- Spectral Chaos: the hard cards --
  setSignals: (ns, { iid, iids }) => altered(ns, iid, () => ({ signals: iids })),
  // High Treason: the attacker's own controller picks who blocks it, before the other player blocks.
  betrayed(ns, { iid }) {
    const traitor = getBF(ns, iid);
    const guards = traitor && ns.attackers.includes(iid) ? ns[traitor.controller].bf.filter(c => isCre(c) && !ns.attackers.includes(c.iid) && !blocksOf(ns, c.iid).length && canBlockDuel(c, traitor, ns[traitor.controller].bf, ns)) : [];
    return guards.length ? askWhich(ns, 'betrayed', traitor.controller, traitor, "attacks its own controller. Choose a blocker", guards, { iid }, "Nobody else") : ns;
  },
  battleSwap(ns, { source, who, iid }) {
    const c = getBF(ns, iid);
    if (!c) return ns;
    if (ns.attackers.includes(iid)) {
      const others = ns.attackers.map(id => getBF(ns, id)).filter(x => x && x.iid !== iid && canBeTarget(x, source, ns, true));
      return others.length ? askWhich(ns, 'battleSwap', who, source, `choose an attacker to trade blockers with ${c.name}`, others, { iid }) : ns;
    }
    const others = ns.attackers.map(id => getBF(ns, id)).filter(x => x && !blocksOf(ns, iid).includes(x.iid) && canBlockDuel(c, x, ns[c.controller].bf, ns));
    return askWhich(ns, 'battleSwap', who, source, `choose an attacker for ${c.name} to block, or remove it from combat`, others, { iid }, "It leaves combat");
  },
  // Instigator and Defensive Maneuvers: "Any number of target creatures".
  incite(ns, { source, who, side, blocks = false, picks = [] }) {
    const left = ns[side].bf.filter(c => isCre(c) && !c.tapped && !picks.includes(c.iid) && canBeTarget(c, source, ns, blocks) && (blocks || !attackBan(ns, c)));
    if (!left.length) return incited(ns, source, picks, blocks);
    return askWhich(ns, 'incite', who, source, blocks ? "choose a creature that has to block" : "choose a creature that has to attack", left, { side, blocks, picks }, picks.length ? "Enough" : "None");
  },
  // Mirror. "the defending player chooses which blocker is enchanted by each aura"
  mirror(ns, { source, moves, settled = [] }) {
    if (!moves.length) return settled.reduce((s, [iid, to]) => (newHostsFor(s, iid).some(c => c.iid === to) ? SECOND_ANSWERS.moveAura(s, { iid }, to) : s), ns);
    const [{ iid, to }, ...rest] = moves;
    if (to.length === 1) return QUESTIONS.mirror(ns, { source, moves: rest, settled: [...settled, [iid, to[0]]] });
    return askWhich(ns, 'mirror', foeOf(ns.active), source, `choose a creature to attach ${auraOn(ns, iid)?.record?.name ?? "the Aura"} to`, to.map(id => getBF(ns, id)).filter(Boolean), { moves, settled });
  },
  rearrange(ns, { source, who, settled = [] }) {
    for (const { iid, host, name } of creatureAuras(ns).filter(a => !settled.includes(a.iid))) {
      const hosts = newHostsFor(ns, iid).filter(c => c.controller === host.controller);
      if (hosts.length) return askWhich(ns, 'rearrange', who, source, `choose where to move ${name} on ${host.name}`, hosts, { iid, settled }, "It stays");
    }
    return ns;
  },
  // Pipe. The host only offers what the spell can really be aimed at.
  pipe(ns, { source, who, itemId, onlyCreatures = false }) {
    const item = ns.stack.find(i => i.id === itemId);
    const options = item ? retargets(ns, item).filter(o => !onlyCreatures || isCre(getBF(ns, o.id.slice(o.id.indexOf(":") + 1)) ?? {})) : [];
    return options.length ? createPendingChoice(ns, { kind: 'pipe', controller: who, sourceCardId: source.iid, source, itemId, prompt: `${source.name}: choose a new target for ${item.card.name}`, options }) : ns;
  },
  // -- Blue cards of Tempest --
  // Equilibrium: "you may pay {1}. If you do, ..." Nobody is asked if there is nothing to aim at.
  payForScript: (ns, { source, who, script, event }) => (script.aim && !aimsOf(ns, script.aim, source, who).length ? ns
    : askToPay(ns, 'payForScript', who, source, script.price, script.offer, `Pay {${script.price}}`, "No", { script, event })),
  // Legerdemain: "another target permanent that shares one of those types with it". One of the same controller would change nothing.
  exchangeWith(ns, { source, who, iid }) {
    const first = getBF(ns, iid);
    const able = first ? ns[foeOf(first.controller)].bf.filter(c => [isArt, isCre].some(is => is(c) && is(first)) && canBeTarget(c, source, ns, true)) : [];
    return able.length ? askWhich(ns, 'exchangeWith', who, source, `choose a permanent to exchange ${first.name} for`, able, { iid }) : dlog(ns, `${source.name}: there is nothing to exchange it for.`, "effect");
  },
  returnLand(ns, { source, who }) {
    const lands = ns[who].bf.filter(isLand);
    return lands.length ? askWhich(ns, 'returnLand', who, source, "choose a land to return to its owner's hand", lands) : ns;
  },
  // Fade Away: first how many creatures the player pays for, then what goes for the others. Both players sacrifice at once.
  fadeAway(ns, { source, players, picks = [], left = null }) {
    const [who, ...rest] = players;
    if (!who) return offered(ns, source, picks);
    const n = ns[who].bf.filter(isCre).length;
    const own = ns[who].bf.filter(c => !picks.includes(c.iid));
    if (!n || left === 0 || !own.length) return QUESTIONS.fadeAway(ns, { source, players: rest, picks });
    if (left !== null) {
      if (own.length <= left) return QUESTIONS.fadeAway(ns, { source, players: rest, picks: [...picks, ...own.map(c => c.iid)] });
      return askWhich(ns, 'fadeAway', who, source, `choose a permanent to sacrifice (${left} to go)`, own, { players, picks, left });
    }
    return createPendingChoice(ns, {
      kind: 'fadeAway', controller: who, sourceCardId: source.iid, source, players, picks, left, creatures: n, prompt: `${source.name}: pay {1} for each of your creatures, or sacrifice a permanent for it`,
      options: Array.from({ length: n + 1 }, (_, paid) => n - paid).map(paid => ({ id: String(paid), ...(paid && { price: String(paid) }),
        label: [paid && `Pay {${paid}}`, n - paid && `sacrifice ${n - paid}`].filter(Boolean).join(" and ").replace(/^s/, "S") })),
    });
  },
  // Dream Cache: "put two cards from your hand both on top of your library or both on the bottom."
  cache(ns, { source, who, where = null, picks = [] }) {
    const { hand } = ns[who];
    if (!hand.length) return ns;
    if (!where) {
      return createPendingChoice(ns, { kind: 'cache', controller: who, sourceCardId: source.iid, source, where, picks, prompt: `${source.name}: choose where two cards from your hand go`,
        options: [{ id: "TOP", label: "On top of your library" }, { id: "BOTTOM", label: "On the bottom of your library" }] });
    }
    const first = picks[0] && hand.find(c => c.iid === picks[0]);
    return askWhich(ns, 'cache', who, source, first ? `choose a card to put under ${first.name}` : `choose a card to put on ${where === "TOP" ? "top" : "the bottom"}`, hand.filter(c => c !== first), { where, picks });
  },
  // Intuition: three cards, and then the opponent's choice.
  intuition(ns, { source, who, left, picks = [] }) {
    const cards = ns[who].lib.filter(c => !picks.includes(c.iid));
    if (left && cards.length) return askWhich(ns, 'intuition', who, source, `choose a card to reveal${left > 1 ? ` (${left} to go)` : ""}`, cards, { left, picks });
    const shown = picks.map(iid => ns[who].lib.find(c => c.iid === iid));
    return shown.length ? askWhich(dlog(ns, `${source.name}: ${who} reveals ${shown.map(c => c.name).join(", ")}.`, "effect"), 'intuitionGive', foeOf(who), source, "choose the card that goes to your opponent's hand. The others go to the graveyard", shown, { owner: who }) : ns;
  },
  exileLands(ns, { source, who, taken = 0 }) {
    const lands = ns[who].lib.filter(isLand);
    if (!lands.length) return SECOND_ANSWERS.exileLands(ns, { controller: who, source, taken }, "NONE");
    const choice = askWhich(ns, 'exileLands', who, source, `choose the land cards to exile${taken ? ` (${taken} so far)` : ""}`, lands, { taken }, "Done");
    const options = [{ id: "ALL", label: "All of them" }, ...choice.pendingChoice.options];
    return { ...choice, pendingChoice: { ...choice.pendingChoice, options } };
  },
  // Ransack. `left` are the cards that have no place yet, and `under` and `top` those that go to the bottom and on top, in order.
  ransack(ns, { source, who, owner, left, under = [], top = [], sorting = false }) {
    const cards = left.map(iid => ns[owner].lib.find(c => c.iid === iid)).filter(Boolean);
    const args = { owner, left, under, top };
    if (cards.length && !sorting) return askWhich(ns, 'ransack', who, source, under.length ? "choose the next card to put on the bottom" : "choose a card to put on the bottom", cards, args, "Done");
    if (cards.length > 1) return askWhich(ns, 'ransack', who, source, top.length ? "choose the next card" : "choose the card to put on top", cards, { ...args, sorting });
    const at = iid => ns[owner].lib.find(c => c.iid === iid);
    const placed = [...top, ...left, ...under];
    const lib = [...[...top, ...left].map(at), ...ns[owner].lib.filter(c => !placed.includes(c.iid)), ...under.map(at)];
    return dlog({ ...ns, [owner]: { ...ns[owner], lib } }, `${source.name}: ${who} puts ${under.length} card(s) on the bottom of ${owner}'s library and the rest on top.`, "effect");
  },
  // Precognition: "you may look at the top card of target opponent's library. If you do, you may put that card on the bottom".
  foretell(ns, { source, who }) {
    const [top] = ns[foeOf(who)].lib;
    return top ? createPendingChoice(ns, {
      kind: 'foretell', controller: who, sourceCardId: source.iid, source, prompt: `${source.name}: ${top.name} is on top of your opponent's library`,
      options: [{ id: "KEEP", label: "Leave it on top" }, { id: "BOTTOM", label: "Put it on the bottom" }],
    }) : ns;
  },
  // Rootwater Mystic. The answer is only that the player has seen it.
  look(ns, { source, who, owner }) {
    const [top] = ns[owner].lib;
    return top ? askWhich(dlog(ns, `${source.name}: ${who} looks at the top card of ${owner}'s library.`, "effect"), 'look', who, source, `the top card of ${owner === who ? "your" : "your opponent's"} library`, [top]) : ns;
  },
  // -- Black cards of Tempest --
  exileUnless(ns, { source, iid, price, bounce }) {
    const c = getBF(ns, iid);
    return c ? askToPay(ns, 'exileUnless',c.controller, source, price, `you may pay {${price}}, or ${c.name} ${bounce ? "is returned to your hand" : "is exiled"}`, `Pay {${price}}`, `${bounce ? "Return" : "Exile"} ${c.name}`, { iid, bounce }) : ns;
  },
  cannibalize: (ns, { source, who, iids }) => askWhich(ns, 'cannibalize', who, source, "choose the creature to exile. The other one gets two +1/+1 counters", iids.map(iid => getBF(ns, iid)), { iids }),
  feed: (ns, { source, who }) => (getBF(ns, source.iid) ? askWhich(ns, 'feed', who, source, "you may choose a creature to sacrifice", ns[who].bf.filter(isCre), {}, "Remove a +1/+1 counter") : ns),
  extinguish(ns, { source, who }) {
    const kinds = new Map();
    for (const c of everyone(ns).filter(isCre)) {
      // What an animated land still is as a land is no creature type.
      for (const type of (c.subtypeEff ?? c.subtype ?? "").split(" ").filter(t => t && t !== "Basic" && !LAND_TYPE_MANA[t])) kinds.set(type, [...(kinds.get(type) ?? []), c]);
    }
    const count = (all, mine) => all.filter(c => (c.controller === who) === mine).length;
    const label = (type, all) => `${type} (${[[count(all, true), "yours"], [count(all, false), "your opponent's"]].filter(([n]) => n).map(([n, whose]) => `${n} of ${whose}`).join(", ")})`;
    return kinds.size ? createPendingChoice(ns, { kind: 'extinguish', controller: who, sourceCardId: source.iid, source, prompt: `${source.name}: choose a creature type to destroy`,
      options: [...kinds].sort(([a], [b]) => (a < b ? -1 : 1)).map(([type, all]) => ({ id: type, label: label(type, all) })) }) : dlog(ns, `${source.name}: there are no creatures.`, "effect");
  },
  shedHand(ns, { source, who, shed = 0 }) {
    const cards = ns[who].hand.filter(isCre);
    return cards.length ? askWhich(ns, 'shedHand', who, source, "you may choose a creature card to discard, for two +1/+1 counters", cards, { shed }, shed ? "Done" : "None") : ns;
  },
  cardToTop: (ns, { source, who }) => (ns[who].hand.length ? askWhich(ns, 'cardToTop', who, source, "choose a card to put on top of your library", ns[who].hand) : ns),
  // Unnatural Selection. The answer brings its target and X along.
  freeCast(ns, { source, who, iid }) {
    const card = ns[who].lib.find(c => c.iid === iid);
    return card ? createPendingChoice(ns, { kind: 'freeCast', controller: who, sourceCardId: source.iid, source, iid, prompt: `${source.name}: you may cast ${card.name} for free`,
      options: [{ id: "PLAY", label: `Cast ${card.name}` }, { id: "NO", label: "No" }] }) : ns;
  },
  waltz(ns, { source, who }) {
    const songs = ns[who].gy.filter(c => isInst(c) || isSort(c));
    return askWhich(ns, 'waltz', who, source, "you may exile a card instead of drawing. You can cast it this turn", songs, {}, "Draw a card");
  },

  // -- Spectral Chaos: the cards that ask for a choice --
  // Paxin's Equipment: "you may attach it to any non-wall creature you control."
  equip(ns, { iid }) {
    const gear = getBF(ns, iid);
    const hosts = gear ? ns[gear.controller].bf.filter(c => isCre(c) && !isWall(c) && c.iid !== gear.equipsIid && !isProtectedFromSource(c, gear, ns)) : [];
    return hosts.length ? askWhich(ns, 'equip', gear.controller, gear, "you may choose a creature to attach it to", hosts, { iid }, gear.equipsIid ? "Don't move it" : "None") : ns;
  },
  // Lucky Number's X, once it is on the battlefield. Nobody is asked.
  setNumber: (ns, { iid, n }) => altered(ns, iid, () => ({ chosenNumber: n })),
  aimDoll: (ns, { source }) => (getBF(ns, source.iid) ? createPendingChoice(ns, {
    kind: 'aimDoll', controller: source.controller, sourceCardId: source.iid, source, prompt: `${source.name}: choose a target`,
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
    return askToPay(ns, 'wake', c.controller, source, String(price), `you may pay {${price}} to untap ${c.name}`, "Untap it", "Leave it tapped", { waiting });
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
    return askWhich(ns, 'tribute', who, source, `choose a permanent to sacrifice${missing > 1 ? ` (${missing} to go)` : ""}`, left, { players, picks });
  },
  empathy: (ns, { source, who }) => (getBF(ns, source.iid)
    ? askToPay(ns, 'empathy', who, source, "WW", `pay {W}{W}, or it deals ${numberOn(source, 0, 1)} damage to everybody`, "Pay {W}{W}", "Let it happen") : ns),
  chainReaction(ns, { source, who, amount }) {
    const near = everyone(ns).filter(c => isCre(c) && getTou(c, ns) < amount && canBeTarget(c, source, ns));
    return near.length ? askWhich(ns, 'chainReaction', who, source, `choose a creature to deal ${amount} damage to`, near, { amount }) : ns;
  },
  soulitude(ns, { source, who }) {
    const prey = everyone(ns).filter(c => isEnch(c) && canBeTarget(c, source, ns));
    if (!prey.length) return ns;
    const choice = askWhich(ns, 'soulitude', who, source, "you may pay {G} to destroy an enchantment", prey, {}, "No");
    return { ...choice, pendingChoice: { ...choice.pendingChoice, options: choice.pendingChoice.options.map(o => (o.id === "NONE" ? o : { ...o, price: "G" })) } };
  },
  landfall(ns, { source, who, picks = [] }) {
    const lands = ns[who].bf.filter(c => isLand(c) && !picks.includes(c.iid));
    if (!lands.length) return SECOND_ANSWERS.landfall(ns, { controller: who, source, picks }, "NONE");
    return askWhich(ns, 'landfall', who, source, `choose a land to sacrifice (${picks.length} so far)`, lands, { picks }, picks.length ? "Enough" : "None");
  },
  landfallAim(ns, { source, who, left, hits = [] }) {
    const near = everyone(ns).filter(c => isCre(c) && canBeTarget(c, source, ns, true));
    if (!left || !near.length) return shared(ns, source, hits);
    return askWhich(ns, 'landfallAim', who, source, `choose a creature to deal 1 damage to (${left} to go)`, near, { left, hits });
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
    return n ? askToPay(ns, 'potato', hot.controller, hot, String(n), `pay {${n}}, or take ${n} damage`, `Pay {${n}}`, `Take ${n} damage`, { iid }) : ns;
  },
  ruin(ns, { source, settled = [] }) {
    const own = getBF(ns, source.iid) ? ns[source.controller].bf.filter(c => isCre(c) && !settled.includes(c.iid)) : [];
    if (!own.length) return ns;
    const choice = askWhich(ns, 'ruin', source.controller, source, "choose a permanent whose ruin counters change", own, { settled }, "Done");
    return { ...choice, pendingChoice: { ...choice.pendingChoice, options: choice.pendingChoice.options.map((o, i) => (own[i] ? { ...o, label: `${o.label}: ${own[i].counters?.RUIN ? "take it off" : "add one"}` } : o)) } };
  },
  // Crashing Boars: the defending player chooses which of their creatures has to block it.
  lureBlock(ns, { source, who }) {
    const boar = getBF(ns, source.iid);
    const able = boar ? ns[who].bf.filter(c => isCre(c) && canBlockDuel(c, boar, ns[who].bf, ns)) : [];
    return able.length ? askWhich(ns, 'lureBlock', who, source, "choose a creature of yours to block it", able) : ns;
  },
  // Reap: "Return up to X target cards from your graveyard to your hand".
  reap(ns, { source, who, left, picked = [] }) {
    const cards = ns[who].gy.filter(c => c.iid !== source.iid);
    return left > 0 && cards.length ? askWhich(ns, 'reap', who, source, `choose a card to return to your hand (${left} left)`, cards, { left, picked }, "Done") : ns;
  },
  // -- Artifacts, lands and multicolor cards of Tempest --
  sculpt: (ns, { source, who }) => (getBF(ns, source.iid) ? createPendingChoice(ns, {
    kind: 'sculpt', controller: who, sourceCardId: source.iid, source, prompt: `${source.name}: choose what it gets`,
    options: [{ id: "COUNTER", label: "A +1/+1 counter" }, { id: "FLYING", label: "Flying" }, { id: "FIRST_STRIKE", label: "First strike" }, { id: "TRAMPLE", label: "Trample" }],
  }) : ns),
  echo: (ns, { source, who, holder }) => {
    const creatures = ns[who].bf.filter(c => isCre(c) && canBeTarget(c, source, ns));
    return creatures.length ? askWhich(ns, 'echo', who, source, "choose one of your creatures to be copied", creatures, { holder }) : ns;
  },
  lobotomy: (ns, { source, who, owner }) => {
    const { hand } = ns[owner];
    const shown = dlog(ns, `${source.name}: ${owner} reveals ${hand.map(c => c.name).join(", ") || "an empty hand"}.`, "effect");
    const named = hand.filter((c, i) => !(isLand(c) && c.subtype?.startsWith("Basic")) && hand.findIndex(x => x.name === c.name) === i);
    return named.length ? askWhich(shown, 'lobotomy', who, source, "choose a card to exile every copy of", named, { owner }) : shown;
  },
  // The top of a graveyard is its last card.
  grimoire: (ns, { source, who, owner }) => {
    const cards = ns[owner].gy.filter(c => c.iid !== source.iid).slice(-2).reverse();
    return cards.length ? askWhich(ns, 'grimoire', who, source, "choose the card to exile. Your opponent gets the other one", cards, { owner, pair: cards.map(c => c.iid) }) : ns;
  },
  rack: (ns, { source, who, picked }) => {
    const cards = ns[who].hand.filter(c => !picked.includes(c.iid));
    return cards.length ? askWhich(ns, 'rack', who, source, picked.length ? "choose another card to put back" : "choose a card to put back. The first one you choose ends up on top", cards, { picked }, "Done")
      : MORE_ANSWERS.rack(ns, { controller: who, source, picked }, "NONE");
  },
  vhati: (ns, { source, who, iid }) => (getBF(ns, iid) ? createPendingChoice(ns, {
    kind: 'vhati', controller: who, sourceCardId: source.iid, source, iid, prompt: `${source.name}: choose what becomes 1 for ${getBF(ns, iid).name}`,
    options: [{ id: "TOUGHNESS", label: "Base toughness 1" }, { id: "POWER", label: "Base power 1" }],
  }) : ns),
  devour: (ns, { source, who, power, toughness }) => {
    const food = ns[who].bf.filter(c => isCre(c) && c.iid !== source.iid);
    return food.length ? askWhich(ns, 'devour', who, source, "you may choose a creature to sacrifice", food, { power, toughness }, "Done")
      : MORE_ANSWERS.devour(ns, { controller: who, source, power, toughness }, "NONE");
  },
  oath(ns, { source, who, measure }) {
    // Oath of Lieges: the search itself can find nothing.
    if (measure === 'lands') return askLater(ns, 'searchLand', { source, who, to: 'bf', left: 1, may: true });
    if (measure === 'buried') {
      const dead = ns[who].gy.filter(isCre);
      return dead.length ? askWhich(ns, 'oath', who, source, "you may choose a creature card to return to your hand", dead, { measure }, "Return nothing") : ns;
    }
    const [prompt, yes, no] = {
      creatures: ["you may reveal cards until you reveal a creature card", "Reveal cards", "Don't reveal"],
      life: ["you may have it deal 1 damage to your opponent", "Deal 1 damage", "Deal no damage"],
      hand: ["you may discard your hand and draw three cards", "Discard your hand and draw three", "Keep your hand"],
    }[measure];
    return askWhich(ns, 'oath', who, source, prompt, [{ iid: 'YES', name: yes }], { measure }, no);
  },
  scroll: (ns, { source, who, cards, tgt, amount }) => askWhich(ns, 'scroll', who, source, "choose a card name", cards, { tgt, amount, cards }),
  sage: (ns, { source, who, names }) => askWhich(ns, 'sage', who, source, "choose a creature card name", names.map(name => ({ iid: name, name }))),
  swapHoard: (ns, { source, who }) => askWhich(ns, 'swapHoard', who, source, "you may exile your hand and take the other exiled cards", [{ iid: 'YES', name: "Exchange them" }], {}, "Keep your hand"),
  // Booby Trap names any card but a basic land. The list is long, so the screen searches it.
  boobyName: (ns, { source, who }) => createPendingChoice(ns, {
    kind: 'boobyName', controller: who, sourceCardId: source.iid, source, search: true, prompt: `${source.name}: choose a card name`,
    options: [...new Set(ALL_CARDS.filter(c => !isBasicLand(c)).map(c => c.name))].sort().map(name => ({ id: name, label: name })),
  }),
  diamond: (ns, { source, who }) => askWhich(ns, 'diamond', who, source,"you may choose a land card to discard",ns[who].hand.filter(isLand), {}, `Put ${source.name} into your graveyard`),
  guild: (ns, { source, who, color }) => (color ? createPendingChoice(ns, {
    kind: 'guild', controller: who, sourceCardId: source.iid, source, color, prompt: `${source.name}: choose a creature type`,
    options: creatureTypesKnown(ns).map(type => ({ id: type, label: type })),
  }) : createPendingChoice(ns, {
    kind: 'guild', controller: who, sourceCardId: source.iid, source, prompt: `${source.name}: choose a color`,
    options: Object.entries(COLOR_WORDS).map(([id, label]) => ({ id, label })),
  })),
  summons(ns, { source, who, pool, first = null }) {
    const cards = ns[foeOf(who)].lib.filter(c => pool.includes(c.iid) && c.iid !== first);
    return cards.length ? askWhich(ns, 'summons', who, source, first ? "choose a creature for your opponent" : "choose a creature for you", cards, { pool, first }) : ns;
  },
};

/** These creatures have to attack this turn, or block, if they are able to. */
export function incited(state, source, iids, blocks) {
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
    const alike = c => (old && !(atAny && isCre(old)) ? kinds.some(is => is(old) && is(c)) : (isPlayer ? atAny : Boolean(old)) && isCre(c));
    // A card script says itself what it may be aimed at.
    const allowed = c => item.card.effect !== 'script' || !item.card.aim || fits(state, item.card.aim, c.iid, item.card, item.caster);
    const permanents = isPlayer || old ? everyone(state).filter(c => alike(c) && allowed(c) && canBeTarget(c, item.card, state, !item.isAbility)).map(c => c.iid) : [];
    const others = [...(isPlayer || (atAny && old) ? ["p", "o"] : []), ...permanents, ...(isPlayer || old ? [] : state.stack.filter(x => x.id !== item.id).map(x => x.id))];
    return others.filter(id => !item.targets.includes(id)).map(id => ({ id: `${i}:${id}`, label: `${name(id)}${item.targets.length > 1 ? ` instead of ${name(was)}` : ""}` }));
  });
}

/** The permanents of this player that share their name with one that they keep. What is worth least comes first. */
export function twinsOf(state, who) {
  const plain = c => (c.enchantments?.length ? 4 : 0) + (c.tapped ? 0 : 1) + Object.values(c.counters ?? {}).reduce((a, b) => a + b, 0);
  return [...new Set(state[who].bf.map(c => c.name))].flatMap(name => state[who].bf.filter(c => c.name === name).sort((a, b) => plain(a) - plain(b)).slice(0, -1));
}

/** Deals 1 damage for each entry of `iids`, all at the same time. */
export function shared(state, source, iids) {
  const meta = { sourceIid: source.iid, sourceType: inferSourceType(source), sourceCard: source };
  return checkDeath([...new Set(iids)].reduce((s, iid) => (getBF(s, iid) ? hurtCreature(s, iid, iids.filter(x => x === iid).length, source.name, meta, { settle: false }) : s), state));
}

export function nextInEureka(state, { source, first, who, put }) {
  if (who === first) return askLater(state, 'eureka', { source, first, who: foeOf(who), put });
  return put ? askLater(state, 'eureka', { source, first, who: first, put: false }) : state;
}

export const SECOND_ANSWERS = {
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
    return paid ? loseLife(dlog(paid, `${source.name}: ${who} pays for ${host.name}.`, "effect"), who, life * numberOn(source, 0, 1), source.name)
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
    return askLater(gainsLife(dlog(zMove(noted, id, who, who, "gy"), `${source.name}: ${who} sacrifices ${given.name}.`, "effect"), who, numberOn(source, 1, 1), source), 'whiteDoom', { source, who });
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
  edict: (ns, { controller: who, source, left }, id) => askLater(dlog(zMove(ns, id, who, who, "gy"), `${source.name}: ${who} sacrifices ${getBF(ns, id).name}.`, "effect"), 'edict', { source, who, left: left - 1 }),
  assassinate(ns, { controller: who, source, first }, id) {
    const [flipped, won] = flipFor(ns, foeOf(who), source.name);
    const ns2 = dlog(flipped, `${source.name}: ${foeOf(who)} ${won ? "wins" : "loses"} the flip.`, "effect");
    const c = getBF(ns2, won ? first : id);
    return c ? destroyIfAble(ns2, c, source) : ns2;
  },
  sacrificeUnless(ns, { controller: who, source, land, left, picks = [] }, id) {
    const go = (s, iid) => (getBF(s, iid) ? dlog(zMove(s, iid, who, getBF(s, iid).owner ?? who, "gy"), `${who} sacrifices ${getBF(s, iid).name}${iid === source.iid ? "" : ` for ${source.name}`}.`, "effect") : s);
    if (id === "NONE") return go(ns, source.iid);
    return left > 1 ? askLater(ns, 'sacrificeUnless', { source, who, land, left: left - 1, picks: [...picks, id] }) : [...picks, id].reduce(go, ns);
  },
  aimTrigger(ns, { controller: who, source, script, event, itemId }, id) {
    if (itemId) return id === "NONE" ? unstack(ns, itemId) : aimStacked(ns, itemId, id);
    return id === "NONE" ? ns : runScript(ns, script, { card: source, caster: who, targets: [id], event });
  },
  protectColor: (ns, { iid }, id) => (getBF(ns, iid) ? dlog(buffed(ns, iid, { layerDef: { layer: 6, addProtection: [id] } }), `${getBF(ns, iid).name} has protection from ${COLOR_WORDS[id]} until end of turn.`, "effect") : ns),
  study(ns, { controller: who, iid, left, followUps, chained }, id) {
    if (id === "DRAW" || !getBF(ns, iid)) return performDraws(ns, who, left, followUps, chained, true);
    return performDraws(dlog(addCounters(ns, iid, "STUDY", 1), `${getBF(ns, iid).name} gets a study counter.`, "effect"), who, left - 1, followUps);
  },
  abundance(ns, { controller: who, source, left, followUps, chained, studied }, id) {
    if (id === "DRAW") return performDraws(ns, who, left, followUps, chained, studied, true);
    // SIMPLIFICATION: the other revealed cards go to the bottom in the order they had.
    const { lib } = ns[who];
    const at = lib.findIndex(c => (id === "LAND") === isLand(c));
    const passed = at < 0 ? lib : lib.slice(0, at);
    const found = at < 0 ? null : lib[at];
    const rest = at < 0 ? [] : lib.slice(at + 1);
    let after = { ...ns, [who]: { ...ns[who], lib: [...(found ? [found] : []), ...rest, ...passed] } };
    if (found) after = zMove(after, found.iid, who, who, "hand");
    after = dlog(after, found ? `${source.name}: ${who} reveals ${[...passed, found].map(c => c.name).join(', ')} and takes ${found.name}.` : `${source.name}: ${who} finds no such card.`, "effect");
    return performDraws(after, who, left - 1, followUps);
  },
  glassNumber: (ns, { controller: who, source }, id) => createPendingChoice(ns, {
    kind: 'glassColor', controller: who, sourceCardId: source.iid, source, number: Number(id), prompt: `${source.name}: choose a color`,
    options: Object.entries(COLOR_WORDS).filter(([c]) => "WUBRG".includes(c)).map(([c, word]) => ({ id: c, label: word })),
  }),
  glassColor(ns, { controller: who, source, number }, id) {
    const { hand } = ns[foeOf(who)];
    const count = hand.filter(c => hasColor(c, id)).length;
    let after = dlog(ns, `${foeOf(who)} reveals their hand: ${hand.map(c => c.name).join(', ') || 'no cards'}.`, "effect");
    // The one who asked sees the cards before the game goes on.
    after = askLater(after, 'peekHand', { source, who });
    return count === number ? drawD(dlog(after, `${source.name}: there are ${count}. ${who} draws a card.`, "effect"), who) : dlog(after, `${source.name}: there are ${count}, not ${number}.`, "effect");
  },
  orders: (ns, { controller: who, source, iids }, id) =>(id === "NONE" ? ordered(ns, source, who, iids) : QUESTIONS.orders(ns, { source, who, iids: [...iids, id] })),
  keepOnly: (ns, { source, players, kinds, among, step, kept }, id) => QUESTIONS.keepOnly(ns, { source, players, kinds, among, step: step + 1, kept: [...kept, id] }),
  guardSource(ns, { source, guard, options }, id) {
    const name = options.find(o => o.id === id).label;
    if (!guard.iid) return dlog({ ...ns, turnState: { ...ns.turnState, voids: [...(ns.turnState.voids ?? []), { iid: id, by: source.name }] } }, `${source.name} will prevent the next damage of ${name}.`, "effect");
    const entry = { mode: guard.to ? 'redirect' : 'guard', chosenSourceIid: id, shieldSourceIid: source.iid, shieldSourceName: guard.to ? getBF(ns, guard.to)?.name : source.name, ...(guard.to && { redirectToCreatureIid: guard.to, lasts: true }) };
    const on = ns.turnState.creatureDamageShields ?? {};
    return dlog({ ...ns, turnState: { ...ns.turnState, creatureDamageShields: { ...on, [guard.iid]: [...(on[guard.iid] ?? []), entry] } } }, `${source.name}: shields against ${name}.`, "effect");
  },
  takeCard: (ns, { controller: who, source, from, left, upTo }, id) => (id === "NONE" ? ns : askLater(dlog(discardCard(ns, from, id, { cause: 'effect', sourceName: source.name }), `${source.name}: ${from} discards ${ns[from].hand.find(c => c.iid === id).name}.`, "effect"),
    'takeCard', { source, who, from, left: left - 1, upTo })),
  untapLands: (ns, { controller: who, source, left }, id) => (id === "NONE" ? ns
    : askLater(dlog(altered(ns, id, () => ({ tapped: false })), `${source.name} untaps ${getBF(ns, id).name}.`, "effect"), 'untapLands', { source, who, left: left - 1 })),
  decay: (ns, { controller: who, source, from, left }, id) => (id === "NONE" ? ns
    : askLater(dlog(zMove(ns, id, from, from, "exile"), `${source.name} exiles ${ns[from].gy.find(c => c.iid === id).name}.`, "effect"), 'decay', { source, who, from, left: left - 1 })),
  upTo(ns, { controller: who, source, upToKind: kind, does, steps, left }, id) {
    if (id === "NONE") return ns;
    const done = runScript(ns, { steps }, { card: source, caster: who, targets: [id] });
    return askLater(done, 'upTo', { source, who, kind, does, steps, left: left - 1 });
  },
  gamble(ns, { controller: who, source }, id) {
    let after = zMove(ns, id, who, who, "hand");
    const lost = pickRandom(after[who].hand);
    after = dlog(discardCard(after, who, lost.iid, { cause: 'effect', sourceName: source.name }), `${source.name}: ${who} discards ${lost.name} at random.`, "effect");
    return { ...after, [who]: { ...after[who], lib: shuffle(after[who].lib) } };
  },
  gix(ns, { controller: who, source }, id) {
    const c = id !== "NONE" && getBF(ns, id);
    return c ? gainsLife(dlog(zMove(ns, id, who, c.owner ?? who, "gy"), `${who} sacrifices ${c.name}.`, "effect"), who, 1, source) : ns;
  },
  undamp(ns, { controller: who, source }, id) {
    const c = id !== "NONE" && getBF(ns, id);
    if (!c) return ns;
    const after = dlog(zMove(ns, id, who, c.owner ?? who, "gy"), `${who} sacrifices ${c.name} and ignores ${source.name} until end of turn.`, "effect");
    return { ...after, turnState: { ...after.turnState, undamped: [...(after.turnState.undamped ?? []), who] } };
  },
  anyLife(ns, { controller: who, source }, id) {
    const life = Number(id) || 0;
    const paid = { ...ns, [who]: { ...ns[who], life: ns[who].life - life } };
    return checkDeath(dlog(altered(paid, source.iid, () => ({ lifePaid: life })), `${source.name}: ${who} pays ${life} life.`, "effect"));
  },
  scythe: (ns, { source }, id) => hurtCreature(ns, id, 2, source.name, { sourceIid: source.iid }),
  aperture(ns, { controller: who, source, iid }, id) {
    const top = ns[who].lib.find(c => c.iid === iid);
    if (id !== "PLAY" || !top) return ns;
    if (isLand(top)) {
      // A land takes the land play of the turn.
      if (ns.active !== who || ns.landsPlayed >= 1) return dlog(ns, `${source.name}: ${who} can't play a land now.`, "rule");
      return { ...zMove(ns, iid, who, who, "bf"), landsPlayed: ns.landsPlayed + 1 };
    }
    return askLater(ns, 'freeCast', { source, who, iid });
  },
  feedCard(ns, { controller: who, source }, id) {
    if (id !== "NONE") return discardCard(ns, who, id, { cause: 'cost', sourceName: source.name });
    const go = getBF(ns, source.iid);
    return go ? dlog(zMove(ns, go.iid, go.controller, go.owner ?? go.controller, "gy"), `${who} sacrifices ${go.name}.`, "effect") : ns;
  },
  smoke(ns, { controller: who, source, left }, id) {
    const c = getBF(ns, id);
    return c ? askLater(dlog(zMove(ns, id, who, c.owner ?? who, "gy"), `${who} sacrifices ${c.name}.`, "effect"), 'smoke', { source, who, left: left - 1 }) : ns;
  },
  umbilicus(ns, { controller: who }, id) {
    if (id === "NONE") return dlog({ ...ns, [who]: { ...ns[who], life: ns[who].life - 2 } }, `${who} pays 2 life.`, "effect");
    const c = getBF(ns, id);
    return c ? dlog(zMove(ns, id, who, c.owner ?? who, "hand"), `${who} returns ${c.name} to hand.`, "effect") : ns;
  },
  wurm(ns, { controller: who, source, owner, next }, id) {
    if (id === "NONE") return next ? askLater(ns, 'wurm', { source, who: foeOf(who), owner, next: false }) : ns;
    const land = getBF(ns, id);
    let after = dlog(zMove(ns, id, who, land.owner ?? who, "gy"), `${who} sacrifices ${land.name}.`, "effect");
    const wurm = getBF(after, source.iid);
    if (!wurm) return after;
    const home = wurm.owner ?? wurm.controller;
    after = zMove(after, wurm.iid, wurm.controller, home, "lib");
    const { lib } = after[home];
    const top = lib.find(x => x.iid === wurm.iid);
    if (top) after = { ...after, [home]: { ...after[home], lib: [top, ...lib.filter(x => x !== top)] } };
    return dlog(after, `${source.name} goes on top of ${home}'s library.`, "effect");
  },
  carpet(ns, { controller: who, source, amount }, id) {
    if (id === "NONE") return ns;
    const pool = { ...ns[who].mana, [id]: (ns[who].mana[id] || 0) + amount };
    return dlog({ ...ns, [who]: { ...ns[who], mana: pool }, turnState: { ...ns.turnState, carpets: [...(ns.turnState.carpets ?? []), source.iid] } }, `${source.name}: ${who} gets +${amount}${id}.`, "mana");
  },
  mayDraw: (ns, { controller: who }, id) => (id === "NONE" ? ns : drawD(ns, who, 1)),
  feedWurm(ns, { controller: who, source }, id) {
    const go = getBF(ns, id === "NONE" ? source.iid : id);
    return go ? dlog(zMove(ns, go.iid, go.controller, go.owner ?? go.controller, "gy"), `${who} sacrifices ${go.name}.`, "effect") : ns;
  },
  putFromHand(ns, { controller: who, source, sneak }, id) {
    if (id === "NONE") return ns;
    const moved = dlog(zMove(ns, id, who, who, "bf"), `${source.name} puts a creature onto the battlefield.`, "effect");
    return sneak ? altered(changedForGood(moved, id, { layer: 6, addKeywords: ['HASTE'] }), id, () => ({ sacrificeAtNextEnd: true })) : moved;
  },
  weld(ns, { controller: _, source, target }, id) {
    const old = getBF(ns, target);
    if (!old) return ns;
    const who = old.controller;
    const out = zMove(ns, old.iid, who, old.owner ?? who, "gy");
    return dlog(zMove(out, id, who, who, "bf"), `${source.name}: ${old.name} is welded away.`, "effect");
  },
  incendiary: (ns, { source, amount }, id) => burn(ns, source, id, amount),
  loseLand: (ns, { controller: who, source, left }, id) => askLater(dlog(zMove(ns, id, who, who, "gy"), `${who} sacrifices ${getBF(ns, id).name}.`, "effect"), 'loseLand', { source, who, left: left - 1 }),
  wildfire: (ns, { controller: who, source, players, left }, id) => askLater(zMove(ns, id, who, who, "gy"), 'wildfire', { source, players, left: left - 1 }),
  plagueType: (ns, { source }, id) => checkDeath(recomputeTypeEffects(dlog(altered(ns, source.iid, () => ({ chosenType: id })), `${source.name}: ${id}.`, "effect"))),
  exhume(ns, { controller: who, source, rest }, id) {
    return askLater(dlog(zMove(ns, id, who, who, "bf"), `${source.name}: a creature returns for ${who}.`, "effect"), 'exhume', { source, players: rest });
  },
  illGotten(ns, { controller: who, source, players, left }, id) {
    if (id === "NONE") return askLater(ns, 'illGotten', { source, players: players.slice(1), left: 3 });
    return askLater(zMove(ns, id, who, who, "hand"), 'illGotten', { source, players, left: left - 1 });
  },
  snatch(ns, { controller: who, source }, id) {
    const self = getBF(ns, source.iid);
    if (id !== "NONE") return discardCard(ns, who, id, { cause: 'effect', sourceName: source.name });
    return self ? dlog(zMove(ns, self.iid, who, self.owner ?? who, "exile"), `${source.name} is exiled.`, "effect") : ns;
  },
  beetles(ns, { controller: who, source, from, left }, id) {
    if (id === "NONE") return ns;
    return askLater(dlog(zMove(ns, id, from, from, "exile"), `${source.name} exiles a card.`, "effect"), 'beetles', { source, who, from, left: left - 1 });
  },
  contaminationToll(ns, { controller: who, source }, id) {
    const c = getBF(ns, id === "NONE" ? source.iid : id);
    return c ? dlog(zMove(ns, c.iid, who, c.owner ?? who, "gy"), `${who} sacrifices ${c.name}.`, "effect") : ns;
  },
  forfeit(ns, { controller: who, source, left }, id) {
    const c = getBF(ns, id);
    return c ? askLater(dlog(zMove(ns, id, who, c.owner ?? who, "gy"), `${who} sacrifices ${c.name}.`, "effect"), 'forfeit', { source, who, left: left - 1 }) : ns;
  },
  victimize(ns, { controller: who, source, iids }, id) {
    const c = getBF(ns, id);
    if (!c) return ns;
    const paid = dlog(zMove(ns, id, who, c.owner ?? who, "gy"), `${source.name}: ${who} sacrifices ${c.name}.`, "effect");
    return iids.filter(iid => paid[who].gy.some(x => x.iid === iid))
      .reduce((s, iid) => altered(zMove(s, iid, who, who, "bf"), iid, () => ({ tapped: true })), paid);
  },
  taint(ns, { controller: who, source }, id) {
    const c = getBF(ns, id);
    return c ? dlog(zMove(ns, id, who, c.owner ?? who, "gy"), `${source.name}: ${who} sacrifices ${c.name}.`, "effect") : ns;
  },
  dressSelf(ns, { controller: who, source }, id) {
    if (id === "NONE") return ns;
    const owner = ['p', 'o'].find(w => [...ns[w].gy, ...ns[w].hand].some(c => c.iid === id));
    const moved = zMove(ns, id, owner, who, "bf");
    const aura = getBF(moved, id);
    return aura && getBF(moved, source.iid) ? playedAnew(moved, aura, [source.iid]) : moved;
  },
  curfew(ns, { controller: who, source, rest }, id) {
    const c = getBF(ns, id);
    return askLater(c ? dlog(zMove(ns, id, who, c.owner ?? who, "hand"), `${who} returns ${c.name}.`, "effect") : ns, 'curfew', { source, players: rest });
  },
  drake(ns, { controller: who, source }, id) {
    const self = getBF(ns, source.iid);
    if (!self) return ns;
    if (id === "NONE") return dlog(zMove(ns, self.iid, who, self.owner ?? who, "gy"), `${source.name} is sacrificed.`, "effect");
    const other = getBF(ns, id);
    return other ? checkDeath(dlog(changeControl(changeControl(ns, id, who, null), self.iid, foeOf(who), null), `${source.name} and ${other.name} change sides.`, "effect")) : ns;
  },
  showAndTell(ns, { controller: who, source, rest }, id) {
    if (id === "NONE") return askLater(ns, 'showAndTell', { source, players: rest });
    const moved = zMove(ns, id, who, who, "bf");
    const asked = getBF(moved, id)?.subtype?.includes('Aura') ? askLater(moved, 'copyHost', { iid: id }) : moved;
    return askLater(dlog(asked, `${who} puts ${getBF(moved, id)?.name} onto the battlefield.`, "effect"), 'showAndTell', { source, players: rest });
  },
  turnabout(ns, { source, target }, id) {
    const [verb, kind] = id.split(':');
    const is = { artifacts: isArt, creatures: isCre, lands: isLand }[kind];
    const done = ns[target].bf.filter(is).reduce((s, c) => (verb === 'tap' ? tapPermanent(s, target, c.iid) : altered(s, c.iid, () => ({ tapped: false }))), ns);
    return dlog(done, `${source.name}: ${verb}s all ${kind} of ${target}.`, "effect");
  },
  // "Creatures destroyed this way can't be regenerated."
  catastrophe:(ns, { source }, id) => checkDeath(everyone(ns).filter(id === 'lands' ? isLand : isCre).reduce((s, c) => destroyIfAble(
    id === 'lands' ? s : altered(s, c.iid, () => ({ regenerating: false })), id === 'lands' ? c : { ...c, regenerating: false }, source), dlog(ns, `${source.name} destroys all ${id}.`, 'effect'))),
  keepOrSacrifice(ns, choice, id) {
    const { controller: who, source, iid } = choice;
    const paid = paidFor(ns, choice, id);
    if (paid) return dlog(paid, `${who} pays for ${source.name}.`, "mana");
    const c = getBF(ns, iid);
    return c ? dlog(zMove(ns, iid, who, c.owner ?? who, "gy"), `${source.name}: ${who} sacrifices ${c.name}.`, "effect") : ns;
  },
  // SIMPLIFICATION: the rest goes to the bottom in the order it was in.
  impulse(ns, { controller: who, source, amount }, id) {
    const rest = ns[who].lib.slice(0, amount).filter(c => c.iid !== id);
    const moved = zMove(ns, id, who, who, "hand");
    return dlog({ ...moved, [who]: { ...moved[who], lib: [...moved[who].lib.slice(rest.length), ...rest] } }, `${source.name}: ${who} puts one card into their hand and the rest on the bottom.`, "effect");
  },
  payOrLose(ns, choice, id) {
    const { controller: who, source, amount } = choice;
    const paid = paidFor(ns, choice, id);
    return paid ? dlog(paid, `${who} pays for ${source.name}.`, "mana") : loseLife(ns, who, amount, source.name);
  },
  giveUpLand:(ns, { controller: who, source }, id) => dlog(zMove(ns, id, who, who, "gy"), `${source.name}: ${who} sacrifices ${getBF(ns, id).name}.`, "effect"),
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
  // -- Blue cards of Tempest --
  payForScript(ns, choice, id) {
    const paid = paidFor(ns, choice, id);
    const { controller: who, source, script, event } = choice;
    if (!paid) return ns;
    return script.aim ? askLater(paid, 'aimTrigger', { source, who, script, event }) : runScript(paid, script, { card: source, caster: who, targets: [], event });
  },
  exchangeWith(ns, { source, iid }, id) {
    const [first, second] = [getBF(ns, iid), getBF(ns, id)];
    return first && second ? checkDeath(dlog(exchange(ns, first, second), `${source.name}: ${first.name} and ${second.name} change sides.`, "effect")) : ns;
  },
  returnLand: (ns, { controller: who, source }, id) => dlog(zMove(ns, id, who, getBF(ns, id).owner ?? who, "hand"), `${source.name}: ${who} returns ${getBF(ns, id).name}.`, "effect"),
  fadeAway(ns, choice, id) {
    const { source, players, picks, left, creatures, controller: who } = choice;
    if (left !== null) return askLater(ns, 'fadeAway', { source, players, picks: [...picks, id], left: left - 1 });
    const paid = Number(id) ? paidFor(ns, choice, id) : ns;
    return askLater(paid && paid !== ns ? dlog(paid, `${who} pays {${id}} for ${source.name}.`, "mana") : ns, 'fadeAway', { source, players, picks, left: paid ? creatures - Number(id) : creatures });
  },
  cache(ns, { controller: who, source, where, picks }, id) {
    if (!where) return askLater(ns, 'cache', { source, who, where: id });
    const all = [...picks, id];
    if (all.length < 2 && ns[who].hand.length > 1) return askLater(ns, 'cache', { source, who, where, picks: all });
    const cards = all.map(iid => ns[who].hand.find(c => c.iid === iid));
    const { lib, hand } = ns[who];
    return dlog({ ...ns, [who]: { ...ns[who], hand: hand.filter(c => !cards.includes(c)), lib: where === "TOP" ? [...cards, ...lib] : [...lib, ...cards] } },
      `${source.name}: ${who} puts ${cards.length} card(s) on ${where === "TOP" ? "top" : "the bottom"} of their library.`, "effect");
  },
  intuition: (ns, { controller: who, source, left, picks }, id) => askLater(ns, 'intuition', { source, who, left: left - 1, picks: [...picks, id] }),
  intuitionGive(ns, { source, owner, options }, id) {
    const name = ns[owner].lib.find(c => c.iid === id).name;
    const moved = options.reduce((s, o) => zMove(s, o.id, owner, owner, o.id === id ? "hand" : "gy"), dlog(ns, `${source.name}: ${name} goes to ${owner}'s hand, and the rest to the graveyard.`, "effect"));
    return { ...moved, [owner]: { ...moved[owner], lib: shuffle(moved[owner].lib) } };
  },
  exileLands(ns, { controller: who, source, taken }, id) {
    const gone = id === "NONE" ? [] : ns[who].lib.filter(c => isLand(c) && (id === "ALL" || c.iid === id));
    const ns2 = gone.reduce((s, c) => zMove(s, c.iid, who, who, "exile"), ns);
    const n = taken + gone.length;
    if (id !== "NONE" && id !== "ALL") return askLater(ns2, 'exileLands', { source, who, taken: n });
    return dlog({ ...ns2, [who]: { ...ns2[who], lib: shuffle(ns2[who].lib) } }, `${source.name}: ${who} exiles ${n} land card(s) and shuffles.`, "effect");
  },
  ransack(ns, { controller: who, source, owner, left, under, top, sorting }, id) {
    const next = { source, who, owner, left: left.filter(iid => iid !== id), under, top };
    if (sorting) return askLater(ns, 'ransack', { ...next, top: [...top, id], sorting });
    return askLater(ns, 'ransack', id === "NONE" ? { ...next, sorting: true } : { ...next, under: [...under, id] });
  },
  foretell(ns, { controller: who, source }, id) {
    const foe = foeOf(who);
    const [top, ...rest] = ns[foe].lib;
    const text = `${source.name}: ${who} looks at the top card of ${foe}'s library and ${id === "BOTTOM" ? "puts it on the bottom" : "leaves it there"}.`;
    return dlog(id === "BOTTOM" ? { ...ns, [foe]: { ...ns[foe], lib: [...rest, top] } } : ns, text, "effect");
  },
  look: ns => ns,
  // -- Black cards of Tempest --
  exileUnless(ns, choice, id) {
    const { source, iid } = choice;
    const paid = paidFor(ns, choice, id);
    if (paid) return dlog(paid, `${choice.controller} pays for ${getBF(ns, iid)?.name ?? "the creature"} (${source.name}).`, "mana");
    const c = getBF(ns, iid);
    if (choice.bounce) return c ? dlog(zMove(ns, iid, c.controller, c.owner ?? c.controller, "hand"), `${source.name} returns ${c.name}.`, "effect") : ns;
    const gone = c ? dlog(zMove(ns, iid, c.controller, c.owner ?? c.controller, "exile"), `${source.name} exiles ${c.name} and itself.`, "effect") : ns;
    const owner = ["p", "o"].find(w => gone[w].gy.some(x => x.iid === source.iid));
    return owner ? zMove(gone, source.iid, owner, owner, "exile") : gone;
  },
  cannibalize(ns, { source, iids }, id) {
    const c = getBF(ns, id);
    const other = iids.find(iid => iid !== id);
    const gone = dlog(zMove(ns, id, c.controller, c.owner ?? c.controller, "exile"), `${source.name} exiles ${c.name}.`, "effect");
    return getBF(gone, other) ? dlog(addCounters(gone, other, "P1P1", 2), `${getBF(gone, other).name} gets two +1/+1 counters.`, "effect") : gone;
  },
  feed(ns, { controller: who, source }, id) {
    const prey = getBF(ns, id);
    const fed = prey ? dlog(zMove(ns, id, who, prey.owner ?? who, "gy"), `${source.name}: ${who} sacrifices ${prey.name}.`, "effect") : ns;
    return getBF(fed, source.iid) ? checkDeath(dlog(addCounters(fed, source.iid, "P1P1", prey ? 1 : -1), `${source.name} ${prey ? "gets" : "loses"} a +1/+1 counter.`, "effect")) : fed;
  },
  extinguish: (ns, { source }, type) => everyone(ns).filter(c => isCre(c) && isOfType(c, type))
    .reduce((s, c) => (getBF(s, c.iid) ? destroyIfAble(s, getBF(s, c.iid), source) : s), dlog(ns, `${source.name}: every ${type} is destroyed.`, "effect")),
  shedHand(ns, { controller: who, source, shed }, id) {
    const card = ns[who].hand.find(c => c.iid === id);
    if (!card) return ns;
    const lost = dlog(discardCard(ns, who, id, { cause: 'effect', sourceName: source.name }), `${source.name}: ${who} discards ${card.name}.`, "effect");
    return askLater(getBF(lost, source.iid) ? addCounters(lost, source.iid, "P1P1", 2) : lost, 'shedHand', { source, who, shed: shed + 1 });
  },
  cardToTop(ns, { controller: who, source }, id) {
    const card = ns[who].hand.find(c => c.iid === id);
    return dlog({ ...ns, [who]: { ...ns[who], hand: ns[who].hand.filter(c => c !== card), lib: [card, ...ns[who].lib] } }, `${source.name}: ${who} puts a card on top of their library.`, "effect");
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
    return paid ? dlog(paid, `${choice.controller} pays {W}{W} for ${choice.source.name}.`, "mana") : hurtEveryone(ns, isCre, numberOn(choice.source, 0, 1), choice.source);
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

/** Takes a blocker out of combat. What it blocked stays blocked (CR 509.1h). See isBlocked. */
export const stillBlocked = (state, iid) => outOfCombat({ ...state, turnState: { ...state.turnState, stayBlocked: [...(state.turnState.stayBlocked ?? []), ...blocksOf(state, iid)] } }, iid);

/** Battle Swap: whoever blocks one of these two attackers blocks the other one now. */
export function tradeBlockers(state, a, b) {
  const other = attId => ({ [a]: b, [b]: a })[attId] ?? attId;
  const swapped = blocks => Object.fromEntries(Object.entries(blocks ?? {}).map(([blId, att]) => [blId, Array.isArray(att) ? att.map(other) : other(att)]));
  const ns = { ...state, blockers: swapped(state.blockers), ...(state.alsoBlocks && { alsoBlocks: swapped(state.alsoBlocks) }),
    ...(state.turnState.stayBlocked && { turnState: { ...state.turnState, stayBlocked: state.turnState.stayBlocked.map(other) } }) };
  return Object.entries(ns.blockers).reduce((s, [blId, attId]) => (getBF(s, blId)?.blocking ? altered(s, blId, () => ({ blocking: attId })) : s), ns);
}

export const sworn = (state, who, iids) => ({ ...state, turnState: { ...state.turnState, martyrs: [...(state.turnState.martyrs ?? []).filter(m => m.who !== who), { who, iids: [...new Set(iids)] }] } });

/** What the answer to a question from above does, by the kind of the pendingChoice. The state no longer has the question. */
export const MORE_ANSWERS = {
  revealCount(ns, { controller: who, source, of, steps, aimed }, id) {
    const shown = revealable(ns, who, of).slice(0, Number(id)).map(c => c.name);
    const told = dlog(ns, `${source.name}: ${who} reveals ${shown.length ? shown.join(", ") : "no cards"}.`, "effect");
    return runScript(told, { steps, aim: source.aim }, { card: source, caster: who, targets: aimed, xVal: shown.length });
  },
  sacrificeAny(ns, { controller: who, source, of, steps, aimed, taken }, id) {
    if (id === "NONE") return runScript(ns, { steps, aim: source.aim }, { card: source, caster: who, targets: aimed, xVal: taken });
    const name = getBF(ns, id).name;
    const noted = { ...ns, turnState: { ...ns.turnState, sacrificedIids: [...(ns.turnState.sacrificedIids ?? []), id] } };
    return askLater(dlog(zMove(noted, id, who, who, "gy"), `${source.name}: ${who} sacrifices ${name}.`, "effect"), 'sacrificeAny', { source, who, of, steps, aimed, taken: taken + 1 });
  },
  takeBack: (ns, { controller: who, source, left }, id) => askLater(zMove(ns, id, who, who, "hand"), 'takeBack', { source, who, left: left - 1 }),
  persecute(ns, { source, from }, id) {
    const lost = ns[from].hand.filter(c => hasColor(c, id));
    const seen = dlog(ns, `${source.name} shows ${from}'s hand: ${ns[from].hand.map(c => c.name).join(", ") || "no cards"}.`, "effect");
    return lost.reduce((s, c) => dlog(discardCard(s, from, c.iid, { cause: 'effect', sourceName: source.name }), `${source.name}: ${from} discards ${c.name}.`, "effect"), seen);
  },
  searchLand(ns, { controller: who, source, to, left, may, tapped, land, named, creature, any, type, atMost, taken }, id) {
    const next = { source, who, to, may, tapped, land, named, creature, any, type, atMost };
    if (id === "NONE") return askLater(ns, 'searchLand', { ...next, left: 0, taken });
    const moved = zMove(ns, id, who, who, to);
    // Academy Rector can put an Aura onto the battlefield, and then it needs something to enchant.
    const asked = to === 'bf' && getBF(moved, id)?.subtype?.includes('Aura') ? askLater(moved, 'copyHost', { iid: id }) : moved;
    return askLater(tapped ? altered(asked, id, () => ({ tapped: true })) : asked, 'searchLand', { ...next, left: left - 1, taken: taken + 1 });
  },
  cleansing(ns, { controller: who, source, saved, waiting }, id) {
    if (id === "DONE") return askCleansing(ns, { source, saved, waiting: waiting.slice(1) });
    return askCleansing(loseLife(ns, who, 1, source.name), { source, saved: [...saved, id], waiting });
  },
  recall: (ns, choice, id) => askRecall(ns, { ...choice, left: choice.left - 1, picked: [...choice.picked, id] }),
  putFromHand(ns, { controller: who, source }, id) {
    const card = ns[who].hand.find(c => c.iid === id);
    return card ? zMove(dlog(ns, `${source.name}: ${who} puts ${card.name} onto the battlefield.`, "effect"), id, who, who, "bf") : ns;
  },
  lureBlock(ns, { source }, id) {
    return dlog(altered(ns, id, () => ({ mustBlock: source.iid })), `${source.name}: ${getBF(ns, id)?.name} has to block it this turn.`, "effect");
  },
  reap(ns, { controller: who, source, left, picked }, id) {
    if (id === "NONE") return ns;
    const card = ns[who].gy.find(c => c.iid === id);
    const back = dlog(zMove(ns, id, who, who, "hand"), `${source.name}: ${who} returns ${card?.name} to their hand.`, "effect");
    return askLater(back, 'reap', { source, who, left: left - 1, picked: [...picked, id] });
  },
  // -- Artifacts, lands and multicolor cards of Tempest --
  sculpt(ns, { source }, id) {
    const made = id === "COUNTER" ? addCounters(ns, source.iid, "P1P1", 1) : changedForGood(ns, source.iid, { layer: 6, addKeywords: [id] });
    return dlog(made, `${source.name} gets ${id === "COUNTER" ? "a +1/+1 counter" : id.replace("_", " ").toLowerCase()}.`, "effect");
  },
  echo(ns, { source, holder }, id) {
    const original = getBF(ns, id);
    if (!original) return ns;
    const values = { ...printedOf(original), ...original.copyValues };
    const made = createToken(ns, "echo", 1, holder, source.iid, { ...values, keywords: [...new Set([...(values.keywords ?? []), KEYWORDS.HASTE.id])] });
    const copies = made[holder].bf.slice(ns[holder].bf.length);
    return copies.reduce((s, c) => altered(s, c.iid, () => ({ exileAtNextEnd: true })), dlog(made, `${source.name}: ${holder} gets a copy of ${original.name}.`, "effect"));
  },
  lobotomy(ns, { source, owner }, id) {
    const named = ns[owner].hand.find(c => c.iid === id)?.name;
    if (!named) return ns;
    const found = ["gy", "hand", "lib"].flatMap(zone => ns[owner][zone].filter(c => c.name === named));
    const gone = found.reduce((s, c) => zMove(s, c.iid, owner, owner, "exile"), dlog(ns, `${source.name}: ${found.length} card(s) named ${named} are exiled.`, "effect"));
    return { ...gone, [owner]: { ...gone[owner], lib: shuffle(gone[owner].lib) } };
  },
  grimoire(ns, { source, owner, pair }, id) {
    const gone = zMove(ns, id, owner, owner, "exile");
    const other = pair.find(iid => iid !== id);
    const back = other ? zMove(gone, other, owner, owner, "hand") : gone;
    return dlog(back, `${source.name}: ${ns[owner].gy.find(c => c.iid === id)?.name} is exiled${other ? `, and ${ns[owner].gy.find(c => c.iid === other)?.name} goes to ${owner}'s hand` : ""}.`, "effect");
  },
  rack(ns, { controller: who, source, picked }, id) {
    if (id !== "NONE") return askLater(ns, 'rack', { source, who, picked: [...picked, id] });
    const back = picked.map(iid => ns[who].hand.find(c => c.iid === iid)).filter(Boolean);
    const taken = ns[who].lib.slice(0, back.length);
    return dlog({ ...ns, [who]: { ...ns[who], hand: [...ns[who].hand.filter(c => !picked.includes(c.iid)), ...taken], lib: [...back, ...ns[who].lib.slice(back.length)] } },
      `${source.name}: ${who} exchanges ${back.length} card(s) with the top of their library.`, "effect");
  },
  vhati(ns, { source, iid }, id) {
    const set = id === "POWER" ? { setPower: 1 } : { setToughness: 1 };
    return checkDeath(dlog(buffed(ns, iid, { layerDef: { layer: '7b', ...set } }), `${source.name}: ${getBF(ns, iid)?.name} has base ${id.toLowerCase()} 1 until end of turn.`, "effect"));
  },
  devour(ns, { controller: who, source, power, toughness }, id) {
    const food = getBF(ns, id);
    if (food) {
      const eaten = dlog(zMove(ns, id, who, food.owner ?? who, "gy"), `${source.name}: ${who} sacrifices ${food.name}.`, "effect");
      return askLater(eaten, 'devour', { source, who, power: power + getPow(food, ns), toughness: toughness + getTou(food, ns) });
    }
    if (!getBF(ns, source.iid)) return ns;
    const sized = changedForGood(ns, source.iid, { layer: '7b', setPower: power, setToughness: toughness });
    return checkDeath(dlog(sized, `${source.name} is ${power}/${toughness}.`, "effect"));
  },
  diamond(ns, { controller: who, source }, id) {
    if (id !== "NONE") return dlog(discardCard(ns, who, id, { cause: "effect", sourceName: source.name }), `${source.name} stays.`, "effect");
    return getBF(ns, source.iid) ? dlog(zMove(ns, source.iid, who, source.owner ?? who, "gy"), `${source.name} goes to the graveyard.`, "effect") : ns;
  },
  scroll(ns, { controller: who, source, cards, tgt, amount }, id) {
    const named = cards.find(c => c.iid === id)?.name;
    const shown = pickRandom(ns[who].hand);
    if (!shown) return ns;
    const told = dlog(ns, `${source.name}: ${who} names ${named} and reveals ${shown.name}.`, "effect");
    return shown.name === named ? burn(told, source, tgt, amount) : told;
  },
  sage(ns, { controller: who, source }, name) {
    const top = ns[who].lib.slice(0, 4);
    const told = dlog(ns, `${source.name}: ${who} names ${name} and reveals ${top.map(c => c.name).join(", ") || "nothing"}.`, "effect");
    return top.reduce((s, c) => zMove(s, c.iid, who, who, c.name === name ? "hand" : "gy"), told);
  },
  swapHoard(ns, { controller: who, source }, id) {
    if (id !== "YES") return ns;
    const held = ns[who].exile.filter(c => c.hoardedBy === source.iid);
    const hidden =ns[who].hand.reduce((s, c) => holdFaceDown(s, who, c.iid, source.iid, "hand"), ns);
    const taken = held.map(({ hoardedBy, faceDown, ...c }) => c);
    return dlog({ ...hidden, [who]: { ...hidden[who], hand: taken, exile: hidden[who].exile.filter(c => !held.some(h => h.iid === c.iid)) } }, `${source.name}: ${who} exchanges their hand.`, "effect");
  },
  boobyName(ns, { source }, name) {
    return dlog(altered(ns, source.iid, () => ({ trapName: name })), `${source.name}: ${name}.`, "effect");
  },
  oath(ns, { controller: who, source, measure }, id) {
    if (id === "NONE") return ns;
    if (measure === 'buried') return dlog(zMove(ns, id, who, who, "hand"), `${source.name}: ${who} returns a creature card.`, "effect");
    if (measure === 'life') return burn(ns, source, foeOf(who), 1);
    if (measure === 'hand') return drawD(ns[who].hand.reduce((s, c) => discardCard(s, who, c.iid, { cause: "effect", sourceName: source.name }), ns), who, 3);
    // Oath of Druids: the creature goes to the battlefield, and what was revealed before it to the graveyard.
    return runScript(ns, { steps: [{ op: 'digFor', find: 'creature', to: 'bf', rest: 'gy' }] }, { card: source, caster: who });
  },
  guild(ns, { controller: who, source, color }, id) {
    if (!color) return askLater(ns, 'guild', { source, who, color: id });
    return dlog(altered(ns, source.iid, () => ({ chosenColor: color, chosenType: id })), `${source.name}: ${COLOR_WORDS[color]} ${id}.`, "effect");
  },
  preacher(ns, { source, taker }, id) {
    const taken = changeControl(ns, id, taker, { grantorIid: source.iid, condition: "whileGrantorTapped" });
    return dlog(taken, `${source.name} takes control of ${getBF(taken, id)?.name}.`, "effect");
  },
  ...SECOND_ANSWERS,
};

// What those triggers do. See TRIGGER_RUNS, which has these too.
export const SECOND_RUNS = {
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
    const n = Math.min(numberOn(source, 1, 10), maxHandSize(s, who)) + numberOn(source, 0, 1) - s[who].hand.length;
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

/** Polymorph: `iid` is a copy of `model` from now on, for as long as it stays. */
export function polymorphed(state, source, iid, model) {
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
export const KEPT_BY_PLAYERS = ["handBonus", "binderIds", "mulls", "mulliganDecided"];

export const KEPT_BY_DUEL = new Set(["log", "ruleset", "oppArch", "castleMod", "dungeonMod", "over", "anteP", "anteO", "anteExtraP", "anteExtraO", "ownershipChanges", "manaTapSnapshot", "additionalCostSnapshot"]);

export function tradedPlaces(state) {
  const other = { p: "o", o: "p" };
  const turned = x => (typeof x === "string" ? other[x] ?? x : Array.isArray(x) ? x.map(turned) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [other[k] ?? k, turned(v)])) : x);
  const ns = Object.fromEntries(Object.entries(state).map(([k, v]) => [other[k] ?? k, KEPT_BY_DUEL.has(k) ? v : turned(v)]));
  for (const who of ["p", "o"]) ns[who] = { ...ns[who], ...Object.fromEntries(KEPT_BY_PLAYERS.map(key => [key, state[who][key]])) };
  return { ...ns, manaTapSnapshot: null, additionalCostSnapshot: null };
}
