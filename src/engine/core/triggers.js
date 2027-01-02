// src/engine/core/triggers.js
// Triggered abilities: noticing what happened, and putting it on the stack.
// Part of DuelCore: see docs/DUELCORE_SPLIT_PLAN.md. Code outside src/engine imports from DuelCore.js.

import { everyone, hasColor, hasKw, inferSourceType, isArt, isCre, isLand, isLandOf, isOfType } from './cardTypes.js';
import { numberOn } from './numbers.js';
import { addCounters, addShackleCounters, changeControl, checkDeath, checkLegendRule, destroyLand, destroyPermanent, discardCard, dlog, drawD, getBF, getPow, hurt, hurtCreatures, hurtEveryone, isProtectedFromSource, loseLife, noteDestroyed, outdone, parted,recomputeTypeEffects, regenerateNow, willRegenerate, withoutAuraCard, zMove } from './state.js';
import { counters } from './effects.js';
import { payMana } from './mana.js';
import { BASIC_LAND_TYPES, COPIERS, altered, applyPermanentCopy, askLater, attachKudzu, counterSpell, createToken, flipFor, foeOf, kudzuHosts, makeId, pickRandom, worstLandToLose } from '../DuelCore.js';
import { COMBAT_PHASES, exchangeAtRandom } from './turn.js';
import { queueUpkeepChoice, resolveUpkeep } from './upkeep.js';
import { runScript } from './scripts.js';
import KEYWORDS from '../../data/keywords.js';
import { getCardById } from '../../data/cards.js';

// --- TRIGGERED ABILITY PIPELINE ----------------------------------------------
// S17 (SYSTEMS.md): deterministic trigger detection, queuing, and resolution.
// All helpers are pure functions: (GameState, ...) ? GameState.

export function evaluateCondition(state, card, condition, payload) {
  // "... if this permanent is an enchantment": Veiled Serpent and its like only wake once.
  if (condition.asleep && isCre(getBF(state, card.iid))) return false;
  // The sleeping enchantments of Urza's block. "An opponent plays a land", "you play a land" and "a creature is put
  // into an opponent's graveyard". SIMPLIFICATION: a land that enters counts as played.
  if (condition.type === 'foesLand' || condition.type === 'ownLandWhileAwake') {
    const land = getBF(state, payload.cardId);
    const own = condition.type === 'ownLandWhileAwake';
    return isLand(land) && (payload.who === card.controller) === own && (!own || isCre(getBF(state, card.iid)))
      && (!condition.nonbasic || !land.subtype?.includes('Basic'));
  }
  // The red cards of Urza's block.
  // The artifacts and lands of Urza's block.
  if (condition.type === 'foesUpkeep') return payload.activePlayer !== card.controller; // Iron Maiden, Wheel of Torture
  if (condition.type === 'ownUpkeep') return payload.activePlayer === card.controller; // Masticore
  if (condition.type === 'noCreatures') return !state[card.controller].bf.some(isCre); // Thran Quarry
  if (condition.type === 'creatureRemains') return everyone(state).some(c => isCre(c) && c.iid !== payload.cardId); // Lifeline
  if (condition.type === 'ownPermanentBuried') return payload.destination === 'gy' && payload.owner === card.controller && (payload.wasArtifact || payload.wasEnchantment); // Scrapheap
  // The green cards of Urza's block.
  if (condition.type === 'foeCreatures') return state[foeOf(card.controller)].bf.filter(isCre).length >= condition.amount; // Defense of the Heart
  if (condition.type === 'fungusDied') return (payload.fungus ?? 0) > 0; // Sporogenesis
  if (condition.type === 'selfMeets') return payload.blockerId === card.iid || payload.attackerId === card.iid; // Treefolk Mystic
  if (condition.type === 'hostHurt') return Boolean(getBF(state, payload.sourceId)?.enchantments?.some(e => e.iid === card.iid)); // Venomous Fangs
  // The red cards of Urza's block.
  if (condition.type === 'foeUnhurt')return !state.turnState.hurtWho?.includes(foeOf(payload.activePlayer)); // Antagonism
  if (condition.type === 'castNothing') return !state.turnState.spellsCast?.[payload.activePlayer]; // Impatience
  if (condition.type === 'landsAtLeast') return [...state.p.bf, ...state.o.bf].filter(isLand).length >= condition.amount; // Impending Disaster
  if (condition.type === 'mostLands') return state[payload.activePlayer].bf.filter(isLand).length > state[foeOf(payload.activePlayer)].bf.filter(isLand).length; // Rivalry
  // "Whenever this creature becomes blocked": once, however many creatures block it.
  if (condition.type === 'selfBecomesBlocked') return payload.attackerId === card.iid && payload.firstBlock;
  // The black cards of Urza's block.
  if (condition.type === 'greenCreatureDied') return Boolean(payload.wasGreen); // Bereavement
  if (condition.type === 'raisedDied') return payload.cardId === card.raisedIid; // Diabolic Servitude
  if (condition.type === 'selfDealtToFoe') return payload.sourceId === card.iid && payload.targetId !== card.controller; // Flesh Reaver
  if (condition.type === 'creatureHurtYou') return payload.targetId === card.controller && isCre(getBF(state, payload.sourceId)); // No Mercy
  if (condition.type === 'hasOtherNonland') return state[card.controller].bf.some(c => c.iid !== card.iid && !isLand(c)); // Reclusive Wight
  if (condition.type === 'hostHadHurtIt') return state.turnState.damageLog.some(entry => entry.targetId === payload.cardId
    && getBF(state, entry.sourceId)?.enchantments?.some(e => e.iid === card.iid)); // Vampiric Embrace
  if (condition.type === 'foesCreatureBuried') return payload.wasCreature && payload.destination === 'gy' && payload.owner !== card.controller;
  if (condition.type === 'awake') return isCre(getBF(state, card.iid));
  // ON_PERMANENT_ENTERS: Ankh of Mishra and Electric Eel.
  if (condition.type === 'landEnters') return isLand(getBF(state, payload.cardId));
  if (condition.type === 'selfEnters') return payload.cardId === card.iid;
  if (condition.type === 'otherCreatureEnters') return payload.cardId !== card.iid && isCre(getBF(state, payload.cardId)); // Soul Warden
  if (condition.type === 'opponentCastColor') return payload.casterId !== card.controller && Boolean(payload.colors?.includes(condition.color)); // Warmth
  // A spell is cast, by `you`, the `opponent` or anybody, of a color or as a creature.
  if (condition.type === 'cast') {
    return (!condition.by || (payload.casterId === card.controller) === (condition.by === 'you'))
      && (!condition.color || Boolean(payload.colors?.includes(condition.color))) && (!condition.creature || payload.isCreature)
      && (!condition.spell || Boolean(payload.cardType?.includes(condition.spell))) && (!condition.flying || payload.flies);
  }
  if (condition.type === 'byOpponent') return payload.who !== card.controller; // Dirtcowl Wurm, Megrim
  if (condition.type === 'trapSprung') return payload.cardId === card.iid; // Booby Trap
  // The Oaths look at the player whose upkeep it is.
  if (condition.type === 'outdone') return outdone(state, payload.activePlayer, condition.measure);
  // Licids that are Auras: Leeching and Stinging.
  if (condition.type === 'hostUpkeep' || condition.type === 'hostTapped') {
    const host = everyone(state).find(c => c.enchantments?.some(e => e.iid === card.iid));
    return condition.type === 'hostTapped' ? payload.cardId === host?.iid : payload.activePlayer === host?.controller;
  }
  // Green cards of Tempest
  if (condition.type === 'byController') return payload.who === card.controller; // Recycle
  if (condition.type === 'anotherLandPlayed') return payload.who === card.controller && payload.cardId !== card.iid; // City of Traitors
  // Portcullis: "Whenever a creature enters, if there are two or more other creatures on the battlefield"
  if (condition.type === 'crowdedEnters') return isCre(getBF(state, payload.cardId) ?? {}) && everyone(state).filter(c => isCre(c) && c.iid !== payload.cardId).length >= 2;
  // Jinxed Ring: "a nontoken permanent is put into your graveyard from the battlefield"
  if (condition.type === 'ownNontokenToGraveyard') return payload.destination === 'gy' && payload.owner === card.controller && !payload.wasToken;
  if (condition.type === 'duringCombat') return COMBAT_PHASES.includes(state.phase); // Mongrel Pack
  if (condition.type === 'auraTargetsSelf') return payload.cardId === card.iid && payload.byAura; // Fugitive Druid
  if (condition.type === 'attacksYou') return payload.attackingPlayer !== card.controller; // Orim's Prayer
  if (condition.type === 'selfBlocks') return payload.blockerId === card.iid && (condition.each || payload.first);
  if (condition.type === 'selfBlockedBy') return payload.attackerId === card.iid;
  if (condition.type === 'selfUnblocked') return payload.attackerId === card.iid; // Dauthi Mindripper
  if (condition.type === 'kindBlocked') return isOfType(getBF(state, payload.attackerId) ?? {}, condition.kind); // Spined Sliver
  if (condition.type === 'shadowDied') return payload.hadShadow; // Dauthi Ghoul
  if (condition.type === 'selfDamaged') return payload.cardId === card.iid && (!condition.combat || payload.combat);
  if (condition.type === 'ownNontokenDied') return payload.owner === card.controller && !payload.wasToken; // Field of Souls
  // Curiosity: "Whenever enchanted creature deals damage to an opponent"
  if (condition.type === 'hostHurtOpponent') return payload.who !== card.controller && Boolean(getBF(state, payload.sourceIid)?.enchantments?.some(e => e.iid === card.iid));
  // Contempt, Cunning: "When enchanted creature attacks", "... blocks"
  if (condition.type === 'hostAttacks') return payload.attackerIids.some(iid => getBF(state, iid)?.enchantments?.some(e => e.iid === card.iid));
  if (condition.type === 'hostBlocks') return payload.first && Boolean(getBF(state, payload.blockerId)?.enchantments?.some(e => e.iid === card.iid));
  if (condition.type === 'creatureEnters') return isCre(getBF(state, payload.cardId) ?? {}); // Intruder Alarm
  // Angelic Chorus: "Whenever a creature you control enters"
  if (condition.type === 'ownCreatureEnters') return isCre(getBF(state, payload.cardId) ?? {}) && getBF(state, payload.cardId).controller === card.controller;
  if (condition.type === 'creaturesAtLeast') return everyone(state).filter(isCre).length >= condition.amount; // Planar Collapse
  // Sanctimony: "Whenever an opponent taps a Mountain for mana". SIMPLIFICATION: any tapping counts, as for Lifetap.
  if (condition.type === 'foeTaps') {
    const tapped = getBF(state, payload.cardId);
    return payload.controller !== card.controller && isLand(tapped) && (tapped.subtypeEff ?? tapped.subtype ?? '').includes(condition.land);
  }
  if (condition.type === 'handAtMost') return state[card.controller].hand.length <= condition.amount; // Scalding Tongs
  if (condition.type === 'handAtLeast') return state[card.controller].hand.length >= condition.amount; // Thumbscrews
  if (condition.type === 'lifeAtMost') return state[card.controller].life <= condition.amount; // Convalescence
  if (condition.type === 'selfTargeted') return payload.cardId === card.iid; // Angelic Protector
  // Rayne: "you or a permanent you control becomes the target of a spell or ability an opponent controls"
  if (condition.type === 'yoursTargeted') return payload.who !== card.controller && (payload.cardId === card.controller || getBF(state, payload.cardId)?.controller === card.controller);
  if (condition.type === 'noneOfType') return !everyone(state).some(c => (condition.cards || c.isToken) && isOfType(c, condition.kind)); // Spirit Mirror, and Sarcomancy, which counts cards too
  if (condition.type === 'hostTargeted') return Boolean(getBF(state, payload.cardId)?.enchantments?.some(e => e.iid === card.iid)); // Spinal Graft
  if (condition.type === 'ownCreatureDied') return payload.previousController === card.controller; // Grave Pact
  // Red cards of Tempest
  if (condition.type === 'anyBlocks') return payload.first; // Heat of Battle
  // No Quarter: "becomes blocked by a creature with lesser power", "blocks a creature with lesser power"
  if (condition.type === 'blockerWeaker' || condition.type === 'attackerWeaker') {
    const [blocker, attacker] = [payload.blockerId, payload.attackerId].map(iid => getPow(getBF(state, iid), state));
    return condition.type === 'blockerWeaker' ? blocker < attacker : attacker < blocker;
  }
  if (condition.type === 'hostsUpkeep') return everyone(state).some(c => c.controller === payload.activePlayer && c.enchantments?.some(e => e.iid === card.iid)); // Paroxysm
  if (condition.type === 'selfAttacksAlone') return payload.attackerIids.length === 1 && payload.attackerIids[0] === card.iid; // Reckless Ogre
  if (condition.type === 'foesHaveNoCreatures') return !state[card.controller === 'p' ? 'o' : 'p'].bf.some(isCre); // Kezzerdrix
  if (condition.type === 'allNonlandOfColor') return state[card.controller].bf.every(c => isLand(c) || hasColor(c, condition.color)); // Zealots en-Dal
  // Sacred Ground: "a spell or ability an opponent controls causes a land to be put into your graveyard from the battlefield"
  if (condition.type === 'foeBuriedLand') {
    const { acting } = state.turnState;
    return Boolean(payload.wasLand && acting) && acting.who !== card.controller && state[card.controller].gy.some(c => c.iid === payload.cardIid);
  }
  if (condition.type === 'selfHurtCreature') return payload.sourceId === card.iid && payload.targetId !== 'p' && payload.targetId !== 'o'; // Lowland Basilisk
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
  if (condition.type === 'selfTapped') return payload.cardId === card.iid; // Goblin Medics
  if (condition.type === 'ownBlocked') return getBF(state, payload.attackerId)?.controller === card.controller; // Retaliation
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
export function findLeftBattlefieldCard(state, iid) {
  for (const who of ['p', 'o']) {
    const found = state[who].gy.find(c => c.iid === iid) || state[who].exile.find(c => c.iid === iid);
    if (found) return found.lastForm ?? found;
  }
  return null;
}

export function emitEvent(state, event) {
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
export function snapshotAndExileCreature(state, tgtC, { suppressLeaveEvent = false } = {}) {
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
export function takklemaggotDeathTrigger(state, deadCreatureController, auraRecord) {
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
export function tawnosCoffinReturn(state, sourceCard, opts = {}) {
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

export function resolveTriggeredEffect(state, sourceCard, effect, payload) {
  switch (effect.type) {
    // A card script. One with an aim asks for its target now.
    case 'script': {
      const caster = payload.abilityController ?? sourceCard.controller;
      if (effect.price) return askLater(state, 'payForScript', { source: sourceCard, who: caster, script: effect, event: payload }); // Equilibrium
      if (effect.aim && !payload.aimedAt) return askLater(state, 'aimTrigger', { source: sourceCard, who: caster, script: effect, event: payload });
      return runScript(state, effect, { card: sourceCard, caster, targets: payload.aimedAt ?? [], event: payload });
    }
    // Lowland Basilisk, through the list that Cockatrice uses.
    case 'destroyVictimAtEndOfCombat':
      return { ...state, turnState: { ...state.turnState, endOfCombatDestroy: [...new Set([...(state.turnState.endOfCombatDestroy ?? []), payload.targetId])] } };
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
      return hurt(state, who, -numberOn(sourceCard, 0, 1), sourceCard.name, { sourceIid: sourceCard.iid, sourceType: inferSourceType(sourceCard) });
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
      const venom = numberOn(sourceCard, 0, 2);
      const s = hurt(state, hostOwner, venom, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: 'enchantment' });
      return dlog(s, `Psychic Venom deals ${venom} damage to ${hostOwner === 'p' ? 'you' : 'opponent'}.`, 'damage');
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
      const bound = numberOn(sourceCard, 1, 1);
      const s = hurt(state, hostOwner, bound, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: 'enchantment' });
      return dlog(s, `Relic Bind deals ${bound} damage to ${hostOwner === 'p' ? 'you' : 'opponent'}.`, 'damage');
    }
    case 'relicBindLifegain': {
      const who = sourceCard.controller;
      const life = numberOn(sourceCard, 2, 1);
      const s = hurt(state, who, -life, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: 'enchantment' });
      return dlog(s, `Relic Bind: ${who} gains ${life} life.`, 'effect');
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
      const hurtBy = numberOn(sourceCard, 0, 2);
      const s = hurt(state, hostOwner, hurtBy, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: 'enchantment' });
      return dlog(s, `Artifact Possession deals ${hurtBy} damage to ${hostOwner === 'p' ? 'you' : 'opponent'}.`, 'damage');
    }
    // Haunting Wind: "Whenever an artifact becomes tapped or a player
    // activates an artifact's ability without {T} in its activation cost,
    // this enchantment deals 1 damage to that artifact's controller." Not
    // host-scoped (plain Enchantment, not an Aura) -- fires for ANY artifact,
    // including one controlled by Haunting Wind's own controller.
    // Adapted from Card-Forge/forge (h/haunting_wind.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'hauntingWindDamage': {
      const targetOwner = payload.controller;
      const gust = numberOn(sourceCard, 0, 1);
      const s = hurt(state, targetOwner, gust, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: 'enchantment' });
      return dlog(s, `Haunting Wind deals ${gust} damage to ${targetOwner === sourceCard.controller ? 'its controller' : "its controller's opponent"}.`, 'damage');
    }
    // Powerleech: "Whenever an artifact an opponent controls becomes tapped
    // or an opponent activates an artifact's ability without {T} in its
    // activation cost, you gain 1 life." Opponent-only, enforced by the
    // affectedPermanentIsOpponentArtifact condition, not here.
    // Adapted from Card-Forge/forge (p/powerleech.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
    case 'powerleechLifeGain': {
      const who = sourceCard.controller;
      const leeched = numberOn(sourceCard, 0, 1);
      const s = hurt(state, who, -leeched, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: 'enchantment' });
      return dlog(s, `Powerleech: ${who === 'p' ? 'you gain' : 'opponent gains'} ${leeched} life.`, 'life');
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
      return hurt(state, who, -numberOn(sourceCard, 0, 1), sourceCard.name, { sourceIid: sourceCard.iid, sourceType: inferSourceType(sourceCard) });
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
      const [flipped, won] = flipFor(state, sourceCard.controller, sourceCard.name);
      if (won) return dlog(flipped, `${sourceCard.name}: the flip is won.`, 'effect');
      return hurt(flipped, sourceCard.controller, effect.amount, sourceCard.name, { sourceIid: sourceCard.iid, sourceType: inferSourceType(sourceCard) });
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
export function applyRegrowthReturn(ns, iid, caster) {
  const gyCard = ns[caster].gy.find(c => c.iid === iid);
  if (!gyCard) return ns;
  ns = zMove(ns, gyCard.iid, caster, caster, "hand");
  return dlog(ns, `Regrowth returns ${gyCard.name}.`, "effect");
}

export function applyRegrowthCreatureReturn(ns, iid, caster, cardName) {
  const gyCard = ns[caster].gy.find(c => c.iid === iid && isCre(c));
  if (!gyCard) return ns;
  ns = zMove(ns, gyCard.iid, caster, caster, "hand");
  return dlog(ns, `${cardName} returns ${gyCard.name} to hand.`, "effect");
}

export function applyHellsCaretakerReturn(ns, iid, caster, cardName) {
  const gyCard = ns[caster].gy.find(c => c.iid === iid && isCre(c));
  if (!gyCard) return ns;
  ns = zMove(ns, gyCard.iid, caster, caster, "bf");
  return dlog(ns, `${cardName} returns ${gyCard.name} to the battlefield.`, "effect");
}

// createPendingChoice: the single place that sets state.pendingChoice. Callable
// from resolveTrigger() (triggered abilities) or directly from resolveEff()
// (e.g. Alchor's Tomb's color choice, which has no triggered ability at all).
// `kind` tags how RESOLVE_CHOICE should resolve the answer -- see that case.
export function createPendingChoice(state, { sourceCardId, controller, options, kind = 'triggered_ability_choice', ...extra }) {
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
export function offerCopy(state, item, who) {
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
export function askLibraryOrder(state, { cardName, sourceCardId, who, looked, placed, noShuffle }) {
  const left = state[who].lib.slice(0, looked).filter(c => !placed.includes(c.iid));
  return createPendingChoice(state, {
    kind: 'libraryOrder', controller: 'p', cardName, sourceCardId, who, looked, placed, noShuffle,
    prompt: `${cardName}: choose the ${placed.length ? 'next card' : 'card to put on top'}`,
    options: [
      ...left.map(c => ({ id: c.iid, label: c.name })),
      // Mirri's Guile has no shuffle.
      ...(placed.length || noShuffle ? [] : [{ id: 'SHUFFLE', label: 'Shuffle the library' }]),
    ],
  });
}

// Balance: lands first, then hands, then creatures. The player chooses what to
// give up, so this stops with a prompt and is called again from the answer. The
// player with more is the only one who loses anything at a stage, so the count to
// match never changes in between. The AI's own losses stay automatic.
export const BALANCE_STAGES = ["land", "hand", "creature"];

export function balanceFrom(state, stage) {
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
export function findEmblem(state, id) {
  for (const who of ['p', 'o']) {
    const found = (state[who]?.emblems ?? []).find(e => e.id === id);
    if (found) return found;
  }
  return null;
}

const ASKED_AGAIN = new Set(['handAtMost', 'handAtLeast', 'lifeAtMost', 'creaturesAtLeast', 'noneOfType','allNonlandOfColor', 'foesHaveNoCreatures']);

export function resolveTrigger(state, inst) {
  const allBf = [...state.p.bf, ...state.o.bf];
  const sourceCard = inst.leaver ?? allBf.find(c => c.iid === inst.sourceCardId)
    ?? findLeftBattlefieldCard(state, inst.sourceCardId)
    ?? findEmblem(state, inst.sourceCardId)
    ?? inst.card; // As it was when this went on the stack: a token, or a card that is back in a hand.
  if (!sourceCard?.triggeredAbilities) return state;
  const ability = sourceCard.triggeredAbilities.find(a => a.id === inst.triggerId);
  if (!ability) return state;
  // "At the beginning of your upkeep, if ...": that has to be true again as the ability resolves (CR 603.4).
  if (ASKED_AGAIN.has(ability.condition?.type) && !evaluateCondition(state, sourceCard, ability.condition, inst.eventPayload)) return state;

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

  return resolveTriggeredEffect(state, sourceCard, ability.effect,
    { ...inst.eventPayload, abilityController: inst.controller, ...(inst.aimed && { aimedAt: inst.targets }) });
}

export function processTriggerQueue(state) {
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

export const stacksTriggers = state => Boolean(state.ruleset?.triggersOnStack);

// Triggered abilities that aren't in a card's triggeredAbilities. Each gets the state and the args from trigger().
export const TRIGGER_RUNS = {
  // The steps of an Aura whose creature has died (Bequeathal).
  script: (s, { source, steps }) => runScript(s, { steps }, { card: source, caster: source.controller, targets: [] }),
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

  exile(s, { iid, message }) {
    const c = getBF(s, iid);
    return c ? dlog(zMove(s, iid, c.controller, c.owner ?? c.controller, 'exile'), message, 'effect') : s;
  },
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
};

// Sets off one of the TRIGGER_RUNS: at once, or on the stack under triggersOnStack. card is what the
// ability belongs to. A host shows its printed text, or `text` for one that isn't printed on it.
export function trigger(state, { card, controller, run, event, targets = [], text }, args) {
  if (!stacksTriggers(state)) return TRIGGER_RUNS[run](state, args);
  const inst = { triggerId: run, run, args, card, sourceCardId: card.iid, controller, event, targets, text };
  return { ...state, triggerQueue: [...state.triggerQueue, inst] };
}

// The most common of them: this card deals damage to a player, or with a negative amount gives them life.
export function triggerDamage(state, card, controller, who, amount, extra = {}) {
  return trigger(state, { card, controller, run: 'damage', targets: amount > 0 ? [who] : [], ...extra }, { source: card, who, amount });
}

// An aura as a card, from its record in its host's enchantments[].
export const auraCard = aura => ({ type: 'Enchantment', subtype: 'Aura', ...aura.cardData, iid: aura.iid, name: aura.name, controller: aura.controller });

// The card behind a delayed trigger that didn't keep it: the one that went to a graveyard, or a fresh look at it.
export function delayedSource(state, id) {
  return [...state.p.bf, ...state.o.bf, ...state.p.gy, ...state.o.gy].findLast(c => c.id === id) ?? { ...getCardById(id), iid: id };
}

// Nobody gets priority after these, so what they set off waits: mana is part of paying for something, and
// attackers and blockers are all declared at once.
export const NO_PRIORITY_AFTER = new Set([
  'TAP_LAND', 'TAP_ART_MANA', 'UNDO_MANA_TAPS', 'SET_X', 'CHOOSE_LOTUS_COLOR', 'CHOOSE_BOP_COLOR',
  'DECLARE_ATTACKER', 'DECLARE_BLOCKER', 'FORM_BAND',
]);

// Puts the waiting triggers on the stack, the active player's first, so that they resolve last.
export function stackTriggers(state) {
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
  const stacked = {
    ...state, triggerQueue: state.triggerQueue.filter(t => t.resolving), stack: [...state.stack, ...items],
    ...(items.length && { priorityPasser: null }),
  };
  // A card script with a target chooses it now, so that it can be responded to (CR 603.3d).
  return items.reduce((s, { id, card, caster, trigger: t }) => {
    const effect = t.run ? null : card.triggeredAbilities?.find(a => a.id === t.triggerId)?.effect;
    return effect?.type === 'script' && effect.aim && !effect.price
      ? askLater(s, 'aimTrigger', { source: card, who: caster, script: effect, event: t.eventPayload, itemId: id })
      : s;
  }, stacked);
}
