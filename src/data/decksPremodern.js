// src/data/decksPremodern.js
// Decks for single duels with the cards of Premodern. They are the drafts of docs/TEMPEST_PLAN.md, section 5, that the cards
// built so far are enough for. The comments name the enemies that they are meant for. No journey uses them yet.

const DECKS = {
  // Knight of the Keep
  KNIGHT_OF_THE_KEEP: { name: 'Guard of En-Vec', color: 'W', strategy: 'aggro', profileId: 'DELENIA', cards: {
    youthful_knight: 4, charging_paladin: 3, paladin_en_vec: 3, white_knight: 3, standing_troops: 4, staunch_defenders: 2, master_decoy: 3,
    clergy_en_vec: 2, heros_resolve: 2, pacifism: 3, crusade: 2, swords_to_plowshares: 3, disenchant: 2, plains: 24 } },
  // Holy Crusader
  HOLY_CRUSADER: { name: 'The Soltari', color: 'W', strategy: 'aggro', profileId: 'DELENIA', cards: {
    soltari_foot_soldier: 4, soltari_trooper: 4, soltari_monk: 3, soltari_priest: 3, soltari_crusader: 3, soltari_lancer: 3, soltari_champion: 2,
    soltari_visionary: 2, soltari_emissary: 2, crusade: 2, pacifism: 3, swords_to_plowshares: 3, disenchant: 2, plains: 24 } },
  // Xylos's Agent
  XYLOSS_AGENT: { name: 'The Thalakos', color: 'U', strategy: 'control', profileId: 'XYLOS', cards: {
    thalakos_sentry: 4, thalakos_scout: 3, thalakos_seer: 3, thalakos_mistfolk: 3, thalakos_drifters: 3, thalakos_dreamsower: 2, wind_dancer: 3,
    curiosity: 2, shadow_rift: 3, unsummon: 3, counterspell: 3, control_magic: 2, mana_leak: 2, island: 24 } },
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
  // Ancient Wurm
  ANCIENT_WURM: { name: 'Old Wurms', color: 'G', strategy: 'midrange', profileId: 'SYLVARA', cards: {
    spined_wurm: 4, rootbreaker_wurm: 3, craw_wurm: 2, dirtcowl_wurm: 2, rootwalla: 4, plated_rootwalla: 3, trained_armodon: 3, skyshroud_elf: 3,
    wall_of_blossoms: 2, verdant_force: 1, rampant_growth: 4, overgrowth: 2, giant_growth: 3, forest: 24 } },
  // High Priest
  HIGH_PRIEST: { name: 'Order of the Kor', color: 'W', strategy: 'aggro', profileId: 'DELENIA', cards: {
    nomads_en_kor: 3, warrior_en_kor: 3, spirit_en_kor: 3, lancers_en_kor: 3, shaman_en_kor: 2, master_decoy: 3, soul_warden: 3,
    staunch_defenders: 2, warrior_angel: 3, orim_samite_healer: 1, pacifism: 3, swords_to_plowshares: 3, winds_of_rath: 2, disenchant: 2, plains: 24 } },
  // any guard
  SLIVERS_WU: { name: 'Shimmering Hive', color: 'WU', strategy: 'aggro', profileId: 'DELENIA', cards: {
    armor_sliver: 4, talon_sliver: 4, mnemonic_sliver: 4, winged_sliver: 4, crystalline_sliver: 4, metallic_sliver: 4, pacifism: 3,
    swords_to_plowshares: 3, counterspell: 3, unsummon: 3, thalakos_lowlands: 4, plains: 10, island: 10 } },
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
