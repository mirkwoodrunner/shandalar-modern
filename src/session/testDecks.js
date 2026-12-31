// src/session/testDecks.js
// Sets of cards for the owner to try by hand, offered in the sandbox. Whoever changes how cards work writes one here,
// and takes it out again once the cards have been checked.
//
// Each has: id, name, `check` (what to look for, one line each), `deck` and `opponent` (deck ids), `hand` (what the
// player starts with), and `foeHand` if the opponent gets cards too. Moxes are in the hands so that nobody waits for land.
// The opponent is the goblins, who have no counterspells and nothing that removes a creature or an enchantment.

export const TEST_DECKS = [
  {
    id: 'tempest-spells', name: 'Tempest: spells and Auras', deck: 'WHITE_WEENIE', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_pearl', 'mox_pearl', 'mox_sapphire', 'mox_sapphire', 'mox_sapphire', 'mox_jet', 'savannah_lions', 'angelic_blessing', 'leap', 'dismiss', 'pacifism', 'robe_of_mirrors', 'cursed_flesh', 'time_warp'],
    check: [
      'Angelic Blessing: +3/+3 and flying. Leap: flying, and you draw a card.',
      'Pacifism keeps a Goblin from attacking and blocking.',
      'Dismiss counters a spell, and then you draw a card.',
      'Time Warp aims at a player. That player takes the next turn.',
    ],
  },
  {
    id: 'tempest-abilities', name: 'Tempest: creatures with abilities', deck: 'WHITE_WEENIE', opponent: 'GOBLIN_RAIDER',
    hand: ['ancient_tomb', 'mox_pearl', 'mox_pearl', 'mox_sapphire', 'mox_sapphire', 'mox_ruby', 'mox_ruby', 'master_decoy', 'soul_warden', 'orim_samite_healer', 'giant_crab', 'craven_giant', 'flowstone_hellion', 'puppet_strings'],
    check: [
      'Ancient Tomb gives two mana and deals 2 damage to you. Paying automatically uses it last.',
      'Soul Warden: 1 life for each other creature that enters, on both sides.',
      'Giant Crab gains shroud. Craven Giant is never offered as a blocker.',
      'Flowstone Hellion: {0} for +1/-1, as often as you like. The third time kills it.',
    ],
  },
  {
    id: 'tempest-dragon', name: 'Tempest: a price to attack', deck: 'WHITE_WEENIE', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_pearl', 'mox_pearl', 'mox_pearl', 'mox_emerald', 'mox_emerald', 'plains', 'plains', 'exalted_dragon', 'lowland_basilisk', 'rootwalla', 'overgrowth', 'scalding_tongs'],
    check: [
      'Exalted Dragon takes one of your lands each time it attacks, a tapped one first.',
      'Lowland Basilisk destroys whatever it has dealt damage to, at end of combat.',
      'Scalding Tongs deals 1 damage in your upkeep while you have three cards or fewer.',
    ],
  },
  {
    id: 'tempest-costs', name: 'Tempest: costs, searches and several targets', deck: 'GREEN_STOMPY', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_emerald', 'mox_emerald', 'mox_ruby', 'mox_ruby', 'mox_jet', 'mox_jet', 'mox_sapphire', 'mox_sapphire', 'forest', 'forest', 'grizzly_bears', 'harrow', 'rampant_growth', 'fling', 'sonic_burst', 'tidal_surge', 'reckless_spite', 'reanimate', 'sift'],
    check: [
      'Harrow asks for a land to sacrifice and then finds two basic lands. The one from Rampant Growth enters tapped.',
      'Fling asks for a creature to sacrifice, and deals damage equal to its power. Sonic Burst discards at random.',
      'Tidal Surge taps up to three creatures without flying. Reckless Spite needs exactly two that are not black.',
      'Reanimate takes a creature from either graveyard. You lose life equal to its mana value.',
    ],
  },
  {
    id: 'tempest-sweeps', name: 'Tempest: spells for the whole table', deck: 'WHITE_WEENIE', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_pearl', 'mox_pearl', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_sapphire', 'mox_sapphire', 'mox_jet', 'mox_ruby', 'savannah_lions', 'savannah_lions', 'overrun', 'evacuation', 'winds_of_rath', 'nausea', 'diabolic_edict', 'coercion', 'mana_leak'],
    check: [
      'Overrun: +3/+3 and trample for your creatures only.',
      'Winds of Rath spares creatures that are enchanted. Evacuation returns every creature.',
      'Diabolic Edict: the opponent chooses. Coercion: you see their hand and choose.',
      'Mana Leak counters unless they pay {3}.',
    ],
  },
  {
    id: 'tempest-ai-spells', name: 'Tempest: the opponent has the spells', deck: 'GREEN_STOMPY', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_emerald', 'mox_emerald', 'mox_emerald', 'grizzly_bears', 'craw_wurm', 'giant_growth'],
    foeHand: ['mox_jet', 'mox_jet', 'mox_jet', 'mox_sapphire', 'mox_sapphire', 'mox_ruby', 'mox_ruby', 'diabolic_edict', 'coercion', 'reanimate', 'time_ebb', 'fling', 'aftershock', 'evacuation'],
    check: [
      'Edict and Time Ebb are for creatures that matter. Reanimate comes once a good one is in a graveyard.',
      'Fling is kept for the last points of damage, or a creature that is lost anyway.',
    ],
  },
  {
    id: 'tempest-ai', name: 'Tempest: the opponent has them', deck: 'GREEN_STOMPY', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_emerald', 'mox_emerald', 'mox_emerald', 'grizzly_bears', 'craw_wurm', 'giant_growth'],
    foeHand: ['mox_pearl', 'mox_pearl', 'mox_sapphire', 'mox_sapphire', 'mox_sapphire', 'mox_jet', 'mox_jet', 'pacifism', 'master_decoy', 'ertai_wizard_adept', 'giant_crab', 'fevered_convulsions', 'cat_burglar'],
    check: [
      'Pacifism goes on your best creature.',
      'Master Decoy taps a creature of yours. Ertai counters your spells.',
      'Fevered Convulsions shrinks your creatures. Cat Burglar makes you discard, and you pick the card.',
    ],
  },
  {
    id: 'tempest-sacrifice', name: 'Tempest: sacrifices as a cost', deck: 'GREEN_STOMPY', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_ruby', 'mox_ruby', 'mox_jet', 'mox_jet', 'mox_emerald', 'mox_emerald', 'forest', 'forest', 'grizzly_bears', 'grizzly_bears', 'goblin_bombardment', 'altar_of_dementia', 'mogg_raider', 'stronghold_assassin', 'tooth_and_claw', 'elven_palisade', 'wasteland'],
    check: [
      'Goblin Bombardment and Altar of Dementia ask which creature to sacrifice. The Altar mills cards equal to its power.',
      'Tooth and Claw asks for two creatures, one after the other, and gives you a 3/1 Beast named Carnivore.',
      'Mogg Raider may sacrifice itself. Stronghold Assassin destroys nonblack creatures only.',
      'Elven Palisade asks for a Forest when the opponent attacks.',
    ],
  },
  {
    id: 'tempest-discards', name: 'Tempest: discards as a cost, and returning to your hand', deck: 'BLUE_CONTROL', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_sapphire', 'mox_sapphire', 'mox_pearl', 'mox_pearl', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'mountain', 'mountain', 'seismic_assault', 'pegasus_refuge', 'patchwork_gnomes', 'merfolk_looter', 'canyon_drake', 'conviction', 'null_brooch', 'hill_giant'],
    check: [
      'Seismic Assault offers only the lands in your hand. Pegasus Refuge and Patchwork Gnomes offer every card.',
      'Canyon Drake discards at random, so it asks for nothing.',
      'Conviction returns to your hand for {W}. Merfolk Looter draws first and then asks what to discard.',
      'Null Brooch discards your whole hand and counters a noncreature spell.',
    ],
  },
  {
    id: 'tempest-ai-abilities', name: 'Tempest: the opponent uses abilities with a cost', deck: 'WHITE_WEENIE', opponent: 'BLACK_REANIMATOR',
    hand: ['mox_pearl', 'mox_pearl', 'mox_pearl', 'savannah_lions', 'serra_angel', 'swords_to_plowshares', 'swords_to_plowshares', 'disenchant'],
    foeHand: ['mox_ruby', 'mox_ruby', 'mox_jet', 'mox_jet', 'mox_jet', 'mox_pearl', 'mox_pearl', 'raging_goblin', 'raging_goblin', 'goblin_bombardment', 'stronghold_assassin', 'selenia_dark_angel', 'wasteland'],
    check: [
      'Cast Swords to Plowshares on Selenia: the opponent pays 2 life and returns her to their hand.',
      'Stronghold Assassin gives up a weak creature to destroy a better one of yours.',
      'Goblin Bombardment uses creatures that would die anyway, or finishes you off.',
    ],
  },
];
