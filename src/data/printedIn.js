// src/data/printedIn.js
// The cards of the game that were first printed in Arabian Nights (City in a Bottle) and in Antiquities (Golgothian
// Sylex), by id. Reprints from Alpha, like the basic lands, don't count.

const cards = list => new Set(list.trim().split(/\s+/));

export const PRINTED_IN = {
  arabianNights: cards(`
    abu_jasfar aladdin aladdinss_lamp aladdinss_ring ali_baba ali_from_cairo army_of_allah bazaar_of_baghdad bird_maiden
    bottle_of_suleiman brass_man camel city_in_a_bottle city_of_brass cuombajj_witches cyclone dancing_scimitar dandan
    desert desert_nomads desert_twister diamond_valley drop_of_honey ebony_horse el_hajjaj elephant_graveyard erg_raiders
    erhnam_djinn eye_for_an_eye fishliver_oil flying_carpet flying_men ghazban_ogre giant_tortoise guardian_beast
    hasran_ogress hurr_jackal ifh_biff_efreet island_fish_jasconius island_of_wak_wak jandorss_ring jandorss_saddlebags
    jeweled_bird jihad junun_efreet juzam_djinn khabal_ghoul king_suleiman kird_ape library_of_alexandria
    magnetic_mountain merchant_ship metamorphosis mijae_djinn moorish_cavalry nafs_asp oasis old_man_of_the_sea oubliette
    piety pyramids repentant_blacksmith ring_of_maruf rukh_egg sandals_of_abdallah sandstorm serendib_djinn
    serendib_efreet shahrazad sindbad singing_tree sorceress_queen stone_throwing_devils unstable_mutation war_elephant
    wyluli_wolf ydwen_efreet`),
  antiquities: cards(`
    amulet_of_kroog argivian_archaeologist argivian_blacksmith argothian_pixies argothian_treefolk armageddon_clock
    artifact_blast artifact_possession artifact_ward ashnods_altar ashnodss_battle_gear ashnodss_transmogrant atog
    battering_ram bronze_tablet candelabra_of_tawnos circle_of_protection_artifacts citanul_druid clay_statue
    clockwork_avian colossus_of_sardia coral_helm crumble cursed_rack damping_field detonate drafnass_restoration
    dragon_engine dwarven_weaponsmith energy_flux feldonss_cane gaeass_avenger gate_to_phyrexia goblin_artisans
    golgothian_sylex grapeshot_catapult haunting_wind hurkyls_recall ivory_tower jalum_tome martyrs_of_korlis mightstone
    millstone mishrass_factory mishrass_war_machine mishrass_workshop obelisk_of_undoing onulet orcish_mechanics
    ornithopter phyrexian_gremlins power_artifact powerleech priest_of_yawgmoth primal_clay rakalite reconstruction
    reverse_polarity rocket_launcher sage_of_lat_nam shapeshifter shatterstorm staff_of_zegon strip_mine su_chi
    tablet_of_epityr tawnos_coffin tawnosss_wand tawnosss_weaponry tetravus the_rack titaniass_song transmute_artifact
    triskelion urzass_avenger urzass_chalice urzass_mine urzass_miter urzass_power_plant urzass_tower wall_of_spears
    weakstone xenic_poltergeist yawgmoth_demon yotian_soldier`),
};
