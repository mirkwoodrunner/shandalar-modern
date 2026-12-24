// src/session/cardSupport.js
// Which cards a hosted duel can offer the player, and what each may be aimed at.
//
// This only narrows what is offered, from the card's printed text. DuelCore
// still judges every play. A deck with anything not listed here is refused at
// the start instead of getting stuck halfway through a duel.

import { hasKw, isArt, isCre, isEnch, isLand, isProtectedFromSource } from '../engine/DuelCore.js';
import { PHASE, PHASE_SEQUENCE } from '../engine/phases.js';
import { KEYWORDS } from '../data/keywords.js';
import { abilityMana, canTap, isCostlyMana } from './mana.js';

const both = s => [...s.o.bf, ...s.p.bf];
const iids = cards => cards.map(c => c.iid);
const creatures = (s, card, where = () => true) =>
  iids(both(s).filter(c => isCre(c) && where(c) && !isProtectedFromSource(c, card, s)));
const permanents = (s, card, where = () => true) =>
  iids(both(s).filter(c => where(c) && !isProtectedFromSource(c, card, s)));

/** Each kind of target, as the iids and players it allows right now. */
const TARGETS = {
  none: () => null,
  any: (s, card) => ['o', 'p', ...creatures(s, card)],
  player: () => ['o', 'p'],
  creature: (s, card) => creatures(s, card),
  // An Aura says what it goes on: a creature, or a Wall, a land, an artifact, an enchantment.
  enchantable: (s, card) => {
    const kind = card.text.match(/^Enchant (.+)/)?.[1] ?? 'creature';
    const fits = { Wall: c => isCre(c) && c.subtype?.includes('Wall'), land: isLand, artifact: isArt, enchantment: isEnch,
      'creature you control': c => isCre(c) && c.controller === 'p' }[kind] ?? isCre;
    return permanents(s, card, fits);
  },
  tappedCreature: (s, card) => creatures(s, card, c => c.tapped),
  // Terror and Dark Banishing name what they can't touch.
  killable: (s, card) => creatures(s, card, c => c.color !== 'B' && !(card.restriction === 'nonArtifactNonBlack' && isArt(c))),
  // Boomerang takes any permanent, Unsummon only creatures.
  returnable: (s, card) => (/target permanent/i.test(card.text) ? permanents(s, card) : creatures(s, card)),
  artifactOrEnchantment: (s, card) => permanents(s, card, c => isArt(c) || isEnch(c)),
  tappable: (s, card) => permanents(s, card, c => isArt(c) || isCre(c) || isLand(c)),
  land: (s, card) => permanents(s, card, isLand),
  ownGraveyard: s => iids(s.p.gy),
  graveyardCreature: s => iids([...s.o.gy, ...s.p.gy].filter(isCre)),
  // Spells are named by their card. The flow turns that into the stack item DuelCore wants.
  spell: s => s.stack.filter(i => i.caster === 'o' && !i.isAbility).map(i => i.card.iid),
  creatureSpell: s => s.stack.filter(i => i.caster === 'o' && !i.isAbility && isCre(i.card)).map(i => i.card.iid),
};

// Where DuelCore gives no choice, neither does this. Mind Twist always hits the
// opponent and Braingeyser always draws for its caster.
const SPELL_TARGETS = {
  damage3: 'any',
  psionicBlast: 'any',
  disintegrate: 'any',
  drainLife: 'any',
  damage5: 'player',
  draw3: 'player',
  manaShort: 'player',
  damageX: 'any',
  exileCreature: 'creature',
  enchantCreature: 'enchantable',
  stealCreature: 'creature',
  pumpCreature: 'creature',
  berserk: 'creature',
  destroy: 'killable',
  bounce: 'returnable',
  destroyArtOrEnch: 'artifactOrEnchantment',
  destroyTargetLand: 'land',
  regrowth: 'ownGraveyard',
  reanimate: 'graveyardCreature',
  counter: 'spell',
  powerSink: 'spell',
  counterCreature: 'creatureSpell',
  ...Object.fromEntries([
    'earthquake', 'hurricane', 'wrathAll', 'destroyAllLands', 'destroyAllEnchantments', 'balance', 'extraTurn',
    'drawX', 'discardX', 'addMana', 'tutor', 'globalPump',
  ].map(effect => [effect, 'none'])),
};

const ABILITY_TARGETS = {
  ping: 'any',
  damage1: 'any',
  triskelionPing: 'any',
  orcishArtillery: 'any',
  destroyTapped: 'tappedCreature',
  tapTarget: 'tappable',
  ...Object.fromEntries([
    'pumpPower', 'pumpSelf', 'gainFlying', 'regenerate', 'pestilence', 'draw1', 'discardOne',
    'armageddonDisk', 'addMana', 'addManaAny', 'addMana3Any', 'rewindSelf',
    'pumpHostPP', 'pumpHostPower', 'pumpHostToughness', 'regenerateHost',
  ].map(effect => [effect, 'none'])),
};

// Blessing and its like: the ability is the Aura's, and it works on what the Aura enchants.
const HOST_ABILITIES = new Set(['pumpHostPP', 'pumpHostPower', 'pumpHostToughness', 'regenerateHost']);

/** The permanent this Aura enchants, if any. */
export const hostOf = (card, state) => both(state).find(c => c.enchantments?.some(e => e.iid === card.iid)
  || c.iid === (card.enchantedLandIid ?? card.enchantedArtifactIid ?? card.enchantedCreatureIid));

const PERMANENT_EFFECTS = new Set([undefined, 'lordEffect']);

/** Abilities worth a stop at the end of the opponent's turn. The rest only matter in a fight or on your own turn. */
const USE_AT_END = new Set(['ping', 'damage1', 'orcishArtillery', 'draw1', 'destroyTapped']);
export const usefulAtEnd = card => USE_AT_END.has(card.activated?.effect)
  || Boolean(card.tapped && card.activatedAbilities?.some(a => a.effect === 'payToUntapSelf'));

/** Abilities and spells that only make the player's own creature fight better. They can wait until the blocks are known. */
const BETTER_AFTER_BLOCKS = new Set([
  'pumpPower', 'pumpSelf', 'regenerate', 'pumpHostPP', 'pumpHostPower', 'pumpHostToughness', 'regenerateHost', 'pumpCreature', 'berserk',
]);
export const waitsForBlocks = card => BETTER_AFTER_BLOCKS.has(card.activated?.effect ?? card.effect);

export function unsupportedCards(cards) {
  return [...new Set(cards.filter(card => {
    if (card.activated && !(card.activated.effect in ABILITY_TARGETS)) return true;
    if (card.additionalCost || card.activatedAbilities?.some(a => a.effect !== 'payToUntapSelf')) return true;
    if (isLand(card)) return false;
    if (isCre(card) || card.effect === undefined) return !PERMANENT_EFFECTS.has(card.effect);
    return !(card.effect in SPELL_TARGETS);
  }).map(card => card.name))];
}

/** What this spell can be aimed at: null if it needs no target, empty if it has none and can't be cast. */
export function spellTargets(card, state) {
  if (card.castRestriction === 'beforeCombatDamage'
    && PHASE_SEQUENCE.indexOf(state.phase) >= PHASE_SEQUENCE.indexOf(PHASE.COMBAT_DAMAGE)) return [];
  const kind = isCre(card) ? 'none' : (SPELL_TARGETS[card.effect] ?? 'none');
  return TARGETS[kind](state, card);
}

/**
 * This permanent's ability, if the player could use it now and had the mana:
 * { cost, targets, self }, and mostX if its cost has an X. Mana abilities are left out unless they cost the
 * player something, because paying for a spell taps those by itself.
 */
export function abilityOf(card, state, sorcerySpeed) {
  // Basalt Monolith. Worth offering on your own turn, or with the mana left at the end of the opponent's.
  const untap = card.tapped && card.activatedAbilities?.find(a => a.effect === 'payToUntapSelf');
  if (untap) {
    return sorcerySpeed || state.phase === PHASE.END
      ? { cost: String(untap.cost.generic), targets: null, self: true, mana: false, abilityId: untap.id } : null;
  }
  const act = card.activated;
  if (!act) return null;
  const mana = act.effect.startsWith('addMana');
  if (mana && !isCostlyMana(card)) return null;
  if (act.cost.split(',').includes('T') && !canTap(card, state)) return null;
  if (act.cost.includes('payLife2') && state.p.life <= 2) return null;
  if (act.cost.includes('discardLastDrawn') && !state.p.hand.length) return null;
  if (act.onceEachTurn && state.turnState.activatedOnceIids?.includes(card.iid)) return null;
  if (act.cost === 'counter' && !(card.counters?.P1P1 > 0)) return null;
  // DuelCore counts the creature itself as the target, so a ward against its own kind stops it.
  if (act.effect === 'regenerate' && (card.regenerating || isProtectedFromSource(card, card, state))) return null;
  if (act.effect === 'gainFlying' && hasKw(card, KEYWORDS.FLYING.id, state)) return null;
  if (/only during your turn/i.test(card.text ?? '') && state.active !== 'p') return null;
  if (act.myUpkeepOnly && !(state.active === 'p' && state.phase === PHASE.UPKEEP)) return null;
  if (HOST_ABILITIES.has(act.effect)) {
    const host = hostOf(card, state);
    if (!host || (act.effect === 'regenerateHost' && host.regenerating)) return null;
  }
  // Clockwork Beast can't be wound past the counters it came with.
  const mostX = act.effect === 'rewindSelf' ? card.etbCounters.P1P0 - (card.counters?.P1P0 ?? 0) : null;
  if (mostX === 0) return null;
  const targets = TARGETS[ABILITY_TARGETS[act.effect]](state, card);
  if (targets?.length === 0) return null;
  return { cost: abilityMana(act.cost), targets, self: act.effect === 'regenerate', mana, mostX };
}
