# Urza's block: the second Premodern block (proposal)

Status: proposed and agreed on 2027-01-01, with the proposals of section 4 as written. Step 1 is built: its 218 cards are in
`src/data/cardsUrza.js` (`docs/SYSTEMS.md` S36.13). Step 2, the 82 cards with cycling or echo, is built too (S36.14), and step 3, 48 cards (S36.16).

The block is Urza's Saga, Urza's Legacy and Urza's Destiny. As with Tempest, the cards are added to the Premodern set for
single duels and the sandbox. Enemy decks, starting decks, themes, prizes and quests wait until every Premodern card is
built (owner, 2027-01-01).

## 1. The cards

The three sets have 616 cards besides the basic lands (Scryfall, 2027-01-01).

- 10 are already in the game.
- 7 are banned in Premodern and stay out: Grim Monolith, Memory Jar, Time Spiral, Tolarian Academy, Windfall, Yawgmoth's
  Bargain and Yawgmoth's Will.
- **599 were left to build.**

All 599 were sorted by what they need. This was judged from the texts, not by building, so some cards will turn out harder
than they look. A card is listed under the first mechanic that it has, even if it needs a rule of its own as well.

| Group | Cards | What it takes |
|---|---|---|
| Data only | 150 (25 %) | Keywords, script steps that exist, or an ability that another card has |
| Small additions | 68 (11 %) | Additions that several cards share (section 2) |
| Shared mechanics | 130 (22 %) | Six mechanics (section 3) |
| Code of their own | 247 (41 %) | One rule each, most of them small |
| Need a decision | 4 (1 %) | Section 4 |

## 2. Additions that several cards share

- **Counted amounts:** for each Forest, Swamp, Elf, creature or enchantment. Blanchwood Armor, Corrupt, Priest of Titania.
- **Revealing cards from the hand** and counting them: the Seers and the Scents.
- **Lands that become creatures** until end of turn: Treetop Village, Faerie Conclave and the other three.
- **Sacrifice as a cost** of an ability or a spell, and an amount taken from what was sacrificed. Bloodshot Cyclops, Fodder Cannon.
- **A hand is shown and a card is chosen to discard.** Duress, Ostracize, Encroach.
- **All cards of one name** are searched for and exiled. Eradicate, Splinter, Scour, Quash, Sowing Salt.
- **Effects on everything:** Glorious Anthem, Absolute Law, Levitation, Darkest Hour.

## 3. The shared mechanics

| Mechanic | Cards | What it means for the game |
|---|---|---|
| Cycling | 48 | Pay and discard the card to draw another one, at any time. The first ability in the game that is used from the hand by choice, for many cards. The AI cycles what it can't use |
| Echo | 34 | At the controller's next upkeep they pay the cost once more, or sacrifice the permanent. The AI has to keep that mana in mind |
| Sleeping enchantments | 20 | Enchantments that become creatures when the opponent does something. The AI has to expect them |
| Growing enchantments | 11 | They collect counters and are sacrificed when their controller chooses. The AI chooses the moment |
| Auras that come back | 10 | Rancor and the like return to the hand |
| Free spells | 7 | They untap lands, so that the mana can be used again. The player picks the lands |

## 4. Proposals for the owner

The four cards that need a decision, and how the two large mechanics appear on screen.

| What | Proposal |
|---|---|
| Cycling | Picking up a card that can be cast and cycled shows both choices. A card in hand that can be cycled right now is marked like a card that can be cast |
| Echo | At the upkeep the game asks: pay the echo cost, or sacrifice the permanent. The card shows that the echo is still to be paid |
| Abundance | Before each draw the player chooses: draw, a land, or a nonland card |
| Defensive Formation | The player divides the damage of the attackers in the window that divides combat damage today |
| Scrying Glass | The player chooses the number with the slider, and then the color |
| Telepathy | The opponent's hand lies face up at the top of the table |

## 5. How it gets built

1. The additions of section 2, with the 150 data-only and 68 small cards.
2. Cycling and echo: 82 cards.
3. The other four mechanics: 48 cards.
4. The 247 cards with code of their own, color by color, and the 4 of section 4.

Each step ends with card tests in the sandbox for the owner to play. The AI is taught every card. The steps need changes in
protected engine files, which the owner approves as they come up.

## Appendix: which card is in which group

**Data only.** Abyssal Horror, Aether Sting, Anaconda, Ancient Silverback, Angelic Curator, Angelic Page, Annul, Archivist, Argothian Enchantress, Argothian Swine, Attrition, Befoul, Blanchwood Treefolk, Bog Raiders, Braidwood Cup, Bull Hippo, Cackling Fiend, Capashen Knight, Capashen Standard, Capashen Templar, Catalog, Cathodion, Cave Tiger, Cloak of Mists, Coral Merfolk, Crazed Skirge, Dark Hatchling, Defender of Chaos, Defender of Law, Devout Harpist, Disease Carriers, Disorder, Disruptive Student, Dragon Blood, Eastern Paladin, Elite Archers, Elvish Herder, Elvish Lookout, Elvish Lyrist, Erase, Eviscerator, Expendable Troops, Fire Ants, Fog of Gnats, Gaea's Embrace, Ghitu Fire-Eater, Ghitu War Cry, Giant Cockroach, Glorious Anthem, Goblin Berserker, Goblin Medics, Goblin Raider, Goblin Spelunkers, Goliath Beetle, Gorilla Warrior, Granite Grip, Guma, Hawkeater Moth, Headlong Rush, Heart Warden, Heat Ray, Hermetic Study, Hibernation, Hollow Dogs, Horseshoe Crab, Hulking Ogre, Illuminated Wings, Intervene, Jagged Lightning, Knighthood, Levitation, Looming Shade, Magnify, Mask of Law and Grace, Metathran Soldier, Might of Oaks, Monk Idealist, Monk Realist, Mother of Runes, Multani's Decree, Opportunity, Order of Yawgmoth, Peace and Quiet, Pegasus Charger, Phyrexian Debaser, Phyrexian Defiler, Phyrexian Denouncer, Phyrexian Ghoul, Phyrexian Monitor, Pit Trap, Plague Beetle, Plated Spider, Priest of Gix, Purify, Pygmy Pyrosaur, Rack and Ruin, Rain of Salt, Rank and File, Ravenous Rats, Ravenous Skirge, Reflexes, Reliquary Monk, Sanguine Guard, Serra Zealot, Serra's Embrace, Shiv's Embrace, Shivan Hellkite, Shivan Phoenix, Shower of Sparks, Sick and Tired, Silent Attendant, Silk Net, Skittering Horror, Skittering Skirge, Slinking Skirge, Solidarity, Soul Feast, Squirming Mass, Steam Blast, Stroke of Genius, Sustainer of the Realm, Symbiosis, Thieving Magpie, Thornwind Faeries, Thran Dynamo, Thundering Giant, Titania's Boon, Tormented Angel, Treetop Rangers, Unworthy Dead, Viashino Heretic, Viashino Runner, Viashino Weaponsmith, Voice of Duty, Voice of Grace, Voice of Law, Voice of Reason, Weatherseed Elf, Weatherseed Faeries, Weatherseed Treefolk, Western Paladin, Whirlwind, Wild Colos, Wing Snare, Worn Powerstone, Yavimaya Hollow, Yavimaya Scion, Yavimaya Wurm, Zephid, Zephid's Embrace

**Small additions.** About Face, Absolute Grace, Absolute Law, Acidic Soil, Beast of Burden, Bedlam, Blanchwood Armor, Blood Vassal, Bloodshot Cyclops, Braidwood Sextant, Bravado, Brine Seer, Chimeric Staff, Cinder Seer, Citanul Hierophants, Confiscate, Congregate, Corrupt, Crop Rotation, Darkest Hour, Duress, Encroach, Eradicate, Faerie Conclave, Forbidding Watchtower, Gaea's Bounty, Gaea's Cradle, Ghitu Encampment, Goblin Masons, Goblin Matron, Greater Good, Ivy Seer, Jasmine Seer, Landslide, Last-Ditch Effort, Lurking Evil, Metalworker, Multani, Maro-Sorcerer, Nightshade Seer, Parasitic Bond, Persecute, Phyrexian Broodlings, Phyrexian Plaguelord, Phyrexian Tower, Priest of Titania, Quash, Radiant, Archangel, Rain of Filth, Raze, Reckless Abandon, Reprocess, Retaliation, Rofellos's Gift, Rofellos, Llanowar Emissary, Scent of Brine, Scent of Cinder, Scent of Ivy, Scent of Jasmine, Scent of Nightshade, Scour, Serra's Sanctum, Skirge Familiar, Sowing Salt, Spawning Pool, Splinter, Treefolk Seedlings, Treetop Village, Yavimaya Enchantress

**Echo.** Acridian, Albino Troll, Avalanche Riders, Bone Shredder, Citanul Centaurs, Cradle Guard, Crater Hellion, Deranged Hermit, Extruder, Ghitu Slinger, Goblin Marshal, Goblin Patrol, Goblin War Buggy, Herald of Serra, Hunting Moa, Karmic Guide, Keldon Champion, Keldon Vandals, Lightning Dragon, Multani's Acolyte, Pouncing Jaguar, Radiant's Dragoons, Raven Familiar, Ring of Gix, Shivan Raptor, Simian Grunts, Thran War Machine, Thran Weaponry, Ticking Gnomes, Urza's Blueprints, Viashino Outrider, Vug Lizard, Winding Wurm, Yavimaya Granger

**Cycling.** Blasted Landscape, Bloated Toad, Brand, Clear, Cloud of Faeries, Darkwatch Elves, Disciple of Grace, Disciple of Law, Drifting Djinn, Drifting Meadow, Expunge, Fend Off, Flame Jet, Fluctuator, Hush, Iron Will, Lay Waste, Lingering Mirage, Lull, Miscalculation, Pendrell Drake, Polluted Mire, Power Taint, Radiant's Judgment, Rapid Decay, Rebuild, Rejuvenate, Remote Isle, Repopulate, Rescind, Rune of Protection: Artifacts, Rune of Protection: Black, Rune of Protection: Blue, Rune of Protection: Green, Rune of Protection: Lands, Rune of Protection: Red, Rune of Protection: White, Sandbar Merfolk, Sandbar Serpent, Scrap, Shimmering Barrier, Sicken, Slippery Karst, Smoldering Crater, Swat, Unearth, Veiled Serpent, Wild Dogs

**Auras that come back.** Brilliant Halo, Cessation, Despondency, Fiery Mantle, Fortitude, Launch, Rancor, Sleeper's Guile, Slow Motion, Sluggishness

**Growing enchantments.** Discordant Dirge, Lilting Refrain, Midsummer Revel, Momentum, Recantation, Rumbling Crescendo, Serra's Hymn, Serra's Liturgy, Torch Song, Vile Requiem, War Dance

**Free spells.** Frantic Search, Great Whale, Palinchron, Peregrine Drake, Rewind, Snap, Treachery

**Sleeping enchantments.** Hidden Ancients, Hidden Gibbons, Hidden Guerrillas, Hidden Herd, Hidden Predators, Hidden Spider, Hidden Stag, Lurking Jackals, Lurking Skirge, Opal Acrolith, Opal Archangel, Opal Avenger, Opal Caryatid, Opal Champion, Opal Gargoyle, Opal Titan, Veil of Birds, Veiled Apparition, Veiled Crocodile, Veiled Sentry

**Code of their own.** Academy Rector, Academy Researchers, Angel's Trumpet, Angelic Chorus, Antagonism, Anthroplasm, Apprentice Necromancer, Arc Lightning, Arcane Laboratory, Archery Training, Argothian Elder, Argothian Wurm, Attunement, Aura Flux, Aura Thief, Back to Basics, Barrin's Codex, Barrin, Master Wizard, Bereavement, Blessed Reversal, Blizzard Elemental, Body Snatcher, Bouncing Beebles, Brass Secretary, Breach, Brink of Madness, Bubbling Beebles, Bubbling Muck, Bulwark, Burst of Energy, Caltrops, Carnival of Souls, Carpet of Flowers, Carrion Beetles, Catastrophe, Child of Gaea, Chime of Night, Citanul Flute, Claws of Gix, Colos Yearling, Compost, Contamination, Copper Gnomes, Covetous Dragon, Crawlspace, Crosswinds, Crystal Chimes, Curfew, Damping Engine, Defense Grid, Defense of the Heart, Delusions of Mediocrity, Destructive Urge, Diabolic Servitude, Disappear, Donate, Douse, Dromosaur, Dying Wail, Electryte, Elvish Piper, Emperor Crocodile, Endless Wurm, Endoskeleton, Energy Field, Engineered Plague, Exhaustion, Exhume, Exploration, Faith Healer, False Prophet, Falter, Fatigue, Fault Line, Fecundity, Fertile Ground, Festering Wound, Field Surgeon, Fledgling Osprey, Fleeting Image, Flesh Reaver, Flicker, Fodder Cannon, Fog Bank, Gamble, Gamekeeper, Gang of Elk, Gilded Drake, Goblin Cadets, Goblin Festival, Goblin Gardener, Goblin Lackey, Goblin Offensive, Goblin Welder, Grafted Skullcap, Greener Pastures, Harmonic Convergence, Hope and Glory, Hopping Automaton, Humble, Ill-Gotten Gains, Imaginary Pet, Impatience, Impending Disaster, Incendiary, Intrepid Hero, Iridescent Drake, Iron Maiden, Jhoira's Toolbox, Junk Diver, Karn, Silver Golem, King Crab, Lifeline, Lone Wolf, Lotus Blossom, Mana Leech, Mantis Engine, Mark of Fury, Marker Beetles, Martyr's Cause, Master Healer, Masticore, Meltdown, Mental Discipline, Metathran Elite, Metrognome, Mishra's Helix, Mobile Fort, Molten Hydra, Morphling, Multani's Presence, No Mercy, No Rest for the Wicked, Noetic Scales, Okk, Opalescence, Opposition, Oppression, Ostracize, Outmaneuver, Parch, Pariah, Path of Peace, Pattern of Rebirth, Pendrell Flux, Phyrexian Colossus, Phyrexian Negator, Phyrexian Processor, Phyrexian Reclamation, Plague Dogs, Planar Birth, Planar Collapse, Planar Void, Plow Under, Powder Keg, Private Research, Purging Scythe, Pyromancy, Quicksilver Amulet, Rayne, Academy Chancellor, Reclusive Wight, Redeem, Remembrance, Repercussion, Replenish, Rescue, Retromancer, Rivalry, Sanctimony, Sanctum Custodian, Sanctum Guardian, Scald, Scoria Wurm, Scrapheap, Seasoned Marshal, Second Chance, Serra Advocate, Serra Avatar, Shivan Gorge, Show and Tell, Sigil of Sleep, Sleeper Agent, Smokestack, Sneak Attack, Somnophore, Songstitcher, Soul Sculptor, Spined Fluke, Spire Owl, Sporogenesis, Spreading Algae, Stern Proctor, Storage Matrix, Subversion, Sulfuric Vapors, Sunder, Tainted Aether, Taunting Elf, Telepathic Spies, Temporal Adept, Temporal Aperture, Tethered Griffin, Tethered Skirge, Thorn Elemental, Thran Foundry, Thran Golem, Thran Lens, Thran Quarry, Thran Turbine, Tinker, Titania's Chosen, Tolarian Winds, Tragic Poet, Treacherous Link, Treefolk Mystic, Trumpet Blast, Turnabout, Twisted Experiment, Umbilicus, Unnerve, Urza's Armor, Urza's Incubator, Vampiric Embrace, Vebulid, Venomous Fangs, Vernal Bloom, Viashino Bey, Viashino Cutthroat, Viashino Sandscout, Viashino Sandswimmer, Victimize, Vigilant Drake, Voltaic Key, Wake of Destruction, Walking Sponge, Wall of Glare, Wall of Junk, Waylay, Wheel of Torture, Whetstone, Wildfire, Wirecat, Witch Engine, Wizard Mentor, Worship, Yavimaya Elder, Yawgmoth's Edict

**Need a decision.** Abundance, Defensive Formation, Scrying Glass, Telepathy
