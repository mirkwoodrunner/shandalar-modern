# Third-Party Notices

The Godot game also ships whole parts made by others: Godot, .NET, ClearScript with V8, Newtonsoft.Json and three fonts.
Their licenses are in the `licenses` folder of each build, put there by `scripts/godot-licenses.mjs`.

This project is GPL-3.0-or-later. The table below tracks every place code was
adapted from a third-party GPL-3.0 source, per the policy in `CLAUDE.md`.

Where an entry names `DuelCore.js`, the code may now be in a file under `src/engine/core/`, which is part of DuelCore.

| Date | Component | Adapted From | Source Path | License |
|------|-----------|--------------|--------------|---------|
| 2026-07-01 | Ali Baba (`tapTargetWall`, DuelCore.js) | Card-Forge/forge | a/ali_baba.txt | GPL-3.0 |
| 2026-07-01 | Amnesia (`discardAllNonland`, DuelCore.js) | Card-Forge/forge | a/amnesia.txt | GPL-3.0 |
| 2026-07-01 | Argivian Archaeologist (`returnArtifactFromGYToHand`, DuelCore.js) | Card-Forge/forge | a/argivian_archaeologist.txt | GPL-3.0 |
| 2026-07-01 | Argivian Blacksmith (`preventDamage2ArtifactCreature`, DuelCore.js) | Card-Forge/forge | a/argivian_blacksmith.txt | GPL-3.0 |
| 2026-07-01 | Army of Allah (`pumpAttackersPower2EOT`, DuelCore.js) | Card-Forge/forge | a/army_of_allah.txt | GPL-3.0 |
| 2026-07-01 | Artifact Blast (`counterArtifact`, DuelCore.js) | Card-Forge/forge | a/artifact_blast.txt | GPL-3.0 |
| 2026-07-01 | Carrion Ants (reused `pumpSelf`, DuelCore.js) | Card-Forge/forge | c/carrion_ants.txt | GPL-3.0 |
| 2026-07-01 | Castle (continuous effect, layers.js `collectEffects`) | Card-Forge/forge | c/castle.txt | GPL-3.0 |
| 2026-07-01 | Chaoslace (`colorLace`, DuelCore.js) | Card-Forge/forge | c/chaoslace.txt | GPL-3.0 |
| 2026-07-01 | Coal Golem (`addMana3Red`, DuelCore.js) | Card-Forge/forge | c/coal_golem.txt | GPL-3.0 |
| 2026-07-01 | Conservator (`preventDamage2Self`, DuelCore.js) | Card-Forge/forge | c/conservator.txt | GPL-3.0 |
| 2026-07-01 | Deathlace (`colorLace`, DuelCore.js) | Card-Forge/forge | d/deathlace.txt | GPL-3.0 |
| 2026-07-01 | Desert Twister (reused `destroy`, DuelCore.js) | Card-Forge/forge | d/desert_twister.txt | GPL-3.0 |
| 2026-07-01 | Exorcist (`destroyBlackCreature`, DuelCore.js) | Card-Forge/forge | e/exorcist.txt | GPL-3.0 |
| 2026-07-01 | Feldon's Cane (`shuffleGYIntoLibrary` + `exile` cost token, DuelCore.js) | Card-Forge/forge | f/feldons_cane.txt | GPL-3.0 |
| 2026-07-01 | Fellwar Stone (`addManaReflected`, DuelCore.js) | Card-Forge/forge | f/fellwar_stone.txt | GPL-3.0 |
| 2026-07-01 | Fortified Area (continuous effect, layers.js `collectEffects`) | Card-Forge/forge | f/fortified_area.txt | GPL-3.0 |
| 2026-07-01 | Fountain of Youth (reused `gainLife1`, DuelCore.js) | Card-Forge/forge | f/fountain_of_youth.txt | GPL-3.0 |
| 2026-07-01 | Ghosts of the Damned (reused `debuffTargetPower1EOT`, DuelCore.js) | Card-Forge/forge | g/ghosts_of_the_damned.txt | GPL-3.0 |
| 2026-07-01 | Glasses of Urza (`revealHand`, DuelCore.js) | Card-Forge/forge | g/glasses_of_urza.txt | GPL-3.0 |
| 2026-07-01 | Grapeshot Catapult (`damage1Flying`, DuelCore.js) | Card-Forge/forge | g/grapeshot_catapult.txt | GPL-3.0 |
| 2026-07-01 | Hell Swarm (reused `globalDebuffPower1EOT`, DuelCore.js) | Card-Forge/forge | h/hell_swarm.txt | GPL-3.0 |
| 2026-07-01 | Hyperion Blacksmith (`tapOrUntapArtifact`, DuelCore.js) | Card-Forge/forge | h/hyperion_blacksmith.txt | GPL-3.0 |
| 2026-07-01 | Jandor's Ring (reused `draw1` + `discardLastDrawn` cost token, DuelCore.js) | Card-Forge/forge | j/jandors_ring.txt | GPL-3.0 |
| 2026-07-01 | Lifelace (`colorLace`, DuelCore.js) | Card-Forge/forge | l/lifelace.txt | GPL-3.0 |
| 2026-07-01 | Marsh Gas (`globalDebuffPower2EOT`, DuelCore.js) | Card-Forge/forge | m/marsh_gas.txt | GPL-3.0 |
| 2026-07-01 | Miracle Worker (`destroyAuraOnOwnCreature`, DuelCore.js) | Card-Forge/forge | m/miracle_worker.txt | GPL-3.0 |
| 2026-07-01 | Mishra's Workshop (`applyOvergrowthTap` amount override, DuelCore.js) | Card-Forge/forge | m/mishras_workshop.txt | GPL-3.0 |
| 2026-07-01 | Moat (DECLARE_ATTACKER legality gate, DuelCore.js) | Card-Forge/forge | m/moat.txt | GPL-3.0 |
| 2026-07-01 | Natural Selection (`scryTop3Reveal`, DuelCore.js) | Card-Forge/forge | n/natural_selection.txt | GPL-3.0 |
| 2026-07-01 | Obelisk of Undoing (`bouncePermanentControlled`, DuelCore.js) | Card-Forge/forge | o/obelisk_of_undoing.txt | GPL-3.0 |
| 2026-07-01 | Orcish Mechanics (`damage2Any` + `sacArt` cost token, DuelCore.js) | Card-Forge/forge | o/orcish_mechanics.txt | GPL-3.0 |
| 2026-07-01 | Piety (`pumpBlockersToughness3EOT`, DuelCore.js) | Card-Forge/forge | p/piety.txt | GPL-3.0 |
| 2026-07-01 | Pradesh Gypsies (`debuffTargetPower2EOT`, DuelCore.js) | Card-Forge/forge | p/pradesh_gypsies.txt | GPL-3.0 |
| 2026-07-01 | Purelace (`colorLace`, DuelCore.js) | Card-Forge/forge | p/purelace.txt | GPL-3.0 |
| 2026-07-01 | Reconstruction (reused `returnArtifactFromGYToHand`, DuelCore.js) | Card-Forge/forge | r/reconstruction.txt | GPL-3.0 |
| 2026-07-01 | Repentant Blacksmith (static protection keyword, cards.js) | Card-Forge/forge | r/repentant_blacksmith.txt | GPL-3.0 |
| 2026-07-01 | Reset (`untapAllOwnLands` + CAST_SPELL cast-timing restriction, DuelCore.js) | Card-Forge/forge | r/reset.txt | GPL-3.0 |
| 2026-07-01 | Riptide (`tapAllBlueCreatures`, DuelCore.js) | Card-Forge/forge | r/riptide.txt | GPL-3.0 |
| 2026-07-01 | Singing Tree (`setAttackerPower0EOT`, DuelCore.js) | Card-Forge/forge | s/singing_tree.txt | GPL-3.0 |
| 2026-07-01 | Sisters of the Flame (reused `addMana`, DuelCore.js) | Card-Forge/forge | s/sisters_of_the_flame.txt | GPL-3.0 |
| 2026-07-01 | Thoughtlace (`colorLace`, DuelCore.js) | Card-Forge/forge | t/thoughtlace.txt | GPL-3.0 |
| 2026-07-01 | Tunnel (reused `destroyWall`, DuelCore.js) | Card-Forge/forge | t/tunnel.txt | GPL-3.0 |
| 2026-07-01 | Untamed Wilds (`fetchBasicToBf`, DuelCore.js) | Card-Forge/forge | u/untamed_wilds.txt | GPL-3.0 |
| 2026-07-01 | Water Wurm (`waterWurmToughness` CDA, layers.js) | Card-Forge/forge | w/water_wurm.txt | GPL-3.0 |
| 2026-07-01 | Weakstone (continuous effect, layers.js `collectEffects`) | Card-Forge/forge | w/weakstone.txt | GPL-3.0 |
| 2026-07-01 | Wyluli Wolf (reused `pumpCreature` via card.mod, DuelCore.js) | Card-Forge/forge | w/wyluli_wolf.txt | GPL-3.0 |
| 2026-07-02 | Creature valuation algorithm (`evaluateCreatureValue`, AI.js) | Card-Forge/forge | forge-ai/src/main/java/forge/ai/CreatureEvaluator.java | GPL-3.0 |
| 2026-07-02 | Ashnod's Transmogrant (`counterAndArtifactType` + `sac` cost, DuelCore.js) | Card-Forge/forge | a/ashnods_transmogrant.txt | GPL-3.0 |
| 2026-07-02 | Barl's Cage (`skipNextUntap`, DuelCore.js) | Card-Forge/forge | b/barls_cage.txt | GPL-3.0 |
| 2026-07-02 | Bazaar of Baghdad (reused `bazaarActivate`, DuelCore.js) | Card-Forge/forge | b/bazaar_of_baghdad.txt | GPL-3.0 |
| 2026-07-02 | Book of Rass (reused `draw1` + `payLife2` cost token, DuelCore.js) | Card-Forge/forge | b/book_of_rass.txt | GPL-3.0 |
| 2026-07-02 | Brothers of Fire (`damage1AnySelf1`, DuelCore.js) | Card-Forge/forge | b/brothers_of_fire.txt | GPL-3.0 |
| 2026-07-02 | Candelabra of Tawnos (`untapXLands` + X-cost activated abilities, DuelCore.js) | Card-Forge/forge | c/candelabra_of_tawnos.txt | GPL-3.0 |
| 2026-07-02 | Divine Offering (`destroyArtifactGainCMC`, DuelCore.js) | Card-Forge/forge | d/divine_offering.txt | GPL-3.0 |
| 2026-07-02 | Drafna's Restoration (`restoreArtifactsFromGYToLibrary`, DuelCore.js) | Card-Forge/forge | d/drafnas_restoration.txt | GPL-3.0 |
| 2026-07-02 | Flood (`tapNonFlyingTarget`, DuelCore.js) | Card-Forge/forge | f/flood.txt | GPL-3.0 |
| 2026-07-02 | Gate to Phyrexia (reused `destroyArtifact` + `sacCre`/`myUpkeepOnly`/`onceEachTurn`, DuelCore.js) | Card-Forge/forge | g/gate_to_phyrexia.txt | GPL-3.0 |
| 2026-07-02 | Great Defender (`pumpToughnessByTargetCMC`, DuelCore.js) | Card-Forge/forge | g/great_defender.txt | GPL-3.0 |
| 2026-07-02 | Greed (reused `draw1` + `payLife2` cost token, DuelCore.js) | Card-Forge/forge | g/greed.txt | GPL-3.0 |
| 2026-07-02 | Hurr Jackal (`cantRegenTarget`, DuelCore.js) | Card-Forge/forge | h/hurr_jackal.txt | GPL-3.0 |
| 2026-07-02 | Inquisition (`damageByWhiteCardsInHand`, DuelCore.js) | Card-Forge/forge | i/inquisition.txt | GPL-3.0 |
| 2026-07-02 | Jalum Tome (`drawThenDiscardOwn`, DuelCore.js) | Card-Forge/forge | j/jalum_tome.txt | GPL-3.0 |
| 2026-07-02 | Life Chisel (`gainLifeSacrificedToughness` + `sacCre`/`myUpkeepOnly`, DuelCore.js) | Card-Forge/forge | l/life_chisel.txt | GPL-3.0 |
| 2026-07-02 | Priest of Yawgmoth (`addBBySacrificedCmc`, DuelCore.js) | Card-Forge/forge | p/priest_of_yawgmoth.txt | GPL-3.0 |
| 2026-07-02 | Rakalite (`preventDamage1AnyReturnEnd` + PHASE.END delayed bounce, DuelCore.js) | Card-Forge/forge | r/rakalite.txt | GPL-3.0 |
| 2026-07-02 | Simulacrum (`gainAndDealDamageThisTurn` + `hurt()` damage tracking, DuelCore.js) | Card-Forge/forge | s/simulacrum.txt | GPL-3.0 |
| 2026-07-02 | Sindbad (`drawRevealDiscardIfNonland`, DuelCore.js) | Card-Forge/forge | s/sindbad.txt | GPL-3.0 |
| 2026-07-02 | Tawnos's Wand (`unblockableTargetPowerLE2` + canBlockDuel unblockable check, DuelCore.js) | Card-Forge/forge | t/tawnoss_wand.txt | GPL-3.0 |
| 2026-07-02 | Urza's Mine (Tron mana bonus, cards.js) | Card-Forge/forge | u/urzas_mine.txt | GPL-3.0 |
| 2026-07-02 | Urza's Power Plant (Tron mana bonus, cards.js) | Card-Forge/forge | u/urzas_power_plant.txt | GPL-3.0 |
| 2026-07-02 | Urza's Tower (Tron mana bonus, cards.js) | Card-Forge/forge | u/urzas_tower.txt | GPL-3.0 |
| 2026-07-02 | Visions (`scryTop5Reveal`, DuelCore.js) | Card-Forge/forge | v/visions.txt | GPL-3.0 |
| 2026-07-02 | Word of Binding (`tapXCreatures`, DuelCore.js) | Card-Forge/forge | w/word_of_binding.txt | GPL-3.0 |
| 2026-07-02 | Wormwood Treefolk (`grantWalkSelfDamage2` activatedAbilities, DuelCore.js) | Card-Forge/forge | w/wormwood_treefolk.txt | GPL-3.0 |
| 2026-07-02 | Xenic Poltergeist (`animateArtifactUntilEnd` + PHASE.END revert, DuelCore.js) | Card-Forge/forge | x/xenic_poltergeist.txt | GPL-3.0 |
| 2026-07-02 | Crimson Manticore (`damage1AttackerOrBlocker`, DuelCore.js) | Card-Forge/forge | c/crimson_manticore.txt | GPL-3.0 |
| 2026-07-02 | Fallen Angel (`pumpSelf21EOT` + `sacCre` cost, DuelCore.js) | Card-Forge/forge | f/fallen_angel.txt | GPL-3.0 |
| 2026-07-02 | Fire Drake (reused `pumpSelf` + `onceEachTurn` gate, DuelCore.js) | Card-Forge/forge | f/fire_drake.txt | GPL-3.0 |
| 2026-07-02 | Mountain Yeti (static keywords, cards.js) | Card-Forge/forge | m/mountain_yeti.txt | GPL-3.0 |
| 2026-07-02 | Thunder Spirit (static keywords, cards.js) | Card-Forge/forge | t/thunder_spirit.txt | GPL-3.0 |
| 2026-07-02 | Wall of Light (static keywords, cards.js) | Card-Forge/forge | w/wall_of_light.txt | GPL-3.0 |
| 2026-07-02 | Angelic Voices (continuous effect, layers.js `collectEffects`) | Card-Forge/forge | a/angelic_voices.txt | GPL-3.0 |
| 2026-07-02 | Beasts of Bogardan (continuous effect, layers.js `collectEffects`) | Card-Forge/forge | b/beasts_of_bogardan.txt | GPL-3.0 |
| 2026-07-02 | Brainwash (`cantAttackUnlessPay` aura mod + DECLARE_ATTACKER gate, DuelCore.js) | Card-Forge/forge | b/brainwash.txt | GPL-3.0 |
| 2026-07-02 | Eternal Warrior (reused `enchantCreature` keyword grant, cards.js) | Card-Forge/forge | e/eternal_warrior.txt | GPL-3.0 |
| 2026-07-02 | Gaea's Avenger (`gaeasAvengerPT` CDA, layers.js) | Card-Forge/forge | g/gaeas_avenger.txt | GPL-3.0 |
| 2026-07-02 | Kobold Drill Sergeant (`lordControllerOnly` lordEffect extension, layers.js) | Card-Forge/forge | k/kobold_drill_sergeant.txt | GPL-3.0 |
| 2026-07-02 | Kobold Overlord (`lordControllerOnly` lordEffect extension, layers.js) | Card-Forge/forge | k/kobold_overlord.txt | GPL-3.0 |
| 2026-07-02 | Kobold Taskmaster (`lordControllerOnly` lordEffect extension, layers.js) | Card-Forge/forge | k/kobold_taskmaster.txt | GPL-3.0 |
| 2026-07-02 | Orcish Oriflamme (continuous effect, layers.js `collectEffects`) | Card-Forge/forge | o/orcish_oriflamme.txt | GPL-3.0 |
| 2026-07-02 | People of the Woods (`peopleOfTheWoodsToughness` CDA, layers.js) | Card-Forge/forge | p/people_of_the_woods.txt | GPL-3.0 |
| 2026-07-02 | Seeker (`blockRestrictionArtifactOrWhite` aura mod + canBlockDuel gate, DuelCore.js) | Card-Forge/forge | s/seeker.txt | GPL-3.0 |
| 2026-07-02 | Abu Ja'far (`destroyCombatPartners` triggered effect, DuelCore.js) | Card-Forge/forge | a/abu_jafar.txt | GPL-3.0 |
| 2026-07-02 | Cyclopean Mummy (`exileSelfFromGY` triggered effect, DuelCore.js) | Card-Forge/forge | c/cyclopean_mummy.txt | GPL-3.0 |
| 2026-07-02 | Gauntlet of Might (reused `globalPump` + applyOvergrowthTap Mountain hook, DuelCore.js) | Card-Forge/forge | g/gauntlet_of_might.txt | GPL-3.0 |
| 2026-07-02 | Ghazbán Ogre (`controlToHighestLife` triggered effect, DuelCore.js) | Card-Forge/forge | g/ghazban_ogre.txt | GPL-3.0 |
| 2026-07-02 | Goblin Rock Sled (DECLARE_ATTACKER attackRequiresDefenderLand gate + reused skipNextUntap, DuelCore.js) | Card-Forge/forge | g/goblin_rock_sled.txt | GPL-3.0 |
| 2026-07-02 | Kismet (PLAY_LAND/RESOLVE_STACK enter-tapped hook, DuelCore.js) | Card-Forge/forge | k/kismet.txt | GPL-3.0 |
| 2026-07-02 | Lifeblood (applyOvergrowthTap Mountain hook, DuelCore.js) | Card-Forge/forge | l/lifeblood.txt | GPL-3.0 |
| 2026-07-02 | Onulet (`gainLifeController` triggered effect, DuelCore.js) | Card-Forge/forge | o/onulet.txt | GPL-3.0 |
| 2026-07-02 | Soul Net (`payGenericGainLife`/`noop` triggered effect + requiresChoice, DuelCore.js) | Card-Forge/forge | s/soul_net.txt | GPL-3.0 |
| 2026-07-02 | Spiritual Sanctuary (`gainLifeIfControlsPlains` triggered effect, DuelCore.js) | Card-Forge/forge | s/spiritual_sanctuary.txt | GPL-3.0 |
| 2026-07-02 | Cave People (`pumpSelfEOT` triggered effect + `grantMountainwalkTarget` activated ability, DuelCore.js) | Card-Forge/forge | c/cave_people.txt | GPL-3.0 |
| 2026-07-02 | Hasran Ogress (`payGenericNoEffect`/`dealFixedDamageToController` triggered effect, DuelCore.js) | Card-Forge/forge | h/hasran_ogress.txt | GPL-3.0 |
| 2026-07-02 | Citanul Druid (reused `addCounter` triggered effect via ON_SPELL_CAST, DuelCore.js) | Card-Forge/forge | c/citanul_druid.txt | GPL-3.0 |
| 2026-07-02 | Throne of Bone (reused `payGenericGainLife`/`noop` triggered effect via ON_SPELL_CAST, DuelCore.js) | Card-Forge/forge | t/throne_of_bone.txt | GPL-3.0 |
| 2026-07-02 | Urza's Chalice (reused `payGenericGainLife`/`noop` triggered effect via ON_SPELL_CAST, DuelCore.js) | Card-Forge/forge | u/urzas_chalice.txt | GPL-3.0 |
| 2026-07-02 | Dingus Egg (`damagePermanentControllerFromArtifact` triggered effect via ON_PERMANENT_LEAVES_BF, DuelCore.js) | Card-Forge/forge | d/dingus_egg.txt | GPL-3.0 |
| 2026-07-02 | Tablet of Epityr (reused `payGenericGainLife`/`noop` triggered effect via ON_PERMANENT_LEAVES_BF, DuelCore.js) | Card-Forge/forge | t/tablet_of_epityr.txt | GPL-3.0 |
| 2026-07-02 | Urza's Miter (`payGenericDrawCard` triggered effect + `sacrificedIids` tracking, DuelCore.js) | Card-Forge/forge | u/urzas_miter.txt | GPL-3.0 |
| 2026-07-02 | Khabál Ghoul (`addCounterEqualToCreatureDeaths` triggered effect via ON_END_STEP, DuelCore.js) | Card-Forge/forge | k/khabal_ghoul.txt | GPL-3.0 |
| 2026-07-02 | Reverse Polarity (`reversePolarityGain` spell effect, DuelCore.js) | Card-Forge/forge | r/reverse_polarity.txt | GPL-3.0 |
| 2026-07-02 | Martyrs of Korlis (`damageRedirect` static flag + hurt() redirection hook, DuelCore.js) | Card-Forge/forge | m/martyrs_of_korlis.txt | GPL-3.0 |
| 2026-07-02 | Veteran Bodyguard (`damageRedirect` static flag + hurt() redirection hook, DuelCore.js) | Card-Forge/forge | v/veteran_bodyguard.txt | GPL-3.0 |
| 2026-07-02 | Living Lands (`globalTypeEffect` continuous effect, layers.js/cards.js) | Card-Forge/forge | l/living_lands.txt | GPL-3.0 |
| 2026-07-02 | Kormus Bell (`globalTypeEffect` continuous effect, layers.js/cards.js) | Card-Forge/forge | k/kormus_bell.txt | GPL-3.0 |
| 2026-07-02 | Blood Moon (`globalTypeEffect` continuous effect + `bloodMoonNeutered` mana override, layers.js/DuelCore.js) | Card-Forge/forge | b/blood_moon.txt | GPL-3.0 |
| 2026-07-02 | Evil Presence (`enchantLand` + Layer-4 `layerDef`, DuelCore.js/cards.js) | Card-Forge/forge | e/evil_presence.txt | GPL-3.0 |
| 2026-07-03 | Contract from Below (`contractFromBelow` triggered effect, DuelCore.js) | Card-Forge/forge | c/contract_from_below.txt | GPL-3.0 |
| 2026-07-03 | Demonic Attorney (`demonicAttorney` triggered effect, DuelCore.js) | Card-Forge/forge | d/demonic_attorney.txt | GPL-3.0 |
| 2026-07-03 | Jeweled Bird (`jeweledBirdAnte` activated ability effect, DuelCore.js/cards.js) | Card-Forge/forge | j/jeweled_bird.txt | GPL-3.0 |
| 2026-07-03 | Rebirth (`rebirthAnte` triggered effect, DuelCore.js) | Card-Forge/forge | r/rebirth.txt | GPL-3.0 |
| 2026-07-03 | Bronze Tablet (`bronzeTabletExchange` activated ability effect + `entersTapped` RESOLVE_STACK hook, DuelCore.js/cards.js) | Card-Forge/forge | b/bronze_tablet.txt | GPL-3.0 |
| 2026-07-03 | Tempest Efreet (`tempestEfreetExchange` activated ability effect, DuelCore.js/cards.js) | Card-Forge/forge | t/tempest_efreet.txt | GPL-3.0 |
| 2026-07-05 | Alchor's Tomb (`colorChoiceTarget` activated ability effect + generalized `pendingChoice`, DuelCore.js/cards.js) | Card-Forge/forge | a/alchors_tomb.txt | GPL-3.0 |
| 2026-07-05 | Darkpact (`darkpactExchange` spell effect + `pendingAnteExchange`, DuelCore.js/cards.js) | Card-Forge/forge | d/darkpact.txt | GPL-3.0 |
| 2026-07-05 | Ashnod's Battle Gear (`pumpWhileTapped` activated ability effect + `optionalUntap`/upkeep-choice registry, DuelCore.js/layers.js/cards.js) | Card-Forge/forge | a/ashnods_battle_gear.txt | GPL-3.0 |
| 2026-07-05 | Tawnos's Weaponry (reused `pumpWhileTapped` activated ability effect + `optionalUntap`, DuelCore.js/layers.js/cards.js) | Card-Forge/forge | t/tawnoss_weaponry.txt | GPL-3.0 |
| 2026-07-05 | Alabaster Potion (`alabasterPotionChoice`/`gainLifeXTarget`/`preventDamageXAny` + `modalChoice` pendingChoice kind + `hurt()`/`dmgWithShield()` damageShield consumption fix, DuelCore.js) | Card-Forge/forge | a/alabaster_potion.txt | GPL-3.0 |
| 2026-07-05 | Sewers of Estark (`sewersOfEstark` spell effect + `preventCombatDamageDealt` resolveCombat hook, DuelCore.js) | Card-Forge/forge | s/sewers_of_estark.txt | GPL-3.0 |
| 2026-07-05 | Siren's Call (`sirensCall` spell effect + `pendingSirenSweep`, DuelCore.js) | Card-Forge/forge | s/sirens_call.txt | GPL-3.0 |
| 2026-07-05 | Tracker (`trackerDamageExchange` activated ability effect, DuelCore.js) | Card-Forge/forge | t/tracker.txt | GPL-3.0 |
| 2026-07-05 | Winter Blast (`winterBlastTapX` spell effect, DuelCore.js) | Card-Forge/forge | w/winter_blast.txt | GPL-3.0 |
| 2026-07-05 | Banshee (`bansheeDrain` activated ability effect, DuelCore.js) | Card-Forge/forge | b/banshee.txt | GPL-3.0 |
| 2026-07-05 | Eternal Flame (`eternalFlameDrain` spell effect, DuelCore.js) | Card-Forge/forge | e/eternal_flame.txt | GPL-3.0 |
| 2026-07-05 | Martyr's Cry (`martyrsCry` spell effect, DuelCore.js) | Card-Forge/forge | m/martyrs_cry.txt | GPL-3.0 |
| 2026-07-05 | Volcanic Eruption (`volcanicEruption` spell effect, DuelCore.js) | Card-Forge/forge | v/volcanic_eruption.txt | GPL-3.0 |
| 2026-07-05 | Winds of Change (`windsOfChange` spell effect, DuelCore.js) | Card-Forge/forge | w/winds_of_change.txt | GPL-3.0 |
| 2026-07-05 | Mana Clash (`manaClash` spell effect, DuelCore.js) | Card-Forge/forge | m/mana_clash.txt | GPL-3.0 |
| 2026-07-05 | Mind Bomb (`mindBomb` spell effect + `numberChoice` pendingChoice kind + `NUMBER_CHOICE_HANDLERS` registry, DuelCore.js) | Card-Forge/forge | m/mind_bomb.txt | GPL-3.0 |
| 2026-07-05 | Forcefield (`forcefieldShield` activated ability effect + `combatDamageShield` identity-scoped prevention hook in `hurt()`, DuelCore.js) | Card-Forge/forge | f/forcefield.txt | GPL-3.0 |
| 2026-07-05 | Phyrexian Gremlins (`lockArtifactWhileTapped` activated ability effect + `optionalUntapAlways`/`lockedByIid` untap-phase hooks, DuelCore.js/cards.js) | Card-Forge/forge | p/phyrexian_gremlins.txt | GPL-3.0 |
| 2026-07-05 | Wall of Wonder (`wallOfWonderPump` activated ability effect + `canAttackDespiteDefender` DECLARE_ATTACKER hook, DuelCore.js/cards.js) | Card-Forge/forge | w/wall_of_wonder.txt | GPL-3.0 |
| 2026-07-05 | Angry Mob (`angryMobPT` CDA evaluator, layers.js/cards.js) | Card-Forge/forge | a/angry_mob.txt | GPL-3.0 |
| 2026-07-05 | Rabid Wombat (aura-count P/T bonus, layers.js `collectEffects`) | Card-Forge/forge | r/rabid_wombat.txt | GPL-3.0 |
| 2026-07-05 | Damping Field (`dampingFieldOut`/`artifactsUntapped` untap-phase hook, DuelCore.js) | Card-Forge/forge | d/damping_field.txt | GPL-3.0 |
| 2026-07-05 | Farmstead (`farmsteadUpkeep` upkeep-choice handler, DuelCore.js/cards.js) | Card-Forge/forge | f/farmstead.txt | GPL-3.0 |
| 2026-07-05 | Hidden Path (Hidden Path forestwalk grant, layers.js `collectEffects`) | Card-Forge/forge | h/hidden_path.txt | GPL-3.0 |
| 2026-07-05 | Phantasmal Terrain (`phantasmalTerrainEnchant` spell effect + `basicLandTypeChoice` pendingChoice kind, DuelCore.js/cards.js) | Card-Forge/forge | p/phantasmal_terrain.txt | GPL-3.0 |
| 2026-07-05 | Energy Flux (`energyFluxUpkeep` upkeep-choice handler, DuelCore.js/cards.js) | Card-Forge/forge | e/energy_flux.txt | GPL-3.0 |
| 2026-07-05 | El-Hajjâj (`gainLifeEqualToDamageDealt` triggered effect + `selfIsDamageSource` condition + ON_DAMAGE_DEALT queue drain, DuelCore.js/cards.js) | Card-Forge/forge | e/el_hajjaj.txt | GPL-3.0 |
| 2026-07-05 | Feedback (reused `enchantCreature` + upkeep-aura-name damage hook, DuelCore.js/cards.js) | Card-Forge/forge | f/feedback.txt | GPL-3.0 |
| 2026-07-05 | Island Sanctuary (draw-skip + `islandSanctuaryProtected` DECLARE_ATTACKER hook, DuelCore.js/cards.js) | Card-Forge/forge | i/island_sanctuary.txt | GPL-3.0 |
| 2026-07-05 | Mold Demon (`moldDemonETB` spell effect + `skipEtbPush` RESOLVE_STACK guard, DuelCore.js/cards.js) | Card-Forge/forge | m/mold_demon.txt | GPL-3.0 |
| 2026-07-05 | Wall of Tombstones (`wallOfTombstonesUpkeep` upkeep case, DuelCore.js/cards.js) | Card-Forge/forge | w/wall_of_tombstones.txt | GPL-3.0 |
| 2026-07-05 | Wanderlust (reused `enchantCreature` + upkeep-aura-name damage hook, DuelCore.js/cards.js) | Card-Forge/forge | w/wanderlust.txt | GPL-3.0 |
| 2026-07-05 | Warp Artifact (reused `enchantCreature` + upkeep-aura-name damage hook, DuelCore.js/cards.js) | Card-Forge/forge | w/warp_artifact.txt | GPL-3.0 |
| 2026-07-05 | Ydwen Efreet (`coinFlipOnBlock` DECLARE_BLOCKER hook, DuelCore.js/cards.js) | Card-Forge/forge | y/ydwen_efreet.txt | GPL-3.0 |
| 2026-07-05 | Abomination (`blocksDestroyFilter`/`blockedByDestroyFilter` + `endOfCombatDestroy`, DuelCore.js/cards.js) | Card-Forge/forge | a/abomination.txt | GPL-3.0 |
| 2026-07-05 | Cockatrice (reused `blocksDestroyFilter`/`blockedByDestroyFilter`, DuelCore.js/cards.js) | Card-Forge/forge | c/cockatrice.txt | GPL-3.0 |
| 2026-07-05 | Infernal Medusa (reused `blocksDestroyFilter`/`blockedByDestroyFilter`, DuelCore.js/cards.js) | Card-Forge/forge | i/infernal_medusa.txt | GPL-3.0 |
| 2026-07-05 | Time Elemental (`sacrificeAtEndOfCombat` + `endOfCombatSacrifice` + `bounceUnenchanted` activated ability, DuelCore.js/cards.js) | Card-Forge/forge | t/time_elemental.txt | GPL-3.0 |
| 2026-07-05 | Goblins of the Flarg (CLEANUP-phase sacrifice-if-controls-Dwarf check, DuelCore.js/cards.js) | Card-Forge/forge | g/goblins_of_the_flarg.txt | GPL-3.0 |
| 2026-07-05 | Cosmic Horror (`cosmicHorrorUpkeep` upkeep case + handler, DuelCore.js/cards.js) | Card-Forge/forge | c/cosmic_horror.txt | GPL-3.0 |
| 2026-07-05 | Nafs Asp (`queueDrainAtNextDraw` triggered effect + PHASE.DRAW consumption, DuelCore.js/cards.js) | Card-Forge/forge | n/nafs_asp.txt | GPL-3.0 |
| 2026-07-05 | Sunken City (reused `lordEffect` + `sunkenCityUpkeep` upkeep case, DuelCore.js/cards.js) | Card-Forge/forge | s/sunken_city.txt | GPL-3.0 |
| 2026-07-05 | Drop of Honey (`dropOfHoneyUpkeep` upkeep case + CLEANUP sacrifice-if-no-creatures check, DuelCore.js/cards.js) | Card-Forge/forge | d/drop_of_honey.txt | GPL-3.0 |
| 2026-07-05 | Erosion (reused `enchantCreature` + `erosionUpkeep` upkeep-choice handler, DuelCore.js/cards.js) | Card-Forge/forge | e/erosion.txt | GPL-3.0 |
| 2026-07-05 | Merchant Ship (reused `attackRequiresDefenderLand`/`unblockedAttackGainLife` + `sacrificeIfNoIslands`, DuelCore.js/cards.js) | Card-Forge/forge | m/merchant_ship.txt | GPL-3.0 |
| 2026-07-05 | Nether Shadow (graveyard-position upkeep scan, DuelCore.js/cards.js) | Card-Forge/forge | n/nether_shadow.txt | GPL-3.0 |
| 2026-07-05 | Shapeshifter (`shapeshifterETB` spell effect + `shapeshifterChoose` numberChoice handler + CDA evaluators, DuelCore.js/layers.js/cards.js) | Card-Forge/forge | s/shapeshifter.txt | GPL-3.0 |
| 2026-07-05 | Island Fish Jasconius (`doesNotUntapNormally` + `payToUntapSelf` upkeep-choice handler + reused attack/sacrifice fields, DuelCore.js/cards.js) | Card-Forge/forge | i/island_fish_jasconius.txt | GPL-3.0 |
| 2026-07-05 | Jihad (`jihadETB` spell effect + `jihadColorChoice` pendingChoice kind + layers.js P/T buff, DuelCore.js/layers.js/cards.js) | Card-Forge/forge | j/jihad.txt | GPL-3.0 |
| 2026-07-05 | Time Vault (`doesNotUntapNormally` + turn-transition skip-turn hook + `extraTurn` activated ability, DuelCore.js/cards.js) | Card-Forge/forge | t/time_vault.txt | GPL-3.0 |
| 2026-07-05 | Goblin Artisans (`coinFlipDrawOrCounterArtifact` activated ability effect, DuelCore.js/cards.js) | Card-Forge/forge | g/goblin_artisans.txt | GPL-3.0 |
| 2026-07-05 | Leviathan (reused `attackRequiresDefenderLand`/`doesNotUntapNormally`/`payToUntapSelf` + `sacIslandsToUntapSelf` upkeep-choice handler, DuelCore.js/cards.js) | Card-Forge/forge | l/leviathan.txt | GPL-3.0 |
| 2026-07-05 | Yawgmoth Demon (`yawgmothDemonUpkeep` upkeep case + handler, DuelCore.js/cards.js) | Card-Forge/forge | y/yawgmoth_demon.txt | GPL-3.0 |
| 2026-07-05 | Magnetic Mountain (`magneticMountainOut` untap-phase hook + `magneticMountainPrompt`/`magneticMountainUntap` upkeep/numberChoice handlers, DuelCore.js/cards.js) | Card-Forge/forge | m/magnetic_mountain.txt | GPL-3.0 |
| 2026-07-05 | Power Leak (reused `enchantCreature` + `powerLeakPrompt`/`powerLeakPay` upkeep/numberChoice handlers, DuelCore.js/cards.js) | Card-Forge/forge | p/power_leak.txt | GPL-3.0 |
| 2026-07-05 | Lich (`lichETB` spell effect + `hurt()` lifegain-to-draw/no-zero-loss/damage-forces-sacrifice overrides + `ON_PERMANENT_LEAVES_BF` `scope:'self'` generalization + `destinationIsGY` condition, DuelCore.js/cards.js) | Card-Forge/forge | l/lich.txt | GPL-3.0 |
| 2026-07-06 | The Hive (`createWaspToken` activated ability effect, DuelCore.js/cards.js) | Card-Forge/forge | t/the_hive.txt | GPL-3.0 |
| 2026-07-06 | Rukh Egg (`queueEndStepToken` triggered effect + `pendingEndStepTokens` PHASE.END drain, DuelCore.js/cards.js) | Card-Forge/forge | r/rukh_egg.txt | GPL-3.0 |
| 2026-07-06 | Tetravus (`etbCounters` + `tetravusRemoveCountersPrompt`/`tetravusExileTokensPrompt` upkeep-choice handlers + `tetravusCreateTokens`/`tetravusExileTokens` numberChoice handlers, DuelCore.js/cards.js) | Card-Forge/forge | t/tetravus.txt | GPL-3.0 |
| 2026-07-06 | Serpent Generator (`createSerpentToken` activated ability effect + Snake token `grantPoisonCounters` trigger, DuelCore.js/cards.js/tokens.js) | Card-Forge/forge | s/serpent_generator.txt | GPL-3.0 |
| 2026-07-06 | Marsh Viper (`grantPoisonCounters` triggered effect, DuelCore.js/cards.js) | Card-Forge/forge | m/marsh_viper.txt | GPL-3.0 |
| 2026-07-06 | Pit Scorpion (reused `grantPoisonCounters` triggered effect, DuelCore.js/cards.js) | Card-Forge/forge | p/pit_scorpion.txt | GPL-3.0 |
| 2026-07-06 | Vesuvan Doppelganger (`applyPermanentCopy` generalized copy helper + `vesuvanEtbCopy`/`vesuvanRecopy` effects + `ability.requiresTarget`/`pendingTriggerTarget`/`RESOLVE_TRIGGER_TARGET` triggered-ability targeting mechanism, DuelCore.js/cards.js/useDuelController.ts/useDuel.js) | Card-Forge/forge | v/vesuvan_doppelganger.txt | GPL-3.0 |
| 2026-07-06 | Primal Clay (`primalClayChoice` spell effect + pendingChoice kind, DuelCore.js/cards.js) | Card-Forge/forge | p/primal_clay.txt | GPL-3.0 |
| 2026-07-06 | Circle of Protection: Artifacts (`chooseDamageShieldSource` activated ability effect + `turnState.damageShields`, DuelCore.js/cards.js/DuelScreen.tsx/DuelScreenMobile.tsx) | Card-Forge/forge | c/circle_of_protection_artifacts.txt | GPL-3.0 |
| 2026-07-06 | Circle of Protection: Black (reused `chooseDamageShieldSource` activated ability effect, DuelCore.js/cards.js) | Card-Forge/forge | c/circle_of_protection_black.txt | GPL-3.0 |
| 2026-07-06 | Circle of Protection: Blue (reused `chooseDamageShieldSource` activated ability effect, DuelCore.js/cards.js) | Card-Forge/forge | c/circle_of_protection_blue.txt | GPL-3.0 |
| 2026-07-06 | Circle of Protection: Green (reused `chooseDamageShieldSource` activated ability effect, DuelCore.js/cards.js) | Card-Forge/forge | c/circle_of_protection_green.txt | GPL-3.0 |
| 2026-07-06 | Circle of Protection: Red (reused `chooseDamageShieldSource` activated ability effect, DuelCore.js/cards.js) | Card-Forge/forge | c/circle_of_protection_red.txt | GPL-3.0 |
| 2026-07-06 | Circle of Protection: White (reused `chooseDamageShieldSource` activated ability effect, DuelCore.js/cards.js) | Card-Forge/forge | c/circle_of_protection_white.txt | GPL-3.0 |
| 2026-07-06 | Eye for an Eye (reused `chooseDamageShieldSource` spell effect, `mode:'redirect'`, DuelCore.js/cards.js) | Card-Forge/forge | e/eye_for_an_eye.txt | GPL-3.0 |
| 2026-07-06 | Greater Realm of Preservation (reused `chooseDamageShieldSource` activated ability effect, black-or-red filter, DuelCore.js/cards.js) | Card-Forge/forge | g/greater_realm_of_preservation.txt | GPL-3.0 |
| 2026-07-07 | Living Artifact (`enchantArtifact` spell effect + `livingArtifactUpkeep` upkeep case/handler + `addVitalityCounters` triggered effect + `auraControllerWasDamaged` condition + `hurt()` `ON_PLAYER_DAMAGED` event, DuelCore.js/cards.js) | Card-Forge/forge | l/living_artifact.txt | GPL-3.0 |
| 2026-07-07 | Elder Spawn (`elderSpawnUpkeep` upkeep case/handler + `cantBlockedByColor` block-restriction check in `canBlockDuel()`, DuelCore.js/cards.js) | Card-Forge/forge | e/elder_spawn.txt | GPL-3.0 |
| 2026-07-07 | Amrou Kithkin (`cantBlockedByPower` block-restriction check in `canBlockDuel()`, bugfix -- field was declared but never read) | Card-Forge/forge | a/amrou_kithkin.txt | GPL-3.0 |
| 2026-07-07 | Bog Rats (`cantBlockedByWalls` block-restriction check in `canBlockDuel()`, bugfix -- field was declared but never read) | Card-Forge/forge | b/bog_rats.txt | GPL-3.0 |
| 2026-07-07 | Osai Vultures (`addCarrionCounterIfDeath` triggered effect + `osaiVulturesPump` activated ability effect + `counter2` pre-flight cost gate, DuelCore.js/cards.js) | Card-Forge/forge | o/osai_vultures.txt | GPL-3.0 |
| 2026-07-07 | Scavenging Ghoul (`addCorpseCounterEqualToCreatureDeaths` triggered effect + `scavengingGhoulRegen` activated ability effect, DuelCore.js/cards.js) | Card-Forge/forge | s/scavenging_ghoul.txt | GPL-3.0 |
| 2026-07-07 | Sage of Lat-Nam (`drawCardSacArt` activated ability effect, DuelCore.js/cards.js) | Card-Forge/forge | s/sage_of_lat_nam.txt | GPL-3.0 |
| 2026-07-07 | Island of Wak-Wak (`setFlyingCreaturePower0EOT` activated ability effect, DuelCore.js/cards.js) | Card-Forge/forge | i/island_of_wak_wak.txt | GPL-3.0 |
| 2026-07-07 | Urza's Avenger (`urzasAvengerChoice` modalChoice activated ability effect + `urzasAvengerBanding`/`urzasAvengerFlying`/`urzasAvengerFirstStrike`/`urzasAvengerTrample` option effects, DuelCore.js/cards.js) | Card-Forge/forge | u/urzas_avenger.txt | GPL-3.0 |
| 2026-07-08 | Battering Ram (`ON_COMBAT_BEGIN` event + `grantBandingUntilEndOfCombat` triggered effect + `scope:'combat'` eotBuffs option + `'wall'` `blockedByDestroyFilter` value, DuelCore.js/cards.js) | Card-Forge/forge | b/battering_ram.txt | GPL-3.0 |
| 2026-07-08 | Mishra's War Machine (`mishrasWarMachineUpkeep` upkeep case + handler, direct structural copy of `yawgmothDemonUpkeep`, DuelCore.js/cards.js) | Card-Forge/forge | m/mishras_war_machine.txt | GPL-3.0 |
| 2026-07-08 | Nalathni Dragon (`nalathniDragonPump` activated ability effect + `turnState.activationCounts` + `activationCountAtLeast` condition + `nalathniDragonSacrifice` triggered effect, DuelCore.js/cards.js) | Card-Forge/forge | n/nalathni_dragon.txt | GPL-3.0 |
| 2026-07-09 | Guardian Angel (`guardianAngel` effect + tempAbilities + `ACTIVATE_TEMP_ABILITY` reducer + `drawFollowUps` support, DuelCore.js/cards.js) | Card-Forge/forge | g/guardian_angel.txt | GPL-3.0 |
| 2026-07-09 | Aladdin's Lamp (`aladdinsLampCharge` effect + `lampCharges` LIFO queue + `performDraws` + `DRAW_FOLLOWUPS` + `LAMP_PICK` reducer, DuelCore.js/cards.js) | Card-Forge/forge | a/aladdins_lamp.txt | GPL-3.0 |
| 2026-07-09 | Raging River (`ragingRiverDivide` trigger effect + `RIVER_DIVIDE` + `RIVER_SIDES` reducers + riverSide/riverPile block restriction, DuelCore.js/cards.js) | Card-Forge/forge | r/raging_river.txt | GPL-3.0 |
| 2026-07-10 | Titania's Song (`globalTypeEffect` nonCreatureArtifact filter + `manaValueCDA` CDA evaluator + `titaniasSongPersist` triggered effect + emblem infrastructure, layers.js/DuelCore.js/cards.js) | Card-Forge/forge | t/titanias_song.txt | GPL-3.0 |
| 2026-07-10 | Cyclopean Tomb (`cyclopeanTombMireCounter` activated ability effect + `createCyclopeanTombEmblem`/`cyclopeanTombRemoveMire` triggered effects + MIRE counter Layer 4 subtype + emblem infrastructure, layers.js/DuelCore.js/cards.js) | Card-Forge/forge | c/cyclopean_tomb.txt | GPL-3.0 |
| 2026-07-10 | Blight (`blightDestroyHost` triggered effect + `tapPermanent`/`ON_TAP` tap-centralization choke point + `enchantedHostTapped` condition + `kudzuStyleLandOrphanCheck` upkeep case, DuelCore.js/cards.js) | Card-Forge/forge | b/blight.txt | GPL-3.0 |
| 2026-07-10 | Psychic Venom (`psychicVenomDamage` triggered effect, reuses `tapPermanent`/`ON_TAP`/`enchantedHostTapped`/`kudzuStyleLandOrphanCheck`, DuelCore.js/cards.js) | Card-Forge/forge | p/psychic_venom.txt | GPL-3.0 |
| 2026-07-10 | Relic Bind (`relicBindDamage`/`relicBindLifegain` triggered effects + `kudzuStyleArtifactOrphanCheck` upkeep case + CAST_SPELL "opponent controls" targeting gate, reuses `tapPermanent`/`ON_TAP`/`enchantedHostTapped`/`requiresChoice`, DuelCore.js/cards.js) | Card-Forge/forge | r/relic_bind.txt | GPL-3.0 |
| 2026-07-10 | Artifact Possession (`artifactPossessionDamage` triggered effect, reuses `enchantedHostTapped`/`kudzuStyleArtifactOrphanCheck` + new `ON_ABILITY_ACTIVATED_NO_TAP` event, DuelCore.js/cards.js) | Card-Forge/forge | a/artifact_possession.txt | GPL-3.0 |
| 2026-07-10 | Haunting Wind (`hauntingWindDamage` triggered effect + `affectedPermanentIsArtifact` condition, DuelCore.js/cards.js) | Card-Forge/forge | h/haunting_wind.txt | GPL-3.0 |
| 2026-07-10 | Powerleech (`powerleechLifeGain` triggered effect + `affectedPermanentIsOpponentArtifact` condition, DuelCore.js/cards.js) | Card-Forge/forge | p/powerleech.txt | GPL-3.0 |
| 2026-07-16 | Oubliette (`oubliettePhaseOut` effect + `oubliettePhaseIn` triggered effect, one-shot phasing via the shared `snapshotAndExileCreature`/`tawnosCoffinReturn` machinery + `zMove` `suppressLeaveEvent` option, DuelCore.js/cards.js) | Card-Forge/forge | o/oubliette.txt | GPL-3.0 |
| 2026-07-16 | Ring of Ma'ruf (`marufCharge` effect + `marufCharges`/`pendingMarufPicks`/`MARUF_PICK` draw-replacement extension of the `performDraws` core, reuses the `exile` cost token, DuelCore.js/cards.js + `chooseMarufFetch` AI policy, AI.js) | Card-Forge/forge | r/ring_of_maruf.txt | GPL-3.0 |
| 2026-07-19 | Serendib Efreet (reused `selfDamage1` upkeep case, DuelCore.js/cards.js) | Card-Forge/forge | s/serendib_efreet.txt | GPL-3.0 |
| 2026-07-19 | Cursed Land (joined the existing Feedback/Wanderlust/Warp Artifact curse-aura array, DuelCore.js/cards.js) | Card-Forge/forge | c/cursed_land.txt | GPL-3.0 |
| 2026-07-19 | Copper Tablet (each-player's-upkeep name-checked damage block, DuelCore.js/cards.js) | Card-Forge/forge | c/copper_tablet.txt | GPL-3.0 |
| 2026-07-19 | Storm World (each-player's-upkeep name-checked damage block, DuelCore.js/cards.js) | Card-Forge/forge | s/storm_world.txt | GPL-3.0 |
| 2026-07-19 | Junún Efreet (`sacrificeUnless_BB` upkeep case, DuelCore.js/cards.js) | Card-Forge/forge | j/junun_efreet.txt | GPL-3.0 |
| 2026-07-19 | Curse Artifact (attached-aura-name upkeep check + `curseArtifactUpkeep` handler, DuelCore.js/cards.js/upkeepChoiceRegistry.tsx/CurseArtifactUpkeepModal.tsx) | Card-Forge/forge | c/curse_artifact.txt | GPL-3.0 |
| 2026-07-19 | The Fallen (`theFallenUpkeep` case + `theFallenRecordDamage` triggered effect + `selfIsPlayerDamageSource` condition, DuelCore.js/cards.js) | Card-Forge/forge | t/the_fallen.txt | GPL-3.0 |
| 2026-07-19 | Serendib Djinn (`serendibDjinnUpkeep` case + `sacrificeIfNoLands` parallel loop, DuelCore.js/cards.js/upkeepChoiceRegistry.tsx/LandPickerUpkeepModal.tsx) | Card-Forge/forge | s/serendib_djinn.txt | GPL-3.0 |
| 2026-07-19 | Dance of Many (`danceOfManyCopy` effect + `danceOfManyExileToken`/`danceOfManySacrificeSource` triggered effects + `dance_of_many` orphan-check, DuelCore.js/cards.js) | Card-Forge/forge | d/dance_of_many.txt | GPL-3.0 |
| 2026-07-19 | Forethought Amulet (`sacrificeUnless_3` upkeep case + `hurt()` `damageReplacement` reduction check, DuelCore.js/cards.js) | Card-Forge/forge | f/forethought_amulet.txt | GPL-3.0 |
| 2026-07-19 | Hazezon Tamar (`hazezonTamarEtb` effect + `pendingUpkeepTokens` PHASE.UPKEEP drain + `hazezonTamarExileSandWarriors` triggered effect, DuelCore.js/cards.js/tokens.js) | Card-Forge/forge | h/hazezon_tamar.txt | GPL-3.0 |
| 2026-07-19 | Rohgahh of Kher Keep (`rohgahhUpkeep` case + `rohgahhTapAndTransfer` control-transfer helper + `anthemNamed` name-matched static anthem, DuelCore.js/layers.js/cards.js/upkeepChoiceRegistry.tsx/RohgahhUpkeepModal.tsx) | Card-Forge/forge | r/rohgahh_of_kher_keep.txt | GPL-3.0 |
| 2026-07-19 | Mana Vortex (`sacrificeLand` additionalCost + each-player's-upkeep land sacrifice + no-lands-anywhere self-sacrifice, DuelCore.js/cards.js/useDuelController.ts/DuelScreen.tsx/DuelScreenMobile.tsx/upkeepChoiceRegistry.tsx/LandPickerUpkeepModal.tsx) | Card-Forge/forge | m/mana_vortex.txt | GPL-3.0 |
| 2026-07-20 | Giant Slug (`giantSlugScheduleLandwalk` effect + `pendingUpkeepLandwalk` PHASE.UPKEEP drain + `grantsLandwalkEOT` branch on the `basicLandTypeChoice` RESOLVE_CHOICE case, DuelCore.js/cards.js) | Card-Forge/forge | g/giant_slug.txt | GPL-3.0 |
| 2026-07-29 | Enchanted Being / Wall of Putrid Flesh (`preventDamageFromEnchanted` recipient-side check, shared `staticDamagePrevented` helper in `resolveCombat` + non-combat branch in `hurtCreature`, DuelCore.js/cards.js) | Card-Forge/forge | w/wall_of_putrid_flesh.txt | GPL-3.0 |
| 2026-07-29 | Wall of Shadows / Wall of Vapor (`preventDamageFromBlocked` recipient-side check, shared `staticDamagePrevented` helper in `resolveCombat`, DuelCore.js/cards.js) | Card-Forge/forge | w/wall_of_shadows.txt | GPL-3.0 |
| 2026-07-29 | Bronze Horse (`preventDamageFromTargetingSpellsIfOtherCreature` check in `hurtCreature`, DuelCore.js/cards.js) | Card-Forge/forge | b/bronze_horse.txt | GPL-3.0 |
| 2026-07-29 | Demonic Torment (`mod.cantAttack` check in the `DECLARE_ATTACKER` reducer case + `mod.preventCombatDamageBySelf` source-side check in `staticDamagePrevented`, DuelCore.js/cards.js) | Card-Forge/forge | d/demonic_torment.txt | GPL-3.0 |
| 2026-08-01 | Al-abara's Carpet (`preventDamageFromAttackingNonFlying` activated ability effect + new `turnState.filteredDamagePrevention` mechanism + `filteredDamagePreventionMatches` helper, checked in `hurt()`, DuelCore.js/cards.js) | Card-Forge/forge | a/al_abaras_carpet.txt | GPL-3.0 |
| 2026-08-01 | Scarecrow (`preventDamageFromFlying` activated ability effect, reuses the `filteredDamagePrevention` mechanism, DuelCore.js/cards.js) | Card-Forge/forge | s/scarecrow.txt | GPL-3.0 |
| 2026-08-01 | Whippoorwill (`whippoorwillCurse` activated ability effect + new `cantPreventOrRedirectDamage` bypass in `dmgWithShield`/`consumeCreatureDamageShields` + new `exileOnDeathThisTurn` check in `checkDeath`, reuses `cantRegenerateThisTurn`, DuelCore.js/cards.js/useDuelController.ts) | Card-Forge/forge | w/whippoorwill.txt | GPL-3.0 |
| 2026-08-01 | Marble Priest (`preventDamageFromWalls` third clause on `staticDamagePrevented` + `mustBeBlockedByWalls` AI-only forced-block heuristic in `planBlock`, DuelCore.js/AI.js/cards.js) | Card-Forge/forge | m/marble_priest.txt | GPL-3.0 |
| 2026-08-01 | Sol'kanar the Swamp King (`gainLife1` declarative triggered effect, reuses the `ON_SPELL_CAST`/`spellColorIncludes` trigger shape, DuelCore.js/cards.js) | Card-Forge/forge | s/solkanar_the_swamp_king.txt | GPL-3.0 |
| 2026-08-01 | Boris Devilboon (`borisCreateMinorDemon` activated ability effect + Minor Demon token, DuelCore.js/cards.js/tokens.js) | Card-Forge/forge | b/boris_devilboon.txt | GPL-3.0 |
| 2026-08-01 | Gosta Dirk (new `nullifiesLandwalk` global landwalk-nullification check in `canBlockDuel()`) | Card-Forge/forge | g/gosta_dirk.txt | GPL-3.0 |
| 2026-08-01 | Lord Magnus (reuses the `nullifiesLandwalk` check, DuelCore.js/cards.js) | Card-Forge/forge | l/lord_magnus.txt | GPL-3.0 |
| 2026-08-01 | Ur-Drago (reuses the `nullifiesLandwalk` check, DuelCore.js/cards.js) | Card-Forge/forge | u/ur_drago.txt | GPL-3.0 |
| 2026-08-01 | Livonya Silone (new `landwalkLegendary` check in `canBlockDuel()`, reuses `isLegendary()` from the Legend Rule Infrastructure batch, DuelCore.js/cards.js) | Card-Forge/forge | l/livonya_silone.txt | GPL-3.0 |
| 2026-08-01 | Rubinia Soulsinger (`rubiniaSteal` activated ability effect + new `whileGrantorControlledAndTapped` `checkControlGrants()` condition, modeled on Old Man of the Sea's `whileTappedAndPowerLte`, DuelCore.js/cards.js/useDuelController.ts) | Card-Forge/forge | r/rubinia_soulsinger.txt | GPL-3.0 |
| 2026-08-01 | Ayesha Tanaka (`counterActivatedAbilityUnlessPay` activated ability effect + new `costColor`/`targetIsAbility` fields on `pendingConditionalCounter`/`CONDITIONAL_COUNTER_CHOICE`, modeled on Force Spike/Power Sink, DuelCore.js/cards.js/useDuelController.ts/DuelScreen.tsx/DuelScreenMobile.tsx) | Card-Forge/forge | a/ayesha_tanaka.txt | GPL-3.0 |
| 2026-08-01 | Rasputin Dreamweaver (`rasputinAddMana`/`rasputinPreventDamage1Self` activatedAbilities[] effects + `rasputinUpkeep` upkeep case, DuelCore.js/cards.js) | Card-Forge/forge | r/rasputin_dreamweaver.txt | GPL-3.0 |
