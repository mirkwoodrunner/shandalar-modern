// src/engine/core/combat.js
// Combat: banding, blocking and dealing combat damage.
// Part of DuelCore: see docs/DUELCORE_SPLIT_PLAN.md. Code outside src/engine imports from DuelCore.js.

import { addCounters, boosted, raised, canBlockDuel, checkDeath, checkWinConditions, consumeCreatureDamageShields, destroyPermanent, dlog, dmgWithShield, getBF, getPow, getTou, hurt, isProtectedFromSource, isTraitor, noteHit, settled, spiritLinkGain } from './state.js';
import { createPendingChoice, emitEvent, processTriggerQueue, triggerDamage } from './triggers.js';
import { everyone, hasColor, hasKw, isArt, isCre, isLegendary } from './cardTypes.js';
import KEYWORDS from '../../data/keywords.js';
import { altered, foeOf, gearOf, turnUp } from '../DuelCore.js';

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
export function getBandMemberIds(ns, attId) {
  const att = ns.attackers.includes(attId) ? getBF(ns, attId) : null;
  const bandId = att ? att.bandId : ns.turnState?.bandOf?.[attId];
  if (!bandId) return [attId];
  return ns.attackers.filter(id => getBF(ns, id)?.bandId === bandId);
}

// Two-Headed Giant of Foriys: "This creature can block an additional creature each combat." The first creature that
// it blocks is in `blockers`, like everybody's, and the others are a list in `alsoBlocks`, which only exists if there are any.
// Three-Headed Cyclops: "can block up to two additional creatures."
// High Ground gives one more to all of its controller's creatures, and Mounted Archers get one more for each {W}.
export const mostBlocks = (card, state = null) => (card.abilitiesLost ? 1 : 1 + (card.blocksMore ?? (/this creature can block an additional creature(?! this turn)/i.test(card.text ?? '') ? 1 : 0)))
  + (card.eotBuffs ?? []).reduce((sum, b) => sum + (b.blocksMore ?? 0), 0) + (state?.[card.controller]?.bf.filter(c => c.teamBlocksMore && !c.abilitiesLost).length ?? 0);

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
export function getBlockerRecipients(ns, bl) {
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
export function strike(state, from, to, amount) {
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
  return { state: emitEvent(ns, { type: 'ON_DAMAGE_DEALT', payload: { sourceId: from.iid, targetId: to.iid, targetController: w, amount: dealt, combat: true } }), dealt };
}

/** An unblocked attacker deals its damage to the player, or to a creature instead (Soltari Guerrillas, once for each time it was asked to). */
function hitUnblocked(ns, att, who, amount) {
  const plan = att.eotBuffs?.find(b => b.strikesInstead);
  const prey = plan && getBF(ns, plan.strikesInstead);
  if (!prey) return hurt(ns, who, amount, att.name, { sourceIid: att.iid, sourceType: 'creature', combat: true, unblocked: true });
  const spent = altered(dlog(ns, `${att.name} strikes ${prey.name} instead of ${who}.`, 'combat'), att.iid, c => ({ eotBuffs: c.eotBuffs.filter(b => b !== plan) }));
  return isProtectedFromSource(prey, att, ns) ? spent : strike(spent, att, prey, amount).state;
}

export function getEffectiveBlockers(ns, attId) {
  return [...ns.p.bf, ...ns.o.bf].filter(c => getBlockerRecipients(ns, c).includes(attId));
}

// Whether this attacker is blocked. It stays so when everything that blocked it has left combat (CR 509.1h).
// `blockers` still has those, except a Ydwen Efreet that lost its coin flip: what it blocked becomes unblocked.
export function isBlocked(ns, attId) {
  return Boolean(ns.turnState?.stayBlocked?.includes(attId)) || allBlocks(ns).some(([, iid]) => iid === attId || getBandMemberIds(ns, iid).includes(attId)) || getEffectiveBlockers(ns, attId).length > 0;
}

export const needsToDie = (c, ns) => Math.max(0, getTou(c, ns) - (c.damage || 0));

// The blockers in the order an attacker damages them if nobody chooses. The one
// that needs the least to die comes first, so the attacker kills as many as it
// can (CR 510.1c lets its controller divide the damage). On a tie the more
// expensive creature comes first. SYSTEMS.md S5.
export const orderBlockersForDamage = (ns, blockers) =>
  [...blockers].sort((a, b) => needsToDie(a, ns) - needsToDie(b, ns) || (b.cmc || 0) - (a.cmc || 0));

// Lethal damage to one of `takers` after the other. All of it is assigned (CR 510.1c, d), so the last one takes the rest.
export function shareInTurn(damage, takers) {
  let left = Math.max(0, damage);
  return Object.fromEntries(takers.map(({ iid, lethal }, i) => {
    const share = i === takers.length - 1 ? left : Math.min(left, lethal);
    left -= share;
    return [iid, share];
  }));
}

export const asTakers = (ns, creatures) => creatures.map(c => ({ iid: c.iid, lethal: needsToDie(c, ns) }));

// How much of its combat damage `from` deals to each of `recipients`, by iid: what somebody chose, or else in turn.
export const divideDamage = (ns, from, recipients) => ns.turnState?.combatDamageShares?.[from.iid] ?? shareInTurn(getPow(from, ns), asTakers(ns, recipients));

export const blockedCreatures = (ns, bl) => getBlockerRecipients(ns, bl).map(iid => getBF(ns, iid)).filter(Boolean);

// What every blocker deals to the creatures it blocks. All damage of a step is dealt at once, so this is worked out before any of it.
export const blockerShares = ns => Object.fromEntries([...ns.p.bf, ...ns.o.bf].map(bl => [bl.iid, blockedCreatures(ns, bl)])
  .filter(([, blocked]) => blocked.length).map(([iid, blocked]) => [iid, divideDamage(ns, getBF(ns, iid), blocked)]));

// Asks `controller` how `from` divides its damage among `recipients`. The answer is RESOLVE_CHOICE with `shares`. Any
// division will do, also all of it to one of them (CR 510.1c, d, 702.22j, k). The one option is what happens in turn.
export function askDivision(ns, from, recipients, controller, kind) {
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
export const isDivision = (shares, { recipients, damage }) => Object.keys(shares).length === recipients.length
  && recipients.every(({ iid }) => Number.isInteger(shares[iid]) && shares[iid] >= 0)
  && Object.values(shares).reduce((a, b) => a + b, 0) === damage
  && (!recipients.some(r => r.player && shares[r.iid] > 0) || recipients.every(r => r.player || shares[r.iid] >= r.lethal));

export const isGaseous = c => c.enchantments?.some(e => e.mod?.gaseousForm);

export const dealsNone = c => isGaseous(c) || c.preventCombatDamageDealt || (c.dealsNoCombatDamage && !c.abilitiesLost) ||!!c.enchantments?.some(e => e.mod?.preventCombatDamageBySelf);

// "Bands with other [quality]" (CR 702.22b), by the quality. A creature has it from its own text (`bandsWithOther`, Wolves
// of the Hunt) or from a land of its controller that names its color (`bandsLegends`, Cathedral of Serra and its like).
export const BAND_QUALITIES = { legends: c => isCre(c) && isLegendary(c), wolves: c => c.name === "Wolves of the Hunt" };

export const bandsWithOther = (c, quality, state) => BAND_QUALITIES[quality](c) && !c.eotBuffs?.some(b => b.noBandsWithOther)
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
export function getNextDamageChoice(ns, firstStrike) {
  const strikesFirst = c => (firstStrike ? Boolean(hasKw(c, KEYWORDS.FIRST_STRIKE.id, ns)) : Boolean(ns.turnState?.struckFirst?.includes(c.iid)));
  const deals = c => isCre(c) && getPow(c, ns) > 0 && !dealsNone(c) && strikesFirst(c) === firstStrike;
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
    // Defensive Formation: "Rather than the attacking player, you assign the combat damage of each creature attacking you."
    const formation = ns[defender].bf.some(c => c.assignsAttackDamage && !c.abilitiesLost);
    if (formation || shareDamage(blockers)) choice = askDivision(ns, att, asTakers(ns, blockers), defender, 'bandAttackerDamageOrder');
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
export const currentFights = ns => everyone(ns).filter(isCre).flatMap(bl => getBlockerRecipients(ns, bl).map(attId => ({ blId: bl.iid, attId })));

export function resolveCombat(s) {
let ns = s;
// Carrying on after the pause between the two damage steps.
if (ns.turnState?.betweenStrikes) ns = { ...ns, turnState: { ...ns.turnState, betweenStrikes: false } };
if (!ns.attackers.length) {
  if (ns.turnState?.firstStrikeDealt) ns = { ...ns, turnState: { ...ns.turnState, firstStrikeDealt: false, struckFirst: undefined } };
  return ns;
}

if (ns.fogActive) {
ns = { ...ns, turnState: { ...ns.turnState, firstStrikeDealt: false, struckFirst: undefined } };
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
// Who strikes now doesn't strike again, whatever happens to first strike before the second step (CR 702.7c).
const struckFirst = !anyFirstStrike ? ns.turnState.struckFirst ?? []
  : ns.attackers.flatMap(attId => [getBF(ns, attId), ...getEffectiveBlockers(ns, attId)])
    .filter(c => c && hasKw(c, KEYWORDS.FIRST_STRIKE.id, ns)).map(c => c.iid);
if (anyFirstStrike) ns = { ...ns, turnState: { ...ns.turnState, struckFirst } };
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
  (!!recipient.preventDamageFromWalls && source.subtype?.includes('Wall')) || (!!recipient.takesNoCombatDamage && !recipient.abilitiesLost); // Fog Bank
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
    ns = hitUnblocked(ns, att, defW, ap);
    if (hasLifelink) ns = hurt(ns, actrl, -raised(ns, att.iid, ap), att.name, { sourceIid: att.iid, sourceType: 'creature', combat: true });
    // Merchant Ship: "Whenever this creature attacks and isn't blocked, you gain 2 life."
    // Adapted from Card-Forge/forge (m/merchant_ship.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    if (att.unblockedAttackGainLife) ns = triggerDamage(ns, att, actrl, actrl, -att.unblockedAttackGainLife);
  }
} else {
  // Outmaneuver: this one deals its damage to the player, and its blockers still deal theirs to it.
  const past = Boolean(att.eotBuffs?.some(b => b.asUnblocked));
  let rem = past ? 0 : ap;
  const shares = past ? {} : divideDamage(ns, att, blockers);
  if (past && !dealsNone(att) && attFS) ns = hitUnblocked(ns, att, defW, ap);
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
// Both players can act between the two damage steps (CR 510.4). The next ADVANCE_PHASE carries on.
if (anyFirstStrike) return { ...ns, turnState: { ...ns.turnState, firstStrikeDealt: true, betweenStrikes: true } };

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
const attFS = struckFirst.includes(att.iid);

if (!isBlocked(ns, attId)) {
  if (!dealsNone(att) && !attFS) {
    ns = hitUnblocked(ns, att, defW, ap);
    if (hasLifelink) ns = hurt(ns, actrl, -raised(ns, att.iid, ap), att.name, { sourceIid: att.iid, sourceType: 'creature', combat: true });
    // Merchant Ship: "Whenever this creature attacks and isn't blocked, you gain 2 life."
    // Adapted from Card-Forge/forge (m/merchant_ship.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    if (att.unblockedAttackGainLife) ns = triggerDamage(ns, att, actrl, actrl, -att.unblockedAttackGainLife);
  }
} else {
  const past = Boolean(att.eotBuffs?.some(b => b.asUnblocked)); // Outmaneuver
  let rem = past ? 0 : ap;
  const shares = past ? {} : divideDamage(ns, att, blockers);
  if (past && !dealsNone(att) && !attFS) ns = hitUnblocked(ns, att, defW, ap);
  for (const bl of blockers) {
    const bpForAtt = regBlockerShares[bl.iid]?.[attId] ?? 0;
    const dbl = shares[bl.iid] ?? 0;
    const blFS = struckFirst.includes(bl.iid);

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
ns = { ...ns, turnState: { ...ns.turnState, lastBlocks: currentFights(ns), combatDamageShares: {}, firstStrikeDealt: false, struckFirst: undefined, foughtIids: [...(ns.turnState.foughtIids ?? []), ...ns.attackers, ...Object.keys(ns.blockers)], lastAttackers: ns.attackers }, attackers:[], blockers:{}, ...(ns.alsoBlocks && { alsoBlocks: {} }) };
for (const w of ["p","o"]) ns = { ...ns, [w]: { ...ns[w], bf: ns[w].bf.map(c => ({ ...c, attacking:false, blocking:null })) } };
return ns;
}

// Runs once combat damage has actually resolved (resolveCombat returned with
// no pendingChoice) -- shared by advPhase's normal COMBAT_DAMAGE transition
// and by RESOLVE_CHOICE, which re-invokes resolveCombat after storing a
// answer about dividing damage and must run these same post-steps once no
// further choice is pending.
export function finishCombatDamagePostSteps(ns) {
  // ON_DAMAGE_DEALT triggers (El-Hajjaj, "whenever this creature deals damage,
  // you gain that much life") are queued by emitEvent() calls inside
  // resolveCombat() but were never actually processed anywhere -- this is the
  // first card needing that queue drained. Safe to add unconditionally: no
  // pre-existing triggeredAbilities entry keys off ON_DAMAGE_DEALT (Sengir
  // Vampire's counter uses a separate hardcoded ON_CREATURE_DIES path).
  ns = processTriggerQueue(ns);
  // Between the two damage steps combat isn't over. The first one can still have ended the duel.
  if (ns.turnState.betweenStrikes) {
    const win = checkWinConditions(ns);
    return win && !ns.over ? { ...ns, over: { winner: win.winner, reason: win.reason } } : ns;
  }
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
