# Tempest: the first Premodern block (proposal)

Status: proposed on 2026-12-31, answered in part the same day (section 8). Built so far: steps 1 and 2, and of step 3 Buyback, the white, the blue, the black, the red, the green, and the artifacts, lands and multicolor cards, which are 557 cards. It is step 4 of `docs/CARD_SETS_PLAN.md`, "Order", and Phase 3 of
`docs/CARD_SCRIPT_LAYER_PROPOSAL.md`.

The block is Tempest, Stronghold and Exodus. The world stays the one of today: the same map, towns, dungeons, mages, figures and
music. What changes is what everybody plays, and what there is to win.

## 1. The cards

The three sets have 616 cards besides the basic lands (Scryfall, 2026-12-31).

- 16 are already in the game, because Classic has them too.
- 10 are pilot cards of the card scripts, and work.
- 1, Earthcraft, is banned in Premodern and stays out.
- **589 are left to build.** `CARD_SETS_PLAN.md` said 595 new cards. This count is by name, from the set lists.

All 589 were read and sorted by what they need. This was judged from the texts, not by building, so some cards will turn out
harder than they look. A card is listed under its mechanic even if it needs a rule of its own as well.

| Group | Cards | What it takes |
|---|---|---|
| Data only | 104 (18 %) | Keywords, script steps that exist, or an ability that another card has |
| Small additions | 134 (23 %) | Additions to the scripts that several cards share (section 2) |
| Shared mechanics | 134 (23 %) | Eight mechanics (section 3) |
| Code of their own | 207 (35 %) | One rule each, most of them small |
| Need a decision | 10 (2 %) | Section 4 |

So about 40 % of the cards need no code of their own once the additions exist. The sample in the script proposal suggested 1 in 5 for all
of Premodern. Tempest has more simple cards, and this list of additions is longer.

## 2. Additions to the card scripts

Each is a row more in the table of `docs/SYSTEMS.md` 36.2. They come first, because a card that is only data also costs the
least to test.

- **Targets for triggers and for creatures that enter**: Cloudchaser Eagle, Gravedigger, Ravenous Baboons, Elite Javelineer.
- **Costs**: discard a card, discard at random, pay life, sacrifice a creature or a land. Vampire Hounds, Souldrinker, Goblin Bombardment.
- **Steps**: lose life, discard, return to hand, tap or untap, counter a spell, search for a land, return a card from the graveyard,
  sacrifice. Serpent Warrior, Coercion, Time Ebb, Twitch, Dismiss, Rampant Growth, Diabolic Edict.
- **Groups**: your creatures, all creatures, creatures with or without a keyword. Overrun, Nausea, Evacuation.
- **Computed amounts**: a number of cards, creatures or lands, or a creature's power. Mob Justice, Theft of Dreams, Fling.
- **Triggers that exist, for scripts**: a creature enters or dies, a spell is cast, damage is dealt. Megrim, Warmth, Contemplation.

The AI and the Godot duel read scripts, so each addition also has to be taught to both.

## 3. The shared mechanics

| Mechanic | Cards | What it means for the game |
|---|---|---|
| Shadow | 36 | A keyword: blocks and is blocked only by shadow. The AI has to race with such creatures |
| Buyback | 29 | An optional extra cost as the spell is cast, some of them a land, life or cards. The spell goes back to the hand. The AI pays it when it can |
| Slivers | 17 | Most of them give all Slivers something, on both sides. Lords do this already, but not for abilities with a cost |
| Counters as a cost | 15 | The Spikes, and other creatures that remove their +1/+1 counters |
| Licids | 12 | A creature that turns into an Aura and back. The hardest of the eight |
| Oaths and Keepers | 10 | Compare the two players: lands, life, hand, creatures, graveyard |
| Two-color lands | 10 | One for each pair. Five enter tapped and hurt, five stay tapped for a turn |
| En-Kor | 5 | Pass 1 damage on to another creature, for {0} |

## 4. Cards that need a decision

| Card | Proposal |
|---|---|
| Dream Halls | The player gets a second way to pay: a card that shares a color. The AI does it for spells that it can't pay for |
| Aluren | Creatures that cost 3 or less are free for both players, at any time |
| Humility | As written. Counters and boosts still count on top of 1/1 |
| Invasion Plans | The attacking player sets up the blocks. The player does that with the usual way to block, but for the opponent's creatures |
| Volrath's Shapeshifter | Becomes a copy of the top card of the graveyard as long as that is a creature, and keeps its own ability |
| Duplicity | As written. The first five cards stay hidden, from their owner too, until they come to the hand |
| Ertai's Meddling | The spell comes back after X upkeeps with the same targets. If they are gone, it does nothing |
| Cursed Scroll | The player names one of the cards in their hand, from a list |
| Wood Sage | The player names a creature card of their deck, from a list |
| Booby Trap | The player types the name of any card into a search box, and picks it from the matches. With a gamepad, the game's on-screen letters appear, as in the card search (`LetterPad.cs`). The owner asked for the search box on 2026-12-31 |

## 5. The decks of the enemies

**Set aside** until all Premodern blocks are built (owner, 2026-12-31). These drafts are kept as ideas, and to test cards with.

Every enemy keeps its name, its figure and its strength, and gets a new deck: 32 decks, with 60 cards each, and 40 for the five mages.

- **The decks also use older cards**, such as Serra Angel and Terror. 505 cards of Classic are in Premodern as well.
- **On the map**, each enemy plays one color. Holy Crusader, Xylos's Agent and Shadow Specter bring shadow, one people for each color.
- **In dungeons**, every third guard plays **Slivers** in two colors, with the Sliver and the land of that pair. This takes
  the place of the Chaotic decks of Spectral Chaos.
- **Arzakon** plays Slivers of all five colors, with the Sliver Queen.
- **They need 197 of the 589 cards**, so the decks can be tested long before the block is complete.

A script checked each deck: the names, the number of cards and lands, no more than 4 of a card, and the colors. The decks have **not been played**, because
their cards don't exist yet. They will change in test duels, as those of Spectral Chaos did.

### On the map

| Enemy | Deck | Colors | Cards |
|---|---|---|---|
| Pegasus Cavalry | Wings of Vec | white | 4 Armored Pegasus, 4 Skyshroud Falcon, 3 Mesa Pegasus, 3 Serra Angel, 2 Cloudchaser Eagle, 3 Master Decoy, 3 Pegasus Refuge, 2 Pegasus Stampede, 2 Angelic Blessing, 3 Pacifism, 3 Swords to Plowshares, 2 Disenchant, 2 Gerrard's Battle Cry, 24 Plains |
| Knight of the Keep | Guard of En-Vec | white | 4 Youthful Knight, 3 Charging Paladin, 3 Paladin en-Vec, 3 White Knight, 4 Standing Troops, 2 Staunch Defenders, 3 Master Decoy, 2 Clergy en-Vec, 2 Hero's Resolve, 3 Pacifism, 2 Crusade, 3 Swords to Plowshares, 2 Disenchant, 24 Plains |
| Holy Crusader | The Soltari | white | 4 Soltari Foot Soldier, 4 Soltari Trooper, 3 Soltari Monk, 3 Soltari Priest, 3 Soltari Crusader, 3 Soltari Lancer, 2 Soltari Champion, 2 Soltari Visionary, 2 Soltari Emissary, 2 Crusade, 3 Pacifism, 3 Swords to Plowshares, 2 Disenchant, 24 Plains |
| Reef Dancer | Rootwater | blue | 4 Manta Riders, 3 Merfolk Looter, 3 Rootwater Hunter, 3 Lord of Atlantis, 4 Merfolk of the Pearl Trident, 2 Rootwater Diver, 3 Giant Crab, 3 Killer Whale, 2 Sea Monster, 1 Benthic Behemoth, 3 Capsize, 3 Unsummon, 2 Time Ebb, 24 Island |
| Tidal Sorcerer | Wind and Tide | blue | 4 Horned Turtle, 3 Wind Drake, 3 Cloud Spirit, 3 Fighting Drake, 2 Mawcor, 2 Wall of Tears, 3 Spindrift Drake, 3 Counterspell, 2 Mana Leak, 3 Capsize, 2 Whispers of the Muse, 3 Time Ebb, 2 Theft of Dreams, 1 Evacuation, 24 Island |
| Xylos's Agent | The Thalakos | blue | 4 Thalakos Sentry, 3 Thalakos Scout, 3 Thalakos Seer, 3 Thalakos Mistfolk, 3 Thalakos Drifters, 2 Thalakos Dreamsower, 3 Wind Dancer, 2 Curiosity, 3 Shadow Rift, 3 Unsummon, 3 Counterspell, 2 Control Magic, 2 Mana Leak, 24 Island |
| Risen Zombie | Rats and Graves | black | 4 Scathe Zombies, 4 Gravedigger, 3 Rabid Rats, 3 Rats of Rath, 3 Serpent Warrior, 3 Drudge Skeletons, 2 Zombie Master, 2 Morgue Thrull, 3 Terror, 2 Disturbed Burial, 2 Lab Rats, 3 Enfeeblement, 2 Cursed Flesh, 24 Swamp |
| Shadow Specter | The Dauthi | black | 4 Dauthi Horror, 4 Dauthi Slayer, 3 Dauthi Marauder, 3 Dauthi Mercenary, 2 Dauthi Warlord, 2 Dauthi Jackal, 2 Dauthi Mindripper, 2 Dauthi Ghoul, 2 Dauthi Trapper, 2 Dauthi Cutthroat, 2 Dauthi Embrace, 3 Terror, 3 Diabolic Edict, 2 Bad Moon, 24 Swamp |
| Mortis's Shade | Shades and Vampires | black | 4 Darkling Stalker, 3 Dungeon Shade, 3 Frozen Shade, 3 Skyshroud Vampire, 2 Sengir Vampire, 3 Foul Imp, 3 Screeching Harpy, 2 Knight of Dusk, 2 Hypnotic Specter, 3 Terror, 3 Diabolic Edict, 2 Death Stroke, 3 Coercion, 24 Swamp |
| Goblin Raider | The Moggs | red | 4 Mogg Fanatic, 4 Raging Goblin, 4 Mogg Raider, 3 Goblin Hero, 3 Goblin King, 2 Mogg Maniac, 3 Mons's Goblin Raiders, 2 Goblin Bombardment, 3 Jackal Pup, 2 Craven Giant, 3 Shock, 3 Lightning Bolt, 24 Mountain |
| Mountain Ogre | Rathi Highlands | red | 3 Lowland Giant, 3 Reckless Ogre, 3 Ogre Shaman, 3 Flowstone Giant, 2 Flowstone Salamander, 3 Renegade Warlord, 3 Sandstone Warrior, 3 Canyon Wildcat, 2 Furnace Brood, 3 Fireslinger, 2 Stone Rain, 3 Shock, 3 Seething Anger, 24 Mountain |
| Fire Giant | Flowstone | red | 4 Flowstone Shambler, 4 Flowstone Giant, 3 Flowstone Wyvern, 3 Flowstone Mauler, 3 Flowstone Hellion, 3 Furnace Spirit, 2 Sabertooth Wyvern, 2 Shivan Dragon, 2 Wall of Razors, 2 Flowstone Blade, 3 Lightning Blast, 3 Shock, 2 Searing Touch, 24 Mountain |
| Forest Spider | Skyshroud Canopy | green | 4 Canopy Spider, 3 Giant Spider, 3 Skyshroud Elf, 3 Skyshroud Archer, 3 Heartwood Dryad, 3 Pincher Beetles, 3 Trained Armodon, 3 Skyshroud Troll, 2 Carnassid, 2 Needle Storm, 3 Elvish Fury, 2 Storm Front, 2 Giant Growth, 24 Forest |
| Elder Druid | Elves of Skyshroud | green | 4 Skyshroud Elf, 3 Llanowar Elves, 3 Wood Elves, 3 Skyshroud Troopers, 3 Seeker of Skybreak, 3 Elvish Archers, 3 Skyshroud Archer, 3 Heartwood Treefolk, 3 Spined Wurm, 1 Verdant Force, 2 Overrun, 2 Overgrowth, 3 Elvish Fury, 24 Forest |
| Ancient Wurm | Old Wurms | green | 4 Spined Wurm, 3 Rootbreaker Wurm, 2 Craw Wurm, 2 Dirtcowl Wurm, 4 Rootwalla, 3 Plated Rootwalla, 3 Trained Armodon, 3 Skyshroud Elf, 2 Wall of Blossoms, 1 Verdant Force, 4 Rampant Growth, 2 Overgrowth, 3 Giant Growth, 24 Forest |

### Henchmen, and the guardians of lairs in the Ascent

| Enemy | Deck | Colors | Cards |
|---|---|---|---|
| High Priest | Order of the Kor | white | 3 Nomads en-Kor, 3 Warrior en-Kor, 3 Spirit en-Kor, 3 Lancers en-Kor, 2 Shaman en-Kor, 3 Master Decoy, 3 Soul Warden, 2 Staunch Defenders, 3 Warrior Angel, 1 Orim, Samite Healer, 3 Pacifism, 3 Swords to Plowshares, 2 Winds of Rath, 2 Disenchant, 24 Plains |
| Thought Invoker | Endless Whispers | blue | 4 Capsize, 3 Whispers of the Muse, 3 Mind Games, 3 Forbid, 3 Counterspell, 3 Dismiss, 2 Evacuation, 3 Wall of Tears, 3 Horned Turtle, 3 Rootwater Hunter, 3 Mawcor, 3 Air Elemental, 24 Island |
| Necromancer | The Open Grave | black | 4 Gravedigger, 3 Foul Imp, 3 Blood Pet, 3 Stronghold Assassin, 3 Skyshroud Vampire, 2 Sengir Vampire, 2 Revenant, 1 Commander Greven il-Vec, 3 Disturbed Burial, 2 Corpse Dance, 2 Animate Dead, 3 Diabolic Edict, 3 Slaughter, 2 Evincar's Justice, 24 Swamp |
| War Mage | Storm over Rath | red | 4 Jackal Pup, 3 Mogg Fanatic, 3 Fireslinger, 3 Sandstone Warrior, 3 Lightning Elemental, 3 Sabertooth Wyvern, 3 Renegade Warlord, 3 Flowstone Wyvern, 2 Shivan Dragon, 3 Shock, 2 Lightning Blast, 2 Fanning the Flames, 2 Searing Touch, 24 Mountain |
| Summoner | The Spikes | green | 4 Spike Feeder, 4 Spike Worker, 3 Spike Colony, 3 Spike Breeder, 3 Spike Soldier, 2 Spike Weaver, 2 Spike Rogue, 2 Spike Drone, 3 Skyshroud Elf, 2 Verdant Force, 3 Rampant Growth, 3 Elven Rite, 2 Overrun, 24 Forest |

### In dungeons

| Enemy | Deck | Colors | Cards |
|---|---|---|---|
| Iron Sentinel, Clockwork Guardian | Gnomes and Golems | none | 4 Bottle Gnomes, 3 Energizer, 3 Phyrexian Hulk, 3 Coiled Tinviper, 3 Patchwork Gnomes, 3 Manakin, 2 Telethopter, 3 Metallic Sliver, 2 Dancing Scimitar, 2 Triskelion, 2 Squee's Toy, 2 Puppet Strings, 2 Emmessi Tome, 2 Disrupting Scepter, 4 Ancient Tomb, 4 Plains, 4 Island, 4 Swamp, 4 Mountain, 4 Forest |
| any guard | Shimmering Hive | white, blue | 4 Armor Sliver, 4 Talon Sliver, 4 Mnemonic Sliver, 4 Winged Sliver, 4 Crystalline Sliver, 4 Metallic Sliver, 3 Pacifism, 3 Swords to Plowshares, 3 Counterspell, 3 Unsummon, 4 Thalakos Lowlands, 10 Plains, 10 Island |
| any guard | Vanishing Hive | blue, black | 4 Mnemonic Sliver, 4 Winged Sliver, 4 Clot Sliver, 4 Mindwhip Sliver, 4 Hibernation Sliver, 4 Metallic Sliver, 3 Terror, 3 Diabolic Edict, 3 Counterspell, 3 Capsize, 4 Rootwater Depths, 10 Island, 10 Swamp |
| any guard | Burning Hive | black, red | 4 Clot Sliver, 4 Mindwhip Sliver, 4 Barbed Sliver, 4 Heart Sliver, 4 Acidic Sliver, 4 Metallic Sliver, 3 Terror, 3 Diabolic Edict, 3 Shock, 3 Lightning Bolt, 4 Cinder Marsh, 10 Swamp, 10 Mountain |
| any guard | Trampling Hive | red, green | 4 Barbed Sliver, 4 Heart Sliver, 4 Horned Sliver, 4 Muscle Sliver, 4 Spined Sliver, 4 Metallic Sliver, 3 Shock, 3 Lightning Bolt, 3 Giant Growth, 3 Rampant Growth, 4 Mogg Hollows, 10 Mountain, 10 Forest |
| any guard | Feeding Hive | green, white | 4 Horned Sliver, 4 Muscle Sliver, 4 Armor Sliver, 4 Talon Sliver, 4 Victual Sliver, 4 Metallic Sliver, 3 Swords to Plowshares, 3 Pacifism, 3 Giant Growth, 2 Overrun, 1 Rampant Growth, 4 Vec Townships, 10 Forest, 10 Plains |

### Mages and Arzakon

| Enemy | Deck | Colors | Cards |
|---|---|---|---|
| Delenia | Light of Orim | white | 3 Soltari Monk, 3 Soltari Priest, 2 White Knight, 2 Paladin en-Vec, 1 Orim, Samite Healer, 3 Warrior Angel, 2 Serra Angel, 3 Swords to Plowshares, 2 Pacifism, 1 Crusade, 1 Winds of Rath, 1 Disenchant, 16 Plains |
| Xylos | Mind over Rath | blue | 3 Rootwater Hunter, 3 Merfolk Looter, 2 Mawcor, 3 Air Elemental, 2 Mahamoti Djinn, 1 Tradewind Rider, 3 Capsize, 3 Counterspell, 2 Dismiss, 1 Time Warp, 1 Control Magic, 16 Island |
| Mortis | Lord of the Dauthi | black | 3 Dauthi Horror, 3 Dauthi Slayer, 2 Dauthi Marauder, 3 Hypnotic Specter, 3 Skyshroud Vampire, 2 Sengir Vampire, 3 Diabolic Edict, 2 Slaughter, 2 Terror, 1 Bad Moon, 16 Swamp |
| Karag | Furnace Lord | red | 3 Jackal Pup, 3 Mogg Fanatic, 2 Ball Lightning, 3 Lightning Elemental, 2 Renegade Warlord, 2 Flowstone Wyvern, 2 Shivan Dragon, 3 Lightning Bolt, 2 Lightning Blast, 2 Fanning the Flames, 16 Mountain |
| Sylvara | Heart of Skyshroud | green | 3 Skyshroud Elf, 2 Llanowar Elves, 3 Spike Feeder, 2 Spike Weaver, 3 Carnassid, 3 Spined Wurm, 2 Verdant Force, 2 Overrun, 2 Elvish Fury, 2 Rampant Growth, 16 Forest |
| Arzakon | The Sliver Queen | all five | 1 Sliver Queen, 3 Muscle Sliver, 3 Crystalline Sliver, 3 Winged Sliver, 3 Talon Sliver, 3 Heart Sliver, 3 Acidic Sliver, 3 Hibernation Sliver, 2 Mnemonic Sliver, 2 Clot Sliver, 1 Victual Sliver, 3 Swords to Plowshares, 2 Terror, 2 Lightning Bolt, 2 Counterspell, 4 City of Brass, 1 Thalakos Lowlands, 1 Rootwater Depths, 1 Cinder Marsh, 1 Mogg Hollows, 1 Vec Townships, 3 Plains, 3 Island, 3 Swamp, 3 Mountain, 3 Forest |

## 6. Starting decks, the Ascent and prizes

**Set aside** until all Premodern blocks are built, like the enemy decks.

- **Campaign.** Starting decks are drawn from the set, as today.
- **Ascent.** Three themes for each color, below. It stays with one color, unless a second one comes with Spectral Chaos first.
- **Prizes.** Nine cards take the place of the Power Nine: Mox Diamond, Lotus Petal, Cursed Scroll, Time Warp, Sliver Queen, Survival of the
  Fittest, Recurring Nightmare, Living Death and Humility.
- **Quests** that pay with a card use one of the block.
- **Lands for two colors** in shops and rewards come from the 10 lands of the block, one for each pair.
- **Pictures** come from Scryfall, as for the other Premodern cards.

| Color | Theme | Cards |
|---|---|---|
| White | Soltari | Soltari Foot Soldier, Soltari Trooper, Soltari Monk, Soltari Priest, Soltari Lancer, Soltari Crusader, Soltari Champion, Soltari Visionary |
| White | Kor | Nomads en-Kor, Warrior en-Kor, Spirit en-Kor, Lancers en-Kor, Shaman en-Kor, Soul Warden, Warrior Angel, Worthy Cause |
| White | Knights | Youthful Knight, Charging Paladin, Paladin en-Vec, White Knight, Standing Troops, Crusade, Gallantry, Hero's Resolve |
| Blue | Thalakos | Thalakos Sentry, Thalakos Scout, Thalakos Seer, Thalakos Mistfolk, Thalakos Drifters, Thalakos Dreamsower, Shadow Rift, Curiosity |
| Blue | Whispers | Capsize, Whispers of the Muse, Mind Games, Forbid, Counterspell, Dismiss, Wall of Tears, Mawcor |
| Blue | Rootwater | Manta Riders, Merfolk Looter, Rootwater Hunter, Rootwater Diver, Lord of Atlantis, Killer Whale, Giant Crab, Sea Monster |
| Black | Dauthi | Dauthi Horror, Dauthi Slayer, Dauthi Marauder, Dauthi Mercenary, Dauthi Warlord, Dauthi Mindripper, Dauthi Embrace, Bad Moon |
| Black | Graves | Gravedigger, Disturbed Burial, Corpse Dance, Animate Dead, Revenant, Stronghold Assassin, Tortured Existence, Blood Pet |
| Black | Vampires and Shades | Skyshroud Vampire, Vampire Hounds, Darkling Stalker, Dungeon Shade, Frozen Shade, Sengir Vampire, Diabolic Edict, Terror |
| Red | Moggs | Mogg Fanatic, Mogg Raider, Mogg Maniac, Mogg Conscripts, Raging Goblin, Goblin King, Goblin Bombardment, Shock |
| Red | Flowstone | Flowstone Shambler, Flowstone Giant, Flowstone Mauler, Flowstone Hellion, Flowstone Wyvern, Flowstone Salamander, Flowstone Blade, Flowstone Flood |
| Red | Embers | Shock, Lightning Blast, Searing Touch, Fanning the Flames, Kindle, Fireslinger, Sonic Burst, Flame Wave |
| Green | Spikes | Spike Feeder, Spike Worker, Spike Colony, Spike Breeder, Spike Soldier, Spike Weaver, Spike Drone, Elven Rite |
| Green | Elves | Skyshroud Elf, Wood Elves, Skyshroud Troopers, Skyshroud Archer, Seeker of Skybreak, Llanowar Elves, Elvish Fury, Overrun |
| Green | Wurms | Spined Wurm, Rootbreaker Wurm, Dirtcowl Wurm, Craw Wurm, Rootwalla, Plated Rootwalla, Rampant Growth, Verdant Force |

## 7. How it gets built

1. The additions to the scripts, with the 104 data-only and 134 small cards.
2. Shadow, Slivers, Spikes, en-Kor and the two-color lands. Then a few of the draft decks play each other, as a test.
3. Buyback, and the 207 cards with code of their own, color by color.
4. Licids, Oaths and Keepers, and the ten cards of section 4.

Then the next block. The enemy decks, starting decks, themes, prizes and quests come once the whole card pool is there, chosen from all of it.

Campaigns and Ascents don't offer the set until then. Single duels and the sandbox do, as Premodern (owner, 2026-12-31). Card tests can use its cards together with cards from other sets. Each step ends with a card test in the sandbox for the owner to play. Steps 1 to 4 need changes in protected
engine files, which the owner approves as they come up. A card that the AI can't play gets taught to it, not left out of the decks.

## 8. Decisions for the owner

Answered on 2026-12-31, except for 3.

1. **Finish Spectral Chaos first?** Yes. Its starting decks, Ascent themes, second color, prizes and the question before a single duel
   are not built (`docs/SPECTRAL_CHAOS_WORLD_PLAN.md`, parts 3, 4 and 6).
2. **What is the set called?** Premodern. The goal is the whole Premodern card pool. Other cards can be mixed in for tests.
3. **The ten cards of section 4** as proposed? Open.
4. **The enemies**: not before the full card pool is there.
5. **The prizes**: the same.

## Appendix: which card is in which group

**Data only.** Ancient Tomb, Angelic Blessing, Armored Pegasus, Bayou Dragonfly, Benthic Behemoth, Blood Pet, Boil, Canopy Spider, Canyon Wildcat, Carnassid, Cat Burglar, Charging Paladin, Clergy en-Vec, Coiled Tinviper, Craven Giant, Cursed Flesh, Darkling Stalker, Dismiss, Dread of Night, Dungeon Shade, Enfeeblement, Ertai, Wizard Adept, Exalted Dragon, Fevered Convulsions, Fighting Drake, Firefly, Fireslinger, Flowstone Blade, Flowstone Hellion, Flowstone Mauler, Flowstone Shambler, Flowstone Wyvern, Furnace Spirit, Giant Crab, Hammerhead Shark, Heartwood Treefolk, Hero's Resolve, Honor Guard, Horned Turtle, Killer Whale, Leap, Lightning Elemental, Lotus Petal, Lowland Basilisk, Lowland Giant, Manakin, Manta Riders, Marble Titan, Master Decoy, Mawcor, Mirri, Cat Warrior, Natural Spring, Orim, Samite Healer, Overgrowth, Pacifism, Paladin en-Vec, Perish, Phyrexian Hulk, Pincher Beetles, Plated Rootwalla, Puppet Strings, Raging Goblin, Rain of Tears, Ranger en-Vec, Robe of Mirrors, Rootbreaker Wurm, Rootwalla, Rootwater Hunter, Sabertooth Wyvern, Sandstone Warrior, Scalding Tongs, School of Piranha, Screeching Harpy, Sea Monster, Seeker of Skybreak, Shield Mate, Shock, Sky Spirit, Skyshroud Elf, Skyshroud Falcon, Skyshroud Troll, Skyshroud Troopers, Soul Warden, Spindrift Drake, Spined Wurm, Squee's Toy, Standing Troops, Staunch Defenders, Storm Front, Stronghold Taskmaster, Sword of the Chosen, Time Warp, Torment, Trained Armodon, Treasure Trove, Verdigris, Wall of Blossoms, Wall of Razors, Warmth, Warrior Angel, Whiptongue Frog, Wind Dancer, Wind Drake, Youthful Knight

**Small additions.** Aftershock, Altar of Dementia, Amok, Anarchist, Ancient Runes, Auratog, Bandage, Bequeathal, Bottomless Pit, Canyon Drake, Cartographer, Chill, Choke, Cloud Spirit, Cloudchaser Eagle, Coercion, Contemplation, Convalescence, Conviction, Crossbow Ambush, Crown of Flames, Culling the Weak, Curiosity, Death Stroke, Diabolic Edict, Dirtcowl Wurm, Elite Javelineer, Elven Palisade, Emerald Medallion, Emmessi Tome, Ephemeron, Evacuation, Field of Souls, Fling, Flowstone Salamander, Fool's Tome, Foul Imp, Frog Tongue, Fugue, Gallantry, Gerrard's Battle Cry, Goblin Bombardment, Gravedigger, Hanna's Custody, Harrow, Hatred, Havoc, Heartwood Giant, Horn of Greed, Insight, Jackal Pup, Jet Medallion, Knight of Dusk, Mage il-Vec, Mana Leak, Maniacal Rage, Marsh Lurker, Medicine Bag, Megrim, Merfolk Looter, Mind Over Matter, Mob Justice, Mogg Maniac, Mogg Raider, Morgue Thrull, Nausea, Null Brooch, Ogre Shaman, Onslaught, Opportunist, Orim's Prayer, Overrun, Patchwork Gnomes, Peace of Mind, Pearl Medallion, Pegasus Refuge, Predatory Hunger, Price of Progress, Primal Rage, Pygmy Troll, Rabid Rats, Rabid Wolverines, Rampant Growth, Rats of Rath, Ravenous Baboons, Reanimate, Reckless Spite, Reclaim, Renegade Warlord, Rootwater Alligator, Rootwater Diver, Ruby Medallion, Ruination, Sadistic Glee, Sapphire Medallion, Scalding Salamander, Scare Tactics, Scrivener, Seismic Assault, Selenia, Dark Angel, Serene Offering, Serpent Warrior, Shackles, Shimmering Wings, Sift, Skyshaper, Skyshroud Archer, Skyshroud Vampire, Smite, Sonic Burst, Souldrinker, Spellshock, Spontaneous Combustion, Stronghold Assassin, Stun, Sudden Impact, Theft of Dreams, Thumbscrews, Tidal Surge, Time Ebb, Tooth and Claw, Tortured Existence, Treasure Hunter, Twitch, Vampire Hounds, Verdant Force, Volrath's Stronghold, Wall of Essence, Wall of Souls, Wall of Tears, Wasteland, Wayward Soul, Winds of Rath, Wood Elves

**Shadow.** Circle of Protection: Shadow, Dauthi Cutthroat, Dauthi Embrace, Dauthi Ghoul, Dauthi Horror, Dauthi Jackal, Dauthi Marauder, Dauthi Mercenary, Dauthi Mindripper, Dauthi Slayer, Dauthi Trapper, Dauthi Warlord, Heartwood Dryad, Maze of Shadows, Phyrexian Splicer, Reality Anchor, Shadow Rift, Shadowstorm, Soltari Champion, Soltari Crusader, Soltari Emissary, Soltari Foot Soldier, Soltari Guerrillas, Soltari Lancer, Soltari Monk, Soltari Priest, Soltari Trooper, Soltari Visionary, Thalakos Deceiver, Thalakos Dreamsower, Thalakos Drifters, Thalakos Mistfolk, Thalakos Scout, Thalakos Seer, Thalakos Sentry, Wall of Diffusion

**Buyback.** Allay, Anoint, Brush with Death, Capsize, Change of Heart, Constant Mists, Corpse Dance, Disturbed Burial, Elvish Fury, Evincar's Justice, Fanning the Flames, Flowstone Flood, Forbid, Imps' Taunt, Invulnerability, Lab Rats, Memory Crystal, Mind Games, Mind Peel, Pegasus Stampede, Reaping the Rewards, Searing Touch, Seething Anger, Shattering Pulse, Slaughter, Verdant Touch, Whim of Volrath, Whispers of the Muse, Worthy Cause

**Slivers.** Acidic Sliver, Armor Sliver, Barbed Sliver, Clot Sliver, Crystalline Sliver, Heart Sliver, Hibernation Sliver, Horned Sliver, Metallic Sliver, Mindwhip Sliver, Mnemonic Sliver, Muscle Sliver, Sliver Queen, Spined Sliver, Talon Sliver, Victual Sliver, Winged Sliver

**Counters as a cost.** Mindless Automaton, Mindwarper, Spike Breeder, Spike Cannibal, Spike Colony, Spike Drone, Spike Feeder, Spike Hatcher, Spike Rogue, Spike Soldier, Spike Weaver, Spike Worker, Spitting Hydra, Thopter Squadron, Workhorse

**Licids.** Calming Licid, Convulsing Licid, Corrupting Licid, Dominating Licid, Enraging Licid, Gliding Licid, Leeching Licid, Nurturing Licid, Quickening Licid, Stinging Licid, Tempting Licid, Transmogrifying Licid

**Oaths and Keepers.** Keeper of the Beasts, Keeper of the Dead, Keeper of the Flame, Keeper of the Light, Keeper of the Mind, Oath of Druids, Oath of Ghouls, Oath of Lieges, Oath of Mages, Oath of Scholars

**Two-color lands.** Caldera Lake, Cinder Marsh, Mogg Hollows, Pine Barrens, Rootwater Depths, Salt Flats, Scabland, Skyshroud Forest, Thalakos Lowlands, Vec Townships

**En-Kor.** Lancers en-Kor, Nomads en-Kor, Shaman en-Kor, Spirit en-Kor, Warrior en-Kor

**Code of their own.** Abandon Hope, Aether Tide, Angelic Protector, Apes of Rath, Apocalypse, Avenging Angel, Avenging Druid, Awakening, Bellowing Fiend, Blood Frenzy, Bounty Hunter, Broken Fall, Bullwhip, Burgeoning, Cannibalize, Carnophage, Carrionette, Cataclysm, Chaotic Goo, Charging Rhino, Cinder Crawler, City of Traitors, Coat of Arms, Coffin Queen, Cold Storage, Commander Greven il-Vec, Contempt, Crashing Boars, Crazed Armodon, Crovax the Cursed, Cunning, Deadshot, Death Pits of Rath, Death's Duet, Dizzying Gaze, Dracoplasm, Dream Cache, Dream Prowler, Dregs of Sorrow, Duct Crawler, Echo Chamber, Eladamri's Vineyard, Eladamri, Lord of Leaves, Elven Rite, Elven Warhounds, Elvish Berserker, Endangered Armodon, Endless Scream, Ensnaring Bridge, Entropic Specter, Equilibrium, Erratic Portal, Escaped Shapeshifter, Essence Bottle, Excavator, Extinction, Fade Away, Fighting Chance, Flailing Drake, Flame Wave, Flickering Ward, Flowstone Sculpture, Fugitive Druid, Furnace Brood, Furnace of Rath, Fylamarid, Ghost Town, Grave Pact, Grindstone, Grollub, Hand to Hand, Heartstone, Heat of Battle, Helm of Possession, Hermit Druid, Hesitation, Hidden Retreat, High Ground, Hornet Cannon, Interdict, Intruder Alarm, Intuition, Jackalope Herd, Jinxed Idol, Jinxed Ring, Kezzerdrix, Kindle, Knight of Dawn, Kor Chant, Krakilin, Legacy's Allure, Legerdemain, Light of Day, Limited Resources, Living Death, Lobotomy, Maddening Imp, Magmasaur, Magnetic Web, Mana Breach, Mana Severance, Manabond, Mask of the Mimic, Meditate, Mind Maggots, Minion of the Wastes, Mirozel, Mirri's Guile, Mogg Assassin, Mogg Bombers, Mogg Cannon, Mogg Conscripts, Mogg Flunkies, Mogg Infestation, Mogg Squad, Mongrel Pack, Monstrous Hound, Mortuary, Mounted Archers, Mox Diamond, Mulch, Nature's Revolt, Necrologia, No Quarter, Oracle en-Vec, Pallimud, Pandemonium, Paroxysm, Penance, Phyrexian Grimoire, Pit Spawn, Plaguebearer, Portcullis, Precognition, Propaganda, Provoke, Pursuit of Knowledge, Ransack, Rathi Dragon, Reap, Rebound, Reckless Ogre, Reconnaissance, Recurring Nightmare, Recycle, Reflecting Pool, Reins of Power, Repentance, Respite, Resuscitate, Revenant, Rolling Stones, Rolling Thunder, Root Maze, Rootwater Matriarch, Rootwater Mystic, Rootwater Shaman, Sacred Ground, Sacred Guide, Safeguard, Samite Blessing, Sarcomancy, Scapegoat, Scorched Earth, Scragnoth, Scroll Rack, Segmented Wurm, Servant of Volrath, Shard Phoenix, Shifting Wall, Shocker, Silver Wyvern, Skeleton Scavengers, Skyshroud Condor, Skyshroud Elite, Skyshroud Ranger, Skyshroud War Beast, Song of Serenity, Spellbook, Sphere of Resistance, Spinal Graft, Spirit Mirror, Stalking Stones, Starke of Rath, Static Orb, Steal Enchantment, Survival of the Fittest, Tahngarth's Rage, Telethopter, Temper, Thrull Surgeon, Tidal Warrior, Torture Chamber, Tradewind Rider, Trumpeting Armodon, Unstable Shapeshifter, Vhati il-Dal, Volrath's Curse, Volrath's Dungeon, Volrath's Gardens, Volrath's Laboratory, Walking Dream, Wall of Nets, Watchdog, Welkin Hawk, Wild Wurm, Zealots en-Dal

**Need a decision.** Aluren, Booby Trap, Cursed Scroll, Dream Halls, Duplicity, Ertai's Meddling, Humility, Invasion Plans, Volrath's Shapeshifter, Wood Sage
