// src/engine/core/upkeep.js
// Upkeep: what happens then, what it costs, and what the player is asked.
// Part of DuelCore: see docs/DUELCORE_SPLIT_PLAN.md. Code outside src/engine imports from DuelCore.js.

import { altered, applyOvergrowthTap, askLater,attachKudzu, duelReducer, foeOf, gainsLife, kudzuHosts, shuffle, worstLandToLose } from '../DuelCore.js';
import { makesNoMana } from './lands.js';
import { auraNumber, numberOn } from './numbers.js';
import { recolorAtRandom, sleepsBy } from './turn.js';
import { auraCard, createPendingChoice, stacksTriggers, tawnosCoffinReturn, trigger } from './triggers.js';
import { manaFor, addCounters, changeControl,checkControlGrants, checkDeath, destroyLand, destroyPermanent, discardCard, dlog, getBF, getPow, getTou, hurt, hurtCreature, hurtEveryone, isProtectedFromSource, loseLife, noteDestroyed, recomputeTypeEffects, settled, tapPermanent, withoutAuraCard, zMove } from './state.js';
import { everyone, hasColor, hasKw, inferSourceType, isArt, isCre, isLand, isLandOf } from './cardTypes.js';
import KEYWORDS from '../../data/keywords.js';
import { canPay, parseMana, payMana, reflectedColor, tapPain } from './mana.js';

/** What a loss and a gain of life at the same time come to. */
export const swungLife = (state, who, amount, card) => (amount > 0 ? gainsLife(state, who, amount, card) : loseLife(state, who, -amount, card.name));

export const weakestOf = (s, creatures) => creatures.reduce((a, b) => (getPow(b, s) + getTou(b, s) < getPow(a, s) + getTou(a, s) ? b : a));

// Lord of the Pit: what its controller, whose upkeep it is, can sacrifice to it.
export const pitVictims = (s, lordIid) => s[s.active].bf.filter(c => isCre(c) && c.iid !== lordIid);

export function pitDevours(state, creature) {
  const w = state.active;
  const ns = { ...state, turnState: { ...state.turnState, sacrificedIids: [...(state.turnState.sacrificedIids || []), creature.iid] } };
  return dlog(zMove(ns, creature.iid, w, w, "gy"), `Lord of the Pit devours ${creature.name}.`, "death");
}

// Erhnam Djinn: "target non-Wall creature an opponent controls gains forestwalk until your next upkeep."
export const erhnamTargets = (s, djinn) => s[s.active === "p" ? "o" : "p"].bf
  .filter(c => isCre(c) && !c.subtype?.includes("Wall") && !isProtectedFromSource(c, djinn, s));

export function grantForestwalk(state, creature, who) {
  const w = creature.controller;
  const ns = { ...state, [w]: { ...state[w], bf: state[w].bf.map(c => c.iid === creature.iid
    ? { ...c, eotBuffs: [...(c.eotBuffs || []), { keywords: [KEYWORDS.FORESTWALK.id], until: who }] } : c) } };
  return dlog(ns, `Erhnam Djinn grants forestwalk to ${creature.name}.`, "effect");
}

// The Abyss: the nonartifact creatures of the player whose upkeep it is that it can target.
export const abyssTargets = (s, abyss) => s[s.active].bf.filter(c => isCre(c) && !isArt(c) && !isProtectedFromSource(c, abyss, s));

export function abyssDestroys(state, creature) {
  if (hasKw(creature, KEYWORDS.INDESTRUCTIBLE.id, state)) return dlog(state, `${creature.name} is indestructible.`, "effect");
  const w = creature.controller;
  return dlog(zMove(noteDestroyed(state, creature, everyone(state).find(c => c.name === "The Abyss")), creature.iid, w, w, "gy"), `The Abyss destroys ${creature.name} (can't be regenerated).`, "death");
}

// The upkeep abilities of one permanent, in three parts: what Energy Flux gives it (here), what its
// auras do (auraUpkeep) and its own (ownUpkeep). See upkeepAbilities.
// The Tabernacle at Pendrell Vale: "All creatures have 'At the beginning of your upkeep, destroy this creature unless
// you pay {1}.'" Two of them ask for {2} at once.
export function tabernacleUpkeep(ns, w, c) {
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

export function fluxUpkeep(ns, w, c) {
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

export function auraUpkeep(ns, w, c) {
// Farmstead: "Enchanted land has 'At the beginning of your upkeep, you may pay
// {W}{W}. If you do, you gain 1 life.'" Checked via the attached aura's name
// rather than the land's own card.upkeep field.
// Adapted from Card-Forge/forge (f/farmstead.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
const farmsteadAura = c.enchantments?.find(e => e.name === "Farmstead");
if (w === ns.active && isLand(c) && farmsteadAura) {
  if (w === "o") {
    const paid = aiPaysUpkeep(ns, "WW", { spare: 2 });
    if (paid) {
      ns = hurt(paid, "o", -auraNumber(c, "Farmstead", 0, 1), "Farmstead", { sourceIid: farmsteadAura.iid, sourceType: 'enchantment' });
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
  for (const curseAura of curses) ns = hurt(ns, w, numberOn(curseAura.cardData, 0, 1), curseAura.name,{ sourceIid: curseAura.iid, sourceType: 'enchantment' });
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
    const leak = auraNumber(c, "Power Leak", 0, 2);
    const x = Array.from({ length: leak }, (_, i) => leak - i).find(n => aiPaysUpkeep(ns, String(n), { spare: 2 })) ?? 0;
    if (x) ns = dlog(aiPaysUpkeep(ns, String(x), { spare: 2 }), `Power Leak: opponent pays {${x}}.`, "mana");
    if (x < leak) ns = hurt(ns, "o", leak - x, "Power Leak",{ sourceIid: powerLeakAura.iid, sourceType: 'enchantment' });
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
    const price = auraNumber(c, "Erosion", 0, 1);
    const paid = aiPaysUpkeep(ns, "1", { spare: ns.o.life > price ? 2 : 0 });
    if (paid) {
      ns = dlog(paid, "Erosion: opponent pays {1}.", "mana");
    } else if (ns.o.life > price) {
      ns = hurt(ns, "o", price, "Erosion",{ sourceIid: erosionAura.iid, sourceType: 'enchantment' });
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

export function ownUpkeep(ns, w, c) {
// Echo (CR 702.30): pay it at the first upkeep after the permanent came under this player's control, or sacrifice it.
if (w === ns.active && c.echo && c.echoSeenBy !== w && getBF(ns, c.iid) && !c.abilitiesLost) {
  ns = altered(ns, c.iid, () => ({ echoSeenBy: w }));
  const echoing = getBF(ns, c.iid);
  ns = w === "o"
    ? settleUpkeepCost(ns, w, echoing, c.echo, true)
    : queueUpkeepChoice(ns, { cardName: c.name, handlerKey: "sacrificeUnlessPaid", iid: c.iid, upkeepCost: c.echo, echo: true });
  if (!getBF(ns, c.iid)) return ns;
}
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
  const dmg = Math.max(0, numberOn(c, 0, 4) - handSize);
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
case "sacrificeUnless_1U":    // School of Piranha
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
case "sacrificeUnless_GG":    // Child of Gaea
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
case "punishmentUpkeep": ns = swungLife(ns, ns.active, [..."WUBRG"].filter(color => ns[ns.active].bf.some(x => hasColor(x, color))).length - numberOn(c, 0, 4), c); break;
// Manaddiction, at the beginning of each opponent's upkeep. See the untap step.
case "manaddictionUpkeep": if (w !== ns.active) ns = swungLife(ns, ns.active, (ns.turnState.tappedBasics ?? 0) - numberOn(c, 0, 4), c); break;
// White Doom, at the beginning of each player's upkeep.
case "whiteDoomUpkeep": {
  const n = ns[ns.active].bf.filter(x => hasColor(x, "W")).length;
  if (n) ns = loseLife(ns, ns.active, n * numberOn(c, 0, 1), c.name);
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
for (const who of [w, foeOf(w)]) if (ns[who].bf.some(x => isLandOf(x, "Plains"))) ns = gainsLife(ns, who, numberOn(c, 0, 1), c);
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
    if (w === "p") {
      ns = askLater(ns, 'searchLand', { source: c, who: w, to: "hand", left: numberOn(c, 0, 3), may: true });
      break;
    }
    const basics = ns[w].lib.filter(lc => isLand(lc) && lc.subtype?.startsWith("Basic"));
    const fetched = basics.slice(0, numberOn(c, 0, 3));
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
    ns = hurt(ns, "o", -numberOn(c, 0, 1), c.name, { sourceIid: c.iid, sourceType: 'enchantment' });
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
  if (hunger >= numberOn(c, 0, 5)) {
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
  const need = numberOn(c, 0, 2);
  if (w === "o") {
    if (paIslands.length >= need) {
      for (const isl of paIslands.slice(0, need)) ns = zMove(ns, isl.iid, w, w, "gy");
      ns = dlog(ns, `Psychic Allergy: opponent sacrifices ${need} Islands.`, "effect");
    } else {
      ns = zMove(ns, c.iid, w, w, "gy");
      ns = dlog(ns, `Psychic Allergy sacrificed -- could not sacrifice ${need} Islands.`, "death");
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
    const toll = numberOn(c, 0, 2);
    if (ns.o.life > toll) {
      ns = hurt(ns, "o", toll, "Season of the Witch", { sourceIid: c.iid, sourceType: inferSourceType(c) });
      ns = dlog(ns, `Season of the Witch: opponent pays ${toll} life.`, "effect");
    } else {
      ns = zMove(ns, c.iid, w, w, "gy");
      ns = dlog(ns, `Season of the Witch sacrificed -- could not pay ${toll} life.`, "death");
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
export const OUTLIVES_SOURCE = new Set([
  "selfDamage1", "blackVise", "rackUpkeep", "ivoryTower", "karmaUpkeep", "healthUpkeep", "landTax",
  "erhnamsUpkeep", "powerSurgeUpkeep", "theFallenUpkeep", "lordsUpkeep", "takklemaggotPingerUpkeep", "demonTollUpkeep", "greatTollUpkeep", "whiteDoomUpkeep", "punishmentUpkeep", "manaddictionUpkeep", "meemiesUpkeep", "fidgetUpkeep",
  "Copper Tablet", "Storm World", "The Abyss", "Feedback", "Wanderlust", "Warp Artifact", "Cursed Land",
]);

// One upkeep ability. part: 'flux', 'aura' (then `aura` is its iid) or 'own'. host is the permanent as it was when this triggered.
export function resolveUpkeep(state, { part, side, host, aura }) {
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
export function upkeepAbilities(state) {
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

// Small handlerKey-keyed registry for pendingUpkeepChoice, mirroring the
// CARD_HANDLERS pattern in cardHandlers.js. pendingUpkeepChoice always holds
// the front slot of the queue; pendingUpkeepChoiceQueue holds any additional
// choices queued in the same untap step. Add an entry here for every new
// handlerKey queued via queueUpkeepChoice -- do not add another hardcoded
// UPKEEP_CHOICE_RESOLVE branch.
export const UPKEEP_CHOICE_HANDLERS = {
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
      return hurt(ns, owner, -auraNumber(getBF(ns, choice.iid), "Farmstead", 0, 1), "Farmstead",farmsteadAura ? { sourceIid: farmsteadAura.iid, sourceType: 'enchantment' } : null);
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
        return hurt(s, owner, auraNumber(getBF(s, choice.iid), "Erosion", 0, 1), "Erosion",erosionAura ? { sourceIid: erosionAura.iid, sourceType: 'enchantment' } : null);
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
    resolve(s, { iids, cardName, left = 1 }, action) {
      const card = getBF(s, iids.includes(action.choice) ? action.choice : iids[0]);
      if (!card) return s;
      const ns = UPKEEP_CHOICE_HANDLERS.optionalUntap.resolve(s, { iid: card.iid, cardName: card.name }, { choice: "UNTAP" });
      const rest = iids.filter(iid => iid !== card.iid);
      return left > 1 && rest.length ? queueUpkeepChoice(ns, { cardName, handlerKey: "untapOne", iids: rest, left: left - 1 }) : ns;
    },
  },
  // Storage Matrix: action.choice is the type that untaps. Winter Orb and its like may then allow only so many of it.
  matrix: {
    resolve(s, { iids, caps }, action) {
      const is = { artifact: isArt, creature: isCre, land: isLand }[action.choice];
      const chosen = is ? iids.filter(iid => getBF(s, iid) && is(getBF(s, iid))) : [];
      if (chosen.length > caps[action.choice]) return queueUpkeepChoice(s, { cardName: "Storage Matrix", handlerKey: "untapOne", iids: chosen, left: caps[action.choice] });
      return chosen.reduce((ns, iid) => UPKEEP_CHOICE_HANDLERS.optionalUntap.resolve(ns, { iid, cardName: getBF(ns, iid).name }, { choice: "UNTAP" }), s);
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
      return hurt(ns, owner, -numberOn(laSrc, 0, 1), choice.cardName, { sourceIid: laSrc.iid, sourceType: 'enchantment' });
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
      return hurt(s, owner, auraNumber(getBF(s, choice.iid), "Curse Artifact", 0, 2), "Curse Artifact",caSrc ? { sourceIid: caSrc.iid, sourceType: 'enchantment' } : null);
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
        options: Array.from({ length: Math.min(totalMana, auraNumber(getBF(s, choice.iid), "Power Leak", 0, 2)) + 1 }, (_, n) => ({ id: String(n), label: `Pay ${n}` })),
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
        const need = numberOn(getBF(s, choice.iid), 0, 2);
        if (islands.length < need) return s;
        let ns = s;
        for (const isl of islands.slice(0, need)) ns = zMove(ns, isl.iid, owner, owner, "gy");
        return dlog(ns, `Psychic Allergy: sacrifices ${need} Islands.`, "effect");
      }
      return dlog(zMove(s, choice.iid, owner, owner, "gy"), "Psychic Allergy sacrificed.", "death");
    },
  },
  // Season of the Witch: "sacrifice this enchantment unless you pay 2 life."
  // choice.iid is the enchantment itself.
  seasonOfTheWitchUpkeep: {
    resolve(s, choice, action) {
      const owner = s.p.bf.some(c => c.iid === choice.iid) ? 'p' : 'o';
      const swSrc = getBF(s, choice.iid);
      const toll = numberOn(swSrc, 0, 2);
      if (action.choice === "PAY_LIFE" && s[owner].life > toll) {
        return hurt(s, owner, toll,choice.cardName, swSrc ? { sourceIid: swSrc.iid, sourceType: 'enchantment' } : null);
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
        const need = numberOn(getBF(s, choice.iid), 0, 2);
        if (lands.length < need) return s;
        let ns = s;
        for (const l of lands.slice(0, need)) ns = zMove(ns, l.iid, owner, owner, "gy");
        ns = dlog(ns, `Worms of the Earth: sacrifices ${need} lands.`, "effect");
        return zMove(ns, choice.iid, getBF(ns, choice.iid)?.controller ?? owner, getBF(ns, choice.iid)?.controller ?? owner, "gy");
      }
      if (action.choice === "TAKE_DAMAGE") {
        const wSrc = getBF(s, choice.iid);
        let ns = hurt(s, owner, numberOn(wSrc, 1, 5), choice.cardName,wSrc ? { sourceIid: wSrc.iid, sourceType: 'enchantment' } : null);
        return zMove(ns, choice.iid, wSrc?.controller ?? owner, wSrc?.controller ?? owner, "gy");
      }
      return dlog(s, "Worms of the Earth remains on the battlefield.", "info");
    },
  },
};

// Rohgahh of Kher Keep: taps Rohgahh and every creature the same controller
// controls named "Kobolds of Kher Keep", then transfers control of all of
// them to the opponent. Without a controlGrant: this is a one-time,
// non-reverting transfer, matching the printed text.
// Adapted from Card-Forge/forge (r/rohgahh_of_kher_keep.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
export function rohgahhTapAndTransfer(state, owner, rohgahhIid) {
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
export function aiManaColors(c, s) {
  if (c.tapped) return "";
  if (isLand(c)) {
    if (c.landTypeOverride) return { Plains: "W", Island: "U", Swamp: "B", Mountain: "R", Forest: "G" }[c.landTypeOverride];
    // Maze of Ith and Safe Haven, for example, make no mana.
    return c.produces?.join("") ?? (c.activated || c.activatedAbilities ? "" : "C");
  }
  if (isCre(c) && c.summoningSick) return "";
  switch (c.activated?.effect) {
    case "addMana": return manaFor(c, s);
    case "addManaAny": return "WUBRG";
    case "addManaReflected": return reflectedColor(s, "o") || "";
    default: return "";
  }
}

// Pays an upkeep cost for the AI, or returns null if it can't. Mana has just burned, so
// the AI taps for the cost here, while the player gets a prompt and taps lands first.
// `spare` is how many lands have to stay untapped, for a cost that isn't worth a whole
// turn. `landsOnly` keeps its artifacts and creatures out of it.
export function aiPaysUpkeep(state, cost, { spare = 0, landsOnly = false } = {}) {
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
  const pain = tapPain(state, "o", state.o.bf.filter(c => !c.tapped && s.o.bf.some(x => x.iid === c.iid && x.tapped)).map(c => c.iid));
  if (pain && pain >= state.o.life) return null;
  return { ...s, o: { ...s.o, mana: payMana(s.o.mana, cost) } };
}

// Pays a permanent's upkeep cost, or applies what happens if it isn't paid: Demonic
// Hordes taps and costs its controller a land, any other permanent is sacrificed.
export function settleUpkeepCost(s, who, card, cost, pay) {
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
export function sacrificeLandOfOpponentsChoice(s, who, card) {
  const lands = s[who].bf.filter(isLand);
  if (!lands.length) return s;
  if (who === "o" && lands.length > 1) {
    return queueUpkeepChoice(s, { cardName: card.name, handlerKey: "chooseOpponentsLand", iid: card.iid });
  }
  const land = worstLandToLose(lands);
  return dlog(zMove(s, land.iid, who, who, "gy"), `${card.name}: ${land.name} is sacrificed.`, "death");
}

export function resolveUpkeepCost(s, choice, action) {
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
export function queueUpkeepChoice(state, choice) {
  if (!state.pendingUpkeepChoice) return { ...state, pendingUpkeepChoice: choice };
  return { ...state, pendingUpkeepChoiceQueue: [...state.pendingUpkeepChoiceQueue, choice] };
}
