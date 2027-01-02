// src/data/decksPremodern.js
// Decks for single duels with the cards of Premodern. They are the drafts of docs/TEMPEST_PLAN.md, section 5, that the cards
// built so far are enough for. The comments name the enemies that they are meant for. No journey uses them yet.

const DECKS = {
  // Pegasus Cavalry
  PEGASUS_CAVALRY: { name: 'Wings of Vec', color: 'W', strategy: 'aggro', profileId: 'DELENIA', cards: {
    armored_pegasus: 4, skyshroud_falcon: 4, mesa_pegasus: 3, serra_angel: 3, cloudchaser_eagle: 2, master_decoy: 3, pegasus_refuge: 3,
    pegasus_stampede: 2, angelic_blessing: 2, pacifism: 3, swords_to_plowshares: 3, disenchant: 2, gerrards_battle_cry: 2, plains: 24 } },
  // Knight of the Keep
  KNIGHT_OF_THE_KEEP: { name: 'Guard of En-Vec', color: 'W', strategy: 'aggro', profileId: 'DELENIA', cards: {
    youthful_knight: 4, charging_paladin: 3, paladin_en_vec: 3, white_knight: 3, standing_troops: 4, staunch_defenders: 2, master_decoy: 3,
    clergy_en_vec: 2, heros_resolve: 2, pacifism: 3, crusade: 2, swords_to_plowshares: 3, disenchant: 2, plains: 24 } },
  // Holy Crusader
  HOLY_CRUSADER: { name: 'The Soltari', color: 'W', strategy: 'aggro', profileId: 'DELENIA', cards: {
    soltari_foot_soldier: 4, soltari_trooper: 4, soltari_monk: 3, soltari_priest: 3, soltari_crusader: 3, soltari_lancer: 3, soltari_champion: 2,
    soltari_visionary: 2, soltari_emissary: 2, crusade: 2, pacifism: 3, swords_to_plowshares: 3, disenchant: 2, plains: 24 } },
  // Reef Dancer
  REEF_DANCER: { name: 'Rootwater', color: 'U', strategy: 'control', profileId: 'XYLOS', cards: {
    manta_riders: 4, merfolk_looter: 3, rootwater_hunter: 3, lord_of_atlantis: 3, merfolk_of_the_pearl_trident: 4, rootwater_diver: 2, giant_crab: 3,
    killer_whale: 3, sea_monster: 2, benthic_behemoth: 1, capsize: 3, unsummon: 3, time_ebb: 2, island: 24 } },
  // Tidal Sorcerer
  TIDAL_SORCERER: { name: 'Wind and Tide', color: 'U', strategy: 'control', profileId: 'XYLOS', cards: {
    horned_turtle: 4, wind_drake: 3, cloud_spirit: 3, fighting_drake: 3, mawcor: 2, wall_of_tears: 2, spindrift_drake: 3, counterspell: 3,
    mana_leak: 2, capsize: 3, whispers_of_the_muse: 2, time_ebb: 3, theft_of_dreams: 2, evacuation: 1, island: 24 } },
  // Xylos's Agent
  XYLOSS_AGENT: { name: 'The Thalakos', color: 'U', strategy: 'control', profileId: 'XYLOS', cards: {
    thalakos_sentry: 4, thalakos_scout: 3, thalakos_seer: 3, thalakos_mistfolk: 3, thalakos_drifters: 3, thalakos_dreamsower: 2, wind_dancer: 3,
    curiosity: 2, shadow_rift: 3, unsummon: 3, counterspell: 3, control_magic: 2, mana_leak: 2, island: 24 } },
  // Risen Zombie
  RISEN_ZOMBIE: { name: 'Rats and Graves', color: 'B', strategy: 'midrange', profileId: 'MORTIS', cards: {
    scathe_zombies: 4, gravedigger: 4, rabid_rats: 3, rats_of_rath: 3, serpent_warrior: 3, drudge_skeletons: 3, zombie_master: 2, morgue_thrull: 2,
    terror: 3, disturbed_burial: 2, lab_rats: 2, enfeeblement: 3, cursed_flesh: 2, swamp: 24 } },
  // Shadow Specter
  SHADOW_SPECTER: { name: 'The Dauthi', color: 'B', strategy: 'midrange', profileId: 'MORTIS', cards: {
    dauthi_horror: 4, dauthi_slayer: 4, dauthi_marauder: 3, dauthi_mercenary: 3, dauthi_warlord: 2, dauthi_jackal: 2, dauthi_mindripper: 2,
    dauthi_ghoul: 2, dauthi_trapper: 2, dauthi_cutthroat: 2, dauthi_embrace: 2, terror: 3, diabolic_edict: 3, bad_moon: 2, swamp: 24 } },
  // Mortis's Shade
  MORTISS_SHADE: { name: 'Shades and Vampires', color: 'B', strategy: 'midrange', profileId: 'MORTIS', cards: {
    darkling_stalker: 4, dungeon_shade: 3, frozen_shade: 3, skyshroud_vampire: 3, sengir_vampire: 2, foul_imp: 3, screeching_harpy: 3,
    knight_of_dusk: 2, hypnotic_specter: 2, terror: 3, diabolic_edict: 3, death_stroke: 2, coercion: 3, swamp: 24 } },
  // Goblin Raider
  GOBLIN_RAIDER: { name: 'The Moggs', color: 'R', strategy: 'aggro', profileId: 'KARAG', cards: {
    mogg_fanatic: 4, raging_goblin: 4, mogg_raider: 4, goblin_hero: 3, goblin_king: 3, mogg_maniac: 2, monss_goblin_raiders: 3,
    goblin_bombardment: 2, jackal_pup: 3, craven_giant: 2, shock: 3, lightning_bolt: 3, mountain: 24 } },
  // Mountain Ogre
  MOUNTAIN_OGRE: { name: 'Rathi Highlands', color: 'R', strategy: 'aggro', profileId: 'KARAG', cards: {
    lowland_giant: 3, reckless_ogre: 3, ogre_shaman: 3, flowstone_giant: 3, flowstone_salamander: 2, renegade_warlord: 3, sandstone_warrior: 3,
    canyon_wildcat: 3, furnace_brood: 2, fireslinger: 3, stone_rain: 2, shock: 3, seething_anger: 3, mountain: 24 } },
  // Fire Giant
  FIRE_GIANT: { name: 'Flowstone', color: 'R', strategy: 'aggro', profileId: 'KARAG', cards: {
    flowstone_shambler: 4, flowstone_giant: 4, flowstone_wyvern: 3, flowstone_mauler: 3, flowstone_hellion: 3, furnace_spirit: 3,
    sabertooth_wyvern: 2, shivan_dragon: 2, wall_of_razors: 2, flowstone_blade: 2, lightning_blast: 3, shock: 3, searing_touch: 2, mountain: 24 } },
  // Forest Spider
  FOREST_SPIDER: { name: 'Skyshroud Canopy', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', cards: {
    canopy_spider: 4, giant_spider: 3, skyshroud_elf: 3, skyshroud_archer: 3, heartwood_dryad: 3, pincher_beetles: 3, trained_armodon: 3,
    skyshroud_troll: 3, carnassid: 2, needle_storm: 2, elvish_fury: 3, storm_front: 2, giant_growth: 2, forest: 24 } },
  // Elder Druid
  ELDER_DRUID: { name: 'Elves of Skyshroud', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', cards: {
    skyshroud_elf: 4, llanowar_elves: 3, wood_elves: 3, skyshroud_troopers: 3, seeker_of_skybreak: 3, elvish_archers: 3, skyshroud_archer: 3,
    heartwood_treefolk: 3, spined_wurm: 3, verdant_force: 1, overrun: 2, overgrowth: 2, elvish_fury: 3, forest: 24 } },
  // Ancient Wurm
  ANCIENT_WURM: { name: 'Old Wurms', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', cards: {
    spined_wurm: 4, rootbreaker_wurm: 3, craw_wurm: 2, dirtcowl_wurm: 2, rootwalla: 4, plated_rootwalla: 3, trained_armodon: 3, skyshroud_elf: 3,
    wall_of_blossoms: 2, verdant_force: 1, rampant_growth: 4, overgrowth: 2, giant_growth: 3, forest: 24 } },
  // High Priest
  HIGH_PRIEST: { name: 'Order of the Kor', color: 'W', strategy: 'aggro', profileId: 'DELENIA', cards: {
    nomads_en_kor: 3, warrior_en_kor: 3, spirit_en_kor: 3, lancers_en_kor: 3, shaman_en_kor: 2, master_decoy: 3, soul_warden: 3,
    staunch_defenders: 2, warrior_angel: 3, orim_samite_healer: 1, pacifism: 3, swords_to_plowshares: 3, winds_of_rath: 2, disenchant: 2, plains: 24 } },
  // Thought Invoker
  THOUGHT_INVOKER: { name: 'Endless Whispers', color: 'U', strategy: 'control', profileId: 'XYLOS', cards: {
    capsize: 4, whispers_of_the_muse: 3, mind_games: 3, forbid: 3, counterspell: 3, dismiss: 3, evacuation: 2, wall_of_tears: 3, horned_turtle: 3,
    rootwater_hunter: 3, mawcor: 3, air_elemental: 3, island: 24 } },
  // Necromancer
  NECROMANCER: { name: 'The Open Grave', color: 'B', strategy: 'midrange', profileId: 'MORTIS', cards: {
    gravedigger: 4, foul_imp: 3, blood_pet: 3, stronghold_assassin: 3, skyshroud_vampire: 3, sengir_vampire: 2, revenant: 2,
    commander_greven_il_vec: 1, disturbed_burial: 3, corpse_dance: 2, animate_dead: 2, diabolic_edict: 3, slaughter: 3, evincars_justice: 2,
    swamp: 24 } },
  // War Mage
  WAR_MAGE: { name: 'Storm over Rath', color: 'R', strategy: 'aggro', profileId: 'KARAG', cards: {
    jackal_pup: 4, mogg_fanatic: 3, fireslinger: 3, sandstone_warrior: 3, lightning_elemental: 3, sabertooth_wyvern: 3, renegade_warlord: 3,
    flowstone_wyvern: 3, shivan_dragon: 2, shock: 3, lightning_blast: 2, fanning_the_flames: 2, searing_touch: 2, mountain: 24 } },
  // Summoner
  SUMMONER: { name: 'The Spikes', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', cards: {
    spike_feeder: 4, spike_worker: 4, spike_colony: 3, spike_breeder: 3, spike_soldier: 3, spike_weaver: 2, spike_rogue: 2, spike_drone: 2,
    skyshroud_elf: 3, verdant_force: 2, rampant_growth: 3, elven_rite: 3, overrun: 2, forest: 24 } },
  // Iron Sentinel, Clockwork Guardian
  MACHINES: { name: 'Gnomes and Golems', color: '', strategy: 'midrange', profileId: 'ARZAKON', cards: {
    bottle_gnomes: 4, energizer: 3, phyrexian_hulk: 3, coiled_tinviper: 3, patchwork_gnomes: 3, manakin: 3, telethopter: 2, metallic_sliver: 3,
    dancing_scimitar: 2, triskelion: 2, squees_toy: 2, puppet_strings: 2, emmessi_tome: 2, disrupting_scepter: 2, ancient_tomb: 4, plains: 4,
    island: 4, swamp: 4, mountain: 4, forest: 4 } },
  // any guard
  SLIVERS_WU: { name: 'Shimmering Hive', color: 'WU', strategy: 'aggro', profileId: 'DELENIA', cards: {
    armor_sliver: 4, talon_sliver: 4, mnemonic_sliver: 4, winged_sliver: 4, crystalline_sliver: 4, metallic_sliver: 4, pacifism: 3,
    swords_to_plowshares: 3, counterspell: 3, unsummon: 3, thalakos_lowlands: 4, plains: 10, island: 10 } },
  // any guard
  SLIVERS_UB: { name: 'Vanishing Hive', color: 'UB', strategy: 'aggro', profileId: 'XYLOS', cards: {
    mnemonic_sliver: 4, winged_sliver: 4, clot_sliver: 4, mindwhip_sliver: 4, hibernation_sliver: 4, metallic_sliver: 4, terror: 3,
    diabolic_edict: 3, counterspell: 3, capsize: 3, rootwater_depths: 4, island: 10, swamp: 10 } },
  // any guard
  SLIVERS_BR: { name: 'Burning Hive', color: 'BR', strategy: 'aggro', profileId: 'MORTIS', cards: {
    clot_sliver: 4, mindwhip_sliver: 4, barbed_sliver: 4, heart_sliver: 4, acidic_sliver: 4, metallic_sliver: 4, terror: 3, diabolic_edict: 3,
    shock: 3, lightning_bolt: 3, cinder_marsh: 4, swamp: 10, mountain: 10 } },
  // any guard
  SLIVERS_RG: { name: 'Trampling Hive', color: 'RG', strategy: 'aggro', profileId: 'KARAG', cards: {
    barbed_sliver: 4, heart_sliver: 4, horned_sliver: 4, muscle_sliver: 4, spined_sliver: 4, metallic_sliver: 4, shock: 3, lightning_bolt: 3,
    giant_growth: 3, rampant_growth: 3, mogg_hollows: 4, mountain: 10, forest: 10 } },
  // any guard
  SLIVERS_GW: { name: 'Feeding Hive', color: 'GW', strategy: 'aggro', profileId: 'SYLVARA', cards: {
    horned_sliver: 4, muscle_sliver: 4, armor_sliver: 4, talon_sliver: 4, victual_sliver: 4, metallic_sliver: 4, swords_to_plowshares: 3,
    pacifism: 3, giant_growth: 3, overrun: 2, rampant_growth: 1, vec_townships: 4, forest: 10, plains: 10 } },
  // Delenia
  BOSS_WHITE: { name: 'Light of Orim', color: 'W', strategy: 'aggro', profileId: 'DELENIA', cards: {
    soltari_monk: 3, soltari_priest: 3, white_knight: 2, paladin_en_vec: 2, orim_samite_healer: 1, warrior_angel: 3, serra_angel: 2,
    swords_to_plowshares: 3, pacifism: 2, crusade: 1, winds_of_rath: 1, disenchant: 1, plains: 16 } },
  // Xylos
  BOSS_BLUE: { name: 'Mind over Rath', color: 'U', strategy: 'control', profileId: 'XYLOS', cards: {
    rootwater_hunter: 3, merfolk_looter: 3, mawcor: 2, air_elemental: 3, mahamoti_djinn: 2, tradewind_rider: 1, capsize: 3, counterspell: 3,
    dismiss: 2, time_warp: 1, control_magic: 1, island: 16 } },
  // Mortis
  BOSS_BLACK: { name: 'Lord of the Dauthi', color: 'B', strategy: 'midrange', profileId: 'MORTIS', cards: {
    dauthi_horror: 3, dauthi_slayer: 3, dauthi_marauder: 2, hypnotic_specter: 3, skyshroud_vampire: 3, sengir_vampire: 2, diabolic_edict: 3,
    slaughter: 2, terror: 2, bad_moon: 1, swamp: 16 } },
  // Karag
  BOSS_RED: { name: 'Furnace Lord', color: 'R', strategy: 'aggro', profileId: 'KARAG', cards: {
    jackal_pup: 3, mogg_fanatic: 3, ball_lightning: 2, lightning_elemental: 3, renegade_warlord: 2, flowstone_wyvern: 2, shivan_dragon: 2,
    lightning_bolt: 3, lightning_blast: 2, fanning_the_flames: 2, mountain: 16 } },
  // Sylvara
  BOSS_GREEN: { name: 'Heart of Skyshroud', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', cards: {
    skyshroud_elf: 3, llanowar_elves: 2, spike_feeder: 3, spike_weaver: 2, carnassid: 3, spined_wurm: 3, verdant_force: 2, overrun: 2,
    elvish_fury: 2, rampant_growth: 2, forest: 16 } },
  // Arzakon
  FIVE_COLOR_BOMB: { name: 'The Sliver Queen', color: 'WUBRG', strategy: 'bomb', profileId: 'ARZAKON', cards: {
    sliver_queen: 1, muscle_sliver: 3, crystalline_sliver: 3, winged_sliver: 3, talon_sliver: 3, heart_sliver: 3, acidic_sliver: 3,
    hibernation_sliver: 3, mnemonic_sliver: 2, clot_sliver: 2, victual_sliver: 1, swords_to_plowshares: 3, terror: 2, lightning_bolt: 2,
    counterspell: 2, city_of_brass: 4, thalakos_lowlands: 1, rootwater_depths: 1, cinder_marsh: 1, mogg_hollows: 1, vec_townships: 1, plains: 3,
    island: 3, swamp: 3, mountain: 3, forest: 3 } },
};

/** As ARCHETYPES has them. */
export const DECKS_PREMODERN = Object.fromEntries(Object.entries(DECKS).map(([key, { cards, ...deck }]) => [`PM_${key}`, {
  ...deck, set: 'PREMODERN', deck: Object.entries(cards).flatMap(([id, copies]) => Array(copies).fill(id)),
}]));
