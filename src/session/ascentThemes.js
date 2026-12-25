// src/session/ascentThemes.js
// What a deck of the Ascent can be built around: three themes for each color. docs/SYSTEMS.md, Section 35.6.
//
// Only cards whose text the engine carries out. Lord of Atlantis and Zombie Master don't strengthen
// anyone there, so merfolk and zombies have no theme of their own. Nor has discard: all its cards are rare.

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
    Blood: ['drain_life', 'consume_spirit', 'syphon_soul', 'pestilence', 'greed', 'vampire_bats', 'frozen_shade', 'el_hajjaj'],
    Grave: ['animate_dead', 'raise_dead', 'call_from_the_grave', 'nether_shadow', 'sengir_vampire', 'fallen_angel', 'yawgmoth_demon', 'khabal_ghoul'],
  },
  R: {
    Goblins: ['goblin_king', 'goblin_balloon_brigade', 'monss_goblin_raiders', 'goblin_hero', 'goblins_of_the_flarg', 'goblin_digging_team', 'orcish_oriflamme', 'keldon_warlord'],
    Burn: ['lightning_bolt', 'chain_lightning', 'fireball', 'disintegrate', 'lava_axe', 'pyrotechnics', 'brothers_of_fire', 'orcish_artillery', 'fork'],
    Dragons: ['shivan_dragon', 'dragon_whelp', 'roc_of_kher_ridges', 'granite_gargoyle', 'fire_drake', 'crimson_manticore', 'rock_hydra', 'mana_flare'],
  },
  G: {
    Giants: ['llanowar_elves', 'fyndhorn_elves', 'birds_of_paradise', 'wild_growth', 'untamed_wilds', 'craw_wurm', 'force_of_nature', 'erhnam_djinn', 'durkwood_boars', 'moss_monster', 'ironroot_treefolk', 'war_mammoth'],
    Growth: ['scryb_sprites', 'fire_sprites', 'emerald_dragonfly', 'killer_bees', 'elvish_archers', 'whirling_dervish', 'giant_growth', 'berserk'],
    Auras: ['verduran_enchantress', 'rabid_wombat', 'aspect_of_wolf', 'instill_energy', 'web', 'venom', 'regeneration', 'lure'],
  },
};
