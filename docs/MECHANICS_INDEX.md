# Shandalar Mechanics Index (v1.0)

## Premodern Card Pool (data only)

`src/data/cardsPremodern.js` exports `CARD_DB_PREMODERN` -- a standalone card data array
covering the Premodern format (Fourth Edition through Scourge, 29 sets, 5408 unique cards).
Sourced from Scryfall oracle bulk data filtered by `legalities.premodern`. All entries have
`implemented:false` -- no effect handlers exist yet. Fully independent of `CARD_DB`/`cards.js`.
Ban list (33 cards) stored as `legal:false` entries. See `docs/CURRENT_SPRINT.md` for counts.

---

## Spectral Chaos, first 418 cards (2026-12-28)

Rules: SYSTEMS Section 8.5. Cards: `src/data/cardsSpectralChaos.js`. Tests: `tests/scenarios/spectral-chaos.test.js`,
`src/session/__tests__/spectralChaos.test.js`.

| Mechanic | Where |
|---|---|
| Chaotic, landhome, chaotic landwalk, one of each | `isChaotic`, `isLandOfKind`, `isOneTooMany`, `attackBan`, `canBlockDuel` in `DuelCore.js` |
| The stop between first strike damage and the rest | `resolveCombat`, `finishCombatDamagePostSteps` in `core/combat.js`, `advPhase` in `core/turn.js`, `momentOf` in `cardSupport.js`; SYSTEMS 5.3 |
| Keeping priority after a play | `hold` on `play`, `held` in `step` in `src/session/duelFlow.js`; `Commit` in `godot/Scripts/Duel/PlayerInput.cs`, `Pad.Holding` |
| Faces of cards with changed text | `reworded` in `src/session/duelView.js`; `CardView.Key`, `DuelView.Reworded` in `godot/Core/Duel/DuelGame.cs`; `CardFaces`, `CardNode` |
| When the AI casts a sweeper | `heldInMain`, `WORTH_A_WRATH` in `src/engine/AI.js` |
| Numbers of enchantments that can be changed | `src/data/cardNumbers.js`; `numberOn`, `pairOn`, `auraNumber` in `src/engine/core/numbers.js` |
| The AI never taps itself to death (Manabarbs, City of Brass, Psychic Venom) | `tapPain` in `src/engine/core/mana.js`, used by `buildTapActions` and `aiPaysUpkeep` |
| Negate, Numerical Hack, Some Enchanted Evening | `core/numbers.js`, `hackPlaces`, `hackWord`, `colorHack` in `core/effects.js`, `bestNumber`, `bestSpellNumber`, `doubleText` in `aiCards.js`; SYSTEMS 37 |
| Homesickness | `walksToHomes`, `landhomes`, `homesick` in `layers.js`, `homeMissing`, `homesGained` in `DuelCore.js` |
| Protection from colorless | `isProtectedFromSource`, `canBlockDuel`, `DECLARE_BLOCKER` in `DuelCore.js` |
| Acolytes, Latonian Cleric | `grantProtection`, `grantBandingBlue` in `DuelCore.js`, `protectFrom` in `aiCards.js`, `bandLeader` in `AI.js` |
| Bad Karma, Injury | `whenUntapped` in `DuelCore.js` |
| Wall of Life, Shiva | `gainsLifeWhenHurt` in `noteHit`, `cantBlockColor` in `canBlockDuel` |
| Purification, Animate Walls | `collectEffects` in `layers.js` |
| Damping Fields | `chooseDamageShieldSource` for `payLife1` |
| Flash | `isQuick` in `DuelCore.js`, `spellMoments` in `cardSupport.js` |
| Helms | `RESOLVE_STACK` in `DuelCore.js` |
| Life at 0 or less | `survivesZero`, `outOfLife` in `DuelCore.js` |
| New effects | `chaosCurse`, `destroyChaotic`, `setOwnPT`, `pumpHost` in `DuelCore.js` |
| Reflection | `reflected`, `storeShield` in `DuelCore.js`; `withoutSpent` drops the used ones |
| Sanctuary | `takesNoDamage`, `canBlockDuel`, `moveSanctuary` in `DuelCore.js` |
| Page's Ward | `wardUpkeep`, `wardColor` in `DuelCore.js` |
| Page's Lace | `colorLace` with `toColor` |
| Stream of Healing | `fixedXOf`, `hardenAll` in `DuelCore.js`, `withX` in `AI.js` |
| Arizona Phoenix | `exileCreature` in `CAST_SPELL`, `sizeFrom` in `RESOLVE_STACK` |
| Cleric of Sameze, Medical Training | `hardenGreen`, `hardenSelf`, `preventDamageX`; the ability is lent with `layerDef.addAbility` |
| Hyperion | `swapPowers`, `inCombat` in `DuelCore.js`, `combatScore` in `aiCards.js` |
| Oasis | `makesInstead` in `landColors` and `manaPerTap` |
| X for one of several abilities | `activate` in `duelFlow.js` asks for it once the ability is chosen |
| Chaotic as a supertype | `isInst` and `isSort` in `DuelCore.js` look for the word, as the other kinds do |
| Mental Agility | `gloomTax`, `drawOnEnter` in `DuelCore.js` |
| Dolphin King | `dolphinHelp` in `DuelCore.js`, used by `AI.js` and `session/mana.js` too |
| Ravenous Shark, Mist | `whenBlocksAreFinal` in `DuelCore.js` |
| Blue Whale | `whenCombatEnds`, `swallow`, `heldBy` in `whenPermanentLeaves` |
| Sultanic Ardor | `whenPermanentEnters`, `ardor` in `DuelCore.js` |
| Great Flood | `greatFlood`, `floats` in `DuelCore.js` |
| Updraft, Magpie | `collectEffects` in `layers.js` |
| Other blue cards | `damage2Flying`, `twiddleLandOrArtifact`, `grantFlyingWhite`, `grantForestwalkBlack`, `psychicRipple`, `daydream`, `sayersInfluence`, `massUnsummon`, `massTwiddle` in `DuelCore.js` |
| Two-sided cards | `transform` in `DuelCore.js`, `otherSide` in `duelView.js`, `CardNode.TurnOver`, `Hud.Preview` |
| Cumulative upkeep | `cumulative_U` in the upkeep, `toll` for Illusion |
| Illusions of Grandeur | `swingsLife` in `whenPermanentEnters` and `whenPermanentLeaves` |
| Copy Enchantment | `copiedEnchantment`, `hostsFor`, `playedAnew` in `DuelCore.js` |
| Imprison | `heldAway`, `ransomUpkeep`, `ransom` in `DuelCore.js` |
| Color Hack | `hackPlaces`, `hackChoices`, `hackWord` in `DuelCore.js`, `prepareSpell` in `duelFlow.js`, `bestHack` in `aiCards.js` |
| Urza's Spectral Shift | `spectralShift`, `shift` in `DuelCore.js`, `planBoost` in `aiCards.js` |
| Magic Marker | `magicMarker` in `DuelCore.js`, `prepareSpell` in `duelFlow.js`, `bestMark` in `aiCards.js` |
| Shadow | `raiseShadows` in `DuelCore.js` |
| Black Widow | `consumeCreatureDamageShields` in `DuelCore.js` |
| Floating Skull, Lesser Black Demon, White Doom | `skull`, `demonToll`, `whiteDoom` in `DuelCore.js`, their answers in `aiCards.js` |
| Vile Incantation, Soul Sucker | `ABILITY_PRICES`, `abilityManaWith` in `DuelCore.js`, `costWith` in `cardSupport.js` and `duelFlow.js` |
| Cremation | `fuelIn` in `DuelCore.js`, `planBoost` in `aiCards.js` |
| Hand of Anubis | `zMove` in `DuelCore.js` |
| Waterfall | `mod.makes` in `manaPerTap` and `makesNoMana` |
| Deadly Inflation | `gloomTax` in `DuelCore.js` |
| Vampire Bat, Medusa | `whenCombatEnds`, `whenBlocksAreFinal` in `DuelCore.js` |
| Groaning Demon, Lunacy, Starvation | `collectEffects` in `layers.js` |
| Slimeballs, Pteryx, Lunacy | `slimeUpkeep`, `shrinkUpkeep`, `shockUpkeep` in `DuelCore.js` |
| Martyr, Wall of Death | `takeTheBlow`, `spite`, `spiteOf`, `applyCreatureDamageShields` in `DuelCore.js` |
| Avenger | `avenge`, `noteDestroyed`, `noteKillers`, `hasKilled` in `DuelCore.js` |
| Ophion | `ophionMark` in `zMove`, `ophion_zombie` in `tokens.js`, `whenCreatureDies` |
| Blight (red) | `kudzuSpread`, `kudzuHosts` with `spreadsTo` in `DuelCore.js` |
| Bog Orcs | `swampUntilUpkeep` in `DuelCore.js`, `swampFor` in `layers.js` |
| Incessant Tomtoms, Dead Orc Swordsman, Gahchgah One-Eye | `gloomTax` in `DuelCore.js`, `lordItself` in `layers.js` |
| Fireblast, Prismatic Blast, Shock Wave | `xLimitsOf`, `xSymbols` in `DuelCore.js`, `withX` in `AI.js`, `spellWithX`, `mostXFor` in `duelFlow.js` |
| Plasma Balls, Grenade, Orcish Flamethrower | `burnEach`, `burnsOf`, `allAtOnce` in `DuelCore.js`, `burnPlan`, `bestWay` in `aiCards.js`, `prepareSpell` in `duelFlow.js` |
| Energy Boost | `energyBoost`, `boosted` in `DuelCore.js` |
| Keldon Walker | `walkOfTapped`, `ABILITY_PRICES.untappedBasic`, `canBlockDuel` in `DuelCore.js` |
| Mana Beetle | `graveMana` in `DuelCore.js`, `planBoost` in `aiCards.js`, `besideHand` in `duelView.js` and `Board.cs` |
| Starburst | `burstOf`, `applyCreatureDamageShields` in `DuelCore.js` |
| Pax Oliphant | `attackPrice`, `paidToAttack`, `canPayToAttack` in `DuelCore.js`, `staysHome` in `AI.js` |
| Spectral Growth, Atlas | `makesAny` in `landColors`, `landDrops` in `DuelCore.js` |
| El Timtor's Charm | `pumpHostBy` in `DuelCore.js`, `planPump` in `AI.js` |
| King of the Jungle, Highland Eagle, Elvish Aura, Hanging Vines | `lordExcept`, `ownMountains`, `ownPlains`, `ifFlying` in `layers.js` |
| Old Man Willow, Tinkerer | `willow`, `tinkerer` in `QUESTIONS` and `SECOND_ANSWERS` in `DuelCore.js` |
| Craw Chameleon, Worshipper of the Holy Flame | `recolorSelf`, `swapWhiteRed`, `landColors` in `DuelCore.js` |
| Fizzle, Drought, Forbidden Lore | `fizzle`, `parch`, `lore` in `QUESTIONS` and `SECOND_ANSWERS` in `DuelCore.js`, `lends` in `layers.js` |
| Lemming | `lemmingsJoin` in `DuelCore.js`, `planAttack`, `planBlock` in `AI.js` |
| Frumious Bandersnatch | `deathBurst` in `whenCreatureDies` in `DuelCore.js`, `foreseeFight` in `AI.js` |
| Alter Land | `alterLand` in `DuelCore.js`, `alterPlan` in `aiCards.js`, `prepareSpell` in `duelFlow.js` |
| Lifebringer | `doubleLifeGain`, `hurt` in `DuelCore.js` |
| Mystic Spirit, Ice Fiend, Life Leech, Werewolf, Blood Purist | `GROWS`, `CDA_EVALUATORS` in `layers.js` |
| Moorish General | `bandsWithPlains` in `layers.js` |
| Banshees, Meemies, Fidget | `burnEverybody`, `meemiesUpkeep`, `fidgetUpkeep` in `DuelCore.js` |
| Mildeworm, Ice Maiden | `willow` in `QUESTIONS` in `DuelCore.js`, `ANSWERS` in `aiCards.js` |
| Antimanas | `antimana` in `DuelCore.js`, `planBoost` in `aiCards.js` |
| Convert Creature, Hyperactivity | `tapsHost`, `untapHostHurt` in `DuelCore.js` |
| Solar Flare, Frenzy | `solarFlare`, `moreHandSize`, `allAttack` in `DuelCore.js` |
| Resonance, Hellfire & Damnation, Temporal Loop, Total Recall, Lifegeyser | `resonance`, `destroyEverything`, `returnEverything`, `totalRecall`, `lifegeyser` in `DuelCore.js` |
| Natural Defenses, Rampage, Grim Reaper | `naturalDefenses`, `rampageAttackers`, `destroyCreature` in `DuelCore.js` |
| Sheherazad | `startSubgame` in `DuelCore.js` |
| Abilities with a time | `TIMES`, `isTimeFor` in `DuelCore.js` |
| Shylock's Mazer, Mana Magnet, Scroll of Papyrus, Orcish Canal | `makeMana`, `manaMade` in `DuelCore.js`, `planBoost` in `aiCards.js` |
| Dale, Moor | `manaPerTap`, `isOneTooMany` in `DuelCore.js`, `landYields` in `mana.js`, `planTaps` in `AI.js` |
| Terramorph, Unstable Terrain | `terramorph`, `seismicUpkeep` in `DuelCore.js`, 14f in `layers.js` |
| Crystal Sceptre and its like, Soul Gate, Lifegiver, Holy Grail | `lifePerSpell`, `lifePerDeath`, `lifeWhenGone`, `grail` in `DuelCore.js` |
| Sequential, Viscous Blob, Felice of Many Colors, Gymnasium, The Hill | `takeForm`, `boostSelf`, `trampleSelf`, `trainPayer`, `createAnt`, `growAnt` in `DuelCore.js` |
| Village in the Clouds, Ethereal Shifter | `takesNoDamage`, `canBlockDuel`, `hurtCreature` in `DuelCore.js` |
| Perimeterradactyl, Segalasaurus, Jaccartel | `chooseSize` in `DuelCore.js`, `CDA_EVALUATORS` in `layers.js` |
| The Rings, Annihilator Orb, Time Bomb, Jayellem Tome, Symbols, Staff of Odin | `bounceOwn`, `returnTwo`, `annihilate`, `timeBomb`, `everyoneDraws`, `preventTwo`, `pingFoe`, `drawGame` in `DuelCore.js` |
| Three-Headed Cyclops | `mostBlocks`, a list in `alsoBlocks`, in `DuelCore.js`; `several` in the block question (`duelFlow.js`, `PlayerInput.cs`) |
| Madness, Pettey's Hex, Acid Rain, Ion Storm | `isMad`, `whenUntapped`, `dryAcidRain`, `softened` in `DuelCore.js` |
| Shield Bearer, Greater Demon | `guardOne`, `greatToll` in `DuelCore.js`, 11a in `layers.js` |
| Arsonist, Water Lilies, Poltergeist, Gremlin, Elvish Ranger, Great Bearded Hulker, Thief of Baghdad | `burnForest`, `copySelf`, `possess`, `jamArtifact`, `counterUnlessPaidAgain`, `destroyAnything`, `pilfer` in `DuelCore.js` |
| Mass Resurrection, Afterlife | `massResurrection`, `afterlife` in `DuelCore.js` |
| Color Blindness, the Stones, Mana Inversion, Mana Explosion | `isColorBlind`, `payersOf`, `withStones`, `invertedColors`, `explosionOf` in `DuelCore.js`; `planTaps` in `AI.js`; `mana.js` |
| Punishment, Manaddiction, Equilibrium | `punishmentUpkeep`, `manaddictionUpkeep`, `fillHand`, `maxHandSize` in `DuelCore.js` |
| Shift, Simplicity, Stream of Consciousness, Animate Lands | `RESHAPERS`, step 18 in `layers.js`; `betterWith` in `aiCards.js` |
| Multichannel, Swarm, Army Ants | `USE_CHANNEL`, `multikicker` in `DuelCore.js`; `lifeMana` in `aiCards.js`; the questions in `duelFlow.js` |
| SIFT, Undo, Dawn of the Dead, Healing Potion, Copy Chaos, Kaleidescope Beast | `sift`, `undo`, `dawnOfTheDead`, `healingPotion`, `copyChaos`, `usedAs` in `DuelCore.js` |
| Paxin's Equipment | `equip`, `gearOf`, `liftAndDoom` in `DuelCore.js`; step 11a in `layers.js`; `FITS` in `aiCards.js` |
| Entropy's Little Helper, Population Control, Psychic Storm | `TRIBUTES`, `offered` in `DuelCore.js`; `tribute` in `aiCards.js` |
| Empathy, Chain Reaction, Soulitude | `onAnyDeath` in `whenCreatureDies` in `DuelCore.js` |
| Virus, Spitting Cobra, Python, Ruin, Bricklayer | `infected`, `cured`, `sleepsBy`, `isPrey`, `ruinsOver`, `strangleUpkeep` in `DuelCore.js` |
| Lucky Number, Weakstone | `sleepers`, `wake` in `DuelCore.js`; `luckOf` in `aiCards.js` |
| Lightning Rod, Voodoo Doll, Distracting Imp | `drawnToRod`, `hexesIid` in `noteHit`, `backInUpkeepOf` in `DuelCore.js` |
| Landfall, Antiredundancy Coil, Hot Potato, Unruly Summons | `landfallAim`, `redundant`, `potato`, `summons` in `DuelCore.js`; `landfallPlan` in `aiCards.js` |
| Brainwash, Graveyard Waltz, Unnatural Selection | `lentCards`, `playedFromExile`, `freeCast`, `waltz` in `DuelCore.js`; `freeCastPlan` in `aiCards.js` |
| High Treason, Battle Swap, Defensive Maneuvers, Instigator | `isTraitor`, `tradeBlockers`, `forcedBlocks`, `incited` in `DuelCore.js` |
| Mirror, Manipulation, El Timtor's Tiny Staff | `mirrored`, `staffed` in `DuelCore.js`; `rearranged` in `aiCards.js` |
| Pipe, Semaphore, Mind Twister, Efficiency, Moonstone, Discovered Country | `retargets`, `signaled`, `wastedOn`, `moonGift`, `foesOnly` in `DuelCore.js`; `pipePlan` in `aiCards.js` |
| Half mana | `makesHalf`, `withHalf`, `halfPairs`, `burnMana` in `DuelCore.js`; `sourcesOf` in `src/session/mana.js` |
| Changeling, Mimic, Polymorph | `COPIERS`, `reformAs`, `polymorphed` in `DuelCore.js`; `polymorphPlan` in `aiCards.js` |
| Fusion, Stunt Double | `meldedOf`, `parted`, `doubled`, `neverBack` in `DuelCore.js`; `fusionPlan`, `standInPlan` in `aiCards.js` |
| Enqueue, Elric's Oath, Spectral Chaos | `waitsInLine`, `oathPrice`, `tradedPlaces` in `DuelCore.js` |
| Other green cards | `tempest`, `regenerateRed`, `onlyWallsBlock`, `tapOrUntap`, `hardenAtACost` in `DuelCore.js` |
| Other red cards | `twoMana`, `pumpPower2`, `grantFirstStrikeBlack`, `fireGreen`, `groundAndBurn`, `spontaneousCombustion`, `prometheus`, `demonToll`, `fixedXOf`, `whenCombatEnds` (Killer Bee) in `DuelCore.js` |
| Other black cards | `deathshriek`, `satansReward`, `pumpAllBlack`, `eelCounter`, `flySelf`, `grantTrampleBlue`, `grantPlainswalkRed` in `DuelCore.js` |
| What the AI knows | `aiCards.js`, by effect or card id |

---

## Overview

This document maps every gameplay mechanic in Shandalar to:

1. Design intent (GDD.md)
2. Mechanical definition (SYSTEMS.md)
3. Implementation (actual code in /src)
4. System ownership (authoritative engine boundary)

This is the **traceability layer of the entire architecture**.

It ensures:
- no orphan mechanics
- no hidden logic
- no duplicate system ownership
- no UI-driven rule drift

---

# 1. ENGINE CORE SYSTEMS

---

## 1.2 Triggered Ability System

### Description
Card-triggered event pipeline within DuelCore. Detects, enqueues, and resolves card-specific triggered abilities at explicit state transitions. Currently implemented card-specifically (no general registry).

### SYSTEMS.md Reference
- Section 17 (Triggered Ability Pipeline)
- Section 17.1 (Data Model / damageLog shape)
- Section 17.5 (Upkeep Choice UI Contract)

### Implementation
```
/src/engine/DuelCore.js   — emitEvent, processTriggerQueue, resolveTrigger, RESOLVE_CHOICE, UPKEEP_CHOICE_RESOLVE
/src/data/cards.js        — triggeredAbilities declarations
/src/hooks/useDuel.js     — resolveChoice, resolveUpkeepChoice dispatchers
/src/ui/DuelScreen.jsx    — ChoiceModal, ForceOfNatureUpkeepModal components
```

### Active Card Triggers

#### Spirit Link (inline combat trigger)
```
Status: ACTIVE
Data model: mod:{spiritLink:true} on aura card definition (not a keyword grant)
Trigger site: spiritLinkGain(state, sourceIid, amount) in DuelCore.js, called from
  - hurt: any damage to a player
  - hurtCreature: damage to a creature outside combat
  - resolveCombat: damage between attacker and blocker
The aura's controller gains the life, not the creature's.
Implementation note: Auras live in card.enchantments[] on the host creature, NOT as
standalone battlefield permanents. emitEvent loop over bf cannot find them.
Does not use triggeredAbilities pipeline.
```

#### Sengir Vampire (+1/+1 counter)
```
Status: ACTIVE (card-specific implementation; general registry deferred)
Event flow: ON_DAMAGE_DEALT -> sengirDamagedIids[] -> ON_CREATURE_DIES -> sengirCounter trigger -> P1P1 counter
Tracking field: turnState.sengirDamagedIids  (cleared each UNTAP)
```

#### Force of Nature (upkeep choice)
```
Status: ACTIVE
Event flow: UPKEEP forceOfNatureUpkeep case -> pendingUpkeepChoice (human) | inline resolution (AI)
Action: UPKEEP_CHOICE_RESOLVE { choice: "PAY_GGGG" | "TAKE_DAMAGE" }
Modal: src/ui/duel/ForceOfNatureUpkeepModal.tsx (shared desktop + mobile; desktop/mobile parity as of 2026-06-24)
```

#### Color spheres: Crystal Rod, Iron Star, Ivory Cup, Throne of Bone, Wooden Sphere
```
Status: ACTIVE (normal triggered abilities since 2026-12-31)
Data: triggeredAbilities in src/data/cards.js
AI: canSpare in src/engine/aiCards.js
Spec: docs/SYSTEMS.md Section 25
Tests: src/session/__tests__/cardSupport.test.js
```

### Status
ACTIVE (Phase 5 Completion Sprint)

---

## 1.1 DuelCore System (Combat + Turn Engine)

### Description
The central simulation engine responsible for all game state mutation, turn resolution, and combat execution.

---

### GDD Reference
- Combat system design section
- Turn-based gameplay loop

---

### SYSTEMS.md Reference
- Section 1 (Core Architecture Principle)
- Section 3 (Turn System)
- Section 4 (Action & Stack System)
- Section 5 (Combat System)
- Section 13 (Authority Hierarchy)

---

### Implementation
```
/src/engine/DuelCore.js
```

---

### Responsibilities
- Mutate GameState (ONLY authority)
- Execute turn phases
- Resolve LIFO stack (GameAction system)
- Process combat steps
- Apply state-based effects
- Enforce deterministic resolution

---

### Dependencies
- rulesets.js (mode modifiers)
- cards.js (data instantiation)

---

### Status
CORE SYSTEM (Critical)

---

#### Counter-Spell Target Resolution
Status: ACTIVE (counter-targeting sprint)
`findStackTarget(stack, tgt, counterItemId)` resolves counter targets by id
with positional fallback. BEB/REB mode state lives in `useDuelController.ts`
as `pendingMode`. Stack item click-to-target wired in `StackDisplay` via
`onItemClick` prop.

---

# 2. AI SYSTEMS

---

## 2.1 Combat AI System

### Description
Generates decision actions for enemy entities during combat.

---

### GDD Reference
- Enemy behavior design
- Tactical decision-making systems

---

### SYSTEMS.md Reference
- Section 6 (AI System)
- Section 13 (Authority Hierarchy)

---

### Implementation
```
/src/engine/AI.js
```

---

### Responsibilities
- Evaluate GameState snapshots
- Score possible actions
- Emit GameAction objects
- Select optimal decisions

---

### Strict Constraints
- Cannot mutate GameState
- Cannot resolve combat logic
- Cannot bypass DuelCore
- Must be deterministic (rngSeed aware)

---

### Status
ACTIVE

---

# 3. WORLD SYSTEMS

---

## 3.1 World Grid System

### Description
Defines the spatial coordinate system for overworld navigation.

---

### GDD Reference
- Exploration system
- World traversal design

---

### SYSTEMS.md Reference
- Section 7 (World System)

---

### Implementation
```
/src/engine/MapGenerator.js
```

---

### Responsibilities
- Generate 32x22 grid
- Assign node types
- Compute spatial relationships
- Produce deterministic map layout

---

### Node Types
- Combat
- Event
- Merchant
- Boss
- Empty

---

### Status
ACTIVE

---

# 4. RULE SYSTEMS

---

## 4.1 Ruleset System (Classic vs Modern)

### Description
Defines global rule behavior variations between Classic and Modern gameplay modes.

---

### GDD Reference
- Rule philosophy section
- MTG-inspired variation design

---

### SYSTEMS.md Reference
- Section 8 (Ruleset System)

---

### Implementation
```
/src/data/rulesets.js
```

---

### Responsibilities
- Define Classic rules behavior
- Define Modern rules behavior
- Provide rule modifiers for DuelCore
- Influence gameplay interpretation

---

### Constraints
- Cannot mutate GameState
- Cannot execute logic independently
- Must be interpreted by DuelCore only

---

### Status
ACTIVE

---

## 4.2 Keyword System

### Description
Defines evergreen mechanical abilities used across all cards.

---

### GDD Reference
- Card mechanics section

---

### SYSTEMS.md Reference
- Section 9 (Keyword System)

---

### Implementation
```
/src/data/keywords.js
```

---

### Responsibilities
- Define reusable abilities (flying, trample, etc.)
- Provide interpretive hooks for DuelCore
- Standardize effect behavior

---

### Constraints
- Stateless definitions only
- No runtime mutation logic

---

### Status
ACTIVE

---

## 4.3 First Strike -- Two-Step Combat Damage

### Description
Creatures with `FIRST_STRIKE` deal combat damage in an earlier sub-step than
non-first-strike combatants. This allows them to kill blockers (or attackers)
before taking damage back, which is the canonical Alpha/Beta-era MTG behavior.

### SYSTEMS.md Reference
- Section 9 (Keyword System)
- Section 5 (Combat System)

### Implementation
```
/src/data/keywords.js         -- FIRST_STRIKE keyword definition (id: "FIRST_STRIKE")
/src/data/cards.js            -- 40+ cards assigned KEYWORDS.FIRST_STRIKE.id in keywords[]
/src/engine/DuelCore.js       -- resolveCombat(): two-pass split
```

### Mechanism
`resolveCombat()` runs two ordered passes inside its attacker loop:

1. **First-strike pass** (`dlog "First strike damage."`) -- A combatant (attacker or
   individual blocker) deals damage only if `hasKw(combatant, KEYWORDS.FIRST_STRIKE.id)`
   is true. Trample, lifelink, Spirit Link, deathtouch, Sengir tracking all fire within
   this pass if the dealing combatant has first strike.

2. **`checkDeath(ns)`** is called between passes. Creatures killed by first-strike damage
   are removed from the battlefield before the regular pass runs.

3. **Regular pass** (`dlog "Combat damage resolving."`) -- A combatant deals damage only
   if it does NOT have first strike. Dead creatures (null from `getBF`) are skipped via
   the existing `if (!att) continue` guard; live blockers are re-derived from `ns[defW].bf`.

No ruleset gate -- first strike applies unconditionally across CLASSIC/MODERN/CONTEMPORARY.
`DOUBLE_STRIKE` is out of scope (no Alpha-era cards have it).

### Cards
White Knight, Black Knight, Elvish Archers, Tundra Wolves, Hornet Cobra, Cosmic Horror,
Yawgmoth Demon, Lance (aura grants first strike), Emerald Dragonfly (gainFirstStrikeEOT
activated ability), and others. Full list: grep `KEYWORDS.FIRST_STRIKE.id` in `cards.js`.

### Test Coverage
- `tests/scenarios/combat-damage.test.js` -- cases 4d through 4i
- `tests/e2e/first-strike-combat.spec.ts` -- FS-E2E-01 and FS-E2E-02 (desktop + mobile)

### Status
ACTIVE (implemented 2026-06-24)

---

# 5. CARD SYSTEM

---

## 5.2 Power Surge Upkeep Trigger

### Description
Enchantment that deals X damage to the active player at upkeep, where X equals the number of untapped lands they controlled at the beginning of their previous upkeep. Uses a snapshot taken during UNTAP.

### SYSTEMS.md Reference
- Section 20 (Power Surge Upkeep System)

### Implementation
```
/src/engine/DuelCore.js  — turnState.powerSurgeUntappedCount; UNTAP snapshot; UPKEEP handler
```

### Mechanism
```
turnState field: powerSurgeUntappedCount
Snapshot timing: UNTAP phase (before untap loop), only when Power Surge is on either battlefield
Consumption: UPKEEP forceOfNatureUpkeep case reads snapshot -> hurt()
Reset: set to 0 at start of every UNTAP
```

### Status
ACTIVE (Phase 5 Completion Sprint)

---

## 5.1 Card Data System

### Description
Defines immutable card templates used in gameplay.

---

### GDD Reference
- Card design system

---

### SYSTEMS.md Reference
- Section 10 (Card System)

---

### Implementation
```
/src/data/cards.js
```

---

### Responsibilities
- Define card attributes
- Define cost structures
- Define keyword/effect references

---

### Status
ACTIVE

---

## 5.3 Display P/T Helper

### Description
`getDisplayPT(card)` in `src/engine/DuelCore.js` computes UI-safe effective P/T by summing
`eotBuffs` power/toughness deltas and `counters.P1P1`/`M1M1` without requiring full game state.
Used by `FieldCard` (desktop and mobile) as a fallback for callers that don't supply state.

Since 2026-07-09, when `state` is supplied, `FieldCard` uses the full-state `getPow(c, state)` /
`getTou(c, state)` instead, fixing the Layer 7c lord/anthem effect display gap (e.g., Goblin King
anthem now correctly displays +1/+1 on goblin creatures). This carries Layers 7a-7c CDA effects
plus animated-land P/T without regressing the no-state approximation for legacy callers. Still
true: Plague Rats/Sorceress Queen/animated-land Layer 7a/7b effects inherit the old no-state gap.

For combat/SBE accuracy, always use `getPow(c, state)` / `getTou(c, state)` with state.

### Implementation
```
src/engine/DuelCore.js        -- getDisplayPT() export; getPow()/getTou() with state
src/ui/Card/FieldCard.tsx     -- desktop creature P/T badge; uses state when supplied
src/ui/Mobile/FieldCard.tsx   -- mobile creature P/T badge; uses state when supplied
src/ui/Battlefield/*.tsx      -- threads state down through Battlefield → Half → FieldCard
src/DuelScreen.tsx            -- passes duel state to Battlefield
src/ui/Mobile/DuelScreenMobile.tsx -- passes state to 4 FieldCard sites
```

### Status
ACTIVE

---

# 6. ENGINE BRIDGE SYSTEM

---

## 6.1 useDuel Hook (React ↔ Engine Adapter)

### Description
Bridge layer between React UI and DuelCore engine.

---

### GDD Reference
- UI interaction model

---

### SYSTEMS.md Reference
- Section 11 (Engine Bridge System)

---

### Implementation
```
/src/hooks/useDuel.js
```

---

### Responsibilities
- Dispatch player actions to DuelCore
- Subscribe to GameState updates
- Provide UI-safe state access

---

### STRICT PROHIBITIONS
- Cannot resolve game rules
- Cannot mutate GameState
- Cannot simulate combat outcomes
- Cannot bypass DuelCore

---

### Status
CRITICAL BOUNDARY LAYER

---

# 7. UI SYSTEMS

---

## 7.1 Combat UI Layer

### Implementation
```
/src/ui/duel/
  Battlefield.jsx
  Hand.jsx
  ManaPanel.jsx
  TargetingOverlay.jsx
```

### Responsibilities
- Render DuelCore state
- Capture player input
- Display combat progression

---

## 7.2 Overworld UI Layer

### Implementation
```
/src/ui/overworld/
  WorldMap.jsx
  EncounterModal.jsx
```

### Responsibilities
- Render MapGenerator output
- Display encounters
- Trigger exploration actions

---

## 7.3 Shared UI Components

### Implementation
```
/src/ui/shared/
  Card.jsx       — card rendering; hosts CardArtDisplay (see §7.5)
  Tooltip.jsx
```

---

## 7.5 Scryfall Art Display

### Description
Presentation-only subsystem that fetches card artwork from the Scryfall API and renders it inside card components. Falls back to emoji icons on any failure — the game is fully playable without network access.

### SYSTEMS.md Reference
- Section 16 (Scryfall Art Integration System)

### Implementation
```
/src/utils/scryfallArt.js    — fetch utility + session cache (no React)
/src/utils/useCardArt.js     — React hook: { url, loading, error }
/src/ui/shared/Card.jsx      — CardArtDisplay component (inline)
```

### Responsibilities
- Resolve oldest classic-set art_crop URL per card name
- Cache results for the browser session (max one request per card)
- Expose synchronous cache read to eliminate flicker on re-renders
- Render `<img>` when URL is available; render emoji fallback otherwise

### Strict Constraints
- No game state access or mutation
- No interaction with DuelCore, reducers, or any engine file
- Network failure must never throw or crash the UI

### Status
ACTIVE

---

## 7.4 Layout System

### Implementation
```
/src/ui/layout/
  GameWrapper.jsx
  TechnicalLog.jsx
```

---

# 8. CORE ENGINE ENTRY POINTS

---

## 8.1 Application Entry

```
/src/main.jsx
/src/App.jsx
```

### Responsibilities
- Initialize React app
- Mount UI tree
- Connect hook layer to engine

---

# 9. SYSTEM DEPENDENCY GRAPH

---

## 9.1 Core Dependencies

- DuelCore → rulesets, keywords, cards
- AI → DuelCore state snapshots
- MapGenerator → rngSeed system
- UI → useDuel only

---

## 9.2 Global Dependency

- rngSeed → ALL systems

---

# 10. SYSTEM OWNERSHIP MODEL

---

## 10.1 Absolute Authority

- DuelCore.js is the ONLY system that may mutate GameState

---

## 10.2 Decision Authority

- AI.js may only generate GameActions

---

## 10.3 Data Authority

- cards.js, keywords.js, rulesets.js are immutable definitions

---

## 10.4 Presentation Authority

- UI layer is strictly render + input only

---

# 11. ANTI-DRIFT RULES

---

The following are strictly forbidden:

### Outside DuelCore:
- GameState mutation
- turn progression
- combat resolution
- stack execution

### Inside AI:
- rule enforcement
- outcome simulation
- state mutation

### Inside UI:
- gameplay logic execution
- deterministic resolution

---

# 12. COMPLETENESS RULE

A mechanic is considered fully integrated ONLY if:

✔ Defined in GDD.md  
✔ Defined in SYSTEMS.md  
✔ Mapped here in MECHANICS_INDEX.md  
✔ Implemented in /src  
✔ Owned by exactly ONE system  

---

---

# 13. TRIGGERED ABILITY PIPELINE

---

## 13.1 Triggered Ability System

### Description
The deterministic event-driven system responsible for detecting, ordering, and resolving all triggered abilities. Operates entirely within the reducer-driven game state (DuelCore.js). No runtime listeners — triggers are evaluated at explicit state transitions.

---

### GDD Reference
- §3.2.3 Turn Structure (upkeep triggers: Juzam Djinn, Force of Nature, Sengir Vampire)
- §3.3 Special Mechanics (Sengir Vampire, Force of Nature)
- §8 Phase 6 Deliverable 1

---

### SYSTEMS.md Reference
- Section 17 (Triggered Ability Pipeline)
- Section 17.1 (Data Model)
- Section 17.2 (Trigger Registration)
- Section 17.3 (Supported Event Types)
- Section 17.4 (Trigger Queue and Resolution Order)
- Section 17.5 (Upkeep Choice UI Contract)
- Section 17.6 (Protection Enforcement)
- Section 17.7 (Example Mapping)

---

### Implementation
```
/src/engine/DuelCore.js   — event emission, trigger evaluation, queue processing, RESOLVE_CHOICE reducer
/src/data/cards.js        — triggeredAbilities declarations on Sengir Vampire and Force of Nature
/src/hooks/useDuel.js     — resolveChoice dispatcher exposed to UI
/src/ui/DuelScreen.jsx    — ChoiceModal component (triggered ability choice UI for player)
```

---

### Responsibilities
- Emit structured events at all trigger-eligible state transitions (`ON_UPKEEP_START`, `ON_CREATURE_DIES`, `ON_DAMAGE_DEALT`, `ON_BLOCK_DECLARED`)
- Evaluate `triggeredAbilities[]` declarations against emitted events
- Enqueue valid Trigger Instances; process queue before phase advance
- Suspend queue when `pendingChoice` is set (`requiresChoice: true`); resume after `RESOLVE_CHOICE`
- Maintain `turnState.damageLog` for source-tracking conditions (Sengir Vampire)

---

### Active Triggers

| Card | Event | Behavior |
|------|-------|---------|
| Sengir Vampire | `ON_DAMAGE_DEALT` → `ON_CREATURE_DIES` | Logs damage source; adds +1/+1 counter when a damaged creature dies this turn |
| Force of Nature | `ON_UPKEEP_START` | Opens `ChoiceModal`: pay GGGG or take 8 damage; AI auto-resolves |

---

### Strict Constraints
- All trigger evaluation is synchronous and deterministic
- No timers, defaults, or implicit auto-resolution for player choices (`Determinism Requirement` §17.5.3)
- Protection is enforced inline (not through trigger queue) — see §17.6

---

### Status
ACTIVE (Phase 6 Deliverable 1 ✅ Complete)

---

---

# 14. HOLY GROUND — LANDWALK SUPPRESSION

---

## 14.1 Holy Ground System

### Description
Castle modifier for Delenia (White). Suppresses all landwalk-type keywords on opponent creatures when the defending player controls Holy Ground. Enforced statically at keyword evaluation points — no trigger queue involvement.

---

### GDD Reference
- §4 (The Five Mages — Delenia Holy Ground)
- §8 Phase 6 Deliverable 2

---

### SYSTEMS.md Reference
- Section 19 (Holy Ground — Landwalk Suppression)

---

### Implementation
```
/src/engine/DuelCore.js  — hasKw (optional state param); canBlockDuel (optional state param)
```

---

### Responsibilities
- Return `false` for any `*WALK` keyword when defending player has `holy_ground` on battlefield
- Thread `state` into `canBlockDuel` blocking-legality check
- No cascade into trigger queue; pure inline enforcement

---

### Strict Constraints
- Does NOT grant protection, prevent targeting, or affect non-landwalk keywords
- Backward-compatible: existing call sites without `state` arg behave identically

---

### Status
ACTIVE (Phase 6 ✅ Complete — Option B)

---

# 15. POWER SURGE UPKEEP SYSTEM

---

## 15.1 Power Surge System

### Description
Upkeep damage trigger for Power Surge enchantment. Damage equals the number of lands the active player controlled that were untapped at the start of their previous upkeep (snapshot taken during UNTAP before the untap loop runs).

---

### GDD Reference
- §3.3 Special Mechanics (Power Surge)
- §8 Phase 6 Deliverable 3

---

### SYSTEMS.md Reference
- Section 20 (Power Surge Upkeep System)

---

### Implementation
```
/src/engine/DuelCore.js  — turnState.powerSurgeUntappedCount; UNTAP snapshot; UPKEEP handler
```

---

### Responsibilities
- Snapshot untapped land count during UNTAP (only when Power Surge is in play)
- Apply snapshot as damage during UPKEEP via `hurt()`
- Reset snapshot to 0 each UNTAP regardless of Power Surge presence

---

### Active Trigger

| Card | Snapshot Event | Damage Event | Behavior |
|------|---------------|-------------|---------|
| Power Surge | UNTAP start | UPKEEP | Deals X damage where X = untapped lands at previous upkeep start |

---

### Status
ACTIVE (Phase 6 ✅ Complete)

---

---

# 16. PERSISTENCE SYSTEM

---

## 16.1 Unlockables Persistence

### Description
Cross-run persistence of artifact ownership flags via `localStorage`. Allows unlocked artifacts to survive browser refreshes and new runs. In-run game state is not persisted.

### GDD Reference
- §5 (Artifacts and Unlockables)

### SYSTEMS.md Reference
- Section 21 (Persistence System)

### Implementation
```
/src/OverworldGame.jsx   — lazy useState initializer reads on mount; useEffect([artifacts]) writes on every change
```

### Responsibilities
- Read `shandalar_unlockables` from `localStorage` on app mount
- Write updated owned flags on every `setArtifacts` call
- Fail silently on any `localStorage` error (quota, private browsing, malformed JSON)
- `OW_ARTS` remains source of truth for artifact metadata; only `owned` flags are persisted

### Strict Constraints
- UI-layer concern only — no DuelCore involvement
- No migration logic — `OW_ARTS` defaults are always the safe fallback
- No user-visible errors; `console.warn` is the maximum noise level

### Status
ACTIVE (Phase 5 Completion Sprint)

---

## 16.2 Duel State Persistence (Save/Resume)

### Description
Full save-and-resume for in-progress duels. When the player closes or reloads the tab
mid-duel, the current GameState is stored under `shandalar:duel` in localStorage. On the
next load, a `ResumeDuelModal` prompts the player to resume or start fresh. Completing a
duel (win/lose/forfeit) automatically clears the save.

### GDD Reference
- Not in original GDD; added as a session-integrity improvement.

### SYSTEMS.md Reference
- Section 21 (Persistence System)

### Implementation
```
src/hooks/usePersistence.ts          -- saveDuel / loadDuel / clearDuel / usePersistence(state, enabled)
src/ui/duel/ResumeDuelModal.tsx      -- resume-or-discard modal (shared, desktop + mobile)
src/engine/DuelCore.js               -- LOAD_STATE reducer case (exempt from s.over guard)
src/DuelScreen.tsx                   -- resume flow wiring (desktop)
src/ui/Mobile/DuelScreenMobile.tsx   -- resume flow wiring (mobile)
src/hooks/__tests__/usePersistence.test.ts   -- 6 Vitest unit tests
tests/e2e/duel-persistence.spec.ts   -- 10 Playwright e2e tests (desktop + mobile)
```

### localStorage key
`shandalar:duel` -- stores the full JSON-serialized GameState.

### Responsibilities
- `saveDuel(state)`: serialize and write to localStorage; swallows any write error.
- `loadDuel()`: read and JSON.parse; returns null if key absent or JSON is malformed.
- `clearDuel()`: remove the key; swallows any error.
- `usePersistence(state, enabled)`: useEffect that calls saveDuel on every state change
  when `enabled` is true. `enabled` is false while the resume-decision modal is shown,
  preventing the fresh initial state from overwriting the saved duel before the player decides.
- `LOAD_STATE` action replaces the entire reducer state wholesale via `return action.state`.
- `handleDuelEndWithClear` wraps `onDuelEnd` in both screen components so clearDuel() is
  always called on any exit path (win/lose/forfeit/game-over timer).

### Strict Constraints
- Duel persistence only -- overworld state is NOT persisted here.
- `LOAD_STATE` is the sole engine coupling; it must remain a one-liner in DuelCore.js.
- No partial-state patching -- the entire GameState is serialized and restored as-is.
- Fail silently on any localStorage error (private browsing, quota exceeded).

### Status
ACTIVE (Sprint 8)

---

---

## §17 — Priority Window System

**Reducer actions:** `OPEN_PRIORITY_WINDOW`, `PASS_PRIORITY`  
**State fields:** `priorityWindow` (boolean), `priorityPasser` (null | 'p' | 'o')  
**UI component:** `src/ui/ActionBar/InstantPriorityBar.tsx`  
**SYSTEMS.md reference:** §18  

### How it works
When a phase advance is requested, `requestPhaseAdvance()` checks whether either player has an instant in hand or a non-mana activated ability on the battlefield. If neither player has options, `ADVANCE_PHASE` fires immediately. If either side has options, `OPEN_PRIORITY_WINDOW` is dispatched. The window blocks `ADVANCE_PHASE` until both players have passed via `PASS_PRIORITY`. Suppressed entirely when `castleMod.name === 'SILENCE'` or `dungeonMod === 'SILENCE'`.

### AI behavior
The AI evaluates its hand for affordable instants, casts the first one it finds targeting the player, then immediately dispatches `PASS_PRIORITY({ who: 'o' })`.

When the AI casts a spell on its own turn, a `useEffect([s.stack?.length])` in DuelScreen
(and DuelScreenMobile) detects the stack growing from 0 to N while `active === 'o'` and
opens a priority window. This ensures the player always gets a response window for AI casts,
regardless of whether `applyAiActionsWithPriority` already opened one (the early-return guard
`if (s.priorityWindow || s.over) return` prevents double-opens).

### Traceability
- Implemented: Phase 6 Deliverable 2
- Source: `src/engine/DuelCore.js` (`OPEN_PRIORITY_WINDOW`, `PASS_PRIORITY` cases)
- Hook exposure: `src/hooks/useDuel.js` (`openPriorityWindow`, `passPriority`)
- Fix PW-AI-01: `src/DuelScreen.tsx` and `src/ui/Mobile/DuelScreenMobile.tsx` stack-length useEffect grow case

### Status
ACTIVE (Phase 6 + PW-AI-01 fix)

---

## §18 — Channel Repeatable Mana

### Description
Channel sorcery grants the casting player a repeatable mana ability: pay 1 life, add 1 {C}. Usable any number of times during the caster's main phase as long as life > 1.

### GDD Reference
§3.2.5 Stub effects resolved — Channel row.

### SYSTEMS.md Reference
Section 22 — Channel Repeatable Mana Action.

### Traceability

| Feature | Action Type | Engine Location | Card Data |
|---------|-------------|-----------------|-----------|
| Channel repeatable mana | `USE_CHANNEL` action | `DuelCore.js` `USE_CHANNEL` case | `cards.js` channel entry (`effect: "channel"`) |

### Implementation
- `case "channel"` in `resolveEff` sets `channelActive: true` on the casting player.
- `USE_CHANNEL` reducer: guards `channelActive` and `life > 1`; applies `hurt()` for 1 damage; adds 1 `{C}` to mana pool.
- CLEANUP: `channelActive` set to `false` for both players.
- UI button: conditional render in `DuelScreen.tsx` adjacent to player Banner.
- AI: greedy `USE_CHANNEL` emissions in `planMain` before spell selection.

### Status
ACTIVE (Phase 6)

---

---

## 1.3 cardHandlers.js — Effect Execution

### Description
Card effect implementations extracted from DuelCore.js for maintainability.
Imported exclusively by DuelCore.js.

### SYSTEMS.md Reference
Section 29 (cardHandlers.js Effect Execution Module)

### Implementation
```
/src/engine/cardHandlers.js
```
### Status
ACTIVE

---

## 2.2 AI Virtual Mana Simulation

### Description
The AI's multi-spell planning loop (`planMain`) uses a virtual state to track mana spent and produced across sequential spell evaluations without mutating `GameState`.

**`evaluateAndCast`:** After `buildTapActions` selects which lands/artifacts to tap, their mana is credited into `vManaAfterTap`. The spell's cost (colored + generic) is then deducted into `poolAfterCast`, which is stored in `newVirtualState.o.mana`. Each subsequent spell evaluated in the loop starts from this post-cast pool, preventing double-counting of already-tapped sources.

**`applyVirtualPlay`:** When a played card has `effect === 'addMana'` and a `mana` array (e.g. `["B","B","B"]` for Dark Ritual), those characters are credited into the virtual pool. This allows `scoreTurnPlan` to correctly evaluate follow-up cast affordability after ramp spells.

### SYSTEMS.md Reference
- Section 6 (`evaluateAndCast` entry)

### Implementation
- `src/engine/AI.js` — `evaluateAndCast` (`poolAfterCast` block), `applyVirtualPlay` (`addMana` credit block)

### Invariant
New `addMana` cards added to `cards.js` must use a flat `mana` array of color characters for `applyVirtualPlay` to credit them. String-only `mana` fields are not credited.

---

## 2.3 MCTS Module

### Description
Monte Carlo rollout engine used by AI.js for move scoring. Simulates policy-guided play-outs
from candidate game states to estimate win probability.

Phase 7 (initial): random play policy (`randomMainAction`, `randomAttack`), life+power heuristic
fallback (`heuristicWinner`), even-split time budget across candidates.

Phase 7 upgrade (MCTS rollout quality audit): `policyMainAction` (land-first, highest-CMC
affordable spell), `policyAttack` (evasion-aware, avoids suicidal attacks), `evaluateBoard`
weighted board evaluator (life delta, board power/toughness with evasion weights, hand size,
mana development), UCB1 bandit budget allocator with 3-iteration seed phase per candidate.

### SYSTEMS.md Reference
Section 28 (MCTS Monte Carlo AI Module)

### Implementation
```
/src/engine/MCTS.js
```
### Status
ACTIVE

---

## 3.2 World Magic Spell System

### Description
Eight overworld power-up spells: 5 passive (always-on effects) and 3 active (player-triggered).
Found on the map or purchased from sages.

### SYSTEMS.md Reference
Section 23 (World Magic Spell System)

### Implementation
```
/src/engine/MapGenerator.js  — WORLD_MAGICS export (definitions)
/src/OverworldGame.jsx        — worldMagics[], wmCooldowns state; acquisition; activation handlers
/src/ui/overworld/WorldMagicPanel.jsx — inventory display + activate buttons
```
### Status
ACTIVE (Phase 7)

---

## 3.3 Dungeon Clue System

### Description
Dungeons are hidden (clued: false) at map generation. Two paths to reveal: sage purchase (25g)
or post-duel card-vs-clue choice. Unclued dungeons are invisible and non-interactive.

### SYSTEMS.md Reference
Section 24 (Dungeon Visibility)

### Implementation
```
/src/engine/MapGenerator.js   — dungeonData.clued initialization
/src/OverworldGame.jsx         — handleSage, postDuelChoice state, completeDelivery
/src/ui/overworld/PostDuelChoiceModal.jsx — choice UI
```
### Status
ACTIVE (Phase 7)

---

## 3.4 City Conquest & Liberation

### Description
Towns can be conquered when mana link events expire. Conquered towns disable services and
offer a Liberate fight option. Loss condition: ≥60% of towns conquered.

### SYSTEMS.md Reference
Section 25 (City Conquest & Liberation)

### Implementation
```
/src/engine/MapGenerator.js  — townData.conquered initialization
/src/OverworldGame.jsx        — conquest logic in expiredEvents loop; useEffect loss check;
liberate context in handleDuelResult
/src/ui/overworld/TownModal.jsx — conquered town UI, Liberate tab
```
### Status
ACTIVE (Phase 7)

---

## 3.5 Delivery Quest System

### Description
~40% of towns have delivery quests at map generation. Player carries an item to a destination
town for a reward (mana link, gold, or card). One active delivery at a time.

### SYSTEMS.md Reference
Section 26 (Delivery Quest System)

### Implementation
```
/src/engine/MapGenerator.js  — delivery quest generation in generateMap post-processing
/src/OverworldGame.jsx        — activeDelivery state; completeDelivery useCallback;
HUD delivery banner
```
### Status
ACTIVE (Phase 7)

---

## 3.6 Enemy Tier System

### Description
Three tiers of random encounter enemies (HP 10/14/18), plus henchman tier (HP 24-27,
unbribeable) that spawns after move 80. HP values match original MicroProse game.

Henchmen (HENCHMAN_TABLE) now spawn as tracked, fog-gated, chaseable map sprites
rather than triggering a blind unfleeable popup with no map presence. On spawn they
are placed 3-5 tiles from the player (outside the radius-2 vision box) so they are
always fogged at the moment of spawn but reachable as the player continues exploring.
The `isHenchman: true` marker on the enemy object prevents multiple concurrent henchmen
from stacking. `canFlee: false` is carried on the enemy object itself and is forwarded
to `openEncounterPopup` at both collision sites.

The `tickEnemyAI` chase trigger distance was reduced from 4 to 2 to match the player's
actual vision radius (`revealAround`'s 5x5 box). No enemy can begin closing distance
from a tile the player cannot see.

### SYSTEMS.md Reference
Section 27 (Enemy Tier System)

### Implementation
```
/src/engine/MapGenerator.js             -- MONSTER_TABLE (corrected HP), HENCHMAN_TABLE
/src/engine/EnemyAI.js                  -- chase threshold reduced from 4 to 2
/src/hooks/useOverworldController.js    -- henchman spawns into enemies[] as real sprite;
                                           canFlee threaded through both collision sites;
                                           __overworldState/__overworldSetEnemies/
                                           __overworldSetMoves sandbox test globals added
/src/ui/overworld/Sprite.jsx            -- spriteForHenchman(colorLetter) export (unchanged)
/tests/e2e/henchman-visibility.spec.ts  -- E2E regression suite (10 tests, 2 viewports)
```

### Monster variety (terrain-decoupled selection)
Encounter monster archetype/color/sprite is decoupled from the tile biome so the player sees a
variety of monsters everywhere (difficulty/tier unchanged).
```
/src/engine/MapGenerator.js          — pickMonster(tier, rand): tier-appropriate pick from a
                                        RANDOM biome list (rand injected; no ambient randomness)
/src/ui/overworld/Sprite.jsx         — KIND_BY_ARCH; spriteForMonster prefers archetype kind
                                        (terrain kind kept as fallback)
/src/hooks/useOverworldController.js — 5 encounter sites now call pickMonster(...) instead of
                                        MONSTER_TABLE[terrain.id] (initial/spontaneous spawn,
                                        ruin guardian, two collision lookups)
/tests/scenarios/monster-variety.test.js — tier clamping + cross-biome variety
```
See SYSTEMS.md 27.2.

### Status
ACTIVE (Phase 7)

---

## 7.6 Dual Land & Special Land UI

### Description
Color picker UI for dual lands and City of Brass. DualLandColorPicker renders when
a multi-producing land is tapped; player selects which color to add.
City of Brass additionally dispatches CITY_OF_BRASS_DAMAGE after the choice.
GraveyardPopover renders when player clicks their graveyard zone.

### SYSTEMS.md Reference
No dedicated section — presentation layer only.

### Implementation
```
/src/ui/duel/TargetingOverlay.jsx  — DualLandColorPicker, LotusColorPicker, BopColorPicker components
/src/DuelScreen.tsx                — pendingDualLand state; GraveyardPopover inline component; graveyardPopover state
```
### Status
ACTIVE (implemented during Phase 6 cutover)

---

---

# 6. UI / PLATFORM SYSTEMS

---

## 6.1 Mobile Responsive Layout System

### Description
Two breakpoints govern layout divergence:

- **768px** (`useIsMobile`) — OverworldGame viewport, D-pad sizing, toolbar.
- **640px** (`useMedia('(max-width: 640px)')`) — duel screen selection: `DuelScreenMobile` at ≤ 640px, `DuelScreen` above.

`DuelScreenMobile` is a fully separate component tree in `src/ui/Mobile/`. It reads from the same `useDuel` store — no game logic fork. Desktop layout is unmodified at all breakpoints above 640px.

### GDD Reference
N/A — presentational layer only.

### SYSTEMS.md Reference
See `docs/MOBILE_VS_PC.md` (authoritative reference for all platform layout divergence).

### Implementation
```
/src/hooks/useIsMobile.js        — OverworldGame layout gate (≤ 768px, ResizeObserver)
/src/hooks/useMedia.ts           — generic matchMedia hook; used for ≤ 640px duel gate
/src/hooks/usePhaseAdvance.ts    — phase-advance logic shared by DuelScreen + DuelScreenMobile
/src/DuelScreen.tsx              — desktop/tablet duel screen (> 640px)
/src/ui/Mobile/                  — compact phone duel layout (≤ 640px):
  DuelScreenMobile.tsx             root; engine wiring, AI loop, selection state
  Topbar.tsx / PhaseBar.tsx / PhaseRibbon.tsx
  Banner.tsx / ZoneChip.tsx
  Row.tsx / PipRow.tsx
  FieldCard.tsx / HandCard.tsx / LandPip.tsx
  ActionBar.tsx / LogSheet.tsx
  styles.module.css
/src/OverworldGame.jsx           — renders DuelScreenMobile ≤ 640px, DuelScreen above
/docs/MOBILE_VS_PC.md           — complete divergence table and future-change rules
```

### Strict Constraints
- Detection hooks are read-only from game-state perspective — they only read viewport dimensions
- Engine files (`DuelCore.js`, `AI.js`, etc.) must never be conditioned on any mobile flag
- Both duel screens read from the same `useDuel` store — data layer must never fork
- Compact-phone layout changes belong in `src/ui/Mobile/`; do not add `isMobile` branches inside `DuelScreen.tsx` for ≤ 640px concerns

### Status
ACTIVE (Phase 7 — Mobile Support; compact duel screen added post-Phase 7)

## Mana Tap Undo

- Trigger: Player taps a land (`TAP_LAND`) or mana artifact (`TAP_ART_MANA`) during `MAIN_1` or `MAIN_2` while `spellsThisTurn === 0`
- Available: Until the player casts a spell or the phase advances
- Effect: Untaps all sources tapped this turn, removes the mana from pool
- UI: "Undo Taps" button in `ActionBar`, visible only when undo is available (`canUndoMana === true`)
- Implementation: `UNDO_MANA_TAPS` action in `DuelCore.js`; `manaTapSnapshot` state field in `buildDuelState`

## §19 — Difficulty System

### §19.1 Difficulty config (`src/data/difficulties.js`)

Keys: `APPRENTICE`, `MAGICIAN`, `SORCERER`, `WIZARD`. Each entry defines: `startingLife`, `tierLife[3]`, `bossBase`, `bossPerKill`, `deckSize[2]`, `colorWeights[5]`, `offColorMultiplier`, `landRatio`, `landVariance`, `landColorVariance`.

### §19.2 Deck generation

Pure function `generateStartingDeck(color, difficultyId, seed)` returns `string[]` of card IDs. No engine imports. Depends on `CARD_DB` from `cards.js` only.

### §19.3 Life values

- Player start: `difficulty.startingLife` (set in `OverworldGame.jsx`, passed as `overworldHP` to `buildDuelState`)
- Monster: `difficulty.tierLife[tier-1]` (computed in `openEncounterPopup`, stored in `extraData.oppLife`, threaded to `buildDuelState` via `duelCfg.oppLife`)
- Boss: `difficulty.bossBase + magesDefeated.length * difficulty.bossPerKill` (computed in `handleChallenge`)

### §19.4 SYSTEMS.md reference

See `docs/SYSTEMS.md` §33.

---

## §20 StackDisplay Mobile Collapse (UI)

### Description
`StackDisplay` on mobile (`isMobile === true`) starts collapsed. A centered pill button shows the current stack depth. Tapping the pill expands the full card splay. A collapse button inside the expanded panel returns to the pill. A `useEffect` watching `stack.length` auto-expands the panel when a new item is pushed.

### SYSTEMS.md Reference
Section 4 (Action & Stack System) — stack visibility is a UI concern; engine state is unchanged.

### Implementation
```
src/ui/Stack/StackDisplay.tsx  — collapsed state, prevLenRef, auto-expand effect, pill render, collapse button
e2e/sandbox.spec.ts            — tests 7F (updated), 7G (new)
```

### data-testid inventory
| testid | state |
|---|---|
| `stack-display` | both collapsed (outer div) and expanded (outer div) |
| `stack-pill` | collapsed only — inner span inside the pill div |
| `stack-collapse-btn` | expanded mobile only — button in top-right of panel |
| `stack-top-card` | expanded only — top card full render |

### Status
ACTIVE (Sprint 7 — mobile collapse feature)

---

## E2E: Priority Window — AI Spell Cast

### Description
Tests 5 & 6 in `e2e/duel-controller.spec.ts` verify that when a spell lands
on the stack during the AI's turn, the player receives a priority window
before the spell resolves.

### GDD Reference
Phase 2 — Priority Window system.

### SYSTEMS.md Reference
Section 31.3 (E2E Testing Infrastructure).

### Traceability

| Feature | File | Mechanism |
|---|---|---|
| Stack push sets priorityWindow | `DuelCore.js` CAST_SPELL case | `priorityWindow: true` in returned state |
| Priority window close resolves stack | `useDuelController.ts` priorityWindow effect | `resolveStack()` after both players pass |
| AI direct cast in tests | `e2e/duel-controller.spec.ts` | `CAST_SPELL {who:'o'}` bypasses AI planner |

### Status
ACTIVE — covered by e2e tests 5 (desktop) and 6 (mobile)

## 1.3 Layer System

### Description
Pure function module that computes a permanent's characteristics by applying
continuous effects in CR 613 layer order (4 -> 5 -> 6 -> 7a -> 7b -> 7c -> 7d).

### SYSTEMS.md Reference
Section 18 (Layer System)

### Implementation

```
src/engine/layers.js          -- computeCharacteristics, CDA_EVALUATORS
src/engine/DuelCore.js        -- getPow, getTou, hasKw (thin wrappers)
src/data/cards.js             -- layerDef field on CDA/lord/pump cards
```

### Key Concepts
- `layerDef` field on permanents/auras describes their layer contribution
- `enterTs` on permanents provides timestamp ordering within a layer
- `layerClock` on GameState is the monotonic timestamp counter
- `eotBuffs[]` entries may carry `layerDef` for temporary layer effects

### CDA Card Traceability

| Card | Evaluator key | Oracle rule | Notes |
|---|---|---|---|
| Plague Rats | `plagueRats` | P/T = number of Plague Rats in play | Counts both players' copies |
| Nightmare | `swampCount` | P/T = number of Swamps you control | Controller's Swamps only |
| Gaea's Liege | `forestCountLiege` | Non-attacking: controller's Forests; Attacking: defending player's Forests | Uses `card.attacking` flag; corrected from `forestCount` (audit fix) |
| Keldon Warlord | `keldonWarlord` | P/T = number of non-Wall creatures you control (including itself) | Wall check: `x.subtype?.includes('Wall')`; corrected from !x.tapped/self-exclusion (audit fix) |

### Status
ACTIVE

## 5.X Ward / Protection Auras

### Description
Auras granting protection from a color. Protection prevents blocking, targeting,
and damage from sources of that color.

### Cards
black_ward, blue_ward, green_ward, red_ward, white_ward

### Implementation
```
cards.js:   effect:"enchantCreature", mod:{protection:["X"]}
layers.js:  collectEffects reads aura.mod.protection -> Layer 6 addProtection
DuelCore.js: canBlockDuel reads computeCharacteristics().protection when state present
```

### Status
ACTIVE (implemented this sprint)

---

## 5.Y Invisibility

### Description
Aura that makes the enchanted creature unblockable except by Walls.

### Cards
invisibility

### Implementation
```
cards.js:    effect:"enchantCreature", mod:{invisibility:true}
DuelCore.js: canBlockDuel checks at.enchantments[].mod.invisibility; returns false
             unless blocker subtype includes 'Wall'
```

### Status
ACTIVE

---

## 5.Z Animate Wall

### Description
Aura that enchants a Wall and removes its DEFENDER keyword, allowing it to attack.

### Cards
animate_wall

### Implementation
```
cards.js:    effect:"enchantCreature", mod:{removeKeywords:["DEFENDER"],enchantWallOnly:true}
layers.js:   collectEffects emits Layer 6 removeKeywords from aura.mod.removeKeywords
DuelCore.js: enchantCreature handler checks mod.enchantWallOnly before attachment;
             rejects non-Wall targets
```

### Status
ACTIVE

---

## 5.AA Earthbind

### Description
Aura that conditionally strips flying from a creature and deals 2 damage if it had flying at attach time.

### Cards
earthbind

### Implementation
```
cards.js:    effect:"enchantCreature", mod:{earthbind:true}
DuelCore.js: enchantCreature handler: if host has flying at attach time, deal 2 damage
             and mutate the newly-attached aura record to add removeKeywords:[FLYING].
             Damage checked via checkDeath. Layer engine removes FLYING via the
             mutated aura's removeKeywords field.
```

### Status
ACTIVE

---

## 5.AB Creature Bond

### Description
Aura that deals damage equal to the enchanted creature's toughness to its controller when it dies.

### Cards
creature_bond

### Implementation
```
cards.js:    effect:"enchantCreature", mod:{creatureBond:true}
DuelCore.js: zMove (since COMBAT-1, before that checkDeath): however the creature dies
DuelCore.js: checkDeath scans dyingCard.enchantments BEFORE zMove strips them.
             Calls hurt(ns, w, tou, 'Creature Bond') for each creatureBond aura.
             tou read via getTou(dyingCard, ns) at time of death.
```

### Status
ACTIVE

---

## 5.AC Venom

### Description
Aura that destroys the other creature in a block at end of combat when a non-Wall creature is involved.

### Cards
venom

### Implementation
```
cards.js:    effect:"enchantCreature", mod:{venom:true}
DuelCore.js: DECLARE_BLOCKER: if attacker or blocker has venom aura and the other
             creature is not a Wall, adds that creature's iid to
             turnState.venomTargets[].
             advPhase COMBAT_END: iterates venomTargets, calls zMove/gy on each
             creature not flagged regenerating, then clears venomTargets.
             turnState init: both full init and turn-change partial reset include
             venomTargets: [].
```

### Status
ACTIVE

---

---

## GROUP P BATCH (2026-06-04)

### pumpAttackersEOT
Morale: attacking creatures get +1/+1 until end of turn.
```
cards.js:    effect:"pumpAttackersEOT"
DuelCore.js: resolveEff case "pumpAttackersEOT" -- iterates both sides' bf,
             appends {power:1,toughness:1} to eotBuffs of all attacking creatures.
```
### Status: ACTIVE

---

### cantAttackTurn
Wall of Dust on-block trigger: blocked creature can't attack on its controller's next turn.
```
cards.js:    effect:null, onBlock:"banBlockedAttacker"
DuelCore.js: resolveCombat -- Wall of Dust checks c.blocking after damage, sets
             blocked.cantAttackTurn = ns.turn + 1.
             DECLARE_ATTACKER -- guard: if c.cantAttackTurn >= s.turn, reject.
```
### Status: ACTIVE

---

### Group P resolveEff batch
New cases: debuffNonwhiteEOT, destroyAllArtifacts, inferno6, damageAttackers1,
jovialEvil, destroyAllBlack, ashesToAshes, stormSeeker, destroyForests, typhoon,
bloodLust, detonate, pumpWallsEOT, mightstoneAttackPump, energyTap,
gainFirstStrikeEOT, removeFlying, destroyBlueCreature, damage4Any, untapTarget,
psionicEntity, globalDebuffPower1EOT, debuffTargetPower1EOT, preventDamage1Any,
preventDamage1Creature, ebonyHorse, fightTargets, warBarge, jadeStatue,
grantBandingEOT, addManaWithSelfDamage.
```
DuelCore.js: resolveEff switch, after case "fog"
```
### Status: ACTIVE

---

---

## Mechanic: Tutor Modal System (2026-06-05)

### What it does
Interactive library search for cards with `effect:"tutor"`. Replaces the old random-pick behavior. Player sees full library filtered by type/color with search and sort. AI uses `scoreLibCard()` heuristic.

### Implementation
```
DuelCore.js: resolveEff case "tutor": → sets pendingTutor (shuffled lib)
DuelCore.js: CHOOSE_TUTOR, DECLINE_TUTOR → resolve or dismiss tutor
useDuelController.ts: AI pendingTutor block, scoreLibCard() helper
src/ui/duel/TutorModal.tsx: player-facing search UI
```

### Status: ACTIVE

---

## Mechanic: Transmute Artifact (2026-06-05)

### What it does
Three-step modal flow: sacrifice artifact → search for artifact → pay mana difference (if any) → ETB. Uses pendingTutor with _transmuteMode flag for the search step.

### Implementation
```
cardHandlers.js: "Transmute Artifact" onResolve → sets pendingTransmuteSacrifice
DuelCore.js: CONFIRM_TRANSMUTE_SACRIFICE, DECLINE_TRANSMUTE_SACRIFICE, CHOOSE_TUTOR_TRANSMUTE
DuelCore.js: CONFIRM_TRANSMUTE_PAY, DECLINE_TRANSMUTE_PAY
src/ui/duel/TransmuteSacrificeModal.tsx: sacrifice selection UI
src/ui/duel/TransmutePayModal.tsx: mana payment UI
```

### Status: ACTIVE

---

---

## Bug Fix Log

### Fix: a spell that killed both players counted as a loss for one of them (BOTH-DIE-1)

- `DuelCore.js` dealt the damage of Earthquake, Hurricane, Psionic Blast and others to one player after the other, and the
  duel ended with the first one. `resolveEff` now compares before and after with `allAtOnce`: if one spell or ability took
  both players to 0, the duel is a draw (CR 104.4a). Test: `tests/scenarios/both-players-die.test.js`.

### Fix: the Godot version crashed now and then in play and when closing (GODOT-FINALIZER-1)

- .NET frees unused Godot resources on a thread of its own. That crashed the game when Godot freed a node showing
  the same resource at that moment, when the same scene or shader was loaded again, or while the game closed.
- `godot/Scripts/Held.cs` now lets go of them on the main thread, keeps scenes and shaders loaded, and stops the
  clean-up before the game closes. Each map has its own copy of its light, since the scene file stays loaded.
- The first two causes crashed 4 of 11 stress runs before and 0 of 27 after. With only those fixed, 7 of 84 dungeon
  runs and 6 of 44 duels still crashed. With the third fixed too, it was 0 of 48 and 0 of 80.

### Fix: desktop duel board clipped the player's creatures below ~1000px viewport height (DUEL-BOARD-HEIGHT-1)

- **Real Shandalar bug, reachable in every campaign duel on a common laptop screen.** At
  1280x800 the desktop duel's center column gave the whole battlefield 272px. The player's
  half got 38px of it, and a 96x134 creature card was clipped to its row label. A click at the
  card's centre hit `banner-you`. The player could not see their own creatures at any viewport
  height below roughly 1000px. Found through Learn Mode scenario mode (Unit 1.4 attacker
  clicks), where it showed as a 62px player half.
- Cause 1, `src/ui/Battlefield/Half.tsx`: the opponent's half was `flexShrink: 0` with visible
  overflow, so it never went below its content height. The player's half was `flex: 1` with a
  zero basis, so it got only the leftover. All of the squeeze came out of the player's half.
- Cause 2, `src/DuelScreen.tsx`: both 88px life banners were stacked in the center column.
  Even a fair split could not fit a creature row per side at 800px. The halves plus the ribbon
  need about 455px with full-size cards.
- Fix (desktop only; the mobile-width `DuelScreen` path and `DuelScreenMobile` are unchanged):
  - Both banners moved to a left rail beside the board (`data-testid="banner-rail"`, opponent at
    the top, player at the bottom). `Banner` gained `layout="rail"`, and `LifeTotal` gained `fill`.
    The battlefield gets 176px back at every height.
  - Both halves start from their content height and shrink in proportion to it. Only the
    player's half grows into spare height, as before.
  - The desktop scenario-mode lesson panel (`src/ui/duel/ScenarioOverlay.module.css`) docks in
    the rail's empty middle so it does not cover the board that moved right.
- After, at 1280x800: player half 215.9px (campaign), 238.3px (scenario). Card fully visible,
  centre click lands. Below about 790px (campaign) the player's creature row scrolls and stays
  clickable at the card's centre. At 1280x720 the card is 73% visible.
- Mobile (390x844) was never affected. The compact duel screen's battlefield is a scroll area
  and the card was already fully visible there.
- Tests: `tests/e2e/duel-board-height.spec.ts` (sandbox duel) and Learn-S17 in
  `tests/e2e/learn-scenario.spec.ts` (scenario), both at 1280x800 and 390x844. Learn-S14/S15
  are no longer `test.fixme`. Full write-up: `docs/LEARN_MODE.md` section 8.

### Fix: MCTS rollout spins forever on any ADVANCE_PHASE-blocking pending state (MCTS-ROLLOUT-1)

- **Real engine bug, reachable in play.** `rollout()` in `src/engine/MCTS.js` looped
  forever whenever a simulated state reached `CLEANUP` with `pendingCleanupDiscard`
  set for the human player. DuelCore's `ADVANCE_PHASE` returns the state unchanged
  while that prompt is open, nothing inside a rollout dispatches
  `RESOLVE_CLEANUP_DISCARD`, so `s.turn` never advanced and the loop's only bound
  (`(s.turn - startTurn) < depthLimit`) never fired. `AI.js` reaches `rollout()`
  through `getBestMove()` on every AI turn, so this spun the browser tab, not just
  the test suite.
- Because the spin is synchronous it blocks the worker's event loop, which is why
  `src/engine/__tests__/AI.sim.test.js` **hung** rather than failing: its own 30s
  per-test timeouts could never fire. The whole `@engine` gate was unrunnable.
- Looked flaky (roughly 2 runs in 3) only because the engine shuffles with
  `Math.random()`, so each run is a different game. Seeding the PRNG made it
  deterministic at seed 0.
- Predicted three months earlier: the `A4 -- PRIORITY WINDOW INTERACTION` note in
  `MCTS.js`'s header (2026-05-23) describes this exact mechanism for
  `priorityWindow`, concludes rollouts are "immune in practice", and leaves the
  latent risk standing. Adding `pendingCleanupDiscard` (SYSTEMS.md S29) later made
  it reachable. That note is now marked closed.
- Fix, two parts in `src/engine/MCTS.js`:
  - `stepOnce()` resolves a pending cleanup discard itself, with the same
    deterministic "discard the last N" policy DuelCore already applies on the AI's
    own side of that branch.
  - `rollout()` carries an absolute step cap (`depthLimit * 40`). Seven `pending*`
    states block `ADVANCE_PHASE` and a rollout can only answer one; the rest now
    degrade to the heuristic evaluation instead of hanging the caller.
- Verified: 150 consecutive seeded games terminate with a winner; `AI.sim.test.js`
  passes 5/5 across 5 consecutive runs. Full diagnosis in `docs/TEST_AUDIT_LOG.md`.

### Fix: Feint and Telekinesis bypassed tap centralization (TAP-CENTRAL-2)

- **Real engine bug.** `feintTapBlockersPreventDamage` and
  `telekinesisTapPreventUntapSkip` in `src/engine/DuelCore.js` both set the tapped
  flag inline rather than calling `tapPermanent`, so neither emitted `ON_TAP` and
  no tap-triggered ability (Relic Bind, Blight, Psychic Venom, Haunting Wind,
  Powerleech, Artifact Possession) could see the event.
- Both tap a permanent **already on the battlefield**, a genuine untapped->tapped
  transition. Confirmed against `docs/MagicCompRules 20260417.pdf` **CR 603.2e**:
  an ability that triggers on "becomes tapped" fires only when a permanent already
  on the battlefield changes from untapped to tapped.
- Fix: both route through `tapPermanent`. It no-ops on an already-tapped permanent,
  so `preventCombatDamageDealt` and `untapStepsSkipRemaining` are applied
  separately rather than in the same map.
- **Not changed:** the third inline site, in `tawnosCoffinReturn`. That creature
  *enters* the battlefield tapped (or phases in tapped), and CR 603.2e is explicit
  that entering in that state never counts as becoming tapped -- routing it through
  `tapPermanent` would emit a spurious `ON_TAP`.
- Caught by `tests/scenarios/tap-centralization.test.js` TAP-14, which is exactly
  what that tripwire exists for. TAP-14 now asserts the identity of each of the
  three permitted sites instead of a bare count, so a future bypass cannot hide
  behind a count bump.


### Fix: dungeon-tileset.spec.ts console-error checks tripped by unrelated Google Fonts failures (DUNGEON-TILESET-TEST-1)

- Not a product bug -- `tests/e2e/dungeon-tileset.spec.ts` tests 1 and 7 asserted
  `consoleErrors` (any `console.error`/`pageerror`) equals `[]`, but Chromium's generic
  "Failed to load resource" message carries no URL, so it can't distinguish a real
  broken dungeon sprite from `index.html`'s external Google Fonts `<link>` requests,
  which hang/reset under this environment's outbound network policy. All 135 sprite
  paths the component can request (`src/ui/dungeon/DungeonMap.jsx`) were confirmed
  present on disk -- no missing/misnamed asset.
- Fix (test-only): added a `requestfailed` listener scoped to `/assets/dungeon/` in
  both tests (matching the existing `/assets/dungeon/` scoping already used by test
  7's 404 `response` listener) to catch real dungeon-asset failures precisely, and
  excluded the unattributable generic "Failed to load resource" message from the
  broader `consoleErrors` check, since it's already covered precisely by the
  URL-scoped listener.

### Fix: engine-fatal-error-overlay.spec.ts pre-existing timeouts (ENGINE-ERR-TEST-1)

- ENGINE-ERR-03/04 (mobile suite): `waitForDuel()` polled for
  `[data-testid="duel-screen"]`, which `src/ui/Mobile/DuelScreenMobile.tsx` never
  renders (only `DuelScreen.tsx` does) -- an already-established gap worked around
  elsewhere (`tests/e2e/land-destruction-pyramids.spec.ts` and others) via
  `duel-screen-wrapper`. Added the same `waitForDuelMobile()` helper here.
- Also found and fixed a real product gap while investigating: the mobile
  `ActionBar.tsx`'s actual clickable "End Turn" button (no-selection default state)
  never had `data-testid="end-turn-button"` -- only the disabled "Ending Turn..."
  placeholder did. Added the testid to `src/ui/Mobile/ActionBar.tsx`, matching the
  desktop `ActionBar.tsx` which already has it on both states.
- ENGINE-ERR-02/04 (Exit-to-Overworld navigation): the initial `page.goto()` (default
  `waitUntil: 'load'`) was blocking ~25s on the same Google Fonts hang described
  above, consuming nearly the entire 30s test timeout before the test even reached
  the exit-click step. Switched all `page.goto()` calls to
  `{ waitUntil: 'domcontentloaded' }`, matching the established convention already
  documented in `tests/e2e/ante-system-complete.spec.ts`.
- Additionally, `page.waitForURL()` was found to never resolve in this Playwright
  build even when the target URL already matches current state (it waits for a
  *future* navigation event; the reload here completes before the call is reached,
  so there's no event left to observe). Replaced with `expect(page).toHaveURL('/')`,
  a polling web-first assertion that checks current state and resolves correctly.

### Fix: AI turn permanently deadlocks under Silence, with no log trace (SILENCE-DEADLOCK-1)

- Root cause: `OPEN_PRIORITY_WINDOW` in `DuelCore.js` is a silent no-op whenever a
  `SILENCE` castle/dungeon modifier is active (`priorityWindow` never becomes `true`).
  `useDuelController.ts`'s "priority window close effect" only clears the AI loop's
  re-entry guard (`aiRef.current`) on a `true -> false` transition, which under Silence
  can never happen -- so once the AI cast a spell (pushing it to the stack) while
  Silence was active, `aiRef.current` stayed `true` forever and the AI main loop's
  `s.active !== 'o' || aiRef.current` guard permanently blocked further AI action.
  Nothing threw, so the existing `reportFatalAiError`/`EngineErrorOverlay` crash-overlay
  safety net never engaged either -- the game just froze at "Opp thinking..." with no
  error and nothing in the log explaining why.
- Fix: added a "Silence stack watchdog" `useEffect` in `useDuelController.ts` that
  detects the dead-end directly (stack non-empty, `priorityWindow` false, Silence
  active) and resolves the stack + clears `aiRef.current` itself, instead of waiting on
  a close-transition that can't occur.
- `OPEN_PRIORITY_WINDOW`'s Silence no-op in `DuelCore.js` now also calls `dlog()` so the
  in-game LOG records "Silence prevents a priority window from opening." when it
  happens.
- Added a general AI stall watchdog (`useDuelController.ts`, `AI_STALL_TIMEOUT_MS`)
  that reuses the existing `reportFatalAiError`/`EngineErrorOverlay` machinery as a
  timeout-based fallback for any other/future AI-turn deadlock that isn't a thrown
  error, so it surfaces a diagnosable overlay instead of hanging silently.
- Regression test: `PW-05c` in `src/engine/__tests__/phase6.test.js`.
- **Superseded 2026-12-27** by DUNGEON-RULES-1: Silence no longer stops priority windows, so `PW-05b` and `PW-05c` are gone.

### Fix: Demonic Hordes upkeep drawback fires on wrong player's turn (DH-UPKEEP-1)

- `demonicHordesUpkeep` in `DuelCore.js` was missing the active-player guard present on sibling
  "your upkeep" triggers (`forceOfNatureUpkeep`, `landTax`, `erhnamsUpkeep`, `kudzuUpkeep`).
- Added `if (w !== ns.active) break;` as the first line of the case body to match the established pattern.
- Regression tests DH-01 through DH-04 added to `src/engine/__tests__/phase6.test.js`.
- E2E coverage (desktop + mobile) added to `e2e/sandbox.spec.ts` (describe block `DH-E2E-01`).

> **Skip log (Step 3):** Group P section for `docs/CURRENT_SPRINT.md` was skipped because "Group P" text already exists there (eject condition triggered).

### Fix: Tapped creatures cannot block (rule 509.1a)

- `canBlockDuel` in `DuelCore.js` now returns `false` immediately when `bl.tapped` is true.
- This is the first guard in the function, before any keyword checks.
- AI.js already pre-filtered tapped creatures; this fix closes the gap for player-declared blocks.
- Regression test: `src/engine/__tests__/blocking.test.js`

### Fix: AI taps summoning-sick mana dorks for mana (B-SS1)

- `computeAvailableMana` and `buildTapActions` filtered non-land activated-mana sources with `!c.tapped` only; `planActivatedAbilities` also lacked the check.
- Added `!c.summoningSick` / `c.summoningSick` guard to all three sites in `AI.js`.
- Regression test: `src/engine/__tests__/AI.summoningSick.tap.test.js`

### Fix: ACTIVATE_ABILITY stack + mana cost (ACT-STACK-1)

| System | Mechanic | Description |
|---|---|---|
| `DECLARE_ATTACKER` | DEFENDER keyword | Creatures with DEFENDER were not blocked from being declared as attackers. Guard added to `DuelCore.js` `DECLARE_ATTACKER` case. |
| Terror (AI) | restriction filter | AI `selectTarget` ignored `card.restriction`, allowing Terror to target black/artifact creatures. `restriction='nonArtifactNonBlack'` and `'nonBlack'` now filtered in `selectTarget` `isRemoval` branch. `destroyTapped` also restricted to tapped targets only. |
| Regrowth (AI) | targeting | `regrowth` was in `targetsSelf` list, returning `['o']` and logging "targeting Opponent". Moved to explicit guard: returns `null` if `state.o.gy` is empty, returns `[]` otherwise. DuelCore resolves from `caster.gy` directly, ignoring targets. |
| Dark Ritual (AI) | follow-up gate | AI cast Dark Ritual without a castable follow-up. `evaluateAndCast` now checks post-cast virtual state for at least one affordable non-mana spell before emitting `PLAY_CARD` for `addMana` effects. |
| `ACTIVATE_ABILITY` | stack + mana cost | Non-mana activated abilities now push to `s.stack` with `isAbility:true` and open `priorityWindow`. Mana cost (non-tap portion) is now parsed and paid via `canPay`/`payMana` at activation time. `RESOLVE_STACK` guards `isAbility` to prevent ability items entering battlefield or graveyard. |
| Goblin Balloon Brigade | combat-phase activation | Priority window now opens during `COMBAT_ATTACKERS` and `COMBAT_BLOCKERS` when non-mana activated abilities exist on the battlefield, enabling instant-speed use. |
| Prodigal Sorcerer / Royal Assassin | player targeting | `pendingActivate` ping-type abilities now enable Banner `onLifeClick` on both desktop and mobile, firing `ACTIVATE_ABILITY` with `'o'`/`'p'` as target. `pendingActivate` state moved to `useDuelController.ts`. |

### Combat Priority Windows (B33)

- `COMBAT_ATTACKERS` and `COMBAT_BLOCKERS` are declare-only phases. `TAP_LAND`, `TAP_ART_MANA`,
  and `ACTIVATE_ABILITY` are rejected at the engine level with a rule log entry.
- `COMBAT_AFTER_ATTACKERS` and `COMBAT_AFTER_BLOCKERS` are full priority windows. Instants and
  non-mana activated abilities are legal. Both phases are in `ABILITY_PRIORITY_PHASES`.
- Done Attacking (`COMBAT_ATTACKERS`, player's turn) and Done Blocking (`COMBAT_BLOCKERS`,
  opponent's turn) call `advancePhase()` directly, not `requestPhaseAdvance()`, so the
  priority window opens in the subsequent AFTER phase rather than the declare phase.
- AI uses `planInstantResponse()` for both AFTER phases.
- No-attacker skip (B14) extended: if `attackers` is empty, `advPhase` skips
  `COMBAT_AFTER_ATTACKERS`, `COMBAT_BLOCKERS`, and `COMBAT_AFTER_BLOCKERS` and jumps to `MAIN_2`.

### Fix: AI mulligan re-firing during priority windows (AI-MULL-1)

- Root cause: `shouldMulligan` in `AI.js` had no terminal pregame state. The instant-response
  priority effect in `useDuelController.ts` calls `aiDecide` every time a priority window opens
  during the player's turn, including on turn 1 after a spell cast. `shouldMulligan` re-evaluated
  on each call and could return true repeatedly, dispatching MULLIGAN actions that are not valid
  priority responses -- `priorityPasser` for 'o' was never set, stalling the window permanently.
- Fix:
  - `buildDuelState` (DuelCore.js): adds `mulliganDecided: false` to both player objects.
  - MULLIGAN reducer (DuelCore.js): sets `o.mulliganDecided: true` for `who === 'o'`; no-ops if
    already true. Player mulligans are unaffected.
  - New MULLIGAN_KEEP reducer (DuelCore.js): sets `o.mulliganDecided: true` with no other state
    change; used when the AI decides to keep its opening hand.
  - `shouldMulligan` (AI.js): bails immediately when `state.o.mulliganDecided` is true.
  - Instant-response priority effect (useDuelController.ts): rejects MULLIGAN/MULLIGAN_KEEP during
    an open priority window, falls back to PASS_PRIORITY as defense-in-depth.
- `mulliganDecided` uses strict `=== true` / `=== false` checks so old test states (where the
  field is `undefined`) are unaffected and existing tests remain valid.
- Regression test: `tests/scenarios/ai-mulligan-no-restall.test.js`

### Activated Mana Abilities (creature sources)

Cards with `activated: { cost: "T", effect: "addMana", mana: "<color>" }` route through
`ACTIVATE_ABILITY` -> `resolveEff`. The `manaItem` passed to `resolveEff` must explicitly
set `mana: act.mana` at the top level -- spreading `{ ...card }` is insufficient because
`mana` is nested under `activated` on creature cards, not at the card root.

### Fix: Black Lotus cancel sacrifices card before color pick (BL-CANCEL-1)

- `ACTIVATE_ABILITY` `addMana3Any` branch called `zMove` immediately, sacrificing Lotus before the color picker opened. Cancel had no way to restore it.
- Fix: removed `zMove` from `ACTIVATE_ABILITY`; sacrifice moved into `CHOOSE_LOTUS_COLOR` (after player confirms a color).
- New `CANCEL_LOTUS` action untaps the card and clears `pendingLotus`/`pendingLotusIid` with no mana added and no sacrifice.
- `UNDO_MANA_TAPS` now returns `s` unchanged when `pendingLotus === true`; cancel path owns rollback while picker is open.
- `manaTapSnapshot` now taken during `addMana3Any` tap so the undo button appears after Lotus activation.
- `handleLotusCancel` in `useDuelController.ts` dispatches `CANCEL_LOTUS` before closing the modal.
- Playwright tests: `tests/e2e/lotus-cancel-undo.spec.js` (T1, T3-T5 desktop; M1-M2 mobile).

### Fix: AI land destruction -- silent no-op on Sinkhole / Strip Mine / Demonic Hordes (AI-LAND-1)

Root cause (two-part):

1. `selectTarget()` in `AI.js` had no branch for `effect === 'destroyTargetLand'`. It fell through
   to the final `targetsSelf`/`targetsOpp` check, returned `[]` (not `null`), and the spell was
   cast with zero targets. `DuelCore.js`'s `destroyTargetLand` case was a silent no-op when `tgtC`
   was falsy (no `dlog` call on the failure path).

2. `ACTIVATE_ABILITY` in `DuelCore.js` hardcoded `s.p.bf` / `caster: "p"` throughout. The AI's
   `ACTIVATE_ABILITY` dispatch included no `who` field, so the card lookup always searched
   `s.p.bf` (the human's battlefield) and found nothing -- returning `s` unchanged.
   Additionally, no `sac` cost parsing existed, so Strip Mine could not pay its sacrifice cost.

Fixes:

| Site | Change |
|---|---|
| `AI.js` `selectLandToDestroy()` (new helper) | Picks the highest-value opposing land to destroy: nonbasics first, then scarcest-color basic, then any land. Returns `null` if no lands exist (causes caller to skip the cast). |
| `AI.js` `selectTarget()` | New `destroyTargetLand` branch calls `selectLandToDestroy`, returns `null` when no target exists (correctly skips cast). Covers Sinkhole, Stone Rain, Ice Storm. |
| `AI.js` `planActivatedAbilities()` | New Strip Mine branch (`isLand(c)` + `sac` cost) and Demonic Hordes branch (`!isLand(c)` + no `sac`) each call `selectLandToDestroy` and push `ACTIVATE_ABILITY` when a target exists. |
| `AI.js` `dcActions` translator | Added `who: 'o'` to `ACTIVATE_ABILITY` dispatch so DuelCore routes to the AI's battlefield. |
| `DuelCore.js` `ACTIVATE_ABILITY` | Now reads `w = action.who \|\| 'p'` and uses `s[w]` throughout the non-mana cost-payment and stack-push section. Defaults to `'p'` for backward compatibility. Added `sac` cost parsing (step 2): sacrifices the activating permanent before pushing the ability to the stack. |
| `DuelCore.js` `destroyTargetLand` resolution | Added `else` fizzle branch: `dlog(ns, "${card.name} fizzles -- no valid land target.", "effect")` when `tgtC` is absent or not a land. Matches the existing `destroyBlueOrCounter` fizzle pattern. |

Cards affected: Sinkhole (B, BB), Stone Rain (R, 2R), Ice Storm (G, 2G) -- spell path.
Strip Mine (colorless land, T+sac), Demonic Hordes (B, BBB+T) -- activated-ability path.

Follow-up (not in this fix): Mishra's Factory and Birds of Paradise activated abilities remain
player-only (`s.p` hardcoded) and are not yet planned by the AI. Any future AI ability planning
for those cards can rely on the `who`-aware `ACTIVATE_ABILITY` engine path without further
engine changes.

Regression tests: `tests/scenarios/ai-land-destruction.test.js` (18 Vitest unit tests -- Groups
A/B/C/D covering DuelCore resolution, ACTIVATE_ABILITY who-routing, sac cost, AI target
selection, and AI planActivatedAbilities for both Strip Mine and Demonic Hordes).

---

# 17. PRIORITY WINDOW SYSTEM

---

## 17.1 Priority Window

### Description
Interactive pause layer that opens after a spell is cast onto the stack, giving
both players the opportunity to respond with instants before the stack resolves.
The window closes when both players pass priority in succession. Restricted to
interactive phases (MAIN_1, MAIN_2, END) via a `PRIORITY_WINDOW_PHASES` whitelist.

### SYSTEMS.md Reference
- Section 18 (Priority Window)
- Section 18.10 (AI priority behavior)

### Implementation
```
/src/engine/DuelCore.js
-- OPEN_PRIORITY_WINDOW action: sets s.priorityWindow = true, s.priorityPasser = null
-- PASS_PRIORITY action: records passer; resolves stack when both players have passed
-- ADVANCE_PHASE guard: blocked while s.priorityWindow === true
-- Stack grow 0->N while active === 'o': triggers window open

/src/hooks/useDuelController.ts
-- Priority window close effect (lines 139-158)
-- AI priority response effect (lines 164-177)
-- Stack-length watcher (lines 182-192)
-- applyAiActionsWithPriority() (lines 198-207)

/src/ui/ActionBar/InstantPriorityBar.tsx
-- Player-facing "Pass Priority" / "Waiting..." UI element
```

### State Fields
```
s.priorityWindow: boolean        -- true while window is open
s.priorityPasser: 'p' | 'o' | null -- who has already passed; null = neither
```

### Resolution Flow
```
CAST_SPELL -> stack grows -> priorityWindow opens
-> player sees InstantPriorityBar
-> player passes (PASS_PRIORITY 'p') OR AI passes (PASS_PRIORITY 'o')
-> when both have passed -> RESOLVE_STACK fires -> window closes
-> if stack still non-empty -> window reopens
-> when stack empty -> ADVANCE_PHASE unblocked
```

### PRIORITY_WINDOW_PHASES Whitelist
```
MAIN_1, MAIN_2, END
```
Auto-opening is suppressed outside these phases to prevent spurious windows
during COMBAT_ATTACKERS, COMBAT_BLOCKERS, etc.

### AI Behavior (SYSTEMS.md §18.10)
AI passes priority immediately unless it has an instant-speed response available.
AI response is evaluated by `AI.js` planPriority(); result dispatched via
`applyAiActionsWithPriority()` in `useDuelController.ts`.

### Status
ACTIVE (Phase 6 Sprint 7)

---

## Overworld Tileset Rendering + Connected Terrain

Replaces flat CSS-color terrain backgrounds with layered pixel-art sprite rendering on a
**continuous grass base**, paired with a terrain-generation change that clusters biomes into
**connected regions**. Shared desktop/mobile render path (single `WorldMap`, no viewport branch).

| Entry | Location |
|---|---|
| Connected-region terrain gen | `src/engine/MapGenerator.js` — coherent value-noise field (`cerp`/`buildLattice`/`sampleLattice`), quantile-remapped to a cost-monotonic biome ladder, wavy water coast. See SYSTEMS.md 7.3.1 |
| Render data + helpers | `src/ui/overworld/terrainRenderer.js` — frozen coordinate tables, `hashTile`, `terrainGroup`, `getGroundLayers`, `getTint`, `getDecorations` |
| Tilesheet loader + per-tile canvas | `src/ui/overworld/WorldMap.jsx` — module-level singleton image loader (`useTilesheets`); `MapTile` draws grass base + tint + decorations on a per-tile canvas (taller by `OVERFLOW_TOP` so trees overflow upward) beneath all overlays |
| Neighbor-group computation | `src/ui/overworld/WorldMap.jsx` — `WorldMap` passes `groundNeighbors` (same-group N/S/E/W flags) per tile for water/swamp autotile edges |
| Assets | `src/assets/tiles/forest_tileset.png` (128x240), `src/assets/tiles/forest_decorations.png` (256x256) |
| Tests | `tests/e2e/overworld-tileset.spec.ts` (sprite-not-flat, determinism, fallback; 1280x800 + 390x844); `tests/scenarios/map-terrain-clustering.test.js` (determinism, proportions, connectivity, clustering) |

### Asset pack / license
TopDownFantasy-Forest (aamatniekss). Free license: commercial OK, no redistribution/resale,
no AI training.

### Grass-unified render + biome legibility
All LAND biomes (PLAINS, FOREST, MOUNTAIN, ISLAND, SWAMP) share one continuous grass base, so
the ground never breaks at tile edges. Biomes are conveyed by a subtle low-alpha per-biome tint
(`getTint`: FOREST green, MOUNTAIN grey-brown, ISLAND coastal blue, SWAMP faint murk) plus
decoration scatter (trees=forest, rocks=mountain, mushrooms+dark grass=swamp, blades/flowers=
plains). Only WATER (connected ponds/coast) and SWAMP's dark-grass overlay autotile via the
3x3 (9-slice) `blobSubOffset` (soft feather for swamp, center-fallback shoreline for water).

### Determinism
All sprite/tint/decoration selection is deterministic from tile (x,y) via `hashTile`. No
`Math.random()`. Decorations are 0-2 per tile with deterministic scale variation to avoid
repetition. The terrain field itself is deterministic from the map seed (SYSTEMS.md 7.3.1).

### Fallback
Until both PNGs settle (or if either fails to load), the per-tile canvas stays transparent
and the existing `TERRAIN_BG` flat color shows through — the map is never blank. `imageSmoothingEnabled = false`
and `image-rendering: pixelated` everywhere (16px source at 34px dest is an accepted 2.125x soft upscale).

### Known gaps (deferred art pass)
- MOUNTAIN has no matching tile — rendered as grass + grey tint + dense rock-cluster (reads as
  rocky highland, not a true mountain).
- Tint is a flat per-tile fill — region borders are not feathered (acceptable since regions are
  now connected; border feathering deferred).
- ISLAND has no distinct tile — grass + faint coastal tint.

### Status
ACTIVE (overworld presentation + terrain generation)

---

## Dungeon Map Tileset Rendering

Replaces flat CSS-color floor/wall tiles and emoji entity tokens in `DungeonMap.jsx` with
pixel-art sprites from the **0x72 DungeonTilesetII v1.7** pack (CC0 license — free for
commercial/AI-assisted use, no attribution required).

| Entry | Location |
|---|---|
| Floor tiles | `src/ui/dungeon/DungeonMap.jsx` — position-hash variant pick (`(x*31+y*17)%8+1`) across `floor_1..floor_8`; deterministic, no `Math.random()` |
| Wall autotiling | `src/ui/dungeon/DungeonMap.jsx` — exported pure function `getWallVariant(grid, x, y)` maps 4-neighbor adjacency (N/S/E/W WALL flags) to `wall_top_*`, `wall_left/mid/right`, `wall_outer_*` sprite names |
| Enemy tokens | `src/ui/dungeon/DungeonMap.jsx` — exported `ENEMY_SPRITE_MAP` const maps archKey+tier to sprite base name; 4-frame idle animation via `useAnimFrame` hook (~600ms/frame) |
| Treasure tokens | `src/ui/dungeon/DungeonMap.jsx` — `chest_full_open_anim` (cardRarity set) or `chest_empty_open_anim` (cardRarity null), 3-frame hold-on-last |
| Exit token | `src/ui/dungeon/DungeonMap.jsx` — `floor_ladder` sprite with existing `exitPulse` CSS opacity animation |
| Player token | `src/ui/dungeon/DungeonMap.jsx` — `wizzard_f_idle_anim_f0..f3` cycling with existing `wizPulse` glow filter |
| Assets | `public/assets/dungeon/sprites/` (135 individual frame PNGs), `public/assets/dungeon/atlas_floor.png`, `public/assets/dungeon/atlas_walls_low.png` |
| Dungeon sandbox | `src/App.jsx` — `?dungeon=sandbox` URL param renders `DungeonMap` directly with a fixed-seed dungeon; exposes `window.__dungeonState()` for tests |
| Tests | `tests/e2e/dungeon-tileset.spec.ts` (sprite rendering, fog-of-war guard, chest rarity, exit pulse, player frame cycling, 404 guard; 1280x800 + 390x844) |

### ENEMY_SPRITE_MAP — single edit point

`ENEMY_SPRITE_MAP` in `DungeonMap.jsx` maps each archKey to `[tier1_base, tier2_base, tier3_base]`
sprite base names. To remap a sprite, change only this const — the animator reads it at runtime.

### Fog-of-war
Unrevealed cells render as solid `#050302` with no sprite — fog behavior unchanged from the
flat-color implementation. The LOS/reveal logic lives entirely in `DungeonGenerator.js` and
`useOverworldController.js` and is untouched.

### Asset license
0x72 DungeonTilesetII v1.7 by 0x72. CC0 1.0 Universal. No attribution required.

### Status
ACTIVE (dungeon presentation only — no state, logic, or generator changes)

---

## Overworld Structure Icon Sprites (2026-06-20)

TOWN, DUNGEON, CASTLE, and RUIN structure tiles on the overworld map now render
via generated PNG icons instead of Unicode emoji inside a near-black gradient plaque.

| Aspect | Detail |
|---|---|
| Icons | 5 static 32x32 RGBA PNGs in `src/assets/sprites/structures/`: `town.png`, `dungeon.png`, `castle.png`, `castle-defeated.png`, `ruin.png` |
| Generator | `tools/gen-structures.py` -- same Pillow/4x-supersample/LANCZOS technique as `gen-sprites.py`; fully deterministic, CC0 |
| Castle color | Castles no longer vary icon by controlling mage color. Icon is the same for all active castles; defeated state uses a separate pre-rendered desaturated `castle-defeated.png` (not a runtime CSS filter) |
| Rendering | `<img>` element with `objectFit: contain`, `imageRendering: pixelated`, `filter: drop-shadow(...)`, sized to 70% of the tile. `castleColor` kept for the `ow-label` mage-name; `plaqueStyle` removed |
| Dead code | `.ow-plaque*` CSS rules and `@keyframes castleBreath` removed from `OW_STYLES` in `WorldMap.jsx` |
| License | Original generated art, CC0 1.0. See `src/assets/sprites/CREDITS.md` |

---

## Overworld Character Sprites + Directional Walk Cycle

Replaced the CSS-div/inline-SVG character renderer in `Sprite.jsx` with image-based
pixel-art sprite sheets, and revived `playerAnimRef` into a rendered directional walk
cycle on both desktop (keyboard) and mobile (tap-to-move).

| Aspect | Detail |
|---|---|
| Sheet format | One `<kind>.png` per creature (`mage`, `pegasus`, `spider`, `zombie`, `goblin`, `fish`). 128x128 = 4 rows (down, up, left, right) x 4 columns (idle, walk1, walk2, walk3), 32x32 cells, no padding |
| Asset location | `src/assets/sprites/<kind>.png`; provenance/license in `src/assets/sprites/CREDITS.md`; generator `tools/gen-sprites.py` |
| `dir`/`frame` semantics | `Sprite` gained props `dir` (`'up'|'down'|'left'|'right'`, default `'down'` -> sheet row) and `frame` (`0-3`, default `0` -> sheet column). Existing props (`kind`, `color`, `isPlayer`, `name`) unchanged |
| Color model | Each sheet's main mass (robe/body/wings) is grayscale; accents (skin, eyes, mane, staff, hooves, teeth, fins) are saturated intrinsic colors. So one sheet per kind serves all 6 palette colors while still looking multi-colored |
| Tint compositing | At first use of a `kind:color`, an offscreen canvas pixel-pass multiplies the palette color onto only the low-saturation (mass) pixels (`max-min < 38`), leaving saturated accents as-authored. Tinted full-sheet cached per `kind:color` |
| Sheet loader | Module-level singleton in `Sprite.jsx` (subscriber set, no per-render refetch), mirroring `WorldMap.jsx`'s tilesheet loader |
| Graceful fallback | Unknown/failed kind -> recolored `mage` sheet; all sheets failed -> flat color-tinted square. Never a crash or retry loop |
| Player animation | `useOverworldController.js` mirrors `playerAnimRef` (+ a shared enemy idle-bob frame) into `animState` React state, emitted from the rAF loop only when the visible frame changes; threaded `WorldMap` -> `MapTile` -> `Sprite` via `playerAnim`/`enemyAnim` props |
| Desktop walk | Keyboard keydown/keyup sets `dir`/`moving`; rAF loop cycles `frame` every 8 ticks while `moving` (unchanged path, now actually rendered) |
| Mobile parity fix | `handleTileClick` now derives `dir` from the first path-step delta, sets `moving=true`, and flips it back to `false` via a ~280ms timeout (mobile has no keyup). Independent code path from the keyboard handler -- explicit duplication, not a shared branch |
| Enemy idle-bob | Enemies use existing `dir` from `tickEnemyAI`; `frame` driven by a single shared idle counter cycling 0->3 on a fixed timer (no per-enemy walk-on-move logic) |
| Test global | `window.__overworldAnim()` returns `{ player:{frame,dir,moving}, enemyFrame }`; gated on sandbox mode like `__duelState` |
| Tests | `tests/e2e/overworld-sprites.spec.ts` (1280x800 + 390x844): canvas-backed render, old CSS gone, frame cycling, per-arrow dir, keyup clears moving, gold tint pixels, 404 fallback, mobile tap dir/moving toggle |

### Asset license
Original generated art, CC0 1.0. The task specified sourcing CC0 art from OpenGameArt/Kenney/
itch.io, but those hosts were unreachable from the execution environment (HTTP 403; only GitHub +
pip/npm on the egress allowlist). Sheets were generated deterministically instead -- see
`src/assets/sprites/CREDITS.md`.

### Status
ACTIVE (overworld presentation + animation wiring; no engine/combat/generator changes)

---

## Hooded Figure Sprite Variant (2026-06-23)

Overworld monster sprites now have a 50% chance per spawn to render as the shared
`hoodedFigure` sheet (in the monster's archetype color) instead of the archetype's
dedicated sprite kind, for visual variety.

| Aspect | Detail |
|---|---|
| Sheet | `src/assets/sprites/hoodedfigure.png` -- 128x128, 4x4 grid, 32x32 cells, 100% grayscale mass (tints correctly through existing `getTintedSheet()`) |
| Roll timing | Once at spawn time inside `spriteForMonster(archKey, terrainId)`. Result baked into `spriteKind` on the enemy state object; never re-rolled on render |
| `color` | Unchanged -- always resolved from `COLOR_BY_ARCH[archKey] ?? 'red'`, same as before |
| `spriteForHenchman` | Unchanged -- always returns `{ kind: 'mage', ... }` |
| Fallback | If the sheet fails to load, existing `getTintedSheet` falls back to `mage`, then to flat-square. No new fallback code needed |
| Tests | `tests/e2e/hooded-figure-sprites.spec.ts` (1280x800 + 390x844): variety check (both kinds present), tint-correctness (opaque pixels per color), henchman-unaffected regression |

### Status
DONE

---

---

## Cast/Activate Flow Redesign (2026-06-19)

Replaced the old `pendingCast` one-shot state with a sequential `CastFlowState`
(targeting → mana → auto-dispatch). All prompts are inline in the player Banner;
no modals or overlays introduced.

| Aspect | Detail |
|---|---|
| Hook | `useDuelController.ts` owns `castFlow: CastFlowState | null`; exposes `beginCastFlow`, `beginActivateFlow`, `selectCastTarget`, `confirmCastTargets`, `cancelCastFlow` |
| Optional target | `optionalTarget: true` added to Twiddle in `cards.js`; `isOptionalTarget(card)` in `useDuelController.ts`; Banner shows Skip button instead of requiring a target |
| Required target | `needsAnyTarget(card)` = `needsExplicitTarget || isCounterEffect || isBebRebEffect`; Confirm button hidden at 0 targets |
| Mana shortfall | `getManaShortfall(pool, cost, xVal)` (exported from `useDuelController.ts`); Banner shows "NEED `<Cost>`" chip |
| Auto-fire | `useEffect` watching `[s.p.mana, castFlow]` casts automatically when pool becomes sufficient |
| Cancel/undo | `cancelCastFlow()` dispatches `UNDO_MANA_TAPS` when `manaTapSnapshot` is non-null |
| Bug fix — Icy Manipulator | `tapTarget` added to `ACTIVATE_TARGET_EFFECTS`; activated ability now opens a target prompt |
| Bug fix — Counterspell mobile | `castFlow.selectedTargets[0]` passed explicitly; StackDisplay receives `onItemClick` from flow (not top-of-stack fallback) |

### Tests
- Vitest: `src/hooks/__tests__/useDuelController.castFlow.test.ts` (CAST-FLOW-01 through CAST-FLOW-08, 27 tests)
- Playwright: `e2e/duel-controller.spec.ts` (E2E-CAST-01 through E2E-CAST-08, both desktop 1280x800 and mobile 390x844)

### Status
ACTIVE

---

## Power Sink Cost Fix + X-Select Pre-Payment UI (2026-06-23)

### Power Sink cost correction

**Superseded 2026-12-23** by "Rules Fixes for Six Cards" below. The caster now pays for X. The web UI
still skips the X step for this card, so there X is whatever that UI sends, capped by the mana left in
the pool.

Power Sink (`power_sink`) costs `{U}` to cast. Its `{X}` is not a caster-side
mana selection -- it is the *target spell controller's total available mana* at
resolution time (the worst-case-for-defender model of "pay any amount you choose").
The `ConditionalCounterModal` renders for the defender exactly as it does for Force Spike.

| Fix | Detail |
|---|---|
| `DuelCore.js` CAST_SPELL | `xSpend` excludes `power_sink` via `c.id !== 'power_sink'` guard |
| `DuelCore.js` `case "powerSink"` | `psX = totalMana` (defender's total mana at resolution) instead of `xVal \|\| 1` |
| `useDuelController.ts` | Three spell-side `xSpend` sites add `&& card.id !== 'power_sink'` guard |
| `AI.js` selectPlayableCards | Early exit for `power_sink` before `cmc > totalManaCeiling` filter; `effectiveCost = 'U'`, `effectiveCmc = 1` |

### X-Select pre-payment UI (`xSelect` cast-flow mode)

All free-choice-X spells now open a stepper modal before targeting and mana payment.
X is locked into `s.xVal` via `SET_X` when confirmed, so the rest of the cast-flow
reads it correctly from `s.xVal`.

Affected implemented cards: `braingeyser`, `mind_twist`, `drain_life`, `disintegrate`,
`consume_spirit`, `howl_from_beyond`, `fireball`, `earthquake`, `stream_of_life`,
`hurricane`, `detonate`, `rock_hydra`.

Exception: `spell_blast` uses `xLegalValues` (CMCs of opponent spells on the stack)
instead of a free range; stepper jumps only between those values.

| Aspect | Detail |
|---|---|
| New mode | `CastFlowMode` extended with `'xSelect'` (before `'targeting'` and `'mana'`) |
| New fields | `CastFlowState.xVal`, `xMax`, `xLegalValues` |
| New helpers | `getMaxAffordableX(pool, cost)`, `getSpellBlastLegalX(stack)` exported from `useDuelController.ts` |
| New callbacks | `adjustCastX(delta)`, `confirmCastX()` exported from `useDuelController` hook |
| New component | `src/ui/duel/XSelectModal.tsx` -- shared between `DuelScreen.tsx` and `DuelScreenMobile.tsx` |
| Spell Blast targeting | `getSpellBlastLegalX` filters `caster === 'p'` (only opponent spells are valid counter targets) |

### Tests
- Playwright: `tests/e2e/power-sink-x-select.spec.js` (T1-T7, both 1280x800 and 390x844 viewports)

### Mobile parity
`DuelScreenMobile.tsx` now renders `ConditionalCounterModal` with the same
`targetCaster === 'p'` guard as desktop (fixed 2026-06-23).

---

## Bug Fix: Fog Edge Mask + Eager Tilesheet Preload (2026-06-19)

Two presentation-layer fixes in `src/ui/overworld/WorldMap.jsx`. No engine or
state changes.

| Fix | Detail |
|---|---|
| Eager preload | `_startSheetLoad()` now fires at module scope (line 60) in addition to inside `useTilesheets()`, so PNG loading begins at import time rather than first `MapTile` mount. Eliminates intermittent flat-color pop-in before sheets settle. |
| Directional fog edge | Replaced single `isFogEdge: boolean` with `fogSides: {w,e,n,s}` per-direction flags. `MapTile` builds a composite `mask-image` of linear-gradients — one per unrevealed side — composited with `mask-composite: intersect` so fades multiply at corners. Old radial `ellipse at center` mask removed. |
| Test hook | `data-fog-sides` attribute on revealed boundary tiles lists active sides as a comma-separated string for Playwright assertions. |

### Tests
- Playwright: `tests/e2e/overworld-tileset.spec.ts` — 3 new tests per viewport (desktop + mobile): eager-preload 2 s budget, directional gradient assertion via `data-fog-sides`, interior tile no-mask check.

### Status
CLOSED

---

---

## Batch 1A: Desert / Landwalk Handler Family (2026-06-21)

Five cards implemented; one entry added.

### New effect cases in `DuelCore.js`

| Case | Location | Notes |
|---|---|---|
| `desertPing` | `ACTIVATE_ABILITY` activatedAbilities branch | Phase-gated to `COMBAT_END`; respects `preventsDesertDamage` and `preventsDesertDamageWhileAttacking` flags |
| `sandalsOfAbdallah` | main `resolveEff` switch | Grants islandwalk via `eotBuffs`; "destroy when target dies" clause deferred (no death-link hook exists — `warBargeTargeted` is set by `warBarge` but never consumed) |
| `destroyLandAura` | main `resolveEff` switch | Handles both BF-standalone auras (`enchantedLandIid`) and embedded aura records in `land.enchantments[]` |

### New data fields in `cards.js`

| Field | Cards | Meaning |
|---|---|---|
| `preventsDesertDamage:true` | `desert_nomads` | Checked by `desertPing`; prevents 1-damage ping |
| `preventsDesertDamageWhileAttacking:true` | `camel` | Checked by `desertPing` when target is attacking; banding-group extension TODO |
| `landwalkType:"Desert"` | `desert_nomads` | Used by generic landwalk check at DuelCore.js:181 |
| `activatedAbilities:[{id:"desert_damage",...}]` | `desert` | Array-schema activated ability for the ping |
| `activated:{cost:"2,T",effect:"sandalsOfAbdallah"}` | `sandals_of_abdallah` | Single-ability legacy schema |
| `activated:{cost:"GG,T",effect:"destroyLandAura"}` | `savaen_elves` | Single-ability legacy schema |

### New entry

`ali_from_cairo` — implemented (color:R, 2RR, 0/1). Static replacement effect: `lifeFloor:1` field on the card data entry. `getLifeFloor(s, who)` helper exported from `DuelCore.js` scans `bf` for any permanent with `lifeFloor` and returns the highest value (null if none). `hurt()` clamps the post-damage life total up to that floor when `amt > 0`. General reusable hook — any future card can opt in by setting `lifeFloor:<number>` with no further engine changes. Note: the {T} banding-grant clause was removed by Oracle errata and does not exist on the current card; it was not implemented.

### Tests
- Playwright: `e2e/batch1a-desert-landwalk.spec.ts` (1A-1C: desert/desertwalk; 1D-1F: dual lands/mountainwalk display + blocking; both desktop 1280x800 and mobile 390x844)
- Vitest: `tests/scenarios/dual-land-mountainwalk.test.js` (dual land subtype data + Goblin King mountainwalk blocking with/without Badlands)
- Vitest: `tests/scenarios/life-floor.test.js` (LF-01 through LF-08; getLifeFloor and hurt() floor behaviour)
- Playwright: `tests/e2e/ali-from-cairo-life-floor.spec.ts` (ALI-01, ALI-02; both desktop 1280x800 and mobile 390x844)
- Vitest: `tests/scenarios/combat-damage.test.js` (4j-4k: first-strike log gating when no combatant has first strike)

### Status
IMPLEMENTED

---

## Bugfix: Dual Land Subtypes + First-Strike Log Gating + FieldCard P/T Display (2026-07-09)

### Summary
Three fixes from a single bug report (Goblin King + Goblin Hero vs. Badlands):

1. **Dual land subtypes** (data fix): Added `subtype` field to all 9 ABUR dual lands missing it
   (Tundra, Underground Sea, Badlands, Taiga, Savannah, Scrubland, Bayou, Plateau, Tropical Island).
   Volcanic Island already had the correct `subtype:"Island Mountain"`. Fixes landwalk abilities
   (mountainwalk, islandwalk, swampwalk, forestwalk, plainswalk) silently never triggering.

2. **First-strike log gating** (engine fix): `resolveCombat()` in `DuelCore.js` now only logs
   "First strike damage." when at least one combatant (attacker or blocker) actually has
   FIRST_STRIKE. The pass itself was already correctly gated per-creature; this stops misleading
   log entries when no first-strike creatures are in the combat.

3. **FieldCard P/T display fix** (UI fix): Desktop and mobile `FieldCard` components now accept
   an optional `state` prop. When supplied, they use `getPow(card, state)` / `getTou(card, state)`
   instead of the no-state `getDisplayPT()` approximation, fixing the Layer 7c lord/anthem effect
   display gap (e.g., Goblin King anthem now correctly shows +1/+1 on battlefield tiles). Falls
   back to `getDisplayPT()` when state isn't supplied for backward compatibility.

### Modified files
- `src/data/cards.js` — added `subtype` to 9 dual lands
- `src/engine/DuelCore.js` — gated first-strike log line
- `src/ui/Card/FieldCard.tsx` — added `state` prop, uses `getPow`/`getTou` when state supplied
- `src/ui/Mobile/FieldCard.tsx` — same as desktop
- `src/ui/Battlefield/Battlefield.tsx` — threads state to Half
- `src/ui/Battlefield/Half.tsx` — threads state to FieldCard
- `src/DuelScreen.tsx` — passes `state` to Battlefield
- `src/ui/Mobile/DuelScreenMobile.tsx` — passes `state` to 4 FieldCard call sites

### Tests
- Vitest: `tests/scenarios/dual-land-mountainwalk.test.js` (dual land subtype data + Goblin King mountainwalk blocking)
- Vitest: `tests/scenarios/combat-damage.test.js` (4j-4k: first-strike log gating)
- Playwright: `e2e/batch1a-desert-landwalk.spec.ts` (1D-1F: Goblin King anthem P/T display + mountainwalk blocking; desktop + mobile)
- Playwright: `e2e/first-strike-combat.spec.ts` (FS-E2E-02 enhanced: asserts no first-strike log when nobody has it)

### Status
IMPLEMENTED

---

---

## Batch 1B: Wall Destruction / Sacrifice-Cost Activated Abilities (2026-06-22)

Four cards implemented; Battering Ram deferred (miscategorized). Infrastructure note: the `"sac"` cost token was already present in the engine (Strip Mine, Black Lotus) -- no new token introduced.

### New effect cases in `DuelCore.js` (`resolveEff`)

| Case | Cards | Notes |
|---|---|---|
| `destroyWall` | `goblin_digging_team` | Checks `tgtC.subtype?.includes('Wall')`; fizzles with log if no legal Wall target |
| `destroyArtifactSac` | `scavenger_folk` | Uses `isArt(tgtC)` convention (same as `destroyArtifact`); fizzles with log if no legal artifact target |
| `pingCombatant` | `davenant_archer` | Checks `ns.attackers.includes(tgtC.iid)` (attacking) and `tgtC.blocking != null` (blocking); fizzles with log on non-combatant |
| `cuombajjWitches` | `cuombajj_witches` | Player-chosen first target (any: creature or player); second damage falls on highest-effective-toughness creature on caster's side (deterministic fallback -- opponent-choice UI deferred) |

### Sacrifice cost token convention

The engine already supports `"sac"` as a cost token in `act.cost` strings (line ~2803 of `DuelCore.js`). When `"sac"` is present, the activating permanent is moved to its owner's graveyard immediately upon activation (before the ability item is pushed to the stack), implementing the MTG rule that costs are paid before effects resolve. Cost `"T,sac"` = tap + sacrifice; `"G,T,sac"` = pay G + tap + sacrifice.

### cards.js schema changes

| Card | Old `effect` | New schema |
|---|---|---|
| `goblin_digging_team` | `"STUB"` | `effect:null, activated:{cost:"T,sac",effect:"destroyWall"}` |
| `scavenger_folk` | `"STUB"` | `effect:null, activated:{cost:"G,T,sac",effect:"destroyArtifactSac"}` |
| `davenant_archer` | `"STUB"` | `effect:null, activated:{cost:"T",effect:"pingCombatant"}` |
| `cuombajj_witches` | `"STUB"` | `effect:null, activated:{cost:"T",effect:"cuombajjWitches"}` |
| `battering_ram` | `"STUB"` | Remains STUB; miscategorization noted in comment |

### useDuelController.ts

`ACTIVATE_TARGET_EFFECTS` extended with: `destroyWall`, `destroyArtifactSac`, `pingCombatant`, `cuombajjWitches`.
`PLAYER_TARGETABLE_ABILITY_EFFECTS` extended with: `cuombajjWitches` (card can target players).

### AI.js

Not touched. AI will not intelligently target with the new activated abilities until a future AI targeting update.

### Deferred

- **Battering Ram**: needs begin-of-combat trigger + blocked-by-Wall trigger (Group C/D trigger batch)
- **Cuombajj Witches second target**: opponent-choice UI requires a pending-state prompt; deferred to a future batch

### Tests
- Playwright: `e2e/batch1b-wall-destruction-sacrifice.spec.ts` (1A through 1E; both desktop 1280x800 and mobile 390x844)

### Status
ACTIVE

---

## Bug Fix: COMBAT_BLOCKERS AI auto-advance (BLOCK-GUARD-1) — 2026-06-25

**Problem:** When the AI was the active/attacking player and the phase reached `COMBAT_BLOCKERS`, the AI driver `useEffect` in `useDuelController.ts` treated `COMBAT_BLOCKERS` as the AI's own turn to act. It called `planBlock` against `state.o.bf`, found zero available blockers (all AI creatures had `attacking: true`), and fell through to `requestPhaseAdvance()` — skipping the human defender's blocker-declaration window entirely.

**Fix:** Added `if (s.phase === 'COMBAT_BLOCKERS') return;` guard in the AI driver effect in `useDuelController.ts`, immediately after the `active !== 'o'` check. `COMBAT_BLOCKERS` is always the defending player's action window regardless of who is the active player.

**Files changed:**
- `src/hooks/useDuelController.ts` — guard added to AI driver useEffect

**Tests:**
- Vitest: `src/hooks/__tests__/ai-driver-blockers-gating.test.ts` (BLOCK-01/02/03)
- Playwright: `tests/e2e/combat-blockers-priority.spec.ts` (BLOCK-E2E-01/02/03 × desktop + mobile)

---

## Bug Fix: Lava Axe / Psionic Blast creature-targeting crash (LAXA-PSIONIC-1) — 2026-06-25

**Problem:**
- `damage5` (Lava Axe): `hurt()` received a creature `iid` instead of `'p'`/`'o'`, causing a crash when the player clicked a creature during targeting mode.
- `psionicBlast` (Psionic Blast): had no creature-damage branch; clicking a creature caused the same crash.

**Fix:**
- `DuelCore.js` — `damage5` case: added defensive fallback `const t5 = tgt === "p" || tgt === "o" ? tgt : opp;` — invalid targets fall back to opponent damage, no crash.
- `DuelCore.js` — `psionicBlast` case: replaced one-liner with full creature-aware branch; creature targets mark `damage + 4` on the creature and call `checkDeath`, player/`'o'` targets use `hurt()`, caster always takes 2.
- `useDuelController.ts` — added `PLAYER_ONLY_TARGET_EFFECTS` set (`'damage5'`) and `isPlayerOnlyTarget(card)` export.
- `DuelScreen.tsx` — battlefield click handler: `if (isPlayerOnlyTarget(castingCard)) return;` guard rejects creature clicks during Lava Axe targeting.
- `DuelScreenMobile.tsx` — same guard in mobile battlefield click handler.

**Files changed:**
- `src/engine/DuelCore.js`
- `src/hooks/useDuelController.ts`
- `src/DuelScreen.tsx`
- `src/ui/Mobile/DuelScreenMobile.tsx`

**Tests:**
- Vitest: `src/engine/__tests__/lava-axe-psionic-blast.test.js` (LAVA-AXE-01/02, PSIONIC-01 through PSIONIC-05)
- Playwright: `tests/e2e/lava-axe-targeting.spec.ts` (LAVA-E2E-01/02 × desktop + mobile)

---

## Bug Fix: Ancestral Recall creature-targeting crash (ARCANE-1) — 2026-07-04

**Problem:** `draw3` (Ancestral Recall) was in `EXPLICIT_TARGET_EFFECTS` but missing from `PLAYER_ONLY_TARGET_EFFECTS`, so the creature-click guard shared by `DuelScreen.tsx` / `DuelScreenMobile.tsx` never fired for it. Clicking a creature during targeting set `selTgt` to the creature's `iid`, which `CARD_HANDLERS['Ancestral Recall'].onResolve` passed straight through to `drawN(state, who, 3)` via a truthy fallback, crashing on `ns[who].lib` since `who` was a creature iid. Same root cause and fix pattern as the earlier Lava Axe (`damage5`) crash above.

**Fix:**
- `useDuelController.ts` — added `'draw3'` to `PLAYER_ONLY_TARGET_EFFECTS`, making `draw3` player-only, consistent with `damage5` and the other player-only effects.
- `cardHandlers.js` — `'Ancestral Recall'` handler: replaced the truthy `(rawTgt || 'p')` fallback with an explicit `'p'`/`'o'` check, defaulting to `'p'` for any unrecognized target.

**Files changed:**
- `src/hooks/useDuelController.ts`
- `src/engine/cardHandlers.js`

**Tests:**
- Playwright: `tests/e2e/ancestral-recall-targeting.spec.ts` (ARCANE-E2E-01/02/03 × desktop + mobile)

---

## Bug Fix: Resume-duel modal removed (RESUME-REMOVE-1) — 2026-06-25

**Problem:** `LOAD_STATE` is an unreconciled state swap — unsafe for mid-stack or mid-priority saves. The resume-duel UI (`ResumeDuelModal`) offered to reload a partially-resolved duel state, which could put the engine into an inconsistent state.

**Fix:** Removed the resume UI entirely. Autosave (`usePersistence`/`saveDuel`/`clearDuel`) is retained as crash-recovery infrastructure; it saves every state transition and is cleared on clean exit (forfeit, game over). The `LOAD_STATE` reducer case is left in place as dead code for a future checkpoint-gated resume design (empty stack, safe phases only).

- `src/ui/duel/ResumeDuelModal.tsx` — deleted.
- `src/DuelScreen.tsx` — removed `ResumeDuelModal` import, `savedDuelRef`, `resumePending`/`setResumePending`, `loadDuel` import, `handleResume`, `handleDiscardSave`, JSX block; `usePersistence(s, true)` always enabled.
- `src/ui/Mobile/DuelScreenMobile.tsx` — same removals; `usePersistence(s_state, true)`.
- `tests/e2e/duel-persistence.spec.ts` — removed PERSIST-01/02/03 (resume modal tests); reworked PERSIST-06 (malformed save: duel mounts normally); added PERSIST-07 (stale mid-stack save does not resume, new game starts fresh).

**Files changed:**
- `src/ui/duel/ResumeDuelModal.tsx` (deleted)
- `src/DuelScreen.tsx`
- `src/ui/Mobile/DuelScreenMobile.tsx`
- `src/hooks/useDuelController.ts` (autosave gate removed)
- `tests/e2e/duel-persistence.spec.ts`

**Tests:** 12/12 `usePersistence.test.ts` unit tests pass. Playwright: PERSIST-04/05/06/07 × desktop + mobile.

## Bug Fix: Castle boss-deck routing (CASTLE-BOSS-1) — 2026-06-25

**Problem:** `handleChallenge` in `useOverworldController.js` passed `MAGE_ARCHS[col]` (a generic color archetype such as `WHITE_WEENIE`) to `openEncounterPopup` for castle encounters. The five `BOSS_*` archetypes (with unique 40-card decks and `profileId` fields) were never reached; every castle fight used a generic deck instead of the intended boss deck.

**Fix:** Added `MAGE_BOSS_ARCHS` (`{ W:"BOSS_WHITE", U:"BOSS_BLUE", ... }`) to `src/engine/MapGenerator.js` directly below `MAGE_ARCHS`. Swapped the import and call site in `useOverworldController.js` so `handleChallenge` passes `MAGE_BOSS_ARCHS[col]` to `openEncounterPopup`. `MAGE_ARCHS` is retained for non-castle encounters.

**Files changed:**
- `src/engine/MapGenerator.js` — added `export const MAGE_BOSS_ARCHS`
- `src/hooks/useOverworldController.js` — import swap + call-site swap

**Tests:** `tests/scenarios/castle-boss-routing.test.js` — 3/3 unit tests pass (`@overworld`). Playwright E2E ejected: no `__overworldSetPos` global exists to deterministically navigate to a castle tile; a follow-up should add this global and the E2E spec.

---

---

## Batch A1 -- Layer System Completion (Layers 1, 2, 3) -- 2026-06-29

Implements three CR 613 layer mechanisms for six Alpha-era cards. All six were previously `effect:"STUB"`.

See `docs/SYSTEMS.md` Sections 18.6, 18.7, 18.8 for authoritative specs.

**Files changed:**
- `src/data/cards.js` -- six card entries updated (effect strings, activated objects)
- `src/engine/DuelCore.js` -- resolveEff cases + revertControlGrant + checkControlGrants + checkDeath indestructible guard + RESOLVE_STACK alreadyOnBf guard + Old Man pre-untap hook
- `src/engine/layers.js` -- Layer 3 block in computeCharacteristics; Guardian Beast scan and textSwap collection in collectEffects
- `tests/scenarios/layer1-copy-artifact.test.js` -- 5 tests (@engine)
- `tests/scenarios/layer2-control-change.test.js` -- 9 tests (@engine)
- `tests/scenarios/layer3-text-substitution.test.js` -- 4 tests (@engine)

### copy_artifact

**Effect:** `copyPermanentCharacteristics` (Layer 1 -- copiable-values snapshot, now a thin wrapper around the generalized `applyPermanentCopy` helper)

**Handler:** `resolveEff` case `"copyPermanentCharacteristics"` in `DuelCore.js`. Calls `enterAsCopy`, shared with Clone and Vesuvan Doppelganger, which calls `applyPermanentCopy` with `COPIERS`' `{ typeSuffix: 'Enchantment' }`. That looks up the target's static definition (`printedOf`) and returns printed values only (no counters, no enchantments, no eotBuffs). The case builds the entering permanent from those values plus entering-battlefield defaults and pushes it directly onto caster's bf; `RESOLVE_STACK`'s `alreadyOnBf` guard skips the normal ETB push so the original card object is never double-added. Fizzles (inert enchantment) when no legal artifact target exists. Throws if the target has no CARD_DB or TOKEN_DB entry. Behavior is unchanged from before the generalization (see `tests/scenarios/copy-mechanism-generalized.test.js` regression coverage).

**cards.js entry:** `effect: "copyPermanentCharacteristics"`

### vesuvan_doppelganger

**Effect:** `vesuvanEtbCopy` (ETB) + `vesuvanRecopy` (recurring upkeep triggered effect) -- Layer 1 copy via `applyPermanentCopy`, generalized alongside Copy Artifact above.

**Handler:** `resolveEff` case `"vesuvanEtbCopy"` in `DuelCore.js` -- optional (`optionalTarget:true` in cards.js), any creature on the battlefield. Calls `applyPermanentCopy(ns, card.iid, tgtC, { colorOverride: VESUVAN_DOPPELGANGER_COLOR })` (always blue, its own printed color, verified against Scryfall) and attaches `VESUVAN_RECOPY_ABILITY` to the entering permanent's `triggeredAbilities`. Declining (no target) leaves a printed 0/0 Shapeshifter, which dies to `checkDeath`'s toughness<=0 state-based action check (not new logic). The recurring ability (`trigger:{event:'ON_UPKEEP_START',scope:'controller'}, requiresTarget:true, effect:{type:'vesuvanRecopy'}`) is the first triggered ability in this codebase to prompt for a fresh battlefield target at trigger-resolution time -- see `docs/SYSTEMS.md` "Triggered-ability targeting" for the full `ability.requiresTarget`/`pendingTriggerTarget`/`RESOLVE_TRIGGER_TARGET` mechanism this required in `DuelCore.js` and the `castFlow` kind:`'trigger'` extension in `useDuelController.ts`. On resolution, `applyPermanentCopy` finds the existing permanent already on the battlefield and merges the copied fields in place, so iid/counters/tapped/damage/`triggeredAbilities` (the ability itself) all survive the re-copy untouched.

**cards.js entry:** `effect: "vesuvanEtbCopy"`, `optionalTarget: true`

### primal_clay

**Effect:** `primalClayChoice` -- fixed three-mode ETB choice, NOT a copy effect (oracle text re-verified against Scryfall; Forge's script for this card reflects an older printing and was not used).

**Handler:** `resolveEff` case `"primalClayChoice"` calls `createPendingChoice` directly (kind: `'primalClayChoice'`), same direct-from-`resolveEff` convention as Alchor's Tomb's `colorChoiceTarget`. `RESOLVE_CHOICE`'s `'primalClayChoice'` branch sets power/toughness/keywords on the entering permanent per the chosen mode (3/3 vanilla, 2/2 flying, 1/6 Wall+defender) and, for the Wall mode only, appends `"Wall"` to `subtype` ("in addition to its other types").

**cards.js entry:** `effect: "primalClayChoice"`

### sleight_of_mind

**Effect:** `textSwapColor` (Layer 3 -- color-word substitution)

**Handler:** `resolveEff` case `"textSwapColor"` in `DuelCore.js`. Stack item carries `fromColor` and `toColor`. If `tgtC.color === fromColor`, mutates `tgtC.color = toColor` in state (baked-in field mutation so AI.js and direct `.color` reads see the substituted value). Stores `textSwap: { type:'color', from, to, enterTs }` on the target card for layer tracking. `collectEffects` in `layers.js` reads `card.textSwap` and pushes `{ layer:3, ...textSwap }`. Layer 3 block in `computeCharacteristics` re-applies the substitution (idempotent). Recorded even when `fromColor` does not match (substitution persists; color just happened not to match).

**cards.js entry:** `effect: "textSwapColor"`

### magical_hack

**Effect:** `textSwapLandtype` (Layer 3 -- land-type-word substitution)

**Handler:** `resolveEff` case `"textSwapLandtype"` in `DuelCore.js`. Stack item carries `fromKw` and `toKw` (keyword ids). Bakes in: replaces `fromKw` with `toKw` in `tgtC.keywords` array. Stores `textSwap: { type:'landtype', from:fromKw, to:toKw, enterTs }` on the target card. `collectEffects` and Layer 3 block in `computeCharacteristics` re-apply the substitution (idempotent). Non-target keywords are unaffected.

**cards.js entry:** `effect: "textSwapLandtype"`

### aladdin

**Effect:** `aladdinsSteal` (Layer 2 -- conditional control change)

**Handler:** `resolveEff` case `"aladdinsSteal"` in `DuelCore.js`. Activated ability (`cost: "1RR,T"`). Checks Guardian Beast protection first: if the target is a noncreature artifact and the original controller has an untapped Guardian Beast on the battlefield, the ability fizzles. Otherwise removes the artifact from the original controller's bf and pushes it to the caster's bf with `controlGrant: { grantorIid: card.iid, grantorController: origCtrl, condition:'whileGrantorControlled' }`. Revert triggered by `checkControlGrants` (called at the end of every `checkDeath` pass): if the grantor iid is not found on any bf, `revertControlGrant` moves the artifact back, resets `tapped/summoningSick/attacking/blocking`, and strips `controlGrant`.

**cards.js entry:** `effect: null, activated: { cost: "1RR,T", effect: "aladdinsSteal", requiresTarget: true }`

### guardian_beast

**Effect:** `guardianBeast` (Layer 2 static prevention + Layer 6 indestructible grant)

**Handler (can't-be-controlled):** In `resolveEff` cases `"aladdinsSteal"` and `"oldManSteal"`, a check runs before the steal: if the target is a noncreature artifact and the original controller has an untapped Guardian Beast, the effect fizzles. Also enforced in `resolveEff` case `"enchantCreature"` (can't-be-enchanted guard for noncreature artifacts). In `collectEffects` in `layers.js`, the allBf loop checks `src.effect === 'guardianBeast'`: if the source is untapped and the subject card is a noncreature artifact of the same controller, pushes `{ layer:6, addKeywords:[INDESTRUCTIBLE] }`. `computeCharacteristics` Layer 6 block adds this keyword. `checkDeath` enforces indestructible by skipping lethal-damage death for cards with the INDESTRUCTIBLE keyword.

**cards.js entry:** `effect: "guardianBeast"`

### old_man_of_the_sea

**Effect:** `oldManSteal` (Layer 2 -- conditional control change with power gate)

**Handler:** `resolveEff` case `"oldManSteal"` in `DuelCore.js`. Activated ability (`cost: "T"`). Compares `getPow(tgtC, ns)` to `getPow(oldManCard, ns)`. If target power exceeds Old Man's power, the ability fizzles. Otherwise steals: removes target from original controller's bf, pushes to caster's bf with `controlGrant: { grantorIid, grantorController, condition:'whileTappedAndPowerLte', maxPower:oldManPow }`.

**Revert (SBE pass):** `checkControlGrants` evaluates: if grantor not found OR grantor not tapped, call `revertControlGrant`. Also checks `getPow(stolen, ns) > grant.maxPower` and reverts if exceeded (SBE-pass simplification -- real-time mid-turn recheck not implemented; fires at the next `checkDeath` call).

**Revert (pre-untap):** Before the untap `.map()` in the ADVANCE_PHASE -> UNTAP block, a loop finds all Old Man instances in the active player's bf that are tapped and would untap (not blocked by Meekstone or Paralyze). For each, any permanents with a matching `controlGrant.grantorIid` are reverted before the untap occurs. **Note:** the optional "choose not to untap" clause is not implemented (no UI mechanism); Old Man untaps normally.

**cards.js entry:** `effect: null, activated: { cost: "T", effect: "oldManSteal", requiresTarget: true }`

---

## Feature: End Turn skip-ahead (END-TURN-SKIP-1) — 2026-06-30

**Problem:** End Turn only advanced the duel by a single phase step per click, requiring repeated clicks (and manual Pass Priority presses) to actually finish a turn with no further player actions.

**Fix:** Added `endTurn()` to `useDuelController.ts`: sets `endTurnPending` and drives an effect loop that repeatedly calls the existing `passPriority('p')` (when the player owes priority) or `requestPhaseAdvance()` (otherwise), stopping the instant `s.turn` changes, `s.over` is set, or the engine raises a pending player choice (`pendingUpkeepChoice`, `pendingConditionalCounter`, `pendingSphereTrigger`, `pendingChoice`, `pendingTutor`, `pendingTransmuteSacrifice`, `pendingTransmutePay`, `pendingLotus`, `pendingBop`). It does not call any new dispatcher and does not touch `DuelCore.js` -- the opponent AI still acts exactly when it already does today via the existing priority-window and AI-loop effects. Declaring no attackers before pressing End Turn relies on the existing `advPhase` "Issue B14" auto-skip of empty-attacker combat sub-phases.

Both `DuelScreen.tsx` (desktop) and `DuelScreenMobile.tsx` (mobile) wire their End Turn button through `endTurn`/`endTurnPending` from the shared hook. While `endTurnPending` is true, `ActionBar` (`src/ui/ActionBar/ActionBar.tsx` and `src/ui/Mobile/ActionBar.tsx`) renders a disabled "Ending Turn..." bar in place of the normal Cast/Activate/Pass Priority/Done Attacking/Done Blocking/End Turn controls, so nothing can interleave with the auto-pass loop.

**Files changed:**
- `src/hooks/useDuelController.ts` — added `endTurn`, `endTurnPending` (state + driving effect); exported alongside `requestPhaseAdvance`
- `src/DuelScreen.tsx` — keyboard shortcut and `ActionBar` `onEndTurn` rewired to `endTurn`; `endTurnPending` passed through
- `src/ui/Mobile/DuelScreenMobile.tsx` — non-combat branch of `ActionBar`'s `onEnd` rewired to `endTurn`; `endTurnPending` passed through
- `src/ui/ActionBar/ActionBar.tsx` — `endTurnPending` prop; disabled "Ending Turn..." bar
- `src/ui/Mobile/ActionBar.tsx` — `endTurnPending` prop; disabled "Ending Turn..." bar

**Tests:** `tests/e2e/end-turn-skip-ahead.spec.ts` -- END-TURN-01 through 05, desktop (1280x800) + mobile (390x844).

---

## Feature: Cross-Blended Tint Boundary Dithering (TINT-BLEND-DITHER-1) -- 2026-06-30

**Problem:** Biome tints (forest green, mountain grey, island blue, swamp olive) were applied as a single flat `fillRect` per tile, producing hard rectangular seams wherever two differently-tinted (or tinted/untinted) biomes met. Both tiles on either side of a seam rendered independently with no awareness of their neighbor, so the boundary read as a sudden color jump.

**Fix:** Replaced the flat tint `fillRect` with `getTintCells()`, a pure-data function added to `terrainRenderer.js`. It returns an array of `{ sx, sy, w, h, tint }` fill instructions (tile-local pixel coordinates, draw-order safe) that `WorldMap.jsx` applies via `ctx.fillRect`.

Algorithm: each tile first lays down a full-tile base fill for its own tint (if any). Then for each edge whose neighbor tint differs, it paints a dithered band `TINT_BAND_CELLS` cell-rows deep inward. Each band cell rolls `hashTile(worldEdgeIndex, d, TINT_SIDE_SEED[side]) % 100` against a cutoff that increases with depth (100% own-tint at the inner row, mixed near the seam). Because `worldEdgeIndex` is computed from the tile's world coordinate along the shared axis, both tiles bordering a seam compute identical cell hashes -- the dither pattern interlocks, not drifts. The dithering is symmetric: both tiles produce blended band cells independently.

**Two tunables** (first things to adjust if the blend reads too soft or too noisy):
- `TINT_CELL_PX = 4` -- dither cell size in tile-local pixels
- `TINT_BAND_CELLS = 3` -- cell-rows deep the blend band extends inward

**Cheap path:** when all 4 neighbor tints equal the tile's own tint, `getTintCells` short-circuits to `[]` (untinted) or `[{sx:0,sy:0,w:tileSize,h:tileSize,tint}]` (tinted), producing pixel-identical output to the old flat `fillRect` for interior biome tiles (95%+ of the map).

**Distinct from WATER/SWAMP ground autotile:** `blobSubOffset` and `getGroundLayers` handle the WATER/SWAMP feathered-edge ground patch rendering and were not touched. Tint dithering operates on a separate canvas layer (the rgba fill pass) and does not interact with the ground sprite selection.

**Corner overlap simplification:** band draw order is n, e, s, w -- later side wins corner cells. This is not true 2-axis corner blending; corners may show a slight directional bias. Flagged as a known simplification.

**Files changed:**
- `src/ui/overworld/terrainRenderer.js` -- added `getTintCells()`, constants `TINT_CELL_PX`, `TINT_BAND_CELLS`, `TINT_SIDE_SEED` (all named exports), helper `tintsEqual()`; updated default export object
- `src/ui/overworld/WorldMap.jsx` -- import swapped from `getTint` to `getTintCells`; `MapTile` receives new `neighborTerrainIds` prop (separate from `groundNeighbors`); draw effect replaces flat `getTint`+`fillRect` block with a loop over `getTintCells(...)` instructions; `ntN/ntS/ntE/ntW` primitive deps added to effect dependency array

**Tests:** `tests/e2e/overworld-tileset.spec.ts` -- four tint-blend dithering tests per viewport (desktop 1280x800 + mobile 390x844): boundary tile produces band cells, interior tile hits cheap path, seam symmetry (both sides dither), determinism (repeated calls identical).

---

## Batch: Simple-Tier Stub Cards (Forge Reference) -- 2026-07-01

47 of 50 targeted Alpha/Beta stub cards implemented, adapted from Card-Forge/forge (GPL-3.0) implementation-pattern reference scripts; Scryfall oracle text (verified against `scryfall/shandalar-card-pool.json`) is the sole authority for effect text, and matched every Forge `Oracle:` line in this batch with no discrepancies. See `THIRD_PARTY_NOTICES.md` for the full per-card attribution table.

### New effect cases in `DuelCore.js` (`resolveEff`)

| Case | Cards | Notes |
|---|---|---|
| `tapTargetWall` | `ali_baba` | Restricts tap to `subtype.includes('Wall')` |
| `discardAllNonland` | `amnesia` | Target player keeps lands in hand, discards the rest to gy |
| `returnArtifactFromGYToHand` | `argivian_archaeologist` (ability), `reconstruction` (spell) | Shared case; defaults to most-recent artifact in gy if no explicit `tgt` (Regrowth-style fallback) |
| `preventDamage2ArtifactCreature` | `argivian_blacksmith` | Sets `damageShield += 2`, restricted to artifact creatures. Note: `damageShield` is set by this and the pre-existing `preventDamage1Any`/`preventDamage1Creature` cases but is never actually consumed/decremented anywhere in the engine (cleared to 0 at end of turn only) -- a pre-existing gap this batch inherits, not introduces |
| `pumpAttackersPower2EOT` | `army_of_allah` | Loops both `bf`, filters `ns.attackers.includes(c.iid)` |
| `counterArtifact` | `artifact_blast` | Mirrors `counterCreature` with `isArt(top.card)` check |
| `addMana3Red` | `coal_golem` | Routed through the general (stack-based) activated-ability flow rather than the immediate-mana-ability branch, since its cost (`3,sac`) needs generic-mana + sacrifice cost payment that the immediate branch doesn't handle |
| `preventDamage2Self` | `conservator` | No target -- always the caster |
| `colorLace` | `chaoslace`, `deathlace`, `lifelace`, `purelace`, `thoughtlace` | Shared case parameterized by `card.laceColor`. Mutates `.color` directly (permanent branch) or `stack[i].card.color` (spell branch) -- matches this codebase's existing convention of reading `.color` as a raw field everywhere (`canBlockDuel`, BEB/REB checks) rather than through a Layer 5 pipeline, which currently has no producers |
| `destroyBlackCreature` | `exorcist` | Existing `destroyBlack` case has no `isCre` check; this one does |
| `shuffleGYIntoLibrary` | `feldonss_cane` | Uses existing `shuffle()` helper (no new `Math.random()`) |
| `addManaReflected` | `fellwar_stone` | True mana ability (rule 605.3b) -- added to the immediate-resolve branch in `ACTIVATE_ABILITY` alongside `addMana`/`addManaAny`/`addMana3Any`. SIMPLIFICATION: deterministic first color in WUBRG order among colors an opponent's lands could produce, rather than a player-facing picker (no restricted-subset color-choice UI exists; `DualLandColorPicker`/`BopColorPicker` are either GameState-detached or hardcoded to all 5 colors) |
| `revealHand` | `glasses_of_urza` | Logged reveal, no modal |
| `damage1Flying` | `grapeshot_catapult` | Restricted to `hasKw(tgtC, FLYING)` |
| (reused `globalDebuffPower1EOT`) | `hell_swarm` | Oracle text is an exact match for the existing case |
| `tapOrUntapArtifact` | `hyperion_blacksmith` | Toggles `tapped`; restricted to `tgtC.controller !== caster` |
| (reused `draw1`) | `jandorss_ring` | See `discardLastDrawn` cost token below |
| `globalDebuffPower2EOT` | `marsh_gas` | Mirrors `globalDebuffPower1EOT` at -2/-0 |
| `destroyAuraOnOwnCreature` | `miracle_worker` | Mirrors the existing `destroyLandAura` embedded-aura-record search pattern, restricted to `ns[caster].bf` creatures |
| `scryTop3Reveal` | `natural_selection` | SIMPLIFICATION: reveals top 3 in the log; leaves library order unchanged (a legal choice of "any order") and offers no shuffle (also legal, since "may" permits declining) -- no reorder/shuffle-choice UI exists |
| `bouncePermanentControlled` | `obelisk_of_undoing` | Only a permanent without an `owner` field, which is one you both own and control |
| `damage2Any` | `orcish_mechanics` | See `sacArt` cost token below |
| `pumpBlockersToughness3EOT` | `piety` | Filters `c.blocking != null`, both sides |
| `debuffTargetPower2EOT` | `pradesh_gypsies` | Mirrors existing `debuffTargetPower1EOT` at -2 |
| (reused `destroy`) | `desert_twister` | Existing case already has no restriction when `card.restriction` is unset |
| `untapAllOwnLands` | `reset` | Paired with a `CAST_SPELL` cast-timing restriction, see below |
| `tapAllBlueCreatures` | `riptide` | Filters `isCre(c) && c.color === 'U'`, both sides |
| `setAttackerPower0EOT` | `singing_tree` | Pushes an `eotBuff` with `layerDef: { layer: '7b', setPower: 0 }` (Layer 7b already supports `setPower`); restricted to `ns.attackers.includes(tgtC.iid)` |
| (reused `addMana`) | `sisters_of_the_flame` | `activated:{cost:"T",effect:"addMana",mana:"R"}`, same shape as `llanowar_elves` |
| (reused `destroyWall`) | `tunnel` | "Can't be regenerated" is already true for every existing `destroy*` case -- none of them consult the `regenerating` flag (only damage-based SBE in `checkDeath` does) |
| `fetchBasicToBf` | `untamed_wilds` | Deterministic first basic land found in library order (mirrors the existing `landTax` upkeep case's fetch pattern), `zMove`'d to `bf`, then `shuffle()`s the remainder |
| (reused `pumpCreature`) | `wyluli_wolf` | `activated:{cost:"T",effect:"pumpCreature"}` + top-level `mod:{power:1,toughness:1}` on the card entry -- reuses the existing data-driven `pumpCreature` case unchanged |

### New ACTIVATE_ABILITY cost tokens

Extends the existing `T` / `sac` cost-token convention (Batch 1B) in `DuelCore.js`:
- `sacArt` -- sacrifice an artifact you control (not necessarily the activating permanent itself). SIMPLIFICATION: no UI to choose which; sacrifices the first one found. Preflight-checked before any cost is paid (see Bug Fix note below).
- `exile` -- exile the activating permanent as a cost (Feldon's Cane).
- `discardLastDrawn` -- discard "the last card you drew this turn" (Jandor's Ring). SIMPLIFICATION: approximated as the last element of the `hand` array (draws are append-only), not a dedicated per-turn tracked field. Preflight-checked (hand non-empty) before any cost is paid.

**Bug fix during implementation:** the initial `sacArt`/`discardLastDrawn` cost blocks were placed after the unconditional tap-cost application, so a failed activation (no artifact / empty hand) still left the permanent tapped. Fixed with a preflight check (`act.cost.includes('sacArt') && !s[w].bf.some(isArt)`, similarly for `discardLastDrawn`) before any cost -- including tap -- is paid. Covered by `simple-tier-forge-batch-abilities.test.js` ("Orcish Mechanics: cannot activate with no artifact to sacrifice").

### New continuous/static effects

- **Castle**, **Fortified Area**, **Weakstone** (`layers.js` `collectEffects`): name-based checks mirroring the pre-existing Holy Ground pattern (`state[opp]?.bf.some(h => h.name === '...')`), pushing Layer 6/7c effects. Castle and Fortified Area are controller-scoped (`state[card.controller]`); Weakstone is controller-blind (`[...state.p.bf, ...state.o.bf]`), matching its oracle text ("Attacking creatures get -1/-0" with no "you control").
- **Moat**: implemented as a `DECLARE_ATTACKER` legality gate (mirrors the existing Defender-keyword check in the same reducer case), not a layers.js characteristic -- attack-legality isn't part of `computeCharacteristics`'s output.
- **Water Wurm**: new `waterWurmToughness` CDA evaluator in `layers.js`, following the exact `kird_ape` pattern (`layerDef: { layer: '7a', toughnessFn: '...' }`).
- **Mishra's Workshop**: `applyOvergrowthTap` gained a per-card `amount` override (`c.id === 'mishrass_workshop' ? 3 : ...`), following the pre-existing hardcoded-by-id bonus pattern already used there for Tron pieces, Mana Flare, Wild Growth, and Sunglasses of Urza. SIMPLIFICATION: the "spend this mana only on artifact spells" restriction isn't enforced -- this engine's mana pool has no per-mana spend-restriction tagging (no other card enforces one either).

### `useDuelController.ts` UI-targeting wiring

- `EXPLICIT_TARGET_EFFECTS` extended: `discardAllNonland`, `colorLace`, `scryTop3Reveal`, `returnArtifactFromGYToHand`.
- `PLAYER_ONLY_TARGET_EFFECTS` extended: `discardAllNonland`, `scryTop3Reveal`.
- `ACTIVATE_TARGET_EFFECTS` extended: `tapTargetWall`, `preventDamage2ArtifactCreature`, `destroyBlackCreature`, `damage1Flying`, `tapOrUntapArtifact`, `returnArtifactFromGYToHand`, `destroyAuraOnOwnCreature`, `setAttackerPower0EOT`, `debuffTargetPower2EOT`, `damage2Any`, `bouncePermanentControlled`, `revealHand`.
- `PLAYER_TARGETABLE_ABILITY_EFFECTS` extended: `damage2Any`, `revealHand`.
- `isCounterEffect` extended: `counterArtifact` (targets a stack item exactly like `counter`/`counterCreature`/`powerSink`).
- `needsStackTarget` extended: `colorLace` returns `true` unconditionally (no BEB/REB-style mode toggle needed, since recoloring is the same action whether the target is a permanent or a stack item).
- `DuelScreen.tsx` (desktop) and `DuelScreenMobile.tsx`: the stack-item-click condition for the cast flow was `isCounterEffect(sourceCard)`; both now use `needsStackTarget(sourceCard, pendingMode)` so `colorLace`'s dual permanent-or-stack targeting works identically on both viewports (mobile's *ability*-targeting stack display already used `needsStackTarget`; only the *cast*-flow stack display needed the swap).

### cards.js schema changes

47 cards had `effect:"STUB"` replaced with the effect ids above (or an `activated:{cost, effect}` block, or a bare static/keyword entry for `castle`/`moat`/`weakstone`/`fortified_area`/`repentant_blacksmith`/`water_wurm`, matching existing precedent for cards whose logic lives entirely in `layers.js`/`DECLARE_ATTACKER` rather than `resolveEff`).

### Deferred (still `effect:"STUB"`, comment updated to explain why)

- **`serpent_generator`, `the_hive`**: no token-creation mechanic exists anywhere in this engine (verified: no `isToken`/token fields, no CARD_DB-independent battlefield-object support). Building one is dedicated engine infrastructure (persistence, art lookup, CARD_DB-independent bf entries), not a per-card implementation task.
- **`urzass_avenger`**: needs a "choose one of N keywords" player-facing choice UI. The only existing choice-picker precedent (`BopColorPicker`/`DualLandColorPicker`) is hardcoded to WUBRG mana colors and doesn't generalize; building a real one means new pending-choice state plus new modal components on both screens.

### Tests

- Vitest: `tests/scenarios/lace-cycle.test.js` (color-lace cycle), `tests/scenarios/simple-tier-forge-batch-effects.test.js` (spell-level cases), `tests/scenarios/simple-tier-forge-batch-abilities.test.js` (activated-ability cases, including the new cost tokens), `tests/scenarios/simple-tier-forge-batch-static.test.js` (Castle/Fortified Area/Weakstone/Moat/Water Wurm)
- Playwright: `tests/e2e/batch-simple-tier-forge-1.spec.ts` (Exorcist, Moat, Fellwar Stone, Argivian Archaeologist, Untamed Wilds), added to the `mobile-chrome` project's `testMatch` allowlist in `playwright.config.js`

### Status
ACTIVE

---

## Feature: Creature Evaluator Port (Card-Forge/forge CreatureEvaluator, GPL-3.0) -- 2026-07-02

**Problem:** `AI.js`'s board evaluation (`evaluateBoard` / `sumCreaturePower`) summed raw `getPow()` across creatures with no per-creature nuance -- a 1/1 deathtouch creature scored identically to a vanilla 1/1, undervaluing keyword-rich creatures relative to their actual combat value.

**Fix:** New `evaluateCreatureValue(card, state)` in `AI.js`, ported from Card-Forge/forge's `CreatureEvaluator.java` (algorithm and point weights only, not a mechanical line-for-line port). `sumCreaturePower()` now sums `evaluateCreatureValue()` per creature instead of raw power; `evaluateBoard()`'s formula shape and both call sites (multi-plan simulation scoring, MCTS-adjacent virtual-state scoring) are unchanged. See `docs/SYSTEMS.md` Section 6.10 for the full ported/skipped keyword breakdown.

**Keywords ported** (present in `src/data/keywords.js` and cross-checked as "live" in combat/SBE code): `FLYING`, `FEAR`, `MENACE`, `FIRST_STRIKE`, `DOUBLE_STRIKE`, `DEATHTOUCH`, `LIFELINK`, `TRAMPLE`, `VIGILANCE`, `REACH`, `INDESTRUCTIBLE`, `HEXPROOF`, `SHROUD`, `PROTECTION`, `DEFENDER`, plus base power/toughness/cmc weighting and an untapped bonus.

**Keywords skipped:** `INFECT` exists in `keywords.js` but has no combat-damage implementation anywhere in `DuelCore.js` (`hasKw(..., KEYWORDS.INFECT...)` has zero call sites) -- not scored, since it isn't "live" in this engine yet. `REGENERATION`, `LANDWALK`/color-specific walk variants, `BANDING`, `FLASH`, `MUST_ATTACK`, `LURE` have no Forge `CreatureEvaluator` equivalent to port. Forge mechanics with no Shandalar counterpart at all (horsemanship, intimidate, skulk, shielded/stun counters, paired/soulbond, encode, energy, detain, goad, cumulative upkeep, echo, fading, vanishing, Eldrazi annihilator, bushido, flanking, exalted, melee, prowess, absorb, outlast) are omitted rather than stubbed.

**Judgment call:** Forge's base value includes a conditional "+20 if not a token" bonus. This engine has no token-creation mechanic (verified: no `isToken` field or equivalent anywhere in `DuelCore.js`/`cardHandlers.js`), so every creature is treated as non-token and the +20 always applies unconditionally.

**Files changed:**
- `src/engine/AI.js` -- `evaluateCreatureValue()` added (exported for testability); `sumCreaturePower()` rewired to call it; `evaluateBoard()` also exported (unchanged internally)
- `THIRD_PARTY_NOTICES.md` -- new row for the CreatureEvaluator.java attribution
- `docs/SYSTEMS.md` -- new Section 6.10
- `docs/AI_COMBAT_PORT_PLAN.md` -- new doc scoping the follow-on attack/block/simulation port (Part B of this batch; no code written)

**Tests:** `tests/scenarios/ai-creature-evaluation.test.js` (Vitest -- vanilla baseline, flying, deathtouch, defender penalty, stacked flying+first-strike, `evaluateBoard` comparative check); `tests/e2e/ai-creature-evaluation-smoke.spec.ts` (Playwright -- desktop + mobile, plays a full AI-vs-AI-ish duel to completion via the sandbox escape hatches and asserts no console/page errors; added to the `mobile-chrome` project's `testMatch` allowlist in `playwright.config.js`).

### Status
ACTIVE

---

## Batch: Moderate-Tier Stub Cards (Forge Reference) -- 2026-07-02

84 targeted Alpha/Beta stub cards, split into four sub-batches (M1 activated
abilities/spells, M2 keyword-line cards, M3 static/continuous, M4 triggered
abilities), adapted from Card-Forge/forge (GPL-3.0) implementation-pattern
reference scripts. Scryfall oracle text (verified against
`scryfall/shandalar-card-pool.json`) is the sole authority for effect text and
matched every Forge `Oracle:` line in this batch with no discrepancies.
55 of 84 cards implemented; 29 deferred with a reason comment in `cards.js`.
See `THIRD_PARTY_NOTICES.md` for the full per-card attribution table.

### M1 -- Activated abilities and spells (28 of 33 implemented)

New `resolveEff` cases: `counterAndArtifactType`, `skipNextUntap`,
`damage1AnySelf1`, `untapXLands`, `destroyArtifactGainCMC`,
`restoreArtifactsFromGYToLibrary`, `tapNonFlyingTarget`,
`pumpToughnessByTargetCMC`, `cantRegenTarget`, `damageByWhiteCardsInHand`,
`drawThenDiscardOwn`, `gainLifeSacrificedToughness`, `addBBySacrificedCmc`,
`preventDamage1AnyReturnEnd`, `gainAndDealDamageThisTurn`,
`drawRevealDiscardIfNonland`, `unblockableTargetPowerLE2`, `scryTop5Reveal`,
`tapXCreatures`, `animateArtifactUntilEnd`. Reused existing cases: `draw1`
(Book of Rass, Greed), `bazaarActivate` (Bazaar of Baghdad), `destroyArtifact`
(Gate to Phyrexia).

New `ACTIVATE_ABILITY` cost tokens: `payLife2` (pay 2 life as an additional
cost), `sacCre` (sacrifice a creature you control, not necessarily the
activating permanent -- preflight-checked like `sacArt`), plus `myUpkeepOnly`
and `onceEachTurn` activation-restriction flags (`turnState.activatedOnceIids`,
reset at CLEANUP). X-cost activated abilities now work (`xValPaid` sourced
from `action.xVal ?? s.xVal`, threading into both mana payment and the pushed
stack item's `xVal` -- previously hardcoded to 1, a latent gap with no prior
card to exercise it). `Wormwood Treefolk` uses the pre-existing
`activatedAbilities` array pathway (Mishra's Factory precedent) via a new
shared `grantWalkSelfDamage2` branch parameterized by `mana`/`walkKeyword`/
`walkName`.

New engine infrastructure: `hurt()` now tracks
`turnState.damageTakenThisTurn[who]` (reset at CLEANUP) for Simulacrum's X
value. `PHASE.END` gained a delayed-effects block (Rakalite's self-bounce,
Xenic Poltergeist's animate-artifact revert) -- both stash pre-state in a
field (`returnToHandNextEnd` / `revertAnimateAtEnd`) applied at the next end
step. `canBlockDuel` gained an `eotBuffs.unblockable` check (Tawnos's Wand).
Xenic Poltergeist directly mutates `.type`/`.power`/`.toughness` rather than
using a layer-4 effect, since `isCre()` and combat/SBE code read `card.type`
directly, not through `computeCharacteristics()` (see M3 below).

Deferred: **Alchor's Tomb** (needs a generic color-choice UI; existing
pickers are all mana-specific), **Blaze of Glory** (blocking model can't
represent one blocker blocking multiple attackers), **Reverse
Polarity** (needs artifact-source-tagged damage tracking `hurt()` doesn't
have), **Sacrifice** (no "additional cost to cast" mechanism exists for
spells).

### M2 -- Keyword-line cards (6 of 11 implemented)

Implemented via pure keyword/`protection` fields (Mountain Yeti, Thunder
Spirit, Wall of Light) or a small new activated-ability case
(`damage1AttackerOrBlocker` for Crimson Manticore, `pumpSelf21EOT` for Fallen
Angel). Fire Drake reuses `pumpSelf` with the new `onceEachTurn` gate.

**Bug fix during implementation:** the new `sacCre` cost token collided with
the pre-existing generic self-sacrifice cost branch (`act.cost.includes("sac")`
matches the substring "sac" inside "sacCre"), double-sacrificing the
activating permanent. Fixed by excluding `sacCre` from that branch, mirroring
the existing `sacArt` exclusion. Also hardened the `sacCre` creature-auto-pick
to prefer a creature other than the activating permanent itself (so Fallen
Angel doesn't sacrifice itself when another creature is available).

Deferred: **Ashnod's Battle Gear**, **Tawnos's Weaponry** (both need an
"optional untap" per-permanent choice mechanic -- no UI or engine flag for
"may choose not to untap during your untap step" exists), **Darkpact**,
**Demonic Attorney** (no ante zone/mechanic exists in this engine --
consistent with other still-stubbed ante cards), **Knights of Thorn**
(`BANDING` is registered in `keywords.js` and grantable via one existing card
(Helm of Chatzuk), but the engine has no attacker-damage-assignment
implementation for it -- listed-but-not-enforced per M2 policy).

### M3 -- Static/continuous effects (11 of 15 implemented)

New `layers.js` additions: `gaeasAvengerPT` and `peopleOfTheWoodsToughness`
CDA evaluators (Layer 7a); named continuous-effect checks for Angelic Voices,
Beasts of Bogardan, Orcish Oriflamme, following the pre-existing
Castle/Fortified Area/Weakstone pattern. The generic `lordEffect`/`globalPump`
matcher gained a `lordControllerOnly` flag so the three Kobold lords can be
"you control"-scoped, unlike the pre-existing symmetric anthems (Goblin King,
Crusade, Bad Moon) that intentionally affect both players' matching creatures
per their real oracle text.

New `DuelCore.js` aura mods, both enforced at their natural check point rather
than through the layer pipeline: `cantAttackUnlessPay` (Brainwash) in
`DECLARE_ATTACKER`, auto-paying if able (same "unless you pay" convention as
Demonic Hordes' upkeep cost); `blockRestrictionArtifactOrWhite` (Seeker) in
`canBlockDuel`. Eternal Warrior needed no new code at all -- `mod.keywords` on
an `enchantCreature` aura is already read generically by `layers.js`.

**Architectural finding:** `layers.js` computes a Layer-4 type change for
`computeCharacteristics()`'s return value, but `isCre`/`isLand`/`isArt`,
`checkDeath`, and all combat-eligibility checks read `card.type` directly,
never through `computeCharacteristics()`. A continuous "land becomes a
creature" effect is therefore not actually live anywhere the engine checks
creature-ness, unlike a one-shot type change (which can bake the mutation in
directly, as Ashnod's Transmogrant/Xenic Poltergeist in M1 do). Deferred:
**Blood Moon**, **Evil Presence**, **Kormus Bell**, **Living Lands** -- all
four are exactly this pattern (land type/subtype/creature-ness changes) and
would need a new "recompute type changes on relevant battlefield changes"
mutation pass, which doesn't exist. Flagged as a candidate for a future
milestone rather than attempted piecemeal here.

### M4 -- Triggered abilities (10 of 25 implemented)

**Bug fix during implementation (real, not new):** self-scoped "when this
dies" triggers could never fire. `checkDeath` moves the dying creature to the
graveyard *before* calling `emitEvent`, but both `emitEvent`'s trigger
detection and `resolveTrigger`'s source-card lookup only ever scanned the
live battlefield -- so a `scope:'self'` + `ON_CREATURE_DIES` trigger's source
card was always already gone by the time either function looked for it. No
pre-batch card combined those two, so this was latent, not previously
observed. Fixed with a new `findLeftBattlefieldCard()` helper (checks
graveyard/exile by last-known information, CR 603.6d equivalent), wired into
both `emitEvent` and `resolveTrigger`. Required for Abu Ja'far, Cyclopean
Mummy, and Onulet to work at all.

New `resolveTriggeredEffect` cases: `destroyCombatPartners` (Abu Ja'far --
`ON_CREATURE_DIES` payload extended with `blockingId`/`blockedByIds`, captured
in `checkDeath` before `zMove` clears the dying card's own fields),
`exileSelfFromGY` (Cyclopean Mummy), `controlToHighestLife` (Ghazbán Ogre --
2-player simplification of "more life than each other player"),
`gainLifeController` (Onulet), `payGenericGainLife` + `noop` (Soul Net --
`requiresChoice: true`, resolved through the existing `pendingChoice`/
`ChoiceModal` UI, already generic enough to need no UI changes),
`gainLifeIfControlsPlains` (Spiritual Sanctuary -- reads
`payload.activePlayer`, not `sourceCard.controller`, since the ability fires
on *each* player's upkeep and pays whichever player is active).

New non-trigger-pipeline hooks, following existing named-check precedent:
`applyOvergrowthTap` gained a Mountain-tap checkpoint (Gauntlet of Might's
second ability, Lifeblood) -- the same pattern already used there for Tron,
Mana Flare, and Manabarbs. `PLAY_LAND`/`RESOLVE_STACK` gained a Kismet
enter-tapped checkpoint. `DECLARE_ATTACKER` gained an
`attackRequiresDefenderLand` gate (Goblin Rock Sled); its "doesn't untap if it
attacked last turn" half reuses M1's `skipNextUntap` flag rather than adding a
new one. Gauntlet of Might's static half reuses the pre-existing `globalPump`
case (symmetric "Red creatures get +1/+1", matching its real oracle text).

Deferred, grouped by missing capability:
- **Cave People, Hasran Ogress** -- need an `ON_ATTACKS`-style event; the
  trigger vocabulary has `ON_CREATURE_DIES`, `ON_DAMAGE_DEALT` (combat only),
  `ON_UPKEEP_START`, none of which cover "whenever this creature attacks".
- **Citanul Druid, Throne of Bone, Urza's Chalice** -- need an
  `ON_SPELL_CAST` event (would resolve all three at once if added).
- **Dingus Egg, Tablet of Epityr, Urza's Miter** -- need a non-creature
  "permanent dies" event; `checkDeath`'s `ON_CREATURE_DIES` only processes
  creatures, never lands/artifacts.
- **Khabál Ghoul** -- needs an "each end step" event; only
  `ON_UPKEEP_START` exists as a phase-boundary trigger.
- **Haunting Wind, Powerleech** -- the "OR ability activated without {T}"
  half of their trigger condition spans multiple call sites (`ACTIVATE_ABILITY`
  tap-cost step, non-tap activation, `TAP_ART_MANA`) with no single hook point
  like `applyOvergrowthTap` provides for lands.
- **Marsh Viper, Pit Scorpion** -- poison/infect is explicitly listed in
  `docs/SYSTEMS.md` as deliberately not ported ("not live in this engine").
- **Martyrs of Korlis, Veteran Bodyguard** -- damage redirection needs the
  damage source's permanent-type (artifact / unblocked creature) at the
  `hurt()` call site; `hurt()` only receives a display-string source label
  today, the same gap that blocks Reverse Polarity in M1.

**Candidate new event types**, surfaced by this batch's deferrals but not
added (would need explicit approval as an engine-contract change):
`ON_ATTACKS_DECLARED` (2 cards), `ON_SPELL_CAST` (3 cards), a generic
`ON_PERMANENT_DIES`/`ON_LAND_DIES` (3 cards), `ON_END_STEP` (1 card).

### `useDuelController.ts` UI-targeting wiring

- `EXPLICIT_TARGET_EFFECTS` extended: `destroyArtifactGainCMC`,
  `restoreArtifactsFromGYToLibrary`, `pumpToughnessByTargetCMC`,
  `damageByWhiteCardsInHand`, `scryTop5Reveal`, `tapXCreatures`,
  `gainAndDealDamageThisTurn`.
- `PLAYER_ONLY_TARGET_EFFECTS` extended: `restoreArtifactsFromGYToLibrary`,
  `damageByWhiteCardsInHand`, `scryTop5Reveal`.
- `ACTIVATE_TARGET_EFFECTS` extended: `counterAndArtifactType`,
  `skipNextUntap`, `damage1AnySelf1`, `untapXLands`, `tapNonFlyingTarget`,
  `destroyArtifact`, `cantRegenTarget`, `unblockableTargetPowerLE2`,
  `preventDamage1AnyReturnEnd`, `animateArtifactUntilEnd`,
  `damage1AttackerOrBlocker`.
- `PLAYER_TARGETABLE_ABILITY_EFFECTS` extended: `damage1AnySelf1`,
  `preventDamage1AnyReturnEnd`.

### cards.js schema changes

55 cards had `effect:"STUB"` replaced with the effect ids above (or an
`activated`/`activatedAbilities`/`triggeredAbilities`/`layerDef` block, or a
bare static/keyword entry, matching existing precedent). 29 cards kept
`effect:"STUB"` with the comment rewritten to a `DEFERRED:` reason (see
per-sub-batch breakdown above).

### Tests

- Vitest: `tests/scenarios/moderate-m1-activated.test.js` (28 cases),
  `tests/scenarios/moderate-m2-keywords.test.js` (7 cases),
  `tests/scenarios/moderate-m3-statics.test.js` (11 cases),
  `tests/scenarios/moderate-m4-triggers.test.js` (11 cases)
- Playwright: `tests/e2e/batch-moderate-tier-forge-2.spec.ts` (Brothers of
  Fire [M1 activated ability], Thunder Spirit [M2 keyword creature in
  combat], Orcish Oriflamme [M3 static visibly pumping an attacker], Onulet
  [M4 dies-trigger]), added to the `mobile-chrome` project's `testMatch`
  allowlist in `playwright.config.js`; passes on both the `chromium` and
  `mobile-chrome` projects.

### Status
ACTIVE

---

## Batch: Trigger-Event Expansion + Damage Source Infrastructure (Deferral Sweep 1) -- 2026-07-02

### New engine mechanisms

- **Four new trigger event types** (`src/engine/DuelCore.js`): `ON_ATTACKS_DECLARED`
  (advPhase, leaving `COMBAT_ATTACKERS`), `ON_SPELL_CAST` (`CAST_SPELL`, after
  the spell is pushed to the stack), `ON_PERMANENT_LEAVES_BF` (`zMove()`, the
  single choke point for every bf -> gy/exile/hand move -- fires alongside, not
  instead of, `ON_CREATURE_DIES`), `ON_END_STEP` (advPhase, entering `PHASE.END`).
  See `docs/SYSTEMS.md` Section 17.3.5-17.3.8 for full payload/condition contracts.
- **New `evaluateCondition()` condition types**: `selfIsAttacker`,
  `permanentWasLand`, `ownArtifactLeftBf`, `ownArtifactDiedNotSacrificed`,
  `spellColorIncludes`, `spellIsArtifact`, `opponentCastArtifactSpell`.
- **`turnState.sacrificedIids`**: per-turn sacrifice tracking (see SYSTEMS.md
  17.3.7.1), needed for Urza's Miter's "if it wasn't sacrificed" clause.
- **`turnState.creaturesDiedThisTurn`**: per-turn creature-death iid tracking,
  populated inside `zMove()` alongside the `ON_PERMANENT_LEAVES_BF` emission.
  Powers Khabál Ghoul.
- **`hurt(s, who, amt, src, meta)`**: optional 5th `meta` param
  (`{ sourceIid, sourceType, combat, unblocked }`), backward compatible with
  all pre-existing string-only call sites. See SYSTEMS.md Section 17.9 for the
  full contract (call sites tagged, `damageBySourceType` tracking, and the
  `damageRedirect` hook).
- **New `resolveTriggeredEffect()` cases**: `pumpSelfEOT`, `payGenericNoEffect`,
  `dealFixedDamageToController`, `damagePermanentControllerFromArtifact`,
  `addCounterEqualToCreatureDeaths`, `payGenericDrawCard`.
- **New `resolveEff()` cases**: `grantMountainwalkTarget`, `reversePolarityGain`.
- **`damageRedirect` static card-data flag**: opt-in flag (same pattern as
  `lifeFloor`/`preventsDesertDamage`), consulted inside `hurt()`.

### Cards implemented (12)

| Card | Mechanism used |
|---|---|
| Cave People | `ON_ATTACKS_DECLARED` + `pumpSelfEOT`; `grantMountainwalkTarget` activated ability |
| Hasran Ogress | `ON_ATTACKS_DECLARED` + `requiresChoice` (`payGenericNoEffect`/`dealFixedDamageToController`) |
| Citanul Druid | `ON_SPELL_CAST` + `opponentCastArtifactSpell` condition, reused `addCounter` |
| Throne of Bone | `ON_SPELL_CAST` + `spellColorIncludes` condition, reused `payGenericGainLife`/`noop` (Soul Net pattern) |
| Urza's Chalice | `ON_SPELL_CAST` + `spellIsArtifact` condition, reused `payGenericGainLife`/`noop` |
| Dingus Egg | `ON_PERMANENT_LEAVES_BF` + `permanentWasLand` condition, `damagePermanentControllerFromArtifact` |
| Tablet of Epityr | `ON_PERMANENT_LEAVES_BF` + `ownArtifactLeftBf` condition, reused `payGenericGainLife`/`noop` |
| Urza's Miter | `ON_PERMANENT_LEAVES_BF` + `ownArtifactDiedNotSacrificed` condition, `payGenericDrawCard` |
| Khabál Ghoul | `ON_END_STEP`, `addCounterEqualToCreatureDeaths` |
| Reverse Polarity | `reversePolarityGain` (reads `turnState.damageBySourceType`) |
| Martyrs of Korlis | `damageRedirect: { from: 'artifacts' }` static flag |
| Veteran Bodyguard | `damageRedirect: { from: 'unblockedCreatures' }` static flag |

All 12 use the existing declarative `triggeredAbilities`/`requiresChoice`/
`options` pipeline (Soul Net precedent) or the existing `damageRedirect`/static
flag pattern -- no new engine-side UI was needed; the existing generic
`ChoiceModal` (`DuelScreen.tsx`/`DuelScreenMobile.tsx`) renders any
`pendingChoice.options` array unmodified.

### Sweep of remaining DEFERRED cards

Every other `DEFERRED:` comment in `cards.js` was checked against the four new
event types and the `hurt()` meta/redirect infrastructure. None matched
exactly: Ashnod's Battle Gear / Tawnos's Weaponry (optional-untap UI gap,
unrelated), Blood Moon / Evil Presence / Kormus Bell / Living Lands
(type-changing/layers gap, unrelated), Haunting Wind / Powerleech ("artifact
becomes tapped" trigger -- a different event this batch didn't add), Marsh
Viper / Pit Scorpion (poison/infect, deliberately out of scope per SYSTEMS.md),
Sacrifice (additional-cost-to-cast, unrelated), Alchor's Tomb (color-choice UI,
unrelated), Darkpact / Demonic Attorney (ante zone, unrelated), Knights of
Thorn (banding damage-assignment, unrelated), Blaze of Glory (blocking-model
limitation, unrelated). No additional cards were unblocked by this batch.

### Tests

- Vitest: `tests/scenarios/trigger-events-expansion.test.js` (event-type
  contract: firing conditions, negative cases, APNAP ordering),
  `tests/scenarios/damage-source-meta.test.js` (`hurt()` backward
  compatibility, `damageBySourceType` accumulation/reset, `damageRedirect` for
  both flag shapes including lethal redirect), `tests/scenarios/deferral-sweep-1-cards.test.js`
  (per-card coverage for all 12).
- Playwright: `tests/e2e/deferral-sweep-1.spec.ts`, added to the
  `mobile-chrome` project's `testMatch` allowlist.

### Status
ACTIVE

---

## Deferral Sweep 2: Type-Changing Continuous Effects (2026-07-02)

Closed the gap where `layers.js` computed a Layer-4 type change for
characteristics/display, but `isCre`/`isLand`/`checkDeath`/combat-eligibility
in `DuelCore.js` read `card.type` directly and never saw it. See
`docs/SYSTEMS.md` S18.9 for the full design (baked `typeEff`/`subtypeEff`/
`colorEff`/`landTypeOverride` fields, `recomputeTypeEffects` choke points,
mid-combat revert, Blood Moon/Evil Presence mana-and-ability override).

| Card | Mechanism |
|---|---|
| Living Lands | `globalTypeEffect: { filter:'Forest', addTypes:['Creature'], setPower:1, setToughness:1 }` |
| Kormus Bell | `globalTypeEffect: { filter:'Swamp', addTypes:['Creature'], setPower:1, setToughness:1, setColor:'B' }` |
| Blood Moon | `globalTypeEffect: { filter:'nonBasicLand', setSubtypes:['Mountain'] }` -- `landTypeOverride` neuters mana/abilities |
| Evil Presence | `effect:'enchantLand', mod:{ layerDef:{ layer:4, setSubtypes:['Swamp'] } }` -- existing aura machinery, no new mechanism |

Cyclopean Tomb (`cards.js`, still `effect:"STUB"`) shares this Layer-4
machinery (mire-counter Swamp conversion) but was not implemented here --
counter tracking and delayed upkeep triggers make it a separate, more complex
card. Its type-change dependency is now unblocked for a future prompt.

No other `DEFERRED:` card in `cards.js` was blocked solely by this gap --
Living Lands/Kormus Bell/Blood Moon/Evil Presence were the only four.

### Tests

- Vitest: `tests/scenarios/type-eff-baking.test.js` (baking/stripping
  mechanics, regression guards, mid-combat revert in isolation),
  `tests/scenarios/type-change-cards.test.js` (per-card coverage, including a
  full CAST_SPELL-driven mid-combat revert scenario).
- Playwright: `tests/e2e/deferral-sweep-2-typechange.spec.ts`, added to the
  `mobile-chrome` project's `testMatch` allowlist.

### Status
ACTIVE

---

## Bug Fix: Pestilence Sacrifice Condition (2026-07-02)

Pestilence's end-step check (`DuelCore.js`, `PHASE.CLEANUP` handling) was
gated on "its controller has no black creatures" instead of the oracle
condition: "if no creatures are on the battlefield, sacrifice Pestilence."

**Fix:** the check now evaluates `[...ns.p.bf, ...ns.o.bf].some(isCre)` once
per end step (matching the simultaneous intervening-if timing) and, if false,
sacrifices every Pestilence on either battlefield via a direct `zMove` to its
controller's graveyard -- color is irrelevant, and the block no longer treats
the effect as a destroy (log wording changed to "sacrificed").

Timing location in the CLEANUP sequence is unchanged.

### Tests
- Vitest: `tests/scenarios/pestilence-sacrifice.test.js` (PEST-01 through
  PEST-04: opponent non-black creature present, zero creatures anywhere,
  controller has a black creature (regression guard), two Pestilences
  sacrificed simultaneously).
- Playwright: `tests/e2e/pestilence-sacrifice.spec.ts` (E2E-PEST-01), desktop
  and mobile viewports.

### Status
ACTIVE

## Feature: The Rack Upkeep Trigger (2026-07-02)

`the_rack` in `cards.js` was previously `effect:"STUB"` with no upkeep
trigger anywhere in `src/engine/` -- it did nothing when cast. Implemented
as a real `upkeep:"rackUpkeep"` case in the per-card `c.upkeep` switch in
`DuelCore.js` (`PHASE.UPKEEP` handling), following the same static-field
pattern as Black Vise/Karma (no `effect` field needed; `upkeep` alone
carries through to the battlefield permanent via the ETB spread).

**SIMPLIFICATION:** oracle text is "As this artifact enters, choose an
opponent." This engine's 2-player duel has only one possible choice, so
"chosen player" is hardcoded as "opponent of controller" -- same
simplification already used for Black Vise. Both the Rack and Black Vise
need the same active-player guard (`ns.active !== rackOpp` / `ns.active !==
opp2`) and bail otherwise, since the chosen player and the card's
controller are never the same player and neither trigger may fire on the
controller's own upkeep. See "Bug Fix: Black Vise Upkeep Guard" below --
Black Vise originally shipped without this guard.

Damage is `max(0, 3 - handSize)`, computed against the opponent's hand size
at trigger resolution; zero or negative X deals no damage and logs nothing
(matching Black Vise's convention, not Power Surge's zero-damage log).
Multiple Racks trigger independently since each is a separate battlefield
permanent hit by the same loop.

### Tests
- Vitest: `tests/scenarios/the-rack-upkeep.test.js` (RACK-01 through
  RACK-04: opponent's upkeep damage, controller's-own-upkeep no-damage
  regression guard, 3+ hand size no-damage, two Racks triggering
  independently).
- Playwright: `tests/e2e/the-rack-upkeep.spec.ts` (E2E-RACK-01), desktop and
  mobile viewports.

### Status
ACTIVE

---

## Feature: Complete Ante System (2026-07-03)

The ante mechanic already had partial scaffolding (`anteEnabled`/`anteP`/`anteO`
in `DuelCore.js` and `useOverworldController.js`), but nothing in the UI ever
called `setAnteEnabled` -- the feature was fully unreachable. This batch wires
it up end-to-end and adds the seven Magic ante cards.

**Bug fix (in scope because it breaks this feature):** `buildDuelState` set
`anteP`/`anteO` but never removed the anted card from the library --
it stayed fully drawable/playable for the whole duel while also being staked.
Now spliced out of `pd`/`od` immediately after being set.

**Generalized ante zone:** added `anteExtraP`/`anteExtraO` arrays for mid-game
ante additions (Contract from Below, Demonic Attorney, Rebirth, Jeweled Bird)
alongside the existing `anteP`/`anteO` scalars. `handleDuelEnd` reconciliation
sweeps both together per side, winner-takes-the-whole-ante-zone.

**New-game toggle:** `TitleScreen` (`src/ui/layout/GameWrapper.jsx`) gained an
ante on/off control (`data-testid="ante-toggle"`, defaults off) threaded
through `onStart({ ..., anteEnabled })` -> `startConfig` -> `useOverworldController`.

**Ante-only exclusion:** all seven cards carry `anteOnly: true` in `cards.js`.
`generateStartingDeck` (`src/data/difficulties.js`) takes an `anteEnabled`
param and filters `c.anteOnly` cards out of both pool-construction sites
when ante is off.

**Ownership exchanges:** new `ownershipChanges: []` duel-state array for Bronze
Tablet / Tempest Efreet, which exchange ownership unconditionally (not
contingent on duel outcome). `handleDuelEnd` sweeps this array outside the
win/loss branch used for ante reconciliation.

**Cards implemented:** Contract from Below (`contractFromBelow`), Demonic
Attorney (`demonicAttorney`), Jeweled Bird (`jeweledBirdAnte`), Rebirth
(`rebirthAnte`), Bronze Tablet (`bronzeTabletExchange`), Tempest Efreet
(`tempestEfreetExchange`). Rebirth/Bronze Tablet/Tempest Efreet each carry a
SIMPLIFICATION: their real "may pay"/"may ante" per-player choices auto-resolve
via a heuristic (matches the existing "no UI to decline" convention used for
Brainwash/Hasran Ogress) rather than adding new choice-modal infrastructure for
a niche legacy mechanic.

**Deferred:** Darkpact -- confirmed via oracle text that it changes true
ownership (not just zone membership) of a targeted ante-zone card, but
targeting "a card in the ante" is a target domain the existing `castFlow`
targeting UI has no concept of (battlefield permanents, players, stack items
only).

See `docs/SYSTEMS.md` Section 26 for the full mechanical spec.

### Tests
- Vitest: `tests/scenarios/ante-zone-setup.test.js`, `ante-toggle-exclusion.test.js`,
  `ownership-exchange.test.js`, `ante-cards.test.js`.
- Playwright: `tests/e2e/ante-system-complete.spec.ts` (desktop + mobile-chrome).

### Status
ACTIVE

---

## Bug Fix: Black Vise Upkeep Guard (BLACKVISE-GUARD-1) -- 2026-07-03

**Problem:** The `blackVise` upkeep case in `DuelCore.js` was missing the
active-player guard that `rackUpkeep` already had, so it fired on every
`PHASE.UPKEEP` transition -- both the chosen player's upkeep and the
controller's own -- instead of only "the chosen player's upkeep" per oracle
text. In practice this meant the chosen opponent could take Black Vise
damage twice per turn cycle (once on their own upkeep, once again when the
transition into the controller's upkeep re-ran the same unconditional
case).

**Fix:** Added `if (ns.active !== opp2) break;` to the `blackVise` case in
`DuelCore.js`, mirroring the existing `rackUpkeep` guard. Also corrected the
`rackUpkeep` case's comment, which incorrectly claimed Black Vise needed no
guard -- both cards need it for the same reason (chosen player and
controller are never the same player).

**Files changed:**
- `src/engine/DuelCore.js` -- `blackVise` case guard; `rackUpkeep` comment fix.

**Tests:**
- Vitest: `tests/scenarios/black-vise-upkeep.test.js` (BV-01 through BV-04:
  chosen player's upkeep damage, controller's-own-upkeep no-damage
  regression guard within the same turn cycle, 4-or-fewer-cards no-damage,
  rackUpkeep regression guard).

### Status
ACTIVE

---

## Bug Fix: AI Priority Pass-Through Stall (AI-PRIORITY-PASS-1) -- 2026-07-03

**Problem:** The "AI priority window effect" in `useDuelController.ts` had
no fallback dispatch when `aiDecide()` returned `null` or `[]`. `usePhaseAdvance.ts`
correctly opens a priority window whenever a non-mana activated-ability
permanent (e.g. Pestilence) is on either battlefield, but if the AI had
nothing worth doing in that window, 'o' never explicitly passed priority.
`PASS_PRIORITY` requires both players to pass before the window closes, so
the window -- and both manual play and the End Turn skip-loop -- could hang
indefinitely.

**Fix:** Added an `else` branch to the effect's `aiDecide()` result handling
in `useDuelController.ts` that dispatches `PASS_PRIORITY` for `'o'` when
`acts` is falsy or empty, matching the existing illegal-mulligan-action
fallback path immediately above it.

**Files changed:**
- `src/hooks/useDuelController.ts` -- `else` branch added to the AI priority
  window effect.

**Tests:**
- Vitest: `tests/scenarios/ai-priority-passthrough.test.js` (AI-PRIORITY-01
  through AI-PRIORITY-06: decision-logic mirror for empty/null/real/illegal
  `aiDecide()` results, plus DuelCore-level confirmation that a second
  `PASS_PRIORITY` dispatch actually closes the window).
- Playwright: `tests/e2e/end-turn-with-activated-permanent.spec.ts`
  (END-TURN-PERM-01, desktop + mobile-chrome) -- reproduces the stall with
  Pestilence in play and a one-shot `aiDecide()` route-patch forcing the `[]`
  return, since the real phase planners in `AI.js` each append their own
  explicit pass fallback and don't naturally return empty in ordinary play.

### Status
ACTIVE

---

## Feature: Generalized Choice Mechanisms (2026-07-05)

Three narrow, single-use-case choice mechanisms (`pendingChoice`, `TutorModal`'s
card-source, `pendingUpkeepChoice`) were each generalized minimally to unblock
four deferred cards. No fourth mechanism was introduced. See `docs/SYSTEMS.md`
Section 27 for the full mechanical spec.

**`pendingChoice` generalization + mobile parity fix:** `createPendingChoice()`
(`DuelCore.js`) is now the single place that sets `state.pendingChoice`, callable
directly from `resolveEff` (not only from `resolveTrigger()`'s `requiresChoice`
path). `RESOLVE_CHOICE` dispatches on a new `choice.kind` field
(`'triggered_ability_choice'` unchanged default, new `'colorChoice'` for
Alchor's Tomb). `ChoiceModal` was extracted from `DuelScreen.tsx` into
`src/ui/duel/ChoiceModal.tsx` and is now also rendered by
`DuelScreenMobile.tsx` -- it was previously desktop-only, a real parity bug
independent of this batch, confirmed live before this change.

**`pendingAnteExchange` (Darkpact):** reuses `TutorModal` for the picker
(`library={pendingAnteExchange.cards}`) but resolves via new
`RESOLVE_ANTE_EXCHANGE`/`DECLINE_ANTE_EXCHANGE` actions that swap the chosen
ante card with the top of the caster's library, rather than `CHOOSE_TUTOR`'s
move-to-hand semantics. Only the caster's own `anteP`/`anteExtraP` (or
`anteO`/`anteExtraO`) cards are legal targets.

**Upkeep-choice registry (Ashnod's Battle Gear / Tawnos's Weaponry):**
`pendingUpkeepChoice` is now backed by `UPKEEP_CHOICE_HANDLERS`
(handlerKey-keyed, mirrors `cardHandlers.js`'s `CARD_HANDLERS`) plus a
`pendingUpkeepChoiceQueue: []` for more than one choice queued in the same
untap step. Force of Nature (`forceOfNatureUpkeep`) is unchanged as the first
registry entry; `optionalUntap` is new. The UI mirrors this with
`UPKEEP_CHOICE_MODALS` (`src/ui/duel/upkeepChoiceRegistry.tsx`), replacing the
hardcoded `ForceOfNatureUpkeepModal` render with a lookup in both screens.
The two artifacts' "+X/+Y for as long as this artifact remains tapped" pump
(`pumpWhileTapped`) is stored on the source artifact and read by `layers.js`
as a Layer 7c effect gated on `src.tapped` -- no separate duration/expiry
tracking exists or is needed.

**Cards implemented:** Alchor's Tomb (`colorChoiceTarget`), Darkpact
(`darkpactExchange`), Ashnod's Battle Gear (`pumpWhileTapped`,
`pumpRequiresControl: true`), Tawnos's Weaponry (`pumpWhileTapped`, any
creature). All four were the last STUB entries deferred on choice/picker UI
gaps.

**Darkpact rules note:** "You own target card in the ante" was implemented as
a targeting restriction (only the caster's own ante contributions are legal
targets) rather than a separate ownership-changing effect, resolving an
apparent disagreement between Forge's ability name (`GainOwnership`) and a
literal reading of the Oracle text. Network access to verify against live
Scryfall rulings was unavailable in this environment; see the completion
summary for the full reasoning.

### Tests
- Vitest: `tests/scenarios/pending-choice-generalized.test.js`,
  `ante-exchange-darkpact.test.js`, `upkeep-choice-registry.test.js`,
  `alchors-tomb.test.js`.
- Playwright: `tests/e2e/generalized-choice-mechanisms.spec.ts` (desktop +
  mobile-chrome) -- exercises the ChoiceModal mobile-parity fix, the
  Darkpact ante-picker, and the Ashnod's Battle Gear untap-step choice
  through real button clicks on both viewports.

### Status
ACTIVE

---

## Batch: Complex-Tier C1 -- Activated Abilities and Spells (Forge Reference)

**Scope:** 13 of 25 targeted C1 stub cards implemented; 12 deferred.

**Cards implemented:** Alabaster Potion (`alabasterPotionChoice`), Sewers of
Estark (`sewersOfEstark`), Siren's Call (`sirensCall`), Tracker
(`trackerDamageExchange`), Winter Blast (`winterBlastTapX`), Banshee
(`bansheeDrain`), Eternal Flame (`eternalFlameDrain`), Martyr's Cry
(`martyrsCry`), Volcanic Eruption (`volcanicEruption`), Winds of Change
(`windsOfChange`), Mana Clash (`manaClash`), Mind Bomb (`mindBomb`),
Forcefield (`forcefieldShield`).

**Deferred (12):** Guardian Angel, Ring of Ma'rûf, Greater Realm of
Preservation, Circle of Protection (Artifacts/Black/Blue/Green/Red/White --
all 6), Pyramids, Eye for an Eye, Aladdin's Lamp. See completion summary for
per-card reasons; the common thread across 9 of the 12 is a real
infrastructure gap discovered during pre-flight: `damageShield` was written
by several existing cards but never consumed anywhere in `hurt()`.

**Real bug fixed (pre-existing, not new to this batch):** `hurt()` never
read `.damageShield` before this batch -- Conservator, Argivian Blacksmith,
and Rakalite (all pre-existing cards) had been setting a shield field that
did nothing. Fixed in `hurt()` (player-level flat shield + new
`combatDamageShield` identity-scoped variant for Forcefield) and via a new
`dmgWithShield()` helper used at all 4 creature-vs-creature combat damage
call sites in `resolveCombat()`. Both expire at end of turn (added to the
existing CLEANUP cleanup loop, which previously only cleared the
creature-level field, never the player-level one).

**New engine mechanisms:**
- `modalChoice` pendingChoice kind (`DuelCore.js` `RESOLVE_CHOICE`) --
  spell-level "choose one --" effects, re-enters `resolveEff()` directly
  (unlike the existing `triggered_ability_choice` default, which only
  reaches the narrower `resolveTriggeredEffect` vocabulary). Alabaster
  Potion is the first user.
- `numberChoice` pendingChoice kind + `NUMBER_CHOICE_HANDLERS` registry
  (mirrors `UPKEEP_CHOICE_HANDLERS`) -- "choose a number" effects, chainable
  across players via `nextPlayer`. Mind Bomb is the first user.
- `preventCombatDamageDealt` flag, checked at all 6 attacker/blocker combat
  damage-dealt sites in `resolveCombat()` (source-side, independent of the
  existing receiver-side Gaseous Form checks). Sewers of Estark.
- `pendingSirenSweep` -- one-shot end-of-turn sweep flag consumed in the
  existing CLEANUP block, reusing `turnState.attackedThisCombat`. Siren's
  Call.

**Not hard-enforced (documented simplification):** Siren's Call's "cast only
during an opponent's turn, before attackers are declared" timing restriction
-- no CAST_SPELL timing-gate mechanism exists yet in this engine.

### Tests
- Vitest: `tests/scenarios/complex-c1-activated.test.js` (14 cases).
- Full existing Vitest suite (445 tests) re-run clean after this sub-batch.
- Playwright: deferred to the consolidated `batch-complex-tier-general.spec.ts`
  at the end of the full C1-C4 batch (see completion summary).

### Status
ACTIVE

---

## Batch: Complex-Tier C2 -- Keyword-Line Cards (Forge Reference)

**Scope:** 2 of 2 targeted C2 stub cards implemented, no deferrals.

**Cards implemented:** Phyrexian Gremlins (`lockArtifactWhileTapped`), Wall of
Wonder (`wallOfWonderPump`).

**New engine mechanisms:**
- `optionalUntapAlways` -- generalizes the existing `optionalUntap`
  mechanism (previously artifact-only, gated on `whileTappedPump`) to
  creatures with no P/T-pump precondition. Phyrexian Gremlins.
- `lockedByIid` -- a locked permanent doesn't untap during its controller's
  untap step for as long as the locking creature (by iid) remains tapped,
  checked in the UNTAP-phase map alongside the existing Winter Orb/Smoke/
  Paralyze checks. Phyrexian Gremlins.
- `canAttackDespiteDefender` -- until-end-of-turn override checked in
  `DECLARE_ATTACKER` alongside the existing `KEYWORDS.DEFENDER` gate. Wall of
  Wonder.

### Tests
- Vitest: `tests/scenarios/complex-c2-keywords.test.js` (4 cases).
- Full existing Vitest suite (449 tests) re-run clean after this sub-batch.

### Status
ACTIVE

---

## Batch: Complex-Tier C3 -- Static/Continuous Effects (Forge Reference)

**Scope:** 7 of 7 targeted C3 stub cards implemented, no deferrals.

**Cards implemented:** Angry Mob (`angryMobPT` CDA), Rabid Wombat (aura-count
P/T bonus), Damping Field (`dampingFieldOut`/`artifactsUntapped`), Farmstead
(`farmsteadUpkeep`), Hidden Path (Hidden Path forestwalk grant), Phantasmal
Terrain (`phantasmalTerrainEnchant` + `basicLandTypeChoice`), Energy Flux
(`energyFluxUpkeep`).

**New engine mechanisms:**
- `angryMobPT` CDA evaluator (`layers.js`) -- the first turn-conditional CDA
  (`state.active !== card.controller` branch); all prior CDA evaluators were
  turn-blind.
- `artifactsUntapped` untap-phase counter, same idiom as the existing
  `landsUntapped` (Winter Orb)/`cresUntapped` (Smoke) counters. Damping Field.
- `farmsteadUpkeep`/`energyFluxUpkeep` UPKEEP_CHOICE_HANDLERS entries, plus a
  new pattern: checking an aura's *name* (Farmstead) or a global permanent's
  *name* (Energy Flux) inside the per-card upkeep loop, rather than gating on
  the affected card's own `card.upkeep` field -- needed because both cards
  grant an ability to a permanent that doesn't otherwise have one.
- `basicLandTypeChoice` pendingChoice kind -- same shape as the existing
  `colorChoice` (Alchor's Tomb) but for a 5-option basic-land-type pick,
  applied to an aura's `mod.layerDef` after the aura is already attached.
  Phantasmal Terrain.

**Note:** Energy Flux/Farmstead's opponent (AI) auto-decide branch is written
symmetrically to the existing Force of Nature convention, but that whole
convention has a latent (pre-existing, not introduced here) ordering issue:
`burnMana()` runs before the upkeep-effects loop on every phase transition,
so an AI-controlled player's mana pool is always 0 by the time any
"pay mana or sacrifice" upkeep check runs in the same transition. This
already affected Force of Nature and is not fixed here (out of scope --
logged per CLAUDE.md's protected-file observation rule; fixed 2026-12-24, see
FIVE-FIXES-1). The player-facing
path (via `UPKEEP_CHOICE_HANDLERS`, where mana is tapped in response to the
prompt) is unaffected and fully functional.

### Tests
- Vitest: `tests/scenarios/complex-c3-statics.test.js` (10 cases).
- Full existing Vitest suite (459 tests) re-run clean after this sub-batch.

### Status
ACTIVE

---

## Batch: Complex-Tier C4 -- Triggered Abilities (Forge Reference), Checkpoint A

**Scope:** 12 of 41 targeted C4 stub cards implemented in this checkpoint; 7
deferred so far (checkpointing every ~10-12 cards per the prompt).

**Cards implemented:** El-Hajjâj, Feedback, Island Sanctuary, Mold Demon, Wall
of Tombstones, Wanderlust, Warp Artifact, Ydwen Efreet, Abomination,
Cockatrice, Infernal Medusa, Time Elemental.

**Deferred (7):** Library of Leng, Psychic Venom, Artifact Possession,
Artifact Ward, Blight, Relic Bind, Oubliette. Psychic Venom/Artifact
Possession/Blight/Relic Bind share one root cause: an ON_TAP ("becomes
tapped") trigger event that doesn't exist in the confirmed vocabulary --
flagged per the prompt's ground rules rather than silently added. Oubliette
needs phasing (confirmed absent). Library of Leng and Artifact Ward would
each need a centralized choke point (discard call sites; target-validation)
that doesn't exist -- implementing only part of either would violate the
no-half-implementation rule.

**New engine mechanisms:**
- `endOfCombatDestroy`/`endOfCombatSacrifice` turnState arrays, generalizing
  the existing `venomTargets` idiom to a reusable "queue this iid for an
  effect at COMBAT_END" pattern. Unblocks Abomination/Infernal
  Medusa/Cockatrice (`blocksDestroyFilter`/`blockedByDestroyFilter` card
  fields, checked in `DECLARE_BLOCKER`) and Time Elemental
  (`sacrificeAtEndOfCombat`, checked in `DECLARE_ATTACKER`/`DECLARE_BLOCKER`).
- **Real bug fixed:** `PHASE.COMBAT_DAMAGE` handling never called
  `processTriggerQueue()` after `resolveCombat()`, so ON_DAMAGE_DEALT-based
  triggered abilities queued during combat were silently dropped -- El-Hajjâj
  is the first card to actually need this drained. Safe fix: no pre-existing
  `triggeredAbilities` entry keys off ON_DAMAGE_DEALT (Sengir Vampire's
  counter uses a separate hardcoded ON_CREATURE_DIES path).
- `selfIsDamageSource` condition -- `scope:'self'` can't be reused outside
  ON_CREATURE_DIES (it's derived from that event's `dyingCardId`
  specifically); any other self-scoped event type needs an explicit
  condition instead. El-Hajjâj.
- ON_DAMAGE_DEALT emission extended to the two unblocked-attacker `hurt()`
  call sites in `resolveCombat()` (previously only emitted for
  blocked-creature-vs-creature damage). El-Hajjâj, Merchant Ship (checkpoint B).
- `skipEtbPush` -- a permanent whose ETB effect sacrifices it immediately
  (Mold Demon) needs to suppress `RESOLVE_STACK`'s normal ETB push, which
  otherwise re-adds it (the existing `alreadyOnBf` guard can't distinguish
  "never placed" from "placed then removed").
- `coinFlipOnBlock` -- Ydwen Efreet is the first card needing a coin flip
  inside `DECLARE_BLOCKER` itself; follows the same already-flagged
  `Math.random()` idiom as Mana Clash (C1) pending a seeded-RNG migration.
- `islandSanctuaryProtected` -- draw-skip (auto-taken, documented
  simplification) sets a flag consumed by a new `DECLARE_ATTACKER` gate,
  cleared when the protected player's own turn comes back around.

### Tests
- Vitest: `tests/scenarios/complex-c4-triggers-a.test.js` (13 cases).
- Full existing Vitest suite (472 tests) re-run clean after this checkpoint.

### Status
ACTIVE (checkpoint A of C4 -- more checkpoints follow)

---

## Batch: Complex-Tier C4 -- Triggered Abilities (Forge Reference), Checkpoint B

**Scope:** 11 more of 41 targeted C4 stub cards implemented (23/41 total so
far); 1 more deferred (8 total so far).

**Cards implemented:** Goblins of the Flarg, Cosmic Horror, Nafs Asp, Sunken
City, Drop of Honey, Erosion, Merchant Ship, Nether Shadow, Shapeshifter,
Island Fish Jasconius, Jihad.

**Deferred:** Personal Incarnation -- its `{0}` damage-redirect-to-owner
ability needs creature-damage redirection, which (like the C1 damageShield
gap) isn't centralized; creature damage is applied via ad hoc inline
mutation at combat sites and dozens of resolveEff cases. The companion
death-trigger clause is buildable via existing infra, but implementing only
that half would misrepresent the card's defining mechanic.

**New engine mechanisms:**
- Generalized the Pestilence "sacrifice when a battlefield-wide condition is
  true" idiom (checked at CLEANUP) to Drop of Honey, Goblins of the Flarg,
  Merchant Ship/Island Fish Jasconius (`sacrificeIfNoIslands`), and Jihad.
- `doesNotUntapNormally` -- a permanent that never untaps automatically
  during the untap-phase map, only via an explicit paid action. Island Fish
  Jasconius; reused later for Leviathan and Time Vault.
- **Real correctness fix mid-checkpoint:** the first draft of
  `cosmicHorrorUpkeep`/`sunkenCityUpkeep`/`payToUntapSelf` auto-decided the
  "pay or else" choice synchronously inline for both players, including the
  human. Since `burnMana()` runs at every phase boundary before any upkeep
  check, a human player's mana is always 0 at that exact instant -- this
  would have made these costs impossible to pay in a live game, not just in
  tests. Fixed to follow the established Farmstead/Energy Flux convention:
  auto-decide only for the AI opponent; queue via
  `UPKEEP_CHOICE_HANDLERS` for the human player, who taps mana in response
  to the prompt.
- Nether Shadow needed a graveyard-position scan (not the battlefield loop
  the rest of the upkeep switch uses) -- "cards above it" reads as "added to
  the graveyard after it" (higher array index, since new discards are
  pushed to the end).
- `numberChoice` extended with a second real user: Shapeshifter (ETB +
  optional upkeep re-prompt, human-only -- the AI keeps its current value
  rather than being re-prompted every turn).
- `jihadColorChoice` pendingChoice kind -- sets fields on the *source* card
  itself (unlike `colorChoice`, which recolors a separate target).

**Observed, not caused by this checkpoint:** `AI.sim.test.js`'s
"deterministic given the same initial state" test is empirically flaky
(~12% failure rate measured over 8 runs) on the pre-checkpoint-B baseline
(commit with checkpoint A only) -- root cause is the already-documented,
deliberately-accepted `Math.random()` coin-flip idiom (Mana Clash, Ydwen
Efreet) reachable in some AI simulation paths, not anything introduced in
this checkpoint. Confirmed via repeated runs on both the pre- and
post-checkpoint-B code; the flake rate is consistent across both. Seeding
the RNG is out of scope per the batch's ground rules.

### Tests
- Vitest: `tests/scenarios/complex-c4-triggers-b.test.js` (15 cases).
- Full existing Vitest suite (487 tests) re-run; 486 passed, 1 pre-existing
  flaky failure diagnosed above and confirmed unrelated to this checkpoint's
  changes.

### Status
ACTIVE (checkpoint B of C4 -- more checkpoints follow)

---

## Batch: Complex-Tier C4 -- Triggered Abilities (Forge Reference), Checkpoint C (final)

**Scope:** Final 7 cards for this checkpoint; no additional deferrals (8
deferred total across C4's three checkpoints). Across the three checkpoints'
own "Cards implemented"/"Deferred" lists, C4 accounts for 30 implemented + 8
deferred = 38 cards by name; checkpoints A and B both cited "41 targeted C4
stub cards" as the sub-batch total, so 3 cards are unaccounted for between
that stated total and the itemized lists across all three checkpoint
entries. This discrepancy predates this checkpoint (present already after
checkpoint B) and is flagged in the final completion summary rather than
silently resolved here, since reconciling it needs the original C4 card
list from the task prompt, not something inferable from the docs alone.

**Cards implemented:** Time Vault, Goblin Artisans, Leviathan, Yawgmoth
Demon, Magnetic Mountain, Power Leak, Lich.

**New engine mechanisms:**
- Time Vault's turn-transition skip-turn check (added to the same block that
  already handles Island Sanctuary's protection-clear) -- "if you would
  begin your turn while this artifact is tapped, you may skip that turn
  instead. If you do, untap this artifact." Simplification: always skips
  (no decline UI), matching the convention already used for other such
  "may" replacement effects.
- Magnetic Mountain reuses the `doesNotUntapNormally`-adjacent untap-phase
  map (a new `magneticMountainOut && c.color === "U"` check) plus a new
  two-stage upkeep-choice flow (see correctness fix below).
- Lich required the most new `hurt()` surface of the batch: (a) "if you
  would gain life, draw that many cards instead" (early-return override),
  (b) "you don't lose the game for having 0 or less life" (gates the
  existing `nl <= 0` game-over check), (c) "whenever you're dealt damage,
  sacrifice that many nontoken permanents; if you can't, you lose the game"
  (gated on `!meta?.isLifeLoss` so Lich's own ETB life-loss doesn't
  self-trigger the sacrifice clause). Its own death trigger
  (`scope:'self'`, `ON_PERMANENT_LEAVES_BF`) reuses the `dyingCard`
  generalization added in checkpoint A, combined with a new
  `destinationIsGY` condition so bounce/exile don't also end the game.
- No new token tracking exists anywhere in this engine (every permanent is
  treated as nontoken), matching the pre-existing Beasts of Bogardan
  simplification in layers.js -- Lich's sacrifice clause follows the same
  convention rather than half-building token infrastructure for one card.

**Real correctness fix mid-checkpoint:** Magnetic Mountain and Power Leak's
first drafts computed their numberChoice option lists (affordability-gated)
*inline* at UPKEEP-transition time, the same instant `burnMana()` zeroes
both players' mana pools. That made the "may pay" numberChoice unreachable
for a human player in real gameplay, not just in tests -- structurally the
same bug already fixed for Cosmic Horror/Sunken City/Island Fish Jasconius
in checkpoint B, just re-introduced by two cards implemented before that
fix's lesson was applied consistently. Fixed the same way: queue a
`pendingUpkeepChoice` (`magneticMountainPrompt` / `powerLeakPrompt`) at
UPKEEP-transition time with no mana-affordability gate, then compute the
actual numberChoice (and its affordability-based option list) inside the
`UPKEEP_CHOICE_HANDLERS.resolve` step, a separate non-phase-transition
dispatch where any mana the player has tapped in response is still present.

**Known UI-wiring gap (flagged, not built):** Goblin Artisans' activated
ability targets a spell on the stack (an artifact spell you control), not a
permanent or player. The existing activated-ability targeting UI path
(`ACTIVATE_TARGET_EFFECTS`/`PLAYER_TARGETABLE_ABILITY_EFFECTS` in
`useDuelController.ts`) only supports permanent/player targets;
stack-item targeting UI (`needsStackTarget`) exists only for the
spell-casting flow (counterspells), not the activated-ability flow. Wiring
a new "activated ability targets the stack" interaction into both
`DuelScreen.tsx` and `DuelScreenMobile.tsx` is new cross-cutting UI
infrastructure beyond this checkpoint's scope -- the engine-side effect
(`coinFlipDrawOrCounterArtifact`) is fully implemented and covered by a
direct-dispatch Vitest scenario, but the card cannot yet be activated with
a target through the UI. This is consistent with the pre-existing gap
already present for several checkpoint B/C upkeep-choice handlers
(Farmstead, Erosion, Cosmic Horror, Sunken City, Island Fish Jasconius/
Leviathan's pay-to-untap, Yawgmoth Demon, and now Magnetic Mountain/Power
Leak): `UPKEEP_CHOICE_MODALS` in `src/ui/duel/upkeepChoiceRegistry.tsx`
only has entries for `forceOfNatureUpkeep` and `optionalUntap`, so these
handlerKeys currently render no prompt UI at all (the engine-side queue and
resolve logic is correct and tested via direct dispatch, but a human
player has no on-screen way to trigger `UPKEEP_CHOICE_RESOLVE` for them
yet). Flagging rather than building 9 new modals inside this batch.

### Tests
- Vitest: `tests/scenarios/complex-c4-triggers-c.test.js` (16 cases).
- Full existing Vitest suite (503 tests across `src/engine/__tests__` +
  `src/hooks/__tests__` + `tests/scenarios`) re-run; all 503 passed, no
  regressions.

### Status
COMPLETE (C4 finished: 30 implemented, 8 deferred across all 3 checkpoints;
C1-C4 combined status recorded in the batch completion summary)

---

## Batch: Token Creation Infrastructure + Poison Counters (2026-07-06)

New token-creation subsystem (`TOKEN_DB`, `makeTokenInstance`, `createToken`,
CR 111.7 cease-to-exist rule in `zMove`) plus a poison-counter win-condition
fix and `grantPoisonCounters` trigger effect. Six cards implemented across
both mechanisms. See `docs/SYSTEMS.md` Section 28 for the full mechanical
spec.

**Token infrastructure:** `TOKEN_DB` (`src/data/tokens.js`) is a separate
array from `CARD_DB` so token definitions never leak into deckbuilding/
binder/search UIs. `makeTokenInstance`/`createToken` (`DuelCore.js`) mirror
`makeCardInstance`, adding `isToken: true` and an optional `sourceIid` tag.
`zMove` -- already the single choke point for every bf -> gy/exile/hand/lib
move -- now skips the destination-zone append for `card.isToken` permanents
leaving the battlefield, covering death, bounce, exile, and sacrifice from
one call site. One pre-existing bypass (`ashesToAshes`'s manual `bf`/`exile`
splice) was converted to call `zMove` for the same correctness reason.

**Cards implemented:** The Hive (`createWaspToken`), Serpent Generator
(`createSerpentToken`, its Snake token also carries `grantPoisonCounters`),
Rukh Egg (delayed token creation via a new `state.pendingEndStepTokens: []`
array, drained in the existing `PHASE.END` one-off block), Tetravus
(`etbCounters`, two upkeep abilities via the existing
`UPKEEP_CHOICE_HANDLERS`/`NUMBER_CHOICE_HANDLERS` numberChoice pattern,
remembered-token tracking via `sourceIid`), Marsh Viper (`amount: 2`), Pit
Scorpion (`amount: 1`).

**Poison counters:** `checkWinConditions()`'s `poisonLimit` default was
`?? 5` -- a bug, since both real MTG rules and Marsh Viper/Pit Scorpion's own
oracle text say ten. Fixed to `?? 10`. New condition type
`selfIsDamageSourceToPlayer` (restricts an `ON_DAMAGE_DEALT` trigger to
player-targeted damage only) and new effect type `grantPoisonCounters`
(`{ amount }`) follow El-Hajjâj's existing `triggeredAbilities` declarative
shape -- no bespoke per-card dispatch.

**Tetravus's variable-count choice:** used the existing discrete
`kind: 'numberChoice'` pending-choice shape (0..max options), the same
pattern Magnetic Mountain/Power Leak/Shapeshifter already use, rather than a
new numeric-input modal type. Per the existing "AI never opts in" convention
for optional numberChoice abilities (Magnetic Mountain, Shapeshifter), an
opponent-controlled Tetravus never activates either upkeep ability.

**UI:** poison-counter display added independently to both `Banner.tsx`
(desktop, `src/ui/Battlefield/`) and `Banner.tsx` (mobile, `src/ui/Mobile/`)
-- confirmed these are two separate components, not shared -- each reusing
its own file's existing zone-stat idiom (`ZoneCount` / `ZoneChip`).

### Tests
- Vitest: `tests/scenarios/token-creation.test.js`,
  `the-hive-rukh-egg.test.js`, `tetravus.test.js`, `poison-counters.test.js`
  (29 new cases).
- Full existing Vitest suite (577 tests) re-run after the change; all 577
  passed, no regressions.
- Playwright: `tests/e2e/tokens-and-poison.spec.ts` (desktop + mobile-chrome,
  4 cases x 2 projects) -- The Hive token creation and poison-counter
  display verified on both `Banner` components independently.

### Status
COMPLETE

---

## Batch: Damage Shields + hurt() Source Metadata Retrofit (2026-07-06)

Retrofits `hurt()` source metadata across essentially every call site in
`DuelCore.js` (Deferral Sweep 1 left only 6 of ~118 tagged), and adds
`turnState.damageShields` -- a one-time, exact-identity prevention/redirect
shield backing the six Circles of Protection, Eye for an Eye, and Greater
Realm of Preservation. See `docs/SYSTEMS.md` Section 29 for the full spec.

**`hurt()` meta retrofit:** every call site with a source card object in
scope now passes `{ sourceIid, sourceType: inferSourceType(card) }` (new
helper, next to `isCre`/`isArt`/etc.). A few sites needed a small,
behavior-preserving restructure to get the object into scope at all (e.g.
Manabarbs/Lifeblood/Farmstead/Erosion/Power Leak's `bf.some(...)` ->
`bf.find(...)`), never changing which cards trigger. The generic
`ping`/`damage1`/`damage2` `srcMeta` local (previously artifact-only) is now
built from `inferSourceType(card)` unconditionally. Combat lifelink/spirit-link
life-gain calls also now carry their attacker's/blocker's meta, though this
has no behavioral effect today (only the `amt > 0` damage branch reads
`sourceType`). A handful of sites legitimately have no source card in scope
(mana burn, Nafs Asp's delayed draw-step drain, Castle Inferno, Channel) and
correctly keep `meta: null`.

**Damage shields:** one resolveEff case, `chooseDamageShieldSource`, backs
all eight cards -- `card.damageShieldColors`/`damageShieldTypes`/
`damageShieldMode` (set per-card in `cards.js`) parameterize a shared
`damageShieldMatches`/`buildDamageShieldPool` pair rather than eight
near-duplicate cases. The human player picks via the existing generalized
`TutorModal` (`pendingDamageShieldChoice`, same precedent as Darkpact's
`pendingAnteExchange`); the opponent auto-picks the first legal source
synchronously (no UI, matching the `sacArt`/`sacCre` auto-decide convention)
so no `pendingDamageShieldChoice` is ever left outstanding for `caster: 'o'`.
`hurt()`'s shield check runs before the pre-existing `combatDamageShield`/flat
`damageShield` checks and is a hard exact-`iid` match, not a color re-check.
Eye for an Eye's `mode: 'redirect'` re-enters `hurt()` with the shield already
consumed (so the primary damage's own meta-driven bookkeeping still fires),
then deals a second, independent instance of damage to the original source's
controller with `meta: null` -- a hard recursion guard, since a null meta can
never match any shield entry.

### Cards implemented (8)

| Card | Activation cost | Filter | Mode |
|---|---|---|---|
| Circle of Protection: Black/Blue/Green/Red/White | `{1}` | matching color | prevent |
| Circle of Protection: Artifacts | `{2}` | artifact type | prevent |
| Greater Realm of Preservation | `{1}{W}` | black or red | prevent |
| Eye for an Eye | -- (Instant, resolves directly) | any source | redirect |

### UI

`pendingDamageShieldChoice` rendering added to `DuelScreen.tsx` and
`DuelScreenMobile.tsx` (mirroring the `pendingAnteExchange`/`TutorModal`
block exactly); `RESOLVE_DAMAGE_SHIELD_CHOICE`/`DECLINE_DAMAGE_SHIELD_CHOICE`
are dispatched directly via each screen's existing raw `dispatch` (same
one-off-action pattern already used for `CITY_OF_BRASS_DAMAGE`), so no new
wrapper functions were added to `useDuel.js`. `useDuelController.ts`'s
auto-pass-priority/phase-advance gate gained `s.pendingDamageShieldChoice` in
its "any player-required choice pauses the loop" list (mirroring
`pendingAnteExchange`) -- without it, a stack that empties in the same
transition `pendingDamageShieldChoice` opens in would otherwise auto-advance
past the human's picker.

### Tests

- Vitest: `tests/scenarios/hurt-meta-retrofit.test.js` (spot-checks a
  representative sample of retrofitted call sites; regression checks proving
  Part 1 is behavior-invisible on its own), `tests/scenarios/damage-shields.test.js`
  (pool building, exact-identity matching, one-time consumption, CLEANUP
  expiry, redirect mode + its recursion guard), `tests/scenarios/circle-of-protection.test.js`
  (all six CoPs + Greater Realm, each read live from `CARD_DB` so the test
  exercises the card's own real cost/filter), `tests/scenarios/eye-for-an-eye.test.js`.
- Playwright: `tests/e2e/damage-shields.spec.ts`, tagged `@engine @mobile`,
  added to the `mobile-chrome` project's `testMatch` allowlist.

### Status
COMPLETE

---

## Batch 14: Quick-Win Stubs (2026-07-07)

Seven stub cards, each reusing existing engine patterns. Two touch shared
`DuelCore.js` functions (`hurt()`, `canBlockDuel()`) rather than only adding
new `switch`/`resolveEff` cases, and incidentally fix two silently-broken
existing cards along the way.

**New event: `ON_PLAYER_DAMAGED`** -- emitted once near the end of `hurt()`,
only when the final applied `amt > 0` (after all shields/redirects/floor
logic), payload `{ who, amount, sourceIid, sourceType }`. Distinct from the
pre-existing `ON_DAMAGE_DEALT` (emitted separately at specific combat call
sites) to avoid double-firing for combat damage to players -- verified by a
dedicated test proving the counter Living Artifact gains from an unblocked
attack equals the damage dealt exactly once, not twice.

**New counter types:** `VITALITY` (Living Artifact), `CARRION` (Osai
Vultures), `CORPSE` (Scavenging Ghoul) -- joining the existing `P1P1`/`M1M1`
keys in the same `counters` object shape.

**Block-restriction infrastructure:** `canBlockDuel()` gained a single check
covering three "can't be blocked by ..." shapes read from the attacker's
`card.mod`: `cantBlockedByPower` (power threshold), `cantBlockedByWalls`
(Wall subtype), and new `cantBlockedByColor` (color match). The first two
fields already existed on Amrou Kithkin and Bog Rats but were never read
anywhere -- both cards were silently non-functional until this batch; fixing
them was a necessary side effect of building the general check for Elder
Spawn, not separately scoped work.

### Cards implemented (7)

| Card | Mechanism |
|---|---|
| Living Artifact | `enchantArtifact` spell effect (Kudzu-style bf-standalone Aura, `enchantedArtifactIid`) + `ON_PLAYER_DAMAGED` triggered `addVitalityCounters` effect (`auraControllerWasDamaged` condition) + `livingArtifactUpkeep` upkeep case/handler (pay a `VITALITY` counter to gain 1 life) |
| Elder Spawn | `elderSpawnUpkeep` upkeep case/handler (sacrifice an Island or sacrifice self + take 6), mirrors `yawgmothDemonUpkeep`'s structure; `mod:{cantBlockedByColor:"R"}` |
| Osai Vultures | `addCarrionCounterIfDeath` triggered effect (ONE counter per end step regardless of death count, per ruling -- not Khabál Ghoul's per-death shape) + `osaiVulturesPump` activated ability (`counter2` cost, pre-flight-gated like `sacArt`/`sacCre`) |
| Scavenging Ghoul | `addCorpseCounterEqualToCreatureDeaths` triggered effect (per-death count, same shape as Khabál Ghoul) + `scavengingGhoulRegen` activated ability (`counter` cost, checked inline like Triskelion) |
| Sage of Lat-Nam | `drawCardSacArt` activated ability (`T,sacArt`), same shape as Priest of Yawgmoth's `addBBySacrificedCmc` minus the CMC scaling |
| Island of Wak-Wak | `setFlyingCreaturePower0EOT` activated ability, same shape as Singing Tree's `setAttackerPower0EOT` with a flying-check instead of an attacking-check; inherits the pre-existing `getDisplayPT()` UI-approximation gap (already true for Plague Rats/Sorceress Queen/Kormus-Bell-animated Swamps) |
| Urza's Avenger | `urzasAvengerChoice` reuses the generic `modalChoice` pendingChoice kind (Alabaster Potion); 4 options each re-enter `resolveEff` via their own effect id (`urzasAvengerBanding`/`Flying`/`FirstStrike`/`Trample`), applying a flat -1/-1 plus the chosen keyword. Banding itself remains an unenforced keyword (tracked as its own future batch) |

### Bug fixes (side effect of Elder Spawn's block-restriction work)

- Amrou Kithkin: `cantBlockedByPower` now actually enforced.
- Bog Rats: `cantBlockedByWalls` now actually enforced.

### Tests

- Vitest: `tests/scenarios/batch-14-quick-win-stubs.test.js` (all 7 cards,
  plus the Amrou Kithkin/Bog Rats bugfix regressions). Includes the two
  specifically-required cases: `ON_PLAYER_DAMAGED` fires exactly once for
  combat damage to a player, and Osai Vultures gets exactly 1 counter
  regardless of how many creatures died in a turn.
- Regression checkpoints (hand-picked, no regressions): `src/engine/__tests__/blocking.test.js`,
  `tests/scenarios/damage-source-meta.test.js`, `tests/scenarios/combat-damage.test.js`,
  `src/engine/__tests__/counter-targeting.test.js`, `tests/scenarios/poison-counters.test.js`.
- Playwright: dual-viewport (1280x800, 390x844), tagged `@engine`.

### Status
COMPLETE

---

## Banding Core Subsystem (CR 702.22), Phase 1 of 3 (2026-07-08)

Structural combat-engine addition, not a card batch -- phase 1 of 3 (phase 2:
AI band/choice heuristics; phase 3: Battering Ram, Mishra's War Machine,
Nalathni Dragon, Knights of Thorn unstub). Several non-stub cards already
carry the BANDING keyword (Mesa Pegasus, Benalish Hero, Pikemen, War
Elephant, Timber Wolves, Camel, Fortified Area's grant to Walls, Helm of
Chatzuk's temporary grant), so this batch makes that keyword actually affect
gameplay for the first time.

**New data model:** `bandId` field on attacking creatures, live-computed
against `s.attackers` rather than cached, per `docs/SYSTEMS.md` S5.4.

**New action:** `FORM_BAND` (CR 702.22c band formation, `docs/
ENGINE_CONTRACT_SPEC.md` 3.7).

**New propagation helpers:** `getBandMemberIds`/`getEffectiveBlockers` (CR
702.22h/i), replacing every existing "is this attacker blocked" check in
`resolveCombat`'s two damage passes plus the Forcefield `isUnblocked` check
and the Murk Dwellers unblocked check.

**New pendingChoice kinds:** `bandAttackerDamageOrder` (CR 702.22j, defending
player) and `bandBlockerDamageOrder` (CR 702.22k, active player), both gated
to 2+ candidates, both rendered through the pre-existing generic
`ChoiceModal` with no new choice-UI component. See `docs/
ENGINE_CONTRACT_SPEC.md` 7.3.

**New UI:** `BandFormationPanel` (`src/ui/Card/`, `src/ui/Mobile/`), gated to
render only when a declared attacker actually has banding.

### Explicitly out of scope (see docs/SYSTEMS.md S5.4)
- "Bands with other [quality]" (CR 702.22b/c) -- no card in this pool uses it.
- Banding satisfying a blocker's "must block a specific creature" restriction
  (same documentation convention as Brainwash's payment-UI simplification).
- `AI.js` untouched -- the AI never forms a band; both choices default to the
  pre-existing automatic order via `useDuelController.ts`'s existing generic
  AI pendingChoice fallback (no controller changes needed).

### Tests
- Vitest: `tests/scenarios/banding-core.test.js` (15 cases -- band formation
  validity, 702.22f/h/i propagation, 702.22j/k gating and division, 702.22e
  persistence). Regression checkpoints: `src/engine/__tests__/blocking.test.js`
  (3), `tests/scenarios/combat-damage.test.js` (9). 27 total, all passing.
- Playwright: `tests/e2e/banding-core.spec.ts`, dual-viewport (1280x800,
  390x844), tagged `@engine`. Covers the band-formation-panel-to-choice-modal
  flow and a zero-banding-creature regression (no new UI at all). Regression
  checkpoints: `tests/e2e/first-strike-combat.spec.ts`,
  `tests/e2e/combat-blockers-priority.spec.ts`.

### Status
COMPLETE (phase 1 of 3)

---

## Banding AI Heuristics (CR 702.22), Phase 2 of 3 (2026-07-08)

AI decision-making only -- no new player-facing UI, no card unstubbing
(phase 3: Battering Ram, Mishra's War Machine, Nalathni Dragon, Knights of
Thorn). Replaces phase 1's "AI never forms a band, both choices default to
`options[0]`" placeholder with real heuristics, all in `src/engine/AI.js`
(pure functions, no `GameState` mutation) plus a thin dispatch branch in
`src/hooks/useDuelController.ts`.

**Band formation (`planAttack`):** new `getBandFormationAction(state,
profile, attackerIds)`, called after `planAttack`'s existing attacker-set
logic decides `attackerIds`. Gated to `profile.aggression >= 0.8` (same tier
`planAttack` already uses for its MCR-evaluated risky-attack branch) --
below that, never forms a band. At or above it, builds the CR
702.22c-eligible set from the attacker set (all banding-keyword attackers if
2+, or the lone banding attacker paired with the highest-value non-banding
attacker if only one exists) and only forms the band if the lowest
`evaluateCreatureValue` score in that set is under 60% of the highest
(`BAND_VALUE_GAP_RATIO`) -- an evenly-matched pair gains nothing from
banding and eats the 702.22h downside (one block stops the whole group) for
free. Dispatches the existing `FORM_BAND` action; no new action type. `AITurnPlan`'s
`aiDecide()` compatibility adapter gained a `FORM_BAND` passthrough case
(it was already a raw DuelCore action, just needed a switch case so it
doesn't fall into the "unknown action type" warning).

**Both damage-division choices:** new exported `chooseBandingDamageOrder(choice,
state)` answers `bandAttackerDamageOrder` (CR 702.22j) and
`bandBlockerDamageOrder` (CR 702.22k) with the same rule -- picks the option
whose `order` array sorts ascending by `evaluateCreatureValue`, so the
lowest-value creature absorbs lethal damage first and higher-value creatures
are spared. Wired into `useDuelController.ts`'s existing `pendingChoice.controller
=== 'o'` branch as a new case ahead of the pre-existing `pay_gggg`-specific
logic (untouched, still the fallback for that unrelated choice kind).

**`planBlock` band-power awareness:** new `getBandRiskPower(att, state)` --
returns the combined `getPow()` of every live creature sharing `att.bandId`
(or just `att`'s own power if unbanded). The per-candidate block-risk
comparisons (`favorableTrade`/`survives`, both checking whether the
candidate blocker's toughness exceeds the damage it's about to take) now use
this instead of the attacker's own power, since CR 702.22h means blocking
one band member exposes the blocker to the whole band's damage. The
player-facing-damage checks (`preventLethal`, the chump-threshold
`preventDamage`) still use the attacker's own unmodified power -- an
unblocked band member still only deals its own damage to the player, band
membership doesn't change that. The aggregate lethal-check chump pass
(unrelated -- it sums each attacker's own power, which banding doesn't
change) is untouched.

### Tests
- Vitest: `src/engine/__tests__/AI.banding.test.js` (12 cases -- aggression
  and value-spread gating for band formation, the mixed banding/non-banding
  eligible-set case, both `chooseBandingDamageOrder` choice kinds, three
  `planBlock` band-power-awareness cases, and two no-banding-present control
  cases). Regression checkpoints: `src/engine/__tests__/AI.attack.test.js`
  (4), `src/engine/__tests__/AI.sim.test.js` (5),
  `src/hooks/__tests__/ai-driver-blockers-gating.test.ts` (3). 24 total, all
  passing.
- Playwright: `tests/e2e/ai-banding-smoke.spec.ts`, dual-viewport (1280x800,
  390x844), tagged `@engine`. Drives the AI through the real
  `useDuelController` loop (not a direct `AI.js`/`DuelCore` call), confirms
  it actually forms a band during `COMBAT_ATTACKERS` for a value-gap pair,
  then plays the duel to completion. Regression checkpoint:
  `tests/e2e/ai-creature-evaluation-smoke.spec.ts`. Both this spec and its
  checkpoint fail on an unrelated console-error assertion in this sandbox
  (outbound `fetch()` to `api.scryfall.com` from the browser page is blocked
  by the remote environment's network policy, not proxied) -- the
  band-formation assertion itself passes before that unrelated check runs;
  see the phase-2 completion summary for detail.

### Status
COMPLETE (phase 2 of 3)

---

## Banding Target Cards (CR 702.22), Phase 3 of 3 (2026-07-08)

Unstubs the 4 cards phases 1/2 left blocked: Battering Ram, Mishra's War
Machine, Nalathni Dragon, Knights of Thorn. Stub count 24 -> 20. See
`THIRD_PARTY_NOTICES.md` for attribution.

**Battering Ram** -- new `ON_COMBAT_BEGIN` event (`docs/ENGINE_CONTRACT_SPEC.md`
7.4), emitted once on the transition into `PHASE.COMBAT_BEGIN`, drives a new
`triggeredAbilities` entry (`trigger: {event:"ON_COMBAT_BEGIN",
scope:"controller"}`) whose `grantBandingUntilEndOfCombat` effect grants
banding as a new `scope: 'combat'` `eotBuffs` entry -- stripped at
`PHASE.COMBAT_END` (same loop that already processes
`turnState.endOfCombatDestroy`) rather than lingering to CLEANUP, matching
"until end of combat" exactly. Every other eotBuff in the pool is unscoped
and keeps its normal until-end-of-turn lifetime -- this option is additive,
not a behavior change. "Whenever this creature becomes blocked by a Wall,
destroy that Wall at end of combat" reuses the pre-existing
`blockedByDestroyFilter` mechanism (Abomination/Cockatrice/Infernal Medusa)
with a new `'wall'` filter value in `matchesDestroyFilter` -- no new destroy
pathway, just one more filter case on an existing one.

**Mishra's War Machine** -- direct structural copy of `yawgmothDemonUpkeep`
(both the `c.upkeep`-switch case and its `UPKEEP_CHOICE_HANDLERS` resolve
entry), substituting discard-a-card for sacrifice-an-artifact and 3 damage
for 2. The "no cards means the damage is unavoidable" ruling mirrors
Yawgmoth Demon's "no artifacts means the damage is unavoidable" branch
exactly (both fall through to the tap+damage branch when the resource to
give up doesn't exist).

**Nalathni Dragon** -- new `activated:{cost:"R",effect:"nalathniDragonPump"}`
ability, structurally identical to Shivan Dragon's `pumpPowerEOT` (+1/+0
until end of turn) plus a `turnState.activationCounts[iid]` increment (new
per-iid counter map, reset to `{}` at CLEANUP alongside `activatedOnceIids`).
A new `ON_END_STEP` triggered ability with an `activationCountAtLeast`
condition (new `evaluateCondition` case) and a `nalathniDragonSacrifice`
effect sacrifices it once the count reaches 4+, matching "sacrifice this
creature at the beginning of the next end step" (this engine has a single
END phase per turn, so "the next end step" is just this turn's, no
cross-turn scheduling needed). NOTE: Dragon Whelp has the identical printed
ability but its `cards.js` entry still routes through the generic
`pumpPower`/`pumpPowerEOT` effect with no activation counting -- a
pre-existing gap, logged as a comment at the new `nalathniDragonPump`/
`nalathniDragonSacrifice` cases in `DuelCore.js`, out of scope for this batch
(not one of its 4 named cards).

**Knights of Thorn** -- no new logic. `keywords:
[KEYWORDS.PROTECTION.id,KEYWORDS.BANDING.id]` was already correct; the only
change is adding the `protection:["red"]` data field (the field
`canBlockDuel`/`DECLARE_BLOCKER` actually read -- every other
protection-only creature in the pool, e.g. White Knight/Black Knight, has an
analogous field and no `effect` key at all). Fully carried by pre-existing
protection enforcement and the phase 1/2 banding subsystem.

### Tests
- Vitest: `tests/scenarios/banding-cards-batch.test.js` (15 cases --
  Battering Ram's begin-of-combat grant/scope-expiry/Wall-destroy-and-filter-
  selectivity, Mishra's War Machine's upkeep choice for both the human and
  AI-controlled path, Nalathni Dragon's activation counting and 4+
  sacrifice/survival, Knights of Thorn's protection-blocks-red plus a real
  `FORM_BAND` control case). Regression checkpoints:
  `tests/scenarios/banding-core.test.js` (15),
  `src/engine/__tests__/AI.banding.test.js` (12),
  `tests/scenarios/combat-damage.test.js` (9). 51 total, all passing.
- Playwright: `tests/e2e/banding-cards-batch.spec.ts`, dual-viewport
  (1280x800, 390x844), tagged `@engine`. BAND-CARDS-E2E-01 confirms the
  pre-existing `BandFormationPanel` reacts to Battering Ram's live banding
  grant (a real card, not a synthetic test creature) and that a blocking Wall
  is destroyed at `COMBAT_END`. BAND-CARDS-E2E-02 is a smoke test playing
  Mishra's War Machine and Nalathni Dragon (both AI-controlled, so Mishra's
  upkeep auto-resolves with no UI dependency) through a full AI-driven duel.
  BAND-CARDS-E2E-02 fails on the same unrelated console-error assertion as
  its `ai-banding-smoke.spec.ts` checkpoint in this sandbox (outbound
  `fetch()` to `api.scryfall.com` for card art is blocked by the remote
  environment's network policy, not proxied -- every failing console line is
  a `[scryfallArt] Fetch failed for "<card>"` or `net::ERR_TUNNEL_
  CONNECTION_FAILED`, spanning unrelated cards in the sandbox default
  decklist, not anything from this batch's card logic); the duel still
  terminates and the assertion that matters (`terminated === true`) is never
  reached only because the stricter, always-failing-in-this-sandbox
  assertion throws first. Regression checkpoints:
  `tests/e2e/banding-core.spec.ts` (passes),
  `tests/e2e/ai-banding-smoke.spec.ts` (same pre-existing sandbox-only
  failure).

### Status
COMPLETE (phase 3 of 3) -- Banding (CR 702.22) fully closed out.

---

## Bug Fix: Fatal AI Error Silent Hang (2026-07-09)

**Problem:** `useDuelController.ts` calls `aiDecide(s)` inside `setTimeout`
callbacks in two places -- the "AI priority window effect" and the AI
main-loop heuristic path -- with no try/catch anywhere in the file, and the
app has no ErrorBoundary anywhere. An uncaught throw in either dies silently:
no console banner most people would notice, no UI change, and whatever state
was mid-transition (`endTurnPending`, `priorityWindow`) simply never resolves.
This is the confirmed mechanism behind a reported bug: clicking "End Turn"
left the button stuck on "Ending Turn..." forever with no visible error, on
mobile. The exact trigger for the original report was not confirmed (no
console log was available at the time), so this is a hardening fix for the
symptom, not a fix for whatever specific `AI.js` edge case (if any) caused it.

**Fix:** Both call sites now wrap `aiDecide()` and the dispatch/apply calls
that follow it in a try/catch. On catch, `reportFatalAiError()` (new function
in `useDuelController.ts`) builds a bounded JSON context snapshot (turn,
phase, active player, priority state, hand/battlefield sizes, all
`pending*` flags), logs it to console, and sets a new `fatalError` hook state.
Both `DuelScreen.tsx` and `DuelScreenMobile.tsx` render a new
`EngineErrorOverlay` component (`src/ui/duel/EngineErrorOverlay.tsx`) when
`fatalError` is set: shows the message, a copyable debug dump, and an "Exit to
Overworld" button wired to the existing forfeit path (`handleDuelEndWithClear
('forfeit', s)`), so a crash no longer leaves the player with a frozen board
and no way out. All three affected effects (`endTurnPending` skip-loop, AI
priority window effect, AI main loop) also gained an `if (fatalError) return;`
guard so nothing keeps retrying once the overlay is up. A test-only
`window.__forceAiError` global (checked first in both try blocks, inert
unless explicitly set) allows deterministic Playwright coverage without
depending on a real `AI.js` edge case.

**Files changed:**
- `src/hooks/useDuelController.ts` -- `fatalError` state, `reportFatalAiError()`,
  try/catch around both `aiDecide()` call sites, `fatalError` guards added to
  the end-turn skip-loop, AI priority window, and AI main-loop effects.
- `src/ui/duel/EngineErrorOverlay.tsx` (new) -- shared blocking overlay.
- `src/DuelScreen.tsx` / `src/ui/Mobile/DuelScreenMobile.tsx` -- import and
  render `EngineErrorOverlay` when `fatalError` is set.

**Tests:**
- Vitest: `tests/scenarios/ai-fatal-error-handling.test.js` (FATAL-AI-01
  through FATAL-AI-06 -- mirrors both post-fix branches verbatim, throw and
  no-throw cases). Regression checkpoint:
  `tests/scenarios/ai-priority-passthrough.test.js` (AI-PRIORITY-01 through
  06, unchanged behavior when nothing throws).
- Playwright: `tests/e2e/engine-fatal-error-overlay.spec.ts` (ENGINE-ERR-01
  through 04, desktop + real mobile tree via `?duel=sandbox-mobile`) --
  forces the error via End Turn's skip-ahead loop and confirms the overlay
  appears instead of a permanent freeze, and that Exit to Overworld forfeits
  and navigates away. Regression checkpoint:
  `tests/e2e/end-turn-skip-ahead.spec.ts` (END-TURN-01 through 05, unchanged
  behavior when nothing throws).

### Status
ACTIVE (hardening confirmed via fault injection; original real-world trigger
for the reported freeze remains unconfirmed)

---

---

## Instant-Speed Damage Prevention (Guardian Angel) — 2026-07-10

**Cards:** Guardian Angel (W instant) — creates temporary instant-speed abilities.

**Mechanical summary (per SYSTEMS.md -- Section 16: Temporary Player Abilities):**
When Guardian Angel resolves, it creates a tempAbility (1994 fast-effect convention, not a stack-resolving ability) that grants the controller the ability to pay 1 generic and prevent 1 damage from any source to any target they control. This ability:
- Is only usable during moments when the player has priority (instant speed)
- Has no timer: persists until the game ends
- Can be activated multiple times (one at a time, each consuming 1 mana)
- Is cleared during cleanup (phase transition via ADVANCE_PHASE when phase is END)

Implementation notes (per CLAUDE.md S2 hierarchy):
1. **SYSTEMS.md truth:** Section 16 defines the mechanic as a tempAbility entry on `state.p.tempAbilities[]`, with no permanent object on the battlefield and no layer system involvement
2. **Design choice (from analysis phase):** Unlike Regeneration or Animate Dead (which are continuous abilities), Guardian Angel uses the 1994 "fast effect" model -- a player ability, not an object ability, so it bypasses the stack
3. **AI behavior:** `planGuardianAngelTempAbilities()` in AI.js evaluates board threat (incoming combat damage vs. player life) and activates conservatively for defensive profiles, proactively for aggressive profiles

**State shape:**
- `state.p.tempAbilities: Array<{ id: string, source: string, label: string, cost: string, kind: 'preventOne', targetPlayer?: string, targetIid?: null }>`
- Fields are read from activation to display and validate mana sufficiency

**Effect handlers:**
- `CAST_SPELL` (card effect: `guardianAngel`) → `resolveEff` case creates `tempAbilities` entry
- `ACTIVATE_TEMP_ABILITY` (new reducer) → verifies mana, deducts cost, applies `state.p.damageShield++` or `state.o.damageShield++`
- `CLEANUP` (phase END → nextPhase) → clears `state.p.tempAbilities[]` and `state.o.tempAbilities[]`

**UI components:**
- `src/ui/duel/TempAbilityBar.tsx` (new, desktop + mobile shared) — renders each temp ability as a button, checks mana sufficiency before dispatch
- Wired into `src/DuelScreen.tsx` (L1143) and `src/ui/Mobile/DuelScreenMobile.tsx` (L391) with guards `!isMobile` (desktop) or no guard (mobile)

**Tests:**
- Vitest: `tests/scenarios/guardian-angel.test.js` (GA-01 through GA-12, 12 cases total)
  - GA-01: spell resolution creates tempAbilities entry
  - GA-03: tempAbilities entry has correct fields (id, source, cost, label, kind)
  - GA-04: ACTIVATE_TEMP_ABILITY applies shield and spends mana
  - GA-05: refuses activation without sufficient mana
  - GA-09: CLEANUP clears tempAbilities
- Playwright: `tests/e2e/guardian-angel.spec.ts` (dual viewport, tagged `@engine @mobile`)
  - GA-UI-01: TempAbilityBar renders when tempAbilities exist (desktop)
  - GA-UI-02: TempAbilityBar renders when tempAbilities exist (mobile)

### Status
COMPLETE (cards → state → reducers → UI → AI → tests all wired)

---

## Draw Replacement with Charge Queue (Aladdin's Lamp) — 2026-07-10

**Cards:** Aladdin's Lamp (10 artifact) — draws with X-based charge queue; shows library cards and allows reordering.

**Mechanical summary (per SYSTEMS.md -- Section 14: Draw Replacement Core):**
Aladdin's Lamp activation (cost: X generic, tap) creates a charge entry `state.p.lampCharges: number[]` containing the X value. When the player would draw a card and `lampCharges` is non-empty, a draw is suspended: instead, a `pendingLampPicks` modal appears showing X cards from the top of the library. The player picks one card to draw; the chosen card is moved to the top of the library, and the remaining X-1 cards are shuffled to the bottom of the library (per oracle text and the `shuffle()` call in `LAMP_PICK`). After the pick, the charge is consumed and one more draw (if any are pending) is resolved.

Implementation notes:
1. **SYSTEMS.md truth:** Section 14 defines the mechanic — separate from normal draw, using a charge queue
2. **Design choice:** The charge is stored as a number (X value), not as a card object, since it represents a future decision point
3. **AI behavior:** `chooseLampPick()` in AI.js greedily picks the lowest-cost spell if any non-lands are shown, or the highest-cost land if all are lands

**State shape:**
- `state.p.lampCharges: number[]` — array of X values, LIFO queue (most recent charge first)
- `state.pendingLampPicks: Array<{ who: 'p'|'o', x: number, cardIids: string[], remainingDraws: number, followUps: any[] }>` — suspension state while player chooses

**Effect handlers:**
- `ACTIVATE_ABILITY` (card effect: `aladdinsLampCharge`) → pushes X to `lampCharges`
- `DRAW` (custom logic in DuelCore) → checks `lampCharges`, if non-empty, creates `pendingLampPicks` and suspends
- `LAMP_PICK` (new reducer) → finds chosen card, moves to top of library, consumes charge, resumes draw
- `ADVANCE_PHASE` (CLEANUP) → clears all remaining `lampCharges` (unused charges expire at end of turn)

**UI components:**
- `src/ui/duel/LampPickModal.tsx` (new, desktop + mobile shared) — grid layout of shown cards, mandatory selection
- Wired into both screens with guard `s.pendingLampPicks?.[0]?.who === 'p'`

**Tests:**
- Vitest: `tests/scenarios/aladdins-lamp.test.js` (AL-01 through AL-16, 16 cases total)
  - AL-01: activation with X pushes charge to queue
  - AL-02: X<1 charge fizzles (caught at pick time)
  - AL-03: draw suspends when charge present
  - AL-04: LAMP_PICK draws chosen card and reorders library
  - AL-14: CLEANUP clears unused charges
- Playwright: `tests/e2e/aladdins-lamp.spec.ts` (dual viewport, tagged `@engine @mobile`)
  - AL-UI-01: LampPickModal renders when pendingLampPicks present (desktop)
  - AL-UI-02: LampPickModal renders when pendingLampPicks present (mobile)
  - AL-UI-03: duel completes without lamp-related errors (smoke test)

### Status
COMPLETE (cards → state → reducers → UI → AI → tests all wired)

---

## Combat Pile Division (Raging River) — 2026-07-10

**Cards:** Raging River (R enchantment) — triggers when its controller attacks, divides non-flying defenders into piles, restricts block assignment by pile membership.

**Mechanical summary (per SYSTEMS.md -- Section 9: Combat Phases & Block Restriction):**
When the Raging River controller declares an attack, the OTHER player (the defender, whichever side that is) must divide their non-flying creatures into left and right piles. Simultaneously, the attacker's creatures must choose which pile (if any) can block them. A creature can only block an attacker if:
- The defender is in the same pile as the attacker's chosen pile, OR
- The creature is flying (ignores piles)

After piles are assigned, they are "remembered" in the `riverPile` and `riverSide` fields on creatures; at COMBAT_END, these fields are stripped and the state is reset.

Implementation notes:
1. **SYSTEMS.md truth:** Section 9 defines pile membership as a card field and block restriction logic
2. **Trigger mechanism:** `ON_ATTACKS_DECLARED` event fires when attackers are declared; the effect pops a `pendingRiverDivide` suspension
3. **Two-step UI:** First, defender divides non-flying creatures (RIVER_DIVIDE action). Second, attacker chooses which piles their creatures attack (RIVER_SIDES action, if attacker is player; AI chooses if attacker is opponent)
4. **AI behavior:** `chooseRiverDivide()` halves the untapped creatures, the stronger half on one side, and leaves lands and tapped creatures out of the count; `chooseRiverSides()` tries every way to split up to 8 attackers (the weakest of a larger attack take the emptier side), supposes that the player blocks well with their untapped creatures, and takes a way that kills, or else the one that costs it the least

**State shape:**
- `state.pendingRiverDivide: { defender: 'p'|'o', nonFlyerIids: string[], attackingPlayer: 'p'|'o' }` — suspension during first phase
- `state.pendingRiverSides: { chooser: 'p'|'o', attackerIids: string[], sides: {} }` — suspension during second phase
- `state.turnState.riverAppliedThisCombat: boolean` — latch to prevent re-entry after first pile decision

**Effect handlers:**
- `ON_ATTACKS_DECLARED` trigger → fires `ragingRiverDivide` effect, creates `pendingRiverDivide` with non-flyer list
- `RIVER_DIVIDE` (new reducer) → stamps `riverPile` field on non-flyer creatures, creates `pendingRiverSides`, opens second modal
- `RIVER_SIDES` (new reducer) → stamps `riverSide` field on attacker creatures, sets latch, clears both pendings
- `canBlockDuel()` (existing function) → checks `riverPile` and `riverSide` fields; if both are set and don't match, blocks return false
- `COMBAT_END` (existing case) → strips `riverPile` and `riverSide` fields from all creatures, resets latch

**UI components:**
- `src/ui/Card/RiverDividePanel.tsx` (new, desktop) — left/right toggle buttons, running list display
- `src/ui/Card/RiverSidesPanel.tsx` (new, desktop) — per-attacker left/right toggle, centered layout
- `src/ui/Mobile/RiverDividePanel.tsx` (new, mobile) — same functionality, bottom sheet layout
- `src/ui/Mobile/RiverSidesPanel.tsx` (new, mobile) — same functionality, bottom sheet layout
- Wired into both screens with guards:
  - `!isMobile && s.pendingRiverDivide?.defender === 'p' && s.active === 'o'` (desktop divide — shown to the human only when the human is the defender; when the AI defends, useDuelController's timer-based effect auto-resolves via chooseRiverDivide with no panel)
  - `!isMobile && s.pendingRiverSides?.chooser === 'p' && s.active === 'p'` (desktop sides — unchanged, always correct)
  - No `!isMobile` guard on mobile versions (mobile screens always use mobile variants); mobile divide panel uses the same `defender === 'p'` condition as desktop

**Bug fix note (2026-07-XX):** the divide-panel guard originally checked `defender === 'o'`, which showed the panel during the AI's own auto-resolve window and never showed it when the human was actually the defender, deadlocking `ADVANCE_PHASE` whenever the AI attacked with Raging River. Corrected to `defender === 'p'`. Two additional engine bugs were found and fixed in the same pass: (1) the `ON_ATTACKS_DECLARED` trigger emission in `DuelCore.js` was missing the `activePlayer` payload key that Raging River's `scope:'controller'` trigger filter checks, so the trigger never fired in real gameplay at all, for either player; (2) `chooseRiverSides()` in `AI.js` read `state.p.bf` instead of `state.o.bf`, so whenever the AI was the Raging River attacker, its own `RIVER_SIDES` dispatch was always rejected as invalid, deadlocking `pendingRiverSides` indefinitely.

**Tests:**
- Vitest: `tests/scenarios/raging-river.test.js` (RR-01 through RR-21)
  - RR-01: trigger populates pendingRiverDivide
  - RR-03: RIVER_DIVIDE stamps piles and opens pendingRiverSides
  - RR-06: RIVER_SIDES stamps sides and sets latch
  - RR-07: non-flyer in wrong pile cannot block
  - RR-08: matching pile can block
  - RR-14: zero non-flying defenders sides all attackers
  - RR-17: COMBAT_END strips riverSide/riverPile
- Playwright: `tests/e2e/raging-river.spec.ts` (dual viewport, tagged `@engine @mobile`)
  - RR-UI-01: RiverDividePanel renders when pendingRiverDivide set (desktop)
  - RR-UI-02: RiverSidesPanel renders when pendingRiverSides set (desktop)
  - RR-UI-03: panels render on mobile
  - RR-UI-04: duel completes without river-related errors (smoke test)

### Status
COMPLETE (cards → state → reducers → UI → AI → tests all wired)

---

## Emblem Infrastructure (state.p/o.emblems) — 2026-07-10

**Purpose:** shared mechanism for "this effect continues after its source leaves the battlefield" cards -- the source permanent is gone, but its static and/or triggered ability needs to keep functioning (Titania's Song's "until end of turn" tail; Cyclopean Tomb's "for the rest of the game" post-graveyard trigger). Reusable for any future card with the same shape.

**State shape:** `state.p.emblems` / `state.o.emblems`, each an array of:
```js
{
  id, source, name, controller, duration: 'endOfTurn' | 'permanent',
  globalTypeEffect: {...},        // optional, consumed by layers.js collectEffects
  triggeredAbilities: [...],      // optional, consumed by emitEvent
  // card-specific extra fields (mireLandIids, mireRemovedIids, etc.)
}
```
Read defensively (`state[who].emblems ?? []`) everywhere -- older in-flight state predates this field.

**Hooks into the existing pipeline (no new pipeline created):**
- `layers.js collectEffects` step 14b -- scans both players' emblems for a `globalTypeEffect` field, pushing the same Layer 4/6/7a effect shapes the battlefield-permanent case (step 14) pushes. Step 14 itself is untouched; step 14a is a new sibling block that adds the Layer 6 `wipeAbilities` / Layer 7a CDA pieces step 14 doesn't cover, for the on-battlefield case (needed by Titania's Song while it's still in play, not just after it leaves).
- `layers.js computeCharacteristics` Layer 6 fold -- a `wipeAbilities` effect flag clears `keywords`/`protection` at its own timestamp position in the existing sorted loop (correct CR 613 behavior for free, no special ordering logic).
- `DuelCore.js emitEvent` -- a sibling loop to the existing per-card `triggeredAbilities` scan, iterating `state[who].emblems`. Supports `scope:'controller'` and unscoped triggers (no `scope:'self'` case -- an emblem is never itself the direct object of the event the way a dying permanent is).
- `DuelCore.js resolveTrigger` -- `findEmblem(state, id)` extends the existing `sourceCard` lookup chain (`allBf.find` → `findLeftBattlefieldCard` → `findEmblem`) so an emblem's own trigger resolves with the emblem object as `sourceCard`.
- `DuelCore.js` CLEANUP (`PHASE.CLEANUP` block) -- `endOfTurn`-duration emblems are filtered out; `permanent`-duration emblems are untouched. Because removing an emblem is not a zone move (unlike a battlefield permanent leaving play via `zMove`, which always self-triggers `recomputeTypeEffects`), the CLEANUP sweep calls `recomputeTypeEffects` explicitly when any emblem actually expired, so a permanent whose creature-ness depended on that emblem reverts its baked `typeEff`/`isCre()` result immediately rather than staying stale until some unrelated zone move happens to refresh it.

**Effect-case conventions:** new trigger-effect cases created for an emblem's own `sourceCard` must read/write `state[controller].emblems`, never `state[controller].bf` -- an emblem is not a battlefield card and has no `iid`/`bf` membership.

**Tests:** `tests/scenarios/emblem-infrastructure.test.js` (EMB-01 through EMB-10) -- generic infra only, using synthetic emblem objects, not real card data. Card-specific coverage lives in the Titania's Song and Cyclopean Tomb test files below.

### Status
COMPLETE

---

## Titania's Song / Cyclopean Tomb — 2026-07-10

**Cards:** Titania's Song (G enchantment) -- "Each noncreature artifact loses all abilities and becomes an artifact creature with power and toughness each equal to its mana value. If this enchantment leaves the battlefield, this effect continues until end of turn." Cyclopean Tomb (colorless artifact) -- "{2}, {T}: Put a mire counter on target non-Swamp land. That land is a Swamp for as long as it has a mire counter on it. Activate only during your upkeep. When this artifact is put into a graveyard from the battlefield, at the beginning of each of your upkeeps for the rest of the game, remove all mire counters from a land that a mire counter was put onto with this artifact but that a mire counter has not been removed from with this artifact." Both use the emblem infrastructure above for their "outlives its source" clause. Adapted from Card-Forge/forge (t/titanias_song.txt, c/cyclopean_tomb.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.

**Titania's Song implementation:**
- `globalTypeEffect: { filter: 'nonCreatureArtifact', addTypes: ['Creature'], wipeAbilities: true, powerFn: 'manaValueCDA', toughnessFn: 'manaValueCDA' }`, same field/mechanism as Living Lands/Kormus Bell/Blood Moon (`effect:"globalTypeEffect"`, consumed by `layers.js` step 14 while on the battlefield, step 14a for the wipe/CDA pieces).
- `matchesGlobalTypeFilter` (layers.js) gained a `'nonCreatureArtifact'` branch, checked against `card.type` (base, never-mutated field) before the existing land-only early return -- stable even after Layer 4 has already added Creature to the same card in the same fold pass.
- `manaValueCDA` CDA evaluator added to `CDA_EVALUATORS`: `(card) => card.cmc ?? 0`.
- Its own `ON_PERMANENT_LEAVES_BF` self-scoped trigger (`titaniasSongPersist`) creates an `endOfTurn` emblem carrying the same `globalTypeEffect` object, so the effect keeps applying to every qualifying artifact via emblem infrastructure step 14b -- including artifacts that enter *after* Titania's Song already left, since the filter is evaluated fresh on every recompute rather than snapshotting which artifacts were present at the moment it left.

**Cyclopean Tomb implementation:**
- Activation reuses the existing `myUpkeepOnly` gate (`ACTIVATE_ABILITY`, the same mechanism Gate to Phyrexia / Life Chisel already use for "Activate only during your upkeep") rather than adding a new phase-restriction field -- no new engine mechanism needed.
- `cyclopeanTombMireCounter` (resolveEff): puts a `MIRE` counter on the target land (fizzles if the target isn't a land or already reads as Swamp-subtyped) and records the land's iid onto the Tomb's own `mireLandIids` list while it's still alive.
- `layers.js collectEffects` step 14c: a land with a `MIRE` counter gets `{layer:4, setSubtypes:['Swamp']}`, the same shape Evil Presence's Aura `mod.layerDef` already uses.
- **Not a "no mana ability" simplification:** unlike Evil Presence's own doc comment (which frames "enchanted land is a Swamp" as an engine simplification), Cyclopean Tomb's mired land folds into the exact same Layer 4 `setSubtypes` pipeline, so it also picks up `landTypeOverride` (`DuelCore.js` `computeCharacteristics` ~L404-409) and, with it, the intrinsic "T: Add B" mana ability via `LAND_TYPE_MANA` (`DuelCore.js` ~L829-830) -- consistent with real CR 305.6 (a land's type grants its intrinsic mana ability) and with how Evil Presence already behaves in this engine. See `docs/SYSTEMS.md` S18.9 and the code comment at the layers.js step 14c insertion.
- On leaving the battlefield to a graveyard (`ON_PERMANENT_LEAVES_BF` self-scoped, `condition:{type:'destinationIsGY'}` -- the existing condition Lich already uses for the identical "put into a graveyard from the battlefield" clause, not a new condition type), `createCyclopeanTombEmblem` snapshots `mireLandIids` onto a `permanent`-duration emblem with its own `ON_UPKEEP_START, scope:'controller'` triggered ability.
- `cyclopeanTombRemoveMire` (the emblem's own trigger effect): clears all `MIRE` counters from the next unprocessed land in `mireLandIids` per upkeep (searches both players' battlefields for the land, since Cyclopean Tomb can mire either player's land, not just its controller's own); becomes a harmless no-op once every land has been processed. The emblem itself is never removed by CLEANUP (`duration:'permanent'`).

**Tests:**
- Vitest: `tests/scenarios/titanias-song.test.js` (TS-01 through TS-10), `tests/scenarios/cyclopean-tomb.test.js` (CT-01 through CT-14).
- Playwright: `tests/e2e/titanias-song.spec.ts`, `tests/e2e/cyclopean-tomb.spec.ts` (dual viewport, `@engine`).

### Status
COMPLETE

---

## Tap Centralization Phase 1 + Relic Bind, Blight, Psychic Venom — 2026-07-10

**Infrastructure:** A single new choke point, `tapPermanent(state, who, iid)` (`DuelCore.js`, adjacent to `applyOvergrowthTap`), for every "a permanent becomes tapped" mutation (CR 701.21). No-ops if the permanent is already tapped or not found. Mutates `tapped:true`, then emits a new `ON_TAP` event (`{ cardId, controller }` payload) and immediately calls `processTriggerQueue` -- matching every other `emitEvent` call site in the file, since `emitEvent` alone only enqueues. All ~28 prior ad hoc `tapped: true` sites across `DuelCore.js` (mana abilities, targeted tap effects, multi-permanent tap effects, Regenerate, Paralyze, upkeep cost-or-punishment cards, the generic `ACTIVATE_ABILITY` tap-cost step, etc.) now route through this one function; the single remaining non-`tapPermanent` `tapped:true` site is the untap-step computation deciding whether a creature *stays* tapped, which is not a "becomes tapped" event. New `enchantedHostTapped` condition in `evaluateCondition`: restricts a Kudzu-style Aura's ON_TAP trigger to firing only when its own specific host (`enchantedArtifactIid`/`enchantedLandIid`) is the permanent that tapped. See `docs/ENGINE_CONTRACT_SPEC.md` S7.5.

**Deviation from spec worth flagging:** the three new cards' `triggeredAbilities` intentionally carry no `scope` key, unlike a literal reading of the originating prompt. This codebase's `scope: 'controller'` filter (`emitEvent`) checks `card.controller !== event.payload?.activePlayer` -- a key the `ON_TAP` payload does not carry (`{cardId, controller}` only), so `scope:'controller'` would have silently killed every one of these triggers. Living Artifact (the explicit template card for this shape) already omits `scope` entirely and relies purely on its own condition for host-specificity -- the same precedent applied here.

**Orphaned-Aura cleanup gap (found, not assumed):** there is no general SBA sweep that moves an orphaned Kudzu-style Aura (host permanent gone) to its owner's graveyard -- Kudzu and Living Artifact each already handle this reactively, once per upkeep, inside their own `upkeep` case (`kudzuUpkeep`/`livingArtifactUpkeep`). Blight/Psychic Venom/Relic Bind have no ongoing upkeep effect of their own, so two small new shared upkeep cases were added mirroring the exact same pattern: `kudzuStyleLandOrphanCheck` (Blight, Psychic Venom) and `kudzuStyleArtifactOrphanCheck` (Relic Bind) -- not a new mechanism, the same one Kudzu/Living Artifact already rely on.

**Blight** (`blight`, B enchantment Aura, `enchantLand`) -- "When enchanted land becomes tapped, destroy it." One-time trigger; `blightDestroyHost` zMoves the enchanted land to its controller's graveyard. Adapted from Card-Forge/forge (b/blight.txt), GPL-3.0.

**Psychic Venom** (`psychic_venom`, U enchantment Aura, `enchantLand`) -- "Whenever enchanted land becomes tapped, this Aura deals 2 damage to that land's controller." Repeatable; `psychicVenomDamage` routes through `hurt()`. Adapted from Card-Forge/forge (p/psychic_venom.txt), GPL-3.0.

**Relic Bind** (`relic_bind`, U enchantment Aura, `enchantArtifact`, `requiresTarget:'opponentArtifact'`) -- "Enchant artifact an opponent controls. Whenever enchanted artifact becomes tapped, choose one -- deal 1 damage to target player, or target player gains 1 life." No planeswalkers exist in this engine (scope-appropriate simplification of "or planeswalker"). Uses the existing `requiresChoice` triggered-ability infrastructure (`ability.effect.options`, resolved via `RESOLVE_CHOICE`'s default `'triggered_ability_choice'` path) for the modal, not the `modalChoice`/`resolveEff` mechanism (that path is for spells cast with a pre-selected target, e.g. Alabaster Potion, and does not apply to a triggered ability). **Simplification, found during implementation, not built around:** this engine's triggered-ability infrastructure has no "pick a mode, then pick a player target" flow (`requiresChoice` resolves a fixed options list immediately from the event payload; `requiresTarget` is a battlefield-*permanent* picker only, no modal first) -- building a parallel targeting mechanism for one card was out of scope, so "target player" follows the same 2-player convention already used by Jihad/The Rack/Black Vise (hardcoded relative-to-controller target instead of a live picker): the damage mode always targets the artifact's controller (necessarily Relic Bind's controller's opponent, since Relic Bind can only enchant an opponent's artifact), the lifegain mode always targets Relic Bind's own controller. Cast-time "an opponent controls" restriction added as a small `c.id === 'relic_bind'` gate in `CAST_SPELL`, following the same per-card-gate convention BEB/REB/Reset already use (no existing declarative "Aura host must be controlled by X" convention existed to reuse). **Known pre-existing UI gap, not introduced here:** `enchantArtifact` is not in `useDuelController.ts`'s `EXPLICIT_TARGET_EFFECTS` (protected file, out of scope) -- Living Artifact has the same gap already. Legality is still enforced at dispatch time regardless of whether a target-picker UI opens. Adapted from Card-Forge/forge (r/relic_bind.txt), GPL-3.0.

**Tests:**
- Vitest: `tests/scenarios/tap-centralization.test.js` (TAP-01 through TAP-14), `tests/scenarios/relic-bind-blight-psychic-venom.test.js` (BLIGHT-01..04, PV-01..04, RB-01..06, BOTH-01..02).
- Playwright: `tests/e2e/tap-triggered-auras.spec.ts` (dual viewport, `@engine`).

**Phase 2 (built, see below):** tracking for "an ability was activated without {T} in its cost," needed by Artifact Possession, Haunting Wind, and Powerleech.

### Status
COMPLETE

---

## Tap Centralization Phase 2 + Artifact Possession, Haunting Wind, Powerleech — 2026-07-10

**Infrastructure:** A new event, `ON_ABILITY_ACTIVATED_NO_TAP` (`{ cardId, controller }` payload, same shape as `ON_TAP`), emitted from two sites in `case "ACTIVATE_ABILITY"` (`DuelCore.js`): the `addMana` branch and the generic "1. Tap cost" step, both in their existing `else` arm of the `act.cost.includes("T")` check. Each emission pairs `emitEvent` with an immediate `processTriggerQueue`, matching `ON_TAP`'s convention. Deliberately NOT emitted from the `activatedAbilities`-array path (Mishra's Factory's `animateLand`, Desert's `desertPing`, Wormwood Treefolk's `grantWalkSelfDamage2`) -- none of those three cards are artifacts, so no card in this batch needs that coverage; a future card would need to add emission there explicitly. Two new `evaluateCondition` types: `affectedPermanentIsArtifact` (Haunting Wind) and `affectedPermanentIsOpponentArtifact` (Powerleech), both looking up the affected permanent live on the battlefield via `payload.controller`/`payload.cardId` rather than tracking a host reference, since these two cards are plain Enchantments (not Auras). Artifact Possession reuses Phase 1's `enchantedHostTapped` condition unchanged for its `ON_ABILITY_ACTIVATED_NO_TAP` trigger -- the payload shape is identical to `ON_TAP`'s. See `docs/ENGINE_CONTRACT_SPEC.md` S7.6.

**Pre-existing quirk noted, not fixed:** the `addMana` branch (emission site 1) hardcodes its effect to player `'p'` regardless of the actual activator (`who`) -- a pre-existing convention unrelated to this task (every real UI-driven activation is `'p'` by construction, since a human can only activate their own permanents). `ON_ABILITY_ACTIVATED_NO_TAP`'s emission there follows the same hardcoded-`'p'` convention rather than "fixing" it. The generic "1. Tap cost" step (site 2) is who-aware and unaffected.

**Artifact Possession** (`artifact_possession`, B enchantment Aura, `enchantArtifact`) -- "Enchant artifact. Whenever enchanted artifact becomes tapped or a player activates an ability of enchanted artifact without {T} in its activation cost, this Aura deals 2 damage to that artifact's controller." Two `triggeredAbilities` entries (`ON_TAP` and `ON_ABILITY_ACTIVATED_NO_TAP`), both gated by `enchantedHostTapped` and both resolving through the shared `artifactPossessionDamage` effect (routes through `hurt()`). Unlike Relic Bind, `enchantArtifact` here has no controller restriction (plain "Enchant artifact," any controller), so no `CAST_SPELL` targeting gate was needed. Carries `upkeep:"kudzuStyleArtifactOrphanCheck"` (reused from Phase 1/Relic Bind, same Kudzu-style host-tracking shape). Adapted from Card-Forge/forge (a/artifact_possession.txt), GPL-3.0.

**Haunting Wind** (`haunting_wind`, B plain Enchantment, no `effect`) -- "Whenever an artifact becomes tapped or a player activates an artifact's ability without {T} in its activation cost, this enchantment deals 1 damage to that artifact's controller." Not host-scoped (no Aura, no host to track) -- both `triggeredAbilities` entries gate on the new `affectedPermanentIsArtifact` condition and resolve through `hauntingWindDamage`. Fires for ANY artifact regardless of controller, including one controlled by Haunting Wind's own controller (unrestricted oracle wording, not opponent-only). Adapted from Card-Forge/forge (h/haunting_wind.txt), GPL-3.0.

**Powerleech** (`powerleech`, G plain Enchantment, no `effect`) -- "Whenever an artifact an opponent controls becomes tapped or an opponent activates an artifact's ability without {T} in its activation cost, you gain 1 life." Both `triggeredAbilities` entries gate on the new `affectedPermanentIsOpponentArtifact` condition (opponent-only, unlike Haunting Wind) and resolve through `powerleechLifeGain` (routes through `hurt()` with a negative amount, the same lifegain-via-`hurt()` convention Relic Bind's lifegain mode already established). Adapted from Card-Forge/forge (p/powerleech.txt), GPL-3.0.

**None of these six new `triggeredAbilities` entries carry a `scope` key**, following the Phase 1 convention (`scope:'controller'` checks `event.payload.activePlayer`, a key neither `ON_TAP` nor `ON_ABILITY_ACTIVATED_NO_TAP` carries) -- filtering happens entirely through `condition`.

**Tests:**
- Vitest: `tests/scenarios/artifact-possession-haunting-wind-powerleech.test.js` (AP-01..04, HW-01..04, PL-01..04, BOTH-01..08).
- Playwright: `tests/e2e/no-tap-activation-auras.spec.ts` (dual viewport, `@engine`).

**Tap centralization is now complete** -- Phase 1 (`ON_TAP`) and Phase 2 (`ON_ABILITY_ACTIVATED_NO_TAP`) have both shipped; no further phases remain open.

### Status
COMPLETE

---

## Discard Centralization Phase 1 — 2026-07-11

**Infrastructure:** A single new choke point, `discardCard(state, who, iid, opts)` (`DuelCore.js`, adjacent to `tapPermanent`), for every "a card moves from a player's hand to their graveyard as a discard" mutation. Mirrors the shipped `tapPermanent`/`ON_TAP` pattern directly: a `DISCARD_REPLACEMENTS` registry pass (keyed by permanent card id, `{matches, apply}` entry shape, Forge's CR 614.5 intercept-before-mutate model) runs first; if no entry intercepts, the mutation happens (filter hand by iid, append to gy), then a new `ON_DISCARD` event (`{ who, iid, cardId, cardName, cause, sourceName }` payload) is emitted and immediately followed by `processTriggerQueue`, matching every other `emitEvent` call site in the file. `opts.cause` is required (`'effect' | 'cost' | 'gameRule'`) and throws if missing/invalid -- a fail-fast programmer error, not a runtime no-op (the not-found-in-hand case IS a runtime no-op, matching `tapPermanent`'s not-found philosophy: `console.error` + return state unchanged). `discardCard` adds no dlog of its own; all 14 prior ad hoc hand-to-gy sites keep their existing site-specific dlog calls unchanged. `DISCARD_REPLACEMENTS` ships EMPTY this phase -- no production consumers; Library of Leng (Phase 2) will be the first. See `docs/ENGINE_CONTRACT_SPEC.md` S7.7.

**All 14 prior ad hoc hand-to-gy mutation sites in `DuelCore.js` now route through `discardCard`:** Bazaar of Baghdad's draw-followup (`bazaarDiscard3`, loops 3x), Jalum Tome's draw-then-discard followup (`discardLastDrawn`), Sindbad's reveal-and-discard-if-nonland followup (`revealDiscardIfNonland`), `discardX` (Mind Twist, loops X times), `discardOne` (Rag Man, Disrupting Scepter), `wheelOfFortune` (both players' full hands, looped per-card before the redraw), `balance`'s hand-equalization while-loop, `discardAllNonland` (Amnesia, decomposed from a single bulk-array mutation into a per-card loop preserving order and the existing summary dlog line), `contractFromBelow`'s full-hand discard, Mishra's War Machine upkeep (both the AI auto-discard branch and the human `pendingUpkeepChoice` DISCARD branch), Mind Bomb's `mindBombDiscard` number-choice handler (decomposed from a bulk-array mutation into a per-card loop, same summary-dlog-preserved shape as Amnesia), the CLEANUP hand-size while-loop (`cause:'gameRule'`, the only non-`'effect'` site besides the cost site below), and `discardLastDrawn` as an activation-cost payment step (Jandor's Ring, `cause:'cost'`). Two `case "timetwister"` sites and `cardHandlers.js`'s Timetwister rebuild were confirmed out of scope (shuffle, not discard) and left untouched, as was the London mulligan handler (cards go to library, not gy).

**No card behavior changes this phase.** Every migrated site was verified byte-identical: same zone results, same dlog text, same resolution order. `AI.js`/`MCTS.js` confirmed to contain zero hand-to-gy mutations (read-only per architecture, nothing to migrate there).

**Regression note:** `discardCard` now runs `processTriggerQueue` inside the CLEANUP handler's hand-size while-loop (previously a bare mutation with no event pipeline involved) -- every duel's end-of-turn path now includes an `emitEvent`/`processTriggerQueue` pair per discarded card. No shipped card listens to `ON_DISCARD` in this phase, so production emission is inert; cleanup's turnState resets, EOT buff expiry, and emblem expiry are unaffected and unreordered relative to the discard step.

**Tests:**
- Vitest: `tests/scenarios/discard-centralization.test.js` (DISC-01 through DISC-24).
- Playwright: `tests/e2e/discard-centralization.spec.ts` (dual viewport, `@engine`).

**Phase 2 (not built here):** Library of Leng as the first `DISCARD_REPLACEMENTS` consumer. **Phase 3 (not built here):** additional-cost cast-flow rollback.

### Status
COMPLETE

---

## Library of Leng Phase 2 — 2026-07-11

**Card:** "You have no maximum hand size. If an effect causes you to discard a card, discard it, but you may put it on top of your library instead of into your graveyard." (`library_of_leng`, unstubbed -- `effect:"STUB"` removed with no replacement `effect` key, following the pure-static-permanent convention already used by `winter_orb`: the card has no `resolveEff` case at all, both halves are consumed by id lookup instead.)

**No maximum hand size:** the CLEANUP hand-size while-loop in `DuelCore.js` now compares against `effectiveMax = ns[ac].bf.some(c => c.id === 'library_of_leng') ? Infinity : ns.ruleset.maxHandSize` (checked against only the active player's own battlefield, since a player only discards to hand size at their own cleanup) instead of `ns.ruleset.maxHandSize` directly. The single remaining `maxHandSize` gameplay consumer.

**First `DISCARD_REPLACEMENTS` consumer:** `DISCARD_REPLACEMENTS['library_of_leng']` matches any `cause:'effect'` discard from its controller's hand (the registry scan is already scoped to the discarding player's own battlefield by `discardCard`). Its `apply` performs the exact same hand-to-gy mutation and `ON_DISCARD` emission as `discardCard`'s own non-replaced path -- factored into a shared internal `performDiscardMutation(state, who, card, payload)` helper so the two paths can't drift -- then offers a `pendingChoice` (`kind:'discardToLibraryChoice'`) to lift the card from the graveyard to the top of the library. This is a documented graveyard-first/retroactive-lift simplification (Assumption A), not a suspended discard: suspending mid-effect would strand cards in a ghost state for effects like Wheel of Fortune that discard a whole hand in one loop before drawing 7. See `docs/ENGINE_CONTRACT_SPEC.md` S7.7.1 for the full contract (choice shape, `queuedIids` multi-card chaining, and the `console.error`-and-degrade collision path for the unreachable-today case of a second choice needing the slot).

**RESOLVE_CHOICE branch:** `choice.kind === 'discardToLibraryChoice'` sits among the direct (non-triggered-ability) kinds. `'library'` removes the card from gy and prepends it to `lib` (index 0 = top, confirmed against `drawD`'s `const [top, ...rest] = ns[who].lib` convention). `'graveyard'` is a no-op zone-wise. A missing card (moved out of gy by something else mid-chain) fizzles with a dlog line rather than throwing, and the chain still advances.

**AI policy:** `chooseDiscardToLibrary(choice, state)` in `AI.js`, same pure-function shape and file placement as `chooseBandingDamageOrder` -- looks up `choice.cardIid` in the AI's own graveyard, returns `'library'` for a nonland with cmc at most the AI's own land count, `'graveyard'` otherwise. Dispatched from `useDuelController.ts`'s existing `pendingChoice.controller === 'o'` branch, placed immediately after the banding-order dispatch and before the `pay_gggg`-specific logic and its blind `options[0]` fallback -- placing it after that fallback would have silently made the AI always choose graveyard.

**Stub count: 9 -> 8.**

**Tests:**
- Vitest: `tests/scenarios/library-of-leng.test.js` (LENG-01 through LENG-16).
- Playwright: `tests/e2e/library-of-leng.spec.ts` (dual viewport, `@engine`).

**Regression note:** the cleanup while-loop's condition changed for every duel (an `effectiveMax` computation replaces the direct `ns.ruleset.maxHandSize` comparison); LENG-03/LENG-04 guard that non-Leng cleanup discard is unaffected.

### Status
COMPLETE

---

## Additional Costs Infrastructure + Sacrifice — 2026-07-11

**Card:** "As an additional cost to cast this spell, sacrifice a creature. Add an amount of {B} equal to the sacrificed creature's mana value." (`sacrifice`, unstubbed -- `effect:"STUB"` replaced with `effect:"addManaFromSacrificedValue"` and a new `additionalCost:{type:"sacrificeCreature"}` field.)

**Infrastructure:** A new `additionalCost` cast-flow mode (`CastFlowMode` in `useDuelController.ts`), inserted into the sequence `xSelect -> targeting -> additionalCost -> mana -> dispatch`. A card carrying `additionalCost` can never take the existing "no target, already affordable -> instant cast" shortcut. `castFlow.additionalCostSelection` tracks the chosen creature's iid (client-side state, single selection, auto-advancing like `confirmCastTargets`). Zero-creature legality is gated at cast initiation (`beginCastFlow`: cast never opens) and re-checked at the `CAST_SPELL` reducer (defense in depth). Payment is atomic: `CAST_SPELL` moves the sacrificed creature `bf -> gy` via `zMove` in the same transaction as mana payment and the hand-to-stack move, before the stack item is pushed, and attaches `additionalCostPaid: { type, card }` (the full pre-sacrifice card) to that stack item. `additionalCostSnapshot` / `UNDO_ADDITIONAL_COST` mirror `manaTapSnapshot` / `UNDO_MANA_TAPS` structurally for `cancelCastFlow` rollback symmetry, though in practice the snapshot is created and cleared atomically within `CAST_SPELL` itself (sacrifice-target selection never touches engine state until the cast commits), so the real-flow rollback path is a defensive no-op today -- see `docs/ENGINE_CONTRACT_SPEC.md` S7.8 for the full contract, including the explicit callout that only `additionalCost.type === 'sacrificeCreature'` is implemented; any future `additionalCost` type needs its own deliberate gate.

**Resolution:** new `resolveEff` case `addManaFromSacrificedValue` adds `{B}` x `item.additionalCostPaid.card.cmc` to the caster's mana pool (mirrors Priest of Yawgmoth's existing `addBBySacrificedCmc` activated-ability case, a different, untouched mechanism). Floating mana added this way is subject to the engine's existing "mana burns at every phase boundary" rule if left unspent.

**UI:** both `DuelScreen.tsx` and `DuelScreenMobile.tsx` route battlefield clicks to a new `selectAdditionalCost(iid)` callback during `castFlow.mode === 'additionalCost'`, restricted to the caster's own creatures (tap state and summoning sickness don't matter for a sacrifice cost). Both `Banner.tsx` components (desktop and mobile) reuse the existing `'targeting'`-mode cast-prompt block for `'additionalCost'` (just a different label, no Confirm/Skip buttons render since selection auto-advances) rather than a new modal.

**Stub count: 8 -> 7.**

**Tests:**
- Vitest: `tests/scenarios/additional-cost-sacrifice.test.js` (SAC-01 through SAC-22).
- Playwright: `tests/e2e/additional-cost-sacrifice.spec.ts` (dual viewport, `@engine`).

**Regression note:** this changes the `CAST_SPELL` reducer case and the cast-initiation callback (`beginCastFlow`), both extremely high-traffic (every spell cast runs through them). SAC-19/SAC-20 guard that a targetless-and-affordable card with no `additionalCost` still instant-casts, and a targeted card with no `additionalCost` still flows `targeting -> mana` unchanged -- the new gate checks `additionalCost?.type === 'sacrificeCreature'` exactly, so it cannot fire for any other card.

**Explicitly out of scope this phase:** discard-as-cost (the `additionalCost` shape anticipates a future `{type:'discard', count:n}` variant, but no shipped card needs it, so it is not built or stubbed); the pre-existing `sacCre`/`sacArt` activated-ability cost simplification (a different mechanism, untouched).

### Status
COMPLETE

---

## Stub Batch: Reverse Damage, Conversion, Stasis — 2026-07-12

Three small, data-driven reuses of existing infrastructure, batched together only
because none of the three share any code with each other.

**Reverse Damage** ("The next time a source of your choice would deal damage to
you this turn, prevent that damage. You gain life equal to the damage prevented
this way.") -- mirrors Eye for an Eye's shape exactly
(`effect:"chooseDamageShieldSource"`, no `damageShieldColors`/`damageShieldTypes`)
except `damageShieldMode:"prevent"` plus a new `gainLifeOnPrevent:true` card flag.
The flag is threaded through both `chooseDamageShieldSource` branches (AI
auto-choose and the human `pendingDamageShieldChoice`) and into the
`turnState.damageShields` entry via `RESOLVE_DAMAGE_SHIELD_CHOICE`, using a
conditional spread (`...(card.gainLifeOnPrevent ? {gainLifeOnPrevent:true} : {})`)
rather than an unconditional `!!` so pre-existing shield entries (Circle of
Protection, Eye for an Eye, Greater Realm of Preservation) keep their exact
current shape -- an unconditional field would have broken `toEqual` assertions
in `damage-shields.test.js`/`eye-for-an-eye.test.js`/`circle-of-protection.test.js`.
`hurt()`'s `prevent` branch now gains life (`hurt(ns, who, -prevented, ...,
null)`, same recursion guard as the existing `redirect` branch) only when
`shield.gainLifeOnPrevent` is set.

**Conversion** ("At the beginning of your upkeep, sacrifice this enchantment
unless you pay {W}{W}. All Mountains are Plains.") -- reuses the
`globalTypeEffect`/`recomputeTypeEffects`/`layers.js` continuous-effect pipeline
that Blood Moon/Living Lands/Kormus Bell/Evil Presence already use, needing only
one new line in `layers.js`'s `matchesGlobalTypeFilter`: a `filter==='Mountain'`
branch (`sub.includes('Mountain')`), sibling to the existing `Forest`/`Swamp`
branches. Card entry: `globalTypeEffect:{filter:"Mountain",setSubtypes:["Plains"]}`,
mirroring Blood Moon's actual shape (which does carry `effect:"globalTypeEffect"`
-- a resolve-time case that only logs and performs no state mutation of its own;
the pre-flight plan for this batch had described Blood Moon as having no
`effect` field, which turned out to be inaccurate, so Conversion's entry
includes the field to genuinely mirror Blood Moon rather than the plan's
description of it). Mana production for the resulting Plains reuses
`LAND_TYPE_MANA`/`landTypeOverride` unchanged (already generic, no new engine
code). New upkeep case `sacrificeUnless_WW`, sibling to `sacrificeUnless_U`
(Phantasmal Forces/Stasis), checking `(mp.W||0)>=2` / decrementing `mp.W-=2`.

**Stasis** ("Players skip their untap steps. At the beginning of your upkeep,
sacrifice this enchantment unless you pay {U}.") -- reuses `sacrificeUnless_U`
unchanged for its upkeep half (identical shape to Phantasmal Forces, confirmed
before implementation). The untap-skip half is a new `stasisOut` gate
(`allBF_s.some(x => x.id === "stasis")`), sibling to the existing
`winterOrbOut`/`dampingFieldOut`/`magneticMountainOut` gates, that wraps the
*entire* per-active-player untap-step block (the `bf.map` that untaps, clears
`summoningSick`, and clears `damage` in one pass, plus the `optionalUntapTargets`/
`queueUpkeepChoice` follow-up) in a no-op branch that just logs `"Stasis: <active>
skips their untap step."`. This conflates all three untap-step effects into a
single skip, which is the existing untap-step model's already-documented
simplification (one combined `bf.map`, not three separate CR-accurate steps),
not a new one introduced here.

**Existing-behavior note (not a bug introduced by this batch):** `ADVANCE_PHASE`
calls `burnMana` (unconditional per-phase-boundary mana reset) *before* the
`PHASE.UPKEEP` switch that reads `c.upkeep`, for every phase transition. This
means any `sacrificeUnless_*`-style case -- including the pre-existing
`sacrificeUnless_U` (Phantasmal Forces) and Force of Nature's direct-check AI
branch (see `phase6.test.js` FN-02) -- always sees a freshly zeroed mana pool at
check time, so a pre-loaded, cost-matching pool never actually prevents the
sacrifice through a plain `ADVANCE_PHASE` dispatch. Conversion/Stasis inherit
this exactly (CONV-04/STAS-04 test and document it), matching Phantasmal
Forces' existing behavior rather than diverging from it.

**Stub counts:** the originally-tracked stub count (8 at the start of the
sprint, reduced to 7 by the prior Additional Costs + Sacrifice batch) is
**unaffected by this batch** -- still 7. Separately, a not-yet-triaged bucket of
7 lowercase-`effect:"stub"` cards existed going into this batch (Reverse Damage,
Conversion, Stasis, Animate Artifact, Gloom, Jade Monolith, Tawnos's Coffin);
this batch closes out the first three, leaving **4**: Animate Artifact, Gloom,
Jade Monolith, Tawnos's Coffin.

**Regression guards:** RD-05/RD-06 (Eye for an Eye's redirect shield and an
unflagged Circle of Protection prevent shield both still behave exactly as
before -- no stray life gain). CONV-05 (Blood Moon's `nonBasicLand` filter and
Conversion's new `Mountain` filter coexist without interference -- each only
matches a permanent's *base* subtype, per `matchesGlobalTypeFilter`'s existing
no-dependency-chasing design, so neither effect leaks into the other's target).
STAS-05 (Winter Orb/Damping Field/Magnetic Mountain gates are unaffected when
Stasis is absent).

**Tests:** Vitest `tests/scenarios/stub-batch-rd-conv-stasis.test.js` (18: RD-01
through RD-06, CONV-01 through CONV-06, STAS-01 through STAS-06 including the
CONV-04/STAS-04 mana-threshold cases described above). Playwright
`tests/e2e/stub-batch-rd-conv-stasis.spec.ts` (6: one scenario per card, dual
viewport, `@engine`).

### Status
COMPLETE

---

## Creature Damage Centralization + Jade Monolith, Personal Incarnation — 2026-07-12

**Infrastructure:** A single new choke point, `hurtCreature(state, targetIid, amt, src, meta)` (`DuelCore.js`, adjacent to `dmgWithShield`), for the raw `damage: c.damage + N` mutation pattern that used to appear at 24 sites across `resolveEff` and one `ACTIVATE_ABILITY` case (desertPing). Internally calls the new `consumeCreatureDamageShields(state, targetIid, amt, srcMeta)` first (checked against a new `turnState.creatureDamageShields` map, keyed by creature iid, mirroring `hurt()`'s player-level `turnState.damageShields` directly), applies any remaining amount as a raw mutation, then runs `checkDeath` once. All 9 pre-existing `dmgWithShield()` call sites (5 non-combat + 4 combat: regular/first-strike x attacker/blocker) gained one inserted `consumeCreatureDamageShields` call immediately before the existing call, feeding the reduced `remainingAmt` into `dmgWithShield` instead of the raw amount -- `dmgWithShield()` itself, and all combat blocking/first-strike/damage-assignment logic, is completely untouched. One site was deliberately NOT migrated: the player-to-creature damage redirect inside `hurt()`'s `getDamageRedirectTarget` branch (an existing, unrelated mechanic). See `docs/ENGINE_CONTRACT_SPEC.md` S7.9.

**Jade Monolith** (`jade_monolith`, colorless Artifact, `{1}: The next time a source of your choice would deal damage to target creature this turn, that source deals that damage to you instead.`) -- new `chooseDamageShieldSourceForTarget` case, sharing pool-building and AI-vs-human branching with the existing `chooseDamageShieldSource` (Circle of Protection / Eye for an Eye / Greater Realm of Preservation) via an extracted `resolveDamageShieldChoice(ns, card, caster, tgtC)` helper. Produces an exact-source `mode:'redirect'` entry in `turnState.creatureDamageShields[tgtC.iid]` (always redirects to Jade Monolith's controller, regardless of which source is chosen). New click-routing guard, `isCreatureOnlyTarget`/`CREATURE_ONLY_TARGET_EFFECTS` (`useDuelController.ts`, mirrors `isPlayerOnlyTarget`), rejects non-creature battlefield clicks during this ability's targeting step in both `DuelScreen.tsx` and `DuelScreenMobile.tsx` -- the `!isCre(tgtC)` check inside the resolver case is defense-in-depth only. **Deviation worth flagging:** since Jade Monolith is an *activated ability* on a permanent (not a cast spell), the effect also had to be registered in `ACTIVATE_TARGET_EFFECTS` (the set that actually gates whether the ability's targeting UI opens) in addition to `EXPLICIT_TARGET_EFFECTS`; `isCreatureOnlyTarget` checks both `card.effect` and `card.activated.effect` for the same reason (every prior `PLAYER_ONLY_TARGET_EFFECTS`/`CREATURE_ONLY_TARGET_EFFECTS` member was a cast-time spell, where those are the same field). Both screens' `castingCard` lookup during targeting was also fixed to be `castFlow.kind`-aware (hand for spells, battlefield for abilities) -- the existing lookup was hand-only, a latent gap never exercised because no prior `PLAYER_ONLY_TARGET_EFFECTS` member was ever an activated-ability effect.

**Personal Incarnation** (`personal_incarnation`, 6/6 W Creature — Avatar Incarnation, `{0}: The next 1 damage that would be dealt to this creature this turn is dealt to its owner instead. ... When this creature dies, its owner loses half their life, rounded up.`) -- new `addCreatureDamageShieldSelf` case (self-only, no target); each activation pushes one `mode:'redirectPoint'` entry onto `turnState.creatureDamageShields[card.iid]`. Freely repeatable in the same window (no per-activation limiter exists in this engine). The death-trigger clause reuses the pre-existing `loseHalfLifeRoundedUp` effect handler (already present in `DuelCore.js`, previously unwired) via a `triggeredAbilities` entry -- no engine change needed for that half.

**Stub count: 7 -> 5.**

**Tests:**
- Vitest: `tests/scenarios/creature-damage-centralization.test.js` (35: CDMG-01 through CDMG-12 infrastructure, CDMG-P01 through CDMG-P08 migration parity, CDMG-S01 through CDMG-S09 dmgWithShield insertion sites, CARD-01 through CARD-06 Jade Monolith/Personal Incarnation).
- Playwright: `tests/e2e/creature-damage-centralization.spec.ts` (6: Jade Monolith, Personal Incarnation, plain-combat regression, dual viewport, `@engine`).

### Status
COMPLETE

---

## Land Destruction Centralization + Pyramids — 2026-07-12

**Infrastructure:** A single new choke point, `destroyLand(state, targetIid, src, meta)` (`DuelCore.js`, adjacent to `hurtCreature`), for the `zMove(..., "gy")` land-destroy pattern that used to appear at 9 sites across 8 mechanics. Checks a new `turnState.landDestructionShields` map (keyed by land iid, mirroring `creatureDamageShields`'s shape) first; if a shield entry exists, consumes the first one (FIFO) and the land survives with no `zMove`. Otherwise performs the `zMove` and logs either the caller-supplied `meta.message`, a default `"<src> destroys <land>."`, or nothing (for the four mass-destroy loops, which already log a single batch message). All 9 raw sites migrated: `destroyTargetLand` (also gained an `INDESTRUCTIBLE` check it did not previously have -- a rules-accuracy fix confirmed with the project owner), `destroyAllLands`/`destroyIslands`/`destroyPlains`/`destroyForests` (loop bodies), `kudzuUpkeep` (only the enchanted-land zMove; Kudzu's own two "falls off" zMoves are unmigrated), Erosion (AI branch + human `erosionUpkeep` choice-resolve), and `blightDestroyHost`. Four sacrifice sites (Balance, Elder Spawn, Leviathan x2) remain deliberately unmigrated raw `zMove` calls -- sacrifice and destruction are different actions in Magic's rules, and Pyramids' text says "destroyed." See `docs/ENGINE_CONTRACT_SPEC.md` S7.10.

**Click-routing infrastructure:** A new `getEffectiveAbilityEffect(card, abilityId)` helper (`useDuelController.ts`) resolves a card's effective targeting effect across all three shapes this codebase uses (spell `card.effect`, single `card.activated.effect`, and Pyramids' new `card.activatedAbilities[]` array shape keyed by `abilityId`). `isPlayerOnlyTarget`/`isCreatureOnlyTarget` were refactored to use it (regression-tested against Jade Monolith, no behavior change). A new `LAND_ONLY_TARGET_EFFECTS`/`isLandOnlyTarget` pair mirrors `CREATURE_ONLY_TARGET_EFFECTS` exactly. Both screens gained a third click-routing guard line alongside the existing two.

**Infrastructure gaps closed (load-bearing for Pyramids, not caused by it):** the `ACTIVATE_ABILITY` reducer's array-shaped-ability branch previously hardcoded exactly four effects and silently no-op'd for anything else -- gained a generic branch dispatching through `resolveEff`. Array-shaped ability costs (`{generic:N}` objects) were being read as raw mana-cost strings at three sites (two in `useDuelController.ts`'s cast-flow mana checks, one in each screen's `castPrompt.costNeeded` display, the last of which crashed the whole React tree via `<Cost>`'s `cost.replace`) -- fixed with an exported `normalizeAbilityCost` helper. Mobile had no multi-ability "choose one" picker at all (`AbilityMenuPopover` existed only in `DuelScreen.tsx`, so `activatedAbilities`-array cards, including the pre-existing Mishra's Factory, silently no-op'd on mobile's Activate button) -- extracted to a shared `src/ui/duel/AbilityMenuPopover.tsx` and wired into `DuelScreenMobile.tsx`. Mobile's dedicated land tap-for-mana click handler (`handleLandTap`, used by `LandPip`) bypassed `castFlow` targeting entirely -- fixed to check targeting mode first, since Pyramids mode 2 is the first ability requiring a land click as a target on mobile.

**Pyramids** (`pyramids`, colorless Artifact, `{2}: Choose one -- Destroy target Aura attached to a land. / The next time target land would be destroyed this turn, remove all damage marked on it instead.`) -- `activatedAbilities: [{id:"pyramids_destroy_aura", cost:{generic:2}, effect:"destroyLandAura"}, {id:"pyramids_prevent_destruction", cost:{generic:2}, effect:"preventLandDestructionOnce"}]`. Mode 1 reuses Savaen Elves' `destroyLandAura` effect completely unchanged (no new engine code, no change to its own pre-existing targeting gap). Mode 2's new `preventLandDestructionOnce` case fizzles on a non-land target (defense-in-depth) and otherwise pushes a shield entry onto `turnState.landDestructionShields[tgtC.iid]`.

**Stub count: 6 -> 5.**

**Tests:**
- Vitest: `tests/scenarios/land-destruction-pyramids.test.js` (25: LAND-01 through LAND-09 infrastructure, LAND-P01 through LAND-P09 migration parity, LAND-R01 through LAND-R04 sacrifice-boundary regression, PYR-01 through PYR-03 Pyramids).
- Playwright: `tests/e2e/land-destruction-pyramids.spec.ts` (4: mode 2 shield, mode 2 targeting restriction, dual viewport, `@engine`).

### Status
COMPLETE

---

## Protection-from-Artifact Extension + Artifact Ward — 2026-07-12

**Infrastructure:** A single new shared helper, `isProtectedFromSource(target, sourceCard, state)` (`DuelCore.js`, adjacent to `consumeCreatureDamageShields`), extends the pre-existing color-only "protection from quality" system with an "artifact" type-based quality and reads through `computeCharacteristics` so Aura-granted protection (the Ward cycle, Artifact Ward) is respected everywhere, not just at sites already using `computeCharacteristics`. The 4 pre-existing color-only combat sites (`canBlockDuel`, the two `resolveCombat` damage-prevention checks, `DECLARE_BLOCKER`'s explicit check) each kept their own independent `PROT_MAP`/`PROT_CMAP`/`PROT_COLOR_MAP` constant and gained one additional inline `artifact`-matching branch instead of being consolidated -- a deliberate scope boundary. The two `resolveCombat` sites and `DECLARE_BLOCKER`'s explicit check previously read protection from a raw `card.protection` field, which never carries an Aura's `mod.protection`; their artifact leg (and, for `DECLARE_BLOCKER`, the whole check) now reads through `computeCharacteristics` so an Aura attached mid-combat (after blocks are declared, before damage) is caught by this backstop, not just by `canBlockDuel`'s declare-time gate. See `docs/ENGINE_CONTRACT_SPEC.md` S7.11 for the full DEBT (Damage/Enchant-equip/Block/Target) enforcement matrix.

**Non-combat damage (new D leg):** `consumeCreatureDamageShields` gained a protection check at the very top, before the existing exact-source/point-redirect shield passes -- resolves the source card via `srcMeta.sourceIid` across both battlefields and the stack, and if protected, prevents the entire amount without consuming any one-shot `creatureDamageShields` entries (protection is static, not a consumable resource). Because this lives in the shared choke point, all 9 `dmgWithShield()` call sites and every `hurtCreature` caller inherit it automatically.

**Targeting legality (new T leg):** `CAST_SPELL` and the plain single-ability `ACTIVATE_ABILITY` path each gained a preflight rejection if the chosen target has protection from the casting/activating source -- no stack item, no mana spent. The Pyramids-specific array-ability branch is deliberately untouched. A matching click-time guard was added to both `DuelScreen.tsx` and `DuelScreenMobile.tsx` (3 call sites total, alongside the existing `isPlayerOnlyTarget`/`isCreatureOnlyTarget`/`isLandOnlyTarget` guards), importing `isProtectedFromSource` directly from `DuelCore.js` rather than duplicating its match logic client-side.

**Artifact Ward** (`artifact_ward`, W Enchantment — Aura, `Enchant creature. Enchanted creature can't be blocked by artifact creatures. Prevent all damage that would be dealt to enchanted creature by artifact sources. Enchanted creature can't be the target of abilities from artifact sources.`) -- `effect:"enchantCreature", mod:{protection:["artifact"]}`, total reuse of the existing Ward-cycle (Black/Blue/Green Ward) card-data template with `"artifact"` in place of a color code. All three clauses (block, damage, target) are covered generically by the infrastructure above; the card-data entry itself needed no card-specific logic. The "E" clause (protection from being enchanted/equipped) is explicitly NOT implemented -- out of scope, not needed by this card's text.

**Stub count: 5 -> 4.**

**Tests:**
- Vitest: `tests/scenarios/protection-artifact-ward.test.js` (32: PROT-01 through PROT-08 combat extension, PROT-09 through PROT-14 non-combat damage, PROT-15 through PROT-24 targeting legality, PROT-25 through PROT-28 card-level/click-guard, PROT-29 through PROT-32 additional mixed-format/direct-helper coverage).
- Playwright: `tests/e2e/protection-artifact-ward.spec.ts` (4: blocking + non-combat damage, targeting click guard, dual viewport, `@engine`).

### Status
COMPLETE

---

## Gloom — 2026-07-13

**Infrastructure:** A single new shared helper, `applyCostTax(costStr, targetCard, state, requireEnchantment = false)` (`DuelCore.js`, adjacent to `parseMana`/`canPay`/`payMana`), appends a plain digit-string tax (`'3'`) to the end of a raw cost string when a Gloom is on the battlefield and `targetCard.color === 'W'` (and, when `requireEnchantment` is true, `isEnch(targetCard)` also holds). No change to `parseMana`, `canPay`, or `payMana` themselves was needed: `parseMana` accumulates every digit-run found anywhere in the cost string into `generic`, and the `ACTIVATE_ABILITY` cost-stripping chain is character-level regex replacement rather than segment splitting, so an appended digit run always lands safely in the final generic bucket regardless of the cost string's existing shape. See `docs/ENGINE_CONTRACT_SPEC.md` S15 for the full mechanism writeup and the call-site table.

**Clause 1 (white spells cost {3} more):** `CAST_SPELL` (`DuelCore.js`) computes the taxed cost once and reuses it for both its `canPay` check and its `payMana` call. Client-side, all 3 spell-cast `canPay` checks and the `getMaxAffordableX` X-affordability precheck (`useDuelController.ts`) now read the taxed cost.

**Clause 2 (activated abilities of white enchantments cost {3} more):** the single-ability `ACTIVATE_ABILITY` path (`DuelCore.js`) applies the tax to `act.cost` before the existing token-stripping chain runs, so the taxed string flows into stripping unchanged. Client-side, both activated-ability `canPay` checks (`useDuelController.ts`) now read the taxed cost via `normalizeAbilityCost` + `applyCostTax`. The Pyramids array-ability cost-check site is explicitly untouched -- Pyramids is not a white enchantment, and no card currently needs the tax applied through that shape.

**Client shortfall display:** both `getManaShortfall` call sites (`DuelScreen.tsx`, `DuelScreenMobile.tsx`) now compute their local `cost` variable through `applyCostTax` before feeding it to `costNeeded`/`shortfall`, so the cast prompt's "NEED" indicator reflects the taxed amount during the mana-wait step. `HandCard.tsx`/`FieldCard.tsx` are untouched -- the card's own printed cost display never changes, matching paper Magic.

**Card data:** `{id:"gloom", ..., }` (no `effect` key -- same shape as Winter Orb: a static, non-triggered, board-wide passive with no resolve-time action, read ad hoc via `x.id === 'gloom'` battlefield scans). Removed the `effect:"stub"` sentinel.

**Stub count: 3 -> 2** (untriaged bucket: Animate Artifact, Tawnos's Coffin remain).

**Tests:**
- Vitest: `tests/scenarios/gloom.test.js` (22: GLOOM-01 through GLOOM-06 `applyCostTax` unit tests, GLOOM-07 through GLOOM-12 spell-casting integration, GLOOM-13 through GLOOM-18 activated-ability integration, GLOOM-19 through GLOOM-21 client-side shortfall/X-affordability, GLOOM-22 stub-count meta test).
- Playwright: `tests/e2e/gloom.spec.ts` (4: spell tax + activated-ability tax shortfall-then-success, both viewports, `@engine`).

### Status
COMPLETE

---

## Animate Artifact — 2026-07-13

**Card:** Animate Artifact (`animate_artifact`, U Enchantment — Aura, cmc 4) -- "Enchant artifact. As long as enchanted artifact isn't a creature, it's an artifact creature with power and toughness each equal to its mana value." `effect:"enchantArtifact", mod:{addTypes:["Creature"], powerFn:"manaValueCDA", toughnessFn:"manaValueCDA", onlyIfNotCreature:true}`. Reuses Titania's Song's `manaValueCDA` CDA evaluator (`(card) => card.cmc ?? 0`) completely unchanged -- no new evaluator added.

**`enchantArtifact` gains a `card.mod` branch** (`DuelCore.js`), mirroring `enchantLand`'s existing `if (card.mod) { embedded } else { Kudzu-style }` split: with `card.mod` present, the aura embeds a record (`{iid, name, mod, controller, cardData, enterTs}`) into the target's own `enchantments[]` array instead of becoming a separate Kudzu-style bf permanent tracked via `enchantedArtifactIid`. The three pre-existing `enchantArtifact` users (Living Artifact, Artifact Possession, Relic Bind) have no `mod` field, so they fall through to the unchanged `else` branch -- byte-identical Kudzu-style behavior. A Guardian Beast check (ported from `enchantCreature`'s embedded branch -- a genuine "can this permanent be newly enchanted" rule, not specific to that case) guards the embedded path only: `if (isArt(tgtC) && !isCre(tgtC) && ns[tgtC.controller].bf.some(c => c.id === 'guardian_beast' && !c.tapped))`, so it protects a controller's own noncreature artifacts from a *new* Animate Artifact attachment exactly as it already does for `enchantCreature`, without reaching the three Kudzu-style users at all.

**`collectEffects`'s "Attached auras" loop (`layers.js`) gains two new field checks**, additive and gated by field presence (existing Auras using only `mod.power`/`mod.keywords`/etc. are unaffected): `mod.addTypes` pushes a Layer 4 effect (already generically consumed -- the same `effects.filter(e => e.layer === 4)` fold Living Lands/Kormus Bell/Titania's Song use), and `mod.powerFn`/`mod.toughnessFn` push a Layer 7a effect (already generically consumed via `CDA_EVALUATORS`). Both are gated by a new opt-in `mod.onlyIfNotCreature` flag: when set, the effect is suppressed if `(card.type ?? '').includes('Creature')` is already true. This check reads `card.type` -- the raw printed type, never mutated by the Layer 4 pass -- mirroring `matchesGlobalTypeFilter`'s `nonCreatureArtifact` branch exactly, which is what avoids a self-reference/oscillation bug once `typeEff` has already been baked onto the card by a prior `recomputeTypeEffects` pass. `onlyIfNotCreature` is per-aura opt-in (only Animate Artifact sets it) -- a second, hypothetical Aura using `addTypes`/`powerFn` without the flag would apply unconditionally, unaffected by another aura's gate on the same permanent.

**Side-benefit fix, in scope:** `enchantArtifact` was previously absent from `useDuelController.ts`'s `EXPLICIT_TARGET_EFFECTS` (a known gap flagged, not fixed, in the Tap Centralization Phase 1 entry above) -- Living Artifact, Artifact Possession, and Relic Bind all silently auto-resolved their target instead of prompting a picker when more than one legal artifact existed. Adding `enchantArtifact` to that set fixes this for all four cards sharing the effect name. A new `ARTIFACT_ONLY_TARGET_EFFECTS`/`isArtifactOnlyTarget` pair (mirroring `LAND_ONLY_TARGET_EFFECTS`/`isLandOnlyTarget` exactly) rejects a non-artifact battlefield click during targeting; the guard was added to both `src/DuelScreen.tsx` and `src/ui/Mobile/DuelScreenMobile.tsx` alongside the existing three (`isPlayerOnlyTarget`/`isCreatureOnlyTarget`/`isLandOnlyTarget`) click-routing guards. Relic Bind's separate card-data `requiresTarget:'opponentArtifact'` field (an unused, purely documentary string -- the real "opponent controls" legality gate is `CAST_SPELL`'s dedicated `relic_bind` id check) does not collide with `CastFlowState.requiresTarget` (the unrelated boolean the new set also now drives true for these four cards).

**Mobile bugfix found while testing this card's e2e coverage (not this feature's own scope, but blocking it):** `src/ui/Mobile/FieldCard.tsx` computed creature status via `card.type?.includes('Creature')` (the raw printed type only) instead of the engine's real `isCre` (which reads `typeEff ?? type`), unlike `src/ui/Card/FieldCard.tsx` (desktop), which already imports and uses the engine's `isCre`. This meant any `typeEff`-driven creature-type change (Living Lands, Kormus Bell, Titania's Song, and now Animate Artifact) never displayed correctly on the true `?duel=sandbox-mobile` route -- masked until now because no prior e2e spec exercised that route for a type-changing effect. Fixed to mirror desktop's exact pattern (`isCreEngine(card) || card.isAnimatedLand === true`).

**Stub count: 2 -> 1** (untriaged bucket: Tawnos's Coffin remains).

**Tests:**
- Vitest: `tests/scenarios/animate-artifact.test.js` (26: AA-01 through AA-06 `enchantArtifact` branch, AA-07 through AA-14 `collectEffects`/type-change, AA-15 through AA-22 targeting, AA-23/AA-24 meta, AA-25/AA-26 layer-ordering/Guardian-Beast-scope regression).
- Playwright: `tests/e2e/animate-artifact.spec.ts` (4: animate + attack, targeting-restriction click guard, dual viewport, `@engine`).

### Status
COMPLETE

---

## Coral Helm -- 2026-07-13

**Card:** Coral Helm (`coral_helm`, U Artifact, cmc 3) -- "{3}, Discard a card at random: Target creature gets +2/+2 until end of turn." `activated:{cost:"3,discardRandom", effect:"pumpCreature"}, mod:{power:2, toughness:2}`.

**`discardRandom` cost token** (new, `DuelCore.js` `ACTIVATE_ABILITY` reducer): three-point addition mirroring the existing `discardLastDrawn` pattern -- a preflight guard (activation rejected if activating player's hand is empty), a cost-execution block (picks a random index from `s[w].hand` via `Math.random()`, routes through `discardCard(..., {cause:'cost'})` -- same flagged `Math.random()` violation as `discardX`/`discardOne`/coin-flip sites, pending Milestone B seeded-RNG migration), and a mana-strip `.replace(/discardRandom/g, "")` so the token is excluded from the parsed mana cost. No changes to `parseMana`, `canPay`, `payMana`, or `discardCard` itself.

**`pumpCreature` + `mod`:** Both existed and were already wired. `"pumpCreature"` was already in `ACTIVATE_TARGET_EFFECTS` (`useDuelController.ts`), so the targeting flow (UI + AI) fires without any routing changes. `resolveEff`'s `pumpCreature` case reads `card.mod.power`/`card.mod.toughness` from the Coral Helm card definition (same pattern as Wyluli Wolf). No changes to either screen file.

**AI:** New branch in `planActivatedAbilities` (`AI.js`) for the `pumpCreature` + `discardRandom` combo: fires when the AI has creatures to pump, a card to discard, and >= 3 mana available; targets the highest-`evaluateCreatureValue` own creature.

**Stub count: 1 -> 0** (untriaged bucket empty; 5 remaining stubs total are Tawnos's Coffin, Blaze of Glory, Oubliette, Ring of Ma'ruf, and Coral Helm -- now 4).

**Tests:**
- Vitest: `tests/scenarios/coral-helm.test.js` (4: HELM-01 basic pump + discard, HELM-02 buff expiry at CLEANUP, HELM-03 empty-hand preflight block, HELM-04 stack empty when mana insufficient).
- Playwright: `tests/e2e/coral-helm.spec.ts` (4: pump visible on tile + discard, buff absent after CLEANUP, dual viewport, `@engine`).

### Status
COMPLETE

---

## Cleanup-Step Hand-Limit Discard -- 2026-07-13

CR 514.1 fix: cleanup-step hand-limit discard previously auto-discarded the
last N cards in hand array order with no player choice. Human player (`'p'`)
now gets an interactive multi-select picker; AI (`'o'`) keeps the original
auto-discard (already documented as fully delegated to `DuelCore.js` by
`AI.js`'s `planEnd`). See `docs/SYSTEMS.md` Section 29 for the full spec.

**New state field:** `pendingCleanupDiscard: { controller: 'p', count: number } | null`.
Set in `advPhase`'s `PHASE.CLEANUP` branch when `'p'`'s hand exceeds
`effectiveMax` (Library of Leng's infinite-hand-size case preserved
unchanged). `ADVANCE_PHASE` gains a guard blocking phase transitions while it
is set, parallel to `pendingUpkeepChoice`/`pendingConditionalCounter`/
`pendingSphereTrigger`.

**New action:** `RESOLVE_CLEANUP_DISCARD { iids }` -- rejects unless `iids`
exactly matches the required count, contains no duplicates, and every iid is
in the controller's hand; otherwise discards each card via the existing
`discardCard` choke point (`cause: 'gameRule'`), so `DISCARD_REPLACEMENTS`,
`ON_DISCARD`, and trigger-queue draining all apply unchanged.

**UI:** new shared `CleanupDiscardModal.tsx` (`src/ui/duel/`), modeled on
`TutorModal.tsx`'s visual language with `BandFormationPanel.tsx`'s
toggle-to-select mechanic. No decline option -- discard is mandatory. Wired
into both `DuelScreen.tsx` and `DuelScreenMobile.tsx` identically. New
`resolveCleanupDiscard` dispatcher added to `useDuel.js`; `useDuelController.ts`'s
End Turn auto-pass effect gained `s.pendingCleanupDiscard` in its
player-required-choice guard list.

**Tests:**
- Vitest: `tests/scenarios/cleanup-discard.test.js` (pending-state shape, wrong-count/duplicate/foreign-iid rejection, valid discard + phase resume, Library of Leng regression).
- Playwright: `tests/e2e/cleanup-discard.spec.ts` (`@engine @mobile`).

### Status
COMPLETE

---

## Bug Fix: End Turn Stack-Priority Deadlock -- 2026-07-13

Clicking End Turn while a priority window was open and the stack was
non-empty (e.g. opponent responds to a spell with a counterspell and passes,
player has no further action) got stuck on "Ending Turn..." forever with no
recovery -- `endTurnPending` also disables the manual Pass Priority control,
so there was no escape short of reloading.

**Root cause:** the End Turn skip-ahead effect in `useDuelController.ts`
checked `if (s.stack.length > 0) return;` before checking
`if (s.priorityWindow) { ... passPriority('p') ... }`. That ordering is
correct once the window is closed (mid-resolution, owned by other effects),
but wrong while the window is open awaiting the player's pass -- the stack
check returned every render before the loop could ever pass the player's
priority, so nothing progressed.

**Fix:** swapped the two guards -- the open-priority-window check (and its
`passPriority('p')` call) now runs first; the stack-non-empty guard only
applies once the window is already closed. No changes to `DuelCore.js`,
`phases.js`, or either screen component.

**Tests:**
- Vitest: none (pure effect-ordering fix, no new reducer logic).
- Playwright: `tests/e2e/end-turn-stack-priority-deadlock.spec.ts` (4:
  DEADLOCK-01/02 desktop, DEADLOCK-03/04 mobile -- deadlock repro + confirms
  Pestilence is actually countered once the skip completes).

### Status
COMPLETE

---

## Tawnos's Coffin -- 2026-07-15

**Card:** Tawnos's Coffin (`tawnos_coffin`, colorless Artifact, cmc 4) -- "You may choose not to untap this artifact during your untap step. {3}, {T}: Exile target creature and all Auras attached to it. Note the number and kind of counters that were on that creature. When this artifact leaves the battlefield or becomes untapped, return that exiled card to the battlefield under its owner's control tapped with the noted number and kind of counters on it. If you do, return the other exiled cards to the battlefield under their owner's control attached to that permanent." `optionalUntap:true, optionalUntapAlways:true, activated:{cost:"3,T", effect:"tawnosCoffinExile"}, triggeredAbilities:[{id:'tawnos_coffin_leaves_bf', trigger:{event:'ON_PERMANENT_LEAVES_BF', scope:'self'}, effect:{type:'tawnosCoffinReturn'}}]`. This is the last stub in the untriaged bucket.

**Pre-existing bug found and fixed:** `optionalUntapAlways`'s only prior user (Phyrexian Gremlins) is a creature, and the UNTAP-phase map only ever checked `c.optionalUntapAlways` inside the `isCre(c)` branch -- the non-creature branch checked `c.whileTappedPump` only, so an artifact with `optionalUntapAlways` (and no `whileTappedPump`) would have auto-untapped every turn regardless of the player's decline choice. Fixed by widening the non-creature branch's check to `c.whileTappedPump || c.optionalUntapAlways`. Does not change Phyrexian Gremlins' (creature branch untouched) or Ashnod's Battle Gear/Tawnos's Weaponry's (still gated on `whileTappedPump`) behavior. See `docs/ENGINE_CONTRACT_SPEC.md` S7.12.

**`tawnosCoffinExile`** (new `resolveEff` case, `DuelCore.js`): snapshots `{ ...tgtC.counters }` and every attached Aura (embedded via `tgtC.enchantments`, plus a generic, currently-unexercised `enchantedCreatureIid` scan for the hypothetical Kudzu-style case -- no real card uses that host-field shape yet) onto Tawnos's Coffin itself as `exiledCreatureIid`/`exiledCreatureOwner`/`exiledCreatureCounters`/`exiledAuraRecords`, BEFORE calling `zMove` on the target -- `zMove` unconditionally strips `counters` and cascades embedded Auras to the graveyard on every bf-leaving move, so the target's `enchantments` is cleared to `[]` first so that cascade has nothing left to catch.

**`tawnosCoffinReturn(state, sourceCard)`** (new shared module-private helper, `DuelCore.js`, directly above `resolveTriggeredEffect`): the single resolver for "return that exiled card," called from three sites -- the `tawnosCoffinReturn` triggered-effect case (leaves-the-battlefield path, `sourceCard` read via `findLeftBattlefieldCard`, same pattern as Titania's Song/Cyclopean Tomb), and two narrow, `id === 'tawnos_coffin'`-gated insertion points added to the existing `optionalUntapAlways` machinery for the "becomes untapped" clause: the UNTAP-phase map itself (comparing a pre-map tapped snapshot against the map's own output) and the `optionalUntap` upkeep-choice resolver (after `action.choice === "UNTAP"` sets `tapped: false`). No general `ON_UNTAP` event was built -- deliberately out of scope, matching `ON_TAP`'s existing precedent but not extending it; a permanent untapping via any other mechanism does not trigger a return. See `docs/ENGINE_CONTRACT_SPEC.md` S7.12 for the full writeup.

**UI:** `tawnosCoffinExile` added to `ACTIVATE_TARGET_EFFECTS` (opens the targeting UI step) and `CREATURE_ONLY_TARGET_EFFECTS` (rejects a non-creature battlefield click) in `useDuelController.ts` -- no new component, reusing the exact click-guard both `DuelScreen.tsx` and `DuelScreenMobile.tsx` already run for Jade Monolith.

**Stub count: untriaged bucket 1 -> 0** (Blaze of Glory, Oubliette, and Ring of Ma'ruf remain, milestone-blocked, not untriaged).

**Tests:**
- Vitest: `tests/scenarios/tawnos-coffin.test.js` (28: TC-01 through TC-08 exile action, TC-09 through TC-14 return via leaves-the-battlefield, TC-15 through TC-22 return via becomes-untapped, TC-23 through TC-28 card-level/meta).
- Playwright: `tests/e2e/tawnos-coffin.spec.ts` (4: exile + destroy + return, exile + untap + return, both viewports, `@engine-card-scenarios-2`).

### Status
COMPLETE

---

## Oubliette -- 2026-07-16

**Card:** Oubliette (`oubliette`, black Enchantment, cmc 3) -- "When this enchantment enters, target creature phases out until this enchantment leaves the battlefield. Tap that creature as it phases in this way. (Auras and Equipment phase out with it. While permanents are phased out, they're treated as though they don't exist.)" `effect:"oubliettePhaseOut", triggeredAbilities:[{id:'oubliette_leaves_bf', trigger:{event:'ON_PERMANENT_LEAVES_BF', scope:'self'}, effect:{type:'oubliettePhaseIn'}}]`. Was deferred as "phasing does not exist anywhere in this engine, would be new infrastructure from scratch"; that call predates Tawnos's Coffin, whose snapshot-before-`zMove` exile/return machinery turns out to be structurally the same shape as one-shot phasing (counters preserved, attached Auras go along, returns tapped) minus the untap-triggered leg Oubliette doesn't need.

**Machinery reuse, not a new phasing system:** `tawnosCoffinExile`'s body was extracted into a shared `snapshotAndExileCreature(state, tgtC, { suppressLeaveEvent = false } = {})` helper (`DuelCore.js`) that both cards now call. `zMove` gained a purely additive `opts` parameter (`zMove(s, iid, fw, tw, tz, opts = {})`, all ~40+ existing call sites unchanged) whose only read key, `suppressLeaveEvent`, gates the `ON_PERMANENT_LEAVES_BF` emission block. `tawnosCoffinReturn` gained an `opts.phasing` parameter: when true, the returned creature additionally gets `summoningSick: false` and the log wording becomes "phases in tapped" instead of "returns to the battlefield tapped" -- the default (no-opts) path used by all three of Tawnos's Coffin's existing call sites is untouched, verified byte-identical by its own pre-existing 28-test suite (unchanged, still passing).

**`oubliettePhaseOut`** (new `resolveEff` case, `DuelCore.js`): calls `snapshotAndExileCreature` with `{ suppressLeaveEvent: true }`, then places Oubliette itself onto the battlefield carrying the returned tracking fields, using the same `alreadyOnBf`-guard pattern `copyPermanentCharacteristics`/`vesuvanEtbCopy` use -- Oubliette's effect resolves before `RESOLVE_STACK`'s normal ETB push, so the fields must ride in on the object placed here rather than being written onto an already-placed permanent (Tawnos's Coffin's approach, which doesn't apply since Oubliette isn't on the battlefield yet when its own ETB trigger resolves). A fizzled cast (no legal creature target) does not place Oubliette itself; the normal ETB push handles that case.

**`oubliettePhaseIn`** (new triggered-effect case in `resolveTriggeredEffect`, adjacent to `tawnosCoffinReturn`): delegates to `tawnosCoffinReturn(state, sourceCard, { phasing: true })` rather than duplicating the resolver.

**Three faithful-phasing guarantees (explicit product requirements):** (1) phase-out fires no leave-the-battlefield triggers (`suppressLeaveEvent`); (2) phase-in fires no enter-the-battlefield effects (this engine has no ETB event at all -- "when enters" effects are cast-resolution effects that phase-in does not re-invoke); (3) the phased-in creature is not summoning sick despite returning tapped (`opts.phasing`'s `summoningSick: false`). See `docs/ENGINE_CONTRACT_SPEC.md` S7.13 for the full writeup.

**Cosmetic note (accepted):** a phased-out permanent sits in the exile zone's storage and is visible in the exile UI. Real Magic treats phased-out status as public information, so no dedicated hidden zone was built.

**UI:** `oubliettePhaseOut` added to `EXPLICIT_TARGET_EFFECTS` (opens the targeting UI step at cast) and `CREATURE_ONLY_TARGET_EFFECTS` (rejects a non-creature battlefield click) in `useDuelController.ts`, mirroring Tawnos's Coffin's own registrations. Per the engine-wide target-at-cast convention (pre-existing, not new to this card), Oubliette's creature target is chosen at cast time; with zero creatures on either battlefield the cast cannot complete, unlike paper Magic where the triggered ability would simply find no target.

**Stub count: 3 -> 2** (Blaze of Glory, Ring of Ma'ruf remain, both milestone-blocked).

**Tests:**
- Vitest: `tests/scenarios/oubliette.test.js` (24: OUB-01 through OUB-06 infrastructure, OUB-07 through OUB-16 card behavior, OUB-17 through OUB-20 targeting/UI, OUB-21 through OUB-24 regression/meta).
- Playwright: `tests/e2e/oubliette.spec.ts` (4: phase out + destroy + return, targeting restriction, both viewports, `@engine-card-scenarios-1`).

### Status
COMPLETE

---

## Ring of Ma'ruf -- 2026-07-16

**Card:** Ring of Ma'ruf (`ring_of_maruf`, colorless Artifact, cmc 5) -- "{5}, {T}, Exile this artifact: The next time you would draw a card this turn, instead put a card you own from outside the game into your hand." `activated:{cost:"5,T,exile",effect:"marufCharge"}`. Was deferred as "requires a sideboard/outside-the-game zone"; no new zone was needed -- "outside the game" maps to the overworld **binder**, snapshotted as card IDs into `duelCfg.binderIds` at duel launch (the same boundary-crossing convention as `pDeckIds`). The AI opponent gets a **pseudo-binder**: its archetype's deck list, snapshotted at `buildDuelState` time.

**Mechanism reuse:** the exile-self cost is the pre-existing `exile` cost token (Feldon's Cane); the replacement is a `performDraws` draw-replacement extension mirroring Aladdin's Lamp's `lampCharges` (new `marufCharges` counter, `pendingMarufPicks` suspension, `MARUF_PICK` resume) with one arithmetic difference: the resume passes `head.remainingDraws` with **no `+ 1`**, because the fetched card itself satisfies the replaced draw. Consumption ordering when both Ring and Lamp charges are pending on one draw: Ring first (documented simplification). Unconsumed charges clear in the CLEANUP block alongside `lampCharges`.

**Fizzle rule:** consuming a charge with an EMPTY binder logs and falls through to a normal top-card draw (charge still spent). This covers every non-overworld construction path (tests, sandbox direct-builds), which default to `binderIds: []`.

**Ephemerality:** `MARUF_PICK` mints a fresh instance (`makeCardInstance`) into the hand and removes ONE occurrence of the id from the in-duel snapshot (duplicates stay individually fetchable); the overworld binder itself is never mutated by the duel and `handleDuelEnd` is untouched.

**AI:** `chooseMarufFetch(binderIds, state)` (`AI.js`) -- deterministic policy function (highest-cmc castable nonland by battlefield land count, else lowest-cmc nonland, else first id), following the `chooseDiscardToLibrary` precedent; auto-dispatched by `useDuelController`'s pending-pick AI branch. No `Math.random()` introduced.

**UI:** both `DuelScreen.tsx` and `DuelScreenMobile.tsx` render `TutorModal` (deduplicated binder card list, `MARUF_PICK` on choose, no-op decline -- the replacement already happened) when `pendingMarufPicks[0].who === 'p'`, mirroring their `pendingDamageShieldChoice` usage.

**Stub count: 2 -> 1** (Blaze of Glory remains, milestone-blocked on the combat/blocking model).

**Tests:**
- Vitest: `tests/scenarios/ring-of-maruf.test.js` (22: RM-01 through RM-04 plumbing, RM-05 through RM-09 consumption/fizzle, RM-10 through RM-14 pick mechanics, RM-15 through RM-18 AI/determinism, RM-19 through RM-22 regression/meta).
- Playwright: `tests/e2e/ring-of-maruf.spec.ts` (4: full fetch via TutorModal + empty-binder fizzle, both viewports, `@engine-card-scenarios-2`).

See `docs/ENGINE_CONTRACT_SPEC.md` Section 17 for the binder snapshot contract.

### Status
COMPLETE

---

## Blaze of Glory -- 2026-07-17

**Card:** Blaze of Glory (`blaze_of_glory`, white Instant, cmc 1) -- "Cast this spell only during combat before blockers are declared. Target creature defending player controls can block any number of creatures this turn. It blocks each attacking creature this turn if able." `effect:"blazeOfGlory"`. Was the last remaining `effect:"STUB"` entry, deferred as "blockers dict keyed by single blocker->single attacker can't represent one blocker blocking multiple attackers."

**Machinery reuse, not a data-model change:** rather than restructuring the `blockers: Record<string,string>` dict to support multi-value assignments, the flagged creature's extra coverage is synthesized live. A new `getBlockerRecipients(ns, bl)` helper (`DuelCore.js`) returns a blocker's band-derived explicit recipients (via the existing `getBandMemberIds`) UNIONED with -- for a `blocksAllAttackers`-flagged creature -- every OTHER attacker `canBlockDuel` still says it could legally block, computed fresh on every call. `getEffectiveBlockers`, `computeBandBlockerShares`, and both `resolveCombat` damage passes were generalized to read through this one helper instead of `getBandMemberIds` directly, so banding's existing lethal-then-remainder damage-division math applies to a Blaze of Glory-flagged creature with zero duplicated logic. `getNextBandingChoice` gained a third loop specifically for the flagged-creature case (see below); the first two loops (band-attacker and band-blocker choices) are byte-identical to before.

**CR 509.2 vs 702.22k controller distinction:** a new `blazeOfGloryDamageOrder` pendingChoice kind, NOT a reuse of `bandBlockerDamageOrder`. When an ordinary (non-banding) creature blocks 2+ attackers via the Blaze of Glory grant, its OWN controller chooses the damage assignment order (CR 509.2's general blocker-side rule) -- the opposite of CR 702.22k's banding-specific deviation, where the ACTIVE player chooses. Reuses `bandBlockerDamageOrder`'s storage slot (`turnState.combatDamageOrders`, keyed by `bandBlockerChoiceKey(bl.iid)`) since the two loops' trigger conditions are mutually exclusive (explicit band-recipients >=2 vs <2), so there's no collision. `chooseBandingDamageOrder` (`AI.js`) answers this kind too, unchanged -- same `{options:[{id,order}]}` shape, same lethal-first-by-value heuristic.

**Read-time synthesis, no stored assignment:** the flagged creature never gets an entry in the `blockers` dict for its extra coverage -- there's no explicit `DECLARE_BLOCKER` action for the attackers it picks up beyond any single explicit block. "If able" falls out of the same `canBlockDuel` check `getBlockerRecipients` already runs, so a flagged creature lacking flying/reach is correctly excluded from a flying attacker with no separate must-block enforcement needed. `blocksAllAttackers` clears at end of turn alongside the other end-of-turn combat flags (Ydwen Efreet's `cantBlockThisTurn`, etc.).

**UI:** `Half.tsx`'s `isCommittedBlocker`/`isBlockedAttacker` checks and `DuelScreenMobile.tsx`'s `isAssignedBlocker` both fall back to state-driven queries (`c.blocksAllAttackers` / `getEffectiveBlockers(state, c.iid).length > 0`) since the flagged creature and its extra-blocked attackers never appear in the `blockers` dict the plain checks were built around. Mobile has no attacker-side "BLOCKED" badge at all today (not for banding, not for anything) -- this is a pre-existing gap, unchanged here.

**AI:** `planInstantResponse` (`AI.js`) gets a defensive-only heuristic -- casts on the AI's own highest-toughness untapped, non-attacking creature when facing 2+ attackers. The attacker-side "force an opponent's chump block to overextend" use has no AI heuristic, matching the existing Reset/Relic Bind precedent of no bespoke `planMain` heuristic for narrow-window cards.

**Stub count: 1 -> 0.** This is the last `effect:"STUB"` entry in `cards.js` -- unrelated to Roadmap Milestone A, which tracks a separate, much larger unimplemented-mechanic backlog (A1-A8 in `docs/ROADMAP.md`).

**Tests:**
- Vitest: `tests/scenarios/blaze-of-glory.test.js` (18: BOG-01 through BOG-06 legality, BOG-07 through BOG-12 core mechanic, BOG-13 through BOG-16 cleanup/interactions, BOG-17 through BOG-18 regression/meta).
- Playwright: `tests/e2e/blaze-of-glory.spec.ts` (4: multi-block cast + damage division + visual badges, illegal-cast guard, "if able" flying exclusion, mobile isAssignedBlocker highlight; both viewports, `@engine-card-scenarios-3`).

See `docs/ENGINE_CONTRACT_SPEC.md` Section 7.3.

### Status
COMPLETE

---

## Legend Rule Infrastructure (CR 704.5j) -- 2026-07-18

**Infrastructure only -- unlocks 0 cards by itself.** No `cards.js` entry sets the `Legendary` supertype yet. Builds the state-based action that enforces "a player can't control two or more legendary permanents with the same name," same shape as how the Layer system (`docs/SYSTEMS.md` Section 18) shipped before the cards that needed it were batched in. The 61 Legends-set creatures this unlocks are a separate future batch -- see the A9 audit in `docs/ROADMAP.md`.

**`isLegendary(c)`** (`DuelCore.js`) -- mirrors `isCre`/`isLand` exactly: same `typeEff ?? type` fallback, checks for the `"Legendary"` supertype prefix (CR 205.4a).

**`checkLegendRule(state)`** (exported, `DuelCore.js`) -- groups each player's own battlefield by `isLegendary` permanents keyed by exact name; a group of 2+ under one controller creates a `pendingChoice` (`kind: 'legendRuleChoice'`) via the existing `createPendingChoice()` factory. Two different players controlling a same-named legendary is legal and never triggers anything. Threaded manually at every site that can change battlefield composition or control, matching `checkDeath`'s own ~15-site manual-call convention (not a single centralized wrapper): `RESOLVE_STACK`'s post-`resolveEff` tail (covers casting, control-change effects like `stealCreature`/`controlCreature`/`aladdinsSteal`/`oldManSteal`, and copy effects like `copyPermanentCharacteristics`/`vesuvanEtbCopy` in one shot, since all of those only run via that one case), `PLAY_LAND`, `createToken`, `checkDeath`'s `checkControlGrants` tail (covers `revertControlGrant`), `tawnosCoffinReturn`'s shared helper, Nether Shadow's graveyard-recursion return, Ghazbán Ogre's `controlToHighestLife`, the `modalChoice` `RESOLVE_CHOICE` re-entry into `resolveEff`, and Transmute Artifact's direct tutor-to-bf placement.

**`RESOLVE_CHOICE`'s `'legendRuleChoice'` branch** -- keeps the chosen permanent (`action.optionId`); every other same-named copy that controller has goes to its owner's graveyard via `zMove` directly (a legend-rule loss is a graveyard move per CR 704.5j, not a destroy -- does not route through `checkDeath`'s destroy-and-log path). Re-invokes `checkLegendRule` after resolving so a simultaneous second violation (the other player independently duplicating a different legendary name) gets queued immediately. Single-slot `pendingChoice` collision convention matches Library of Leng's `discardToLibraryChoice`.

**AI:** `chooseLegendRuleKeep(choice, state)` (`AI.js`) -- deterministic policy function (no `Math.random()`), keeps whichever copy has more invested value (counters, attached Auras, damage-adjusted toughness), falling back to the first option. Dispatched from `useDuelController.ts`'s `pendingChoice` `useEffect`, same branch shape as `bandAttackerDamageOrder`/`discardToLibraryChoice`.

**UI:** none needed -- `ChoiceModal.tsx` already renders any `{id,label}[]` options array generically.

**Tests:**
- Vitest: `tests/scenarios/legend-rule-infrastructure.test.js` (10: LEGEND-01 through LEGEND-10, covering triggering/non-triggering scenarios, RESOLVE_CHOICE resolution, AI determinism, and the casting/land/control-change threading paths).
- Playwright: `tests/e2e/legend-rule.spec.js` (6: LEGEND-E01 through LEGEND-E06, mirroring the core Vitest scenarios plus the AI auto-resolving its own `legendRuleChoice` via the full sandbox harness with no modal shown to the human).

See `docs/ENGINE_CONTRACT_SPEC.md` Section 7.14 and `docs/SYSTEMS.md` Section 30.

### Status
COMPLETE (infrastructure only -- 0 cards unlocked; see A9 audit in `docs/ROADMAP.md`)

---

## Legendary Creatures Cleanup -- 2026-07-18

**6 of 6 scoped cards shipped, no deferrals.** The 5 cards deferred from Batch 1+2
(Xira Arien, Tor Wauki, Lady Caleria, Gwendlyn Di Corci, Adun Oakenshield) plus Kei
Takahashi (left out of Batch 1+2's scope by an unrelated counting mistake). Each
fix is a small, localized parameterization of a near-miss `DuelCore.js` case
identified by tracing the actual live shape of each case, not by pattern-matching
the card's oracle text against a guessed precedent (the mistake that caused the
original deferral).

**Xira Arien** (`{B}{R}{G}, {T}: Target player draws a card.`) -- `case "draw1"`
gained the same `tgt === "p" || tgt === "o" ? tgt : caster` fallback `case "draw3"`
already has, but via a new `case "draw1Tgt": case "draw1":` fallthrough rather than
editing `draw1` alone: registering `draw1` itself in `useDuelController.ts`'s
`ACTIVATE_TARGET_EFFECTS` would force an unwanted extra target-click onto every
pre-existing `draw1` card (Library of Alexandria, Jayemdae Tome, Jandor's Ring,
Book of Rass, Greed), none of which currently prompt for one. Xira Arien's card
data uses the new `draw1Tgt` id, which is the only one registered in
`ACTIVATE_TARGET_EFFECTS`/`PLAYER_ONLY_TARGET_EFFECTS`/
`PLAYER_TARGETABLE_ABILITY_EFFECTS` -- the pre-existing cards' behavior is
unchanged (they never pass a `tgt`, so the caster-only fallback still applies to
them).

**Tor Wauki** / **Lady Caleria** (2/3 damage to target attacking-or-blocking
creature) -- new `pingCombatant2`/`pingCombatant3` sibling cases, same
attacking-or-blocking validation and fizzle-log shape as `pingCombatant`
(D'Avenant Archer), which keeps its own fixed 1-damage case untouched. Both new
ids are registered in `ACTIVATE_TARGET_EFFECTS` and `CREATURE_ONLY_TARGET_EFFECTS`
(a stricter registration than `pingCombatant` itself has -- see the note on
D'Avenant Archer's own targeting gap below).

**Gwendlyn Di Corci** (`{T}: Target player discards a card at random. Activate
only during your turn.`) -- same in-place-vs-sibling tradeoff as Xira Arien:
`case "discardOne"` gained a `tgt`-respecting fallback (`(tgt === "p" || tgt ===
"o") ? tgt : opp`) shared via `case "discardOneTgt": case "discardOne":`, keeping
the "at random" `Math.floor(Math.random() * ...)` selection logic exactly as-is
(known, already-flagged debt -- see Mind Twist/Coral Helm -- not addressed here).
Gwendlyn's card data uses the new `discardOneTgt` id, the only one registered for
targeting; Rag Man and Disrupting Scepter (both `discardOne`, both never passing a
`tgt`) are unaffected. The "Activate only during your turn" restriction in both
Gwendlyn's and Rag Man's oracle text is **not enforced** by either card -- no
`myTurnOnly`-style gate exists anywhere in the engine (only phase-scoped fields
like `myUpkeepOnly` do). This is Rag Man's own pre-existing, already-shipped gap;
Gwendlyn inherits it rather than introducing a new one, so it's logged here
per CLAUDE.md's protected-file rule rather than fixed.

**Adun Oakenshield** (`{B}{R}{G}, {T}: Return target creature card from your
graveyard to your hand.`) -- `case "regrowthCreature"` merged in `case
"regrowth"`'s `tgt ? ns[caster].gy.find(...) : null` lookup (filtered to `isCre`
first, same as before), falling back to the most-recently-buried creature card
when no `tgt` matches -- in place, safe because Raise Dead (the only other
`regrowthCreature` user) never passes a `tgt` either. **Found, not fixed:** neither
Adun Oakenshield nor Regrowth (`case "regrowth"`, unmodified) has any UI mechanism
for a human player to actually pick a specific graveyard card -- `tgt` is never
set from a real click for either effect (no graveyard-card-picker component
exists); only the read-only AI (`AI.js`) passes an explicit iid, and that iid
already equals the most-recent-card fallback, so this has been functionally
invisible until now. Adun Oakenshield's `DuelCore.js` logic is correct and ready
for a future graveyard-picker UI; until then it behaves identically to always
grabbing the most recent creature card, exactly like Regrowth already does.

**Kei Takahashi** (`{T}: Prevent the next 2 damage that would be dealt to target
creature this turn.`) -- new `preventDamage2Creature` sibling case, same shape as
`preventDamage1Creature`/`preventDamage1Any` (Oasis) but creature-only (matching
Kei's oracle text, unlike Oasis/Amulet of Kroog's "any target") and with an added
fizzle-log branch for consistency with the Tor Wauki/Lady Caleria pair. Oasis's
own case is untouched.

**Scope discrepancy found and resolved with Chris mid-prompt:** none of the above
is reachable from the live UI without also registering the 5 new targeting-effect
ids (`draw1Tgt`, `pingCombatant2`, `pingCombatant3`, `discardOneTgt`,
`preventDamage2Creature`) in `useDuelController.ts` -- a protected file this
prompt's `ENGINE FILE EDIT APPROVED` justification named only `cards.js`/
`DuelCore.js` for. Confirmed live that without registration, `beginActivateFlow`
activates the ability immediately with no target prompt, so the DuelCore.js case
always fizzles for lack of a `tgtC`/valid `tgt` -- the same class of gap that
caused Batch 1+2's original deferral, one layer deeper than the prompt's
research had traced. Chris approved expanding scope to add these purely additive
`Set` entries (no existing registration changed), the same registration pattern
already used for Ramses Overdark/Bartel Runeaxe/Jade Monolith in prior batches.
**Also found and logged while in this file (not fixed, out of scope):** Ramses
Overdark's `destroyEnchantedCreature` (Batch 1+2) was added to
`CREATURE_ONLY_TARGET_EFFECTS` but never to `ACTIVATE_TARGET_EFFECTS`, so its
ability has been unreachable via the live UI since Batch 1+2 shipped -- a
pre-existing gap unrelated to this batch's 6 cards, noted inline in
`useDuelController.ts`.

**Tests:**
- Vitest: `tests/scenarios/legendary-creatures-cleanup.test.js` (16: 2 tests per
  card [12] plus 4 regression tests confirming Ancestral Recall, Rag Man,
  Regrowth, and Oasis are all unchanged).
- Playwright: `tests/e2e/legendary-creatures-cleanup.spec.js` (6: LGC-E01 through
  LGC-E06, one per card, added to `playwright.config.js`'s `mobile-chrome`
  `testMatch` allowlist so it runs against both viewport projects like the
  chromium-only-by-default baseline every other spec gets).

This closes 6 more of A9's legendary-creature count: 30 of 55 (24 from Batch 1+2 +
Batch 3, plus these 6); see `docs/ROADMAP.md` A9 for the remaining backlog.

### Status
COMPLETE -- 6 of 6 scoped cards shipped

---

## Legendary Creatures Bugfixes -- 2026-07-19

Three bugs surfaced (found, not fixed) by the Legendary Creatures Cleanup batch's
completion report above. Fixes all three.

**Bug 1 -- Ramses Overdark's `destroyEnchantedCreature` unreachable in the live
UI:** it was registered in `CREATURE_ONLY_TARGET_EFFECTS` but missing from the
sibling `ACTIVATE_TARGET_EFFECTS` set, so `beginActivateFlow` never opened the
targeting step -- clicking the ability activated immediately with no target and
fizzled. Fix: added `destroyEnchantedCreature` to `ACTIVATE_TARGET_EFFECTS`
(`useDuelController.ts`), same registration pattern as the Cleanup batch's own 5
entries. Removed the now-stale "found while wiring the Legendary Creatures Cleanup
batch" comment block that documented this gap.

**Bug 2 -- "Activate only during your turn" unenforced:** no `myTurnOnly`-style
gate existed anywhere in the engine (only `myUpkeepOnly` and other phase-scoped
fields did). Fix: new `act.myTurnOnly` check in `DuelCore.js`'s `ACTIVATE_ABILITY`
handler, immediately alongside the existing `myUpkeepOnly` check, same
early-return-with-info-log shape. `myTurnOnly:true` added to both Gwendlyn Di
Corci's and Rag Man's `activated` ability data in `cards.js`. Rag Man is a
pre-existing, already-shipped card -- Chris explicitly approved fixing the
inherited copy of this gap alongside the new Gwendlyn Di Corci instance, rather
than leaving Rag Man's copy undocumented-but-unfixed as the Cleanup batch did.

**Bug 3 -- no graveyard-card-picker UI for Regrowth/Adun Oakenshield:** neither
card let a human player choose which graveyard card comes back; both silently
took the most-recently-buried card via the `tgt ? find(tgt) : mostRecent`
fallback. Fix: when `regrowth`/`regrowthCreature` resolves and the caster's
graveyard has 2+ eligible cards (any card for `regrowth`, creature-only for
`regrowthCreature`), `DuelCore.js` now creates a `pendingChoice` (new `kind:
'gyCardChoice'`, `mode: 'regrowth' | 'regrowthCreature'`) via the existing
`createPendingChoice()` factory -- same mechanism as `legendRuleChoice`/
`blazeOfGloryDamageOrder`/`primalClayChoice`. Renders automatically through the
already-generic `ChoiceModal.tsx` -- confirmed live it needed no changes. With
exactly 1 eligible card, the original auto-select behavior is preserved (no
prompt for a single-option choice), so pre-existing Regrowth/Adun Oakenshield test
coverage is unaffected except for one pre-existing regression test
(`tests/scenarios/legendary-creatures-cleanup.test.js`'s "Regrowth (regrowth)
still falls back to the most recent graveyard card") whose fixture happened to
have 2 eligible cards (a land plus a creature) -- updated to resolve through
`RESOLVE_CHOICE` since 2+ eligible cards is now a real choice, not a silent
fallback; its asserted outcome (which card ends up in hand) is unchanged. The
actual "move this card to hand" effect is factored into
`applyRegrowthReturn`/`applyRegrowthCreatureReturn` (`DuelCore.js`, just above
`createPendingChoice`), shared by both the directly-passed-`tgt` path and the new
`RESOLVE_CHOICE` `gyCardChoice` branch so neither duplicates the `zMove`/`dlog`
call.

**AI:** `chooseGYCardReturn(choice, state)` (`AI.js`) -- deterministic policy
function (no `Math.random()`), prefers the highest-value creature via the
existing `evaluateCreatureValue`; a non-creature candidate (only possible in
Regrowth's any-card case) falls back to `cmc * 15` so a high-impact noncreature
can still outscore a weak creature. Dispatched from `useDuelController.ts`'s
`pendingChoice` `useEffect`, same branch shape as `legendRuleChoice`/
`chooseLegendRuleKeep`.

**UI:** none needed beyond exporting `ACTIVATE_TARGET_EFFECTS` (previously
module-private, now exported for direct test coverage of Bug 1's fix, matching
its already-exported sibling sets `CREATURE_ONLY_TARGET_EFFECTS`/
`PLAYER_ONLY_TARGET_EFFECTS`/etc.) -- `ChoiceModal.tsx` already renders any
`{id,label}[]` options array generically.

**Tests:**
- Vitest: `tests/scenarios/legendary-creatures-bugfixes.test.js` (12: 2 for Bug 1,
  4 for Bug 2, 6 for Bug 3).
- Playwright: `tests/e2e/legendary-creatures-bugfixes.spec.js` (5: LGCBF-E01
  through LGCBF-E05 -- Ramses Overdark's targeting registration and
  destroy/fizzle behavior, Gwendlyn Di Corci's turn-gating, and Regrowth's
  `gyCardChoice` modal appearing and resolving via the sandbox harness), added to
  `playwright.config.js`'s `mobile-chrome` `testMatch` allowlist so it runs
  against both viewport projects, same as `legendary-creatures-cleanup.spec.js`.

### Status
COMPLETE -- 3 of 3 bugs fixed

---

## Legendary Creatures Batch 3 (Elder Dragons) -- 2026-07-18

**3 of 3 scoped cards shipped, no deferrals.** Palladia-Mors, Nicol Bolas, Vaevictis Asmadi -- all `{2}{X}{X}{Y}{Y}{Z}{Z}` (cmc 8), 7/7, flying, Legendary Creature -- Elder Dragon.

**Palladia-Mors** (`Flying, trample. At the beginning of your upkeep, sacrifice Palladia-Mors unless you pay {R}{G}{W}.`) -- new `sacrificeUnless_RGW` case in `DuelCore.js`'s `switch (c.upkeep)`, same shape as the existing `sacrificeUnless_U`/`sacrificeUnless_WW` (Phantasmal Forces/Stasis/Conversion) but checking three color pips instead of one or two of the same color.

**Nicol Bolas** (`Flying. ...sacrifice unless you pay {U}{B}{R}. Whenever Nicol Bolas deals damage to an opponent, that player discards their hand.`) -- new `sacrificeUnless_UBR` case, same shape as above. The discard-hand trigger is a new `discardHandOnDamage` case in `resolveTriggeredEffect`, wired via a `triggeredAbilities` entry keyed on `{event:"ON_DAMAGE_DEALT"}` + `condition:{type:"selfIsDamageSourceToPlayer"}` -- the exact same generic pipeline Marsh Viper/Pit Scorpion/Serpent Generator's token already use for poison counters (see Poison Counters entry). The effect body loops `discardCard` over the damaged player's whole hand, matching Wheel of Fortune's discard loop shape (`case "wheelOfFortune"`) but with no redraw. **Deviation from the authoring prompt:** the prompt asked to reuse "Hypnotic Specter's trigger wiring" for this -- verified live that Hypnotic Specter (identical "whenever this creature deals damage to an opponent, that player discards a card at random" oracle text) has no engine trigger wired at all; its `text` field is flavor-only with zero `triggeredAbilities`/`upkeep`/`effect` backing it. This is not a STOP condition here because a strictly better-fitting real precedent (Marsh Viper/Pit Scorpion's `ON_DAMAGE_DEALT`/`selfIsDamageSourceToPlayer` pipeline) already existed and was used instead; flagged for awareness in case a future batch is asked to actually wire Hypnotic Specter itself.

**Vaevictis Asmadi** (`Flying. ...sacrifice unless you pay {B}{R}{G}. {B}/{R}/{G}: gets +1/+0 until end of turn.`) -- new `sacrificeUnless_BRG` case, same shape as above. The three independently-repeatable pump abilities are modeled as three `activatedAbilities[]` entries (`vaevictis_pump_b`/`_r`/`_g`, each `{cost, effect:"pumpPowerSelf", mana}`), reusing the pre-existing `activatedAbilities[]` array already load-bearing for Wormwood Treefolk's two walk abilities, Mishra's Factory, Desert, and Pyramids -- this is the first card in the array's history needing three same-shaped redundant abilities rather than two differently-shaped ones, but no schema change was needed (the "Option A" the authoring prompt asked to investigate turned out to already exist). New `pumpPowerSelf` case added to the array's branch in `ACTIVATE_ABILITY`, mirroring `grantWalkSelfDamage2`'s pay-then-mutate shape: pays `ab.mana`, applies a `{power:1}` `eotBuffs` entry (same shape `pumpPowerEOT` produces for the single-`activated`-object cards, e.g. Pavel Maliki/Shivan Dragon) directly, no stack push -- consistent with how the other `activatedAbilities[]` members already resolve (immediately, not via the stack). No UI change needed: `DuelScreen.tsx`/`DuelScreenMobile.tsx` already render a generic ability-menu for any card with `activatedAbilities`, proven by Mishra's Factory/Pyramids.

**Documented, non-blocking test-plan deviation:** the authoring prompt expected "survives when paid"/"correct mana deducted on payment" sub-tests per card, matching `sacrificeUnless_U`'s shape exactly. Verified live (and already documented by this repo's own `stub-batch-rd-conv-stasis.test.js` CONV-04/STAS-04 tests): `burnMana` zeroes both players' mana pools at the *same* phase-transition boundary (`advPhase`, any transition into `PHASE.UPKEEP`) that the `switch (c.upkeep)` affordability check runs in, immediately after -- there is no `queueUpkeepChoice` deferral for this shape (unlike Force of Nature/Energy Flux/Magnetic Mountain, which defer to a separate `UPKEEP_CHOICE_RESOLVE` action specifically so the player can add mana in response first). Confirmed empirically against the pre-existing `phantasmal_forces` card, not just the 3 new ones: paying is unreachable through `duelReducer` for any card using this exact shape, a pre-existing engine limitation inherited faithfully (not introduced) by copying the shape as instructed. The 9 upkeep sub-tests (3 per card) were redirected to: fires-and-sacrifices (card data asserted inline), a burn-then-check ordering regression per card (protects against a future ordering fix silently changing behavior), and a "doesn't fire outside the upkeep transition" regression per card.

Also verified (not fixed, logged per CLAUDE.md's protected-file rule): the `switch (c.upkeep)` block has no `w === ns.active` guard on any of its cases -- confirmed live that a pre-existing card (`phantasmal_forces`) fires its upkeep check on the *opponent's* upkeep transition too, not only its own controller's. Inherited by these 3 new cases via the same copied shape, not introduced here; worth awareness given these are 8-mana investments.

**Tests:**
- Vitest: `tests/scenarios/legendary-creatures-batch-3.test.js` (14: 3 upkeep-mechanic tests per dragon [9], 2 Nicol Bolas discard-trigger tests, 2 Vaevictis pump-ability tests, 1 legend-rule integration test using two Nicol Bolases).
- Playwright: `tests/e2e/legendary-creatures-batch-3.spec.js` (4: LGB3-E01 through LGB3-E04 -- cast-then-upkeep-sacrifice for each of the 3 dragons, one folding in the Vaevictis pump ability, plus Nicol Bolas's hand-discard trigger end to end).

This closes 3 more of A9's legendary-creature count: 24 of 55 (21 from Batch 1+2 plus these 3); see `docs/ROADMAP.md` A9 for the remaining backlog.

### Status
COMPLETE -- 3 of 3 scoped cards shipped

---

## Legendary Creatures Batch 1+2 -- 2026-07-18

**21 of the originally-scoped 26 legendary creatures shipped; 5 deferred (STOP condition, see below).** First cards in `cards.js` to set the `Legendary` supertype, so this is what actually exercises the Legend Rule Infrastructure entry above against real data instead of synthetic fixtures.

**11 vanilla creatures** (no `effect` field): Jedit Ojanen, Tobias Andrion, Barktooth Warbeard, Lady Orca, The Lady of the Mountain, Sivitri Scarzam, Kasimir the Lone Wolf, Sir Shandlar of Eberyn, Jasmine Boreal, Jerrard of the Closed Fist, Torsten Von Ursus.

**10 single-ability creatures**, each reusing an existing effect mechanic confirmed correct by direct inspection of `DuelCore.js`/`layers.js` (not assumed from the card's oracle text alone): Ramirez DePietro (`FIRST_STRIKE` keyword only), Riven Turnbull and Princess Lucrezia (`addMana`, single-color), Sunastian Falconer (`addMana`, `mana:["C","C"]`), Jacques le Vert (`lordEffect`, `targets:"green"`, `lordControllerOnly:true`), Ragnar (`regenerateTarget` wrapped as an activated ability), Pavel Maliki (`pumpPower` -- **not** `pumpSelf`, see below), Tuknir Deathlock (`pumpCreature` with `mod:{power:2,toughness:2}`), and the two cards below with genuinely new engine pieces.

**Ramses Overdark** (`{T}: Destroy target enchanted creature.`) -- new `destroyEnchantedCreature` case in `DuelCore.js`'s `resolveEff` switch, same shape as `destroyTapped` (Royal Assassin/Merfolk Assassin) but checking `tgtC.enchantments?.length` instead of `.tapped`. Added to the existing `CREATURE_ONLY_TARGET_EFFECTS` set in `useDuelController.ts` rather than creating a parallel `ENCHANTED_*` family, per the click-guard family's own existing shape.

**Bartel Runeaxe** (`Vigilance. Bartel Runeaxe can't be the target of Aura spells.`) -- new `cantBeTargetOfAuraSpells` card-data flag, checked at the single choke point where Aura-cast target legality is already enforced: the `"enchantCreature"` case in `DuelCore.js`, alongside the existing Animate Wall/Guardian Beast target guards. Confirmed via inspection that Aura-cast legality has no other call site (no `"Aura"` references anywhere in `DuelScreen.tsx`/`useDuelController.ts`) -- a real single choke point, not scattered.

**Two documented deviations, not bugs to fix here:**
- Sunastian Falconer's `{T}: Add {C}{C}` uses the array mana form (`mana:["C","C"]`, proven correct by Dark Ritual's identical shape) rather than the 2-character string form (`mana:"CC"`) that Sol Ring/Mana Vault/Mana Crypt already use in `cards.js` -- research for this batch found the string form is silently broken (`addMana`'s resolver treats a 2-char string as one unrecognized token and adds nothing). Not fixed here (out of this prompt's engine-edit scope; flagged for awareness, not force-fitted around).
- Jacques le Vert's oracle text ("Green creatures you control get +0/+2", no "Other") does not exclude itself, but `layers.js`'s `lordEffect` collector unconditionally skips the source's own `iid` (`src.iid === card.iid -> continue`) -- every existing lord in `cards.js` is worded "Other X" already, so this self-exclusion was previously invisible. Jacques does not buff himself; documented and regression-tested (`tests/scenarios/legendary-creatures-batch-1-2.test.js`) as a known simplification rather than fixed, since fixing it would mean touching shared lord-effect infrastructure beyond this prompt's two-piece engine-edit scope.

**5 cards deferred (STOP condition per the authoring prompt's own pre-flight rules): Xira Arien, Tor Wauki, Lady Caleria, Gwendlyn Di Corci, Adun Oakenshield.** Each was scoped to "reuse an existing effect," but inspection found the named precedent doesn't actually support what the card needs:
- **Xira Arien** (`Target player draws a card.`) -- `draw1` is hardcoded to the caster, `draw3`/`drawX` don't do a single targeted card. Needs a new `drawTarget1` effect id.
- **Tor Wauki** / **Lady Caleria** (2/3 damage to target attacking-or-blocking creature) -- `pingCombatant`/`damage1AttackerOrBlocker` are both hardcoded to exactly 1 damage. Needs new `damage2AttackerOrBlocker`/`damage3AttackerOrBlocker` effect ids.
- **Gwendlyn Di Corci** (`Target player discards a card at random. Activate only during your turn.`) -- `discardOne` is hardcoded to always hit the opponent, never a chosen target; and no "activate only during your turn" gate exists anywhere in the engine (only `myUpkeepOnly`, phase-scoped, does). Needs a new `discardOneTarget` effect id plus a new `myTurnOnly` gating field.
- **Adun Oakenshield** (`Return target creature card from your graveyard to your hand.`) -- `regrowthCreature` ignores any chosen target and always grabs the most-recently-buried creature card, which silently picks the wrong card whenever more than one creature is in the graveyard. Needs a new `returnCreatureFromGYToHand` effect id (same target-aware shape as `returnArtifactFromGYToHand`, filtered by `isCre` instead of `isArt`).

None of these five needs are large individually, but together they exceed the two-piece `DuelCore.js` edit scope this batch was pre-approved for, so they're reported here rather than force-fit. All five are unblocked by straightforward, well-precedented additions and are good candidates for a small follow-up batch once scope is confirmed.

**Tests:**
- Vitest: `tests/scenarios/legendary-creatures-batch-1-2.test.js` (34: vanilla-group stats/legend-rule/no-effect-field coverage, 2 tests per shipped ability card, plus the Jacques le Vert self-exclusion and Ramses Overdark/Bartel Runeaxe novel-piece coverage).
- Playwright: `tests/e2e/legendary-creatures-batch-1-2.spec.js` (8: LGB-E01 through LGB-E08 -- vanilla cast, two mana abilities including the `addMana` array-form regression, Ramses Overdark success/fizzle, Bartel Runeaxe Aura-block + non-Aura removal, and the legend-rule ChoiceModal rendering generically for a real shipped card, both viewport projects).

This closes roughly half of A9's legendary-creature count (21 of 55 landed here, plus the 5 deferred still counted as open); see `docs/ROADMAP.md` A9 for the remaining backlog.

### Status
PARTIAL -- 21 of 26 cards shipped; 5 deferred pending scope confirmation (see above)

---

## Legendary Creatures Batch 4 -- 2026-07-19

**4 of 4 scoped cards shipped, no deferrals.** Lady Evangela ({W}{U}{B}, Human
Cleric, 1/2), Angus Mackenzie ({G}{W}{U}, Human Cleric, 2/2), Dakkon Blackblade
({2}{W}{U}{U}{B}, Human Warrior, `*`/`*`), Tetsuo Umezawa ({U}{B}{R}, Human
Archer, 3/3). All four reuse an existing mechanism rather than introducing a new
one, matching the precisely-scoped precedent this batch was written against.

**Angus Mackenzie -- `{G}{W}{U}, {T}: Prevent all combat damage that would be
dealt this turn. Activate only before the combat damage step.`** The prevention
half reuses the `fog` effect directly (`cards.js`'s `activated:{cost:"GWU,T",
effect:"fog", beforeCombatDamageOnly:true}`) -- the exact same effect Fog/Holy
Day/Darkness already use as instants; no new `resolveEff` case needed, since
activated abilities resolve through the same stack/`resolveEff` path as spells.
The timing restriction is a new `act.beforeCombatDamageOnly` check in
`DuelCore.js`'s `ACTIVATE_ABILITY` handler, immediately alongside the existing
`myUpkeepOnly`/`myTurnOnly` checks, same early-return-with-info-log shape:
`PHASE_SEQUENCE.indexOf(s.phase) >= PHASE_SEQUENCE.indexOf(PHASE.COMBAT_DAMAGE)`.
This blocks activation from `COMBAT_DAMAGE` onward for the rest of the current
turn's phase sequence and resets automatically once the phase cycles back to
`UNTAP` next turn -- no per-turn flag needed. (`COMBAT_ATTACKERS`/
`COMBAT_BLOCKERS` are already blocked for every activated ability by the
pre-existing `DECLARE_ONLY_PHASES` guard, so in practice the card's live window
is `COMBAT_BEGIN`/`COMBAT_AFTER_ATTACKERS`/`COMBAT_AFTER_BLOCKERS` plus any
phase before combat begins.)

**Lady Evangela -- `{W}{B}, {T}: Prevent all combat damage that would be dealt
by target creature this turn.`** A one-shot, single-target sibling of Sewers of
Estark's `preventCombatDamageDealt` flag (see Legendary Creatures Batch 1+2),
which is already read at all 6 attacker/blocker combat-damage checkpoints in
`resolveCombat` and cleared unconditionally at CLEANUP alongside `damageShield`.
New `preventCombatDamageDealtTarget` case in `DuelCore.js` just sets the flag on
the chosen target unconditionally, instead of Sewers of Estark's
attacking-or-blocking-conditional derivation -- no new damage-prevention
mechanism, no new state tracking, and the "until end of turn" duration is free
(same CLEANUP line already clears it). Investigated Gaseous Form's
`mod:{gaseousForm:true}` (prevents damage to *and* from an enchanted creature) as
a possible base per the original prompt's suggestion, but it's a permanent
aura-attached continuous effect, not a one-shot until-end-of-turn effect on a
target -- `preventCombatDamageDealt` was the correct, narrower precedent to
extend instead.

**Dakkon Blackblade -- `Dakkon Blackblade's power and toughness are each equal
to the number of lands you control.`** New `landCount` evaluator added to
`CDA_EVALUATORS` in `layers.js`, same shape as `swampCount`/`forestCount` but
counting all lands regardless of subtype: `(card, state) =>
state[card.controller]?.bf.filter(x => isLand(x)).length ?? 0`. Card data uses
`power:0,toughness:0` with `layerDef:{layer:"7a",powerFn:"landCount",
toughnessFn:"landCount"}` -- confirmed live this is the dominant convention for
"P/T equal to a count" CDA creatures (Plague Rats/Nightmare/Keldon Warlord all
use `0,0`; Gaea's Liege's `"*","*"` is the outlier, used only because that card
also has a non-CDA activated ability referencing its base P/T). No `DuelCore.js`
or `useDuelController.ts` changes needed -- `layerDef` on a card's own top-level
fields (as opposed to a `mod.layerDef` on an aura/effect) was already generically
folded into Layer 7a by `collectEffects`.

**Tetsuo Umezawa -- `Tetsuo Umezawa can't be the target of Aura spells. {U}{B}
{R}, {T}: Destroy target tapped or blocking creature.`** The anti-Aura half
reuses Bartel Runeaxe's `cantBeTargetOfAuraSpells` flag directly (`cards.js`
data only) -- the generic `enchantCreature` guard in `DuelCore.js` already
checks `tgtC.cantBeTargetOfAuraSpells` before attaching any Aura, no new code.
The destroy half is a new `destroyTappedOrBlocking` case in `DuelCore.js`, same
shape as `destroyTapped` (Royal Assassin/Merfolk Assassin) and
`destroyEnchantedCreature` (Ramses Overdark) but with the predicate widened to
`tgtC.tapped || tgtC.blocking != null`.

**UI (both new targeted effects):** `destroyTappedOrBlocking` and
`preventCombatDamageDealtTarget` were each registered in **both**
`CREATURE_ONLY_TARGET_EFFECTS` and `ACTIVATE_TARGET_EFFECTS` in
`useDuelController.ts` in the same edit -- double-checked live against the exact
split-registration gap the Legendary Creatures Bugfixes batch's Bug 1
(Ramses Overdark) already surfaced once, per this prompt's explicit instruction
not to repeat it. No `DuelScreen.tsx`/`DuelScreenMobile.tsx` changes: all four
cards reuse the existing single-target activation/targeting flow already shared
by both screens via `useDuelController.ts`.

**AI:** none of the four new activated-ability effect names
(`fog` reuse aside, which the AI already knows how to evaluate as a spell effect
but not as an activated ability) were added to `AI.js`. Consistent with every
other single-creature-sourced targeted activated ability shipped in prior
legendary-creature batches -- `pingCombatant2`/`pingCombatant3`
(Tor Wauki/Lady Caleria) and `destroyEnchantedCreature` (Ramses Overdark) are
likewise absent from `AI.js`. A pre-existing, non-blocking pattern (the AI
simply never activates these abilities), not a new gap introduced by this batch;
`AI.js` was correctly left untouched per its protected-file status and the
prompt's engine-edit approval, which did not name it.

Closes 4 more of A9's legendary-creature count: 34 of 55 (21 from Batch 1+2, 6
from Cleanup, 3 from Batch 3, plus these 4); see `docs/ROADMAP.md` A9 for the
remaining backlog.

**Tests:**
- Vitest: `tests/scenarios/legendary-creatures-batch-4.test.js` (14: 2 Angus
  Mackenzie, 3 Lady Evangela, 3 Dakkon Blackblade, 4 Tetsuo Umezawa, 2 card-data
  + dual-registration coverage).
- Playwright: `tests/e2e/legendary-creatures-batch-4.spec.js` (6: LGB4-E01
  through LGB4-E06 -- engine-only `page.evaluate` cases, same convention as
  `legendary-creatures-batch-3.spec.js`/`legendary-creatures-cleanup.spec.js`;
  `chromium` project only, since none of the four cards need a new UI component
  or viewport-dependent interaction beyond the existing targeting/activation flow
  already covered by that shared infrastructure's own test suite).

### Status
COMPLETE -- 4 of 4 cards shipped

---

## Legend Rule / Legendary Creatures Mobile Spec Gap -- 2026-07-19

`tests/e2e/legend-rule.spec.js` (LEGEND-E06) and
`tests/e2e/legendary-creatures-batch-1-2.spec.js` (LGB-E08) both render the
real `ChoiceModal` via the sandbox harness -- LEGEND-E06 to verify the AI
auto-resolves its own `legendRuleChoice` with no modal shown to the human
player, LGB-E08 to verify the modal renders correctly for a real shipped
legendary creature (Sivitri Scarzam) -- but neither file was ever listed in
`playwright.config.js`'s `mobile-chrome` project `testMatch` allowlist. Since
that allowlist is the only thing that runs a spec under the 390x844 mobile
viewport (every other spec, regardless of what its own header comment
claims, only ever runs under the default `chromium` desktop project),
neither test had actually been verified against mobile despite
`legendary-creatures-batch-1-2.spec.js`'s header comment explicitly (and
incorrectly) claiming "no viewport split beyond the project matrix already
running every spec against both `chromium` and `mobile-chrome`."

**Fix:** added both files to `playwright.config.js`'s `mobile-chrome`
`testMatch` array (alphabetically ordered, immediately before the existing
`legendary-creatures-bugfixes.spec.js` entry). No test-code changes -- both
files use `data-testid` selectors exclusively (`duel-screen`,
`mulligan-keep`, `choice-modal`, `choice-option-{iid}`) with no
coordinate-based clicks, hover-only interactions, or desktop-only
assumptions, the same pattern already proven safe on mobile by
`copy-and-modal-choice.spec.ts`/`tutor-modal.spec.ts`.

**Found, not fixed (out of scope):** other spec files across the suite may
carry the same "runs on both viewports by default" assumption in their
header comments without actually being in the allowlist -- this fix only
touched the two files flagged.

**Tests:** 0 Vitest. 2 Playwright files (`legend-rule.spec.js`,
`legendary-creatures-batch-1-2.spec.js`, 14 cases) now also verified passing
under `mobile-chrome` (28 total executions across both projects).

### Status
COMPLETE

---

## A9 Upkeep-Trigger Batch (13 cards) -- 2026-07-19

Serendib Efreet, Cursed Land, Copper Tablet, Storm World, Junún Efreet, Curse
Artifact, The Fallen, Serendib Djinn, Dance of Many, Forethought Amulet,
Hazezon Tamar, Rohgahh of Kher Keep, Mana Vortex.

### Implementation

```
src/data/cards.js              -- 13 new card entries (Legends set)
src/data/tokens.js             -- sand_warrior token (Hazezon Tamar)
src/engine/DuelCore.js         -- upkeep cases, hurt() replacement effect, resolveEff/
                                   resolveTriggeredEffect cases, additionalCost sacrificeLand
src/engine/layers.js           -- anthemNamed static-check block (Rohgahh)
src/hooks/useDuelController.ts -- sacrificeLand sibling at 4 sites (see below)
src/DuelScreen.tsx / src/ui/Mobile/DuelScreenMobile.tsx -- additionalCost click-routing gate
src/ui/duel/CurseArtifactUpkeepModal.tsx
src/ui/duel/RohgahhUpkeepModal.tsx
src/ui/duel/LandPickerUpkeepModal.tsx  -- shared by Serendib Djinn and Mana Vortex
src/ui/duel/upkeepChoiceRegistry.tsx   -- 4 new handlerKey entries
```

### Per-card notes

- **Serendib Efreet** -- `upkeep:"selfDamage1"`, reuses the existing case verbatim.
- **Cursed Land** -- added to the existing Feedback/Wanderlust/Warp Artifact
  curse-aura array in `DuelCore.js` (one-line change).
- **Copper Tablet / Storm World** -- checked via `c.name`, not `c.upkeep`,
  inside the existing per-card upkeep loop; target is always `ns.active`
  regardless of the permanent's own controller (same idiom as Energy Flux).
- **Junún Efreet** -- `sacrificeUnless_BB`, a direct copy of
  `sacrificeUnless_WW`'s shape. Like that shape and its siblings
  (`_RGW`/`_UBR`/`_BRG`), this is unconditionally sacrificed regardless of
  mana pre-loaded before the transition, since `burnMana` clears the mana
  pool at the very same phase boundary before the switch runs -- documented,
  pre-existing engine behavior (see `legendary-creatures-batch-3.test.js`),
  not something this batch introduced or fixed.
- **Curse Artifact** -- checked via attached-aura name like Erosion;
  human queues `curseArtifactUpkeep` (new modal), AI auto-sacrifices.
- **The Fallen** -- new `condition:{type:'selfIsPlayerDamageSource'}` on
  `ON_PLAYER_DAMAGED` (parallel to the existing `selfIsDamageSource`/
  `selfIsDamageSourceToPlayer` conditions for `ON_DAMAGE_DEALT`) records
  `hasDamagedPlayers` on the card instance; `theFallenUpkeep` reads it back.
  No planeswalker card type exists in this engine, so that clause of the
  oracle text is a permanent no-op (kept in `text` for accuracy, omitted from
  the implementation).
- **Serendib Djinn** -- new `sacrificeIfNoLands` flag, a parallel loop to the
  existing `sacrificeIfNoIslands` loop (not an overload of that flag).
  Human upkeep choice is a genuine land-picker (`LandPickerUpkeepModal`),
  since the printed ability has no "or take damage" opt-out the way Elder
  Spawn does -- unlike Elder Spawn's binary-with-auto-picked-card shape, the
  only real choice here is which specific land to sacrifice.
- **Dance of Many** -- `danceOfManyCopy` builds the token AND Dance of Many's
  own battlefield entry directly (both pushed in the same call), since
  `RESOLVE_STACK` calls `resolveEff` before the printed permanent is placed
  on the battlefield (its `alreadyOnBf` guard only skips the auto-push if the
  effect already added a same-iid entry itself -- same pattern as Copy
  Artifact/Oubliette). **Deviation:** the "when the token leaves, sacrifice
  Dance of Many" direction is NOT implemented as a token-side
  `ON_PERMANENT_LEAVES_BF` trigger as originally sketched, because tokens
  cease to exist on leaving the battlefield (CR 111.7) rather than landing in
  a graveyard/exile zone, so `findLeftBattlefieldCard` can never locate it
  and a `scope:'self'` trigger on a token can never fire. Implemented instead
  as a `dance_of_many`-id-checked orphan-check in the `PHASE.UPKEEP` block
  (same idiom as `kudzuStyleLandOrphanCheck`/`kudzuStyleArtifactOrphanCheck`),
  gated to the controller's own upkeep, with a `continue` that pre-empts the
  `sacrificeUnless_UU` switch case for the same card in the same pass. The
  "Dance of Many leaves -> exile the token" direction works as a normal
  `scope:'self'` trigger, since Dance of Many itself is never a token.
- **Forethought Amulet** -- `sacrificeUnless_3` is generic-mana `canPay`/
  `payMana("3")`, same unconditional-sacrifice caveat as Junún Efreet above.
  The damage-reduction replacement is a narrowly-scoped check in `hurt()`
  (gated on a `damageReplacement` field being present on an in-play card,
  matching `meta.sourceType` and `amt >= minAmount`) rather than an extension
  of `turnState.damageShields`, which is built for full prevention keyed to
  one already-chosen source, not this "any qualifying source, always active"
  reduction. `damageReplacement.sourceTypes` uses the engine's existing
  `inferSourceType()` bucket (`'spell'`, covering both Instant and Sorcery --
  the engine has no finer-grained distinction between the two anywhere else),
  not the oracle text's literal "Instant"/"Sorcery" strings.
- **Hazezon Tamar** -- new `pendingUpkeepTokens` array (parallel to Rukh
  Egg's `pendingEndStepTokens`), drained in `PHASE.UPKEEP` filtered to
  `controller === ns.active` so it fires once, on the entering player's own
  next upkeep. Land count is captured at ETB resolution, not recomputed at
  drain time. Leaves-battlefield exile-all-Sand-Warriors is a normal
  `scope:'self'` trigger (Hazezon itself is never a token).
- **Rohgahh of Kher Keep** -- `anthemNamed:{cardName,power,toughness}` extends
  `layers.js`'s `collectEffects` with a new name-matching block (step 13a),
  alongside the existing name-based checks (Castle/Fortified Area/Weakstone/
  Orcish Oriflamme) rather than the subtype/color-matching `lordEffect` path.
  Control transfer (`rohgahhTapAndTransfer`) is a new small helper, not an
  extension of a pre-existing shared function -- `aladdinsSteal`/`oldManSteal`
  each inline the same remove-from-controller/add-to-caster steps directly in
  their own `case` blocks (no shared function exists to extend), so this
  mirrors that inline pattern, looped over multiple iids. No `controlGrant`
  reversion condition -- unlike Aladdin/Old Man of the Sea, this is a
  one-time, non-reverting transfer per the printed text.
- **Mana Vortex** -- `additionalCost:{type:'sacrificeLand'}` is a
  SIMPLIFICATION of "counter this spell unless you sacrifice a land" (a
  triggered counter) into an additional-cost gate, consistent with this
  file's existing SIMPLIFICATION convention. Required a `sacrificeLand`
  sibling at 4 sites, not the 2 originally scoped: `useDuelController.ts`'s
  `beginCastFlow` legality gate and instant-cast-shortcut guard (2 sites),
  plus a 3rd site discovered during implementation -- `selectAdditionalCost`
  (the battlefield-click handler) hardcoded `isCre(card)`, which would have
  silently rejected every land click; and a 4th class of site discovered
  after that -- the click-routing gate one level up in `DuelScreen.tsx`
  (`handleCardClick`) and `DuelScreenMobile.tsx` (`handleBfCardClick`), which
  also hardcoded `isCre` before ever calling `selectAdditionalCost`. All four
  (plus their two DuelCore.js counterparts: the `CAST_SPELL` payment branch
  and `UNDO_ADDITIONAL_COST`'s snapshot-consumption branch) now branch on the
  casting card's `additionalCost.type`. The "each player's upkeep sacrifices
  a land" case is checked via `c.name`, same idiom as Copper Tablet/Storm
  World; the "no lands anywhere" check is a global
  `[...ns.p.bf, ...ns.o.bf]` scan, distinct from Serendib Djinn's
  single-player `sacrificeIfNoLands` check above.

### UI

Three new upkeep-choice modals (`CurseArtifactUpkeepModal`,
`RohgahhUpkeepModal`, `LandPickerUpkeepModal` -- the last shared by Serendib
Djinn and Mana Vortex), registered in `upkeepChoiceRegistry.tsx` alongside
the existing `ForceOfNatureUpkeepModal`/`OptionalUntapModal` entries. Note:
most other existing `pendingUpkeepChoice`-producing cards (Erosion, Elder
Spawn, Energy Flux, Farmstead, Cosmic Horror, Living Artifact, Sunken City,
etc.) have no registry entry at all -- a pre-existing UI gap found, not
fixed, during this batch (flagged, out of scope).

### Tests

**Vitest (29):** `tests/scenarios/upkeep-damage-batch-a9.test.js` (10),
`tests/scenarios/upkeep-sacrifice-batch-a9.test.js` (13),
`tests/scenarios/upkeep-delayed-and-control-a9.test.js` (6).

**Playwright (6, 1 file x 2 viewports x 3 cases):**
`tests/e2e/upkeep-batch-a9.spec.js` -- Curse Artifact's sacrifice-or-damage
choice, Serendib Djinn's land pick, and Rohgahh's pay-or-not choice
(including the control-transfer visual when declined) all render through the
real modal components and resolve via real DOM clicks, at both desktop
(1280x800) and mobile (390x844) viewports.

### Status
COMPLETE

---

## Batch: Enemy Deck Audit -- Missing Cards -- 2026-07-20

`tools/enemy-deck-audit/analyze.mjs` (from PR #355, not yet merged at the time
of this batch) audits `public/enemy-decks/{original,spells-of-the-ancients}/`
coverage against `CARD_DB`. Manual review found 15 of ~39 reported "missing"
cards were tool false positives (3 bug categories in the matcher itself), not
real content gaps. This batch fixes the matcher and adds the cards that were
genuinely absent.

### Audit tool fixes (`tools/enemy-deck-audit/analyze.mjs`)

- **Diacritics**: `slugify()` didn't Unicode-normalize before stripping to
  ASCII, so accented Oracle names (`Dandân`, `Juzám Djinn`, `El-Hajjâj`,
  `Ghazbán Ogre`, `Khabál Ghoul`, `Junún Efreet`) never matched the
  plain-ASCII `CARD_DB` ids these 6 cards already had. Fixed with
  `.normalize('NFD').replace(/[\u0300-\u036f]/g, '')` ahead of the existing
  lowercase/apostrophe/non-alnum steps.
- **Spacing/possessive/typo variants**: 9 `ALIASES` entries for deck-file
  strings that are cosmetic variants of existing `CARD_DB` names (`Manaflare`
  -> Mana Flare, `Stripmine` -> Strip Mine, `Birds of Paridise` -> Birds of
  Paradise, `Vesuvan Doppleganger` -> Vesuvan Doppelganger, `Bloodlust` ->
  Blood Lust, `Circle of Protection from Artifacts` -> Circle of Protection:
  Artifacts, and the old possessive forms `Tawnos' Weaponry`/`Tawnos' Wand`
  -> `Tawnos's Weaponry`/`Tawnos's Wand`). Alias keys are `looseKey()`-derived
  (lowercase, whitespace-collapsed) and preserve apostrophes where the raw
  deck string has one -- the task's draft key list dropped apostrophes
  entirely for the two Tawnos' entries and for `naf's asp`; corrected to
  match what `looseKey()` actually produces.
- **Old Shandalar-manual naming**: the `original` pack uses the 1997 game
  manual's spellings for two cards ("Necropolis of Azaar", "Knights of the
  Rainbow Vale") where the real Scryfall/Astral-Cards names are "Necropolis
  of Azar" and "Rainbow Knights" (single 'a'; no "Vale" card exists at all --
  see Naming corrections below). `spells-of-the-ancients` already uses the
  real names verbatim. Aliased the manual spellings to the real names.
- **`Mons Goblin Raiders` (both packs)**: the deck files drop the
  apostrophe-s from the real name "Mons's Goblin Raiders" -- a 16th false
  positive of the same shape as the 15 above, found during Part 2 research
  (the card already exists in `CARD_DB` as `monss_goblin_raiders`). Fixed
  with an alias; no new `CARD_DB` entry needed.

### Naming corrections (pre-flight STOP conditions)

Two of the task's 5 "not in local pool, fetch live" card names don't resolve
to real Scryfall cards:

- **"Knights of the Rainbow Vale"** does not exist. The real card is
  **Rainbow Knights** (Astral Cards / PAST #9).
- **"Necropolis of Azaar"** does not exist. The real card is **Necropolis of
  Azar** (Astral Cards / PAST #5, single 'a' -- the double-a spelling is only
  used for the in-game wizard character/manual flavor text, never the card
  name).

Both are added under their real names; the task's given names survive only
as `ALIASES` keys for the `original` pack's manual-spelling deck strings (see
above). Verified via multiple independent Scryfall-page search hits per
name, not fabricated. Also discovered during this same research pass: "Mons
Goblin Raiders" (see above) was never actually missing.

### New `CARD_DB` entries (23, not 24 -- see Naming corrections)

All classified `effect:"STUB"` -- each has a real, unimplemented mechanic
(random selection, coin flips, or ability shapes this engine has no generic
handler for). Full oracle text populated; no handler logic added, per this
batch's data-only scope.

19 sourced directly from `scryfall/shandalar-card-pool.json` (exact-name
match, no re-fetch): `gem_bazaar`, `apprentice_wizard`, `white_mana_battery`,
`dwarven_warriors`, `goblin_polka_band`, `celestial_prism`,
`armageddon_clock`, `bottle_of_suleiman`, `faerie_dragon`, `prismatic_dragon`,
`power_struggle`, `call_from_the_grave`, `clockwork_avian`,
`argothian_pixies`, `elephant_graveyard`, `mijae_djinn`, `king_suleiman`,
`cyclone`, `dwarven_demolition_team`.

4 live-fetched from Scryfall (also present in the local pool JSON, just under
their real names rather than the task's given names -- see Naming
corrections): `rainbow_knights`, `necropolis_of_azar`, `aswan_jaguar`,
`ifh_biff_efreet`.

`ifh_biff_efreet`'s real name is "Ifh-Bíff Efreet" (accented í, Arabian
Nights). Kept the accented `name` field, matching the pre-existing precedent
of 6 other accented-name cards already in `CARD_DB` (Dandân, Juzám Djinn,
El-Hajjâj, Ghazbán Ogre, Khabál Ghoul, Junún Efreet); the `id` stays clean
ASCII (`ifh_biff_efreet`), which is why it -- like those 6 -- shows up as a
`validateCardIds()` warning. No vanilla or simple-keyword-only cards in this
batch: every card's text goes beyond a single already-implemented keyword
(several are `Flying` + an additional unimplemented ability), so all 23 are
`STUB`.

### Coverage (this batch's audit run, `report.json`/`report.md`)

| Stage | original | spells-of-the-ancients |
|---|---|---|
| Before (PR #355 baseline) | 95.7% | 96.1% |
| After Part 1 (matcher fixes only) | 97.4% | 98.4% |
| After Part 2 (+23 cards) | 99.7% | 99.8% |

Remaining gaps (Ragman, Zephyr Falcons, Whimsy, the 4 non-white Mana
Batteries, V. Enchantress, Deep Water, Abu Jafar) are out of this batch's
scope -- not in the task's given 24-card list, deferred to a future pass.

### Data-quality note (flagged, not fixed)

`CARD_DB`'s existing `nafs_asp` entry is named "Nafs Asp" (no apostrophe);
the real Oracle name is "Naf's Asp". Out of scope for this batch (would
change an existing entry, not add one); flagged for a future fix.

### Tests

**Vitest (8):** `tests/scenarios/enemy-deck-audit-missing-cards.test.js` --
id/name/duplicate/field-shape checks against the 23 new `CARD_DB` entries.

**Playwright (1 file x 2 projects):**
`tests/e2e/enemy-deck-audit-missing-cards.spec.ts` -- sandbox boot smoke
(no `EngineErrorOverlay`, valid `window.__duelState()`) on `chromium` and
`mobile-chrome`, confirming the 23 new entries didn't break duel init on
either screen.

### Status
COMPLETE

---

## A9 Upkeep-Trigger Batch 2 (11 cards) -- 2026-07-20

Fasting, Primordial Ooze, Psychic Allergy, Safe Haven, Takklemaggot, The
Abyss, Venarian Gold, Voodoo Doll, Cocoon, Season of the Witch, Worms of the
Earth. Second sub-batch closing the A9 upkeep-trigger bucket (first 13 landed
in PR #354, see `A9 Upkeep-Trigger Batch (13 cards)` above). `CARD_DB`: 686 ->
697.

### Implementation

```
src/data/cards.js              -- 11 new card entries
src/engine/DuelCore.js         -- upkeep cases, each-player-upkeep name checks,
                                   enchantments-idiom upkeep checks, ETB hooks
                                   in the "enchantCreature" case, activatedAbilities
                                   cases, END/CLEANUP-phase checks, performDraws
                                   hook, PLAY_LAND + zMove land-lock guards,
                                   a new pendingChoice kind + RESOLVE_CHOICE case
src/ui/duel/SafeHavenUpkeepModal.tsx
src/ui/duel/WormsOfTheEarthUpkeepModal.tsx
src/ui/duel/SeasonOfTheWitchUpkeepModal.tsx
src/ui/duel/PsychicAllergyUpkeepModal.tsx
src/ui/duel/upkeepChoiceRegistry.tsx  -- 4 new handlerKey entries
```

### Per-card notes

- **Fasting** -- three independent pieces: `upkeep:"fastingUpkeep"` (hunger
  counter + destroy-at-5, `c.upkeep` switch case); the draw-skip-for-2-life
  replacement is a sibling `else if` branch next to Island Sanctuary's own
  "always skips when in play" SIMPLIFICATION in the DRAW phase block; "when
  you draw a card, destroy this enchantment" is a single insertion point in
  `performDraws` (the actual choke point for every draw this engine performs
  -- Ancestral Recall's `cardHandlers.js` path is a pre-existing exception
  that bypasses `performDraws` entirely and was NOT routed through this hook;
  flagged as an observation, not fixed, per `CLAUDE.md`).
- **Primordial Ooze** -- static half reuses `KEYWORDS.MUST_ATTACK.id`
  verbatim (already-implemented `mustAttackEligible` handling, no new work).
  Upkeep half's `{X}` isn't freely chosen -- it's the counter count at the
  moment the choice is queued, so the human branch stores it on the queued
  choice (`payCost`, same idiom as `payToUntapSelf`'s `untapCost`) instead of
  a `numberChoice` sub-flow.
- **Psychic Allergy** -- ETB reuses the existing `jihadColorChoice`
  `pendingChoice` kind verbatim (it already generically "sets `chosenColor`
  on the source card"; the unused `chosenPlayer` field is harmless). Two
  independent upkeep effects: the opponent's-upkeep damage is a `c.name`
  check (blackVise/rackUpkeep's "fires only on a specific OTHER player's
  upkeep" shape); the controller's-own-upkeep sacrifice-unless-2-Islands is a
  bespoke `c.upkeep` switch case, same "auto-slice the first N" shape as
  Leviathan's `sacIslandsToUntapSelf`.
- **Safe Haven** -- `{2},{T}: exile target creature you control` is a new
  `activatedAbilities` case (`safeHavenExile`) that tracks every exiled iid
  on an `exiledIids` array (plural, unlike Tawnos's Coffin's singular
  `exiledCreatureIid`, since Safe Haven can exile several creatures across
  multiple activations before it's finally sacrificed). The upkeep choice
  returns all of them via a new `safeHavenUpkeep` `UPKEEP_CHOICE_HANDLERS`
  entry.
- **Takklemaggot** -- highest-complexity card in the batch. The -0/-1 counter
  on the enchanted creature's controller's upkeep uses the existing
  `c.enchantments?.find(e => e.name === "Takklemaggot")` idiom (Farmstead/
  Erosion/Curse Artifact), but directly mutates `toughness` (Wall of
  Tombstones' "change base toughness directly" idiom) rather than the
  P1P1/M1M1 pair `computeCharacteristics` reads, since -0/-1 only touches
  toughness; `counters.M0M1` is tracked alongside purely for display/tests.
  The death-triggered reattach-or-become-a-pinger sequence is the real new
  primitive: `zMove`'s existing generic aura-fall-off cascade (every Aura
  already falls into its controller's graveyard when its host leaves the
  battlefield) is extended with a Takklemaggot-specific hook
  (`takklemaggotDeathTrigger`, fires only when the host actually died --
  `tz === "gy"` -- not on bounce/exile) that opens a **new pendingChoice kind**
  (`takklemaggotReattachChoice`), created directly rather than via a
  triggered ability (same convention as Alchor's Tomb's `colorChoice` --
  Takklemaggot as an embedded `enchantments[]` record has no
  `triggeredAbilities` slot the `emitEvent`/`resolveTrigger` scan would ever
  find, since that scan only walks top-level battlefield permanents). The
  `RESOLVE_CHOICE` branch either reattaches it (a fresh `auraRecord` under
  the *original* controller, on the *chosen* creature's battlefield --
  control-transfer-on-return, same shape `rohgahhTapAndTransfer` already
  uses for `bf -> bf` control changes) or places it back on the battlefield
  as a plain permanent with `upkeep: "takklemaggotPingerUpkeep"` and a fixed
  `pingerVictim` field, read by that new `c.upkeep` switch case (unconditional
  on the permanent's own controller `w`, target is always `pingerVictim` --
  same "each player's upkeep, target != controller" shape as
  blackVise/rackUpkeep). The AI's answer to `takklemaggotReattachChoice`
  falls through to `useDuelController.ts`'s existing generic
  `pendingChoice` `options[0]` fallback (no new AI wiring needed, and
  `useDuelController.ts` is a protected file this batch didn't touch) -- the
  options array puts `'NONE'` (decline) first, so the AI always declines,
  matching the "AI never opts in" convention used elsewhere in this file.
- **The Abyss** -- "each player's upkeep, target is always `ns.active`" idiom
  (Copper Tablet/Storm World/Mana Vortex), no `w === ns.active` guard on the
  enchantment's own controller. "Of their choice" is auto-picked
  deterministically (least power, ties broken by battlefield order -- same
  convention as Drop of Honey's own "you choose" clause); "can't be
  regenerated" is a direct `zMove` (bypasses any regeneration shield, same
  idiom Drop of Honey/Elder Spawn already use for that exact clause).
- **Venarian Gold** -- ETB (tap + put X sleep counters on the *creature*) is
  a new branch inside the existing generic `"enchantCreature"` resolveEff
  case, same "mutate the just-attached record" idiom as Earthbind's
  post-attach hook just above it. The doesn't-untap-while-it-has-a-counter
  check extends the existing static `c.doesNotUntapNormally` flag check in
  the untap-step map with an `(c.counters?.SLEEP || 0) > 0` condition -- a
  new, reusable counter-gated variant of that idiom.
- **Voodoo Doll** -- upkeep pin-counter accumulation is a plain `c.upkeep`
  switch case; the end-step self-destruct-if-untapped check is a new small
  block in the `PHASE.END` transition. The `{X}{X},{T}` ability's X isn't
  freely player-chosen -- it's derived from the pin-counter count -- so
  rather than needing a new generalized counter-derived-X cost-parsing
  primitive (flagged as a possible STOP condition going in), it's
  implemented as one bespoke `activatedAbilities` case
  (`voodooDollPing`) that computes the generic cost inline from
  `card.counters.PIN` before the existing `canPay`/`payMana` calls -- same
  "compute a bespoke cost inline" idiom Pyramids' `destroyLandAura`/
  `preventLandDestructionOnce` case already uses.
- **Cocoon** -- ETB (tap + put three pupa counters on the *Aura itself*, not
  the creature) is a sibling branch to Venarian Gold's in the same
  `"enchantCreature"` case. `mod.enchantOwnOnly` is a new guard (parallel to
  the existing `mod.enchantWallOnly`) enforcing "enchant creature you
  control." The doesn't-untap check extends the same counter-gated idiom
  Venarian Gold introduced, but keyed off the *attached Aura's own* counter
  (`c.enchantments?.some(e => e.name === "Cocoon" && (e.counters?.PUPA || 0) > 0)`)
  instead of the creature's own counter -- the second half of that new
  reusable idiom. The upkeep effect (remove a pupa counter, or sacrifice +
  buff if it can't) reuses the same `c.enchantments?.find` idiom as
  Takklemaggot/Farmstead for the "remove a counter" branch; the sacrifice
  branch can't use `zMove` (Cocoon is an embedded `enchantments[]` record,
  not a top-level battlefield card zMove can find by iid) -- it strips the
  record from the host's `enchantments` array and pushes its `cardData` to
  graveyard directly, the same two-step the generic aura-fall-off cascade in
  `zMove` itself already performs.
- **Season of the Witch** -- upkeep sacrifice-unless-pay-2-life is a
  `sacrificeUnless_X`-shaped `c.upkeep` case substituting `hurt()`'s existing
  "pay life" idiom (Erosion's `PAY_1_LIFE` branch) for a mana cost. The
  end-step "destroy all untapped creatures that didn't attack" sweep is
  placed in `PHASE.CLEANUP` alongside Siren's Call's existing sweep of the
  identical shape (this engine settles combat-derived state like
  `turnState.attackedThisCombat` by the time CLEANUP runs, which is why
  Siren's Call's own sweep already lives there instead of in `PHASE.END`).
  SIMPLIFICATION: "couldn't attack" is limited to summoning sickness and
  Wall subtype, not every possible static "can't attack" effect.
- **Worms of the Earth** -- the land-lock static ("players can't play lands.
  Lands can't enter the battlefield") is two small guards: one in the
  `PLAY_LAND` reducer case (mirroring the existing gate-chain style there),
  and one at the very top of `zMove` (checked before the card is removed
  from its origin zone, so a blocked land simply stays put) -- `zMove` is
  confirmed to be the single choke point for every other zone-change path a
  land could reach the battlefield through in this engine (no fetch-a-land-
  to-battlefield effect exists yet), so these two sites are the complete
  surface area. The each-upkeep sacrifice-2-lands-or-take-5-damage-or-decline
  choice follows The Abyss's "each player's upkeep, target is always
  `ns.active`" idiom (SIMPLIFICATION: the oracle's "any player" narrows to
  "the player whose upkeep it is," matching this file's existing precedent
  for that exact wording elsewhere); AI never opts in (same convention as
  Magnetic Mountain/Tetravus).

### STOP conditions (all resolved without stopping)

- Takklemaggot's death-triggered reattachment: resolved via a new
  `pendingChoice` kind (see above) -- no generic-choice-system gap found.
- Voodoo Doll's counter-derived `{X}{X}` cost: resolved via an inline
  bespoke-cost `activatedAbilities` case (see above) -- no cost-parser gap
  found.
- Land-lock surface area: exactly 2 call sites (`PLAY_LAND` + `zMove`) --
  within the 1-2 site budget.
- Oracle-text-vs-Forge drift: none found: all 11 cards' Scryfall oracle text
  (verified against the local `scryfall/shandalar-card-pool.json` pool)
  matched the prompt's Forge-derived descriptions closely enough that no
  wording correction was needed.

### Tests

**Vitest (31):** `tests/scenarios/upkeep-counter-batch-a9-2.test.js` (10 --
Fasting, Primordial Ooze, Cocoon, Voodoo Doll: self-referential counter
accumulation), `upkeep-aura-and-eachplayer-batch-a9-2.test.js` (12 --
Takklemaggot, Venarian Gold, The Abyss, Worms of the Earth: aura-tied-to-
controller and each-player shapes, including 4 Takklemaggot sub-cases:
attach+upkeep, death-triggers-choice, decline-becomes-pinger-and-pings,
reattach-to-chosen-creature), `upkeep-choice-batch-a9-2.test.js` (9 -- Safe
Haven, Season of the Witch, Psychic Allergy: optional/mandatory choice
shapes).

**Playwright (1 file x 2 viewports, 4 cases):**
`tests/e2e/upkeep-batch-a9-2.spec.js` -- Safe Haven's optional-sacrifice
modal and Worms of the Earth's sacrifice-or-damage-or-decline modal, at
desktop and mobile viewports.

### Status
COMPLETE

---

## Giant Slug (1 card) -- 2026-07-20

`CARD_DB`: 697 -> 698.

**Oracle-text-vs-prompt drift:** the prompt's Forge-derived description
("Creature, `4G`, 4/4, subtype Slug") did not match Scryfall. The local pool
cache (`scryfall/shandalar-card-pool.json`) has the real printing: `{1}{B}`,
CMC 2, 1/1, black, Creature -- Slug, rarity C, from Chronicles. Implemented
against the pool-cache data per this project's oracle-text authority rule
(`CLAUDE.md` / License & Third-Party Provenance Policy) -- Forge is a pattern
reference only, never a stats authority.

**Pattern note:** this card establishes a named pattern worth reusing --
**delayed one-shot effect at a specific player's next upkeep**. Hazezon
Tamar's `pendingUpkeepTokens` was the first instance (create X tokens at
your next upkeep); Giant Slug's `pendingUpkeepLandwalk` is the second
(present a choice at your next upkeep). Both share the same shape: an array
of `{controller, sourceIid, ...}` entries queued at activation/ETB time,
drained in the `PHASE.UPKEEP` block filtered to `p.controller === ns.active`
so the effect fires exactly once, on the entering player's own next upkeep
-- not every upkeep, and not the opponent's. The next card needing "at the
beginning of your next upkeep, <do something>" should add a third sibling
array to this pair rather than re-deriving the shape from scratch.

### Implementation

```
src/data/cards.js      -- 1 new card entry (giant_slug), inserted
                           alphabetically between giant_badger/giant_turtle
src/engine/DuelCore.js -- pendingUpkeepLandwalk array (initial state, sibling
                           to pendingUpkeepTokens); giantSlugScheduleLandwalk
                           resolveEff case (sibling to hazezonTamarEtb);
                           PHASE.UPKEEP drain block (sibling to the Hazezon
                           Tamar block) that presents a basicLandTypeChoice;
                           RESOLVE_CHOICE's basicLandTypeChoice handler
                           extended with a grantsLandwalkEOT branch
```

### Notes

- **Scheduling** -- `{5}: <activated ability>` with no `T`/target/phase
  restriction, following the existing generic non-mana-activated-ability
  path (pay cost -> push to stack -> priority window -> `resolveEff`). No
  engine changes needed there; only a new `case` in the existing switch.
- **Choice presentation** -- reuses Phantasmal Terrain's `basicLandTypeChoice`
  `pendingChoice` kind and its generic `ChoiceModal` UI verbatim (zero new
  choice-UI machinery, per the prompt's constraint). Distinguished from
  Phantasmal Terrain's land-recolor use of the same `kind` by a
  `grantsLandwalkEOT` flag set only when Giant Slug's `PHASE.UPKEEP` drain
  creates the choice; `targetIid` points at Giant Slug itself (the creature
  gaining the keyword), not an enchanted land.
- **Landwalk grant** -- `eotBuffs: [...,{keywords:[kwId]}]`, the same shape
  Jump/Stone Giant's `grantFlyingEOT` already uses, so it expires naturally
  at `CLEANUP` alongside every other EOT keyword grant -- no bespoke
  expiry-tracking needed.
- **AI** -- no new heuristic added. `basicLandTypeChoice` already has no
  AI.js-specific branch; `useDuelController.ts`'s generic pendingChoice
  fallback (`choice.options[0].id`) already answers it when the AI opponent
  activates Giant Slug, same as it already does for Phantasmal Terrain. This
  matched a pre-flight STOP condition in the prompt -- checked, no gap found.
- **Holy Ground interaction** -- checked: `layers.js`'s Holy Ground
  suppression (`WALK_KW_IDS` removed in Layer 6 at `MAX_SAFE_INTEGER`
  timestamp) applies to every landwalk keyword regardless of source
  (static, `eotBuffs`, or otherwise), so the eotBuffs-granted keyword is
  suppressed correctly with zero special-casing. This matched the prompt's
  other pre-flight STOP condition -- checked, no gap found.
- **Set-aside claim corrected** -- this card was previously deferred from an
  earlier batch on the claim that no delayed/scheduled-upkeep infrastructure
  existed for it. That claim was incorrect (`pendingUpkeepTokens` already
  covered the shape); see `docs/CURRENT_SPRINT.md` for the corrected record.

### Tests

**Vitest (5):** `tests/scenarios/giant-slug.test.js` -- activation schedules
`pendingUpkeepLandwalk` with no immediate effect; a `basicLandTypeChoice` is
requested at the activating player's next upkeep; resolving it grants the
correct landwalk keyword via `eotBuffs`; the grant expires by the next
turn's upkeep; the pending entry does not resolve on the opponent's upkeep
(confirms the `p.controller === ns.active` filter).

**Playwright:** none -- no new modal shape (reuses `basicLandTypeChoice`'s
existing `ChoiceModal`).

### Status
COMPLETE

---

## A9 Upkeep-Restricted Activated-Ability Batch (5 cards) -- 2026-07-21

`CARD_DB`: 698 -> 703.

Closes the A9 non-legendary gap for "activate only during your upkeep"
**activated abilities** -- distinct from the upkeep **triggers** covered by
the A9 Upkeep-Trigger batches (`docs/MECHANICS_INDEX.md`, batches 1 and 2)
and Giant Slug's delayed-choice activation above. Cards: Dwarven Weaponsmith,
Hell's Caretaker, Life Matrix, Mirror Universe, Tolaria.

### Two reusable patterns from this batch

- **`anyUpkeepOnly` gate flag** (`src/engine/DuelCore.js`, sibling to the
  existing `myUpkeepOnly` gate) -- "Activate only during any upkeep step"
  (Tolaria), as opposed to `myUpkeepOnly`'s "Activate only during your
  upkeep" (Dwarven Weaponsmith, Hell's Caretaker, Life Matrix, Mirror
  Universe). `anyUpkeepOnly` checks only `s.phase !== PHASE.UPKEEP`, with no
  `s.active` constraint -- the same each-player-upkeep idiom already used by
  Copper Tablet/Storm World/Mana Vortex's triggered abilities, applied here
  to an *activation* gate for the first time.
- **Life Matrix's granted-ability combination** -- not a new idiom on its
  own, but the first card to combine two existing ones in a single effect:
  the Regeneration Aura's `c.activated || {...}` grant-if-none-present
  convention (only grants the ability if the target has no `activated`
  field yet; does not overwrite an existing one) with the counter-cost regen
  idiom (`Scavenging Ghoul`'s `CORPSE` counter / Triskelion's convention),
  here using a `MATRIX` counter. Two `resolveEff` cases: `grantMatrixCounterRegen`
  (Life Matrix's own ability, grants the counter + the ability) and
  `matrixRegen` (the granted ability itself, resolved against whichever
  creature bears it).

### Implementation

```
src/engine/DuelCore.js         -- anyUpkeepOnly gate (sibling to myUpkeepOnly);
                                   6 new resolveEff cases: dwarvenWeaponsmithCounter,
                                   hellsCaretakerReanimate, grantMatrixCounterRegen,
                                   matrixRegen, exchangeLifeTotals, removeBandingEOT;
                                   applyHellsCaretakerReturn helper (sibling to
                                   applyRegrowthCreatureReturn, returns to "bf" not
                                   "hand"); RESOLVE_CHOICE gyCardChoice dispatcher
                                   extended with a hellsCaretakerReanimate mode branch
src/hooks/useDuelController.ts -- ACTIVATE_TARGET_EFFECTS extended with
                                   dwarvenWeaponsmithCounter, grantMatrixCounterRegen,
                                   exchangeLifeTotals, removeBandingEOT;
                                   PLAYER_TARGETABLE_ABILITY_EFFECTS extended with
                                   exchangeLifeTotals (Mirror Universe -- "target opponent")
src/data/cards.js              -- 5 new card entries appended in a batch block
                                   at the end of CARD_DB (dwarven_weaponsmith,
                                   hells_caretaker, life_matrix, mirror_universe, tolaria)
```

### Notes

- **Dwarven Weaponsmith** -- `{T}, Sacrifice an artifact: Put a +1/+1
  counter on target creature.` Cost `T,sacArt` and the `dwarvenWeaponsmithCounter`
  effect reuse existing idioms verbatim (Ashnod's Transmogrant's cost shape,
  a plain `P1P1` counter bump like the Scavenging Ghoul family).
- **Hell's Caretaker** -- `{T}, Sacrifice a creature: Return target creature
  card from your graveyard to the battlefield.` Reuses the `regrowthCreature`
  /`gyCardChoice` mechanism (Adun Oakenshield), redirected to "bf" instead of
  "hand" via a new `applyHellsCaretakerReturn` helper. RULING (2018-03-16):
  Hell's Caretaker can be the creature sacrificed to pay its own cost, but
  can never target itself -- its own `iid` is excluded from eligible targets
  unconditionally in the `hellsCaretakerReanimate` case, independent of
  whether it happened to be the sacrificed creature. Because targets for a
  costed ability are chosen on resolution (after the sacrifice cost is
  already paid), a creature sacrificed to activate Hell's Caretaker is
  itself a legal target of its own resolution -- this is correct CR-706-era
  targeting order, not a bug, and is covered explicitly by a test.
- **Life Matrix** -- see "Two reusable patterns" above.
- **Mirror Universe** -- `{T}, Sacrifice Mirror Universe: Exchange life
  totals with target opponent.` New `exchangeLifeTotals` effect; no prior
  life-exchange effect existed, but both halves are precedented (the
  `jovialEvil`/`revealHand` `tgt === 'p' || tgt === 'o' ? tgt : opp` player-target
  resolution idiom, and the `T,sac` self-sacrifice cost shape from Strip
  Mine/Black Lotus). No "can't lose life" prevention system exists anywhere
  in this engine yet, so none was added for this card.
- **Tolaria** -- `{T}: Add {U}.` / `{T}: Target creature loses banding and
  all "bands with other" abilities until end of turn. Activate only during
  any upkeep step.` Dual-ability land, same shape as Strip Mine (`produces`
  for the mana half, a single `activated` field for the second ability) --
  `isLegendary`/`isLand` both key off the generic `type` string, so
  `"Legendary Land"` needed no engine changes. `removeBandingEOT` is an
  exact mirror of the pre-existing `removeFlying` case, targeting `BANDING`
  instead of `FLYING` (this engine implements banding as the single combined
  `BANDING` keyword per CR 702.22; no card in this pool grants "bands with
  other" separately, so stripping `BANDING` is the complete implementation
  at this engine's granularity).
- **OBSERVATION, fixed on 2026-12-25 (COMBAT-1)** -- while implementing
  `removeBandingEOT`, found that `layers.js`'s Layer 6 pass filters with
  `e.layer === 6` (number), but both `removeBandingEOT` and the pre-existing
  `removeFlying` case set `layerDef.layer` to the *string* `'6'`, so the
  pushed `removeKeywords` effect never matches that filter and is silently
  dropped by `computeCharacteristics`. This means the keyword-removal these
  two cases log as happening does not currently take effect when queried
  through `hasKw(card, kw, state)`. `removeFlying`'s only consumer (Radjan
  Spirit) has no prior test asserting the keyword is actually gone, so this
  predates this batch. `layers.js` is a protected file and out of scope for
  this prompt -- logged in comments at both case sites in `DuelCore.js`
  rather than fixed; the Vitest coverage below asserts the `eotBuffs` shape
  produced (matching the established, if currently inert, idiom) rather than
  the buggy `hasKw` outcome.
- **UI click-routing gap for dual-ability lands (Tolaria, and pre-existing
  Strip Mine)** -- also found, also not fixed (`DuelScreen.tsx`/
  `DuelScreenMobile.tsx` click routing was not in this prompt's scope):
  clicking an untapped land with both `produces` and a singular non-mana
  `activated` ability always taps it for mana on both desktop
  (`isLand(card) && !card.tapped` short-circuits before `card.activated` is
  ever checked) and mobile (`LandPip`'s `handleLandTap` has the same
  mana-first shortcut). There is currently no click path to a dual-ability
  land's second ability on either screen. The Playwright coverage below
  exercises Tolaria's mana ability via a real click and its banding-removal
  ability via the sandbox's documented `__duelDispatch` escape hatch.

### Tests

**Vitest (17):**

`tests/scenarios/a9-upkeep-activated-batch.test.js` (13) -- Dwarven
Weaponsmith (activates during upkeep/sacrifices an artifact/puts a counter;
`myUpkeepOnly` gate rejection outside upkeep; generic `sacArt` pre-flight
rejection with no artifact available); Hell's Caretaker (2+ eligible
`gyCardChoice` targets including the just-sacrificed creature;
auto-resolves with exactly 1 eligible target; cannot target itself even when
it was the sacrificed creature; `myUpkeepOnly` gate rejection); Mirror
Universe (sacrifices itself and exchanges life; defaults target to opponent
with no explicit target; `myUpkeepOnly` gate rejection); Tolaria (`{T}: Add
{U}` works at any time; banding-removal works during the opponent's upkeep,
confirming `anyUpkeepOnly` differs from `myUpkeepOnly`; banding-removal
rejected outside any upkeep step).

`tests/scenarios/life-matrix.test.js` (4) -- grants the counter + ability to
a creature with none; does not overwrite an existing activated ability;
activating the granted `matrixRegen` ability removes a counter and sets
`regenerating:true`; Life Matrix's own ability is gated to `myUpkeepOnly`.

**Playwright (1 file x 2 viewports, 4 cases):**
`tests/e2e/a9-upkeep-activated-batch.spec.js` -- Dwarven Weaponsmith's
real click-driven activate/target UI flow (select the creature, click the
target, confirm, resolve, counter applied); Tolaria's mana-tap path via a
real click plus its banding-removal path via `__duelDispatch` (see the UI
click-routing gap note above), at desktop and mobile viewports.

### Status
COMPLETE

---

## Batch: Enemy Deck Audit Coverage (6 cards) -- 2026-07-23

Follow-up to "Batch: Enemy Deck Audit -- Missing Cards -- 2026-07-20" above,
which explicitly deferred 8 remaining unmatched deck-file names as out of
its scope: Ragman, Zephyr Falcons, Whimsy, the 4 non-white Mana Batteries,
V. Enchantress, Deep Water, Abu Jafar.

### Alias-only fixes (no new `CARD_DB` entry needed)

4 of the 8 names were false positives of the same shape `analyze.mjs`'s
`ALIASES` table already handles elsewhere in the file -- the real card
already existed in `CARD_DB`, just under a different spelling than the deck
file uses:

- `Ragman` (deck file) -> `Rag Man` (`CARD_DB` id `rag_man`)
- `Zephyr Falcons` (deck file, plural) -> `Zephyr Falcon` (id `zephyr_falcon`)
- `Abu Jafar` (deck file, no apostrophe) -> `Abu Ja'far` (id `abu_jasfar`)
- `V. Enchantress` (deck file abbreviation) -> `Verduran Enchantress` (id
  `verduran_enchantress`)

Fixed with 4 new `ALIASES` entries in `tools/enemy-deck-audit/analyze.mjs`;
no `CARD_DB` changes.

### New `CARD_DB` entries (6)

All classified `effect:"STUB"`, sourced from `scryfall/shandalar-card-pool.json`
(exact-name match, no re-fetch needed):

- `black_mana_battery`, `blue_mana_battery`, `green_mana_battery`,
  `red_mana_battery` -- color siblings of the pre-existing
  `white_mana_battery` (Fourth Edition). Identical charge-counter mana
  ability, one per color.
- `whimsy` (Astral Cards / PAST) -- `{X}{U}{U}` sorcery, "Play X random fast
  effects." Random-effect-list mechanic this engine has no generic handler
  for, same class as the prior batch's Power Struggle/Faerie Dragon.
- `deep_water` (The Dark) -- `{U}{U}` enchantment, `{U}`: lands you tap
  produce {U} instead of their normal color until end of turn. No existing
  mana-type-override handler.

`CARD_DB`: 703 -> 709.

### Coverage (this batch's audit run)

| Stage | original | spells-of-the-ancients |
|---|---|---|
| Before (2026-07-20 batch's end state) | 99.7% | 99.8% |
| After this batch | 100% | 100% |

Both packs now report full coverage. Prismatic Dragon, the one card the
originating task expected to remain permanently deferred/unmatched, was
already resolved by the 2026-07-20 batch (it's pool-sourced and was added
there) -- so there was no remaining gap once this batch's 6 cards + 4
aliases landed.

### Known issues found, not fixed

See `docs/CURRENT_SPRINT.md` -- Known open issues for the full list. Running
`test:targeted -- @engine` for this batch surfaced a wider set of
pre-existing test failures than the two (`OUB-24`, `SAC-21`) already flagged
by the originating task -- confirmed via a clean-checkout comparison to be
unrelated to this batch (same failures reproduce on `main` with none of this
batch's changes applied). Also re-confirmed the pre-existing
`validateCardIds()` diacritic/apostrophe bug (flagged, not fixed, in the
2026-07-20 batch) now additionally covers `hells_caretaker` (added
2026-07-21, after that bug was first flagged).

### Tests

**Vitest (5):** `tests/scenarios/enemy-deck-audit-stub-batch.test.js` -- the
6 new ids exist with `effect:"STUB"`; no duplicate ids in `CARD_DB`;
`makeCardInstance()` constructs each without throwing;
`validateCardIds()` raises no new warnings for the 6 new ids; running
`tools/enemy-deck-audit/analyze.mjs` reports 100% coverage with an empty
`missingCardFrequency` on both packs.

**Playwright:** none (data-only change, no UI surface).

### Status
COMPLETE

---

## Legendary Creatures Batch 5: Rampage Keyword -- 2026-07-28

**4 of 4 scoped cards shipped, no deferrals.** Introduces the Rampage
keyword and its first 4 cards: Chromium ({2}{W}{W}{U}{U}{B}{B}, Elder
Dragon, 7/7, flying + rampage 2), Marhault Elsdragon ({3}{R}{R}{G}, Elf
Warrior, 4/6, rampage 1), Hunding Gjornersen ({3}{W}{U}{U}, Human Warrior,
5/4, rampage 1), Gabriel Angelfire ({3}{G}{G}{W}{W}, Angel, 4/4, upkeep
choice of flying/first strike/trample/rampage 3).

**Rampage N -- `Whenever this creature becomes blocked, it gets +N/+N until
end of turn for each creature blocking it beyond the first.`** New
`KEYWORDS.RAMPAGE` entry (`classic:true, modern:false`, Legends-era, never
reprinted -- same era classification as `MUST_ATTACK`/`BANDING`/`LANDWALK`/
`FEAR`/`LURE`), plus a `rampage: N` card-data field storing the magnitude
(same storage shape as `PROTECTION`'s `protection: [...]` array). Resolved
generically, once per combat, in `DuelCore.js`'s `advPhase()` at the
`COMBAT_BLOCKERS` -> `COMBAT_AFTER_BLOCKERS` transition -- an inline scan
over `s.attackers` gated on `hasKw(att, KEYWORDS.RAMPAGE.id)`, immediately
after the existing `MUST_ATTACK` auto-declare block and using the same
keyword-driven-inline-scan idiom (not a named per-card trigger, since every
Rampage creature uses identical math parameterized only by its magnitude).
Blocker count is read from `s.blockers` (blocker iid -> attacker iid map)
via `Object.values(s.blockers).filter(a => a === attId).length`; bonus is
`rampageN * (blockerCount - 1)`, applied through the existing `eotBuffs`
`{power, toughness}` bucket (expires at CLEANUP, same as every other
until-end-of-turn pump in this file). `hasKw()` (not a raw `keywords` array
check) is used specifically so Gabriel Angelfire's `eotBuffs`-granted
Rampage is detected identically to a statically-keyworded card.

**Chromium -- `sacrifice this creature unless you pay {W}{U}{B}`.** New
`sacrificeUnless_WUB` case in the `switch (c.upkeep)` chain, copying the
exact shape of `sacrificeUnless_RGW`/`UBR`/`BRG` (Palladia-Mors/Nicol Bolas/
Vaevictis Asmadi, Legendary Creatures Batch 3). Inherits the same documented
mana-burn-first behavior as those three siblings: `burnMana()` runs
unconditionally for both players at the top of every `advPhase()` call,
including the same call that processes the `UNTAP` -> `UPKEEP` transition's
upkeep effects, so any mana pre-loaded before the transition is always wiped
before this case's affordability check runs. In practice this means the tax
is never actually payable through the normal upkeep transition for any of
these four cards -- an existing, protected-file (`DuelCore.js`) behavior,
not something this batch introduced or was asked to fix. Regression-tested
the same way Batch 3 tests it: sacrificed by default, and still sacrificed
even with `{W}{U}{B}` pre-loaded (documents the mana-burn-first ordering
rather than asserting an unreachable "kept, mana paid" scenario).

**Gabriel Angelfire -- `At the beginning of your upkeep, choose flying,
first strike, trample, or rampage 3. Gabriel Angelfire gains that ability
until your next upkeep.`** SIMPLIFICATION: "until your next upkeep" is
approximated as "until end of turn" via `eotBuffs` (cleared at CLEANUP) --
the same simplification already established for that exact oracle wording
on Erhnam Djinn and Xenic Poltergeist. No manual removal of a prior grant is
needed: `eotBuffs` are wiped for both players every CLEANUP, which always
happens before this creature's own next upkeep can occur. AI (`'o'`)
auto-grants rampage 3 unconditionally (no UI needed for the opponent); human
(`'p'`) is queued via a new `gabrielAngelfireUpkeep` entry in
`UPKEEP_CHOICE_HANDLERS`, resolving `action.choice` (`'flying'` |
`'first_strike'` | `'trample'` | `'rampage_3'`) into the matching `eotBuffs`
grant (the first three grant a bare `{keywords:[...]}`; `rampage_3` also
carries a sibling `rampageBonus: 3` field, read by the Rampage combat scan
above in preference to a static `rampage` value). Card data's static
`keywords` array is intentionally empty -- the card only ever has an ability
temporarily, via the upkeep choice, so listing First Strike/Trample
statically would misrepresent it (Scryfall's `keywords` metadata field lists
every keyword *mentioned in the oracle text*, not permanent
characteristics).

**UI (new upkeep-choice modal):** `GabrielAngelfireUpkeepModal.tsx` -- new
file, modeled structurally on `LandPickerUpkeepModal.tsx` (same
`popover-overlay`/`popover-content` shell, one button per option) but with 4
fixed options instead of a dynamic land list; kept as a separate component
rather than extending `LandPickerUpkeepModal` since that component is
land-specific (Island styling) and already shared by Serendib Djinn/Mana
Vortex. Registered in `upkeepChoiceRegistry.tsx`'s `UPKEEP_CHOICE_MODALS`
map (both `DuelScreen.tsx` and `DuelScreenMobile.tsx` already read this
registry generically) -- no screen-file changes, so this batch cannot affect
any existing desktop or mobile behavior beyond the new modal itself.

No legend-rule work needed -- `checkLegendRule()`/`isLegendary()` are
generic, driven by the `type` string containing `"Legendary"`; all 4 new
cards need nothing beyond the `type:"Legendary Creature"` string already
used by every other legendary creature in `cards.js`.

Closes 4 more of A9's legendary-creature count: 38 of 55 (34 before this
batch: 21 from Batch 1+2, 6 from Cleanup, 3 from Batch 3, 4 from Batch 4;
plus these 4); see `docs/ROADMAP.md` A9 for the remaining backlog.

**Tests:**
- Vitest: `tests/scenarios/legendary-creatures-batch-5-rampage.test.js` (8:
  3 Rampage combat-math cases [no bonus on a single block, Marhault's
  double-block +1/+1 with CLEANUP expiry, Chromium's triple-block +4/+4], 2
  Chromium upkeep-tax cases [sacrificed by default, still sacrificed with
  pre-loaded mana], 2 Gabriel Angelfire cases [AI auto-grant + a subsequent
  double-block, human upkeep-choice queuing + all 4 `UPKEEP_CHOICE_RESOLVE`
  branches], 1 legend-rule sanity check using two Chromiums).
- Playwright: `tests/e2e/legendary-creatures-batch-5-rampage.spec.js` (1
  file x 2 viewports, styled after `tests/e2e/upkeep-batch-a9.spec.js`'s
  `seedAndReachUpkeep` + explicit `test.use({viewport})` `runSuite` pattern
  -- desktop 1280x800 and mobile 390x844 both exercised directly by the spec
  itself, not by `playwright.config.js`'s `mobile-chrome` `testMatch`
  allowlist, avoiding the exact gap flagged in "Legend Rule / Legendary
  Creatures Mobile Spec Gap" above. Covers Gabriel Angelfire's upkeep modal
  rendering and all 4 option buttons resolving to the correct `eotBuffs`
  entry. Chromium/Marhault Elsdragon/Hunding Gjornersen and the Rampage
  combat math itself are engine-only -- no new UI surface -- so they're
  covered only by the Vitest file, per the same convention documented in
  Legendary Creatures Batch 4's Playwright entry above.).

### Status
COMPLETE -- 4 of 4 cards shipped

---

## Batch: Damage Prevention/Redirect 1+2 (12 cards) -- 2026-07-28

Closes 12 of the A9 damage-prevention/redirect bucket's 22 non-legendary
cards: Horn of Deafening, Subdue, Feint, Reverberation, Indestructible Aura,
Silhouette, Kry Shield, Maze of Ith, Glyph of Destruction, Dark Sphere, Nova
Pentacle, Telekinesis. Rasputin Dreamweaver was excluded (Legendary Creature,
belongs in the legendary sub-track). `CARD_DB`: 713 -> 725.

### New per-creature flags (`src/engine/DuelCore.js`)

- `preventAllDamageToThisTurn` -- recipient-side, any source, this turn.
  Checked at the top of `dmgWithShield()` (combat damage) and in
  `hurtCreature()` (non-combat damage). Backs Indestructible Aura,
  Silhouette, Maze of Ith (damage *to* the untapped attacker), and Glyph of
  Destruction.
- `preventAllDamageByThisTurn` -- source-side, any recipient, this turn.
  Checked at the top of `hurt()` and `hurtCreature()` via a source-card
  lookup on `meta.sourceIid`. Backs Kry Shield's "ALL damage" scope (broader
  than the pre-existing combat-only `preventCombatDamageDealt` flag, which
  Kry Shield also sets alongside it so the ~14 existing combat checkpoints
  keep working unchanged).

Both flags are cleared at `CLEANUP` alongside the pre-existing
`damageShield`/`preventCombatDamageDealt` reset, whether or not they were
consumed.

### New shield modes (`hurt()`'s exact-source `chosenSourceIid` branch)

- `preventHalf` (Dark Sphere) -- prevents `Math.floor(amt / 2)`; the
  remainder re-enters `hurt()` and applies normally.
- `redirectToCreature` (Nova Pentacle) -- redirects the full amount to a
  creature (via `hurtCreature()`) instead of the player. Threaded through
  `resolveDamageShieldChoice`'s new 5th `redirectToCreatureIid` parameter and
  the `RESOLVE_DAMAGE_SHIELD_CHOICE` reducer case, both of which now carry
  `redirectToCreatureIid` in the shield entry when set.
- `redirectInstead` (Reverberation) -- **not** the pre-existing `redirect`
  mode (Eye for an Eye), which deals the primary damage to the original
  target *and* an equal amount to the source's controller (that card's own
  "also" wording). Reverberation's oracle text says "instead" -- the original
  target takes zero, only the source's controller is damaged -- so it needed
  a distinct mode rather than reusing `redirect` verbatim.

Reverberation's shield entry is pushed to **both** players'
`turnState.damageShields`, since which player the targeted sorcery ends up
damaging isn't known until it resolves; only the matching side's `hurt()`
call ever consumes its own entry (each side has an independent array entry,
so this is not a double-consumption risk even if a future "each player"
sorcery were targeted).

### Other new fields

- `destroyAtNextEnd` (Glyph of Destruction) -- delayed-destroy flag, sibling
  to the pre-existing `returnToHandNextEnd`, checked in the same
  `PHASE.END` loop (`zMove(...,'gy')` instead of `'hand'`).
- `untapStepsSkipRemaining` (Telekinesis) -- countdown field, sibling to the
  pre-existing single-use `skipNextUntap`, checked/decremented in the same
  untap-phase computation in `advPhase()`. Set to `2`; decrements by 1 each
  of the controller's own untap steps while `> 0`, pre-empting the normal
  untap exactly like `skipNextUntap` does.

### Simplifications

- **Silhouette** ("If a spell or ability that targets that creature would
  cause a source to deal damage to that creature this turn, prevent that
  damage") shares Indestructible Aura's `preventAllDamageToTarget` case
  verbatim, approximated as "all damage to it this turn" -- tracking
  targeting provenance through to the damage event has no existing
  mechanism in this engine. Same class of simplification as the
  Erhnam Djinn/Xenic Poltergeist "until your next upkeep" -> "until end of
  turn" precedent.
- **Nova Pentacle** (replaced by a real choice on 2026-12-25, COMBAT-1: "dealt to target creature of an opponent's choice")
  auto-picked the first creature on the opponent's battlefield -- no
  "opponent chooses a target for my spell" UI exists anywhere in this
  codebase (same convention as `sacArt`/`sacCre`'s no-picker auto-decide).

### Reused without modification

- Horn of Deafening reuses the existing `preventCombatDamageDealtTarget`
  case (Lady Evangela) verbatim.
- Dark Sphere reuses the existing `chooseDamageShieldSource` case verbatim
  -- only `damageShieldMode:"preventHalf"` on the card data plus the new
  `preventHalf` consumption branch in `hurt()` were needed.

### Targeting allowlists (`src/hooks/useDuelController.ts`)

`preventCombatDamageDealtPumpByCMC` (Subdue), `feintTapBlockersPreventDamage`
(Feint), `preventAllDamageToTarget` (Indestructible Aura/Silhouette),
`glyphOfDestructionPumpPreventDestroy` (Glyph of Destruction), and
`telekinesisTapPreventUntapSkip` (Telekinesis) were added to
`EXPLICIT_TARGET_EFFECTS` + `CREATURE_ONLY_TARGET_EFFECTS` (cast-time spell
effects). `kryShieldPreventAndPump` (Kry Shield) and `mazeOfIthUntapAndPrevent`
(Maze of Ith) were added to `CREATURE_ONLY_TARGET_EFFECTS` +
`ACTIVATE_TARGET_EFFECTS` only (activated abilities, not top-level spell
effects -- matching `preventCombatDamageDealtTarget`'s existing precedent,
which is likewise absent from `EXPLICIT_TARGET_EFFECTS`).
`reverberateSorceryRedirect` (Reverberation) needed its own
`EXPLICIT_TARGET_EFFECTS` entry (so `needsAnyTarget()` enters the cast
flow's targeting step at all -- a stack-only target has no other route in)
plus a `needsStackTarget()` branch, mirroring `colorLace`'s existing
double-registration for the same reason. No `DuelScreen.tsx`/
`DuelScreenMobile.tsx` changes -- every new effect reuses the existing
generic click-a-creature-target flow or the existing
`pendingDamageShieldChoice` modal.

### Tests

**Vitest (23):** `tests/scenarios/damage-prevention-batch-1-2.test.js` --
one `describe` block per card (Feint, Reverberation, Indestructible Aura,
Kry Shield, Maze of Ith, Glyph of Destruction, and Telekinesis each split
across 2+ `it()` cases for their multi-step coverage), plus a CLEANUP-reset
case and a flag-isolation regression case.

**Playwright (8, chromium only):**
`tests/e2e/damage-prevention-batch-1-2.spec.js`, styled after
`legendary-creatures-batch-3.spec.js` (engine-only `page.evaluate` +
`duelReducer` cases, no UI click-flow -- this batch adds no new UI surface,
only data-only Set membership changes to already-existing generic flows).
Covers Horn of Deafening/Kry Shield/Maze of Ith activation and
Subdue/Feint/Telekinesis casting each resolving correctly end-to-end, plus
Dark Sphere/Nova Pentacle each opening the existing damage-shield picker and
completing with the correct new mode.

### Status
COMPLETE -- 12 of 22 non-legendary cards in the A9 damage-prevention/redirect
bucket shipped. Remaining 6 (Bronze Horse, Enchanted Being, Demonic Torment,
Wall of Putrid Flesh, Wall of Shadows, Wall of Vapor) shipped in sub-batch 3;
the final 4 (Al-abara's Carpet, Scarecrow, Whippoorwill, Marble Priest)
shipped in batch 4 (see below). Rasputin Dreamweaver tracks separately
in the legendary-creature sub-track (38/55).

---

## Batch: Damage Prevention/Redirect 3 (6 cards) -- 2026-07-29

Closes the final 6 of the A9 damage-prevention/redirect bucket's 22
non-legendary cards: Bronze Horse, Enchanted Being, Demonic Torment, Wall of
Putrid Flesh, Wall of Shadows, Wall of Vapor. All 6 are static abilities on
vanilla creatures or a single Aura -- no new UI, targeting registration, or
activated ability needed. `CARD_DB`: 725 -> 731.

### New per-creature flags (`src/data/cards.js` / `src/engine/DuelCore.js`)

- `preventDamageFromEnchanted` (`'combat'` or `'all'`) -- recipient can't be
  dealt damage by a creature with an Aura attached ("enchanted creature").
  Enchanted Being uses `'combat'` (checked only in `resolveCombat`'s
  `staticDamagePrevented` helper); Wall of Putrid Flesh uses `'all'` (checked
  there too, plus a second non-combat check in `hurtCreature()` since its
  scope is broader than combat).
- `preventDamageFromBlocked` -- recipient can't be dealt damage by the
  specific creature it's blocking (`recipient.blocking === source.iid`).
  Backs Wall of Shadows and Wall of Vapor. Combat-only (no `hurtCreature()`
  counterpart needed -- a creature that isn't blocking anything has no
  "the creature it's blocking" to compare against).
- `preventDamageFromTargetingSpellsIfOtherCreature` -- recipient can't be
  dealt damage by a targeted spell (`meta.sourceType === 'spell'`) as long as
  its controller controls another creature. Backs Bronze Horse. Checked only
  in `hurtCreature()` (spells never deal combat damage), gated on a live
  battlefield scan (`state[side0].bf.some(c => c.iid !== targetIid && isCre(c))`)
  each time, not a cached flag -- correctly re-evaluates as the controller's
  board state changes.

### New Aura `mod` fields (`src/data/cards.js`)

- `mod.cantAttack` -- enchanted creature can't attack. Checked in the
  `DECLARE_ATTACKER` reducer case (`c.enchantments?.find(e => e.mod?.cantAttack)`),
  immediately before the pre-existing Brainwash `mod.cantAttackUnlessPay`
  check (same convention, unconditional block instead of a payable tax).
  Backs Demonic Torment.
- `mod.preventCombatDamageBySelf` -- enchanted creature's own combat damage
  is prevented (source-side, checked via `source.enchantments` in
  `staticDamagePrevented`, symmetric with the recipient-side
  `preventDamageFromEnchanted` checks above). Also backs Demonic Torment,
  alongside `mod.cantAttack` -- the enchanted creature can still be
  declared as a blocker, but its own damage to the attacker it blocks is
  suppressed while damage dealt *to* it is unaffected.

### `staticDamagePrevented` helper (`src/engine/DuelCore.js`, `resolveCombat`)

A single `(recipient, source) => boolean` closure covers all three
prevention shapes above, checked once per attacker/blocker pairing at all
14 existing damage-application call sites in `resolveCombat` (7 first-strike
pass, 7 regular pass -- mirroring the pre-existing `preventCombatDamageDealt`/
gaseous-form gating already present at each site). Adapted from
Card-Forge/forge, GPL-3.0. See THIRD_PARTY_NOTICES.md.

### `hurtCreature()` -- two new non-combat checks

Inserted between the existing Kry Shield (`preventAllDamageByThisTurn`)
block and `consumeCreatureDamageShields`: Wall of Putrid Flesh's `'all'`-scope
enchanted-creature check (mirrors the combat-side check for non-combat
sources), and Bronze Horse's targeting-spell check. Both are `meta`-gated
(`meta?.sourceIid` / `meta?.sourceType === 'spell'`) the same way the
pre-existing Kry Shield check is.

### Simplifications

- **Wall of Shadows** ("can't be the target of spells that can target only
  Walls or of abilities that can target only Walls") has no interaction in
  this codebase -- no spell or ability anywhere in `cards.js` targets "only
  Walls" (confirmed via search). Carried in `text` for oracle fidelity only,
  same convention as other no-op-in-this-engine clauses noted elsewhere in
  `cards.js`.

### Tests

**Vitest (19):** `tests/scenarios/damage-prevention-batch-3.test.js` -- one
`describe` block per card (Bronze Horse x3, Enchanted Being x4, Demonic
Torment x4, Wall of Putrid Flesh x4, Wall of Shadows x2, Wall of Vapor x2),
covering each prevention firing correctly, its scope boundary (combat vs.
non-combat, or a live board-state re-check), and a negative case
demonstrating the flag doesn't over-fire. The Wall of Shadows/Vapor
"different creature" negative case uses a banding (CR 702.22h) setup --
two attackers sharing a `bandId` so a wall recorded as blocking only one of
them is treated as an effective blocker of both -- since a non-banded
single block pairing always has `recipient.blocking === source.iid` by
construction, banding is the only way to reach the negative branch through
`resolveCombat`'s real pairing logic.

**Playwright (6, chromium only, x2 viewports = 12 executions):**
`tests/e2e/damage-prevention-batch-3.spec.js`, styled after
`damage-prevention-batch-1-2.spec.js` (`page.evaluate` + dynamic-import
`resolveCombat`/`hurtCreature`/`duelReducer` calls, no UI click-flow -- this
batch adds no new UI surface). One case per card confirming its core
prevention fires correctly end-to-end via the real reducer, run at both
1280x800 and 390x844 via `test.use({viewport})` in the same spec.

### Status
COMPLETE -- all 6 sub-batch 3 cards shipped; the A9 damage-prevention/redirect
bucket's non-legendary cards are fully closed as of batch 4 (see below).
Rasputin Dreamweaver tracks separately in the legendary-creature sub-track
(38/55).

---

## Batch: Damage Prevention/Redirect 4 (4 cards) -- 2026-08-01

Closes the A9 damage-prevention/redirect bucket entirely: Al-abara's Carpet,
Scarecrow, Whippoorwill, Marble Priest. `CARD_DB`: 731 -> 735.

### New mechanism: `turnState.filteredDamagePrevention` (`src/engine/DuelCore.js`)

Al-abara's Carpet and Scarecrow are both repeatable (`{T}`), player-scoped,
standing-filter damage preventions for the rest of the turn -- distinct from
the pre-existing `turnState.damageShields` (one-time, exact-chosen-source,
Circle of Protection-style, consumed on match). The new field is
`{ p: [], o: [] }`, an array per player of `{ filter, shieldSourceName }`
entries, reset every turn in both the initial `turnState` object and the
CLEANUP-phase `turnState` reset (repeatable `{T}` abilities re-activate each
turn, they don't persist). Two filter values: `'flying'` (Scarecrow) and
`'attackingNonFlying'` (Al-abara's Carpet), matched by the new
`filteredDamagePreventionMatches(filter, sourceCard, state)` helper (module
scope, alongside `hurt()` -- reads flying status through `hasKw`'s
layer-aware lookup, so Aura-granted flying counts). Checked in `hurt()`
immediately after the existing exact-source `damageShields` block, **not**
gated on `meta.combat`: per the 2004-10-04 Oracle ruling on Scarecrow, this
also prevents non-combat damage from a matching creature source, so the
check has to fire for any `hurt()` call with a `meta.sourceIid`, combat or
not. Unlike `damageShields`, a match here is **not consumed** -- the filter
stays live and keeps preventing damage from every qualifying source for the
rest of the turn.

### New creature fields backing Whippoorwill's curse (`src/engine/DuelCore.js`)

Whippoorwill's activated ability (`{G}{G}, {T}: target creature`) sets three
flags on the target via the new `whippoorwillCurse` `resolveEff` case:
- `cantRegenerateThisTurn` -- pre-existing field (Hurr Jackal); reused as-is.
- `cantPreventOrRedirectDamage` (new) -- bypasses *every* recipient-side
  prevention/redirect mechanism for damage dealt to this creature for the
  rest of the turn. Checked at two choke points: `dmgWithShield(c, amount)`
  (combat damage mutation, as the first check ahead of
  `preventAllDamageToThisTurn`/the flat `damageShield`) and
  `consumeCreatureDamageShields(state, targetIid, amt, srcMeta)` (checked
  immediately after the target lookup, ahead of both the protection check
  and any `creatureDamageShields` redirect/point entries). The latter is
  called from both `hurtCreature()` (non-combat) and both combat-pairing
  call sites in `resolveCombat`, so the one change covers non-combat and
  combat damage to the cursed creature uniformly. In both functions, hitting
  the bypass means the underlying shield/flag is left **unconsumed** -- it
  doesn't get to act at all, rather than being spent and failing.
  **Explicitly out of scope** (documented simplification, not an oversight):
  combat-source *protection* (`blockerProtectsFromAtt`/`attackerProtectsFromBl`
  in `resolveCombat`) and `staticDamagePrevented()`'s own
  `preventDamageFromEnchanted`/`preventDamageFromBlocked`/`preventDamageFromWalls`
  checks are evaluated as gates *before* either bypassed function is ever
  called in the combat loop -- if either blocks the pairing, damage is 0 and
  neither bypass runs. Whippoorwill's cursed target is therefore not immune
  to protection-based or Wall-of-Putrid-Flesh-style combat prevention;
  overriding that would mean touching ~16 individual conditions across the
  first-strike and regular combat passes for one niche card.
- `exileOnDeathThisTurn` (new) -- read in `checkDeath()` alongside the
  pre-existing global `exileNextDeath` one-shot flag (Disintegrate):
  `exileThisDeath = ns.exileNextDeath || c.exileOnDeathThisTurn`. Scoped to
  the single cursed creature rather than the whole game.

All three flags are cleared every CLEANUP alongside the pre-existing
`damageShield`/`preventCombatDamageDealt`/`preventAllDamageToThisTurn`/
`preventAllDamageByThisTurn` per-creature reset (`cantRegenerateThisTurn`
already had its own separate reset, unchanged).

### Marble Priest -- static prevention + AI-only forced block

- `preventDamageFromWalls` (new recipient-side flag) -- added as a third OR
  clause to the existing `staticDamagePrevented(recipient, source)` helper
  (`recipient.preventDamageFromWalls && source.subtype?.includes('Wall')`),
  so it's threaded through all 14 existing combat-damage-application call
  sites in `resolveCombat` for free, same as the Batch 3 fields. Combat-only,
  matching "Prevent all combat damage" -- not extended to `hurtCreature()`'s
  non-combat path.
- `mustBeBlockedByWalls` (new, `src/engine/AI.js` `planBlock`) -- AI-only
  simplification, same precedent as the pre-existing Lure heuristic
  immediately above it in `planBlock`: every available untapped Wall the AI
  controls is forced into the block list against Marble Priest. Not a hard
  rule enforced against a human defender declining to block -- there is no
  such enforcement anywhere in this codebase for Lure either.

### Tests

**Vitest (22):** `tests/scenarios/damage-prevention-batch-4.test.js` -- one
`describe` block per card (Al-abara's Carpet x5, Scarecrow x5, Whippoorwill
x8, Marble Priest x4). The Whippoorwill block includes four isolation cases
proving the bypass fires at both choke points and leaves the underlying
shield unconsumed (flat `damageShield`, `preventAllDamageToThisTurn`, a
`creatureDamageShields` redirect entry, and the `cantRegenerateThisTurn`
regen-shield interaction), plus the exile-vs-graveyard death routing in both
directions (cursed and uncursed, same turn).

**Playwright (4, chromium only, x2 viewports = 8 executions):**
`tests/e2e/damage-prevention-batch-4.spec.js`, styled after
`damage-prevention-batch-3.spec.js` (`page.evaluate` + dynamic-import
`duelReducer`/`hurtCreature`/`getAIPlan` calls, no UI click-flow). None of
the 4 cards required a new UI component: Al-abara's Carpet/Scarecrow reuse
the existing generic untargeted activation button, Whippoorwill reuses the
existing creature-targeting flow (Kry Shield/Maze of Ith) via its new
`ACTIVATE_TARGET_EFFECTS`/`CREATURE_ONLY_TARGET_EFFECTS` registration, and
Marble Priest has no activated ability at all -- so the desktop/mobile
guarantee is structural (both screens dispatch through the same
reducer/hook path), not just tested.

### Status
COMPLETE -- all 4 cards shipped. The A9 damage-prevention/redirect bucket's
22 non-legendary cards are now fully closed. Rasputin Dreamweaver tracks
separately in the legendary-creature sub-track (38/55).

---

## Legendary Creatures Batch 6 -- 2026-08-01

**9 of the 15 candidate cards shipped; 6 deferred (see below).** Sol'kanar
the Swamp King ({2}{U}{B}{R}, Demon, 5/5, swampwalk + gain-1-life trigger),
Boris Devilboon ({3}{B}{R}, Zombie Wizard, 2/2, token generator), Gosta Dirk
({3}{W}{W}{U}{U}, Human Warrior, 4/4, first strike + islandwalk
nullification), Lord Magnus ({3}{G}{W}{W}, Human Druid, 4/3, first strike +
plainswalk/forestwalk nullification), Ur-Drago ({3}{U}{U}{B}{B}, Elemental,
4/4, first strike + swampwalk nullification), Livonya Silone
({2}{R}{R}{G}{G}, Human Warrior, 4/4, first strike + legendary landwalk),
Rubinia Soulsinger ({2}{G}{W}{U}, Faerie, 2/3, conditional control theft),
Ayesha Tanaka ({W}{W}{U}{U}, Human Artificer, 2/2, banding + activated-
ability counter), Rasputin Dreamweaver ({4}{W}{U}, Human Wizard, 4/1, dream
counters). Legendary-creature sub-track: **40 -> 49 shipped (49/55)**
against the 901-card curated pool (re-derived via live `CARD_DB` import,
same method as the ROADMAP.md A9 recounts); `CARD_DB.length` 735 -> 744.

### New shared infrastructure 1: landwalk nullification (`nullifiesLandwalk`)

Gosta Dirk/Lord Magnus/Ur-Drago all read "Creatures with X-walk can be
blocked as though they didn't have X-walk" -- a global, unconditional
nullification, not scoped to either player. New `nullifiesLandwalk: string[]`
card-data field (basic land-type names, lowercase: `'island'`, `'plains'`,
`'forest'`, `'swamp'`; mountain has no nullifier card yet). Checked in
`canBlockDuel()` immediately before the pre-existing `SPECIFIC_WALKS` loop:
scans `[...state.p.bf, ...state.o.bf]` (both battlefields, regardless of
which player controls the nullifier -- proven by a dedicated test where the
nullifier sits on the *attacking* creature's own side) and skips any
`SPECIFIC_WALKS` entry whose land-type is in the nullified set. Reusable by
any future landwalk-nullifier card via the same field -- no per-card code
needed.

### New shared infrastructure 2: legendary landwalk (`landwalkLegendary`)

Livonya Silone's "legendary landwalk" is a supertype match (`isLegendary()`,
reused as-is from the Legend Rule Infrastructure batch), not a land-subtype
match like the 5 basic walks. New `landwalkLegendary: true` card-data field,
checked in `canBlockDuel()` immediately after the existing generic
`at.landwalkType` block: unblockable if `defBf` contains a land where
`isLegendary()` is true. Currently a no-op in practice -- none of the 5
Legendary Lands (Hammerheim, Karakas, Pendelhaven, The Tabernacle at
Pendrell Vale, Urborg) exist in `CARD_DB` yet, so the only reachable case
today is "always blockable." Correct to ship now anyway, same precedent as
Legend Rule Infrastructure itself shipping before any card used it --
regression-tested via a synthetic fixture (`type: 'Legendary Land'`) proving
the mechanism itself works, separate from the "no real card exercises it
yet" case.

### New shared infrastructure 3: `whileGrantorControlledAndTapped` control-grant condition

Rubinia Soulsinger's `rubiniaSteal` activated ability ("Gain control of
target creature for as long as you control Rubinia Soulsinger and Rubinia
Soulsinger remains tapped") is a third `checkControlGrants()` condition,
alongside the pre-existing `whileGrantorControlled` (Aladdin) and
`whileTappedAndPowerLte` (Old Man of the Sea). No power ceiling, unlike Old
Man of the Sea. **Naming gotcha worth flagging for future conditions:**
`controlGrant.grantorController` is a shared field read by the single
`revertControlGrant()` helper regardless of condition, and it always means
"the *original* controller to revert the stolen permanent back to" (matches
Aladdin/Old Man's existing usage) -- **not** "the controller of the granting
permanent," despite the field name reading that way. Rubinia's own
"does the caster still control the grantor" check is therefore derived
separately, from the stolen creature's own *current* `controller` field
(which equals the caster, since that's who it was stolen to), not from
`grantorController`. Getting this backwards (an earlier draft did) silently
breaks every revert path, since `revertControlGrant` would move the
"reverted" creature right back to the same side it just left.

### New shared infrastructure 4: colored/ability-aware `pendingConditionalCounter`

Ayesha Tanaka's `counterActivatedAbilityUnlessPay` extends the Force
Spike/Power Sink `pendingConditionalCounter`/`CONDITIONAL_COUNTER_CHOICE`
mechanism with two new optional fields -- full contract writeup (not
previously documented) at `docs/ENGINE_CONTRACT_SPEC.md` Section 7.15:
- **`costColor`** -- Ayesha's cost is a specific `{W}`, not generic; the
  payment branch deducts from that single color's pool when present,
  otherwise keeps the original generic cheapest-first deduction (purely
  additive, byte-identical for the two existing members).
- **`targetIsAbility`** -- Ayesha's legal target is an activated ability
  (an `isAbility: true` stack item from an artifact source), not a spell;
  the decline branch removes only the stack item when present, skipping the
  graveyard move a countered spell gets.

Discovered and fixed two real pre-existing gaps while wiring this up (both
in `useDuelController.ts`/`DuelScreen.tsx`/`DuelScreenMobile.tsx`, not new
infrastructure invented for this batch):
1. `isCounterEffect()`/`ACTIVATE_TARGET_EFFECTS` only recognized the
   spell-shaped `card.effect` -- extended additively to also check
   `card?.activated?.effect`, since Ayesha's targeting effect lives on a
   permanent's `activated` object, not a top-level spell field.
2. The `sourceCard` lookup gating `StackDisplay`'s `onItemClick` (in both
   screen files, at the stack-render call site) derived `sourceCard` from
   the player's hand only -- correct for a spell, but always `undefined`
   for an activated ability (whose source lives on the battlefield),
   silently disabling stack-click targeting for any activated-ability
   counter effect. Fixed by mirroring the same kind-aware `sourceCard`
   lookup `castPrompt` already used a few lines away in the same files.
3. (Bugfix, not a gap in scope for Ayesha alone but exposed by her colored
   cost.) The AI's `pendingConditionalCounter` auto-resolve in
   `useDuelController.ts` recomputed a generic `totalMana >= cost` check
   inline instead of reading the already-color-aware `canPay` flag stored
   on `pendingConditionalCounter` -- harmless for Force Spike/Power Sink's
   generic costs (where the two checks are identical), but would have let
   the AI "pay" Ayesha's `{W}` cost without actually holding white mana.
   Fixed to read `canPay` directly.

### Straightforward per-card work

- **Boris Devilboon** -- `borisCreateMinorDemon` resolveEff case (models
  `createSerpentToken`), new `minor_demon` TOKEN_DB entry.
- **Sol'kanar the Swamp King** -- `gainLife1` new declarative
  triggered-effect type (unconditional life gain, no `requiresChoice`
  wrapper), modeled on Throne of Bone's `ON_SPELL_CAST`/`spellColorIncludes`
  trigger shape minus its pay-{1} choice wrapper. Swampwalk itself is the
  pre-existing `SWAMPWALK` keyword, unaffected by the new nullification
  mechanism (regression-tested explicitly, since swampwalk is also one of
  Ur-Drago's nullified types and both cards can plausibly share a fixture).
- **Rasputin Dreamweaver** -- enters with 7 DREAM counters (`etbCounters`).
  Its two counter-cost abilities (`rasputinAddMana`,
  `rasputinPreventDamage1Self`) are exposed via the `activatedAbilities[]`
  array shape (a card can hold only one `card.activated` object, and
  Rasputin needs two independently-costed abilities -- same reason Vaevictis
  Asmadi/Wormwood Treefolk use the array shape). This matters mechanically:
  array-shaped abilities dispatch through a hardcoded per-effect `if`
  chain in `ACTIVATE_ABILITY` (not the generic `card.activated` mana-cost-
  string parser), so each ability's DREAM-counter cost is checked/paid
  inline (Triskelion/Osai Vultures' counter-cost convention) before
  dispatching to `resolveEff` via a synthetic ability item -- same pattern
  Pyramids' `destroyLandAura`/`preventLandDestructionOnce` already
  established for array-shaped abilities that need `resolveEff`'s shared
  case dispatch. Also means Rasputin's abilities resolve **immediately,
  without the stack** -- consistent with every other array-shaped ability
  in this codebase (Mishra's Factory, Pyramids, Vaevictis Asmadi, Safe
  Haven, Voodoo Doll all skip the stack too), not a new simplification.
  `rasputinUpkeep` case in the `switch (c.upkeep)` chain: "if untapped at
  your upkeep, gain a DREAM counter (max 7)" is read live rather than as a
  true start-of-turn snapshot -- accurate in every normal line of play
  since neither ability taps Rasputin itself, so nothing under its own
  power can tap it between UNTAP and UPKEEP.

### Deferred cards (6 of the original 15 candidates, not attempted)

- **Arcades Sabboth** -- needs a new turn-conditional anthem CDA ("each
  untapped, non-attacking creature you control gets +0/+2", re-evaluated
  live) plus a new 3-color `sacrificeUnless_GWU` upkeep variant. No
  precedent for the anthem shape; scope it alone.
- **Axelrod Gunnarson** -- needs a generalized "creatures damaged by this
  specific creature this turn" tracker. The only precedent
  (`turnState.sengirDamagedIids`) is hardcoded to Sengir Vampire by name
  check, not reusable -- this card is the trigger to actually generalize it
  (real trigger-pipeline work, its own prompt).
- **Halfdane** -- "change base P/T to target creature's P/T until the end
  of your *next* upkeep" spans a full turn cycle; the established "until
  your next upkeep -> approximate as until end of turn" simplification
  (Erhnam Djinn/Xenic Poltergeist/Gabriel Angelfire) would be materially
  wrong here (a stat-copy expiring one turn early is a different card).
  Needs real duration-design work, not a reused approximation.
- **Johan** -- "attacking doesn't tap your creatures this combat if Johan
  is untapped" is a new conditional-vigilance-grant mechanism tied to the
  granting creature's own tapped status. No precedent.
- **Nebuchadnezzar** -- "choose a card name" has zero precedent anywhere in
  this codebase (no card-naming UI exists at all). Blocks the card entirely
  until that interaction is designed -- not a per-card fix.
- **Stangg** -- the ETB token (Stangg Twin) and Stangg itself are mutually
  dependent (exile the token if Stangg leaves; sacrifice Stangg if the
  token leaves), a bidirectional linked-pair distinct from Tetravus's
  self-referential remembered-token tracking. Doable, but needs a focused
  prompt to avoid a subtle infinite-loop or double-trigger bug.

### Tests

**Vitest (34):** `tests/scenarios/legendary-creatures-batch-6.test.js` --
landwalk-nullify family + regression (11), legendary landwalk (2), Rubinia
Soulsinger (5), Ayesha Tanaka (5), Rasputin Dreamweaver (5), Boris Devilboon
(2), Sol'kanar the Swamp King (4).

**Playwright (6, x2 viewports = 12 executions):**
`tests/e2e/legendary-creatures-batch-6.spec.js`, run at both desktop
(1280x800, `/?duel=sandbox`) and mobile (390x844, `/?duel=sandbox-mobile`)
so both `DuelScreen.tsx` and `DuelScreenMobile.tsx` render paths are
exercised -- real click-driven flows for the landwalk-nullify family,
Livonya Silone's combat click-flow, Rubinia's activate/target/revert cycle,
Ayesha's activate/target-a-stack-item/pay-or-decline cycle, Rasputin's
ability-menu activation, and Boris's token creation. No dedicated UI
component renders raw counter values anywhere in this codebase (a
pre-existing gap, out of scope here) -- Rasputin's dream-counter case
verifies via `window.__duelState()` immediately after the real click-driven
activation, the same "real click, then read engine state" pattern already
used throughout this suite wherever no dedicated visual exists.

### Status
COMPLETE -- 9 of 15 candidate cards shipped, 6 explicitly deferred (see
above, tracked in `docs/CURRENT_SPRINT.md` Up Next). Legendary-creature
sub-track: 49/55.

## Bug Fix: Black Lotus Resolve Stale pendingLotus -- 2026-12-06

Casting Black Lotus and then clicking End Turn left the button stuck on
"Ending Turn..." forever. Reported on mobile from the sandbox deck.

**Root cause:** `src/engine/cardHandlers.js` had a `'Black Lotus'` entry in
`CARD_HANDLERS` whose `onResolve` set `pendingLotus: true`. `RESOLVE_STACK`
calls a card's `onResolve` when the card itself resolves, so casting the
Lotus spell set `pendingLotus` with no `pendingLotusIid` and no color picker
open. The End Turn skip-ahead effect in `useDuelController.ts` pauses on any
pending player choice, including `pendingLotus`, so it waited forever.
Tapping the Lotus for mana cleared the flag, which is why the hang only
showed when a resolved Lotus was left untapped.

**Fix:** Removed the `'Black Lotus'` handler entry. The mana ability never
used it: `ACTIVATE_ABILITY`'s `addMana3Any` branch in `DuelCore.js` sets
`pendingLotus` + `pendingLotusIid`, and `CHOOSE_LOTUS_COLOR` adds the mana.

**Tests:** `tests/scenarios/black-lotus-resolve-no-pending.test.js` (2 cases,
`@module-tag engine`). Case 1 fails without the fix.

## Bug Fix: AI Watchdog Fires On Player Priority -- 2026-12-06

The AI stall watchdog in `useDuelController.ts` raised the fatal error
overlay ("AI turn watchdog: opponent has not yielded priority") whenever the
opponent's turn sat still for 10 seconds, even when the game was waiting on
the player. Reproduced by letting the AI cast Lightning Bolt and not passing
priority for 10 seconds.

**Fix:** The watchdog no longer arms while the opponent's turn is waiting on
the player: an open priority window where the AI has already passed
(`priorityPasser === 'o'`), or `COMBAT_BLOCKERS` (the player declares
blockers). `s.priorityPasser` was added to the effect's dependencies so the
timer resets when the AI passes. Pending choices owned by the player during
the opponent's turn are not exempted (not reproduced, left as-is).

## Rules Fixes for Six Cards -- 2026-12-23

Owner approved edits to `DuelCore.js`, `cards.js` and `AI.js`. Each card now follows its printed text,
apart from the simplifications listed.

| Card | Was | Now |
|---|---|---|
| Fireball (`damageX`, shared with Pyrotechnics) | Always hit a player | Hits the creature it is aimed at. SIMPLIFICATION: one target, damage is not divided |
| Orcish Artillery (`orcishArtillery`) | Always hit a player | Hits any target. Still deals 3 to its controller |
| Animate Dead (`reanimate`) | Took the opponent's latest creature | Takes the chosen creature card from either graveyard. With no choice made (the AI, and the web UI unless a graveyard card is picked) it still takes the opponent's latest |
| Power Sink (`powerSink`) | X was the target's own floating mana, so it could always be paid | The caster pays X, capped by the mana left in the pool, and the target's controller must pay the same. The AI puts all its mana into X |
| Mana Vault | `mana:"CC"` | `mana:"CCC"` |
| Birds of Paradise, AI only | `TAP_ART_MANA` tapped it for nothing | `TAP_ART_MANA` takes an optional `mana` color for `addManaAny`, and `buildTapActions` asks for the missing color the fewest other sources can make |

A chosen target that is gone when the first three resolve makes the spell or ability do nothing.

**Web game:** the X step still skips Power Sink, because that lives in `useDuelController.ts`. It sends the
last X used, 1 by default, and DuelCore caps it by the mana left. Tapping only {U} still works and asks for 0.

**Tests:** `tests/scenarios/card-rules-fixes.test.js` (17 cases, 12 fail without the fixes) and two cases in
`src/session/__tests__/duelFlow.test.js`.

## AI Mana from Black Lotus and Fellwar Stone -- 2026-12-23

Owner approved edits to `DuelCore.js` and `AI.js`. `TAP_ART_MANA` tapped both cards for nothing, while
`buildTapActions` counted them as paying.

- **`TAP_ART_MANA`:** `addMana3Any` with a `mana` color sacrifices the card for three of it. `addManaReflected`
  gives the color picked by the new `reflectedColor(s, who)`, which the ability's own resolution now shares.
  The player's Lotus still uses `ACTIVATE_ABILITY` and its color picker.
- **`AI.js`:** `manaFrom` is the one place that says what a source gives. The AI sacrifices a Lotus only when
  nothing else can pay, in the color that leaves the most other sources untapped, and never for a spell it
  still can't afford.
- **Side effect:** `isManaSource` lists the four abilities `TAP_ART_MANA` can pay out, so the AI no longer taps
  Coal Golem, whose mana costs {3} and a sacrifice.

**Tests:** `tests/scenarios/card-rules-fixes.test.js` (7 more cases, all fail without the fix).

## AI Casts Artifacts and Enchantments -- 2026-12-23

Owner approved the edit to `AI.js`. `selectPlayableCards` only considered creatures, sorceries and instants, so
every other card stayed in the AI's hand for the whole duel.

The AI casts a noncreature artifact or enchantment only when `permanentTargets` has a rule that wants it now.
**A card without a rule stays in hand**, so a new card in an AI deck needs one here.

| Cards | The AI casts it when | And uses it |
|---|---|---|
| Moxes, Sol Ring, Mana Vault, Black Lotus | Always, before anything else in the turn | To pay for spells. Black Lotus only for a cost of three or more |
| Basalt Monolith, Fellwar Stone | Always | To pay for spells |
| Crusade and other `globalPump` cards | It helps the AI's board more than the player's | |
| Auras that only add power or toughness | The AI has a creature. The best one gets it | |
| Control Magic | The player has a creature worth taking | |
| Animate Dead | Any graveyard has a creature. It takes the best one | |
| Icy Manipulator | Always | Taps the best blocker before attacking |
| Jayemdae Tome, Disrupting Scepter, Rod of Ruin | Always | With mana that spells left over, never mana a counterspell in hand needs |
| Nevinyrral's Disk | The player's creatures outweigh the AI's board | From the next turn, once the player loses clearly more |
| Pestilence | The player has creatures, and the AI is ahead on life or behind on creatures | To win, or to kill more than it costs. Otherwise never below 5 life |

- **`planSweep`** runs before spells, so the AI doesn't cast creatures into its own Disk.
- **`buildTapActions`** leaves out artifacts and creatures whose mana would only burn.
- **`isManaSource`** no longer applies summoning sickness to noncreature artifacts.

**Tests:** `tests/scenarios/ai-artifacts-enchantments.test.js` (18 cases).

## Mana Vault, Basalt Monolith and Nevinyrral's Disk -- 2026-12-23

Owner approved edits to `cards.js` and `DuelCore.js`. The first two untapped for free every turn, and the Disk
entered untapped, all against their own text.

| Card | Card data | Rule |
|---|---|---|
| Mana Vault | `doesNotUntapNormally`, `upkeep:"payToUntapSelf"`, `untapCost:"4"` | Upkeep choice to pay {4}. 1 damage at its controller's draw step while tapped |
| Basalt Monolith | `doesNotUntapNormally`, `activatedAbilities:[basalt_untap]` | `{3}: Untap`, resolved at once in `ACTIVATE_ABILITY` |
| Nevinyrral's Disk | `entersTapped` | Can't be used the turn it is cast |

- **AI:** in its upkeep it pays for Mana Vault when two lands stay untapped afterwards (`payToUntapSelf` in
  `DuelCore.js`). Before this it could only pay from floating mana, which it never has there.
- **Copies:** `applyPermanentCopy` now carries the three untap fields, so a Copy Artifact of either card stays tapped too.
- **Choice window:** `payToUntapSelf` had none, so the web duel stopped for good on Island Fish Jasconius.
  `PayToUntapPrompt` covers it. The Godot duel asks only when the player can pay.

**Tests:** `tests/scenarios/untap-rules-fixes.test.js` (11 cases, 6 fail without the fix) and three in
`src/session/__tests__/duelFlow.test.js`.

## Brass Man, Colossus of Sardia and the AI's Basalt Monolith -- 2026-12-23

Owner approved edits to `cards.js`, `DuelCore.js` and `AI.js`. Both creatures untapped for free every turn, and
could also pay at any time. The AI never untapped its Monolith.

- **Creatures:** both use `payToUntapSelf` like Mana Vault, for {1} and {9}. The old `untapSelf` ability had no
  other user and is gone. SIMPLIFICATION: the Colossus is asked about once, at the start of the upkeep, instead
  of having an ability for the whole upkeep.
- **AI upkeep:** Brass Man follows the Mana Vault rule, two lands must stay untapped. For an attacker with five or
  more power it uses everything, mana artifacts included, picking sources that leave nothing to burn.
- **AI and Basalt Monolith:** `planPaidAbility` untaps it last, with mana nothing else used. Never with Black Lotus
  or a card that stays tapped itself, and never with mana a counterspell in hand needs.
- **Known gap:** in the Godot duel the player can't tap Mana Vault or Basalt Monolith during the upkeep, so they
  can't help pay for the Colossus.

**Tests:** `tests/scenarios/untap-rules-fixes.test.js` (9 more cases, 8 fail without the fix).

## Playtest Fixes: Protection, Auras, Berserk, Balance, Clockwork Beast, Regeneration -- 2026-12-23

Found by playing the Godot duel. Owner approved the edits to `DuelCore.js`, `cards.js`, `AI.js`, `layers.js` and
`useDuelController.ts`. The web game changes too, except where noted.

- **Damage to each creature:** Pestilence, Earthquake, Hurricane, Inferno and Sandstorm skipped protection and damage
  shields. They now use `hurtCreatures`, which deals to all at once through `hurtCreature`. The AI no longer counts
  on Pestilence to kill a protected creature.
- **Abilities of Auras:** Blessing, Firebreathing, Holy Armor and The Brute had none that worked. The ability belongs to
  the Aura (`pumpHostPP`, `pumpHostPower`, `pumpHostToughness`, `regenerateHost`) and finds its host itself.
- **Auras leave with their host:** an Aura is stored as a record on its host and as its own card. `zMove` now drops
  both, whichever leaves first. Before, a dead creature's Aura stayed in play, and a destroyed Aura kept working.
- **Berserk:** destroys the creature at the beginning of the end step if it attacked. The bonus is until end of turn.
- **Discards by the player:** Disrupting Scepter and Balance ask through `pendingCleanupDiscard`, with `sourceName` set
  to the card. "At random" cards stay random. The AI's own discards stay automatic. The web AI loop and its stall
  watchdog wait for the answer.
- **Balance:** lands, then hands, then creatures (`balanceFrom`). The player picks each permanent through a
  `balanceSacrifice` choice. SIMPLIFICATION: the AI still loses its newest ones.
- **Clockwork Beast:** 0/4 with seven `P1P0` counters, minus one at the end of a combat it fought in
  (`unwindsAfterCombat`, `turnState.foughtIids`), and `rewindSelf` in the upkeep. The AI never rewinds it.
  `etbCounters` now also apply when a card returns from a graveyard.
- **Regeneration against "destroy":** `destroyPermanent` honors the shield unless the source says "can't be
  regenerated". It only worked against damage before.
- **AI aim:** Shatter, Crumble and Disenchant hit legal targets only, including artifacts and enchantments that aren't
  creatures. The AI used to aim them at the best creature of any kind.
- **Bands:** the Godot duel now asks. The web game already did. An attacker's band from an earlier turn no longer
  stops it from joining a new one.
- **Card data, checked against `scryfall/shandalar-card-pool.json`:** keywords of Moorish Cavalry (trample, not first
  strike), Zephyr Falcon, Nettling Imp, Sedge Troll and Elvish Archers, and the costs of 29 cards.

**Known gaps then:** Crumble, Elder Land Wurm, Instill Energy and Clockwork Avian. LAST-CARDS-1 below fixed them.

**Tests:** `tests/scenarios/playtest-2026-12-23.test.js`, "found by playing" in
`src/session/__tests__/duelFlow.test.js`, and the AI wait in `tests/e2e/cleanup-discard.spec.ts`.

---

# End of MECHANICS INDEX v1.50

## Playtest Fixes: Three Auras, Damage Order, AI Combat, Blocking Prompt -- 2026-12-23

Found by playing the Godot duel. Owner approved the edits to `DuelCore.js`, `layers.js` and `AI.js`. The web game
changes too, except for the prompt and the card text.

- **Backfire** did nothing. `hurt` in `DuelCore.js` now deals the damage back when the Aura's controller is hurt by the
  enchanted creature, in combat or by an ability.
- **Spirit Shackle** did nothing. `addShackleCounters` puts on a -0/-2 counter (`counters.M0M2`, read in `layers.js`).
  `tapPermanent` calls it for abilities, and `advPhase` for attackers once they are final.
- **Aspect of Wolf** did nothing. `collectEffects` in `layers.js` counts the Forests of the Aura's controller.
- **Damage among blockers** went to them in battlefield order, so a War Mammoth hit a Wall of Heat and spared the Goblin
  Raiders next to it. See `orderBlockersForDamage` and `docs/SYSTEMS.md` Section 5.2.
- **AI attacks and blocks:** see `docs/SYSTEMS.md` Section 6.5.
- **AI burn** went at the player's face every time. It now kills good creatures first. See `burnTarget` in `AI.js` and
  `docs/SYSTEMS.md` Section 6.4. In 180 duels against the three red decks, the scripted player won 21 before and 11 after.
- **Red decks:** `RED_BURN`, `RED_AGGRO` and `BOSS_RED` in `cards.js` hold 2 Lightning Bolt and 2 Chain Lightning instead of
  4 each, with 2 more Ironclaw Orcs and 2 more Hurloon Minotaurs. In the same 180 duels, losses to burn alone went from
  40 to 21. The scripted player won 12.
- **Blocking prompt (Godot):** no more stop between attack and blocks if the player could only pump or regenerate.
  That comes after the blocks. When the stop does appear, its button says "Choose blockers". See `waitsForBlocks` in
  `src/session/cardSupport.js`.
- **Overlapping blockers (Godot):** a creature that already blocks could cover its neighbour or the next attacker, and a
  click there took its block away. The click now goes to the card beneath. See `BlockAt` in `PlayerInput.cs`.
- **Card text (Godot):** text over 200 characters loses its reminder text (`CardFaces.cs`).

**Difficulty:** in 270 duels against nine opponents, a scripted player with a starter deck won 62 before and 55 after.
That is within chance.

**Tests:** `tests/scenarios/duel-playtest-fixes.test.js` and "between the attack and the blocks" in
`src/session/__tests__/duelFlow.test.js`.

---

## 289 More Cards in the Hosted Duel -- 2026-12-23

Godot only. 683 of the 744 cards can now be played there, up from 394 (four of them thanks to the upkeep fix below), and they show up in
shops, rewards and starting decks.

| Mechanic | Code | Tests |
|---|---|---|
| What each effect may be aimed at, and when to stop for it | `SPELLS`, `ABILITIES`, `momentOf` in `src/session/cardSupport.js` | `src/session/__tests__/cardSupport.test.js` |
| Questions before a play: which ability, what to sacrifice, which word, a sphere's mana | `prepareSpell`, `activate` in `src/session/duelFlow.js` | same |
| Questions from the engine: Transmute Artifact, Aladdin's Lamp, Ring of Ma'ruf, Raging River (either side of it), damage shields, Channel | `cardChoice` in `duelFlow.js` | same |
| Upkeep costs | `UPKEEP` in `duelFlow.js` | same |
| Lands that make more, less or no mana | `landYields` in `src/session/mana.js` | same |
| Faces for tokens | `deckFaces` in `src/session/duelView.js` | same |

- **Fixed on the way:** a spell aimed at a permanent went to that permanent's ability if it was on the stack. Power Leak
  asked twice. A creature the engine wouldn't let attack was offered as an attacker.
- **27 cards stayed out** because the engine didn't play them as printed. AS-PRINTED-1 below fixed those.
- **Known gaps then:** Fasting, The Abyss, and eight cards that did less than they say. LAST-CARDS-1 below fixed them.

---

## Fix: Upkeep Costs Nobody Could Pay (UPKEEP-COST-1) -- 2026-12-24

Owner approved the edit to `DuelCore.js`. The web game changes too.

- **Before:** mana burns when the upkeep starts, and the cost was taken from the pool right after that. Phantasmal Forces,
  Stasis, Conversion, Junun Efreet, Dance of Many, Forethought Amulet, Palladia-Mors, Nicol Bolas, Vaevictis Asmadi and
  Chromium were always sacrificed, and Demonic Hordes always tapped and dealt 3 damage. The first ten also asked their
  price in the opponent's upkeep.
- **Now:** the player is asked in their own upkeep and can tap lands first, as for Cosmic Horror. One case in `advPhase`
  covers all eleven, and `settleUpkeepCost` pays or applies the penalty.
- **Prompts:** `sacrificeUnlessPaid` and `demonicHordesUpkeep`, in `src/ui/duel/upkeepChoiceRegistry.tsx` for the web and
  `UPKEEP` in `src/session/duelFlow.js` for Godot.
- **Left for later:** the AI never paid, and unpaid Demonic Hordes dealt 3 damage. FIVE-FIXES-1 below fixed both.
- **Known gap (web only):** 15 other upkeep questions have no entry in `upkeepChoiceRegistry.tsx`, Cosmic Horror and
  Sunken City among them. Nothing shows, and the turn can't go on.

**Tests:** `tests/scenarios/upkeep-cost.test.js`, DH-02 to DH-04 in `phase6.test.js`, `cardSupport.test.js`, and in a
browser `tests/e2e/upkeep-cost-prompt.spec.ts`. Older tests that expected the bug now refuse the cost instead.

---

## Real-Time Overworld -- 2026-12-23

Godot only. Rules: `docs/SYSTEMS.md` Section 34.

| Mechanic | Code | Tests |
|---|---|---|
| Time slices, walking, fog, enemies | `src/session/overworld.js` | `src/session/__tests__/overworld.test.js` |
| Player, starting deck, meetings, duel results, rewards | `src/session/campaign.js` | `src/session/__tests__/campaign.test.js` |
| Towns, castles, ruins, dungeons, quests, deck, World Magics | `src/session/campaignPlaces.js` | `src/session/__tests__/campaignPlaces.test.js` |
| Inn guests, rumors, shop specialties, town events | pages `inn`, `guest`, `thief` and `look` in `src/session/campaignPlaces.js`, `GUESTS` in `townFolk.js`, `Taproom` in `godot/Scripts/Duel/Battlefield.cs`, `TownSquare.cs` | `src/session/__tests__/campaignPlaces.test.js`, `townFolk.test.js`, `-- --walk=check` |
| Walkable dungeons | `src/session/dungeon.js`, `walking.js`, pages in `campaignPlaces.js`, `godot/Scripts/Overworld/Cave.cs` | `src/session/__tests__/dungeon.test.js`, `OverworldGameTests.cs` |
| Saving the campaign | `src/session/campaignSave.js`, `save` and `resume` in `campaign.js`, `godot/Core/Overworld/CampaignFile.cs` | `src/session/__tests__/campaignSave.test.js`, `OverworldGameTests.cs` |
| Where a quest leads, one payment for each guild hall | `goal`, `refresh` and `guild` in `src/session/campaignPlaces.js`, `Point` in `godot/Scripts/Overworld/MapHud.cs`, names in `Scenery.cs` | `src/session/__tests__/campaignPlaces.test.js`, `-- --walk=check` |
| Delivery favors (life, freed town, truce) | `src/session/campaignPlaces.js`, `campaignThreats.js` | `src/session/__tests__/campaignPlaces.test.js` |
| Food, town attacks, henchmen, losing | `src/session/campaignThreats.js` | `src/session/__tests__/campaignPlaces.test.js` |
| Castle modifiers in the hosted duel | `src/session/duelFlow.js`, `mana.js` | `src/session/__tests__/duelFlow.test.js` |
| Mage's Focus (`handBonus`) | `buildDuelState` and `MULLIGAN` in `src/engine/DuelCore.js` | `src/session/__tests__/duelFlow.test.js` |
| Holy Ground as a castle modifier | `hasKw` in `src/engine/DuelCore.js` | `src/engine/__tests__/phase6.test.js` (HG-08) |
| Upkeep choices and Aura targets in the hosted duel | `src/session/duelFlow.js`, `cardSupport.js` | `src/session/__tests__/duelFlow.test.js` |
| Windows over the map | `godot/Scripts/Overworld/WindowPanel.cs` | `-- --walk=check` |
| Bridge to C# | `godot/Core/Overworld/OverworldGame.cs` | `godot/Core.Tests/OverworldGameTests.cs` |
| Map on screen, controls | `godot/Scripts/Overworld/` | `-- --walk=check` |

---

## Fix: 27 Cards That Didn't Do What They Say (AS-PRINTED-1) -- 2026-12-24

Owner approved the edits to `DuelCore.js`, `layers.js` and `cards.js`. No enemy deck has any of these cards, so duels are
as hard as before.

| Card | Before | Now | Code |
|---|---|---|---|
| Samite Healer | Gained life | Prevents 1 damage | `cards.js` |
| Howl from Beyond, Jump | Never wore off | Until end of turn | `cards.js` |
| Atog, Ashnod's Altar | Sacrificed themselves | Take an artifact or a creature. The Altar's mana skips the stack | `pumpSelf22EOT`, `sacrificeForMana` |
| Shield Wall | Helped only Walls | All your creatures get +0/+2 | `pumpOwnToughness2EOT` |
| Uncle Istvan, Lifetap | Did nothing | As printed | `staticDamagePrevented`, `hurtCreature`, `evaluateCondition` |
| Mightstone, Ivory Guardians | Did nothing | Steps 10a and 12a of the layers | `collectEffects` in `layers.js` |
| Deathgrip, Lifeforce, Stromgald Cabal | Countered nothing | Counter a spell of their color | `counterSpell`, `counterColorOf` |
| Bazaar of Baghdad, Jalum Tome | Discarded the newest cards | You choose | `discardChosen` in `DRAW_FOLLOWUPS` |
| Arena | Nobody fought | The opponent picks a creature, both tap and fight | `fightTargets`, `chooseFighter` |
| Ashes to Ashes | Took one target | Takes two | `action.tgt2` of `CAST_SPELL` |
| Desert | Never found an attacker | Strikes at end of combat | `turnState.lastAttackers` |
| Fork | Copied nothing | Puts a red copy on the stack, with a new target if you like | `forkSpell`, `action.copyTgt` of `RESOLVE_STACK` |
| Sleight of Mind | Changed the color of the card | Changes a color word | `swapColorWord`, `docs/SYSTEMS.md` Section 18.8 |
| Mishra's Factory, Jade Statue | Never a real creature, or stayed one | A creature until end of turn, or of combat | `becomeCreature` |
| Nettling Imp | Forced nobody | The creature attacks, or dies at the end step | `forceAttack`, `destroyIfIdleAtEnd` |
| Old Man of the Sea | Untapped every turn | You may keep him tapped | `holdsNobody`, `docs/SYSTEMS.md` Section 18.7 |
| Natural Selection | Changed nothing | You order the cards or shuffle | `askLibraryOrder` |
| Island Sanctuary, Time Vault | Never asked | Ask first | `drawForTurn`, `timeVaultSkip` |

- **Fixed on the way (Godot):** an extra turn was skipped if the player had pressed "End turn" for the one before it. This
  hit Time Walk too. Paying a cost now taps plain lands before a Desert or a Mishra's Factory.
- **Simplifications:** Sleight of Mind can't change a spell, and knows only the color words in protections, damage
  shields, creature bonuses and counter abilities. The opponent picks for Arena when it resolves. The AI always skips
  its draw for Island Sanctuary and its turn for Time Vault, and leaves the library alone for Natural Selection.
- **Left for later:** Gem Bazaar and Elephant Graveyard only made {C}. FIVE-FIXES-1 below gave them their rules.

**Tests:** "as printed" in `src/session/__tests__/cardSupport.test.js` plays each card the way the Godot duel does.
`tests/scenarios/cards-as-printed.test.js` has the AI's side and the edge cases.

---

## Fix: The AI's Upkeep Costs, and Six Cards (FIVE-FIXES-1) -- 2026-12-24

Owner approved the edits to `DuelCore.js` and `cards.js`. **Duels get harder** against `GREEN_STOMPY`, `BOSS_GREEN` and
`FIVE_COLOR_BOMB`: their Force of Nature no longer deals 8 damage to the AI every turn.

| Card | Before | Now | Code |
|---|---|---|---|
| Force of Nature, Cosmic Horror, Rohgahh, Sunken City, Primordial Ooze and the eleven of UPKEEP-COST-1, for the AI | Never paid | Taps for the cost and pays if it can | `aiPaysUpkeep` |
| Energy Flux, for the AI | Lost every artifact | Pays for those with a mana value of 2 or more | `aiPaysUpkeep` |
| Erosion, Power Leak, Farmstead, for the AI | Never paid mana | Pays if two lands stay untapped | `aiPaysUpkeep` |
| Demonic Hordes | Dealt 3 damage if unpaid | Taps, and costs a land that the opponent chooses | `sacrificeLandOfOpponentsChoice`, `chooseOpponentsLand` |
| Siren's Call | Forced nobody | Creatures that can attack do | `sirensCall`, through `mustAttack` |
| Red and Blue Elemental Blast | A countered spell vanished | It goes to its owner's graveyard | `counterSpell` |
| Gem Bazaar | Made {C} | Makes a random color, and draws a new one after each tap | `randomMana`, `randomColor` |
| Elephant Graveyard | Made {C} | Regenerates an Elephant too | `regenerateElephant` |

- **Paying:** the AI taps lands first, then artifacts, then creatures, and never sacrifices Black Lotus. Mana Vault, Brass
  Man and Colossus of Sardia use the same code now.
- **Which land:** the AI takes one that makes several colors, or else the color the player has the fewest lands for.
- **Gem Bazaar (Godot):** its text shows the color that comes next. A tap can't be undone, or it would draw again.

**Tests:** `tests/scenarios/ai-upkeep-cost.test.js`, and "as printed" in `cardSupport.test.js`. FN-02, DH-02, DH-04, LAND-P07
and BOTH-02 expected the old behavior and were updated.

---

## The Last 27 Cards, and 12 That Played Wrongly (LAST-CARDS-1) -- 2026-12-24

Owner approved the edits to `DuelCore.js`, `layers.js` and `cards.js`. 737 of the 744 cards can be played in the Godot
duel. The other 7 are for ante, and say to leave them out of a game without it. No enemy deck holds any of these cards.

**Cards that had no rules**

| Card | Code in `DuelCore.js` |
|---|---|
| Apprentice Wizard, Celestial Prism | `paidMana`, which doesn't use the stack |
| The five Mana Batteries | `chargeBattery`, `batteryMana`; counters in `counters.CHARGE`, color in `batteryColor` |
| Dwarven Warriors, Dwarven Demolition Team | `unblockableTargetPowerLE2`, `destroyWall` (both existed) |
| King Suleiman | `destroyDjinnOrEfreet` |
| Aswan Jaguar | `buryChosenType`; the type comes from `randomTraits`, out of the opponent's library |
| Rainbow Knights | `randomTraits` for the protection, `gainFirstStrikeEOT`, `pumpRandomPowerEOT` |
| Prismatic Dragon | `randomColorSelf`, as an upkeep and as an ability |
| Goblin Polka Band | `tapRandomCreatures`; `xMana` makes its X all red |
| Argothian Pixies | `cantBlockedByArtifacts`, `preventDamageFromArtifactCreatures` |
| Mijae Djinn | `flipForAttackers`, once attackers are final |
| Ifh-Biff Efreet | `damage1FlyersAndPlayers`; `anyPlayer` lets either player use it |
| Armageddon Clock | `doomUpkeep`, `removeDoomCounter`, and the draw step |
| Bottle of Suleiman | `bottleOfSuleiman`, token `djinn_suleiman` |
| Clockwork Avian | Same as Clockwork Beast |
| Power Struggle | `exchangeAtRandom`, after the upkeep costs |
| Cyclone | `cycloneUpkeep`, `settleUpkeepCost` |
| Necropolis of Azar | `zMove` counts the dead in `counters.HUSK`; `createSpawnOfAzar`, token `spawn_of_azar` |
| Call from the Grave | `callFromTheGrave` |
| Deep Water | `deepWater` on the player, read when a land is tapped, cleared at cleanup |
| Faerie Dragon, Whimsy | `FAERIE_DRAGON_WHIMS`, `WHIMS`, `playWhim`; what happened is kept in `state.whims` |

- **Random effects:** the cards don't say what they can do. The lists (20 for Faerie Dragon, 16 for Whimsy) are those of
  the 1997 game, from https://www.slightlymagic.net/forum/viewtopic.php?p=216262. No code was taken from there. A
  whim without a legal target is wasted. The Godot duel says what was played on whom.
- **Luck** goes through `shuffle`, so the host's seed decides it.

**Cards that played wrongly**

| Card | Before | Now |
|---|---|---|
| Fasting | Skipped every draw | Asks the player. The AI still always skips |
| The Abyss | Went to the graveyard | Stays in play, and the player picks the creature. The AI loses its weakest one |
| Pirate Ship | Ignored Islands | Needs one on each side |
| Giant Turtle | Attacked every turn | Rests the turn after (`resting`) |
| Stone Giant | Its creature survived | It dies at the end of the turn |
| Crumble | Gave no life | Gives it to the artifact's controller |
| Twiddle | Only tapped | Untaps what is tapped |
| Healing Salve | Only gained its caster life | Any player gains it, or damage is prevented |
| Stream of Life | Only for its caster | For either player |
| Guardian Angel | Its {1} ability was missing (Godot) | The duel asks when it could help (`angelsOnCall` in `cardSupport.js`) |
| Elder Land Wurm | Could always attack | Has defender until it blocks |
| Instill Energy | Never untapped anything | Untaps its creature once each turn (`untapHost`). The AI doesn't use this |

- **Sacrificing for an ability:** the player picks what goes (`sacIid` in `ACTIVATE_ABILITY`). Without a pick, the engine takes
  the first fitting card as before.
- **Takklemaggot** and Faerie Dragon share the -0/-1 counter `M0M1`, now read in `layers.js`. A creature that Takklemaggot
  weakened used to keep the loss after it left play.
- **Goblin King** had the creature type "Legend".
- **Godot:** a card's text also shows its counters, chosen type or random protection (`notesOn` in `duelView.js`).
- **Simplification:** two of The Abyss can be in play at once, because the engine has no "world" rule.

**Tests:** "the last cards to get their rules" in `src/session/__tests__/cardSupport.test.js`, and
`tests/scenarios/random-effects.test.js`. Tests that expected a card without rules, or the old Fasting, were updated.

## Playtest Fixes: AI Giant Growth and Tranquility, Blocking with Protection, Spirit Link, Defeat -- 2026-12-24

Owner approved the edits to `AI.js` and `DuelCore.js`.

- **AI pump spells** were cast in the main phase on its strongest creature, even one just tapped to pay for the spell. The
  AI now keeps them until blocks are final (`pumpTarget` in `AI.js`). See `docs/SYSTEMS.md` Section 6.8.
- **AI sweepers:** Tranquility and Wrath of God were cast whatever was in play. The AI now waits until the player would lose
  more than it does (`heldInMain`).
- **Protection and blocking:** a creature couldn't block an attacker it has protection from, such as White Knight against
  Juzam Djinn. `canBlockDuel` now only looks at the attacker's protection, as `docs/SYSTEMS.md` Section 17.6 says. Combat
  damage now also respects protection from an aura (Black Ward) and computed colors, and a trampler can't push the
  prevented damage through to the player. The AI knows that a protected creature survives (`foreseeFight`).
- **Spirit Link** gave the life to the creature's controller. The aura's controller now gets it, also for trample damage
  and damage outside combat (`spiritLinkGain`).
- **Defeat (Godot)** leaves half the maximum life, rounded up, instead of 1 (`finishDuel` in `campaign.js`). The web game still
  leaves 1.

**Known gap then:** Tranquility destroyed no auras. It does since `zMove` frees the host of an aura that leaves.

**Tests:** `ai-pump-and-sweepers.test.js`, `protection-blocking.test.js` and `spirit-link.test.js` in `tests/scenarios/`.
Tests in `protection-artifact-ward.test.js`, `type-change-cards.test.js` and `moderate-m2-keywords.test.js` that expected the wrong blocking rule were turned
around.

## Triggers on the Stack (TRIGGER-STACK-1) -- 2026-12-24

Godot only. Rules: `docs/SYSTEMS.md` Section 17.4.4. Owner asked for it. Edits to `DuelCore.js` and `AI.js`.

| Mechanic | Code | Tests |
|---|---|---|
| Putting triggers on the stack, resolving them | `trigger`, `TRIGGER_RUNS`, `stackTriggers`, `processTriggerQueue` in `src/engine/DuelCore.js` | `src/session/__tests__/triggers.test.js` |
| Upkeep abilities one by one | `upkeepAbilities`, `resolveUpkeep`, `enterPhase` in `DuelCore.js` | same |
| When to stop for a reply: only if an opponent's trigger threatens the player | `worthStopping` in `src/session/cardSupport.js` | same |
| What a trigger says | `triggerText` in `src/session/duelView.js` | same |
| The AI's lookahead plays without the flag | `copyToPlay` in `src/engine/MCTS.js` | same |
| The panel with the card, its owner and its text | `ShowTrigger` in `godot/Scripts/Duel/Hud.cs`, `Announce` in `Director.cs` | seen in recorded duels |

- **Panel time:** 1.2 to 2.6 seconds the first time a card triggers in a duel, by length of text, then 0.9.
- **City of Brass** never dealt its damage in the Godot duel. It does now.
- **AI:** it no longer tries to counter an ability with a counterspell.
- **Left for later:** 14 cards had a trigger in their text and no rules for it. TRIGGER-CARDS-1 below gave them theirs.

## Fix: 14 Cards Whose Triggers Did Nothing (TRIGGER-CARDS-1) -- 2026-12-24

Owner asked for it. Edits to `DuelCore.js`, `cards.js` and `AI.js`. The web game changes too. **Duels change** against
`BLACK_REANIMATOR`, `BLACK_CONTROL` and `BOSS_BLACK` (Hypnotic Specter, harder), and against `BLUE_TEMPO` (Dandan) and
`ARTIFACT_CONTROL` (Su-Chi), both easier.

| Card | Now | Code |
|---|---|---|
| Hypnotic Specter | Discards a card at random if its damage gets through. The player can cast an instant first (Godot) | `selfHurtOpponent`, `discardAtRandom`, `costsACard` in `cardSupport.js` |
| Erg Raiders | 2 damage at your end step if they stayed home | `stayedHome` |
| Whirling Dervish | Grows, and has protection from black, which it lacked too | `hurtOpponentThisTurn`, `turnState.playersHurt` |
| Verduran Enchantress | Offers a card for each enchantment you cast. The AI always draws | `controllerCastEnchantment`, `drawCardController` |
| Fungusaur | A counter each time it is damaged and lives. Damage at the same time counts once | `growFromDamage`, called by `checkDeath` |
| Su-Chi | Adds {C}{C}{C}{C} when it goes to a graveyard. Unspent, that mana burns | `addManaController` |
| Mana Crypt | Flips the coin | `flipOrDamageController` |
| Dandan, Sea Serpent | Need an Island on each side | `attackRequiresDefenderLand`, `sacrificeIfNoIslands` |
| Unstable Mutation | A -1/-1 counter every upkeep | `auraUpkeep` |
| Thicket Basilisk | Destroys what it fights | `blocksDestroyFilter`, `blockedByDestroyFilter` |
| Paralyze | {4} in the upkeep untaps the creature | `auraUpkeep`, `payToUntapSelf` |
| Sandals of Abdallah, War Barge | The second half of their text | `zMove` |

- **AI:** it no longer plans an attack with a creature that the engine won't let attack (`planAttack`).
- **Godot:** triggers from combat damage can be answered. The flow offered nothing in that step before.
- **Determinism:** `emitEvent` numbered triggers from the clock, and the number stayed in the state, so the same seeded duel
  could end with different fingerprints in Node and Godot. It now counts from 0. The Titania's Song emblem still stores
  `Date.now()` as its `enterTs`.
- **Known gap then:** Nicol Bolas, Marsh Viper and Pit Scorpion triggered when their damage was prevented. Fixed in CONTROL-1.

**Tests:** "Cards that had a trigger in their text only" in `src/session/__tests__/triggers.test.js`. TAP-14 in
`tap-centralization.test.js` counted a line that Paralyze no longer needs.

---

## GODOT-ANTE-1: Ante in the Godot Campaign (2026-12-24)

Godot only. Rules: `docs/SYSTEMS.md` Sections 26 and 34.9. Owner approved the fix for Jeweled Bird in `DuelCore.js`.

| What | Where |
|---|---|
| Choice at the start, stakes and trades after a duel, duels without ante | `start`, `settle`, `deckFor` in `src/session/campaign.js` |
| Ante cards in rewards, shops and the starting deck, only with ante | `poolFor` in `src/session/cardPool.js` |
| When Contract from Below, Darkpact, Demonic Attorney, Rebirth, Bronze Tablet, Tempest Efreet and Jeweled Bird can be used | `src/session/cardSupport.js` |
| Darkpact's question | `cardChoice` in `src/session/duelFlow.js` |
| Both stakes and the cards with a new owner, and the `ante` event | `duelView`, `duelEvents` in `src/session/duelView.js` |
| The stakes on the table, and what was won or lost | `Board.cs`, `Director.cs`, `Hud.ShowSpoils` in `godot/Scripts/Duel/` |

- **Fixed in `DuelCore.js`, for the web game too:** `jeweledBirdAnte` put Jeweled Bird into the ante but left it on the
  battlefield, so the card existed twice and could be used every turn. It now leaves play, and does nothing if it has left
  before its ability resolves.

**Tests:** `src/session/__tests__/ante.test.js`, `tests/scenarios/ante-cards.test.js`, and duels with 28 ante cards in the deck in
`godot/Core.Tests/DuelGameTests.cs`.

---

## LORDS-1: Lord of Atlantis, Zombie Master and Sedge Troll (2026-12-25)

Their static abilities were in their text only. The owner approved the changes to the protected files.

| Card | Now | Where |
|---|---|---|
| Lord of Atlantis | Other Merfolk get +1/+1 and islandwalk | `lordEffect` in `cards.js` |
| Zombie Master | Other Zombies get swampwalk and "{B}: Regenerate" | `lordEffect` with `lordAbility` in `cards.js`, `givenAbility` in `layers.js`, `giveAbility` and `ACTIVATE_ABILITY` in `DuelCore.js` |
| Sedge Troll | +1/+1 with a Swamp of its controller's, also a dual land or a land that became one | `collectEffects` in `layers.js` |

- **Godot:** a Zombie shows the ability it was given below its text, and one with another ability asks which to use
  (`givenAbility` in `cardSupport.js`, `notesOn` in `duelView.js`).
- **Gaps found on the way:** closed the same day, see LORDS-2.

**Tests:** `tests/scenarios/lords-and-sedge-troll.test.js`, and four in `src/session/__tests__/cardSupport.test.js`.

## LORDS-2: shrinking creatures, copied lords, Drowned and Diabolic Machine (2026-12-25)

All three are older than LORDS-1, which is how they were found. The owner approved the changes to the protected files.

| Was wrong | Now | Where |
|---|---|---|
| A wounded creature that lost toughness without new damage lived until the next check for deaths | It dies after the action that shrank it. A Vesuvan Doppelganger that copies nothing, 0/0, too | `buryShrunken`, called by `duelReducer` |
| Vesuvan Doppelganger and Dance of Many as a copy of a lord helped nobody | The copy is a lord, also Rohgahh of Kher Keep. One that becomes something else stops at once | `applyPermanentCopy`, `vesuvanRecopy` |
| Drowned and Diabolic Machine had their regeneration in their text only | {B} and {3}: Regenerate | `activated` in `cards.js` |

- **Cost:** the check takes about 0.05 ms per action with 10 permanents on each side, less than half of one `recomputeTypeEffects`.
- **Gaps found on the way:** closed the same day, see COPY-1.

**Tests:** `tests/scenarios/shrinking-creatures-and-copied-lords.test.js`. Boards in four older test files held creatures that
should have been dead, and now have realistic sizes.

## COPY-1: copies have every printed ability, and Kird Ape's size (2026-12-25)

Found with LORDS-2. The owner approved the changes to `DuelCore.js` and `layers.js`.

| Was wrong | Now | Where |
|---|---|---|
| Copies by Vesuvan Doppelganger, Dance of Many and Copy Artifact lacked protection, triggered abilities, counters they enter with, entering tapped, and many rules of single cards | They have everything that is printed | `applyPermanentCopy`, `enteringCopy` in `DuelCore.js` |
| A Doppelganger that changed again would have kept such things from its old form | They go | `withoutPrinted` in `DuelCore.js` |
| Kird Ape was 1/2 without a Forest | 1/1 | `forestBonusTou` in `layers.js` |

- **Gaps found on the way:** closed the same day, see COPY-2.

**Tests:** `tests/scenarios/copies-have-every-printed-ability.test.js`, which compares a copy of every creature with a printed toughness above 0
with its card, field by field.

## COPY-2: copies enter and die as cards do (2026-12-25)

Found with COPY-1. The owner approved closing the gaps, in `DuelCore.js` and `cardHandlers.js`. The behavior follows the official rulings of
Clone, Vesuvan Doppelganger and Primal Clay. The spec is in `docs/SYSTEMS.md` Section 18.6.

| Was wrong | Now | Where |
|---|---|---|
| A copy of Hazezon Tamar, Mold Demon, Primal Clay or Shapeshifter did nothing as it entered | It does what the card does. The copy of a flying Primal Clay flies and picks a form of its own | `enterEffect`, `copyValues` |
| Clone had its own code: no counters to enter with, and it took over tapping, regeneration and the like | It is a copy like the others | `COPIERS`, `enterAsCopy`; its entry in `cardHandlers.js` is gone |
| A Doppelganger that copied a token crashed the duel | It copies the token | `printedOf` |
| A Clone of a token counted as a token, so the card vanished when it left | It is a card | `applyPermanentCopy` |
| A Clone of a Doppelganger, had it used the shared code, would have lost the blue and the upkeep ability | It has both | `copyValues` |
| A copy that left the battlefield lay in the graveyard, hand or exile as the copied card | It is its own card again, and still does what the copied card does as it dies or leaves | `ownCard` and `lastForm` in `zMove`, `findLeftBattlefieldCard` |
| So a Clone came back with Animate Dead as its old form | Its controller picks what it copies | `askWhatToCopy` |

- **Gaps found on the way:** closed the same day, see DEATH-1.

**Tests:** `tests/scenarios/copies-enter-and-die-as-cards-do.test.js`, and `src/session/__tests__/copies.test.js` for the Godot duel.

## DEATH-1: creatures die however they get to the graveyard (2026-12-25)

Found with COPY-2. The owner approved the changes to `DuelCore.js`.

| Was wrong | Now | Where |
|---|---|---|
| "When this creature dies" happened only for damage or toughness 0, not for a creature that was destroyed (Terror, Shatter, Wrath of God) or sacrificed. Rukh Egg, Onulet, Cyclopean Mummy, Personal Incarnation, Abu Ja'far, Soul Net, Sengir Vampire | It always happens, once | `zMove` sends `ON_CREATURE_DIES`; `checkDeath`, Venom and Berserk no longer do |
| It also happened for a creature that was exiled instead of dying (Disintegrate, Whippoorwill) | It doesn't | the same |
| Hazezon Tamar, Mold Demon, Primal Clay and Shapeshifter did nothing as they entered without being cast (Animate Dead). Primal Clay and Shapeshifter kept their old form in the graveyard | They do what they do when cast, and are as printed in the graveyard | `enterEffect`, `zMove` |
| A copy entered untapped although the opponent had Kismet | Tapped | `kismetTaps` in `enteringCopy` |

- The log now says that a creature is destroyed before it says what its death does.
- **Gaps found on the way:** closed the same day, see CONTROL-1.

**Tests:** `tests/scenarios/death-triggers-and-entering.test.js`, for triggers that happen at once (web) and on the stack (Godot).

## CONTROL-1: control, owners, and Auras without a creature (2026-12-25)

The owner asked for the gaps of DEATH-1 to be fixed, and for others found on the way too. Spec: `docs/SYSTEMS.md` Sections 17.3.1 and 18.7.

| Was wrong | Now | Where |
|---|---|---|
| Control Magic and Steal Artifact kept what they took after they were destroyed, and stayed when it left | The card goes back, and the Aura goes | `stealCreature` / `controlCreature`, `attachAura` |
| Taking control untapped a permanent. Steal Artifact also removed its Auras and damage. A card that went back could attack at once | It stays as it is, and has summoning sickness | `changeControl` |
| A stolen creature that died, was exiled or was returned went to the thief | To its owner. The same for one from the opponent's graveyard | `owner`, `zMove` |
| Aladdin kept the artifact when somebody took control of Aladdin | It goes back | `CONTROL_CONDITIONS` |
| Animate Dead: no -1/-0, nothing happened when it was destroyed, and it stayed when the creature left | As printed. With protection from black the creature is sacrificed | `reanimate`, `zMove` |
| An Aura stayed in play if its target was gone before it resolved | It goes to the graveyard | `RESOLVE_STACK`, `auraWithoutHost` |
| Auras stayed in play without their creature while Oubliette or Tawnos's Coffin had it | They go and come back with it | `snapshotAndExileCreature`, `tawnosCoffinReturn` |
| Nicol Bolas, Marsh Viper, Pit Scorpion, Nafs Asp, El-Hajjaj, Spirit Link and lifelink counted prevented damage | Only damage that was dealt | `ON_DAMAGE_DEALT` in `hurt`, `strike` |
| Life lost to Personal Incarnation and Nafs Asp could be prevented like damage | It can't | `loseLife` |
| A token's own "when this dies" or "when this leaves" did nothing, and Dance of Many stayed until the next upkeep | They happen | `leaver` in `emitEvent` |
| Kismet missed creatures that weren't cast, tokens, Mold Demon and Shapeshifter | It taps them | `kismetTaps` |
| Leviathan, Nevinyrral's Disk and Time Vault entered untapped if they weren't cast | Tapped | `zMove`, Transmute Artifact |
| Resurrection returned the latest creature | The one it is aimed at. In the Godot duel the player picks it | `reanimateOwn`, `cardSupport.js` |
| The London mulligan put the card on top of the library | On the bottom | `MULLIGAN` |

- **Web:** the web game doesn't ask for Resurrection's target yet, and still returns the latest creature.

**Tests:** `tests/scenarios/control-and-ownership.test.js`. All 45 fail on the version before. Six older tests that expected the old behavior were updated.

## COMBAT-1: combat, colors, upkeeps and untapping as printed (2026-12-25)

| Was wrong | Now | Where |
|---|---|---|
| An attacker whose blocker was removed hit the player | It stays blocked | `isBlocked` |
| A regenerated creature stayed in combat | It leaves combat | `checkDeath` and the regeneration code |
| An attacker's damage beyond what killed its blockers was lost, for Spirit Link | The last blocker takes the rest | `resolveCombat` |
| Trample ignored damage that Gaseous Form and the like prevented | It was assigned, so only the rest goes to the player | `resolveCombat` |
| A creature with Gaseous Form still hurt the creatures it fought | No combat damage to it or by it | `dealsNone` |
| Creature Bond needed lethal damage | It triggers however the creature dies | `zMove` |
| Damage stayed until the controller's next untap step, also through the opponent's turn | It wears off in the cleanup step | `PHASE.CLEANUP` |
| Lord of the Pit, Juzam Djinn, Serendib Efreet and Ivory Tower did something in every upkeep | In their controller's | `ownUpkeep` |
| Karma hurt the wrong player, Power Surge counted tapped lands | The player whose upkeep it is. Untapped lands, as in `docs/SYSTEMS.md` Section 20 | `ownUpkeep`, the untap step |
| Lord of the Pit and Erhnam Djinn chose for the player, Erhnam Djinn with `Math.random` | The player chooses. Forestwalk lasts until the next upkeep, as do Gabriel Angelfire and Xenic Poltergeist | `lordsUpkeep`, `erhnamsUpkeep`, `eotBuffs` with `until` |
| Howling Mine and Sylvan Library worked in the upkeep, and Sylvan Library was simplified | In the draw step, as printed | `drawForTurn`, `offerSylvan` |
| Winter Orb, Smoke and Damping Field counted permanents that were already untapped, and took the first | One untaps, and the player chooses it | the untap step, `untapOne` |
| Cards of several colors counted as one of them or as none | Each color counts | `hasColor` |
| A Forest under Evil Presence was still a Forest for some cards | Its current type counts | `isLandOf`, `landColors` |
| Titania's Song left activated and mana abilities. Radjan Spirit and Tolaria took nothing away | They take them away | `abilitiesLost`, `removeFlying`, `removeBandingEOT` |
| Two of the same enchantment counted once: Castle, Fortified Area, Weakstone, Orcish Oriflamme, Angelic Voices, Mana Flare, Wild Growth, Gauntlet of Might, Manabarbs, Lifeblood, Wanderlust, Feedback, Warp Artifact, Cursed Land, Fastbond | Each counts | `layers.js`, `DuelCore.js` |
| Gloom turned a cost of {1} into {13} | {4} | `applyCostTax` |
| Consecrate Land kept the other Auras, Chain Lightning made no copy, Sunglasses of Urza added mana | As printed | `enchantLand`, `offerCopy`, `landColors` |

- **X from black mana only:** Drain Life and Consume Spirit take only black mana for X from everybody (`xManaOf`). Before, only the AI kept to it.
- **AI:** winds up a Clockwork Beast in its upkeep when it can put back at least 3 counters (`planUpkeep`).
- **Simplified on purpose:** one Farmstead, Erosion, Power Leak, Curse Artifact or Energy Flux counts per permanent.
- **Web:** a trigger set off by a spell, such as Living Artifact's, waits there until the next action that processes triggers. In the Godot duel it goes on the stack.

**Tests:** `blocked-and-lost-abilities`, `upkeep-and-draw-step`, `statics-and-auras` and `triggers-and-walls` in `tests/scenarios/` (164). 69 of them fail on the version
before. The others, and the 35 in `plain-abilities`, cover cards that no test had named.

## CARD-TEXT-1: about 45 cards as printed (2026-12-25)

Every card in `cards.js` was compared with `scryfall/shandalar-card-pool.json`: costs, mana values, sizes, types, keywords and texts.

- **Numbers:** mana values of X spells, Plague Rats and Force of Nature; sizes of Giant Tortoise, Merfolk Assassin, Goblin Hero, Wall of Bone and Living Wall; the
  costs of Demonic Hordes, Tetsuo Umezawa, Rag Man and Staff of Zegon. Drain Power and Disintegrate are sorceries. A test now checks each mana value against its cost.
- **Blocking (`canBlockDuel`):** Phantom Warrior, Elven Riders, Juggernaut, Ironclaw Orcs.
- **Abilities:** Library of Alexandria needs seven cards in hand (`handSize`). Rocket Launcher waits a turn (`notNew`) and is destroyed at the next end step (`burnsOut`).
  Witch Hunter has its two abilities, Rock Hydra its three, Gaea's Liege makes Forests (`forestWhile`, `layers.js`), Fire Sprites filters mana, Rag Man takes only creature
  cards, Relic Barrier taps only artifacts, Righteousness needs a blocker.
- **Damage:** Pyrotechnics deals 4 (`fixedX`). Drain Life gains no more than the damage, the life or the toughness. Drain Power takes the opponent's floating mana as well.
  Argothian Treefolk ignores artifacts. The shield of Samite Healer and the like (`damageShield`) counts outside combat.
- **When blocks are final:** Giant Badger, Murk Dwellers and Wall of Dust did nothing until after the damage. They trigger beside rampage now (runs `grow` and `banAttack`),
  and Wall of Dust keeps its creature home on its controller's next turn instead of on the turn before that.
- **Kudzu:** triggers when its land becomes tapped, and not each upkeep. That land's controller chooses where it goes (`kudzuSpread`), or nowhere.
- **World rule:** see `docs/SYSTEMS.md` Section 30.
- **Found on the way:** using any ability of Rock Hydra set its counters to 0. An ability that couldn't be paid for still tapped or sacrificed. A permanent cast from the
  hand had no `enterTs`. A card that left the battlefield kept what effects had done to it (`FORGOTTEN_ON_LEAVING`).

Two-Headed Giant of Foriys followed later, see TWO-BLOCKS-1.

**Tests:** `tests/scenarios/card-texts.test.js` (61) and nine in `cardSupport.test.js`. LAND-08 and LAND-P06 follow the new Kudzu.

## AI-ABILITIES-1: the AI uses its creatures, and four cards as printed (2026-12-25)

Spec: `docs/SYSTEMS.md` Sections 6.6 and 6.8.

- **`AI.js`:** the AI never regenerated and never used Royal Assassin, Prodigal Sorcerer, Orcish Artillery, Shivan Dragon, Dragon Whelp, Frozen Shade, Vampire Bats,
  Goblin Balloon Brigade or Holy Armor. New: `planRegeneration`, `planTapper`, `planPump`, `planTakeOff`.
- **Drain Life:** never cast, because X=3 with `X1B` became the cost `31B`. X is paid with black mana only.
- **Berserk:** never cast. New: `berserkTarget`.
- **Its own upkeep and end step:** the AI didn't answer the player there. It does.
- **Vampire Bats and Fire Drake** got +1/+1 instead of +1/+0, and Vampire Bats without a limit (new `usesEachTurn: 2`, checked by `isUsedUp`).
- **Dragon Whelp** wasn't sacrificed after four uses. It shares Nalathni Dragon's rule.
- **Merfolk Assassin** destroyed a tapped creature instead of one with islandwalk (`destroyIslandwalker`).

The opponents got stronger by this. STRENGTH-1 has the measurements.

**Tests:** `tests/scenarios/ai-regeneration.test.js` (17), `tests/scenarios/ai-creature-abilities.test.js` (15), one in `duelFlow.test.js`, and `tests/e2e/ai-creature-abilities.spec.ts`
for the web's AI loop. `AI.sim.test.js` now resolves what the AI activates, as both duel loops do.

## TWO-BLOCKS-1: Two-Headed Giant of Foriys blocks two creatures (2026-12-25)

Since Three-Headed Cyclops (2026-12-28), `alsoBlocks` holds a list, `mostBlocks` replaces `canBlockTwo`, and the block question has `several` in place of `twice`.

- **`DuelCore.js`:** `alsoBlocks` holds the second attacker of a blocker, beside `blockers` (`docs/SYSTEMS.md` Section 5.2). New exports: `canBlockTwo`, which reads the card's text, `blocksOf`
  and `allBlocks`. `DECLARE_BLOCKER`, `getBlockerRecipients`, `isBlocked`, rampage, Giant Badger and the like, Abu Ja'far, Sewers of Estark and Feint count both blocks.
- **Damage of a blocker with several attackers:** its controller chooses the order, as with Blaze of Glory. What was left over was lost. The last one takes it now.
- **`AI.js`:** `planBlock` gives the Giant a second attacker if it survives both, or if the AI is in danger. No opponent has the card, so this only matters once one of them does.
- **`src/session/`:** the block question has `twice`, the creatures that can block two. A block answer takes one attacker or a list, and events and the view always have lists.
- **Godot:** after the first attacker the screen asks "Block a second attacker too?". A click on another blocker, Confirm, or B on the gamepad leaves it at one. The two attackers stand side by side
  with the Giant between them. `--hand=` starts a check duel with given cards.
- **Web:** clicking a second attacker adds it. The board draws no line for the second one.

**Tests:** `tests/scenarios/two-headed-giant.test.js` (15), and `A_two_headed_giant_blocks_two_attackers` in `DuelGameTests.cs`.

## STRENGTH-1: how much stronger the opponents are than in 0.4.2 (2026-12-25)

The same 1055 fights were played with the code of 0.4.2 (`b8b1c9f`) and with the new code: same seeds, decks and life. A script played the player's side, the same way in both. It plays sensibly but
not cleverly, so only the difference means something, not how often it wins. A person wins more.

| Fights | Count | 0.4.2 | New | New, enemies with 15% less life |
|---|---|---|---|---|
| Campaign, starting decks on the road and full decks against mages | 480 | 23% | 16% | 21% |
| Ascent, except mages | 425 | 87% | 83% | 85% |
| Ascent, mages | 150 | 71% | 61% | 68% |
| Ascent, the last mage | 30 | 53% | 33% | 47% |

Of 60 whole Ascents without levels, the script finished 5 in 0.4.2 and 2 now, and it beat 2.4 mages on average, now 1.8. The first act is as easy as before. The difference grows with each act.

All of it together: better play by the AI, and cards that work as printed for both sides. Which part does how much wasn't measured, nor the ascension levels.

The owner chose the last column: enemies in the Godot campaign (`ENEMY_LIFE` in `campaign.js`) and the Ascent (`strength` in `ascentLevels.js`) have 15% less life. The web game is unchanged.

## CARD-ART-1: every card is ready ahead of time in the Godot game (2026-12-25)

| Part | What it does |
|---|---|
| `scripts/godot-art.mjs`, `godot/Art/art.json` | Which Scryfall picture belongs to a card, so the game asks for the picture and needs no search. Holds no pictures. Run `npm run godot:art` after adding cards |
| `CardArt.cs` | Downloads the art of all cards once, several at a time. Without a connection it tries again every 30 seconds, and nothing waits for it |
| `CardStock.cs` | Paints every card ahead of time, on the start screen and on the way. It pauses during duels |
| `FaceStore.cs` | Keeps painted cards on the computer. The name of the file has a hash of all that is printed on the card, so a corrected card is painted again |
| `CardFaces.cs` | A card without art has large rules text instead, in the hand and on the table. If the art arrives later, the card changes where it is shown |
| `CardPainter.ReadyAsync` | A window waits up to 0.4 seconds for its first cards, so it doesn't open on their backs |

Settings has "Card art". Off shows the text cards all the time and downloads nothing.

Measured on the development PC: 748 pictures in 20 seconds, all cards painted in 65 seconds with no frame over 32 ms after the start. The cards of a first duel take 0.4 seconds where they took 1.2, and
where they had to be downloaded they took over half a second each. Shops show their cards after 0.07 to 0.2 seconds.

## AI-CARDS-1: what the AI knows about cards, and the enemies' decks (2026-12-26)

Owner approved the edits to `AI.js`, `DuelCore.js` and `cards.js`. The AI often held cards forever, or cast them at the wrong moment or target. What it knows about each kind of card is now in
`src/engine/aiCards.js`. That file is read-only like `AI.js`: it looks at the state and returns choices.

| What | Where |
|---|---|
| Whose permanent an Aura or a removal spell should go on | `permanentTargets`, `spellTargets` |
| Cards that hit both sides (Balance, Wrath of God, Hurricane, Winds of Change) are cast only when they hurt the player more | `SPELLS`, `SWEEP` |
| What else a spell needs when it is cast, such as the word Magical Hack should change | `castExtras` |
| The size of X: enough for a kill that is worth it, or for the player's last life. Otherwise the AI keeps the spell | `chooseX` |
| Abilities of artifacts, creatures and lands | `planAbility`, `planBoost` |
| Answers to a card's question, such as a color or a land type | `chooseOption`, used by `aiChoice` in `src/session/duelFlow.js` |
| The most valuable set of cards for the mana, without cards it would only hold. Urgent cards come first when it is about to lose | `selectBestCards`, `selectPlayableCards`, `helpsNow` (`AI.js`) |
| Removal is kept for more than small creatures, unless the AI is under pressure | `AI.js` |
| Attacks: takes even trades, but keeps blockers home if the counterattack would kill it | `planAttack`, `keepBlockersHome` |
| Blocks: two creatures together stop a big attacker | `planBlock` |
| A damage shield goes against the most dangerous source | `DuelCore.js` |

- **Decks:** 20 new entries in `ARCHETYPES`, from `PEGASUS_CAVALRY` to `SUMMONER`, for the 15 map enemies and 5 henchmen (`MONSTER_TABLE`, `HENCHMAN_TABLE`). `from` names the original deck. They differ
  from the originals where a card isn't in the game or where a deck was too weak or too strong. Dungeons take their foes from the same tables (`pickFoe`). The 15 older decks stay for saves, town guests,
  garrisons and the mages. The Ascent's rewards still come from the older decks only (`proven` in `src/session/ascent.js`).
- **Tests:** `tests/scenarios/ai-card-knowledge.test.js`.
- **The attacker divides its damage** (2026-12-26, `docs/SYSTEMS.md`, Section 5.4). Whoever controls an attacker with several blockers, or one that tramples, chooses where its damage goes, up to the attacked player. Before, it was always the usual division.
  - Code: `getNextDamageChoice` (kind `attackerDamageOrder`), `shareInTurn` and `isDivision` in `DuelCore.js`, `start` in `duelFlow.js`, the opponent's tile in `DamagePanel.cs`. Tests: `banding-core.test.js`, `AI.banding.test.js`, `duelFlow.test.js`. Others answer with `usualDamage` from `_factory.js`.
  - A single blocker with banding now keeps all of a trampler's damage (CR 702.22j).
- **Banding by the printed rules** (2026-12-26, `docs/SYSTEMS.md`, Section 5.4). Whoever divides the damage may put all of it on one creature. Before, each took lethal damage before the next.
  - Each damage step has its own division, also after first strike. The rest of a band stays blocked when the member that was blocked is gone. Blockers of several creatures (Two-Headed Giant, Blaze of Glory) follow the same rule.
  - Code: `getNextDamageChoice`, `askDivision`, `divideDamage` and `getBandMemberIds` in `DuelCore.js`, the question `damage` in `duelFlow.js`, `DamagePanel.cs`. Tests: `banding-core.test.js`, `AI.banding.test.js`.
  - The AI divides with `spreadDamage` and `focusDamage`. Any AI, not only an aggressive one, attacks in a band if a lesser creature with banding protects its best attacker and both together kill what could block them (`shelters`).
- **Five cards of the original decks that the AI had no use for** (2026-12-26). It can now play every card of all 55 original decks
  that is in the game, with their abilities, Hurr Jackal's too (`cantRegenTarget`). Only Prismatic Dragon's random color goes unused.
  - Helm of Chatzuk gives banding to a small attacker that shields the best one, and they attack in a band (`bandLeader`, `shelters` in `AI.js`), or to a blocker, so that the AI divides the damage (`grantBandingEOT`).
  - Lifelace and the other Laces turn an attacker or a spell into the color of the AI's Circle of Protection, save a target from a spell that looks at colors, and give Northern Paladin and the like something to destroy (`lace`).
  - Jade Monolith takes the damage for a good creature if the AI has the life for it. The engine now picks the source that fights that creature, not one that attacks the AI (`resolveDamageShieldChoice`).
  - Candelabra of Tawnos untaps lands that give more than one mana, for a card out of reach (`planBoost`).
  - Helm of Chatzuk is back in `GOBLIN_RAIDER`, Lifelace and Circle of Protection: Green in `SUMMONER`. Both decks are as strong as before: 41 of 83 duels against 39 of 84, and 80 of 193 against 84 of 193.
- **Ball Lightning** is now sacrificed at the beginning of the end step, as printed, in whoever's turn it is. Before, it stayed until later. It is a trigger on `ON_END_STEP` with the effect `sacrificeSelf`, so it
  uses the stack. The AI casts it only before its attack and when at least half of the damage gets through (`strikesNow`), always attacks with it, and doesn't count on it as a blocker (`isFleeting`).
  Tests: `tests/scenarios/ball-lightning-end-step.test.js`.
- **Raging River and Kismet** (2026-12-27). The AI casts Raging River with two creatures or more (`WHEN` in `aiCards.js`). It knows which
  of its cards enter tapped (`arrivesTapped`), so it pays with no land or Mox that arrives under Kismet, and keeps Ball Lightning.
  Tests: `tests/scenarios/ai-artifacts-enchantments.test.js`.

## CARDS-MISSING-1: the cards of the pool that the game didn't have (2026-12-26)

Owner asked for the missing cards. `scryfall/Shandalar Cardpool.txt` lists 901 cards, and 164 of them were not in `src/data/cards.js`. Now all are. They went in as four batches, from `aerathi_berserker` to the end of `CARD_DB`. The first has 87 of them.

| What | Where |
|---|---|
| Spells that say when they may be cast (Festival, Teleport, Disharmony) | `castOnly`, `CAST_ONLY`, `castableNow` in `DuelCore.js` |
| Counterspells that look at the spell (Flash Counter, Avoid Fate, Rust, Mana Drain, Ring of Immortals) | `CAN_COUNTER` |
| Several targets (Part Water, Touch of Darkness and its like, Dust to Dust) | `moreTargets`, `moreTgts`, `tgt2`; `prepareSpell` in `duelFlow.js` |
| Discounts (Stone Calendar, Planar Gate, Mana Matrix, Power Artifact) and `{X}{X}` | `applyCostTax`, `cheaperAbility`, `xToPay` |
| Spells that cost more or are countered (Nether Void, In the Eye of Chaos, Presence of the Master) | `taxesSpells`, `spellTaxes` |
| Abilities paid with a card (Diamond Valley, Dark Heart of the Wood, Horror of Horrors, Orc General, Necropolis, City of Shadows) | `price`, `ABILITY_PRICES`, `payersFor` |
| Who may attack or block (Arboria, Caverns of Despair, Evil Eye of Orms-by-Gore, Akron Legionnaire, Festival) | `attackBan`, `fightersAllowed`, `canBlockDuel`. The question carries `most`, which Godot shows as "Choose up to 2 attackers" |
| Lands that make more or no mana (City of Shadows, Diamond Valley, The Tabernacle at Pendrell Vale) | `manaPerTap`, `makesNoMana`; `mana.js`, `landMana` in `AI.js` |
| Questions (Cleansing, Recall, Preacher, Goblin Wizard, Triassic Egg) | `MORE_ANSWERS`, `chooseOption` in `aiCards.js` |

- **The AI** uses all of them. It also no longer wastes mana on Spell Blast, Sacrifice and Reset, no longer tries to attack with walls or with creatures that Moat stops, and gets something for its Transmute Artifact, which stopped the duel before (`transmutePlan`).
- **Fixed on the way:** Ancestral Recall and Timetwister drew cards with code of their own, so Fasting and Aladdin's Lamp didn't notice. An AI spell of two colors stopped the duel if the player had an Iron Star or the like.
- **Simplified:** Cleansing asks only for the player's own lands. Preacher's opponent chooses when the ability resolves. Power Artifact doesn't lower an {X}. Two Tabernacles ask for {2} at once. With Library of Leng, Recall returns the best cards without a question.
- **Tests:** `tests/scenarios/missing-cards-rules.test.js`, `missing-cards-ai.test.js`, `src/session/__tests__/missingCards.test.js`, and `Caverns_of_Despair_allows_two_attackers_and_two_blockers` in `DuelGameTests.cs`.

### The other 77

The later batches are in `missing-cards-2-rules.test.js` (creatures, Auras and Glyphs), `missing-cards-3-rules.test.js` (from Firestorm Phoenix to Sorrow's Path) and `missing-cards-4-rules.test.js` (from Adventurers' Guildhouse on).

| What | Where in `DuelCore.js`, if nothing else is said |
|---|---|
| Effects, and the questions they ask | `MORE_EFFECTS`; `QUESTIONS` and `askLater`, `SECOND_ANSWERS`, `SECOND_RUNS`; answers of the AI in `ANSWERS` in `aiCards.js` |
| Revealed hands and libraries (Revelation, Field of Dreams) | `isRevealed`, `topIsRevealed`; `shown` and `top` in `duelView.js`. Godot lays the cards face up |
| Sets (City in a Bottle, Golgothian Sylex) | `src/data/printedIn.js` |
| Exchanges (Juxtapose, Gauntlets of Chaos, Sorrow's Path) | `swapsFor`, `partnersFor`, `changeControl` |
| "Bands with other" (five lands, Master of the Hunt, Shelkin Brownie) | `BAND_QUALITIES`, `hasBandsWithOther`, `bandGroups`; `groups` in the question about bands |
| Cards that are flipped (Chaos Orb, Falling Star) | `flippedOnto`, `FLIPPED` |
| Face-down creatures (Illusionary Mask) | `disguised`, `castMasked`, `turnUp`, `unmasked`; `hidden` in `duelView.js` |
| A game within the game (Shahrazad) | `startSubgame`, `afterSubgame`, `state.outerGame`; `changeGame` in `duelFlow.js` and the event `subgame` |
| Playing a card for the opponent (Word of Command) | `playCommanded`, `landsFor`; `commandTargets` in `cardSupport.js`, `commandPlan` in `aiCards.js` |
| Piles of blockers (Camouflage) | `turnState.camouflaged`, `shufflePiles` |
| A draw (Divine Intervention, Shahrazad) | `over.winner` is null, and `draw` in the view. The stakes go back, the place stays as it was, and nobody loses life |

- **Fixed on the way:** a copy of Lurker or its like was refused, because the copy counted as aimed. Island Sanctuary let the player pick attackers that the engine then refused.
- **Simplified:**
  - Chaos Orb and Falling Star turn over 9 times in 10 and hit what they are aimed at 3 times in 4. Each card beside it in its row is touched 1 time in 4.
  - Illusionary Mask takes exactly what the card costs, and nobody can answer its ability.
  - With Camouflage, a pile has only creatures that can block its attacker.
  - With Word of Command, the opponent makes the choices that the card asks for when it resolves.
  - Shahrazad's game has no mulligans and no ante.
  - Metamorphosis' mana pays for anything. Eureka puts no Auras down. Petra Sphinx and Nebuchadnezzar offer a list of names.
  - Several choices are made on resolution instead of on casting: the second target of Gauntlets of Chaos and Sorrow's Path, Blood of the Martyr, and Orcish Catapult's targets, which are drawn by lot.
  - Frankenstein's Monster exiles cards, and Backdraft finds its sorcery, without a question. Glyph of Delusion finds its Wall the same way. Axelrod Gunnarson always hurts the opponent.

---

## The Rules of Dungeons -- 2026-12-27 (DUNGEON-RULES-1)

Each dungeon always had a rule in the map data, but it did nothing in a duel. All six work now, for both players.
What they do is in `docs/SYSTEMS.md`, Section 9.5.

| What | Where |
|---|---|
| The rule of a duel | `dungeonMod` in the setup (`duelHost.js`), then in the state (`buildDuelState`) |
| Silence | `castableNow` |
| Overload | `overloaded` in `applyCostTax`, and `xToPay` for X |
| Eternal Twilight | `attackBan` |
| Mana Surge | `manaSurge` in `buildDuelState` and `enterPhase`; `surge` in `burnMana` |
| Cursed Ground | `cursed` in `entered`, `createToken`, Dance of Many and Transmute Artifact; `settled` after a choice |
| Power Struggle | `exchangeAtRandom`, set off in `enterPhase`; `exchangeable` for what can be traded |
| Names and texts | `DUNGEON_MODIFIERS`, `dungeonRule` in `MapGenerator.js` |
| Telling the player | the windows `dungeon` and `encounter` in `campaignPlaces.js` and `campaign.js`; `rule` in `duelView.js` |

- **The AI** keeps Ball Lightning until it may attack (`strikesNow`). In Silence it saves no mana for counterspells
  (`canCounter`) and no longer tries to regenerate with an instant. It no longer counts {1} from its pool twice when
  Standing Stones turns it into another color (`planBoost` in `aiCards.js`), which Mana Surge had made common.
- **Removed:** the old Silence, which stopped priority windows and all upkeep triggers. No duel ever had it.
- **Tests:** `src/session/__tests__/dungeonRules.test.js`, and `PW-05` in `phase6.test.js`.

---

## Card Sets -- 2026-12-28 (CARD-SETS-1)

Which cards a journey has, and the rules that come with them. `docs/SYSTEMS.md`, Section 8.4.

| What | Where |
|---|---|
| The sets, and the cards in none of them | `CARD_SETS`, `LATER` in `src/data/cardSets.js` |
| What a journey hands out | `poolFor(ante, cards)` in `cardPool.js`; `startingDeck.js` |
| The set of a journey | `run.cards` in `campaign.js` and `ascent.js`, from `cards` in the setup |
| The question at the start | `SET_CHOICES` in `rules.js`, through `start.json` to `NewJourney` in `Main.cs` |

- **Tests:** `src/session/__tests__/cardSets.test.js` compares Classic with `scryfall/Shandalar Cardpool.txt`.

---

## Lands to collect -- 2026-12-28 (LANDS-1)

`docs/SYSTEMS.md`, Sections 34.6 and 35.3.

| What | Where |
|---|---|
| Which lands there are, and the chances | `mixedLands`, `basicOf`, `LAND_CHANCE` in `src/session/lands.js` |
| Lands in shops | `look`, `landIn`, `shelf` in `campaignPlaces.js` |
| Lands as rewards | `road` in `campaign.js` |
| Balance lands in the Ascent | `balanced`, `balanceChoice` in `lands.js`; `deck` in `ascent.js` |

- **Tests:** `src/session/__tests__/lands.test.js`.

---

## Spectral Chaos enemies and pictures -- 2026-12-28 (SC-WORLD-1)

`docs/SYSTEMS.md`, Section 8.5.

| What | Where |
|---|---|
| The decks, and who plays which | `decksSpectralChaos.js`: `DECKS`, `deckIn`, `CHAOTIC` |
| On the map, in the Ascent, in dungeons | `challenge` in `campaign.js`; `land` in `ascent.js`; `chaotic` in `dungeon.js` |
| Picking cards for a card shop trade | `trade`, `TRADES` in `campaignPlaces.js` |
| Card art that ships | `scripts/chaos-art.py`, `godot-export.mjs`, `CardArt.cs`; credits in `CreditsPanel.cs` |
| Decks for a single duel | `deckList` in `duelView.js`; `DuelScene.cs` |

- **Tests:** `src/session/__tests__/cardSets.test.js`, `campaignPlaces.test.js`.

---

## Spectral Chaos starting decks, themes and prizes -- 2026-12-31 (SC-WORLD-2)

`docs/SYSTEMS.md`, Sections 8.5, 35.1, 35.3 and 35.6.

| What | Where |
|---|---|
| Cards that do nothing alone, and a friend for a second color | `LONELY` in `startingDeck.js`; `FRIENDS` in `difficulties.js` |
| The first deck of the Ascent | `DEALS` in `ascent.js` |
| Themes | `SPECTRAL_THEMES`, `themesIn` in `ascentThemes.js` |
| The second color | `second`, `drawColors`, `run.second` in `ascent.js`; `landFor` in `lands.js` |
| Treasures and quest prizes | `treasures`, `instead` in `cardSets.js`; `treasureLands` in `cardPool.js`; `quests` in `campaignPlaces.js` |
| Very rare cards | `veryRare` in `cardsSpectralChaos.js`; `byChance` in `cardPool.js`; `cardPrice`; the stock in `MapGenerator.js` |
| Records for each card set | `CampaignRecords.cs`; `cards` in the view of a journey |

- **Tests:** `cardSets.test.js`, `ascent.test.js`, `campaign.test.js` in `src/session/__tests__/`; `CampaignRecordsTests.cs`.

---

## Card sets for single duels and the sandbox -- 2026-12-31 (SC-WORLD-3)

`docs/SYSTEMS.md`, Sections 8.4, 8.5 and 34.11.

| What | Where |
|---|---|
| The sets on offer, and the decks a duel starts with | `DUEL_SETS`, `usualDecks` in `rules.js`; `duelSets` in `start.json` |
| The question | `AskDuel`, `DuelSets` in `Main.cs`; `--cards=<id>` skips it |
| Decks of the set | `Cards`, `Usual` in `DuelScene.cs`; `set` in `deckList` (`duelView.js`) |
| A table for each set | `tables` in `sandbox.js` |

- **Tests:** `sandbox.test.js` in `src/session/__tests__/`; `--tour`.

---

## Longer acts, lands by hand and lasting abilities -- 2026-12-31 (ASCENT-LONGER-1)

`docs/SYSTEMS.md`, Sections 35.2 and 35.3.

| What | Where |
|---|---|
| Eight steps, camps on the way | `STEPS`, `stopsWith`, `tierAt` in `ascentMap.js`; the camera in `AscentScene.cs` |
| Adding and taking out basic lands | `lands` in `ascent.js` |
| Abilities gained for good | `gainedForGood`, `modsOf` in `duelView.js`; `Gained` in `CardNode.cs` |
| Lighter mages | `BOSS_WHITE`, `BOSS_BLACK`, `BOSS_RED`, `BOSS_GREEN` in `decksSpectralChaos.js`; `mageLife` in `ascentLevels.js` |
| Inferno only for the player | `powerOf`, `sparesMage` in `ascent.js`; `core/turn.js` |

- **Tests:** `ascent.test.js`, `lands.test.js`, `spectralChaos.test.js` in `src/session/__tests__/`.

---

## Godot playtest requests -- 2026-12-29

| What | Where |
|---|---|
| Tapping mana by hand, untap, paying a cost yourself | `tap`, `untap`, `pay` in `duelFlow.js`; `PlayerInput.cs`; `GameSettings.ManualMana` |
| Counters on cards, and what changes a card | `counters`, `mods` in `duelView.js`; `CardNode.cs`; `Hud.Preview` |
| Room for Auras in a crowded row | `Spread` in `Board.cs` |
| The end of a duel | `Hud.Ending`, and `_finale` under the buttons in `Hud.cs` |
| Several campaigns | `_slots`, `AskSave` in `Main.cs` |
| The deck in a town and on Tab | `deckFrom` in `campaignPlaces.js`; `_Input` in `MapScene.cs` |

- **Tests:** `src/session/__tests__/duelFlow.test.js`, `campaignPlaces.test.js`.

---

## Godot playtest requests, second round -- 2026-12-29

| What | Where |
|---|---|
| Art from the first printing, fetched anew when it changes | `godot-art.mjs`, `Art/art.json`; `Stem` in `CardArt.cs` |
| The table during combat | `LayAttackers`, `InCombat` in `Board.cs`; `RowHeight` in `PlayerInput.Pad.cs` |
| Trample and divided damage hitting the player | `hitEvents` in `duelView.js`; `Hits` in `Director.cs` |
| Readable card text | `PaintFull` in `CardFaces.cs`; `Hud.Preview` |
| The map of the land | `MapOverview.cs`; `ToggleOverview` in `MapScene.cs` |

- **Tests:** `src/session/__tests__/duelFlow.test.js`.
| Attack arrows on that map | `Arrows` in `MapOverview.cs` |
| The larger land and what lies far out | `LARGE_LAND` in `MapGenerator.js`; `ring`, `stretch` in `overworld.js`; `FINDS` in `campaignPlaces.js`; `docs/SYSTEMS.md` 34.2 |
| Dungeon guards give chase | `notice`, `chase` in `src/session/dungeon.js`; `docs/SYSTEMS.md` 34.8 |
| Draining the mages and the player's mana links | `beaten`, `mageLife`, `link` in `src/session/campaignThreats.js`; `docs/SYSTEMS.md` 34.5 |
| Dungeon fortune spots and riddles | `spots` in `src/session/dungeon.js`; `fortune` in `campaignPlaces.js`; `riddles.js`; `answered` in `campaign.js`; `Die` in `Cave.cs` |
| Food carried and bought | `eat` in `campaignThreats.js`; the town page in `campaignPlaces.js`; `STARVING` in `campaign.js` |
| Roads | `layRoads` in `overworld.js`; `ROAD` in `campaign.js`; `Roads` in `Land.cs` |
| Amulets of every color, and what towns give for them | `road` in `campaign.js`; `prize`, `forAmulets` in `campaignPlaces.js` |
| Three decks | `take` on the deck page in `campaignPlaces.js` |
| Creature share of the campaign's starting deck | `deckRole` and `generateStartingDeck` in `src/data/difficulties.js`; `src/session/startingDeck.js` |
| Stock that runs out, the black market, space between towns | `sold`, `contraband` in `src/session/campaignPlaces.js`; `TOWNS_APART` in `MapGenerator.js` |
| Which lands pay for a spell | `planPayment` in `src/session/mana.js` |
| Land Tax and Untamed Wilds: the player picks the land | `searchLand` in `src/engine/core/questions.js` |
| Enemies ramp up with the lairs entered, in nine levels | `src/data/roster.js`, `decksOriginal.js`; `draw`, `renew`, `challenge` in `src/session/campaign.js`; `Figure.Likenesses` |
| Genies and dragons on the Godot map and in duels | `Genie`, `Dragon` in `godot/Scripts/Overworld/Figure.cs`; `Figure.Gestures.cs`; `Known`, `Heights` in `godot/Scripts/Duel/Opponent.cs`; `godot/Models/` |
| Card scripts and the 11 pilot cards | `src/data/cardScripts.js`, `cardsScripted.js`; `src/engine/core/scripts.js`; `scriptSpell`, `scriptAbility` in `aiCards.js`; `scriptUse` in `cardSupport.js`; `docs/SYSTEMS.md` 36 |
| Tapping for mana with the gamepad | `Use` in `godot/Scripts/Duel/PlayerInput.Pad.cs` |

## Tempest, the cards that are data -- 2026-12-31 (TEMPEST-DATA-1)

| What | Where |
|---|---|
| The 104 cards | `src/data/cardsTempest.js`, passed on by `cardsScripted.js` |
| New script steps `discard`, `extraTurn`, `prevent`, `tap`, `tapOrUntap`, groups by color, aims `flyer` and `legend` | `src/data/cardScripts.js`; `core/scripts.js`; `docs/SYSTEMS.md` 36.2 |
| Trigger conditions `otherCreatureEnters`, `opponentCastColor`, `handAtMost`, `selfHurtCreature` | `evaluateCondition` in `core/triggers.js` |
| Steps after a counterspell (Dismiss) | the `counter` case in `DuelCore.js` |
| `cantBlock` (Craven Giant), `keepsStrongTapped` (Marble Titan) | `canBlockDuel` in `core/state.js`; `core/turn.js` |
| `tapDamage` (Ancient Tomb), tapped last in payments | `applyOvergrowthTap` in `DuelCore.js`; `planPayment` in `session/mana.js`; `planTaps` in `AI.js` |
| `attackCostSacLands` for any land (Exalted Dragon) | `DECLARE_ATTACKER` in `DuelCore.js`; `canAttack` in `duelFlow.js` |
| What the AI does with them | `scriptSpell`, `scriptAbility`, `scriptBuff`, `AURAS`, `WHEN` in `aiCards.js` |

- **Simplifications:** the AI gives up a tapped land first for Exalted Dragon. The player picks (TEMPEST-NOTES-2).
- **Tests:** `tests/scenarios/tempest.test.js`.

## Tempest, instants and sorceries -- 2026-12-31 (TEMPEST-SPELLS-1)

| What | Where |
|---|---|
| Groups, counted amounts, several targets | `groupOf`, `countOf`, `runScript` in `core/scripts.js`; `docs/SYSTEMS.md` 36.2 |
| Questions of Diabolic Edict and Coercion, lands that enter tapped | `edict`, `takeCard`, `searchLand` in `core/questions.js` |
| Discarding at random as an additional cost (Sonic Burst) | `CAST_SPELL` in `DuelCore.js`; `EXTRA_COSTS` in `cardSupport.js` |
| Mana Leak | `unlessPays` in the `counter` case of `DuelCore.js` |
| The AI tries out a spell with each target | `scriptPlan`; `laterSpell` and `rally` for what pays off later; `aiCards.js` |

- **Simplification:** Tidal Surge needs at least one target.
- **Tests:** `tests/scenarios/tempest.test.js`.

## Tempest, activated abilities -- 2026-12-31 (TEMPEST-ABILITIES-1)

| What | Where |
|---|---|
| Sacrifices, discards and life as a cost | `ABILITY_PRICES` and `life` in the side abilities of `ACTIVATE_ABILITY`, `DuelCore.js` |
| Asking what to give up | `sacrificesFor` in `cardSupport.js`; `activate` in `duelFlow.js` (`sacIid`, `sacIid2`) |
| Milling, regenerating, cards from the graveyard to the hand | `mill`, `regenerate`, `regrow` in `core/scripts.js` |
| Null Brooch | `counterNoncreature` in `CAN_COUNTER` |
| Shackles | `mod.staysTapped`, read in the untap step (`core/turn.js`) |
| The AI tries out an ability with each target and the cheapest things to give up | `abilityPlan`, `abilityFuel` in `aiCards.js` |

- **Simplifications:** Opportunist looks for damage that is still on the creature. Life can be paid only if some is left.
- **Tests:** `tests/scenarios/tempest.test.js`.

## Tempest, triggers and lasting effects -- 2026-12-31 (TEMPEST-TRIGGERS-1)

| What | Where |
|---|---|
| Triggers with a target | `aimTrigger` in `core/questions.js`; `effect.aim` in the `script` case of `core/triggers.js` |
| New events | `ON_BLOCK` (`core/turn.js`), `ON_CREATURE_DAMAGED` (`core/state.js`), `ON_LAND_PLAYED` (`DuelCore.js`) |
| New conditions, and the ones checked again on resolution | `core/triggers.js` (`ASKED_AGAIN`) |
| Bequeathal; Wall of Tears | `mod.whenHostDies` in `core/state.js`; `endOfCombatBounce` in `core/turn.js` |
| The Medallions and Chill; Choke | `DISCOUNTED`, `taxesColor` in `core/mana.js`; `holdsLands` in `core/turn.js` |
| Hatred | `additionalCost: payLifeX` in `CAST_SPELL`; `maxX` in `duelFlow.js`; `hatred` in `aiCards.js` |
| Shroud from any source stops spells and abilities | `isUntargetable` in `core/state.js` |
| The AI picks a trigger's target, and casts Culling the Weak for a card out of reach | `ANSWERS.aimTrigger`, `planBoost` in `aiCards.js` |

- **Simplifications:** a trigger's target is chosen as it resolves. Hatred takes at least 1 life and leaves at least 1.
- **Tests:** `tests/scenarios/tempest.test.js`, `src/session/__tests__/missingCards.test.js`.

## Tempest, step 2: shadow, Slivers, Spikes, en-Kor, two-color lands -- 2026-12-31 (TEMPEST-SHADOW-1)

| What | Where |
|---|---|
| Shadow | `canBlockDuel` in `core/state.js`; `damageShieldKeyword` (Circle of Protection: Shadow) |
| Abilities from Slivers | `lordSideAbility`, `moreAbilities` in `layers.js`; `giveAbility` in `core/state.js` |
| Counters as a cost | `removes`, `removeCount`, `creatureCounter` in `DuelCore.js` |
| En-Kor; Soltari Guerrillas | `passedOn` in `core/state.js`; `hitUnblocked` in `core/combat.js` |
| Attackers that aren't blocked | `ON_UNBLOCKED`, `selfUnblocked` in `core/turn.js` and `core/triggers.js` |
| Two-color lands | `restsAfterMana`, `tapPain` in `core/mana.js`; `session/mana.js` |
| The AI | `shadowAbility`, `counterAbility` in `aiCards.js`; `planPump` in `AI.js` |

- **Tests:** `tests/scenarios/tempest.test.js`.

## Tempest, step 3: Buyback -- 2026-12-31 (TEMPEST-BUYBACK-1)

| What | Where |
|---|---|
| The 29 cards | `src/data/cardsTempest.js` |
| The price, and Memory Crystal | `withBuyback`, `buybackMana` in `src/engine/core/mana.js` |
| Paying it, and the return to the hand | `canBuyBack`, `buybackPaid`, `CAST_SPELL`, `RESOLVE_STACK` in `DuelCore.js` |
| The questions to the player | `buybackPrice`, `boughtCost` in `src/session/duelFlow.js` |
| The AI | `buyingBack` in `AI.js`, `buybackFuel` in `aiCards.js` |
| Corpse Dance, Verdant Touch, Change of Heart, Imps' Taunt | the ops `dance`, `animate`, `cantAttack`, `mustAttack` in `core/scripts.js` |
| Whim of Volrath | `colorHack` with `textChange: "word"`; the cleanup step restores `wordsBefore` |

- **Rules:** SYSTEMS.md S36.5.
- **Tests:** `tests/scenarios/buyback.test.js`, `src/session/__tests__/missingCards.test.js`.

## Tempest, step 3: white -- 2026-12-31 (TEMPEST-WHITE-1)

| What | Where |
|---|---|
| The 27 cards | `src/data/cardsTempest.js` |
| Their ops | `core/scripts.js`: `digFor` to `giveOrders` in SYSTEMS.md S36.2 |
| "Becomes the target" | `targeted` in `DuelCore.js`, `selfTargeted` in `core/triggers.js` |
| Blocking limits, Light of Day, Rolling Stones | `mostBlocks` in `core/combat.js`, `dazzled` in `core/state.js`, `heldByDefender` in `DuelCore.js` |
| Shields: Temper, Samite Blessing, Penance, Hidden Retreat, Kor Chant | `growingShield`, `turnState.voids` and `turnState.muted`, and the shield modes `guard` and `redirect` in `core/state.js` |
| Oracle en-Vec | `ordersNow`, `state.orders` in `DuelCore.js` and `core/turn.js` |
| The questions | `protectColor`, `study`, `orders`, `keepOnly`, `guardSource` in `core/questions.js` |
| Fix: a "you may" trigger of a creature that has died did nothing | `RESOLVE_CHOICE` in `DuelCore.js` |
| The AI | `whiteSpell`, `whiteAbility` in `aiCards.js` |

- **Rules:** SYSTEMS.md S36.6.
- **Tests:** `tests/scenarios/tempest.test.js`, `src/session/__tests__/missingCards.test.js`.

## Rules, targets and libraries -- 2026-12-31 (TEMPEST-NOTES-3)

| What | Where |
|---|---|
| Premodern plays by Modern rules, and ten poison counters lose in every ruleset | `cardSets.js`, `rulesets.js` |
| A library search shows the whole library. Cards that can't be picked are darker | `searchLand` in `core/questions.js`, `Waiting.Others`, `Choice.ToSee` in `Hud.cs` |
| Harrow asks for each of its two lands, which may be the same type | `core/questions.js` |
| A button switches between both graveyards, which are shown whole | `Graveyard` and `LookThrough` in `PlayerInput.cs` |
| "player" and "opponent" for turns and phases | `duelLog.js`, `Hud.cs`, `Director.cs` |
| Coercion and the like show the cards | `duelView.js`, `Hud.cs` |
| Auto-pass can be turned off, and "Pass until my turn" | `everyStep`, `passTurn` in `duelFlow.js`; `GameSettings.AutoPass` |
| The color spheres are normal triggers, so the AI uses them | `cards.js`, `canSpare` in `aiCards.js` |
| The AI counts Ball Lightning for less when it picks a creature to return | `AI.js` |
| While you aim, the target is raised, outlined, named and shown large. The targets of your opponent's spells are marked too | `Board.Mark`, `ShowTargets`, `Director.Point` |
| The entrance of Force of Nature | `Giant` in `Effects.Summons.cs`, `godot/Models/force_of_nature.glb` |
| "Token" in the type line | `tokens.js`, `duelView.js`, `FaceStore.Look` 4 |
| A blocked creature runs at the player only if it deals trample damage to them | `hitEvents` in `duelView.js` |
| Milled cards turn over and go from the library to the graveyard | `mill` in `duelView.js`, `Director.Mill` |
| Prompts are instructions, not questions: "Coercion: choose a card to discard", "Cosmic Horror: you may pay its upkeep cost" | `duelFlow.js`, `core/questions.js`, `core/turn.js`, `cardsTempest.js`, `PlayerInput.cs`, `Main.cs`, `ascent.js` |
| The D-pad keeps the rows of a crowded combat apart | `RowHeight` and `Toward` in `PlayerInput.Pad.cs` |

- **Card tests:** "Two graveyards, and the opponent's hand" and "Force of Nature comes into play". The one with Wasteland has nonbasic
  lands to target.
- **Tests:** `cardSupport.test.js`, `triggers.test.js`, `missingCards.test.js`, `duelLog.test.js`, `tempest.test.js`.

## Choices and wording -- 2026-12-31 (TEMPEST-NOTES-2)

| What | Where |
|---|---|
| The player picks the land for Exalted Dragon and Leviathan | `sendOut` in `src/session/duelFlow.js`; `lands` on `DECLARE_ATTACKER` in `DuelCore.js` |
| A land search is shown, even with only one kind of land left | `playerChoice` in `duelFlow.js` |
| "Cancel", "Done", "Concede", "Respond?", "choose a target" and other prompts in Magic's own terms | `duelFlow.js`, `core/questions.js`, `PlayerInput.cs`, `ascent.js`, `campaign.js` |

- **Tests:** `src/session/__tests__/missingCards.test.js`.

## The owner's notes on the card tests -- 2026-12-31 (TEMPEST-NOTES-1)

- **What an Aura does** is shown beside its creature, from the Aura's text: "Pacifism: Can't attack or block" (`auraDoes` in `duelView.js`).
- **Soul Warden:** the event of a trigger comes after the events that set it off (`duelEvents`), and there is a round of priority.
- **The AI and Pacifism:** a creature that can neither attack nor block (`isIdle`) counts for a third. The AI doesn't enchant it, and
  removes another one first.
- **The list of card tests scrolls** once it is too long for the screen, with Back below it (`Lengthen` in `WindowPanel.cs`).
- **Premodern** is a card pool for single duels and the sandbox (`docs/SYSTEMS.md`, Section 8.4).
- **Serra Angel** (the model): the end of the head came out at the throat as she looked up, and her hair sank into her back. The
  shape `HairHangs` keeps it behind her.
- **Tests:** `tempest.test.js`, `duelFlow.test.js`, `cardSets.test.js`, and the gamepad tour for the list.

---

## Tempest, step 3: blue -- 2026-12-31 (TEMPEST-BLUE-1)

| What | Where |
|---|---|
| The 36 cards | `src/data/cardsTempest.js` |
| New steps and aims | `src/data/cardScripts.js`, `src/engine/core/scripts.js` (`docs/SYSTEMS.md` S36.2) |
| The questions they ask: Intuition, Dream Cache, Ransack, Fade Away, Mana Severance, Legerdemain, Mana Breach, Equilibrium, Precognition | `src/engine/core/questions.js` |
| Propaganda, Volrath's Curse, Interdict, Meditate, Intruder Alarm, Escaped Shapeshifter and the other lasting rules | `DuelCore.js`, `core/lands.js`, `core/turn.js`, `core/state.js`, `layers.js` (`docs/SYSTEMS.md` S36.7) |
| What the AI does with them, and how many attackers it can pay for | `src/engine/aiCards.js` (`blueSpell`, `blueAbility`, `AURAS`, `ANSWERS`), `AI.js` (`planAttack`) |
| What the player is offered and asked | `src/session/cardSupport.js`, `duelFlow.js`, `mana.js`. The attack prompt names the price (`PlayerInput.cs`) |
| Clone and its like no longer count as targeting what they copy | `DuelCore.js` (`targeted`) |
| Prompts name what is sacrificed: "choose a creature to sacrifice" instead of "choose one to sacrifice" | `duelFlow.js` (`aKind`) |
| The gamepad's "Next target" no longer skips creatures, because the one under the cursor stands a little higher | `PlayerInput.Pad.cs` (`AtRest`) |
| Tests | `tests/scenarios/tempest.test.js`, `src/session/__tests__/missingCards.test.js`, card tests `tempest-blue`, `tempest-blue-combat`, `tempest-ai-blue` |

---

## Tempest, step 3: black -- 2026-12-31 (TEMPEST-BLACK-1)

| What | Where |
|---|---|
| The 34 cards, and the Zombie of Sarcomancy | `src/data/cardsTempest.js`, `tokens.js` |
| New steps and aims | `src/data/cardScripts.js`, `src/engine/core/scripts.js` (`docs/SYSTEMS.md` S36.2) |
| The questions they ask: Abandon Hope, Carrionette, Cannibalize, Crovax, Extinction, Mind Maggots, Volrath's Dungeon, Minion of the Wastes | `src/engine/core/questions.js` |
| Abilities in the graveyard, mana per counter or mana value, Coffin Queen, damage events | `DuelCore.js`, `core/state.js`, `core/triggers.js`, `core/turn.js`, `layers.js` (`docs/SYSTEMS.md` S36.8) |
| What the AI does with them. It casts Necrologia in its own end step | `src/engine/aiCards.js` (`blackSpell`, `blackAbility`, `AURAS`, `ANSWERS`), `AI.js` (`planEnd`) |
| What the player is offered and asked. Carrionette lies beside the hand while it can be used from the graveyard | `src/session/cardSupport.js`, `duelFlow.js`, `duelView.js` |
| Amounts, such as life to pay, mana to prevent damage or kicks, are chosen with a slider instead of one button for each number. It is the picker that spells with X had, now with a slider too. Two numbers stay buttons | `Waiting.Amounts` (`DuelGame.cs`), `PickNumber` (`Hud.cs`), `PlayerInput.cs` |
| The six card tests that the owner has finished are off the list | `src/session/testDecks.js` |
| Tests | `tests/scenarios/tempest.test.js`, `src/session/__tests__/missingCards.test.js`, card tests `tempest-black`, `tempest-black-graveyard`, `tempest-ai-black` |

## Tempest, step 3: red, and coin flips -- 2027-01-01 (TEMPEST-RED-1)

| What | Where |
|---|---|
| The 35 cards, and the Goblin of Mogg Infestation | `src/data/cardsTempest.js`, `tokens.js` |
| New steps and aims | `src/data/cardScripts.js`, `src/engine/core/scripts.js` (`docs/SYSTEMS.md` S36.2) |
| The questions of Mogg Assassin and Rathi Dragon | `src/engine/core/questions.js` |
| Doubled and divided damage, attacking and blocking alone, attack conditions | `DuelCore.js`, `core/state.js`, `core/turn.js`, `core/triggers.js`, `layers.js` (`docs/SYSTEMS.md` S36.9) |
| What the AI does with them | `src/engine/aiCards.js` (`redSpell`, `redAbility`, `thunderPlan`, `scorchPlan`), `AI.js` |
| What the player is offered and asked | `src/session/cardSupport.js`, `duelFlow.js`, `godot/Scripts/Duel/PlayerInput.cs` |
| Coin flips of all cards, old ones too: Mana Clash, Mana Crypt, Bottle of Suleiman, Goblin Artisans, Mijae Djinn, Ydwen Efreet, Pandora's Box | `flipFor` (`DuelCore.js`), `coinEvents` (`src/session/duelView.js`) |
| The coin: a sun on the winning side, a cross on the other. It lands before anything that depends on it happens | `godot/Scripts/Duel/Effects.Coins.cs`, `Director.cs`, sounds `flip` and `coin` |
| Tests | `tests/scenarios/tempest.test.js`, `src/session/__tests__/missingCards.test.js`, card tests `tempest-red`, `tempest-red-combat`, `tempest-ai-red`, `coin-flips` |

## Tempest, step 3: green -- 2027-01-01 (TEMPEST-GREEN-1)

| What | Where |
|---|---|
| The 38 cards, and the Dog of Mongrel Pack | `src/data/cardsTempest.js`, `tokens.js` |
| New steps | `src/data/cardScripts.js`, `src/engine/core/scripts.js` |
| The questions of Crashing Boars and Reap, and searches for a creature card | `src/engine/core/questions.js` |
| Forced blocks, one blocker, Song of Serenity, Root Maze, Recycle, uncounterable spells | `DuelCore.js`, `core/state.js`, `core/turn.js`, `core/triggers.js`, `core/effects.js`, `layers.js` (`docs/SYSTEMS.md` S36.10) |
| What the AI does with them | `src/engine/aiCards.js` (`greenSpell`, `greenAbility`, `WHEN`, `ANSWERS`) |
| The counters of Elven Rite are divided like the damage of Rolling Thunder | `src/session/duelFlow.js` |
| Tests | `tests/scenarios/tempest.test.js`, card tests `tempest-green`, `tempest-green-combat`, `tempest-ai-green` |

## Tempest, step 3: artifacts, lands and multicolor -- 2027-01-01 (TEMPEST-ARTIFACT-1)

| What | Where |
|---|---|
| The 37 cards, and the tokens of Hornet Cannon, Echo Chamber and Volrath's Laboratory | `src/data/cardsTempest.js`, `tokens.js` |
| New steps and their questions | `src/data/cardScripts.js`, `src/engine/core/scripts.js`, `questions.js` |
| Costs, Reflecting Pool, forced attacks and blocks, Static Orb, Coat of Arms, Watchdog, Ensnaring Bridge | `DuelCore.js`, `core/mana.js`, `core/lands.js`, `core/turn.js`, `core/state.js`, `core/triggers.js`, `layers.js` (`docs/SYSTEMS.md` S36.11) |
| What the AI does with them | `src/engine/aiCards.js` (`artifactSpell`, `ARTIFACT_ABILITIES`, `WHEN`, `ANSWERS`) |
| The Premodern decks, now 32 | `src/data/decksPremodern.js` |
| Tests | `tests/scenarios/tempest.test.js`, card tests `tempest-artifacts`, `tempest-artifacts-board`, `tempest-lands`, `tempest-ai-artifacts` |

## Tempest, step 4: Keepers, Oaths, Licids and the ten cards of section 4 -- 2027-01-01 (TEMPEST-LAST-1)

| What | Where |
|---|---|
| The 32 cards and the Beast token | `src/data/cardsTempest.js`, `tokens.js` |
| New steps and their questions | `src/data/cardScripts.js`, `src/engine/core/scripts.js`, `questions.js` |
| Dream Halls, Aluren, Invasion Plans, Humility, Volrath's Shapeshifter, Booby Trap, delayed spells | `DuelCore.js`, `core/mana.js`, `core/state.js`, `core/triggers.js`, `core/turn.js`, `layers.js` (`docs/SYSTEMS.md` S36.12) |
| What the AI does with them | `src/engine/aiCards.js` (`keeperAbility`, `licidAbility`, `hallsPlan`, `invasionBlocks`, `WHEN`, `ANSWERS`), `src/session/duelFlow.js` |
| The search box for card names | `godot/Scripts/Duel/Hud.cs` (`Search`), `PlayerInput.cs`, `godot/Core/Duel/DuelGame.cs` (`Waiting.Search`) |
| Tests | `tests/scenarios/tempest.test.js`, card tests `tempest-keepers`, `tempest-licids`, `tempest-ai-licids`, `tempest-decided`, `tempest-names`, `tempest-ai-decided` |

## Urza's block, step 3

| What | Where |
|---|---|
| Auras that come back | `auraBuried` in `core/state.js` |
| Sleeping enchantments | `wake` and `sleep` in `core/scripts.js`, `wakes` in `DuelCore.js`, conditions in `core/triggers.js` |
| Verse enchantments and free spells | `upTo`, `keepOrSacrifice`, `counterTarget` in `core/scripts.js` and `questions.js` (`docs/SYSTEMS.md` S36.16) |
| What the AI does with them | `URZA_SPELLS`, `URZA_ABILITIES`, `WHEN`, `ANSWERS` in `aiCards.js` |
| Tests | `tests/scenarios/urza.test.js`, card tests `urza-auras`, `urza-verses`, `urza-sleeping`, `urza-ai-verses` |

## Playtest fixes (2027-01-01, second batch)

| What | Where |
|---|---|
| Triggered abilities choose their target as they go on the stack | `stackTriggers` in `core/triggers.js`, `aimTrigger` in `core/questions.js` |
| Soltari Guerrillas, en-Kor and others are offered in combat | `scriptUse` in `session/cardSupport.js` |
| Life paid as a cost shows before the spell resolves | `Director.cs` |
| The entrance of Lord of the Pit (our own demon, black; smoke and claw swipes) | `Demon` in `Effects.Summons.cs`, `smoky` in `apparition.gdshader`, `godot/Models/lord_of_the_pit.glb` |
| Spirit and Saproling token art from Magic Player Rewards | `CHOSEN` in `scripts/godot-art.mjs` |

## Playtest fixes (2027-01-01)

| Problem | Fix | Where |
|---|---|---|
| Lotus buttons spelled the colors out | Mana symbols | `symbols` in `duelFlow.js`, `ShowSymbols` in `Hud.cs` |
| A sacrificed Lotus couldn't be taken back | It can, until the mana is used (`docs/SYSTEMS.md` S36.15) | `sacrificeKept` in `DuelCore.js` |
| A cancelled Fling stayed in the air | It goes back to the hand | `PlayerInput.Ask` |
| The AI held back Iron Star's {1} for cards it couldn't all cast | Only the most it could cast together | `canSpare` |
| No way to stop passing | A "Stop passing" button | `keepPriority` in `duelFlow.js`, `DuelScene.cs` |
| The log didn't say what Master Decoy tapped | "activates ... targeting ..." | `activationLine` in `DuelCore.js` |

## Urza's block, step 2

| What | Where |
|---|---|
| Cycling | `CYCLE` and `cyclingCost` in `DuelCore.js`, `withCycling` and `playOrCycle` in `duelFlow.js`, `planCycle` in `aiCards.js` |
| Echo | `ownUpkeep` in `core/upkeep.js`, shown by `duelView.js` |
| New steps and their questions | `core/scripts.js`, `core/questions.js` (`docs/SYSTEMS.md` S36.14) |
| Tests | `tests/scenarios/urza.test.js`, `duelFlow.test.js`, card tests `urza-cycling`, `urza-echo`, `urza-ai-echo` |

## Urza's block, step 1

| What | Where |
|---|---|
| The 218 cards | `src/data/cardsUrza.js` |
| New steps and their questions | `src/data/cardScripts.js`, `src/engine/core/scripts.js`, `questions.js` |
| Counted mana, counters, blocking, global effects, half life as a cost | `DuelCore.js`, `core/state.js`, `core/triggers.js`, `core/upkeep.js`, `layers.js` (`docs/SYSTEMS.md` S36.13) |
| What the AI does with them | `src/engine/aiCards.js` (`URZA_SPELLS`, `URZA_ABILITIES`, `WHEN`, `ANSWERS`), `AI.js` (counted mana) |
| Tests | `tests/scenarios/urza.test.js`, card tests `urza-counted`, `urza-reveal`, `urza-sacrifice`, `urza-hands`, `urza-ai` |

## Urza's block, step 4: the white cards -- 2027-01-01

| What | Where |
|---|---|
| The 36 white cards with a rule of their own | `cardsUrza.js`; new ops `rector`, `catastrophe`, `flicker`, `planarBirth`, `replenish`, `fetchDead`, `humble`, `petrify` in `core/scripts.js` |
| Pariah, Worship, Tethered Griffin, Serra Avatar, Waylay | `hurt` in `core/state.js`; `getLifeFloor` and `ownRules` in `DuelCore.js`; cleanup in `core/turn.js` |
| Opalescence | `nonAuraEnchantment` and `sizedByValue` in `layers.js` |
| The AI's use of them | `URZA_SPELLS`, `URZA_ABILITIES` in `aiCards.js` |
| Tests | `tests/scenarios/urza-own.test.js`; card tests `urza-white`, `urza-ai-white` |

## Urza's block, step 4: the blue cards -- 2027-01-01

| What | Where |
|---|---|
| The 49 blue cards with a rule of their own | `cardsUrza.js`; new ops in `core/scripts.js`, new questions in `core/questions.js` |
| Arcane Laboratory, Energy Field, Tinker's cost | `castableNow`, `ownRules` and `CAST_SPELL` in `DuelCore.js`; `hurt` in `core/state.js` |
| Beebles, Metathran Elite, Fog Bank, Osprey | `canBlockDuel` in `core/state.js`, `core/combat.js`, `layers.js` |
| Back to Basics, Somnophore, Fatigue | `core/turn.js` |
| The AI's use of them | `URZA_SPELLS`, `URZA_ABILITIES`, `ANSWERS` in `aiCards.js` |
| Tests | `tests/scenarios/urza-own.test.js`; card tests `urza-blue`, `urza-ai-blue` |

## Urza's block, step 4: the black cards -- 2027-01-01

| What | Where |
|---|---|
| The 40 black cards with a rule of their own | `cardsUrza.js`; new ops in `core/scripts.js`, new questions in `core/questions.js`, new conditions in `core/triggers.js` |
| Contamination, Bubbling Muck, Planar Void | `contaminated` in `core/lands.js`; `manaPerTap`, `TAP_LAND` and `ownRules` in `DuelCore.js` |
| Engineered Plague, Treacherous Link, Apprentice Necromancer | `layers.js`, `hurtCreature` in `core/state.js`, `core/turn.js` |
| The AI's use of them | `AURAS`, `WHEN`, `URZA_SPELLS`, `URZA_ABILITIES`, `ANSWERS` in `aiCards.js` |
| Tests | `tests/scenarios/urza-own.test.js`; card tests `urza-black`, `urza-ai-black` |

## Urza's block, step 4: the red cards -- 2027-01-01

| What | Where |
|---|---|
| The 41 red cards with a rule of their own | `cardsUrza.js`; new ops in `core/scripts.js`, new questions in `core/questions.js`, new conditions in `core/triggers.js` |
| Okk, Viashino Bey, Outmaneuver | `core/turn.js`, `core/combat.js` |
| Falter, Sulfuric Vapors | `canBlockDuel`, `hurt` and `hurtCreature` in `core/state.js`; `resolveEff` in `DuelCore.js` |
| Scald, Covetous Dragon, Pyromancy | `TAP_LAND`, `ownRules` and the ability costs in `DuelCore.js` |
| The AI's use of them | `AURAS`, `WHEN`, `URZA_SPELLS`, `URZA_ABILITIES`, `ANSWERS` in `aiCards.js` |
| Tests | `tests/scenarios/urza-own.test.js`; card tests `urza-red`, `urza-ai-red` |

## Urza's block, step 4: the green cards -- 2027-01-01

| What | Where |
|---|---|
| The 31 green cards with a rule of their own | `cardsUrza.js`; new ops in `core/scripts.js`, new questions in `core/questions.js`, new conditions in `core/triggers.js` |
| Carpet of Flowers' second main phase | `ON_SECOND_MAIN` in `core/turn.js` |
| Crosswinds, Child of Gaea | `layers.js`, `core/upkeep.js` |
| Compost, Emperor Crocodile, Fertile Ground, Vernal Bloom, Multani's Presence | `DuelCore.js`, `src/session/mana.js`, `AI.js` |
| The AI's use of them | `OTHER_AURAS`, `WHEN`, `URZA_SPELLS`, `URZA_ABILITIES`, `ANSWERS` in `aiCards.js` |
| Tests | `tests/scenarios/urza-own.test.js`; card tests `urza-green`, `urza-ai-green` |

## Urza's block, step 4: the artifacts and lands -- 2027-01-01

| What | Where |
|---|---|
| The 50 artifacts and lands with a rule of their own | `cardsUrza.js`; new ops in `core/scripts.js`, new questions in `core/questions.js`, new conditions in `core/triggers.js` |
| Attack, block, cost and untap limits | `DuelCore.js`, `core/turn.js`, `core/state.js`, `core/mana.js` |
| Continuous effects | `layers.js` |
| The Gnome and Phyrexian Minion tokens | `src/data/tokens.js` |
| The AI's use of them | `WHEN`, `URZA_ABILITIES`, `ANSWERS` in `aiCards.js` |
| Tests | `tests/scenarios/urza-own.test.js`; card tests `urza-artifacts`, `urza-ai-artifacts` |

## Urza's block, step 4: the four with a decision -- 2027-01-01

| What | Where |
|---|---|
| Abundance | `performDraws` in `core/state.js`, `abundance` in `core/questions.js` |
| Defensive Formation | `getNextDamageChoice` in `core/combat.js` |
| Scrying Glass | `scryingGlass` in `core/scripts.js`, `glassNumber` and `glassColor` in `core/questions.js` |
| Telepathy | `isRevealed` in `core/questions.js` |
| Tests | `tests/scenarios/urza-own.test.js`; card tests `urza-choices`, `urza-ai-choices` |

## Playtest notes on the Tempest card tests -- 2027-01-01

| What | Where |
|---|---|
| Abilities that Slivers are given, and a Sliver's own bonus, show in the list of changes | `lentBy` and `givenBy` in `session/duelView.js` |
| The Thopter token's picture is the one from Mirrodin Besieged | `CHOSEN` in `scripts/godot-art.mjs` |
