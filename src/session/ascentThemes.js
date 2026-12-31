// src/session/ascentThemes.js
// What a deck of the Ascent can be built around: three themes for each color. docs/SYSTEMS.md, Section 35.6.
//
// Only cards whose text the engine carries out. Lord of Atlantis and Zombie Master didn't when these were
// picked, so merfolk and zombies have no theme of their own. Nor has discard: all its cards are rare.

export const THEMES = {
  W: {
    Soldiers: ['savannah_lions', 'white_knight', 'tundra_wolves', 'pikemen', 'benalish_hero', 'pearled_unicorn', 'amrou_kithkin', 'crusade', 'angelic_voices', 'morale', 'army_of_allah'],
    Wings: ['serra_angel', 'mesa_pegasus', 'osai_vultures', 'thunder_spirit', 'prismatic_dragon', 'wall_of_swords', 'moat'],
    Blessings: ['holy_strength', 'spirit_link', 'divine_transformation', 'blessing', 'lance', 'holy_armor', 'seeker', 'indestructible_aura'],
  },
  U: {
    Wings: ['flying_men', 'zephyr_falcon', 'phantom_monster', 'azure_drake', 'serendib_efreet', 'air_elemental', 'mahamoti_djinn', 'ghost_ship', 'phantasmal_forces', 'serendib_djinn'],
    Denial: ['counterspell', 'remove_soul', 'force_spike', 'power_sink', 'unsummon', 'boomerang', 'spell_blast', 'braingeyser'],
    Theft: ['control_magic', 'clone', 'vesuvan_doppelganger', 'old_man_of_the_sea', 'dance_of_many', 'steal_artifact'],
  },
  B: {
    Horde: ['plague_rats', 'scathe_zombies', 'walking_dead', 'black_knight', 'erg_raiders', 'headless_horseman', 'hasran_ogress', 'cyclopean_mummy', 'bad_moon', 'unholy_strength'],
    Blood: ['drain_life', 'syphon_soul', 'pestilence', 'greed', 'vampire_bats', 'frozen_shade', 'el_hajjaj'],
    Grave: ['animate_dead', 'raise_dead', 'call_from_the_grave', 'nether_shadow', 'sengir_vampire', 'fallen_angel', 'yawgmoth_demon', 'khabal_ghoul'],
  },
  R: {
    Goblins: ['goblin_king', 'goblin_balloon_brigade', 'monss_goblin_raiders', 'goblin_hero', 'goblins_of_the_flarg', 'goblin_digging_team', 'orcish_oriflamme', 'keldon_warlord'],
    Burn: ['lightning_bolt', 'chain_lightning', 'fireball', 'disintegrate', 'pyrotechnics', 'brothers_of_fire', 'orcish_artillery', 'fork'],
    Dragons: ['shivan_dragon', 'dragon_whelp', 'roc_of_kher_ridges', 'granite_gargoyle', 'fire_drake', 'crimson_manticore', 'rock_hydra', 'mana_flare'],
  },
  G: {
    Giants: ['llanowar_elves', 'birds_of_paradise', 'wild_growth', 'untamed_wilds', 'craw_wurm', 'force_of_nature', 'erhnam_djinn', 'durkwood_boars', 'moss_monster', 'ironroot_treefolk', 'war_mammoth'],
    Growth: ['scryb_sprites', 'fire_sprites', 'emerald_dragonfly', 'killer_bees', 'elvish_archers', 'whirling_dervish', 'giant_growth', 'berserk'],
    Auras: ['verduran_enchantress', 'rabid_wombat', 'aspect_of_wolf', 'instill_energy', 'web', 'venom', 'regeneration', 'lure'],
  },
};

/** Those of Spectral Chaos. Here a card can be in two themes. docs/SPECTRAL_CHAOS_WORLD_PLAN.md, Section 3. */
export const SPECTRAL_THEMES = {
  W: {
    Riders: ['ghost_rider', 'pegasus_rider', 'telmarian_ambassador', 'great_cat_armand', 'northern_ranger', 'fallen_angel_spectral', 'archangel_spectral', 'shiva_the_destroyer', 'halo'],
    Cloaks: ['blue_cloak', 'red_cloak', 'white_cloak', 'black_cloak', 'green_cloak', 'halo', 'colorless_ward', 'pages_ward', 'telmarian_ambassador'],
    Acolytes: ['crimson_acolyte_spectral', 'obsidian_acolyte_spectral', 'jade_acolyte', 'river_acolyte', 'ebony_acolyte', 'telmarian_acolyte', 'northern_ranger', 'northern_paladin_spectral', 'swords_to_plowshares_spectral'],
  },
  U: {
    'The Deep': ['white_dolphin', 'dolphin_king', 'tadpole', 'ravenous_shark', 'blue_whale', 'refraction_beast', 'kraken', 'phantasmal_terrain_spectral'],
    Storms: ['psionic_surge', 'psychic_ripple', 'rapid_flight', 'mass_unsummon', 'great_flood', 'updraft_spectral', 'the_north_wind', 'refraction_beast'],
    Riddles: ['power_sink', 'spell_blast', 'copy_enchantment', 'twiddlebug', 'copy_spell', 'pipe', 'sayers_influence', 'mimic', 'mnemosyne'],
  },
  B: {
    'The Bog': ['shadow', 'vampire_bat', 'slimeballs', 'giant_bat', 'graveyard_vulture', 'floating_skull', 'nightfall', 'medusa', 'black_widow'],
    Demons: ['shadow', 'slimeballs', 'wall_of_death', 'hand_of_anubis', 'lesser_black_demon', 'groaning_demon', 'soul_sucker', 'martyr'],
    Plagues: ['injury', 'vile_incantation', 'wall_of_death', 'deathshriek', 'starvation', 'lunacy', 'satans_reward', 'white_doom', 'pteryx'],
  },
  R: {
    Swordsmen: ['apprentice_swordsman', 'master_swordsman', 'energy_boost', 'novice_swordsman', 'dead_orc_swordsman', 'swordsman_lord', 'spirit_of_excalibur'],
    Embers: ['fireblast_spectral', 'plasma_balls', 'grenade', 'orcish_flamethrower', 'prismatic_blast', 'shock_wave', 'flame_strike', 'starburst'],
    'Stone and Scale': ['dragon_pup', 'killer_bee', 'acid_dragon', 'thorgar_the_huge', 'mossy_rolling_stone', 'unnatural_rock_formation', 'dusk_gargoyle', 'lesser_red_demon', 'red_elemental', 'koskite_wyvern'],
  },
  G: {
    Archers: ['frinn_jee_archer', 'malec_hi_shortbowman', 'hanging_vines', 'tempest', 'ronnam_longbowman', 'heavy_crossbowman', 'archdruid'],
    Druids: ['earth_priest', 'leigh_druid', 'wildfire_spectral', 'worshipper_of_the_holy_flame', 'spectral_growth', 'archdruid', 'alter_land', 'mother_nature', 'atlas'],
    Beasts: ['lemming', 'snapping_turtle', 'craw_chameleon', 'spider_monkey', 'immense_spider', 'caterpillar', 'tree_herder', 'king_of_the_jungle', 'green_elemental'],
  },
};

/** The themes in an Ascent with these cards. */
export const themesIn = cards => (cards === 'SPECTRAL_CHAOS' ? SPECTRAL_THEMES : THEMES);
