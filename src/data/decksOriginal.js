// src/data/decksOriginal.js
// The decks of the enemies who roam the land, as in the 1997 game (the "Original" lists on mtg.wiki,
// without sideboards). `from` is the name there. roster.js says who has which strength.

const DECKS = {
  // Weak (level 1)
  PEGASUS_CAVALRY: { name: 'Pegasus Cavalry', color: 'W', strategy: 'aggro', profileId: 'DELENIA', from: ['Cleric'], cards: {
    amrou_kithkin: 4, benalish_hero: 4, mesa_pegasus: 4, pikemen: 2, samite_healer: 2, savannah_lions: 2,
    disenchant: 3, swords_to_plowshares: 4, meekstone: 3, tawnosss_weaponry: 4, holy_armor: 3, holy_strength: 4,
    plains: 21 } },
  REEF_DANCER: { name: 'Reef Dancer', color: 'U', strategy: 'control', profileId: 'XYLOS', from: ['Seer'], cards: {
    ghost_ship: 4, ornithopter: 3, tetravus: 3, time_elemental: 2, triskelion: 3, zephyr_falcon: 4,
    counterspell: 2, hurkyls_recall: 2, unsummon: 4, drain_power: 3, crystal_rod: 4, unstable_mutation: 4,
    island: 22 } },
  RISEN_ZOMBIE: { name: 'Risen Zombie', color: 'B', strategy: 'midrange', profileId: 'MORTIS', from: ['Witch'], cards: {
    clay_statue: 3, diabolic_machine: 3, drudge_skeletons: 4, scavenging_ghoul: 3, wall_of_bone: 2,
    will_o_the_wisp: 4, dark_ritual: 2, drain_life: 2, nevinyrral_disk: 4, throne_of_bone: 3, greed: 2,
    unholy_strength: 4, weakness: 3, swamp: 23 } },
  GOBLIN_RAIDER: { name: 'Goblin Raider', color: 'R', strategy: 'aggro', profileId: 'KARAG', from: ['Sorceress'], cards: {
    ball_lightning: 3, bird_maiden: 4, dragon_whelp: 2, dwarven_warriors: 4, hurloon_minotaur: 2, hurr_jackal: 4,
    blood_lust: 4, shatter: 2, iron_star: 3, meekstone: 2, firebreathing: 4, the_brute: 3, mountain: 23 } },
  FOREST_SPIDER: { name: 'Forest Spider', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', from: ['Druid'], cards: {
    craw_wurm: 2, durkwood_boars: 2, giant_spider: 2, grizzly_bears: 3, ironroot_treefolk: 2, killer_bees: 2,
    ley_druid: 3, llanowar_elves: 3, nafs_asp: 2, wall_of_wood: 2, giant_growth: 4, wooden_sphere: 3,
    instill_energy: 3, wanderlust: 3, forest: 20, mishrass_factory: 4, oasis: 2 } },
  // Aggro (level 2)
  PRIESTESS: { name: 'Priestess', color: 'W', strategy: 'aggro', profileId: 'DELENIA', from: ['Priestess'], cards: {
    benalish_hero: 2, elder_land_wurm: 2, mesa_pegasus: 2, pikemen: 2, wall_of_spears: 4, wall_of_swords: 4,
    disenchant: 1, healing_salve: 3, reverse_damage: 2, swords_to_plowshares: 2, ivory_cup: 3, animate_wall: 4,
    blessing: 2, castle: 2, fortified_area: 2, spirit_link: 3, plains: 23 } },
  MERFOLK_SHAMAN: { name: 'Merfolk Shaman', color: 'U', strategy: 'control', profileId: 'XYLOS', from: ['Merfolk Shaman'], cards: {
    island_fish_jasconius: 2, lord_of_atlantis: 4, merfolk_of_the_pearl_trident: 4, pirate_ship: 3, sea_serpent: 3,
    segovian_leviathan: 4, magical_hack: 3, unsummon: 4, lifetap: 3, phantasmal_terrain: 4, unstable_mutation: 4,
    island: 22 } },
  UNDEAD_KNIGHT: { name: 'Undead Knight', color: 'B', strategy: 'midrange', profileId: 'MORTIS', from: ['Undead Knight'], cards: {
    black_knight: 4, drudge_skeletons: 2, el_hajjaj: 3, frozen_shade: 2, lost_soul: 2, nightmare: 2,
    scathe_zombies: 2, howl_from_beyond: 3, marsh_gas: 2, terror: 3, flying_carpet: 2, bad_moon: 4, fear: 2,
    spirit_shackle: 2, unholy_strength: 3, swamp: 22 } },
  SORCERER: { name: 'Sorcerer', color: 'R', strategy: 'aggro', profileId: 'KARAG', from: ['Sorcerer'], cards: {
    ali_baba: 3, brass_man: 3, goblin_balloon_brigade: 4, hurr_jackal: 3, monss_goblin_raiders: 4,
    sisters_of_the_flame: 4, lightning_bolt: 4, winds_of_change: 4, giant_strength: 4, immolation: 3, manabarbs: 4,
    mountain: 20 } },
  ELDER_DRUID: { name: 'Elder Druid', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', from: ['Elvish Magi'], cards: {
    elven_riders: 4, elvish_archers: 4, giant_spider: 4, llanowar_elves: 4, war_mammoth: 4, hurricane: 4,
    stream_of_life: 4, untamed_wilds: 4, winter_blast: 4, jayemdae_tome: 2, forest: 22 } },
  // Typical (level 3)
  KNIGHT_OF_THE_KEEP: { name: 'Knight of the Keep', color: 'W', strategy: 'aggro', profileId: 'DELENIA', from: ['Crusader'], cards: {
    battering_ram: 2, benalish_hero: 4, dancing_scimitar: 2, pikemen: 4, rainbow_knights: 4, white_knight: 4,
    disenchant: 2, eye_for_an_eye: 4, morale: 2, swords_to_plowshares: 4, castle: 4, crusade: 4, plains: 22 } },
  TIDAL_SORCERER: { name: 'Tidal Sorcerer', color: 'U', strategy: 'control', profileId: 'XYLOS', from: ['Conjurer'], cards: {
    apprentice_wizard: 4, giant_tortoise: 3, pirate_ship: 4, prodigal_sorcerer: 4, wall_of_air: 2,
    wall_of_water: 2, counterspell: 2, unsummon: 2, aladdinss_ring: 2, fellwar_stone: 2, jayemdae_tome: 3,
    rod_of_ruin: 4, animate_artifact: 2, steal_artifact: 2, island: 22 } },
  SHADOW_SPECTER: { name: 'Shadow Specter', color: 'B', strategy: 'midrange', profileId: 'MORTIS', from: ['Warlock'], cards: {
    el_hajjaj: 4, frozen_shade: 2, hypnotic_specter: 4, murk_dwellers: 4, pit_scorpion: 4, dark_ritual: 4,
    howl_from_beyond: 4, terror: 1, drain_life: 4, tawnosss_wand: 4, fear: 2, swamp: 23 } },
  MOUNTAIN_OGRE: { name: 'Mountain Ogre', color: 'R', strategy: 'aggro', profileId: 'KARAG', from: ['Troll Shaman'], cards: {
    dancing_scimitar: 2, gray_ogre: 2, hill_giant: 4, hurloon_minotaur: 2, shivan_dragon: 1, stone_giant: 4,
    uthden_troll: 4, lightning_bolt: 2, shatter: 2, fireball: 3, conservator: 2, eternal_warrior: 3, the_brute: 3,
    mountain: 22, oasis: 2, strip_mine: 2 } },
  ENCHANTRESS: { name: 'Enchantress', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', from: ['Enchantress'], cards: {
    cockatrice: 3, durkwood_boars: 2, llanowar_elves: 4, thicket_basilisk: 3, verduran_enchantress: 3,
    desert_twister: 2, coral_helm: 2, ivory_tower: 1, library_of_leng: 1, aspect_of_wolf: 4, instill_energy: 2,
    living_artifact: 3, lure: 3, regeneration: 3, web: 2, wild_growth: 2, forest: 22 } },
  // Lesser (level 4)
  FIRE_GIANT: { name: 'Fire Giant', color: 'R', strategy: 'aggro', profileId: 'KARAG', from: ['Elementalist'], cards: {
    air_elemental: 3, earth_elemental: 3, fire_elemental: 3, water_elemental: 3, wall_of_air: 1, wall_of_water: 1,
    wall_of_fire: 1, wall_of_stone: 1, lightning_bolt: 2, earthquake: 3, fireball: 3, drain_power: 4,
    mana_vault: 2, unstable_mutation: 2, energy_flux: 2, island: 12, mountain: 12, gem_bazaar: 2 } },
  FUNGUS_MASTER: { name: 'Fungus Master', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', from: ['Fungus Master'], cards: {
    carnivorous_plant: 2, fungusaur: 4, ironroot_treefolk: 3, prodigal_sorcerer: 4, wall_of_brambles: 2,
    wall_of_wood: 2, power_sink: 3, unsummon: 4, untamed_wilds: 2, rod_of_ruin: 4, regeneration: 4, wild_growth: 2,
    island: 11, forest: 11, oasis: 2 } },
  MIND_STEALER: { name: 'Mind Stealer', color: 'B', strategy: 'midrange', profileId: 'MORTIS', from: ['Mind Stealer'], cards: {
    hypnotic_specter: 3, junun_efreet: 2, phantasmal_forces: 2, phantom_monster: 2, sengir_vampire: 4, sindbad: 3,
    will_o_the_wisp: 3, sirenss_call: 2, call_from_the_grave: 2, drain_power: 2, mind_twist: 1, fellwar_stone: 2,
    animate_dead: 2, control_magic: 4, steal_artifact: 2, unholy_strength: 4, island: 11, swamp: 11 } },
  SEDGE_BEAST: { name: 'Sedge Beast', color: 'B', strategy: 'midrange', profileId: 'MORTIS', from: ['Sedge Beast'], cards: {
    dancing_scimitar: 2, diabolic_machine: 2, cyclopean_mummy: 4, erg_raiders: 4, ironclaw_orcs: 4,
    uthden_troll: 4, fissure: 4, stone_rain: 4, blight: 4, immolation: 2, weakness: 2, swamp: 10, mountain: 10,
    strip_mine: 4 } },
  TUSK_GUARDIAN: { name: 'Tusk Guardian', color: 'W', strategy: 'aggro', profileId: 'DELENIA', from: ['Tusk Guardian'], cards: {
    colossus_of_sardia: 2, birds_of_paradise: 4, elder_land_wurm: 2, force_of_nature: 2, savannah_lions: 3,
    timber_wolves: 3, tundra_wolves: 3, war_mammoth: 4, berserk: 1, giant_growth: 4, desert_twister: 2,
    divine_transformation: 2, holy_strength: 4, plains: 12, forest: 12 } },
  // Intermediate (level 5)
  HOLY_CRUSADER: { name: 'Holy Crusader', color: 'W', strategy: 'aggro', profileId: 'DELENIA', from: ['Paladin'], cards: {
    angry_mob: 4, benalish_hero: 2, northern_paladin: 4, segovian_leviathan: 2, white_knight: 4, disenchant: 1,
    magical_hack: 3, sleight_of_mind: 4, swords_to_plowshares: 1, circle_of_protection_black: 2, holy_strength: 4,
    karma: 3, red_ward: 2, plains: 18, island: 6 } },
  SEA_DRAGON: { name: 'Sea Dragon', color: 'U', strategy: 'control', profileId: 'XYLOS', from: ['Sea Dragon'], cards: {
    giant_tortoise: 4, island_fish_jasconius: 2, leviathan: 1, sea_serpent: 4, segovian_leviathan: 4,
    water_elemental: 2, counterspell: 3, jump: 4, sirenss_call: 4, mana_vault: 2, creature_bond: 4,
    phantasmal_terrain: 4, island: 22 } },
  MORTISS_SHADE: { name: "Mortis's Shade", color: 'B', strategy: 'midrange', profileId: 'MORTIS', from: ['Vampire Lord'], cards: {
    carrion_ants: 4, sengir_vampire: 4, sorceress_queen: 4, uncle_istvan: 2, vampire_bats: 4, dark_ritual: 4,
    terror: 2, howling_mine: 3, mana_vault: 3, animate_dead: 4, weakness: 4, swamp: 22 } },
  GOBLIN_WARLORD: { name: 'Goblin Warlord', color: 'R', strategy: 'aggro', profileId: 'KARAG', from: ['Goblin Warlord'], cards: {
    goblin_balloon_brigade: 4, goblin_king: 4, goblin_polka_band: 4, keldon_warlord: 4, monss_goblin_raiders: 4,
    shatter: 1, helm_of_chatzuk: 4, tawnosss_weaponry: 2, giant_strength: 4, immolation: 2, manabarbs: 2,
    orcish_oriflamme: 4, mountain: 21 } },
  ANCIENT_WURM: { name: 'Ancient Wurm', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', from: ['Forest Dragon'], cards: {
    cockatrice: 4, craw_wurm: 4, llanowar_elves: 4, thicket_basilisk: 4, wall_of_brambles: 2, crumble: 1,
    sandstorm: 2, desert_twister: 3, stream_of_life: 2, untamed_wilds: 4, living_lands: 3, lure: 4,
    regeneration: 2, forest: 22 } },
  // Genies (level 6)
  AGA_GALNEER: { name: 'Aga Galneer', color: 'B', strategy: 'midrange', profileId: 'MORTIS', from: ['Aga Galneer'], cards: {
    el_hajjaj: 2, erg_raiders: 2, fungusaur: 2, giant_spider: 2, savannah_lions: 2, sengir_vampire: 2,
    serra_angel: 2, giant_growth: 2, healing_salve: 2, ashes_to_ashes: 2, drain_life: 3, hurricane: 2,
    stream_of_life: 2, jade_monolith: 2, onulet: 3, sol_ring: 1, greed: 2, spirit_link: 3, unholy_strength: 2,
    plains: 8, swamp: 8, forest: 6, gem_bazaar: 2 } },
  ALT_A_KESH: { name: 'Alt-A-Kesh', color: 'U', strategy: 'control', profileId: 'XYLOS', from: ['Alt-a-Kesh'], cards: {
    birds_of_paradise: 2, bog_imp: 2, cockatrice: 2, junun_efreet: 2, lord_of_the_pit: 2, mahamoti_djinn: 2,
    phantasmal_forces: 2, phantom_monster: 2, scryb_sprites: 2, vampire_bats: 2, wall_of_air: 2, wall_of_bone: 2,
    wall_of_ice: 2, zephyr_falcon: 2, ancestral_recall: 1, stream_of_life: 2, time_walk: 1, timetwister: 1,
    untamed_wilds: 2, energy_flux: 2, island: 7, swamp: 7, forest: 7, gem_bazaar: 4 } },
  QUELTOSH: { name: 'Queltosh', color: 'W', strategy: 'aggro', profileId: 'KARAG', from: ['Queltosh'], cards: {
    brass_man: 1, clockwork_avian: 1, fire_elemental: 1, giant_tortoise: 1, mahamoti_djinn: 1, mesa_pegasus: 1,
    pearled_unicorn: 1, phantasmal_forces: 1, phantom_monster: 1, pikemen: 1, prodigal_sorcerer: 1, serra_angel: 1,
    time_elemental: 1, urzass_avenger: 1, wall_of_air: 1, wall_of_dust: 1, white_knight: 1, zephyr_falcon: 1,
    ancestral_recall: 1, counterspell: 1, disenchant: 1, eye_for_an_eye: 1, lightning_bolt: 1, power_sink: 1,
    reverse_damage: 1, spell_blast: 1, fireball: 1, black_vise: 1, candelabra_of_tawnos: 1, the_hive: 1,
    control_magic: 1, divine_transformation: 1, feedback: 1, land_tax: 1, spirit_link: 1, unstable_mutation: 1,
    plains: 8, island: 8, mountain: 8 } },
  SALTREM_TOR: { name: 'Saltrem Tor', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', from: ['Saltrem Tor'], cards: {
    birds_of_paradise: 3, crimson_manticore: 3, fungusaur: 2, giant_tortoise: 2, prodigal_sorcerer: 3,
    timber_wolves: 2, verduran_enchantress: 2, whirling_dervish: 2, giant_strength: 3, sirenss_call: 2,
    fireball: 2, control_magic: 2, eternal_warrior: 2, regeneration: 2, unstable_mutation: 3, web: 2, island: 6,
    mountain: 6, forest: 11 } },
  // Greater (level 7)
  APE_LORD: { name: 'Ape Lord', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', from: ['Ape Lord'], cards: {
    birds_of_paradise: 4, craw_wurm: 2, dragon_engine: 2, killer_bees: 4, llanowar_elves: 4, shivan_dragon: 2,
    detonate: 1, disintegrate: 3, fireball: 3, stream_of_life: 3, winter_blast: 4, mana_vault: 2, firebreathing: 4,
    mountain: 10, forest: 12 } },
  CENTAUR_SHAMAN: { name: 'Centaur Shaman', color: 'B', strategy: 'midrange', profileId: 'MORTIS', from: ['Centaur Shaman'], cards: {
    birds_of_paradise: 2, carrion_ants: 4, cockatrice: 3, onulet: 4, whirling_dervish: 4, dark_ritual: 2,
    stream_of_life: 2, cursed_land: 4, paralyze: 3, pestilence: 2, wanderlust: 4, warp_artifact: 4, swamp: 11,
    forest: 11 } },
  CENTAUR_WARCHIEF: { name: 'Centaur Warchief', color: 'R', strategy: 'aggro', profileId: 'KARAG', from: ['Centaur Warchief'], cards: {
    ali_baba: 2, cave_people: 2, colossus_of_sardia: 2, dragon_whelp: 2, savannah_lions: 2, serra_angel: 4,
    wall_of_swords: 2, yotian_soldier: 4, healing_salve: 2, lightning_bolt: 2, swords_to_plowshares: 3,
    eternal_warrior: 2, kismet: 3, land_tax: 1, smoke: 3, plains: 12, mountain: 12 } },
  LORD_OF_FATE: { name: 'Lord of Fate', color: 'W', strategy: 'aggro', profileId: 'DELENIA', from: ['Lord of Fate'], cards: {
    drudge_skeletons: 3, ornithopter: 3, osai_vultures: 3, serra_angel: 4, yotian_soldier: 4, dark_ritual: 2,
    healing_salve: 3, castle: 3, divine_transformation: 2, holy_strength: 3, necropolis_of_azar: 2, pestilence: 3,
    unholy_strength: 3, plains: 11, swamp: 11 } },
  WINGED_STALLION: { name: 'Winged Stallion', color: 'U', strategy: 'control', profileId: 'XYLOS', from: ['Winged Stallion'], cards: {
    dancing_scimitar: 2, mesa_pegasus: 4, phantasmal_forces: 2, psionic_entity: 4, segovian_leviathan: 2,
    serra_angel: 2, counterspell: 2, disenchant: 1, magical_hack: 4, howling_mine: 3, conversion: 1, holy_armor: 3,
    holy_strength: 3, island_sanctuary: 3, karma: 2, lifetap: 2, plains: 12, island: 12 } },
  // Strong (level 8)
  ARCH_ANGEL: { name: 'Arch Angel', color: 'W', strategy: 'aggro', profileId: 'DELENIA', from: ['Arch Angel'], cards: {
    onulet: 4, osai_vultures: 4, serra_angel: 4, tetravus: 4, swords_to_plowshares: 4, wrath_of_god: 4,
    mana_vault: 2, soul_net: 4, the_hive: 4, plains: 22, mishrass_factory: 4 } },
  XYLOSS_AGENT: { name: "Xylos's Agent", color: 'U', strategy: 'control', profileId: 'XYLOS', from: ['Shapeshifter'], cards: {
    apprentice_wizard: 3, primal_clay: 4, shapeshifter: 3, triskelion: 3, urzass_avenger: 3, hurkyls_recall: 4,
    unsummon: 4, fellwar_stone: 2, ivory_tower: 1, mana_vault: 3, backfire: 2, power_struggle: 2,
    unstable_mutation: 4, island: 20, mishrass_factory: 4 } },
  NETHER_FIEND: { name: 'Nether Fiend', color: 'B', strategy: 'midrange', profileId: 'MORTIS', from: ['Nether Fiend'], cards: {
    black_knight: 4, erg_raiders: 3, frozen_shade: 2, junun_efreet: 2, lord_of_the_pit: 4, nether_shadow: 4,
    xenic_poltergeist: 3, terror: 3, kormus_bell: 2, soul_net: 2, the_hive: 4, animate_dead: 4, swamp: 20,
    mishrass_factory: 4 } },
  CRAG_HYDRA: { name: 'Crag Hydra', color: 'R', strategy: 'aggro', profileId: 'KARAG', from: ['Crag Hydra'], cards: {
    onulet: 4, shivan_dragon: 2, wall_of_fire: 4, inferno: 4, lightning_bolt: 2, detonate: 1, disintegrate: 4,
    fireball: 4, soul_net: 2, the_hive: 3, mana_flare: 4, power_surge: 4, mountain: 22 } },
  BEAST_MASTER: { name: 'Beast Master', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', from: ['Beast Master'], cards: {
    aswan_jaguar: 4, birds_of_paradise: 2, durkwood_boars: 2, giant_spider: 2, grizzly_bears: 4, nafs_asp: 4,
    timber_wolves: 4, giant_growth: 4, desert_twister: 2, stream_of_life: 3, untamed_wilds: 2, aspect_of_wolf: 4,
    web: 2, forest: 21 } },
  // Dragons (level 9)
  KISKA_RA: { name: 'Kiska-Ra', color: 'W', strategy: 'aggro', profileId: 'DELENIA', from: ['Kiska-Ra'], cards: {
    birds_of_paradise: 2, elvish_archers: 2, giant_tortoise: 2, pikemen: 2, samite_healer: 2, savannah_lions: 2,
    scryb_sprites: 2, timber_wolves: 2, tundra_wolves: 2, zephyr_falcon: 2, ancestral_recall: 1, giant_growth: 3,
    braingeyser: 1, desert_twister: 2, regrowth: 1, time_walk: 1, timetwister: 1, mox_emerald: 1, mox_pearl: 1,
    mox_sapphire: 1, tawnosss_weaponry: 4, control_magic: 2, holy_strength: 3, unstable_mutation: 3, plains: 6,
    island: 6, forest: 6, gem_bazaar: 3 } },
  WHIM: { name: 'Whim', color: 'U', strategy: 'control', profileId: 'XYLOS', from: ['Whim'], cards: {
    carrion_ants: 2, colossus_of_sardia: 2, royal_assassin: 4, serra_angel: 2, shapeshifter: 2, yotian_soldier: 4,
    alabaster_potion: 1, power_sink: 4, sirenss_call: 2, twiddle: 2, drain_power: 2, whimsy: 1, word_of_binding: 2,
    black_lotus: 1, kormus_bell: 1, meekstone: 2, mox_jet: 1, mox_pearl: 1, mox_sapphire: 1, kismet: 2,
    psychic_venom: 4, plains: 6, island: 7, swamp: 6 } },
  MANDURANG: { name: 'Mandurang', color: 'B', strategy: 'midrange', profileId: 'MORTIS', from: ['Mandurang'], cards: {
    carrion_ants: 2, dancing_scimitar: 4, ornithopter: 4, will_o_the_wisp: 4, zephyr_falcon: 4, blood_lust: 1,
    braingeyser: 1, celestial_prism: 2, jayemdae_tome: 2, mox_jet: 1, mox_ruby: 1, mox_sapphire: 1, cursed_land: 3,
    giant_strength: 4, unholy_strength: 4, unstable_mutation: 4, island: 6, mountain: 6, swamp: 6 } },
  DRACUR: { name: 'Dracur', color: 'R', strategy: 'aggro', profileId: 'KARAG', from: ['Dracur'], cards: {
    hypnotic_specter: 4, rag_man: 2, wall_of_dust: 3, fissure: 3, lightning_bolt: 2, desert_twister: 2,
    disintegrate: 2, earthquake: 2, fireball: 2, mind_twist: 1, stone_rain: 4, tranquility: 1, black_lotus: 1,
    dingus_egg: 2, disrupting_scepter: 2, fellwar_stone: 2, mox_emerald: 1, mox_jet: 1, mox_ruby: 1, blight: 2,
    mana_flare: 2, swamp: 5, mountain: 5, forest: 5, gem_bazaar: 3, strip_mine: 2 } },
  PRISMAT: { name: 'Prismat', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', from: ['Prismat'], cards: {
    onulet: 4, disenchant: 2, healing_salve: 4, inferno: 4, reverse_damage: 2, detonate: 2, earthquake: 4,
    hurricane: 4, stream_of_life: 3, wrath_of_god: 2, black_lotus: 1, fellwar_stone: 2, ivory_tower: 1,
    mox_emerald: 1, mox_pearl: 1, mox_ruby: 1, sol_ring: 1, living_artifact: 4, plains: 6, mountain: 7, forest: 6 } },
};

/** As ARCHETYPES has them. */
export const DECKS_ORIGINAL = Object.fromEntries(Object.entries(DECKS).map(([key, { cards, ...deck }]) => [key, {
  ...deck, deck: Object.entries(cards).flatMap(([id, copies]) => Array(copies).fill(id)),
}]));
