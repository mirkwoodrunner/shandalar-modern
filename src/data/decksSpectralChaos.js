// src/data/decksSpectralChaos.js
// What everybody plays in a journey with the cards of Spectral Chaos. docs/SYSTEMS.md, Section 8.5.
// The keys are those of the Classic decks of the same enemies, and in ARCHETYPES they start with SC_.

import { ROSTER } from './roster.js';

const DECKS = {
  // On the map, by land: Plains
  PEGASUS_CAVALRY: { name: 'Faithful Riders', color: 'W', strategy: 'aggro', profileId: 'DELENIA', cards: {
    great_cat_armand: 1, telmarian_ambassador: 4, ghost_rider: 4, crimson_acolyte_spectral: 3, obsidian_acolyte_spectral: 3, river_acolyte: 2,
    northern_ranger: 3, pegasus_rider: 3, red_cloak: 2, black_cloak: 2, halo: 3, swords_to_plowshares_spectral: 3, health: 2, disenchant_spectral: 2,
    plains: 23 } },
  KNIGHT_OF_THE_KEEP: { name: 'Garden Walls', color: 'WG', strategy: 'midrange', profileId: 'DELENIA', cards: {
    marble_obelisk: 2, wall_of_life: 3, animate_walls: 2, cleric_of_amon_ra: 2, jade_acolyte: 2, lemming: 4, elvish_ranger_spectral: 3,
    yellow_elemental: 2, pax_oliphant: 4, golden_fleece: 4, swarm: 3, eosian_stag: 1, swords_to_plowshares_spectral: 4, plains: 13, forest: 11 } },
  HOLY_CRUSADER: { name: 'Wards and Wings', color: 'W', strategy: 'aggro', profileId: 'DELENIA', cards: {
    ghost_rider: 4, telmarian_ambassador: 3, ebony_acolyte: 2, telmarian_acolyte: 3, northern_ranger: 3, pegasus_rider: 4, fallen_angel_spectral: 2,
    archangel_spectral: 2, great_cat_armand: 1, colorless_ward: 2, white_cloak: 2, halo: 2, swords_to_plowshares_spectral: 4, disenchant_spectral: 2,
    plains: 24 } },
  HIGH_PRIEST: { name: 'Judgment Day', color: 'WU', strategy: 'midrange', profileId: 'DELENIA', cards: {
    ghost_rider: 4, catoni_walrus: 3, ice_maiden: 3, telmarian_acolyte: 2, pegasus_rider: 3, archangel_spectral: 3, shiva_the_destroyer: 1,
    mystic_spirit: 2, swords_to_plowshares_spectral: 4, gybes_spell_freeze: 4, earthshake: 2, convert_creature: 3, disenchant_spectral: 1, plains: 15,
    island: 10 } },
  // Island
  REEF_DANCER: { name: 'Dolphin Tide', color: 'U', strategy: 'aggro', profileId: 'XYLOS', cards: {
    white_dolphin: 4, dolphin_king: 3, tadpole: 4, ravenous_shark: 4, refraction_beast: 3, blue_whale: 3, kraken: 1, rapid_flight: 3,
    phantasmal_terrain_spectral: 3, spell_blast: 2, psionic_surge: 4, mass_unsummon: 2, island: 24 } },
  TIDAL_SORCERER: { name: 'Frozen Shore', color: 'UW', strategy: 'control', profileId: 'XYLOS', cards: {
    ice_maiden: 4, catoni_walrus: 4, mystic_spirit: 3, psychic_leech: 3, ravenous_shark: 4, ghost_rider: 4, pegasus_rider: 2, convert_creature: 3,
    power_sink: 2, psionic_surge: 3, gybes_spell_freeze: 1, swords_to_plowshares_spectral: 3, island: 13, plains: 11 } },
  XYLOSS_AGENT: { name: 'Borrowed Faces', color: 'UW', strategy: 'midrange', profileId: 'XYLOS', cards: {
    telmarian_ambassador: 4, catoni_walrus: 4, ice_maiden: 3, ghost_rider: 4, ravenous_shark: 4, mimic: 1, convert_creature: 4, pegasus_rider: 3,
    mystic_spirit: 2, psionic_surge: 3, swords_to_plowshares_spectral: 4, island: 12, plains: 12 } },
  THOUGHT_INVOKER: { name: 'Deep Water', color: 'UB', strategy: 'control', profileId: 'XYLOS', cards: {
    fidget: 4, shadow: 2, ravenous_shark: 4, giant_bat: 4, dark_djinn: 3, demon_of_air_darkness: 3, blue_elemental: 1, power_sink: 3, copy_spell: 1,
    illusions_of_grandeur_spectral: 1, gybes_psychic_crush: 4, psionic_surge: 4, mass_unsummon: 1, island: 14, swamp: 11 } },
  // Swamp
  RISEN_ZOMBIE: { name: 'Things from the Bog', color: 'B', strategy: 'midrange', profileId: 'MORTIS', cards: {
    shadow: 4, vampire_bat: 4, slimeballs: 4, floating_skull: 2, giant_bat: 3, medusa: 2, graveyard_vulture: 3, injury: 4, hand_of_anubis: 2,
    nightfall: 2, pteryx: 2, wall_of_death: 2, black_widow: 1, vile_incantation: 2, swamp: 23 } },
  SHADOW_SPECTER: { name: 'Midnight Bargains', color: 'BU', strategy: 'midrange', profileId: 'MORTIS', cards: {
    fidget: 4, vampire_bat: 4, shadow: 3, giant_bat: 3, soul_sucker: 1, demon_of_air_darkness: 3, corrupt_sorcerer: 3, arsonist: 2,
    gybes_psychic_crush: 4, injury: 3, virus: 2, floating_skull: 3, swamp: 14, island: 11 } },
  MORTISS_SHADE: { name: 'Demon Court', color: 'B', strategy: 'midrange', profileId: 'MORTIS', cards: {
    vampire_bat: 4, shadow: 4, slimeballs: 3, giant_bat: 4, graveyard_vulture: 3, lesser_black_demon: 2, groaning_demon: 2, soul_sucker: 2,
    black_widow: 1, medusa: 2, wall_of_death: 2, injury: 3, deathshriek: 2, hand_of_anubis: 1, swamp: 25 } },
  NECROMANCER: { name: 'The Banshee Choir', color: 'BR', strategy: 'midrange', profileId: 'MORTIS', cards: {
    wailing_banshee: 4, mildeworm: 4, moaning_banshee: 3, three_headed_cyclops: 2, indigo_elemental: 2, mana_beetle: 4, swamp_hydra: 3,
    horned_devil: 2, rous_eel: 3, plasma_balls: 4, injury: 2, greater_demon: 1, madness: 1, swamp: 13, mountain: 12 } },
  // Mountain
  GOBLIN_RAIDER: { name: 'Orc Raiders', color: 'R', strategy: 'aggro', profileId: 'KARAG', cards: {
    goblin_foresters: 4, novice_swordsman: 4, bog_orcs: 4, dead_orc_swordsman: 4, gahchgah_one_eye: 2, dragon_pup: 4, mana_beetle: 4, killer_bee: 3,
    apprentice_swordsman: 4, fireblast_spectral: 2, plasma_balls: 1, air_turbulence: 1, mountain: 23 } },
  MOUNTAIN_OGRE: { name: 'Rolling Stones', color: 'RG', strategy: 'midrange', profileId: 'KARAG', cards: {
    army_ants_spectral: 4, brown_fungus: 4, fiery_shrub: 4, treeline_wanderer: 4, mossy_rolling_stone: 3, thorgar_the_huge: 2, orange_elemental: 2,
    frinn_jee_archer: 3, pax_oliphant: 2, moorish_general: 1, fireblast_spectral: 2, plasma_balls: 2, rampage: 2, mountain: 14, forest: 11 } },
  FIRE_GIANT: { name: 'Dragonfire', color: 'R', strategy: 'midrange', profileId: 'KARAG', cards: {
    dragon_pup: 4, dusk_gargoyle: 4, acid_dragon: 4, flying_sorceress: 4, lesser_red_demon: 1, master_swordsman: 4, thorgar_the_huge: 4,
    swordsman_lord: 1, red_elemental: 1, koskite_wyvern: 1, fireblast_spectral: 2, plasma_balls: 2, flame_strike: 2, grenade: 1, mountain: 25 } },
  WAR_MAGE: { name: 'Storm of Embers', color: 'R', strategy: 'burn', profileId: 'KARAG', cards: {
    novice_swordsman: 4, dragon_pup: 4, dead_orc_swordsman: 4, apprentice_swordsman: 4, master_swordsman: 4, swordsman_lord: 2, fireblast_spectral: 2,
    plasma_balls: 2, flame_strike: 2, grenade: 1, orcish_flamethrower: 1, goblin_foresters: 4, gahchgah_one_eye: 1, mountain: 25 } },
  // Forest
  FOREST_SPIDER: { name: 'Fangs in the Leaves', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', cards: {
    lemming: 4, snapping_turtle: 3, spider_monkey: 4, frinn_jee_archer: 4, old_man_willow: 3, caterpillar: 3, tree_herder: 3, immense_spider: 3,
    king_of_the_jungle: 1, craw_chameleon: 4, tempest: 2, hanging_vines: 2, forest: 24 } },
  ELDER_DRUID: { name: 'Druid Circle', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', cards: {
    earth_priest: 4, leigh_druid: 4, frinn_jee_archer: 4, archdruid: 3, malec_hi_shortbowman: 3, elvish_aura: 1, ronnam_longbowman: 2,
    heavy_crossbowman: 2, king_of_the_jungle: 2, mother_nature: 1, tree_herder: 3, craw_chameleon: 4, fizzle: 1, spider_monkey: 2, forest: 24 } },
  ANCIENT_WURM: { name: 'Old Growth', color: 'GW', strategy: 'midrange', profileId: 'SYLVARA', cards: {
    lemming: 4, golden_fleece: 3, elvish_ranger_spectral: 3, craw_chameleon: 3, pax_oliphant: 4, yellow_elemental: 3, immense_spider: 2,
    eosian_stag: 2, swarm: 3, atlas: 1, natural_defenses: 2, swords_to_plowshares_spectral: 3, resurrection_spectral: 2, forest: 14, plains: 11 } },
  SUMMONER: { name: 'Queen of Lizards', color: 'GR', strategy: 'midrange', profileId: 'SYLVARA', cards: {
    lemming: 4, army_ants_spectral: 4, fiery_shrub: 4, frinn_jee_archer: 3, treeline_wanderer: 3, mati_the_lizard_queen: 2, king_of_the_jungle: 3,
    orange_elemental: 2, pax_oliphant: 3, green_elemental: 2, fireblast_spectral: 2, plasma_balls: 2, waterlog: 1, forest: 14, mountain: 11 } },
  // In dungeons. The five of two colors are the Chaotic ones
  MACHINES: { name: 'Machines', color: '', strategy: 'midrange', profileId: 'GENERIC', cards: {
    jaccartel: 4, felice_of_many_colors: 4, segalasaurus: 4, ethereal_shifter: 3, lifegiver: 4, kaleidescope_beast: 2, faded_mox: 4,
    symbol_of_pain: 4, paxins_sword: 2, fireblast_spectral: 2, plasma_balls: 2, mountain: 17, plains: 2, island: 2, swamp: 2, forest: 2 } },
  CHAOS_BG: { name: 'Creeping Rot', color: 'BG', strategy: 'midrange', profileId: 'MORTIS', cards: {
    night_walker: 4, shadow: 4, spider_monkey: 3, python_spectral: 2, spitting_cobra: 4, voodoo_doll_spectral: 2, screeching_meemies: 2,
    acid_rain_spectral: 1, punishment: 3, craw_chameleon: 4, giant_bat: 3, injury: 3, swamp: 13, forest: 12 } },
  CHAOS_GU: { name: 'Shifting Tides', color: 'GU', strategy: 'midrange', profileId: 'SYLVARA', cards: {
    gremlin: 4, lemming: 4, spider_monkey: 4, craw_chameleon: 3, changeling: 2, shift: 1, frinn_jee_archer: 4, ravenous_shark: 4, psionic_surge: 4,
    power_sink: 2, frenzy: 1, pax_oliphant: 2, coral_reef_spectral: 1, forest: 13, island: 11 } },
  CHAOS_UR: { name: 'Loose Lightning', color: 'UR', strategy: 'midrange', profileId: 'XYLOS', cards: {
    dragon_pup: 4, novice_swordsman: 4, acid_dragon: 4, distracting_imp: 4, entropys_little_helper: 3, ravenous_shark: 4, apprentice_swordsman: 4,
    chain_reaction: 1, fireblast_spectral: 2, plasma_balls: 2, psionic_surge: 3, flame_strike: 1, mountain: 14, island: 10 } },
  CHAOS_RW: { name: 'Broken Shields', color: 'RW', strategy: 'midrange', profileId: 'KARAG', cards: {
    greisen_ibex: 4, novice_swordsman: 4, apprentice_swordsman: 4, bricklayer: 4, ghost_rider: 4, ion_storm: 1, pegasus_rider: 4, blood_purist: 4,
    flame_strike: 2, fireblast_spectral: 1, swords_to_plowshares_spectral: 3, mountain: 13, plains: 12 } },
  CHAOS_WB: { name: 'Pale Riders', color: 'WB', strategy: 'midrange', profileId: 'DELENIA', cards: {
    werewolf: 4, ghost_rider: 4, shadow: 4, efficiency: 3, grim_reaper: 2, vampire_bat: 3, pegasus_rider: 3, giant_bat: 2,
    swords_to_plowshares_spectral: 4, injury: 3, vicarious_entity: 1, afterlife_spectral: 2, plains: 13, swamp: 12 } },
  // The mages, with 40 cards like in Classic, and Arzakon
  BOSS_WHITE: { name: 'Aegis of Dawn', color: 'W', strategy: 'aggro-control', profileId: 'DELENIA', cards: {
    great_cat_armand: 1, telmarian_ambassador: 4, ghost_rider: 4, telmarian_acolyte: 3, northern_ranger: 3, pegasus_rider: 2, fallen_angel_spectral: 1,
    archangel_spectral: 1, swords_to_plowshares_spectral: 2, disenchant_spectral: 2, pure_stone: 1, plains: 16 } },
  BOSS_BLUE: { name: 'Mind of the Maelstrom', color: 'U', strategy: 'control', profileId: 'XYLOS', cards: {
    white_dolphin: 3, dolphin_king: 3, refraction_beast: 3, ravenous_shark: 4, blue_elemental: 1, the_north_wind: 1, power_sink: 2, psionic_surge: 4,
    mass_unsummon: 1, mnemosyne: 1, thought_stone: 1, island: 16 } },
  BOSS_BLACK: { name: 'Grasp of Midnight', color: 'B', strategy: 'discard-removal', profileId: 'MORTIS', cards: {
    shadow: 2, vampire_bat: 1, giant_bat: 1, floating_skull: 3, slimeballs: 3, wall_of_death: 2, medusa: 2, graveyard_vulture: 2, groaning_demon: 1,
    soul_sucker: 2, pteryx: 1, injury: 3, deathshriek: 1, death_stone: 1, swamp: 15 } },
  BOSS_RED: { name: 'Inferno Sovereign', color: 'R', strategy: 'burn-aggro', profileId: 'KARAG', cards: {
    novice_swordsman: 4, dragon_pup: 4, bog_orcs: 4, goblin_foresters: 2, dead_orc_swordsman: 2, apprentice_swordsman: 3, master_swordsman: 1,
    fireblast_spectral: 1, plasma_balls: 1, flame_strike: 2, earth_stone: 1, mountain: 15 } },
  BOSS_GREEN: { name: 'Heart of the Wilds', color: 'G', strategy: 'ramp-stomp', profileId: 'SYLVARA', cards: {
    earth_priest: 2, lemming: 4, snapping_turtle: 3, spider_monkey: 3, frinn_jee_archer: 3, tree_herder: 2, craw_chameleon: 3, king_of_the_jungle: 1,
    green_elemental: 1, immense_spider: 1, tempest: 1, life_stone: 1, forest: 15 } },
  FIVE_COLOR_BOMB: { name: 'Chaos Unbound', color: 'WUBRG', strategy: 'bomb', profileId: 'ARZAKON', cards: {
    spectral_chaos: 1, shylocks_mazer: 3, scroll_of_parchment: 4, promontory: 2, mesa: 2, fen: 2, bog: 2, coral_reef_spectral: 2,
    archangel_spectral: 1, life_leech: 2, greisen_ibex: 3, werewolf: 4, ghost_rider: 3, wailing_banshee: 2, fidget: 3,
    swords_to_plowshares_spectral: 2, gybes_psychic_crush: 2, flame_strike: 3, great_bearded_hulker: 1, copy_chaos: 1, plains: 3, island: 3, swamp: 4,
    mountain: 3, forest: 2 } },
};

/** Who has no deck of their own there plays the one of somebody else: the older Classic decks of a color. */
const LENT = {
  WHITE_WEENIE: 'PEGASUS_CAVALRY', BLUE_CONTROL: 'REEF_DANCER', BLUE_TEMPO: 'TIDAL_SORCERER', BLACK_REANIMATOR: 'MORTISS_SHADE', BLACK_CONTROL: 'RISEN_ZOMBIE',
  RED_BURN: 'WAR_MAGE', RED_AGGRO: 'GOBLIN_RAIDER', GREEN_STOMPY: 'FOREST_SPIDER', ARTIFACT_CONTROL: 'MACHINES',
};

// Whoever else roams the land plays the deck of one of the first three of their color there, the weak a weak one.
const STEPS = {
  W: ['PEGASUS_CAVALRY', 'KNIGHT_OF_THE_KEEP', 'HOLY_CRUSADER'], U: ['REEF_DANCER', 'TIDAL_SORCERER', 'XYLOSS_AGENT'],
  B: ['RISEN_ZOMBIE', 'SHADOW_SPECTER', 'MORTISS_SHADE'], R: ['GOBLIN_RAIDER', 'MOUNTAIN_OGRE', 'FIRE_GIANT'],
  G: ['FOREST_SPIDER', 'ELDER_DRUID', 'ANCIENT_WURM'],
};
for (const { archKey, color, level } of ROSTER) if (!DECKS[archKey]) LENT[archKey] = STEPS[color][Math.ceil(level / 3) - 1];

/** As ARCHETYPES has them. set: only journeys with these cards have them. */
export const DECKS_SPECTRAL_CHAOS = Object.fromEntries(Object.entries(DECKS).map(([key, { cards, ...deck }]) => [`SC_${key}`, {
  ...deck, set: 'SPECTRAL_CHAOS', deck: Object.entries(cards).flatMap(([id, copies]) => Array(copies).fill(id)),
}]));

/** The deck somebody plays in a journey with these cards, from the one they have in Classic. */
export const deckIn = (cards, key) => (cards === 'SPECTRAL_CHAOS' && !key.startsWith('SC_') ? `SC_${LENT[key] ?? key}` : key);

/** What every third guard of a dungeon plays there. */
export const CHAOTIC = Object.keys(DECKS_SPECTRAL_CHAOS).filter(key => key.startsWith('SC_CHAOS_'));
