// src/engine/layers.js
// Applies continuous effects to a permanent in CR 613 layer order.
// This is the ONLY place characteristic computation logic lives.
//
// CONSTRAINTS:
//   - Pure function. Never mutates state or any argument.
//   - Called by getPow / getTou / hasKw in DuelCore.js (thin wrappers only).
//   - Layer ordering: 1 (copy) -> 2 (control) -> 3 (text) -> 4 (type) ->
//     5 (color) -> 6 (ability) -> 7a (CDA) -> 7b (set P/T) -> 7c (modify P/T)
//     -> 7d (switch P/T)
//   - Within each layer, effects apply in enterTs order (613.7d).
//   - Layer 1 (copy): applied in DuelCore.js at resolution time (copyPermanentCharacteristics),
//     not as a continuous pass here -- a frozen copy is a fact about base identity, not continuous.
//   - Layer 2 (control): tracked via controlGrant on permanents + revertControlGrant in DuelCore.js.
//     By the time computeCharacteristics runs, the permanent is already under its current controller.
//   - Layer 3 (text substitution): implemented -- textSwap field on permanents, applied below.

import { hasColor, hasKw, isLand, isCre, isArt } from './core/cardTypes.js';
import { landColors, makesNoMana } from './core/lands.js';
import { numberOn, pairOn } from './core/numbers.js';
import KEYWORDS from '../data/keywords.js';

// Map from color name to color char, used for lord target matching.
const COLOR_MAP = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const COLOR_TARGETS = new Set(Object.keys(COLOR_MAP));

// All landwalk keyword IDs, for Holy Ground suppression.
const WALK_KW_IDS = [
  'LANDWALK', 'PLAINSWALK', 'ISLANDWALK', 'SWAMPWALK', 'MOUNTAINWALK', 'FORESTWALK',
];
const WALK_LANDS = { PLAINSWALK: 'Plains', ISLANDWALK: 'Island', SWAMPWALK: 'Swamp', MOUNTAINWALK: 'Mountain', FORESTWALK: 'Forest' };

// Reads a permanent's CURRENT (post-type-effect) subtype for "how many Forests/
// Swamps do you control"-style CDAs below, so Evil Presence turning a Forest into
// a Swamp correctly stops it counting as a Forest (and starts counting as a
// Swamp). Unlike matchesGlobalTypeFilter (which snapshots base subtype so Living
// Lands/Kormus Bell/Blood Moon don't chase each other's output -- see above),
// these evaluators read another permanent's already-baked subtypeEff from state,
// which is safe: no self-reference. See docs/SYSTEMS.md S18.9.
const subOf = c => c.subtypeEff ?? c.subtype ?? '';
// Lunacy: "-1/-1", "+1/+1", "+3/+2" and "+1/+1" with 0 to 3 shock counters on it. It never has more.
const LUNACY = [[-1, -1], [1, 1], [3, 2], [1, 1]];

const isEnchantment = c => (c.typeEff ?? c.type ?? '').includes('Enchantment');
// How much bigger these creatures get, by the `grows` field of the card. Each gets as much power as toughness.
const GROWS = {
  // Mystic Spirit
  enchantments: (card, state) => [...state.p.bf, ...state.o.bf].filter(isEnchantment).length,
  // Ice Fiend
  ownOtherCreatures: (card, state) => state[card.controller]?.bf.filter(x => isCre(x) && x.iid !== card.iid).length ?? 0,
  // Mogg Squad: "-1/-1 for each other creature on the battlefield."
  otherCreatures: (card, state) => -[...state.p.bf, ...state.o.bf].filter(x => isCre(x) && x.iid !== card.iid).length,
  // Life Leech
  lowLife: (card, state) => {
    const life = state[card.controller]?.life ?? 20;
    return life >= 20 ? 0 : life >= 15 ? 1 : life >= 10 ? 2 : life >= 5 ? 3 : life >= 2 ? 4 : 6;
  },
};

// Named CDA evaluators. Each returns the computed P or T value for the card.
// Evaluated at read-time from current state; never stored in GameState.
export const CDA_EVALUATORS = {
  // Urza's block. SIMPLIFICATION: "gets +1/+1 for each" is counted with the base power and toughness.
  allCreatures:   (card, state) => [...state.p.bf, ...state.o.bf].filter(isCre).length, // Beast of Burden
  allHands:       (card, state) => state.p.hand.length + state.o.hand.length, // Multani
  treefolk:       () => 2, // Treefolk Seedlings' power
  controllerLife: (card, state) => Math.max(0, state[card.controller].life), // Serra Avatar
  enchantress:    (card, state) => 2 + [...state.p.bf, ...state.o.bf].reduce((n, x) => n + ((x.type ?? '').includes('Enchantment') ? 1 : 0) + (x.enchantments?.length ?? 0), 0), // Yavimaya Enchantress
  radiant:        (card, state) => 3 + [...state.p.bf, ...state.o.bf].filter(x => x.iid !== card.iid && isCre(x) && hasKw(x, 'FLYING')).length,
  plagueRats:     (card, state) =>[...state.p.bf, ...state.o.bf].filter(x => x.name === 'Plague Rats').length,
  swampCount:     (card, state) => state[card.controller]?.bf.filter(x => isLand(x) && subOf(x).includes('Swamp')).length ?? 0,
  forestCount:    (card, state) => state[card.controller]?.bf.filter(x => isLand(x) && subOf(x).includes('Forest')).length ?? 0,
  mountainCount:  (card, state) => state[card.controller]?.bf.filter(x => isLand(x) && subOf(x).includes('Mountain')).length ?? 0, // Recurring Nightmare
  // Dauthi Warlord. SIMPLIFICATION: shadow that a lord gives doesn't count. No card in the game does that.
  shadowCount:    (card, state) => [...state.p.bf, ...state.o.bf].filter(x => isCre(x) && hasKw(x, 'SHADOW')).length,
  creatureCount:  (card, state) => [...state.p.bf, ...state.o.bf].filter(x => isCre(x) && x.controller === card.controller).length,
  forestBonus:    (card, state) => 1 + (state[card.controller]?.bf.some(x => isLand(x) && subOf(x).includes('Forest')) ? 1 : 0),
  forestBonusTou: (card, state) => 1 + (state[card.controller]?.bf.some(x => isLand(x) && subOf(x).includes('Forest')) ? 2 : 0),
  keldonWarlord:  (card, state) => state[card.controller]?.bf.filter(x => isCre(x) && !x.subtype?.includes('Wall')).length ?? 0,
  // Dakkon Blackblade: power and toughness are each equal to the number of lands you control.
  landCount:      (card, state) => state[card.controller]?.bf.filter(x => isLand(x)).length ?? 0,
  forestCountLiege:   (card, state) => {
    if (card.attacking) {
      const opp = card.controller === 'p' ? 'o' : 'p';
      return state[opp]?.bf.filter(x => isLand(x) && subOf(x).includes('Forest')).length ?? 0;
    }
    return state[card.controller]?.bf.filter(x => isLand(x) && subOf(x).includes('Forest')).length ?? 0;
  },
  // Water Wurm: gets +0/+1 as long as an opponent controls an Island.
  // Adapted from Card-Forge/forge (w/water_wurm.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  waterWurmToughness: (card, state) => {
    const base = typeof card.toughness === 'number' ? card.toughness : 0;
    const opp = card.controller === 'p' ? 'o' : 'p';
    const oppHasIsland = state[opp]?.bf.some(x => isLand(x) && subOf(x).includes('Island'));
    return base + (oppHasIsland ? 1 : 0);
  },
  // Gaea's Avenger: power and toughness are each equal to 1 plus the number of
  // artifacts your opponents control.
  // Adapted from Card-Forge/forge (g/gaeas_avenger.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  gaeasAvengerPT: (card, state) => {
    const opp = card.controller === 'p' ? 'o' : 'p';
    return 1 + (state[opp]?.bf.filter(x => isArt(x)).length ?? 0);
  },
  // People of the Woods: toughness is equal to the number of Forests you control.
  // Adapted from Card-Forge/forge (p/people_of_the_woods.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  peopleOfTheWoodsToughness: (card, state) =>
    state[card.controller]?.bf.filter(x => isLand(x) && subOf(x).includes('Forest')).length ?? 0,
  // Highland Eagle: "power equal to the number of mountains you control, and toughness equal to the number of plains you control."
  ownMountains: (card, state) => state[card.controller]?.bf.filter(x => isLand(x) && subOf(x).includes('Mountain')).length ?? 0,
  ownPlains: (card, state) => state[card.controller]?.bf.filter(x => isLand(x) && subOf(x).includes('Plains')).length ?? 0,
  // Werewolf: 4/1 during its controller's turn, and 1/4 during the opponent's.
  werewolfPower: (card, state) => (state.active === card.controller ? 4 : 1),
  werewolfToughness: (card, state) => (state.active === card.controller ? 1 : 4),
  // Blood Purist: "the number of other creatures on the battlefield minus the number of enchantments on the battlefield."
  bloodPurist: (card, state) => {
    const all = [...state.p.bf, ...state.o.bf].filter(x => x.iid !== card.iid);
    return all.filter(isCre).length - all.filter(isEnchantment).length;
  },
  // Angry Mob: during your turn, power and toughness are each 2 plus the number
  // of Swamps your opponents control. During turns other than yours, 2/2.
  // Adapted from Card-Forge/forge (a/angry_mob.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  angryMobPT: (card, state) => {
    if (state.active !== card.controller) return 2;
    const opp = card.controller === 'p' ? 'o' : 'p';
    return 2 + (state[opp]?.bf.filter(x => isLand(x) && subOf(x).includes('Swamp')).length ?? 0);
  },
  // Shapeshifter: power equals the last chosen number, toughness is 7 minus it.
  // Adapted from Card-Forge/forge (s/shapeshifter.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  shapeshifterPower: (card) => card.chosenNumber ?? 0,
  shapeshifterToughness: (card) => 7 - (card.chosenNumber ?? 0),
  sizeLeft: (card) => card.sizes - (card.chosenNumber ?? 0), // Perimeterradactyl, whose power is paidOnEntering
  // Segalasaurus: "power equal to the number of cards in the chosen player's hand, and base toughness equal to the number of cards in your hand."
  foesHand: (card, state) => state[card.controller === 'p' ? 'o' : 'p']?.hand.length ?? 0,
  foesTappedLands: (card, state) => state[card.controller === 'p' ? 'o' : 'p']?.bf.filter(x => isLand(x) && x.tapped).length ?? 0, // Pallimud
  foesNonbasicLands: (card, state) => state[card.controller === 'p' ? 'o' : 'p']?.bf.filter(x => isLand(x) && !x.subtype?.includes('Basic')).length ?? 0, // Skyshroud War Beast
  ownHand: (card, state) => state[card.controller]?.hand.length ?? 0,
  ownBuriedCreatures: (card, state) => state[card.controller]?.gy.filter(isCre).length ?? 0, // Revenant
  // Nameless Race: the life paid as it entered. Wood Elemental: the Forests sacrificed.
  paidOnEntering: (card) => card.chosenNumber ?? 0,
  // Titania's Song: affected artifacts have power and toughness each equal to
  // their own mana value. mana value never changes with type/subtype, so this
  // reads the printed cmc directly regardless of whether the effect is
  // currently sourced from the card on the battlefield or its emblem.
  // Adapted from Card-Forge/forge (t/titanias_song.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  manaValueCDA: (card) => card.cmc ?? 0,
};

const RESHAPERS = new Set(['animate_lands', 'stream_of_consciousness', 'simplicity', 'shift']);

function getTs(eff) {
  return eff.enterTs ?? 0;
}

// Filter-matching for global type-changing effects (Living Lands, Kormus Bell,
// Blood Moon). Matches against the affected card's BASE printed type/subtype
// (not any already-baked typeEff/subtypeEff) -- collectEffects snapshots all
// effects before applying them in timestamp order, so this intentionally does
// not chase dependencies between two type-changing effects on the same land
// (e.g. Evil Presence + Living Lands stacked on one permanent). SIMPLIFICATION:
// see docs/SYSTEMS.md S18.9.
function matchesGlobalTypeFilter(card, filter) {
  // Titania's Song: "Each noncreature artifact..." -- the only non-land filter
  // this function recognizes. Checked against card.type (the printed/base type
  // string, never mutated by Layer 4 -- see collectEffects step 14a/14b below),
  // so this stays stable even after Layer 4 has already turned the artifact
  // into a creature earlier in the same computeCharacteristics pass.
  if (filter === 'nonCreatureArtifact') {
    const t = card.type ?? '';
    return t.includes('Artifact') && !t.includes('Creature');
  }
  // Humility: what is a creature now, animated or not.
  if (filter === 'creature') return (card.typeEff ?? card.type ?? '').includes('Creature');
  // Opalescence: "Each other non-Aura enchantment"
  if (filter === 'nonAuraEnchantment') return (card.type ?? '').includes('Enchantment') && !card.subtype?.includes('Aura');
  const baseType = card.type ?? '';
  const isBaseLand =baseType === 'Land' || baseType.includes('Land');
  if (!isBaseLand) return false;
  if (filter === 'land') return true; // Living Plane
  const sub = card.subtype ?? '';
  if (filter === 'Forest') return sub.includes('Forest');
  if (filter === 'Swamp') return sub.includes('Swamp');
  if (filter === 'Mountain') return sub.includes('Mountain');
  if (filter === 'nonBasicLand') return !sub.includes('Basic');
  return false;
}

// Collects all applicable continuous effects for the given card from the
// current game state. Returns a flat array of layer-annotated effect objects.
function collectEffects(card, state) {
  const effects = [];

  // 1. Card's own layerDef (CDA, etc.)
  if (card.layerDef) {
    effects.push({ ...card.layerDef, enterTs: card.enterTs ?? 0 });
  }
  if (card.grows && !card.abilitiesLost) {
    const n = GROWS[card.grows](card, state);
    effects.push({ layer: '7c', power: n, toughness: n, enterTs: card.enterTs ?? 0 });
  }
  // Moorish General: "As long as you control at least two plains, Moorish General has banding."
  if (card.bandsWithPlains && !card.abilitiesLost && CDA_EVALUATORS.ownPlains(card, state) >= card.bandsWithPlains) {
    effects.push({ layer: 6, addKeywords: [KEYWORDS.BANDING.id], enterTs: card.enterTs ?? 0 });
  }
  // Skyshroud Elite: "gets +1/+2 as long as an opponent controls a nonbasic land."
  if (card.vsNonbasics && !card.abilitiesLost && CDA_EVALUATORS.foesNonbasicLands(card, state) > 0) {
    const [power, toughness] = card.vsNonbasics;
    effects.push({ layer: '7c', power, toughness, enterTs: card.enterTs ?? 0 });
  }
  // Soltari Lancer: "This creature has first strike as long as it's attacking."
  if (card.attackKeywords && card.attacking && !card.abilitiesLost) effects.push({ layer: 6, addKeywords: card.attackKeywords, enterTs: card.enterTs ?? 0 });

  // 2. Static abilities from other battlefield permanents (lords, globalPumps)
  const allBf = [...(state.p?.bf ?? []), ...(state.o?.bf ?? [])];
  for (const src of allBf) {
    // Gahchgah One-Eye and Dead Orc Swordsman say "all", which counts them too.
    // An enchantment that pumps creatures pumps itself too, once Opalescence has made it one.
    if (src.iid === card.iid && !src.lordItself && !(src.effect === 'globalPump' && src.type === 'Enchantment')) continue;
    if (src.abilitiesLost) continue; // Simplicity

    if (src.effect === 'lordEffect' || src.effect === 'globalPump') {
      // Kobold lords (Drill Sergeant/Overlord/Taskmaster): "you control" scoping,
      // unlike symmetric anthems such as Goblin King/Crusade/Bad Moon.
      // Adapted from Card-Forge/forge (k/kobold_drill_sergeant.txt, k/kobold_overlord.txt,
      // k/kobold_taskmaster.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
      if (src.lordControllerOnly && src.controller !== card.controller) continue;
      const t = src.targets?.toLowerCase();
      if (!t) continue;
      const matches = COLOR_TARGETS.has(t)
        ? hasColor(card, COLOR_MAP[t])
        : t === 'artifact' ? isArt(card) // Hanna's Custody
        : t === 'creature' ? isCre(card) // Ice Fiend
          : card.subtype?.toLowerCase().split(' ').some(s => s === t);
      if (!matches) continue;
      // King of the Jungle: "All green non-cat creatures".
      if (src.lordExcept && subOf(card).split(' ').includes(src.lordExcept)) continue;

      // P/T bonus goes to Layer 7c
      if ((src.mod?.power ?? 0) !== 0 || (src.mod?.toughness ?? 0) !== 0) {
        effects.push({
          layer: '7c',
          power:     src.mod?.power     ?? 0,
          toughness: src.mod?.toughness ?? 0,
          enterTs: src.enterTs ?? 0,
        });
      }
      // Keyword grant goes to Layer 6
      if (src.lordKeywords?.length) {
        effects.push({
          layer: 6,
          addKeywords: src.lordKeywords,
          enterTs: src.enterTs ?? 0,
        });
      }
      // Zombie Master: "Other Zombies have '{B}: Regenerate this permanent.'"
      if (src.lordAbility) {
        effects.push({ layer: 6, addAbility: src.lordAbility, enterTs: src.enterTs ?? 0 });
      }
      // Slivers: "All Slivers have '{2}, Sacrifice this permanent: Draw a card.'"
      if (src.lordSideAbility) effects.push({ layer: 6, addSideAbility: src.lordSideAbility, enterTs: src.enterTs ?? 0 });
    }

    // Guardian Beast: while untapped, grants INDESTRUCTIBLE to noncreature artifacts
    // controlled by the same player (Layer 6 keyword grant).
    if (src.effect === 'guardianBeast' && !src.tapped && src.controller === card.controller) {
      if (isArt(card) && !isCre(card)) {
        effects.push({
          layer: 6,
          addKeywords: [KEYWORDS.INDESTRUCTIBLE.id],
          enterTs: src.enterTs ?? 0,
        });
      }
    }
  }

  // 3. Attached auras
  for (const aura of (card.enchantments ?? [])) {
    if (!aura.mod) continue;
    const enchTs = aura.enterTs ?? 0;
    if (aura.mod.power !== undefined || aura.mod.toughness !== undefined) {
      // Animate Dead's "-1/-0" is made when it attaches, so a change to the card is read here.
      const size = aura.mod.raisedHost ? pairOn(aura.cardData, 0, -1, 0) : aura.mod;
      effects.push({
        layer: '7c',
        power:     size.power     ?? 0,
        toughness: size.toughness ?? 0,
        enterTs: enchTs,
      });
    }
    // Endless Scream: "+1/+0 for each scream counter on this Aura."
    if (aura.mod.powerPer) {
      const n = [...state.p.bf, ...state.o.bf].find(c => c.iid === aura.iid)?.counters?.[aura.mod.powerPer] ?? 0;
      effects.push({ layer: '7c', power: n, toughness: 0, enterTs: enchTs });
    }
    // Blanchwood Armor: "+1/+1 for each Forest you control." The lands are those of the Aura's controller.
    if (aura.mod.per) {
      // Bravado: `otherCreatures` counts the controller's creatures apart from the enchanted one.
      const { land, otherCreatures, power = 0, toughness = 0 } = aura.mod.per;
      const n = state[aura.controller ?? card.controller].bf.filter(c => (otherCreatures ? isCre(c) && c.iid !== card.iid : (c.subtypeEff ?? c.subtype ?? '').includes(land))).length;
      effects.push({ layer: '7c', power: power * n, toughness: toughness * n, enterTs: enchTs });
    }
    // Tahngarth's Rage: "+3/+0 as long as it's attacking. Otherwise, it gets -2/-1."
    if (aura.mod.onAttack) {
      const [power, toughness] = card.attacking ? aura.mod.onAttack : aura.mod.offAttack;
      effects.push({ layer: '7c', power, toughness, enterTs: enchTs });
    }
    // Aspect of Wolf: half the Forests of the Aura's controller, rounded down for
    // power and up for toughness.
    if (aura.mod.aspectOfWolf) {
      const forests = (state[aura.controller]?.bf ?? []).filter(l => isLand(l) && subOf(l).includes('Forest')).length;
      effects.push({ layer: '7c', power: Math.floor(forests / 2), toughness: Math.ceil(forests / 2), enterTs: enchTs });
    }
    if (aura.mod.keywords?.length) {
      effects.push({ layer: 6, addKeywords: aura.mod.keywords, enterTs: enchTs });
    }
    if (aura.mod.protection?.length) {
      effects.push({ layer: 6, addProtection: aura.mod.protection, enterTs: enchTs });
    }
    if (aura.mod.removeKeywords?.length) {
      effects.push({ layer: 6, removeKeywords: aura.mod.removeKeywords, enterTs: enchTs });
    }
    // Forbidden Lore: "Enchanted land has '{T}: ...'", and another one if it is a Plains by then.
    if (aura.mod.lends) effects.push({ layer: 6, addAbility: aura.mod.lends, onPlains: aura.mod.lendsPlains, enterTs: enchTs });
    // Momentum: "+1/+1 for each growth counter on this Aura." The counters are on the Aura itself.
    if (aura.mod.perGrowth) {
      const n = [...state.p.bf, ...state.o.bf].find(x => x.iid === aura.iid)?.counters?.GROWTH ?? 0;
      effects.push({ layer: '7c', power: n, toughness: n, enterTs: enchTs });
    }
    if (aura.mod.layerDef) {
      effects.push({ ...aura.mod.layerDef, enterTs: enchTs });
    }
    // Animate Artifact: "as long as enchanted artifact isn't a creature, it's
    // an artifact creature with P/T equal to its mana value." onlyIfNotCreature
    // is an opt-in gate checked against card.type (the raw printed type, never
    // mutated by Layer 4 -- see matchesGlobalTypeFilter's nonCreatureArtifact
    // branch above) so this doesn't chase its own Layer-4 output and oscillate.
    if (aura.mod.addTypes?.length) {
      const baseIsCreature = (card.type ?? '').includes('Creature');
      if (!aura.mod.onlyIfNotCreature || !baseIsCreature) {
        effects.push({ layer: 4, addTypes: aura.mod.addTypes, enterTs: enchTs });
      }
    }
    if (aura.mod.powerFn || aura.mod.toughnessFn) {
      const baseIsCreature = (card.type ?? '').includes('Creature');
      if (!aura.mod.onlyIfNotCreature || !baseIsCreature) {
        effects.push({ layer: '7a', powerFn: aura.mod.powerFn, toughnessFn: aura.mod.toughnessFn, enterTs: enchTs });
      }
    }
  }

  // Engineered Plague: "All creatures of the chosen type get -1/-1."
  const subs = (card.subtypeEff ?? card.subtype ?? '').split(' ');
  for (const plague of [...state.p.bf, ...state.o.bf].filter(x => x.plaguesType && x.chosenType && !x.abilitiesLost && subs.includes(x.chosenType))) {
    effects.push({ layer: '7c', power: -1, toughness: -1, enterTs: plague.enterTs ?? 0 });
  }

  // Fledgling Osprey: "has flying as long as it's enchanted."
  if (card.flyingWhileEnchanted && card.enchantments?.length && !card.abilitiesLost) effects.push({ layer: 6, addKeywords: ['FLYING'], enterTs: card.enterTs ?? 0 });

  // 4. eotBuffs (temporary effects from spells / activated abilities)
  for (const buff of (card.eotBuffs ?? [])) {
    const buffTs = buff.enterTs ?? 0;
    if (buff.layerDef) {
      effects.push({ ...buff.layerDef, enterTs: buffTs });
    } else {
      if (buff.power !== undefined || buff.toughness !== undefined) {
        effects.push({
          layer: '7c',
          power:     buff.power     ?? 0,
          toughness: buff.toughness ?? 0,
          enterTs: buffTs,
        });
      }
      if (buff.keywords?.length) {
        effects.push({ layer: 6, addKeywords: buff.keywords, enterTs: buffTs });
      }
      // Resuscitate: "creatures you control gain '{1}: Regenerate this creature.'"
      if (buff.sideAbility) effects.push({ layer: 6, addSideAbility: buff.sideAbility, enterTs: buffTs });
    }
  }

  // 5. Counters (Layer 7c)
  const p1p1 = card.counters?.P1P1 ?? 0;
  const m1m1 = card.counters?.M1M1 ?? 0;
  const p1p0 = card.counters?.P1P0 ?? 0; // Clockwork Beast
  const m0m2 = card.counters?.M0M2 ?? 0; // Spirit Shackle
  const m0m1 = card.counters?.M0M1 ?? 0; // Takklemaggot, Faerie Dragon
  const p0p1 = card.counters?.P0P1 ?? 0; // Living Armor, Necropolis
  const p2p0 = card.counters?.P2P0 ?? 0; // Frankenstein's Monster, which has these two and P1P1
  const p0p2 = card.counters?.P0P2 ?? 0;
  const p1m1 = card.counters?.P1M1 ?? 0; // Rous Eel
  const m2m2 = card.counters?.VIRUS ?? 0; // Virus
  if (p1p1 !== 0 || m1m1 !== 0 || p1p0 !== 0 || m0m2 !== 0 || m0m1 !== 0 || p0p1 !== 0 || p2p0 !== 0 || p0p2 !== 0 || p1m1 !== 0 || m2m2 !== 0) {
    effects.push({ layer: '7c', power: p1p1 - m1m1 + p1p0 + 2 * p2p0 + p1m1 - 2 * m2m2, toughness: p1p1 - m1m1 - 2 * m0m2 - m0m1 + p0p1 + 2 * p0p2 - p1m1 - 2 * m2m2, enterTs: 0 });
  }

  // 6. textSwap: persistent text-word substitution (Sleight of Mind, Magical Hack).
  if (card.textSwap) {
    effects.push({ layer: 3, ...card.textSwap, enterTs: card.textSwap.enterTs ?? 0 });
  }

  // 7. Holy Ground (Option B): suppress landwalk keywords when opponent controls Holy Ground.
  //    Applied last in Layer 6 via MAX_SAFE_INTEGER timestamp so lord-granted walks are also suppressed.
  if (card.controller) {
    const opp = card.controller === 'p' ? 'o' : 'p';
    if (state[opp]?.bf.some(h => h.name === 'Holy Ground')) {
      effects.push({ layer: 6, removeKeywords: WALK_KW_IDS, enterTs: Number.MAX_SAFE_INTEGER });
    }
  }

  // 8. Castle: "Untapped creatures you control get +0/+2." Name-based static check,
  //    same pattern as Holy Ground above (no dedicated permanent-effect layer exists
  //    for "creatures you control" filtered by tapped state).
  //    Adapted from Card-Forge/forge (c/castle.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // Each one counts, here and below.
  const named = (bf, name) => (bf ?? []).filter(h => h.name === name).length;
  const ownBf = state[card.controller]?.bf;
  // What all of those together add, each as its own text says.
  const anthem = (bf, name, power, toughness) => (bf ?? []).filter(h => h.name === name)
    .map(h => pairOn(h, 0, power, toughness))
    .reduce((sum, pair) => ({ power: sum.power + pair.power, toughness: sum.toughness + pair.toughness }), { power: 0, toughness: 0 });
  if (isCre(card) && !card.tapped) {
    if (named(ownBf, 'Castle')) effects.push({ layer: '7c', ...anthem(ownBf, 'Castle', 0, 2), enterTs: 0 });
    // Arcades Sabboth: "Each untapped creature you control gets +0/+2 as long as it's not attacking."
    const arcades = card.attacking ? 0 : (ownBf ?? []).filter(x => x.id === 'arcades_sabboth' && !x.abilitiesLost).length;
    if (arcades) effects.push({ layer: '7c', toughness: 2 * arcades, enterTs: 0 });
  }
  // Johan: "attacking doesn't cause creatures you control to tap this combat if Johan is untapped."
  if (isCre(card) && ownBf?.some(x => !x.tapped && x.eotBuffs?.some(b => b.staysBack))) {
    effects.push({ layer: 6, addKeywords: [KEYWORDS.VIGILANCE.id], enterTs: 0 });
  }

  // 9. Fortified Area: "Wall creatures you control get +1/+0 and have banding."
  //    Adapted from Card-Forge/forge (f/fortified_area.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (isCre(card) && card.subtype?.includes('Wall') && named(ownBf, 'Fortified Area')) {
    effects.push({ layer: '7c', ...anthem(ownBf, 'Fortified Area', 1, 0), enterTs: 0 });
    effects.push({ layer: 6, addKeywords: [KEYWORDS.BANDING.id], enterTs: 0 });
  }

  // 10. Weakstone: "Attacking creatures get -1/-0." Controller-blind, unlike Castle/
  //     Fortified Area above -- applies to any attacking creature on either side.
  //     Adapted from Card-Forge/forge (w/weakstone.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  // 10a. Mightstone: "Attacking creatures get +1/+0." Weakstone's opposite.
  if (isCre(card) && card.attacking) {
    const stones = named(allBf, 'Mightstone') - allBf.filter(c => c.id === 'weakstone').length; // Spectral Chaos has another Weakstone.
    if (stones) effects.push({ layer: '7c', power: stones, enterTs: 0 });
    // Watchdog: "As long as this creature is untapped, all creatures attacking you get -1/-0."
    const dogs = allBf.filter(x => x.weakensAttackers && !x.tapped && !x.abilitiesLost && x.controller !== card.controller).length;
    if (dogs) effects.push({ layer: '7c', power: -dogs, enterTs: 0 });
  }
  // Coat of Arms: "Each creature gets +1/+1 for each other creature on the battlefield that shares at least one creature type with it."
  const coats = isCre(card) ? allBf.filter(x => x.coatOfArms && !x.abilitiesLost).length : 0;
  if (coats) {
    const typesOf = c => (c.subtypeEff ?? c.subtype ?? '').split(' ').filter(Boolean);
    const own = new Set(typesOf(card));
    const kin = coats * allBf.filter(x => x.iid !== card.iid && isCre(x) && typesOf(x).some(t => own.has(t))).length;
    if (kin) effects.push({ layer: '7c', power: kin, toughness: kin, enterTs: 0 });
  }

  // 11. Angelic Voices: "Creatures you control get +1/+1 as long as you control
  //     no nonartifact, nonwhite creatures."
  //     Adapted from Card-Forge/forge (a/angelic_voices.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  const voices = named(ownBf, 'Angelic Voices');
  if (isCre(card) && voices && !ownBf.some(x => isCre(x) && !hasColor(x, 'W') && !isArt(x))) {
    effects.push({ layer: '7c', ...anthem(ownBf, 'Angelic Voices', 1, 1), enterTs: 0 });
  }

  // 11a. Black cards of Spectral Chaos.
  if (isCre(card)) {
    for (const src of allBf) {
      // Groaning Demon: "All non-demon creatures get -1/-1."
      if (src.id === 'groaning_demon' && !src.abilitiesLost && !subOf(card).split(' ').includes('Demon')) {
        effects.push({ layer: '7c', power: -1, toughness: -1, enterTs: src.enterTs ?? 0 });
      }
      // Greater Demon: "All other Demons get +1/+1."
      if (src.id === 'greater_demon' && src.iid !== card.iid && !src.abilitiesLost && subOf(card).split(' ').includes('Demon')) {
        effects.push({ layer: '7c', power: 1, toughness: 1, enterTs: src.enterTs ?? 0 });
      }
      // Shield Bearer: "The last chosen creature gets +0/+4 for as long as Shield Bearer remains on the battlefield."
      if (src.shieldsIid === card.iid) effects.push({ layer: '7c', toughness: 4, enterTs: src.enterTs ?? 0 });
      // Paxin's Equipment
      if (src.equip && src.equipsIid === card.iid && !src.abilitiesLost) {
        const { power = 0, toughness = 0, keywords, ability } = src.equip;
        if (power || toughness) effects.push({ layer: '7c', power, toughness, enterTs: src.enterTs ?? 0 });
        if (keywords) effects.push({ layer: 6, addKeywords: keywords, enterTs: src.enterTs ?? 0 });
        if (ability) effects.push({ layer: 6, addAbility: ability, enterTs: src.enterTs ?? 0 });
      }
      // Elvish Aura: "All non-black creatures you control have protection from black."
      if (src.id === 'elvish_aura' && src.controller === card.controller && !hasColor(card, 'B')) {
        effects.push({ layer: 6, addProtection: ['black'], enterTs: src.enterTs ?? 0 });
      }
      // Hanging Vines: "Flying creatures get -2/-0." Whether it flies is only known after layer 6.
      if (src.id === 'hanging_vines') effects.push({ layer: '7c', ...pairOn(src, 0, -2, 0), ifFlying: true, enterTs: src.enterTs ?? 0 });
      // Incessant Tomtoms: "White creatures controlled by your opponents get -1/-1."
      if (src.id === 'incessant_tomtoms' && src.controller !== card.controller && hasColor(card, 'W')) {
        effects.push({ layer: '7c', ...pairOn(src, 0, -1, -1), enterTs: src.enterTs ?? 0 });
      }
      // Lunacy: what black creatures get depends on its shock counters.
      if (src.id === 'lunacy' && hasColor(card, 'B')) {
        const shocks = src.counters?.SHOCK ?? 0;
        const step = LUNACY[shocks] ? shocks : 0;
        effects.push({ layer: '7c', ...pairOn(src, step, ...LUNACY[step]), enterTs: src.enterTs ?? 0 });
      }
      // Starvation: "Each creature gets -X/-X, where X is the number of creatures controlled by that creature's controller."
      if (src.id === 'starvation' && ownBf?.some(x => x.iid === card.iid)) {
        const hungry = ownBf.filter(isCre).length;
        effects.push({ layer: '7c', power: -hungry, toughness: -hungry, enterTs: src.enterTs ?? 0 });
      }
    }
  }

  // 12. Beasts of Bogardan: "This creature gets +1/+1 as long as an opponent
  //     controls a nontoken white permanent."
  //     Adapted from Card-Forge/forge (b/beasts_of_bogardan.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (card.name === 'Beasts of Bogardan' && card.controller) {
    const opp = card.controller === 'p' ? 'o' : 'p';
    if (state[opp]?.bf.some(h => !h.isToken && hasColor(h, 'W'))) {
      effects.push({ layer: '7c', power: 1, toughness: 1, enterTs: 0 });
    }
  }

  // Sedge Troll: "This creature gets +1/+1 as long as you control a Swamp."
  if (card.name === 'Sedge Troll' && state[card.controller]?.bf.some(x => isLand(x) && subOf(x).includes('Swamp'))) {
    effects.push({ layer: '7c', power: 1, toughness: 1, enterTs: 0 });
  }

  // Giant Tortoise: "This creature gets +0/+3 as long as it's untapped."
  if (card.name === 'Giant Tortoise' && !card.tapped) {
    effects.push({ layer: '7c', toughness: 3, enterTs: 0 });
  }

  // 12a. Ivory Guardians: "Creatures named Ivory Guardians get +1/+1 as long as an
  //      opponent controls a nontoken red permanent." Every copy has this and helps
  //      them all. Its color word is the one it has protection from, so Sleight of
  //      Mind changes both.
  if (isCre(card) && card.name === 'Ivory Guardians') {
    for (const src of allBf) {
      if (src.name !== 'Ivory Guardians' || !src.controller) continue;
      const feared = COLOR_MAP[src.protection?.[0]];
      const opp = src.controller === 'p' ? 'o' : 'p';
      if (state[opp]?.bf.some(h => !h.isToken && hasColor(h, feared))) {
        effects.push({ layer: '7c', power: 1, toughness: 1, enterTs: 0 });
      }
    }
  }

  // 13. Orcish Oriflamme: "Attacking creatures you control get +1/+0."
  //     Adapted from Card-Forge/forge (o/orcish_oriflamme.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (isCre(card) && card.attacking && named(ownBf, 'Orcish Oriflamme')) {
    effects.push({ layer: '7c', ...anthem(ownBf, 'Orcish Oriflamme', 1, 0), enterTs: 0 });
  }

  // Angel's Trumpet: all creatures have vigilance. Thran Lens: all permanents are colorless.
  if (isCre(card) && allBf.some(src => src.allVigilant && !src.abilitiesLost)) effects.push({ layer: 6, addKeywords: [KEYWORDS.VIGILANCE.id], enterTs: 0 });
  if (allBf.some(src => src.colorlessAll && !src.abilitiesLost)) effects.push({ layer: 5, setColor: '', enterTs: Number.MAX_SAFE_INTEGER });
  // Thran Golem: "As long as this creature is enchanted, it gets +2/+2 and has flying, first strike, and trample."
  if (card.golemWhileEnchanted && card.enchantments?.length && !card.abilitiesLost) {
    effects.push({ layer: 6, addKeywords: [KEYWORDS.FLYING.id, KEYWORDS.FIRST_STRIKE.id, KEYWORDS.TRAMPLE.id], enterTs: card.enterTs ?? 0 });
    effects.push({ layer: '7c', power: 2, toughness: 2, enterTs: card.enterTs ?? 0 });
  }

  // Crosswinds: "Creatures with flying get -2/-0."
  if (isCre(card)) {
    for (const src of allBf) if (src.crosswinds && !src.abilitiesLost) effects.push({ layer: '7c', power: -2, toughness: 0, ifFlying: true, enterTs: src.enterTs ?? 0 });
  }

  // 13a. Rohgahh of Kher Keep:"Creatures you control named Kobolds of Kher
  //      Keep get +2/+2." Name-based anthem restricted to the same
  //      controller -- extends the existing name-based static-check idiom
  //      (Castle/Fortified Area/Weakstone/Orcish Oriflamme above) with a
  //      literal card-name match instead of subtype/color, since the
  //      lordEffect path above only matches by subtype or color.
  //      Adapted from Card-Forge/forge (r/rohgahh_of_kher_keep.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (isCre(card) && card.controller) {
    for (const src of allBf) {
      if (src.anthemNamed && card.name === src.anthemNamed.cardName && src.controller === card.controller) {
        effects.push({
          layer: '7c',
          power: src.anthemNamed.power ?? 0,
          toughness: src.anthemNamed.toughness ?? 0,
          enterTs: src.enterTs ?? 0,
        });
      }
    }
  }

  // 14. Global type/color/P-T-changing static effects (Living Lands, Kormus Bell,
  //     Blood Moon): unlike lordEffect/globalPump above (which target creatures by
  //     subtype/color and only ever modify Layer 6/7c), these target LANDS by a
  //     fixed filter and modify Layer 4 (type), Layer 5 (color), and Layer 7b (set
  //     P/T). Deferral Sweep 2 -- see docs/SYSTEMS.md S18.9.
  for (const src of allBf) {
    if (src.iid === card.iid) continue;
    const gte = src.globalTypeEffect;
    if (!gte || !matchesGlobalTypeFilter(card, gte.filter)) continue;
    const srcTs = src.enterTs ?? 0;
    if (gte.setTypes || gte.addTypes || gte.removeTypes || gte.setSubtypes || gte.addSubtypes || gte.removeSubtypes) {
      effects.push({
        layer: 4,
        setTypes: gte.setTypes, addTypes: gte.addTypes, removeTypes: gte.removeTypes,
        setSubtypes: gte.setSubtypes, addSubtypes: gte.addSubtypes, removeSubtypes: gte.removeSubtypes,
        enterTs: srcTs,
      });
    }
    if (gte.setColor !== undefined) {
      effects.push({ layer: 5, setColor: gte.setColor, enterTs: srcTs });
    }
    if (gte.protection) effects.push({ layer: 6, addProtection: gte.protection, enterTs: srcTs }); // Absolute Law, Absolute Grace
    // Opalescence: "base power and base toughness each equal to its mana value"
    if (gte.sizedByValue) effects.push({ layer: '7b', setPower: card.cmc ?? 0, setToughness: card.cmc ?? 0, enterTs: srcTs });
    if (gte.setPower !== undefined || gte.setToughness !== undefined) {
      effects.push({ layer: '7b', setPower: numberOn(src, 0, gte.setPower), setToughness: numberOn(src, 1, gte.setToughness), enterTs: srcTs });
    }
  }

  // 14a. Global ability-wipe / CDA P-T effects sourced from an on-battlefield
  // globalTypeEffect (Titania's Song). Step 14 above only wires setTypes/
  // addTypes/removeTypes/subtypes (Layer 4), setColor (Layer 5), and fixed
  // setPower/setToughness (Layer 7b) -- Titania's Song additionally needs a
  // Layer 6 ability wipe and a Layer 7a CDA, which step 14 doesn't cover and
  // which is off-limits to edit here (see CLAUDE.md). Added as a sibling block
  // instead of touching step 14's own loop. Mirrors 14b below (the
  // emblem-sourced version of these same two pieces) but reads from allBf.
  for (const src of allBf) {
    if (src.iid === card.iid) continue;
    const gte = src.globalTypeEffect;
    if (!gte || !matchesGlobalTypeFilter(card, gte.filter)) continue;
    const srcTs = src.enterTs ?? 0;
    if (gte.wipeAbilities) {
      effects.push({ layer: 6, wipeAbilities: true, enterTs: srcTs });
    }
    if (gte.powerFn || gte.toughnessFn) {
      effects.push({ layer: '7a', powerFn: gte.powerFn, toughnessFn: gte.toughnessFn, enterTs: srcTs });
    }
  }

  // 14b. Emblem-sourced global type/color/P-T effects (Titania's Song after it
  // leaves the battlefield). Same shape and same matchesGlobalTypeFilter check
  // as the battlefield-permanent case above, but the source is a sourceless
  // emblem, not a permanent, so it's read from state[who].emblems instead of bf.
  for (const who of ['p', 'o']) {
    for (const emblem of state[who]?.emblems ?? []) {
      const gte = emblem.globalTypeEffect;
      if (!gte || !matchesGlobalTypeFilter(card, gte.filter)) continue;
      const srcTs = emblem.enterTs ?? 0;
      if (gte.setTypes || gte.addTypes || gte.removeTypes || gte.setSubtypes || gte.addSubtypes || gte.removeSubtypes) {
        effects.push({ layer: 4, setTypes: gte.setTypes, addTypes: gte.addTypes, removeTypes: gte.removeTypes, setSubtypes: gte.setSubtypes, addSubtypes: gte.addSubtypes, removeSubtypes: gte.removeSubtypes, enterTs: srcTs });
      }
      if (gte.wipeAbilities) {
        effects.push({ layer: 6, wipeAbilities: true, enterTs: srcTs });
      }
      if (gte.powerFn || gte.toughnessFn) {
        effects.push({ layer: '7a', powerFn: gte.powerFn, toughnessFn: gte.toughnessFn, enterTs: srcTs });
      }
    }
  }

  // 14c. Cyclopean Tomb: "That land is a Swamp for as long as it has a mire
  // counter on it." Same Layer 4 setSubtypes shape as Evil Presence's aura mod
  // (see the "3. Attached auras" block above), but keyed off a counter rather
  // than an attached Aura permanent. NOTE: unlike the prompt's original
  // assumption, this is NOT a mana-ability-free simplification -- it folds
  // into the same Layer 4 subtypes array as Evil Presence, so a land whose
  // subtype is fully replaced down to a single basic type also picks up
  // landTypeOverride (DuelCore.js computeCharacteristics ~L404-409) and, with
  // it, "T: Add B" via LAND_TYPE_MANA (DuelCore.js ~L829-830) -- identical to
  // how Evil Presence's "enchanted land is a Swamp" already behaves in this
  // engine, and consistent with real CR 305.6 (a land's type grants its
  // intrinsic mana ability). See docs/SYSTEMS.md S18.9 and MECHANICS_INDEX.md.
  if (isLand(card) && (card.counters?.MIRE ?? 0) > 0) {
    effects.push({ layer: 4, setSubtypes: ['Swamp'], enterTs: card.enterTs ?? 0 });
  }

  // 14d. Gaea's Liege: "Target land becomes a Forest until this creature leaves the battlefield."
  if (isLand(card) && card.forestWhile && allBf.some(c => c.iid === card.forestWhile)) {
    effects.push({ layer: 4, setSubtypes: ['Forest'], enterTs: card.enterTs ?? 0 });
  }

  // 14e. Bog Orcs: "Target land becomes a swamp until the beginning of your next upkeep."
  if (isLand(card) && card.swampFor?.length) {
    effects.push({ layer: 4, setSubtypes: ['Swamp'], enterTs: card.enterTs ?? 0 });
  }

  // 14f. Terramorph: "gains that basic land's type and loses all other basic land types." Unstable Terrain: by its seismic counters.
  if (isLand(card)) {
    const now = card.isNow ?? card.startsAs ?? (card.seismic ? ['Island', 'Mountain', 'Plains', 'Swamp', 'Forest'][card.counters?.SEISMIC ?? 0] : null);
    if (now) effects.push({ layer: 4, setSubtypes: [now], enterTs: card.enterTs ?? 0 });
  }

  // Jaccartel: "gets -1/-1 for each type of basic land that opponent controls."
  if (card.id === 'jaccartel' && !card.abilitiesLost && card.controller) {
    const theirs = state[card.controller === 'p' ? 'o' : 'p'].bf.filter(x => isLand(x) && /\bBasic\b/.test(`${x.type} ${x.subtype}`));
    const kinds = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].filter(kind => theirs.some(x => subOf(x).includes(kind))).length;
    if (kinds) effects.push({ layer: '7c', power: -kinds, toughness: -kinds, enterTs: 0 });
  }

  // 15. Rabid Wombat: "gets +2/+2 for each Aura attached to it."
  //     Adapted from Card-Forge/forge (r/rabid_wombat.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (card.name === 'Rabid Wombat') {
    const auraCount = card.enchantments?.length ?? 0;
    if (auraCount > 0) effects.push({ layer: '7c', power: auraCount * 2, toughness: auraCount * 2, enterTs: 0 });
  }

  // Magpie: "gets +1/+1 for each artifact on the battlefield."
  if (card.id === 'magpie' && !card.abilitiesLost) {
    const artifacts = allBf.filter(isArt).length;
    if (artifacts) effects.push({ layer: '7c', power: artifacts, toughness: artifacts, enterTs: 0 });
  }

  // Escaped Shapeshifter: "As long as an opponent controls a creature with flying not named Escaped Shapeshifter, this
  // creature has flying. The same is true for first strike, trample, and protection from any color."
  if (card.mirrorsFoes && !card.abilitiesLost) {
    const seen = allBf.filter(c => c.controller !== card.controller && isCre(c) && c.name !== card.name).map(c => computeCharacteristics(c, state));
    const addKeywords = ['FLYING', 'FIRST_STRIKE', 'TRAMPLE'].filter(kw => seen.some(c => c.keywords.includes(kw)));
    const addProtection = [...new Set(seen.flatMap(c => c.protection))].filter(p => p !== 'artifact' && p !== 'colorless');
    if (addKeywords.length) effects.push({ layer: 6, addKeywords, enterTs: card.enterTs ?? 0 });
    if (addProtection.length) effects.push({ layer: 6, addProtection, enterTs: card.enterTs ?? 0 });
  }

  // 15b. Jihad: "White creatures get +2/+1 as long as the chosen player
  //      controls a nontoken permanent of the chosen color."
  //      Adapted from Card-Forge/forge (j/jihad.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (isCre(card) && hasColor(card, 'W')) {
    for (const src of allBf) {
      if (src.name !== 'Jihad' || !src.chosenColor || !src.chosenPlayer) continue;
      if (state[src.chosenPlayer]?.bf.some(x => !x.isToken && hasColor(x, src.chosenColor))) {
        effects.push({ layer: '7c', ...pairOn(src, 0, 2, 1), enterTs: src.enterTs ?? 0 });
      }
    }
  }

  // 16. Hidden Path: "Green creatures have forestwalk."
  //     Adapted from Card-Forge/forge (h/hidden_path.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  if (isCre(card) && hasColor(card, 'G') && [...(state.p?.bf ?? []), ...(state.o?.bf ?? [])].some(h => h.name === 'Hidden Path')) {
    effects.push({ layer: 6, addKeywords: [KEYWORDS.FORESTWALK.id], enterTs: 0 });
  }

  // 16a. Concordant Crossroads: "All creatures have haste." Gravity Sphere: "All creatures lose flying."
  if (isCre(card)) {
    for (const src of allBf) {
      if (src.name === 'Concordant Crossroads') effects.push({ layer: 6, addKeywords: [KEYWORDS.HASTE.id], enterTs: src.enterTs ?? 0 });
      if (src.name === 'Gravity Sphere') effects.push({ layer: 6, removeKeywords: [KEYWORDS.FLYING.id], enterTs: src.enterTs ?? 0 });
      if (src.id === 'updraft_spectral') effects.push({ layer: 6, addKeywords: [KEYWORDS.FLYING.id], enterTs: src.enterTs ?? 0 });
      if (src.id === 'homesickness') effects.push({ layer: 6, walksToHomes: true, enterTs: src.enterTs ?? 0 });
      // Animate Walls: "Wall creatures can attack as though they didn't have defender." Like Animate Wall, for all.
      if (src.id === 'animate_walls' && subOf(card).split(' ').includes('Wall')) effects.push({ layer: 6, removeKeywords: [KEYWORDS.DEFENDER.id], enterTs: Number.MAX_SAFE_INTEGER });
    }
  }
  // Purification: "All non-land, non-artifact permanents are white." Itself included.
  if (!isLand(card) && !isArt(card)) {
    for (const src of allBf.filter(c => c.id === 'purification')) effects.push({ layer: 5, setColor: 'W', enterTs: src.enterTs ?? 0 });
  }

  // 16b. Goblin Caves, Goblin Shrine: "As long as enchanted land is a basic Mountain, Goblin creatures get ..."
  if (isCre(card) && subOf(card).split(' ').includes('Goblin')) {
    for (const land of allBf) {
      if (!land.enchantments?.length || !(land.subtype ?? '').includes('Basic') || !subOf(land).includes('Mountain')) continue;
      for (const aura of land.enchantments) {
        if (aura.mod?.boostsGoblins) effects.push({ layer: '7c', ...aura.mod.boostsGoblins, enterTs: aura.enterTs ?? 0 });
      }
    }
  }

  // 17. Ashnod's Battle Gear / Tawnos's Weaponry: "Target creature gets +X/+Y
  //     for as long as this artifact remains tapped." whileTappedPump is set on
  //     the source artifact by the pumpWhileTapped resolveEff case in
  //     DuelCore.js. Gating on src.tapped here (rather than a stored duration)
  //     means the bonus ends automatically the instant the artifact untaps --
  //     no separate expiry tracking needed.
  for (const src of allBf) {
    const wtp = src.whileTappedPump;
    // `all`: Thran Weaponry, every creature.
    if (!wtp || !(wtp.all ? allBf.some(x => x.iid === card.iid) && (card.type ?? '').includes('Creature') : wtp.targetIid === card.iid) || !src.tapped) continue;
    effects.push({ layer: '7c', power: wtp.power || 0, toughness: wtp.toughness || 0, enterTs: src.enterTs ?? 0 });
  }

  // 18. Enchantments of Spectral Chaos that make creatures of other permanents, or change all creatures. Each one looks
  //     at what the ones before it have done, whatever their timestamps are (CR 613.8).
  const reshapers = allBf.filter(x => RESHAPERS.has(x.id) && !x.abilitiesLost);
  if (reshapers.length && allBf.some(x => x.iid === card.iid)) {
    const each = id => reshapers.filter(x => x.id === id);
    const is = type => (card.type ?? '').includes(type) || effects.some(e => e.layer === 4 && [...(e.setTypes ?? []), ...(e.addTypes ?? [])].includes(type));
    const reshape = (src, { types, color, size, wipes }) => {
      const enterTs = src.enterTs ?? 0;
      effects.push({ layer: 4, addTypes: types, enterTs }, { layer: '7b', setPower: size[0], setToughness: size[1], enterTs });
      if (color !== undefined) effects.push({ layer: 5, setColor: color, enterTs });
      if (wipes) effects.push({ layer: 6, wipeAbilities: true, enterTs });
    };
    // Animate Lands: "Each land is a 1/2 creature of the color(s) of the mana that land could generate."
    if (is('Land')) {
      for (const src of each('animate_lands')) {
        const made = makesNoMana(card) ? [] : landColors(card, state);
        reshape(src, { types: ['Creature'], color: [...'WUBRG'].filter(c => made.includes(c)).join(''), size: [numberOn(src, 0, 1), numberOn(src, 1, 2)] });
      }
    }
    // Stream of Consciousness: "Each artifact is an artifact creature with base power and toughness each equal to its converted mana cost."
    if (is('Artifact') || (is('Creature') && each('simplicity').length)) {
      for (const src of each('stream_of_consciousness')) reshape(src, { types: ['Creature'], size: [card.cmc ?? 0, card.cmc ?? 0] });
    }
    if (is('Creature')) {
      // Simplicity: "All creatures lose all abilities and are colorless artifact creatures with base power and toughness 2/2."
      for (const src of each('simplicity')) reshape(src, { types: ['Artifact'], color: '', size: [numberOn(src, 0, 2), numberOn(src, 1, 2)], wipes: true });
      // Shift: "Switch each creature's power and toughness." Two of them cancel each other.
      if (each('shift').length % 2) effects.push({ layer: '7d', enterTs: each('shift')[0].enterTs ?? 0 });
    }
  }

  return effects;
}

// Computes the full set of characteristics for a permanent by applying all
// continuous effects in CR 613 layer order.
//
// Returns: { power, toughness, color, types, subtypes, keywords, protection, landTypeOverride }
export function computeCharacteristics(card, state) {
  // Base values (non-numeric power/toughness — e.g. "*" on CDAs — defaults to 0)
  let power     = typeof card.power     === 'number' ? card.power     : 0;
  let toughness = typeof card.toughness === 'number' ? card.toughness : 0;

  const typeStr = card.type ?? '';
  let types    = typeStr.split(' ').filter(Boolean);
  let subtypes = card.subtype ? card.subtype.split(' ').filter(Boolean) : [];
  let color    = card.color ?? '';

  let keywords   = [...(card.keywords ?? [])];
  const rawProt  = card.protection;
  let protection = [...(Array.isArray(rawProt) ? rawProt : rawProt ? [rawProt] : [])];

  const effects = collectEffects(card, state);

  // Layer 3: Text-word substitution (Sleight of Mind, Magical Hack).
  // Applied to base values before layers 4-7; baked-in field mutation ensures all
  // direct .color / .keywords reads outside computeCharacteristics also see the change.
  const l3 = effects.filter(e => e.layer === 3).sort((a, b) => getTs(a) - getTs(b));
  for (const eff of l3) {
    // Sleight of Mind changes words, never the card's own color. DuelCore writes
    // the new words into the fields that hold them, so there is nothing to do here.
    if (eff.type === 'landtype') {
      keywords = keywords.map(kw => kw === eff.from ? eff.to : kw);
    }
  }

  // Layer 4: Type-changing effects
  const l4 = effects.filter(e => e.layer === 4).sort((a, b) => getTs(a) - getTs(b));
  for (const eff of l4) {
    if (eff.setTypes)       types    = [...eff.setTypes];
    if (eff.addTypes)       types    = [...types, ...eff.addTypes.filter(t => !types.includes(t))];
    if (eff.removeTypes)    types    = types.filter(t => !eff.removeTypes.includes(t));
    if (eff.setSubtypes)    subtypes = [...eff.setSubtypes];
    if (eff.addSubtypes)    subtypes = [...subtypes, ...eff.addSubtypes.filter(t => !subtypes.includes(t))];
    if (eff.removeSubtypes) subtypes = subtypes.filter(t => !eff.removeSubtypes.includes(t));
  }
  // landTypeOverride: a land whose subtype was fully REPLACED (not just added to)
  // by a Layer-4 effect down to a single recognized basic land type it didn't
  // print (Blood Moon -> Mountain, Evil Presence -> Swamp) is treated as having
  // lost its other printed land abilities and gained only that basic type's
  // intrinsic mana ability -- an engine-level SIMPLIFICATION of these cards'
  // actual Oracle rulings (real Blood Moon doesn't remove non-type-derived
  // abilities); see docs/SYSTEMS.md S18.9. Living Lands/Kormus Bell only ADD the
  // Creature type and never touch subtypes, so they never trigger this.
  const BASIC_LAND_SUBTYPES = new Set(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']);
  const baseSubtypes = card.subtype ? card.subtype.split(' ').filter(Boolean) : [];
  const subtypesReplaced = subtypes.length !== baseSubtypes.length || subtypes.some(t => !baseSubtypes.includes(t));
  const landTypeOverride = (subtypesReplaced && subtypes.length === 1 && BASIC_LAND_SUBTYPES.has(subtypes[0]))
    ? subtypes[0]
    : null;

  // Layer 5: Color-changing effects (last writer wins per 613.9)
  const l5 = effects.filter(e => e.layer === 5).sort((a, b) => getTs(a) - getTs(b));
  for (const eff of l5) {
    if (eff.setColor !== undefined) color = eff.setColor;
  }

  // Layer 6: Ability-adding / ability-removing
  const l6 = effects.filter(e => e.layer === 6).sort((a, b) => getTs(a) - getTs(b));
  let givenAbility = null; // By a lord. recomputeTypeEffects in DuelCore.js puts it on the permanent.
  let moreAbilities = []; // By Slivers, as many as there are.
  let abilitiesLost = false; // So is this, for the activated and triggered abilities, which aren't computed here.
  let landhomes = card.landhome && !card.abilitiesLost ? [card.landhome] : [];
  let homesick = false; // Has lost the landwalks that are no keywords.
  for (const eff of l6) {
    // Homesickness: "Creatures lose landwalk abilities. Each creature that loses a landwalk ability this way gains the
    // corresponding landhome ability." LANDWALK alone only says that there is one, unless landwalkType names the land.
    if (eff.walksToHomes) {
      const lost = [
        ...keywords.map(kw => (kw === KEYWORDS.LANDWALK.id ? card.landwalkType : WALK_LANDS[kw])),
        ...(card.abilitiesLost || abilitiesLost ? [] : [card.landwalkChaotic && 'Chaotic', card.landwalkLegendary && 'Legendary']),
      ].filter(Boolean);
      keywords = keywords.filter(kw => !WALK_KW_IDS.includes(kw));
      landhomes = [...new Set([...landhomes, ...lost])];
      homesick = true;
    }
    if (eff.addAbility) givenAbility = (subtypes.includes('Plains') && eff.onPlains) || eff.addAbility;
    if (eff.addSideAbility) moreAbilities = [...moreAbilities, eff.addSideAbility];
    // Titania's Song: "loses all abilities." Wipes keywords/protection
    // accumulated so far in this sorted timestamp pass; any Layer 6 effect
    // with a LATER timestamp still applies afterward (correct CR 613
    // timestamp behavior -- no special-casing needed beyond this check).
    if (eff.wipeAbilities) {
      keywords = [];
      protection = [];
      givenAbility = null;
      moreAbilities = [];
      abilitiesLost = true;
      landhomes = [];
    }
    if (eff.addKeywords) {
      for (const kw of eff.addKeywords) {
        if (!keywords.includes(kw)) keywords.push(kw);
      }
    }
    if (eff.removeKeywords) {
      keywords = keywords.filter(kw => !eff.removeKeywords.includes(kw));
    }
    if (eff.addProtection) {
      for (const p of eff.addProtection) {
        if (!protection.includes(p)) protection.push(p);
      }
    }
    if (eff.removeProtection) {
      protection = protection.filter(p => !eff.removeProtection.includes(p));
    }
  }

  // Layer 7a: Characteristic-defining abilities (replace base P/T)
  const l7a = effects.filter(e => e.layer === '7a').sort((a, b) => getTs(a) - getTs(b));
  for (const eff of l7a) {
    if (eff.powerFn && CDA_EVALUATORS[eff.powerFn]) {
      power = CDA_EVALUATORS[eff.powerFn](card, state);
    }
    if (eff.toughnessFn && CDA_EVALUATORS[eff.toughnessFn]) {
      toughness = CDA_EVALUATORS[eff.toughnessFn](card, state);
    }
  }

  // Layer 7b: Set power and/or toughness to a specific value (last writer wins)
  const l7b = effects.filter(e => e.layer === '7b').sort((a, b) => getTs(a) - getTs(b));
  for (const eff of l7b) {
    if (eff.setPower     !== undefined) power     = eff.setPower;
    if (eff.setToughness !== undefined) toughness = eff.setToughness;
  }

  // Layer 7c: Modify power and/or toughness by delta
  const l7c = effects.filter(e => e.layer === '7c').sort((a, b) => getTs(a) - getTs(b));
  for (const eff of l7c) {
    if (eff.ifFlying && !keywords.includes(KEYWORDS.FLYING.id)) continue;
    power     += eff.power     ?? 0;
    toughness += eff.toughness ?? 0;
  }

  // Layer 7d: Switch power and toughness
  const l7d = effects.filter(e => e.layer === '7d').sort((a, b) => getTs(a) - getTs(b));
  for (const _eff of l7d) {
    [power, toughness] = [toughness, power];
  }

  // Power floor: minimum 0. Toughness is NOT floored — SBE handles toughness <= 0.
  power = Math.max(0, power);

  return { power, toughness, color, types, subtypes, keywords, protection, landTypeOverride, givenAbility, moreAbilities, abilitiesLost, landhomes, homesick };
}
