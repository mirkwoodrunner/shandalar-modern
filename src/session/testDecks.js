// src/session/testDecks.js
// Sets of cards for the owner to try by hand, offered in the sandbox. Whoever changes how cards work writes one here,
// and takes it out again once the cards have been checked.
//
// Each has: id, name, `check` (what to look for, one line each), `deck` and `opponent` (deck ids), `hand` (what the
// player starts with), and `foeHand` if the opponent gets cards too. Moxes are in the hands so that nobody waits for land.
// The opponent is the goblins, who have no counterspells and nothing that removes a creature or an enchantment.

export const TEST_DECKS = [
  {
    id: 'force-of-nature', name: 'Force of Nature comes into play', deck: 'GREEN_STOMPY', opponent: 'GOBLIN_RAIDER',
    hand: ['black_lotus', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'forest', 'force_of_nature', 'altar_of_dementia', 'giant_growth'],
    check: [
      'Force of Nature rises out of its card and slams its fists on the table, as Serra Angel and Shivan Dragon do in their own way.',
      'Altar of Dementia: the cards fly from the library to the graveyard, one after the other.',
      'Giant Growth: the creature under the arrow rises, gets a bright outline, and its name stands above the buttons.',
    ],
  },
  {
    id: 'graveyards', name: 'Two graveyards, and the opponent\'s hand', deck: 'BLACK_REANIMATOR', opponent: 'GOBLIN_RAIDER',
    hand: ['black_lotus', 'mox_jet', 'mox_jet', 'mox_jet', 'mox_ruby', 'mox_ruby', 'mox_emerald', 'mox_emerald', 'grizzly_bears', 'fling', 'coercion', 'reanimate', 'reanimate'],
    foeHand: ['mox_ruby', 'mox_ruby', 'ball_lightning', 'hill_giant', 'hill_giant', 'iron_star'],
    check: [
      'Coercion shows the cards in your opponent\'s hand.',
      'Reanimate: a button goes over to the other graveyard. Cards that you can\'t target are there too, but darker.',
      'Iron Star: your opponent pays {1} for 1 life when they can spare it.',
      'Settings: with auto-pass off, the duel stops in every step. "Pass until my turn" ends that for the turn.',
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
    foeHand: ['mishrass_factory', 'mishrass_factory', 'caldera_lake', 'scabland'],
    hand: ['mox_ruby', 'mox_ruby', 'mox_jet', 'mox_jet', 'mox_emerald', 'mox_emerald', 'forest', 'forest', 'grizzly_bears', 'grizzly_bears', 'goblin_bombardment', 'altar_of_dementia', 'mogg_raider', 'stronghold_assassin', 'tooth_and_claw', 'elven_palisade', 'wasteland'],
    check: [
      'Goblin Bombardment and Altar of Dementia ask which creature to sacrifice. The Altar mills cards equal to its power.',
      'Tooth and Claw asks for two creatures, one after the other, and gives you a 3/1 Beast named Carnivore.',
      'Mogg Raider may sacrifice itself. Stronghold Assassin destroys nonblack creatures only.',
      'Elven Palisade asks for a Forest when the opponent attacks.',
      'The opponent has nonbasic lands for Wasteland to destroy.',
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
    hand: ['mox_pearl', 'mox_pearl', 'mox_pearl', 'mishrass_factory', 'savannah_lions', 'serra_angel', 'swords_to_plowshares', 'swords_to_plowshares', 'disenchant'],
    foeHand: ['mox_ruby', 'mox_ruby', 'mox_jet', 'mox_jet', 'mox_jet', 'mox_pearl', 'mox_pearl', 'raging_goblin', 'raging_goblin', 'goblin_bombardment', 'stronghold_assassin', 'selenia_dark_angel', 'wasteland'],
    check: [
      'Cast Swords to Plowshares on Selenia: the opponent pays 2 life and returns her to their hand.',
      'Stronghold Assassin gives up a weak creature to destroy a better one of yours.',
      'Goblin Bombardment uses creatures that would die anyway, or finishes you off.',
      "Play Mishra's Factory to give the opponent a target for Wasteland.",
    ],
  },
  {
    id: 'tempest-triggers', name: 'Tempest: triggers', deck: 'WHITE_WEENIE', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_jet', 'mox_jet', 'mox_jet', 'mox_pearl', 'mox_pearl', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_sapphire', 'grizzly_bears', 'mox_emerald', 'gravedigger', 'cloudchaser_eagle', 'onslaught', 'curiosity', 'field_of_souls', 'mogg_maniac', 'renegade_warlord', 'goblin_bombardment'],
    check: [
      'Gravedigger asks which creature card of your graveyard to return, and takes no for an answer.',
      'Cloudchaser Eagle has to destroy an enchantment, even one of yours if there is no other.',
      'Onslaught asks which creature to tap each time you cast a creature.',
      'Curiosity asks whether to draw when its creature deals damage to the opponent. Renegade Warlord helps the other attackers.',
      'Field of Souls makes a 1/1 Spirit with flying when a creature dies, but not when a token dies.',
    ],
  },
  {
    id: 'tempest-static', name: 'Tempest: cheaper spells, Hatred and Culling the Weak', deck: 'BLACK_REANIMATOR', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_jet', 'mox_jet', 'mox_jet', 'mox_jet', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_sapphire', 'mox_pearl', 'jet_medallion', 'chill', 'primal_rage', 'hannas_custody', 'grizzly_bears', 'craw_wurm', 'hatred', 'culling_the_weak', 'verdant_force'],
    check: [
      'Jet Medallion makes your black spells cost {1} less. Chill makes red spells cost {2} more.',
      'Hatred asks how much life to pay, and leaves you at least 1. The creature gets +X/+0.',
      'Culling the Weak asks for a creature and adds {B}{B}{B}{B}.',
      "Hanna's Custody: nothing can target an artifact. Primal Rage gives your creatures trample.",
      'Verdant Force makes a Saproling in every upkeep.',
    ],
  },
  {
    id: 'tempest-ai-triggers', name: 'Tempest: the opponent has triggers', deck: 'WHITE_WEENIE', opponent: 'BLACK_REANIMATOR',
    hand: ['mox_pearl', 'mox_pearl', 'mox_pearl', 'savannah_lions', 'serra_angel', 'crusade', 'swords_to_plowshares'],
    foeHand: ['mox_jet', 'mox_jet', 'mox_jet', 'mox_jet', 'mox_pearl', 'mox_pearl', 'mox_ruby', 'raging_goblin', 'gravedigger', 'cloudchaser_eagle', 'megrim', 'bottomless_pit', 'spellshock', 'hatred', 'jackal_pup'],
    check: [
      'Cloudchaser Eagle destroys Crusade if it is out.',
      'Bottomless Pit makes each player discard at random in their upkeep. With Megrim you also lose 2 life for each card.',
      'Hatred comes once a creature is unblocked, with exactly as much life as wins.',
      'Spellshock comes only while the opponent has more life than you.',
    ],
  },
  {
    id: 'tempest-shadow', name: 'Tempest: shadow', deck: 'WHITE_WEENIE', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_pearl', 'mox_pearl', 'mox_jet', 'mox_jet', 'mox_jet', 'mox_sapphire', 'mox_sapphire', 'soltari_monk', 'soltari_guerrillas', 'dauthi_horror', 'dauthi_embrace', 'dauthi_cutthroat', 'thalakos_dreamsower', 'dauthi_mindripper', 'mox_ruby'],
    foeHand: ['mox_ruby', 'raging_goblin', 'hill_giant'],
    check: [
      'A creature with shadow can only be blocked by creatures with shadow, and can only block those.',
      "Dauthi Embrace gives a creature shadow. Use it on one of the opponent's too: it can't block your others then.",
      'Soltari Guerrillas, unblocked: {0}, and it deals its damage to a creature instead of the player.',
      'Dauthi Mindripper, unblocked: sacrifice it, and the opponent discards three cards.',
      'Thalakos Dreamsower, once it has dealt damage: tap a creature. It stays tapped for as long as Dreamsower does.',
    ],
  },
  {
    id: 'tempest-slivers', name: 'Tempest: Slivers', deck: 'WHITE_WEENIE', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_pearl', 'mox_pearl', 'mox_sapphire', 'mox_sapphire', 'mox_emerald', 'mox_jet', 'mox_ruby', 'metallic_sliver', 'muscle_sliver', 'winged_sliver', 'talon_sliver', 'clot_sliver', 'barbed_sliver', 'mnemonic_sliver', 'crystalline_sliver'],
    check: [
      "Each Sliver gives its ability to all Slivers, the opponent's too.",
      'Look at one of them closely: beside the card it says which Sliver gives what.',
      'Clot Sliver, Barbed Sliver and Mnemonic Sliver give an ability to activate. Each Sliver offers them all.',
      'With Crystalline Sliver nothing can target a Sliver.',
    ],
  },
  {
    id: 'tempest-spikes', name: 'Tempest: Spikes', deck: 'GREEN_STOMPY', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_ruby', 'spike_feeder', 'spike_weaver', 'spike_soldier', 'spike_rogue', 'spitting_hydra', 'thopter_squadron', 'grizzly_bears'],
    check: [
      '{2} and a +1/+1 counter from a Spike: a counter on any creature. A Spike without counters dies.',
      'Spike Feeder: a counter for 2 life. Spike Weaver: {1} and a counter, and nobody deals combat damage this turn.',
      'Spike Rogue asks which creature gives its counter.',
      'Thopter Squadron turns counters into 1/1 Thopters with flying, and back, only when you could cast a sorcery.',
    ],
  },
  {
    id: 'tempest-en-kor', name: 'Tempest: en-Kor and the two-color lands', deck: 'WHITE_WEENIE', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_pearl', 'mox_pearl', 'mox_pearl', 'thalakos_lowlands', 'vec_townships', 'nomads_en_kor', 'warrior_en_kor', 'lancers_en_kor', 'shaman_en_kor', 'wall_of_swords'],
    check: [
      '{0}: the next 1 damage to the en-Kor goes to another creature of yours. Activate it several times for more.',
      'Thalakos Lowlands makes {C}, or {W} or {U}. After colored mana it stays tapped for your next untap step.',
      'When mana is paid for you, these lands give colorless mana first.',
    ],
  },
  {
    id: 'tempest-ai-shadow', name: 'Tempest: the opponent has shadow', deck: 'WHITE_WEENIE', opponent: 'PM_SHADOW_SPECTER',
    hand: ['mox_pearl', 'mox_pearl', 'mox_pearl', 'soltari_monk', 'serra_angel', 'pacifism', 'wall_of_swords'],
    foeHand: ['mox_jet', 'mox_jet', 'mox_jet', 'mox_jet', 'dauthi_horror', 'dauthi_slayer', 'dauthi_embrace', 'dauthi_trapper', 'dauthi_mindripper'],
    check: [
      'The opponent attacks with creatures that you cannot block, and blocks yours with shadow.',
      'Dauthi Embrace and Dauthi Trapper help a creature past your blockers.',
      'Cast Pacifism on one of their creatures: the opponent no longer enchants or helps it.',
    ],
  },
  {
    id: 'tempest-ai-hive', name: 'Tempest: the opponent has Spikes, Slivers and en-Kor', deck: 'WHITE_WEENIE', opponent: 'PM_SLIVERS_GW',
    hand: ['mox_pearl', 'mox_pearl', 'mox_pearl', 'serra_angel', 'savannah_lions', 'swords_to_plowshares', 'crusade', 'wall_of_swords'],
    foeHand: ['mox_pearl', 'mox_pearl', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'muscle_sliver', 'talon_sliver', 'warrior_en_kor', 'spike_feeder', 'spike_weaver', 'spike_colony'],
    check: [
      'A Spike that is about to die leaves its counters to another creature, or gains life.',
      'An en-Kor passes damage on to a creature that can take it.',
      'Spike Weaver prevents the damage of an attack that would be too much.',
    ],
  },
  {
    id: 'tempest-buyback', name: 'Tempest: Buyback', deck: 'WHITE_WEENIE', opponent: 'GOBLIN_RAIDER',
    hand: ['black_lotus', 'mox_sapphire', 'mox_sapphire', 'mox_jet', 'mox_pearl', 'mox_pearl', 'whispers_of_the_muse', 'lab_rats', 'pegasus_stampede', 'capsize', 'memory_crystal'],
    check: [
      'As you cast one of these spells, you can pay its buyback cost, if you have the mana.',
      'With buyback, the spell returns to your hand as it resolves. Without, it goes to your graveyard.',
      'Pegasus Stampede: the buyback cost is sacrificing a land, and you choose which.',
      'Memory Crystal: buyback costs {2} less.',
    ],
  },
  {
    id: 'tempest-ai-buyback', name: 'Tempest: the opponent has Buyback', deck: 'WHITE_WEENIE', opponent: 'PM_TIDAL_SORCERER',
    hand: ['mox_pearl', 'mox_pearl', 'mox_pearl', 'serra_angel', 'savannah_lions', 'wall_of_swords', 'pearled_unicorn'],
    foeHand: ['mox_sapphire', 'mox_sapphire', 'mox_sapphire', 'mox_sapphire', 'mox_sapphire', 'capsize', 'whispers_of_the_muse', 'memory_crystal'],
    check: [
      'The opponent bounces your permanents with Capsize, and pays its buyback cost when they can.',
      'They cast Whispers of the Muse at the end of your turn.',
    ],
  },
  {
    id: 'tempest-white', name: 'Tempest: white choices', deck: 'WHITE_WEENIE', opponent: 'GOBLIN_RAIDER',
    hand: ['black_lotus', 'black_lotus', 'mox_pearl', 'mox_pearl', 'mox_pearl', 'mox_pearl', 'savannah_lions', 'oracle_en_vec', 'pursuit_of_knowledge', 'knight_of_dawn', 'scapegoat', 'penance', 'cataclysm'],
    foeHand: ['mox_ruby', 'mox_ruby', 'mox_ruby', 'hill_giant', 'monss_goblin_raiders', 'shock'],
    check: [
      'Pursuit of Knowledge: each time you would draw a card, you can put a study counter on it instead. Remove three and sacrifice it to draw seven cards.',
      'Oracle en-Vec: your opponent chooses which creatures attack next turn. The others can\'t attack, and a chosen one that stays at home is destroyed.',
      'Penance: you choose the card that goes on top of your library, and the black or red source.',
      'Scapegoat: sacrifice one creature and return any number of others to your hand.',
      'Cataclysm: each player chooses an artifact, a creature, an enchantment and a land to keep.',
    ],
  },
  {
    id: 'tempest-white-combat', name: 'Tempest: white combat tricks', deck: 'WHITE_WEENIE', opponent: 'GOBLIN_RAIDER',
    hand: ['black_lotus', 'black_lotus', 'mox_pearl', 'mox_pearl', 'mox_pearl', 'mox_pearl', 'mounted_archers', 'wall_of_nets', 'high_ground', 'reconnaissance', 'safeguard', 'kor_chant', 'temper', 'samite_blessing'],
    foeHand: ['mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'hill_giant', 'monss_goblin_raiders', 'monss_goblin_raiders', 'gray_ogre'],
    check: [
      'High Ground and Mounted Archers let a creature block more than one attacker.',
      'Wall of Nets exiles what it blocked at end of combat.',
      'Reconnaissance: an attacker leaves combat and untaps, also once blocks are declared.',
      'Kor Chant: you choose the creature that is dealt the damage instead, then the source.',
      'Temper: each 1 damage that it prevents becomes a +1/+1 counter.',
    ],
  },
  {
    id: 'tempest-ai-white', name: 'Tempest: the opponent has the white cards', deck: 'GREEN_STOMPY', opponent: 'PM_KNIGHT_OF_THE_KEEP',
    hand: ['mox_emerald', 'mox_emerald', 'mox_emerald', 'grizzly_bears', 'craw_wurm', 'hill_giant', 'shock', 'mox_ruby'],
    foeHand: ['mox_pearl', 'mox_pearl', 'mox_pearl', 'mox_pearl', 'mox_pearl', 'safeguard', 'knight_of_dawn', 'oracle_en_vec', 'kor_chant', 'reconnaissance', 'spirit_mirror'],
    check: [
      'Knight of Dawn gains protection from the color of what would destroy it.',
      'Safeguard stops your biggest attacker.',
      'Oracle en-Vec: you choose which of your creatures attack on your next turn.',
      'They take a losing attacker back with Reconnaissance.',
    ],
  },
  {
    id: 'tempest-blue', name: 'Tempest: blue choices', deck: 'BLUE_CONTROL', opponent: 'GOBLIN_RAIDER',
    hand: ['black_lotus', 'black_lotus', 'mox_sapphire', 'mox_sapphire', 'mox_sapphire', 'mox_sapphire', 'intuition', 'dream_cache', 'ransack', 'precognition', 'legerdemain', 'mana_severance', 'rootwater_mystic'],
    foeHand: ['mox_ruby', 'mox_ruby', 'mox_ruby', 'hill_giant', 'monss_goblin_raiders', 'shock'],
    check: [
      'Intuition: you choose three cards from your library, and your opponent chooses the one that goes to your hand.',
      'Dream Cache: first choose the top or the bottom of your library, then the two cards.',
      'Ransack: choose the cards that go to the bottom, press Done, then put the rest in order.',
      'Precognition: in your upkeep you see the top card of your opponent\'s library, and can put it on the bottom.',
      'Legerdemain: exchange one of your creatures or artifacts for one of theirs.',
      'Mana Severance: exile all lands from your library at once, or one by one.',
    ],
  },
  {
    id: 'tempest-blue-combat', name: 'Tempest: blue creatures and control', deck: 'BLUE_CONTROL', opponent: 'GOBLIN_RAIDER',
    hand: ['black_lotus', 'black_lotus', 'mox_sapphire', 'mox_sapphire', 'mox_sapphire', 'mox_sapphire', 'propaganda', 'tradewind_rider', 'volraths_curse', 'silver_wyvern', 'reins_of_power', 'unstable_shapeshifter', 'legacys_allure', 'interdict'],
    foeHand: ['mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'hill_giant', 'monss_goblin_raiders', 'monss_goblin_raiders', 'shock'],
    check: [
      'Propaganda: your opponent pays {2} for each creature that attacks you.',
      'Tradewind Rider: tap it and two other creatures to return any permanent to its owner\'s hand.',
      'Volrath\'s Curse: the creature can\'t attack or block. {1}{U} returns the Aura to your hand.',
      'Reins of Power: you get all of their creatures for the turn, untapped, and they get yours.',
      'Unstable Shapeshifter becomes a copy of each creature that enters.',
      'Legacy\'s Allure: put a treasure counter on it in each upkeep, then take a creature with that much power or less.',
    ],
  },
  {
    id: 'tempest-ai-blue', name: 'Tempest: the opponent has the blue cards', deck: 'GREEN_STOMPY', opponent: 'PM_TIDAL_SORCERER',
    hand: ['mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_ruby', 'grizzly_bears', 'craw_wurm', 'hill_giant', 'lightning_bolt', 'giant_growth'],
    foeHand: ['mox_sapphire', 'mox_sapphire', 'mox_sapphire', 'mox_sapphire', 'mox_sapphire', 'propaganda', 'volraths_curse', 'tradewind_rider', 'rebound', 'fade_away', 'legacys_allure'],
    check: [
      'Propaganda: the prompt says how many creatures you can attack with, and that each of them costs {2}.',
      'Volrath\'s Curse: you can sacrifice a permanent, and then your creature can attack and block until end of turn.',
      'Rebound sends your Lightning Bolt back at you, if you aimed it at your opponent.',
      'Fade Away: you choose how many of your creatures to pay {1} for, and what to sacrifice for the others.',
    ],
  },
  {
    id: 'tempest-black', name: 'Tempest: black choices', deck: 'BLACK_REANIMATOR', opponent: 'GOBLIN_RAIDER',
    hand: ['black_lotus', 'black_lotus', 'mox_jet', 'mox_jet', 'mox_jet', 'mox_jet', 'mox_ruby', 'abandon_hope', 'cannibalize', 'plaguebearer', 'minion_of_the_wastes', 'necrologia', 'extinction', 'shock'],
    foeHand: ['mox_ruby', 'mox_ruby', 'mox_ruby', 'hill_giant', 'monss_goblin_raiders', 'monss_goblin_raiders', 'goblin_balloon_brigade'],
    check: [
      'Abandon Hope: discard X cards, then choose X cards from your opponent\'s hand.',
      'Cannibalize: choose two creatures of the same player, then the one to exile. The other gets two +1/+1 counters.',
      'Plaguebearer: you can only target creatures that you have the mana for.',
      'Minion of the Wastes: choose how much life to pay. Look at how the long list of numbers fits on the screen.',
      'Necrologia: the duel stops in your end step so that you can cast it.',
      'Extinction: the list shows how many creatures of each type there are, and whose they are.',
    ],
  },
  {
    id: 'tempest-black-graveyard', name: 'Tempest: black creatures and graveyards', deck: 'BLACK_REANIMATOR', opponent: 'GOBLIN_RAIDER',
    hand: ['black_lotus', 'black_lotus', 'mox_jet', 'mox_jet', 'mox_jet', 'mox_jet', 'mox_ruby', 'coffin_queen', 'recurring_nightmare', 'carrionette', 'carnophage', 'crovax_the_cursed', 'living_death', 'fling'],
    foeHand: ['mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'hill_giant', 'monss_goblin_raiders', 'shock'],
    check: [
      'Carrionette: once it is in your graveyard, it lies beside your hand, and you can use it from there.',
      'Coffin Queen: what she brings back is exiled when she untaps. You can keep her tapped in your untap step.',
      'Recurring Nightmare: sacrifice a creature to return another one. The enchantment goes back to your hand.',
      'Carnophage and Crovax ask you in your upkeep.',
      'Living Death swaps the creatures on the battlefield with those in the graveyards.',
    ],
  },
  {
    id: 'coin-flips', name: 'Coin flips', deck: 'GOBLIN_RAIDER', opponent: 'GOBLIN_RAIDER',
    hand: ['black_lotus', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'mana_clash', 'mana_clash', 'mogg_assassin', 'bottle_of_suleiman', 'mana_crypt', 'mijae_djinn'],
    foeHand: ['mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'mana_crypt', 'hill_giant', 'mogg_assassin'],
    check: [
      'Each coin flip is shown before anything that depends on it happens. The sun side wins, the cross side loses.',
      'Mana Clash: both players flip a coin until both come up heads. After two rounds the coins go by faster.',
      'Mana Crypt flips a coin in your upkeep, and your opponent\'s in theirs.',
      'Look at how long each flip takes, and whether you can read the result.',
    ],
  },
  {
    id: 'tempest-red', name: 'Tempest: red choices', deck: 'GOBLIN_RAIDER', opponent: 'GREEN_STOMPY',
    hand: ['black_lotus', 'black_lotus', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'rolling_thunder', 'deadshot', 'scorched_earth', 'mountain', 'mountain', 'mogg_assassin', 'dizzying_gaze'],
    foeHand: ['mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'grizzly_bears', 'grizzly_bears', 'scryb_sprites', 'craw_wurm'],
    check: [
      'Rolling Thunder: choose X, then how much damage each target gets. Three or more are chosen with a slider.',
      'Deadshot: the prompt says which creature to tap, and then which one it deals damage to.',
      'Scorched Earth: discard a land card for each land that you destroy.',
      'Mogg Assassin: your opponent chooses a creature too, and the log shows who won the coin flip.',
      'Dizzying Gaze: the enchanted creature shoots flyers.',
    ],
  },
  {
    id: 'tempest-red-combat', name: 'Tempest: red creatures and combat', deck: 'GOBLIN_RAIDER', opponent: 'GREEN_STOMPY',
    hand: ['black_lotus', 'black_lotus', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'mogg_flunkies', 'mogg_conscripts', 'chaotic_goo', 'rathi_dragon', 'mountain', 'mountain', 'furnace_of_rath', 'shard_phoenix'],
    foeHand: ['mox_emerald', 'mox_emerald', 'mox_emerald', 'grizzly_bears', 'grizzly_bears', 'giant_spider', 'llanowar_elves'],
    check: [
      'Mogg Flunkies: if you choose only them, the game says that they can\'t attack alone. The same goes for blocks.',
      'Mogg Conscripts: they can attack only in a turn in which you cast a creature spell.',
      'Rathi Dragon: choose two Mountains to sacrifice, or sacrifice the Dragon.',
      'Chaotic Goo: in your upkeep you may flip a coin.',
      'Furnace of Rath: all damage is doubled.',
      'Shard Phoenix: sacrifice it, then return it to your hand in your upkeep. It lies beside your hand.',
    ],
  },
  {
    id: 'tempest-ai-red', name: 'Tempest: the opponent has the red cards', deck: 'GREEN_STOMPY', opponent: 'GOBLIN_RAIDER',
    hand: ['mox_emerald', 'mox_emerald', 'mox_emerald', 'grizzly_bears', 'giant_spider', 'scryb_sprites', 'craw_wurm'],
    foeHand: ['black_lotus', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'mogg_assassin', 'rolling_thunder', 'magmasaur', 'pandemonium'],
    check: [
      'Mogg Assassin: choose your creature that is destroyed if your opponent loses the flip.',
      'Pandemonium: each creature that enters may deal damage equal to its power. That goes for yours too.',
      'Rolling Thunder: your opponent divides the damage.',
      'Magmasaur: each upkeep your opponent removes a counter, or sacrifices it for damage to everybody.',
    ],
  },
  {
    id: 'tempest-green', name: 'Tempest: green choices', deck: 'GREEN_STOMPY', opponent: 'GOBLIN_RAIDER',
    hand: ['black_lotus', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'elven_rite', 'mulch', 'mirris_guile', 'burgeoning', 'survival_of_the_fittest', 'skyshroud_ranger', 'grizzly_bears', 'craw_wurm', 'forest', 'forest'],
    foeHand: ['mox_ruby', 'mox_ruby', 'mox_ruby', 'mountain', 'mountain', 'hill_giant'],
    check: [
      'Elven Rite: choose one or two creatures, and how many counters each one gets.',
      'Mirri\'s Guile: in your upkeep, choose the order of the top three cards of your library.',
      'Burgeoning: when your opponent plays a land, you may put one of yours onto the battlefield.',
      'Survival of the Fittest: discard a creature card, then choose a creature from your library.',
      'Skyshroud Ranger: put a second land onto the battlefield in your turn.',
    ],
  },
  {
    id: 'tempest-green-combat', name: 'Tempest: green creatures and combat', deck: 'GREEN_STOMPY', opponent: 'GOBLIN_RAIDER',
    hand: ['black_lotus', 'black_lotus', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'crazed_armodon', 'trumpeting_armodon', 'charging_rhino', 'elven_warhounds', 'mongrel_pack', 'crashing_boars', 'apes_of_rath', 'broken_fall'],
    foeHand: ['mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'hill_giant', 'monss_goblin_raiders', 'gray_ogre', 'gray_ogre'],
    check: [
      'Trumpeting Armodon: when it attacks, make one of their creatures block it.',
      'Crashing Boars: your opponent chooses which creature blocks them.',
      'Charging Rhino: only one creature can block it.',
      'Elven Warhounds: the creature that blocks them goes on top of its owner\'s library.',
      'Crazed Armodon: it gets +3/+0 and trample, and is destroyed at the end step.',
      'Apes of Rath: after they attack, they stay tapped through your next untap step.',
    ],
  },
  {
    id: 'tempest-ai-green', name: 'Tempest: the opponent has the green cards', deck: 'GOBLIN_RAIDER', opponent: 'GREEN_STOMPY',
    hand: ['mox_ruby', 'mox_ruby', 'mox_ruby', 'mox_ruby', 'gray_ogre', 'hill_giant', 'monss_goblin_raiders', 'lightning_bolt'],
    foeHand: ['black_lotus', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_emerald', 'trumpeting_armodon', 'elven_rite', 'provoke', 'eladamris_vineyard', 'hermit_druid'],
    check: [
      'Trumpeting Armodon: your opponent makes a small creature of yours block it.',
      'Provoke: your creature is untapped and has to block.',
      'Eladamri\'s Vineyard gives you {G}{G} in your first main phase too.',
      'Hermit Druid finds lands at the end of your turn.',
    ],
  },
  {
    id: 'tempest-ai-black', name: 'Tempest: the opponent has the black cards', deck: 'GREEN_STOMPY', opponent: 'PM_RISEN_ZOMBIE',
    hand: ['mox_emerald', 'mox_emerald', 'mox_emerald', 'mox_ruby', 'grizzly_bears', 'craw_wurm', 'hill_giant', 'lightning_bolt', 'giant_growth'],
    foeHand: ['mox_jet', 'mox_jet', 'mox_jet', 'mox_jet', 'mox_jet', 'bounty_hunter', 'plaguebearer', 'cannibalize', 'volraths_dungeon', 'sarcomancy', 'maddening_imp'],
    check: [
      'Bounty Hunter puts a bounty counter on your best creature, and destroys it a turn later.',
      'Plaguebearer destroys a creature when your opponent has the mana for its mana value.',
      'Maddening Imp: in your upkeep, your creatures have to attack or die at the end step.',
      'Volrath\'s Dungeon: in your turn you can pay 5 life to destroy it.',
    ],
  },
];
