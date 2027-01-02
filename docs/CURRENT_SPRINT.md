# Current Sprint — 2026-06-25

## Focus (priority order)

## Completed (2027-01-01)
- **Urza's block is complete** -- the last four cards (Abundance, Defensive Formation, Scrying Glass, Telepathy). Up next:
  the owner plays the Urza card tests.
- **Urza's block, step 4, artifacts and lands** -- 50 cards with rules of their own. The AI plays them. Up next: the
  four that needed a decision.
- **Urza's block, step 4, green** -- 31 cards with rules of their own. The AI plays them. Up next: artifacts, lands
  and multicolor (50), and the four that needed a decision.
- **Urza's block, step 4, red** -- 41 cards with rules of their own. The AI plays them. Up next: green (31), artifacts,
  lands and multicolor (50), and the four that needed a decision.
- **Urza's block, step 4, black** -- 40 cards with rules of their own. The AI plays them. Up next: red (41), green (31),
  artifacts, lands and multicolor (50), and the four that needed a decision.
- **Urza's block, step 4, blue** -- 49 cards with rules of their own. The AI plays them. Up next: black (40), red (41),
  green (31), artifacts, lands and multicolor (50), and the four that needed a decision.
- **Playtest notes** -- Slivers show the abilities they give each other; the Thopter token has its picture.
- **Urza's block, step 4, white** -- 36 cards with rules of their own. The AI plays them. Up next: blue (49), black (40),
  red (41), green (31), artifacts, lands and multicolor (50), and the four that needed a decision.
- **Urza's block, step 3** (`URZA_PLAN.md`) -- 48 cards: Auras that come back, verse and sleeping enchantments, and free
  spells. The AI plays them. Up next: step 4, the cards with code of their own and the four that needed a decision.
- **Urza's block, step 2** (`URZA_PLAN.md`) -- the 82 cards with cycling or echo. The AI cycles and pays echo. Up next:
  step 3, auras that come back, growing and sleeping enchantments and free spells (48 cards).

## Completed (2026-12-31)
- **Urza's block, step 1** (`URZA_PLAN.md`) -- the 150 data-only and 68 small cards are built, in `cardsUrza.js`, and
  the AI knows them. Up next: the owner plays the five card tests, then step 2, cycling and echo (82 cards).
- **Tempest, step 1, first part** (`TEMPEST_PLAN.md`) -- the 104 cards of the group "Data only" are built, in
  `cardsTempest.js`. 85 needed no change to the engine, and 19 share a few additions. The AI knows them all. Up next: the
  134 cards of "Small additions".
- **Tempest, step 1, instants and sorceries** -- 34 of the 134 cards of "Small additions": extra costs, groups, counted
  amounts, several targets, land searches and cards in graveyards. The AI tries a spell out before it casts it.
- **Tempest, step 1, activated abilities** -- 47 more of the 134: sacrifices, discards and life as a cost, and Auras and creatures
  that return to the hand.
- **Tempest, step 1, triggers and lasting effects** -- the last 53 of the 134, so all 238 cards of step 1 are built. Triggers can
  have a target. The Medallions, Chill, Choke, Hatred and Culling the Weak are in too.
- **Tempest, step 2** -- shadow, Slivers, Spikes, en-Kor and the two-color lands: 83 cards, so 321 of 589 are built. The AI uses them
  all. Premodern is a card pool for single duels and the sandbox, with the 14 draft decks that can be built so far. They have played each
  other. Up next: step 3, Buyback and the cards with code of their own.
- **Tempest, step 3, Buyback** -- 29 cards, so 350 of 589 are built. The player is asked whether to pay, and the AI pays when it can spare
  it. Up next: the 207 cards with code of their own, color by color.
- **Tempest, step 3, white** -- 27 cards with rules of their own, so 377 of 589 are built. The AI plays all of them.
- **Tempest, step 3, blue** -- 36 cards with rules of their own, so 413 of 589 are built. The AI plays them, and pays for its attackers under
  Propaganda. Three card tests in the sandbox.
- **Tempest, step 3, black** -- 34 cards with rules of their own, so 447 of 589 are built. The AI plays them. Amounts are chosen with a
  slider. Three card tests in the sandbox.
- **Tempest, step 3, red** -- 35 cards with rules of their own, so 482 of 589 are built. The AI plays them. Every coin flip in the
  game is now shown. Four card tests in the sandbox.
- **Tempest, step 3, green** -- 38 cards with rules of their own, so 520 of 589 are built. The AI uses them. Three card tests in the
  sandbox.
- **Tempest, step 3, artifacts, lands and multicolor** -- 37 cards, so 557 of 589 are built, which ends step 3. The AI uses them. Four
  card tests in the sandbox. Up next: step 4, Licids, Oaths and Keepers, and the ten cards of section 4.
- **Tempest, step 4** -- Licids, Oaths, Keepers and the ten cards of section 4: 32 cards, so all 589 are built. Booby Trap has a
  search box for card names. Six card tests in the sandbox. Up next: the owner plays the card tests, then enemy decks, starting
  decks, themes and prizes for Premodern.
- **Rules, targets and libraries** (`MECHANICS_INDEX.md`, TEMPEST-NOTES-3) -- fifteen notes of the owner: Premodern plays by Modern rules,
  searches show the whole library, both graveyards are one button apart, auto-pass can be turned off, targets stand out, and Force of
  Nature has an entrance.
- **Choices and wording** (`MECHANICS_INDEX.md`, TEMPEST-NOTES-2) -- the player picks the land for Exalted Dragon and Rampant Growth, and
  prompts and buttons use Magic's own terms.
- **The owner's notes on the card tests** (`MECHANICS_INDEX.md`, TEMPEST-NOTES-1) -- texts for Auras, priority after a creature enters,
  the AI and Pacifism, a list that scrolls, and Serra Angel's hair.
- **The owner's first Spectral Ascent** -- acts have eight steps instead of five, with a camp on the way. Basic lands can be added
  and taken out one by one. Lighter decks for Sylvara, Mortis, Karag and Delenia, and a third less
  life for Mortis and Karag. A creature shows abilities that it has
  gained permanently, such as defender from Medusa. Karag's
  Inferno hurts only the player. Tadpole, Caterpillar and their backs have pictures. Caterpillar is 3/3 and Moth a white
  2/2, as on the card, and not the other way round. Black's first deck always has 3 bats, not 6.
- **Spectral Chaos, part 6** (`SPECTRAL_CHAOS_WORLD_PLAN.md`) -- campaigns and Ascents offer the set. That finishes the plan.
- **Spectral Chaos, part 4** (`SPECTRAL_CHAOS_WORLD_PLAN.md`) -- single duels and the sandbox ask "Which cards?" first, and
  then have only the decks and cards of that set.
- **Spectral Chaos, part 3** (`SPECTRAL_CHAOS_WORLD_PLAN.md`) -- starting decks without cards that do nothing alone, 15
  themes for the Ascent, a second color after the first mage, the Nine Treasures, two quest prizes, and very rare cards.
  Best scores and ascension levels are kept for each card set.
- **A round of priority for each thing on the stack** (Godot) -- Continue hands priority to the opponent, and if they add
  nothing, only the top of the stack resolves. If more waits, the player can add to it, first on their own turn and after
  the opponent on theirs. It doesn't stop if they have nothing to play, or if only triggers are left.
- **The AI changes numbers on the stack** -- it answers a spell with Negate or Numerical Hack, also one of its own, when
  that kills a creature, turns a fight around or wins the duel.
- **Number changes, stage 3** -- 39 instants and sorceries take a changed number on the stack: damage, cards drawn, life
  and boosts. SYSTEMS Section 37 lists what stays as printed. A changed spell reads as printed again in the graveyard.
- **Third playtest notes** -- Numerical Hack changes the number that Some Enchanted Evening shows; permanents that a
  card asks about, such as what Smoke untaps or The Abyss takes, are picked on the battlefield (`onTable` on a choice).
  What a spell would tap glows gold while the player holds or aims it (`pays` on a play option).

## Completed (2026-12-30)
- **Number changes, stage 2, the rest** -- 39 more enchantments take a changed number (activated abilities, costs,
  counts and limits), 103 of 123 in all. SYSTEMS Section 37 lists what stays as printed.
- **Number changes, stage 2, first part** -- 37 more enchantments take a changed number: the static bonuses and most
  damage and life gain (SYSTEMS Section 37). The rest, mostly costs, counts and activated abilities, are still to do.
- **Second notes from the card tests** (Godot) -- holding Ctrl or the right trigger while playing keeps priority, so a
  spell can be aimed at your own. A card whose text is changed is painted with the new text, and a card with new art is
  painted again. Moxes tap by hand. Mana Short stops the game in the opponent's upkeep. The AI keeps Wrath of God
  until it gains about two creatures, unless it is under pressure. The card tests are against the goblins.
- **Negate, Numerical Hack and Some Enchanted Evening**, stage 1 of 3 -- they change the numbers that are data, among
  them 27 of the 125 enchantments with numbers (SYSTEMS Section 37). Battle Swap aims at the right creatures again.
- **Card scripts, the pilot** (`CARD_SCRIPT_LAYER_PROPOSAL.md`, Phase 1) -- spells and abilities can be written as
  steps in the card's data (SYSTEMS Section 36). Eleven new Premodern cards need only data. No card set deals them yet.
- **Card tests and the first notes from them** (Godot) -- the sandbox has tests of chosen cards. Both players can act
  between first strike damage and the rest (SYSTEMS 5.3). A boost says how long it lasts. The AI attacks with Pit Imp
  when it can pay to give it power, and holds Mogg Fanatic for a better moment.

## Completed (2026-12-29)
- **Third round of playtest requests** (Godot, the owner's reports) --
  - Crusade, Call from the Grave, Aswan Jaguar, Cleanse and Pradesh Gypsies have the art of their first printing.
  - The Reef Dancer looks about, weaves and beats her tail harder. The deck page starts on its first card.
  - Towns sell each card once until they restock, the black market has rares of its own, and towns lie further apart. SYSTEMS Section 34.6.
  - Enemy decks have about half as much burn, with creatures in its place (`cards.js`, approved by the owner).
  - Paying for a spell no longer taps a land with Wild Growth when a plain one will do.
  - Land Tax and Untamed Wilds let the player pick the basic land. With one kind left, Land Tax asks once.
  - Enemies ramp up with the dungeons and castles entered, through the nine levels of the 1997 game. SYSTEMS Section 34.3.
  - The four genies and five dragons of those levels have their own animated models.
  - Manual tapping works with the gamepad. `--by-hand` checks it.
  - Eight enemy decks follow their 1997 originals (the Reef Dancer the Seer, the Goblin Raider the Sorceress), and minions,
    inn guests and the thief play the enemy decks.
  - The Power Nine cost 500 on the black market. Spectral Chaos enemy decks have half as much burn too.
- **More creatures in campaign starting decks** (the owner's request) -- 55% of each color's spells are creatures that can attack, two thirds of them cheap. About 10% of the spells are artifacts, which before almost never came up. SYSTEMS Section 33.5. The Ascent's deck already had a fixed number.
- **Fixed: a lost duel could not be left** (Godot) -- the darkness of the defeat was drawn over the button. The button now stands in the middle.
- **Food to buy, roads, amulet trading and three decks** (Godot, the owner's request) -- SYSTEMS Section 34.5.
- **Dungeon fortune spots and riddles** (Godot, the owner's request) -- SYSTEMS Section 34.8.
- **Draining the mages, and mana links for the player** (Godot, the owner's request) -- SYSTEMS Section 34.5.
- **Dungeon guards give chase** (Godot, the owner's report) -- they can't be walked around. SYSTEMS Section 34.8.
- **A larger land** (Godot, the owner's request) -- 96 by 60 for new campaigns, twice the places, richer finds further out. SYSTEMS Section 34.2.
- **Second round of playtest requests** (Godot) -- art from the first printing; fighters no longer lie over each other; trample and divided damage animate; larger card text; a map of the land on M.
- **Playtest requests** (Godot) -- tap mana by hand, with a setting; attack buttons swapped; 5 campaign saves; counters on cards and what changes them on hover; enchanted cards are not covered; the deck in towns and on Tab.
- **DuelCore.js is being split** -- most of it is now in `src/engine/core/`, by job, and `DuelCore.js` went from 16,709 to 8,000 lines. The owner approved stages 1 to 4 of `docs/DUELCORE_SPLIT_PLAN.md`, and `layers.js`.
- **Fixed a rare crash** -- a permanent with custom code (Rock Hydra) that resolved without reaching the battlefield stopped the duel.

## Completed (2026-12-28)
- **Spectral Chaos has enemies and pictures** -- approved by the owner, with `cards.js`. 32 decks, Chaotic ones for every third dungeon guard, and card art that ships with the game, with RagingRiver's permission. Single duels offer the decks. SYSTEMS Section 8.5.
- **The player picks what to trade** -- card shops take the commons or uncommons the player chooses, not the first ones.
- **Lands to collect** -- asked for by the owner. Card shops sell the basic land of their town, and one time in three a land for two colors. Such lands are also one in ten rewards on the map. In the Ascent, "Balance lands" is free. SYSTEMS Sections 34.6 and 35.3.
- **The first 418 cards of Spectral Chaos** -- with the rules that several cards share, such as Chaotic and creatures that need a certain land to attack. The owner approved `cards.js` and `DuelCore.js` for it. The set stays hidden until it has enemy decks. SYSTEMS Section 8.5.
  - The AI plays all of them, but has little use for Copy Spell and Wild Joker. It copies only spells that draw cards, take a turn or make the other side discard, and the set has none of those so far. 290 duels with random decks of the set ran to their end without an error or a refused action.
  - They have no pictures yet, and never get one from Scryfall, where another card may have the same name.
  - Recurring Nightmare and Homesickness came second, once the owner had approved `layers.js`, `AI.js` and `DuelCore.js` for them. The AI now also counts the mana of Wildfire, and plays another land when it controls a Fen already.
  - The white cards came third: 28 of the 38 that were missing. The owner approved `DuelCore.js`, `layers.js` and `AI.js` for them. The other 10 needed new rules. The owner agreed to the proposed ones, and they are built too, so all 50 white cards are in.
  - Blue came next: 18 of the 33 that were missing, with the owner's approval for `DuelCore.js`, `layers.js` and `AI.js`. Power Sink and Spell Blast are the same as in Classic, 5 are among the hard ones, and 8 needed new rules. The owner agreed to the proposed ones, and they are built too. Only the 5 hard ones are missing: Negate, Numerical Hack, Pipe, Mimic and Enqueue.
  - Tadpole is the first card with two sides. In the Godot duel it turns over where it lies, and a look at the card up close shows both sides.
  - Of the 33 black cards that were missing, 28 are built. The owner approved `DuelCore.js`, `layers.js` and `AI.js` for them. The owner agreed to the rules proposed for 4 more, and they are built too. Only Elric's Oath is missing, which comes with the hard ones. 183 duels with random black decks ran to their end without an error or a refused action.
  - Of the 36 red cards that were missing, 25 are built. The owner approved `DuelCore.js`, `layers.js` and `AI.js` for them. The owner agreed to the rules proposed for 10 more, and they are built too. Only Polymorph is missing, which comes with the hard ones. 342 duels with random red decks ran to their end without an error or a refused action.
  - Of the 31 green cards that were missing, 21 are built. The owner approved `DuelCore.js`, `layers.js` and `AI.js` for them. The owner agreed to the rules proposed for 9 more, and they are built too. Only Some Enchanted Evening is missing, which comes with the hard ones. 132 duels with random green decks ran to their end without an error or a refused action.
  - Of the 120 multicolor cards that were missing, the 47 that fit the existing rules are built. The owner approved `DuelCore.js`, `layers.js` and `AI.js` for them. 233 duels with random decks of two colors ran to their end without an error or a refused action.
  - The owner agreed to the rules for the last 136 cards, and to changes in `DuelCore.js`, `layers.js` and `AI.js` for them. The 56 that need no decision are built, 51 that change the rules for everybody or ask for a choice, and the 26 hard ones. Negate, Numerical Hack and Some Enchanted Evening wait for the card scripts. Duels with random decks of two to five colors found a crash in the duel log and a payment that failed with Waterfall on Undiscovered Country. Both are fixed, and the last 121 duels ran to their end without an error or a refused action.
  - Fixed: the AI didn't know that Arbez lets its white lands make black mana, and the other way round (`colorsOf` in `AI.js`).
  - Fixed: if a spell such as Earthquake or Psionic Blast killed both players, the first one to be hit lost. The duel is a draw now, for every card that hits both at once (`allAtOnce` in `DuelCore.js`, approved by the owner).
  - Fixed: a "Chaotic Sorcery" didn't count as a sorcery. Chaotic is a supertype like Legendary. The duel view had the same mistake with lands, so playing a legendary land such as Karakas didn't show as a land drop.
  - Fixed: after Deep Water or Great Flood the AI still planned with the usual colors of its lands, although they all make blue mana that turn (`colorsOf` in `AI.js`, approved by the owner).
  - Fixed: the AI cast Nightmare without a Swamp, and others whose size is counted, although they die at once.
  - Fixed: the AI set mana aside for a card whose color it couldn't make next to the others, so it could hold back something that it could pay for. It now picks only cards that its lands can pay for together (`selectBestCards` in `AI.js`, approved by the owner).
  - Fixed: Consecrate Land in Classic didn't protect its land from being destroyed. Its entry in `cards.js` said `indestructible:true`, which nothing reads.
  - Fixed: the Godot duel didn't ask for X if a creature had an ability of its own next to one with X. It now asks once the player has picked the ability.
  - Coral Reef, Archangel, Wildfire and Enrage share their names with other cards of Premodern, so their ids end in `_spectral` now.
  - Fixed: CAST_SPELL treated what Clone, Vesuvan Doppelganger and Copy Artifact copy as a target, so the two blue creature copiers couldn't copy a creature with protection from blue, for example one with a Blue Ward. The Godot duel and the AI left it out as well.
  - The AI casts Dance of Many and Oubliette now. Its rules for them were among the instants and sorceries, where it never looked for an enchantment. For Dance of Many it wants a creature worth {U}{U} every turn, and only one at a time.
- **Tests that search the source code for text, and repeated tests, are gone** -- 15 in all, at the owner's request. `docs/TEST_AUDIT_LOG.md` says what covers each rule. New cards get fewer tests: one for each new rule, and one shared test for simple cards.
- **Tests that failed for no reason are gone** -- so are all tests of the web version and of Learn Mode, because neither will be kept (owner's wish). No test is expected to fail any more. `docs/TEST_AUDIT_LOG.md` has the list.
  - Checks for both: the whole Vitest suite 3187 passed, 0 failed. C# 174 passed. Three duels with cards of the set by mouse and gamepad and `--engine-check` exit 0, and a picture was looked at.
- **Three small fixes before the next version**, all asked for by the owner:
  - The AI looks at the player's blockers when it picks sides at Raging River. On 1,500 random boards it finds all 255 attacks that must kill (148 before), and the player's best blocks cost it about half as much. The owner asked for the edit to `AI.js` (`chooseRiverSides`).
  - During a fight at Raging River, "Left side" or "Right side" stands on each attacker and on each creature that was divided (`river` in `duelView.js`, `CardNode.cs`).
  - The opponent's lands keep to the right of a dungeon rule's text (`Board.LayLands`).
  - Checks: Vitest `(engine || overworld) && !learn` 3161 passed, 1 failed: PROT-20 (a known Windows failure). C# 174 passed. Duels with Raging River and with a dungeon rule by mouse and gamepad exit 0, and pictures were looked at.
  - Then two more at Raging River: when the AI divides its creatures, it no longer counts its lands and tapped creatures, so both sides get guards (`chooseRiverDivide` in `AI.js`, approved by the owner). And the panel for choices measures its buttons, so long card names no longer hide the second one (`Hud.Choose`). Checks: Vitest 3162 passed besides PROT-20, C# 174 passed, a duel by mouse and by gamepad and `--engine-check` exit 0, and pictures were looked at.
- **A plan for card sets** -- the owner wants Classic, Premodern and Spectral Chaos to choose from instead of rule sets, each standing alone. `docs/CARD_SETS_PLAN.md` compares the work: Spectral Chaos and Premodern are about equally hard for each card, and Premodern has 11 times as many.
- **The groundwork for card sets** -- step 1 of that plan, approved by the owner, with `cards.js`. Classic is now exactly the 901 cards of the original game and its expansions, and it brings the Classic rules. `src/data/cardSets.js`, SYSTEMS Section 8.4.
  - 7 cards are no longer handed out: Phantom Warrior, Glacial Wall, Stromgald Cabal, Fyndhorn Elves, Dark Banishing, Consume Spirit and Lava Axe. Six decks, black's first Ascent deck and three themes have others instead.
  - Rules can't be chosen separately any more. Old campaigns and Ascents keep the rules and the cards they have.
  - The question "Which cards?" appears once there is a second set. It was tried with a stand-in.
  - Black's first Ascent deck won 53 of 88 duels with Drain Life, and 54 of 88 with Dark Banishing as before.
  - `AI.sim.test.js` "is deterministic" fails now and then. It did before, in 2 of 10 runs, because the AI draws from `Math.random` there without a seed.
  - Checks: Vitest `(engine || overworld || premodern) && !learn` 3184 passed besides PROT-20, C# 174 passed. `--walk=check`, `--ascent=check`, `--engine-check`, duels by mouse and gamepad with changed decks, and `--tour` with seeds 7, 14 and 21 exit 0. The tour now leaves a place beside the start by itself. It failed once with seed 7 while searching the deck and passed the other four times. The cause is not known.
- **The map, towns, dungeons and castles have music** -- 35 pieces that the owner listened to and chose: 11 for the map and the Ascent, 10 for towns, 3 for towns that a mage holds, 5 for dungeons, and 6 for the castles. Each place plays its own in a random order, with 25 seconds of quiet after each piece. Back from a duel or a town, the piece goes on where it was. This is the last of the three steps the owner agreed to. `godot/Scripts/Sound/Sounds.Score.cs`, `SCORES` in `tools/sounds/make.py`, `godot/Music/SOURCES.md`.
  - The credits have 15 more names, so the page now rolls by itself, and scrolls with the stick, the arrow keys and the wheel (owner's wish).
  - The music beside the pack grows by 49 MB. It is downloaded once, and not again with an update.
  - Checks: C# 174 passed. `--walk=check` (now fails without music on the map) with seeds 7, 11, 12, 14 and 22, `--tour` (now scrolls the credits to their end) with seeds 7 and 21, `--ascent=check` and a duel exit 0, and so do a walk, a tour, the Ascent, a duel and `--engine-check` in an exported Windows build. A probe went through all five places, and a recorded walk peaks at 0.20 without clipping. `--tour` with seed 3 fails, because it cannot get through the wish "Forget 2 cards"; that is the check's own weakness and is not fixed. Not run: Vitest, because nothing in `src` changed, and a Steam Deck.
- **The map, towns, dungeons, the Ascent and the menus have sound** -- 23 effects: steps by the ground, buttons, pages, doors, coins, chests, and bells when a mage attacks a town or a town is free. Around the player are birds, wind, waves, crickets or a cave, seven quiet loops that turn into each other and stop for duels. The title screen has the sea. This is the second of three steps the owner agreed to. `godot/Scripts/Sound/TravelSounds.cs`, `Sounds.Surround`, `AIRS` in `tools/sounds/make.py`.
  - Seven more people are in the credits. All recordings are CC0. The surroundings are 2.9 MB beside the pack.
  - All effects are loaded when the game starts. A button on the update page also has a sound, and nothing can be loaded there once an update is in place.
  - Checks: `--walk=check` (now fails if a sound has no file, or a chest, siege, freed town, gem or night's rest is not heard), `--tour` (now fails if the credits do not fit on the screen, which they first did not), `--ascent=check`, `--engine-check` and duels exit 0, also in an exported Windows build. C# 174 passed. A recorded walk peaks at 0.18 without clipping, with the surroundings around -42 dB. Nobody has listened to it yet. Not run: Vitest, because nothing in `src` changed, and a Steam Deck.
- **The menu opens in towns** -- it did nothing while any window was open, and a town is one. Now the Menu button and the gamepad's Start open it over every window, on the map and in the Ascent. It offers "Carry on", "Settings" and "Save and leave", and the window waits below. A campaign that was left in a town continues in that town. Escape still leaves the town. The widest windows, like the deck and the card shop, cover the button, and there only Start works. The owner ran into it. `MapScene.OpenMenu`, `MapHud.OpenMenu`, `WindowPanel.Locked`.
- **Credits on the title screen** -- everybody who made a sound or a piece of music, by name. The export stops if somebody in the `SOURCES.md` lists is missing there. The owner asked for it. `godot/Scripts/Title/CreditsPanel.cs`, `scripts/godot-licenses.mjs`.
- **Three more pieces for ordinary duels** -- Battle Theme A, QaziJamJam and A Knight's Challenge, which the owner liked too. That makes five, and never the same twice in a row. The music beside the pack is now 11 MB.
  - Checks for all three: C# 174 passed. `--walk=check` (now opens the menu in each town by mouse and gamepad, leaves from inside a town, and comes back into it), `--tour` (now opens the credits, and the menu over a window of the Ascent), `--ascent=check`, `--engine-check` and duels by mouse and gamepad exit 0, and so do the walk, the tour, the engine check and a duel in an exported Windows build. The credits, the title screen and the menu in a town were looked at. The beat goes on where the new pieces start over. Not run: Vitest, because nothing in `src` changed, and a Steam Deck.
- **Duels have sound and battle music** -- 31 effects in 59 variants. Routine plays are barely heard, and only big moments are loud. Ordinary duels have one of several pieces, the mages and their castles have their own, and winning and losing have one each. The settings have a volume each for sound and music. The game is silent while its window is in the background. The owner asked for it. `godot/Scripts/Sound/Sounds.cs`, `tools/sounds/make.py`, and `SOURCES.md` in `godot/Sounds` and `godot/Music`.
  - The pack grows by 0.8 MB. The 4.4 MB of music lie beside it, so an update downloads them only once.
  - Checks: C# 174 passed. `--engine-check`, `--walk=check`, `--tour`, `--ascent=check` and 12 duels by mouse and gamepad exit 0, and so do two duels and `--engine-check` in an exported Windows build. In a recorded duel nothing clips. The owner listened to all of it and likes it. Not run: Vitest, because nothing in `src` changed, and a Steam Deck.

## Completed (2026-12-27)
- **Version 0.4.5 of the Godot game** -- Everything since 0.4.4: the six dungeon rules, large hands that stay in reach, symbols for all mana, and an AI that plays Raging River and plans around Kismet. Published 2026-12-28.
  - Checks: a copy of the published 0.4.4 updated itself to 0.4.5 with every file right, and another went back to 0.4.4. The updated copy passed `--engine-check`, `--walk=check` twice (once into a Power Struggle dungeon), `--ascent=check`, five of `--tour`, and 7 duels by mouse and gamepad. One of those was in a window and was looked at. C# 174 passed. Vitest `(engine || overworld) && !learn` 3157 passed, 1 failed: PROT-20 (a known Windows failure). The build for the Steam Deck was only compared with its zip. Not tried on a Steam Deck.
  - Left alone: the opponent's leftmost land can lie partly behind the text of a dungeon's rule.
- **The AI casts Raging River and plans around Kismet** -- It casts Raging River once it has two creatures. Against Kismet it no longer counts mana from the land or Mox it is about to play, and keeps Ball Lightning. The owner approved the edits to `AI.js`.
  - Checks: 255 random duels with both cards, and 202 with random cards, without an error. The AI cast Raging River 185 times, and nothing it tried under Kismet was refused. C# 174 passed. Vitest `(engine || overworld) && !learn` 3157 passed, 1 failed: PROT-20 (a known Windows failure). `--engine-check` and `--autoplay` by mouse and pad exit 0.
  - Left alone: the AI spreads its attackers over both sides of the river without looking at the piles.
- **Raging River in the AI's hands** -- a duel stopped with an error when the AI attacked with its own Raging River in play. Now the player divides their creatures, one question each, and the AI picks a side for each attacker (`duelFlow.js`).
  - Checks: 483 random duels with Raging River in both decks without an error. Vitest `(engine || overworld) && !learn` 3153 passed, 1 failed: PROT-20 (a known Windows failure).
- **Power Struggle, the sixth dungeon rule** -- in each upkeep, the active player exchanges a random artifact, creature or land for one of the opponent's of the same type, like the card of that name. The owner chose the card's own effect over a swap between hands. In Godot, two exchanged permanents now cross the table together. See `docs/SYSTEMS.md`, Section 9.5.
  - Balance: 690 simulated duels with the rule and 690 without. Both last about 20 turns. BLACK_REANIMATOR drops from 57% to 33% wins and BLUE_CONTROL from 51% to 34%. ARTIFACT_CONTROL gains most, from 39% to 51%.
  - Checks: C# 174 passed. Vitest `(engine || overworld) && !learn` 3151 passed, 1 failed: PROT-20 (a known Windows failure). `--engine-check`, `--walk=check` (also into a dungeon with the rule), `--tour`, `--ascent=check` and `--autoplay` by mouse and pad under the rule exit 0. Not run: Playwright, `test:audit`, a Steam Deck.
- **Dungeons have their rules** -- five of the six rules in the map data work now, for both players in every duel of the dungeon: Silence, Overload, Eternal Twilight, Mana Surge and Cursed Ground. Saved campaigns have them too. The window at the entrance, the one before each duel and the corner of the table say what the rule is. Power Struggle followed, see above. The owner approved the rules and the edits to `DuelCore.js` and `AI.js`. See `docs/SYSTEMS.md`, Section 9.5, and `docs/MECHANICS_INDEX.md`, DUNGEON-RULES-1.
  - Balance: the computer played both sides of 1,326 duels among the nine dungeon decks, 221 for each rule and 221 without one. Only BLUE_CONTROL suffers clearly: it won 16% in Silence and 40% without a rule. Each number is from about 42 duels, so expect 15 points either way.
  - `--dungeon=SILENCE` starts a duel in Godot with a rule.
  - Checks: C# 174 passed. Vitest `(engine || overworld) && !learn` 3145 passed, 1 failed: PROT-20 (a known Windows failure). `--engine-check`, `--walk=check`, `--tour` and `--ascent=check` exit 0, and so does `--autoplay` by mouse or pad under each rule. `--walk=check` also went from the entrance of a dungeon with Silence into its first duel. About 1,500 duels of random play under the rules without an error. Not run: Playwright, `test:audit`, a Steam Deck.
- **Blue, black, green and colorless mana have symbols** -- a drop, a skull, a tree and a diamond. They were the letters U, B, G and C, because only white and red had a drawing. In costs, rules text, the mana pool and the color buttons. The owner ran into it. `Painter.Pip` in `CardFaces.cs`. `FaceStore.Look` is 2, so saved cards are painted again from the saved art.
  - Checks: looked at painted cards of every color. The duels, `--ascent=check` and `--tour` below exit 0 with it.
- **Moving the mouse along the hand raises every card** -- from 8 cards on, moving to the right skipped some, and in a hand of 20 it raised only 5. The mouse now goes by where the cards lie at rest (`CardNode.Rest`), not by the raised one. The owner asked for it.
  - Checks: `MouseCheck` moves along the hand both ways, once for each size, and fails if a card doesn't rise in its turn. It did with 8 cards and more before. Hands of 2 to 20 pass, on 16:10, 16:9 and 4:3 screens.
- **Cards in the hand rise again after a land is dragged into play** -- the land still counted as held, so no card rose under the mouse until a spell was cast. `Board.Put` lets go of a card that changes zones. The owner asked for it.
  - Checks: `MouseCheck` now fails if a card of the hand doesn't rise when it is pointed at, and did without the fix. The duels, `--ascent=check` and `--tour` below exit 0 with it.
- **No card of the hand lies behind the "End turn" button** -- it covered the right end of the hand and took the clicks, from an opening hand of 7 on. The hand now ends beside the buttons, on every screen shape, and moves to the left of the middle only when it needs to. The raised card stays clear of them too, and of the player's graveyard. The owner ran into it. `LayHand` and `Room` in `Board.cs`, `Hud.ActionsWide`.
  - Checks: `MouseCheck` and `PadCheck` fail if a card of the hand belongs behind a button or beside the screen. They did with the old layout. Now 23 duels by mouse and gamepad exit 0, with up to 20 cards, on 16:10, 16:9 and 4:3 screens, and so do `--ascent=check` and `--tour`. Not run: C# and Vitest, because nothing in `Core` or `src` changed.
- **Every card of a large hand stays on the screen** -- from 13 cards on, the outer ones sank below it and couldn't be played with the mouse. The arc now follows how far a card is from the middle, not how many cards are between. Hands of up to 6 keep the arc they had. `LayHand` in `Board.cs`.
  - Checks: `MouseCheck` looks for a spot of the card that shows, starting from the table, and fails if there is none. It has the screen shape of a Steam Deck too, or `--shape`. With the old arc it fails with 13, 16 and 20 cards. Now 13 duels by mouse and 7 by gamepad exit 0, with up to 20 cards, on 16:10 and 16:9 screens. Not run: C# and Vitest, because nothing in `Core` or `src` changed.

## Completed (2026-12-26)
- **Version 0.4.4 of the Godot game** -- Everything since 0.4.3: towns to walk into and what happens in them, opponents at the table, enemy decks close to the original game's, a smarter AI, dividing combat damage, and all 901 cards of the pool.
  - Checked before publishing: a copy of the published 0.4.3 updated itself to 0.4.4 with every file right, and passed `--engine-check`, `--walk=check`, `--ascent=check`, `--tour` and duels by mouse and gamepad. `--tour` failed 1 time in 5: it read the deck window at a moment when that was closed, so the check looks at fault and not the game. A draw, a band of legends, Word of Command, a face-down creature and Shahrazad were looked at on screen. Not tried on a Steam Deck.
  - Fixed on the way: a land without a mana symbol in its text, such as Unholy Citadel, was painted with the text of a basic land.
- **All 901 cards of the pool are in the game** -- 164 were missing. The AI plays all of them, and Godot shows what is new about them: revealed cards, bands of a kind, a draw, face-down creatures and the game within the game of Shahrazad. The owner asked for it. See `docs/MECHANICS_INDEX.md`, CARDS-MISSING-1, also for what is simplified.
  - Checks: C# 173 passed. Vitest `(engine || overworld) && !learn` 3082 passed, 3 failed: PROT-20 (a known Windows failure), and "same journey" and an Ascent theme test on their time limit while the PC was busy (both pass alone). `--engine-check` and `--autoplay` by mouse and pad exit 0. 1,000 simulated duels with the new cards without an error. Texts, costs and sizes compared with the pool file. Not run: Learn Mode, Playwright, `test:audit`, a Steam Deck.
- **The D-pad follows the rows in duels** -- pressing toward a card now always gets there. Before, it failed for 15% of all pairs of cards in 12 duels (18,086 of 119,986 ways), often in a circle. No card was out of reach by another way or by L1 and R1. `Toward` in `PlayerInput.Pad.cs`.
  - Checks: `PadCheck` tries every way at every decision and stops at the first that fails. 48 duels by gamepad on 16:10 and 16:9 screens, 848,076 ways, none failed. `--autoplay=mouse`, `--ascent=check` and `--give-up=main` exit 0. `PadCheck` no longer trips over a mulligan as its first answer, which was its own mistake. Not run: C# and Vitest, because nothing in `Core` or `src` changed.
- **The damage screen for every attacker with a choice** -- the player also divides the damage of attackers with several blockers or trample, up to the opponent. It starts with the usual division. The AI chooses for its attackers too. The owner asked for it. See `docs/SYSTEMS.md`, Section 5.4.
  - Checks: C# 170 passed. Vitest `(engine || overworld) && !learn` 2852 passed, the same 2 failed as below. `--engine-check` exits 0, and so do 9 duels by `--autoplay` with mouse and pad. 258 simulated duels among the 20 enemy decks without an error. Not run: Learn Mode (the owner is going to remove it), so its lessons with several blockers may stop at the new question. Playwright and `test:audit` neither.
- **Banding by the printed rules, and a screen to divide damage** -- whoever divides the damage may put all of it on one creature, and the player does that with less and more for each card. The AI forms bands to protect its best attacker. The owner asked for the rules and the screen. See `docs/SYSTEMS.md`, Section 5.4, and `docs/MECHANICS_INDEX.md`.
  - Checks: C# 170 passed. Vitest `engine || overworld` 2843 passed, 2 failed: PROT-20 (a known Windows failure), and "same journey" on its time limit (it passes alone). `--engine-check` and `--autoplay` by mouse and pad exit 0, also with damage to divide. Decks with banding won 315 of 512 duels, and 294 of 497 before the AI formed more bands. Vitest `learn` 236 passed, 1 failed: a date test that expects the PC to be on UTC (it passes with `TZ=UTC`). Not run: Playwright, `test:audit`.
- **Helm of Chatzuk, the Laces, Jade Monolith, Candelabra of Tawnos and Hurr Jackal** -- the AI can use them. Helm of Chatzuk and Lifelace are back in the Goblin Raider's and the Summoner's deck. See `docs/MECHANICS_INDEX.md`, AI-CARDS-1.
  - Checks: C# 170 passed. Vitest `engine || overworld` 2828 passed, 2 failed: PROT-20 (a known Windows failure), and "same journey" on its time limit while the PC was busy (it passes alone). `--engine-check` and `--autoplay` by mouse and pad exit 0, before Hurr Jackal was added. Not run: Playwright, `test:audit`.
- **Ball Lightning leaves on time** -- it is sacrificed at the beginning of the end step, as printed, and the AI plays it for that one attack. The owner asked for it. See `docs/MECHANICS_INDEX.md`, AI-CARDS-1.
- **The AI knows more cards, and the enemies have decks close to the original game's** -- see `docs/MECHANICS_INDEX.md`, AI-CARDS-1. The 15 map enemies and 5 henchmen each have their own deck. The owner approved the
  edits to the protected files.
  - Balance: the computer played every enemy deck against the five mage decks, which a simple script played, at 20 life each. With the original lists it won 15% before the AI work and 22% after. The final decks
    won 35% (tier 1), 48% (tier 2), 49% (tier 3) and 50% (henchmen) of 361 duels. That is about 95 duels each, so expect 10 points either way. The 8 decks the enemies had before went from 49% to 59% with the same AI. The mages play better too.
  - Where you pick a deck, you now see one color at a time, and the buttons have the color of the deck (`ColorTabs.cs`). L1 and R1 change the color on a gamepad.
  - Checks: C# 170 passed. Vitest `engine || overworld` 2818 passed, 2 failed: PROT-20 (a known Windows failure), and "same journey" on its time limit while the PC was busy (it passes alone).
    `--engine-check`, `--tour`, and `--autoplay` by mouse and pad exit 0 with the final code, `--walk=check` and `--ascent=check` before the last deck changes and the color row. Not run: Playwright, `test:audit`, a Steam Deck.
- **New things to do in towns** -- Godot only. Guests at the inn play for a bet, innkeepers tell rumors, each shop has a color it sells cheaper, and some visits bring a market day, a feast or a thief. The owner approved
  the rules and starting numbers (`docs/SYSTEMS.md`, Section 34.6). The square shows market stalls or garlands on such a day. Duels at the inn have a taproom as their battlefield (`INN`, `godot/Models/Inn`).
  The six guests and the thief are people with models of their own, because the owner wants no models of map enemies in towns. So each mage also has a soldier of their own now, who guards a town they hold and
  stands at the table in the fight for it (`Opponent.NameOf`).
  - Balance: a simple script with starting decks won 38 of 144 duels against the guests, from 1 of 24 against GREEN_STOMPY to 12 of 24 against the tier 1 deck. It plays badly, so this only compares the
    guests with each other. The numbers are as proposed.
  - Checks: C# 130 passed. Vitest `engine || overworld` 2631 passed, 1 failed (PROT-20, fails on Windows before this change too). `--engine-check`, `--walk=check` with seeds 7 and 9, `--tour`, `--ascent=check` and
    `--autoplay` by mouse and pad exit 0. Not run: Playwright, `test:audit`, a Steam Deck.

## Completed (2026-12-25)
- **Towns to walk into** -- Godot only. A town opens as a 3D square (`TownSquare.cs`) instead of a box. Each service is a building with its keeper at the door, picked on the building or by its sign, with the mouse
  or the gamepad. Every land has its own architecture: plains with a windmill, forest with a great tree, island with a lighthouse, swamp on stilts and mountain with a beacon. The towns on the map look the
  same way (`godot/Models/Towns`, 57 models). Under a mage it is evening, with their banners and guards. Six townspeople have models of our own design. Each of the 30 town names has a story, and the
  keepers have names and something to say (`src/session/townFolk.js`). Published in 0.4.4.
  - Checks: `src/session` Vitest 489 passed. `@engine` and `@overworld` pass except PROT-20 (a known Windows failure) and a time limit in `campaign.test.js` while the PC was busy (it passes in the session run).
    C# 130 passed. `--walk=check` (7) with and without a save, `--tour` (13), `--ascent=check` (29), `--engine-check` and duels by mouse (31) and gamepad (32) pass. The walk now also checks in each town that all
    signs are in sight and the D-pad reaches them. The five squares, a held and a conquered town, and all six keepers were looked at. No browser tests and no `test:audit`, because the web game doesn't
    show any of this. Nothing was tried on a Steam Deck.
- **Opponents move in duels** -- Godot only (`Figure.Gestures.cs`). They breathe and look around. They make a gesture for a grand spell, an attack with a creature of power 4 or more, a loss of 4 or more life,
  and the end of the duel. Whoever loses falls over and sinks into the ground. Everything smaller passes without a gesture: four whole duels had 3 to 9 each. Nothing in the duel waits for a gesture.
  - Checks: duels by mouse (31) and gamepad (32), `--tour` (13), `--walk=check` (7) and `--ascent=check` (29) pass. All 28 figures were looked at in each gesture, and a won duel was filmed to its end.
    No Vitest and no C# tests, because neither `src/` nor `godot/Core` changed. Nothing was tried on a Steam Deck.
- **Better walks on the map** -- Godot only. Everybody in a long robe now steps: the feet swing forward in the air and go back on the ground (`Figure.Boots`). The Elder Druid and the Tidal Sorcerer
  got boots of their own for it, in place of the shoe tips that were part of the body. A wave runs through the coils of the Ancient Wurm (`slither.gdshader`), and its neck pumps. The Reef Dancer leans forward,
  beats her tail and strokes with both arms at once, because both hands hold the trident.
  - Checks: `--walk=check` (7), `--ascent=check` (29), `--tour` (13) and duels by mouse (31) and gamepad (32) pass. All 23 figures of the map were looked at while they walk. No Vitest and no C# tests,
    because neither `src/` nor `godot/Core` changed. Nothing was tried on a Steam Deck.
- **The opponent stands at the table** -- Godot only. In every duel the opponent's figure stands between their artifacts and their library. They recoil when they lose life and fall when they
  lose. The five mages and Arzakon have new models of our own design (`godot/Models/delenia`, `xylos`, `mortis`, `karag`, `sylvara`, `fivefold`, about 18,000 to 22,000 triangles). The setup of a duel
  now carries the opponent's name as `foe`, for looks only. Whoever has no figure, such as a garrison or a ruin's guardian, gets the one for their deck (`Opponent.cs`). Published in 0.4.4.
  - Checks: `src/session` Vitest 484 passed. `@engine` and `@overworld` pass except PROT-20 (a known Windows failure) and a time limit in `campaign.test.js` while the PC was busy (it passes alone).
    C# 130 passed. `--engine-check`, duels by mouse (31) and gamepad (32), `--tour` (13), `--walk=check` (7) and `--ascent=check` (29) pass. All 28 figures were looked at on the table. No browser tests
    and no `test:audit`, because the web game doesn't show any of this. Nothing was tried on a Steam Deck.
- **Version 0.4.3 of the Godot game** -- Everything since 0.4.2: many cards that now work as printed, art without waiting, large
  text without art, updates in the menu, and 15% less enemy life. Checked before publishing: a copy of the published 0.4.2 updated
  itself to 0.4.3 with every file right, fetched and painted all cards on its first start, and passed `--engine-check`, `--tour`,
  `--walk=check`, `--ascent=check` and duels by mouse and gamepad. Not tried on a Steam Deck.
- **Cards without waiting, the updates by gamepad, and weaker enemies** -- Godot only. The game fetches and paints every card once, ahead of time, and then needs no connection. Cards without art show
  large rules text, and Settings can turn the art off. Updates are in the menu of the start screen. Enemies in the campaign and the Ascent have 15% less life. See `docs/MECHANICS_INDEX.md`, CARD-ART-1 and
  STRENGTH-1. Published in 0.4.3.
  - Checks: `@engine` and `@overworld` Vitest pass except PROT-20 (a known Windows failure). `@learn` and `@premodern` 252 passed and the known time zone failure, `learn:check` 0 errors. C# 130 passed.
    `--engine-check`, duels by mouse (27) and gamepad (28), `--tour` (12), `--walk=check` (7) and `--ascent=check` (28, black) pass. An exported copy updated itself by gamepad through the menu. A first duel
    with an empty folder was tried with and without a connection. Nothing was tried on a Steam Deck. No browser tests and no `test:audit`, because the web game doesn't use any of this.
- **Two-Headed Giant of Foriys blocks two, and the opponents are measured** -- In every mode, with the mouse and the gamepad in Godot. The same fights show how much stronger the opponents are than
  in 0.4.2: the Ascent's mages lose 61% of them instead of 71%. See `docs/MECHANICS_INDEX.md`, TWO-BLOCKS-1 and STRENGTH-1. Published in 0.4.3. No balance numbers were changed.
  - Checks: `@engine` and `@overworld` Vitest pass except PROT-20 (a known Windows failure) and the known random case of `AI.sim`. `@learn` and `@premodern` 252 passed and the known time zone
    failure, `learn:check` 0 errors. C# 130 passed, after one failure while the PC was busy. `--engine-check`, duels by mouse (25) and gamepad (26), a duel with the Giant by both, `--tour` (11),
    `--walk=check` (7) and `--ascent=check` (27, green) pass. Browser: 7 combat spec files. 8 of the 10 failures are in tests that fail on the version before as well or can't reach Scryfall,
    and `banding-core` passed when repeated. `test:audit` was not run.
- **Combat, upkeeps and untapping as printed** -- In every mode. Blocked attackers stay blocked, damage wears off at the end of the turn, cards of several colors have
  each of them, the player chooses what untaps under Winter Orb, only black mana pays for
  Drain Life's X, the AI winds up its Clockwork Beast, and about 40 cards were corrected. See `docs/MECHANICS_INDEX.md`, COMBAT-1. Published in 0.4.3.
  - Checks: `@engine` and `@overworld` Vitest pass except PROT-20 (a known Windows failure), the known random case of `AI.sim`, and a time limit in `campaign.test.js` while the PC was
    busy (it passes alone). `@learn` and `@premodern` 252 passed and the known time zone failure, `learn:check` 0 errors. C# 129 passed. `--engine-check`, duels by mouse (21, 23) and
    gamepad (22, 24), `--tour` (9, 10), `--walk=check` (7) and `--ascent=check` (25, 26) pass. Browser: the related spec files. The failures are listed in `docs/TEST_AUDIT_LOG.md`, or come and go on the
    version before as well (`titanias-song`, `duel-controller` E2E-CAST-03, Conversion in `stub-batch-rd-conv-stasis`). `test:audit` was not run.
- **About 45 cards as printed** -- In every mode. Costs, sizes, blocking, damage and abilities, the world rule, and Kudzu. See `docs/MECHANICS_INDEX.md`, CARD-TEXT-1.
  Published in 0.4.3.
  - Checks: `@engine` and `@overworld` Vitest pass except PROT-20 (a known Windows failure), the known random case of `AI.sim`, and a time limit in `campaign.test.js` while the PC was busy.
    `@learn` and `@premodern` 252 passed and the known time zone failure. C# 129 passed, after one failure on the first run that didn't come back. `--engine-check`, duels by mouse (19) and
    gamepad (20), `--tour` (8), `--walk=check` (7) and `--ascent=check` (24, red) pass. Browser: 5 spec files, 49 failures in the two files that `docs/TEST_AUDIT_LOG.md` lists. `test:audit` was not run.
- **The opponents use their creatures** -- In every mode. The AI regenerates, taps Royal Assassin and Prodigal Sorcerer, pumps Shivan Dragon, and casts Drain Life and
  Berserk. Vampire Bats, Fire Drake, Dragon Whelp and Merfolk Assassin work as printed. See `docs/MECHANICS_INDEX.md`, AI-ABILITIES-1. Published in 0.4.3.
  - Checks: `@engine` and `@overworld` Vitest pass except the 2 known Windows failures, and the known random case of `AI.sim`. `@learn` and `@premodern` 252 passed and the known time zone
    failure. C# tests 129 passed. `--engine-check`, duels by mouse (seed 19) and gamepad (seed 20), `--tour` (8), `--walk=check` (7) and `--ascent=check` (seed 24, red) pass.
    Browser: 8 spec files, only the 30 failures already in `docs/TEST_AUDIT_LOG.md`, and a Stasis test that timed out once and passed on the second run. `test:audit` was not run.
- **Control, owners and Auras** -- In every mode. Control Magic and Steal Artifact give back what they took, Animate Dead works as printed, cards go to
  their owner's graveyard, prevented damage sets nothing off, and Resurrection returns the chosen creature. 14 corrections in all, see
  `docs/MECHANICS_INDEX.md`, CONTROL-1. Published in 0.4.3.
  - Checks: `@engine` and `@overworld` Vitest 2274 passed, 45 of them new, and the 2 known Windows line ending failures. `@learn` and `@premodern`
    252 passed and the known time zone failure, `learn:check` 0 errors. C# tests 129 passed. `--engine-check`, duels by mouse (seed 15) and gamepad
    (seed 16), `--tour` (7), `--walk=check` (7) and `--ascent=check` (seed 23, blue) pass. `test:audit` was not run.
- **"When this creature dies" always happens** -- In every mode. It did nothing for a creature that was destroyed or sacrificed. Creatures that enter
  without being cast do what they do as they enter, and Kismet taps copies. Owner approved the changes to `DuelCore.js`. Not in a published version
  yet. See `docs/MECHANICS_INDEX.md`, DEATH-1.
  - Checks: `@engine` and `@overworld` Vitest 2229 passed, 36 of them new, and the 2 known Windows line ending failures. `@learn` and `@premodern`
    252 passed and the known time zone failure, `learn:check` 0 errors. C# tests 129 passed. `--engine-check`, duels by mouse (seed 13) and gamepad
    (seed 14), `--tour` (7), `--walk=check` (7) and `--ascent=check` (seed 22, black) pass. In the browser, `creature-damage-centralization`,
    `batch-moderate-tier-forge-2`, `copy-and-modal-choice`, `first-strike-combat`, `legend-rule` and `stub-batch-rd-conv-stasis` pass, and
    `layer-engine` has its 2 known failures. The Onulet test in `batch-moderate-tier-forge-2` attacked with an Onulet that has died at once since
    LORDS-2, so it was updated. `test:audit` was not run.
- **Copies enter and die as cards do** -- In every mode. A copy does what the copied creature does as it enters, Clone works like the other copies,
  tokens can be copied, and a copy that leaves is its own card again. Owner approved the changes to `DuelCore.js` and `cardHandlers.js`. Not in a
  published version yet. See `docs/MECHANICS_INDEX.md`, COPY-2.
  - Checks: `@engine` and `@overworld` Vitest 2193 passed, 45 of them new, and the 2 known Windows line ending failures. `@learn` and `@premodern`
    252 passed and the known time zone failure, `learn:check` 0 errors. C# tests 129 passed. `--engine-check`, duels by mouse (seed 11) and gamepad
    (seed 12), `--tour` (11), `--walk=check` (7) and `--ascent=check` (seed 31, blue) pass. `--walk=check` with seed 11 fails, also on the commit
    before: the walker gets stuck at a town on its way to the dungeon. In the browser, `copy-and-modal-choice` and `first-strike-combat` pass, and
    `layer-engine` and `sandbox-targeting-modals` fail only where the commit before does. `test:audit` was not run.
- **Copies have every printed ability, and Kird Ape is 1/1 without a Forest** -- In every mode. Owner approved the changes to
  `DuelCore.js` and `layers.js`. Published in 0.4.3. See `docs/MECHANICS_INDEX.md`, COPY-1.
  - Checks: `@engine` and `@overworld` Vitest 2147 passed, 13 of them new, and the 2 known Windows line ending failures. The campaign test "the same
    journey" ran out of its 5 s while the PC was busy, and passed alone. `@learn` and `@premodern` 252 passed and the known time
    zone failure, `learn:check` 0 errors. C# tests 129 passed. `--engine-check`, duels by mouse (seed 2) and gamepad (seed 3),
    `--tour`, `--walk=check` (land 7) and `--ascent=check` (seed 21, black) pass. In the browser, `copy-and-modal-choice` and
    `first-strike-combat` pass, and `layer-engine` has its 2 known failures. `test:audit` was not run.
- **Shrinking creatures die at once, copies of lords are lords, and Drowned and Diabolic Machine regenerate** -- In every mode. Owner
  approved the changes to `cards.js` and `DuelCore.js`. Published in 0.4.3. See `docs/MECHANICS_INDEX.md`, LORDS-2, also for what is still open.
  - Checks: `@engine` and `@overworld` Vitest 2135 passed, 16 of them new, and the 2 known Windows line ending failures. `@learn` and
    `@premodern` 252 passed and the known time zone failure, `learn:check` 0 errors. C# tests 129 passed. `--engine-check`, duels by
    mouse (seed 2) and gamepad (seed 3), `--walk=check` (land 7) and `--ascent=check` (seed 21, black) pass. In the browser,
    `copy-and-modal-choice`, `combat-blockers-priority` and `first-strike-combat` pass, and `layer-engine` and
    `batch1a-desert-landwalk` have the 10 failures they also have on `main`. `test:audit` was not run.
  - The campaign test "the same journey" takes 1.3 s of its 5 s, and can run out of time when the PC is busy.
- **Lord of Atlantis, Zombie Master and Sedge Troll do what their text says** -- In every mode. Owner approved the changes to
  `cards.js`, `layers.js` and `DuelCore.js`. Published in 0.4.3. See `docs/MECHANICS_INDEX.md`, LORDS-1.
  - Checks: `@engine` and `@overworld` Vitest 2119 passed, 24 of them new, and the 2 known Windows line ending failures. `@learn` and
    `@premodern` 252 passed and the known time zone failure. C# tests 129 passed. `--engine-check`, duels by mouse (seed 2) and gamepad
    (seed 3), `--walk=check` (land 7) and `--ascent=check` (seed 21, black) pass. `layer-engine` and `batch1a-desert-landwalk` in the
    browser: the same 10 failures as on `main`, 8 passed. `test:audit` was not run.
- **Version 0.4.2 of the Godot game** -- Everything since 0.4.1: the deck window's search, the chronicle, score and lasting
  relics, names, rulesets and the sandbox, battlefields by land, and the Ascent. Checked before publishing: a copy of 0.4.1
  updated itself to 0.4.2 with every file right, and then passed `--engine-check`, `--tour`, `--walk=check`, `--ascent=check`
  (without a level and on level 20) and duels by mouse and gamepad.
  - `--tour` and `--ascent=check` could fail without pictures, because they did not wait for the engine's answer. Fixed. The game was right.

## Completed (2026-12-24)
- **Ascent, a first attempt at a mode along paths (Godot)** -- Five acts, a mage at the end of each, cards to choose from after
  every duel, 14 relics and 8 stronger ones from the mages, 6 scrolls, 14 events, three themes for each color, a wish before setting out, shops, camps and chests, and 20 ascension levels that open one by one for each color. Rules in `docs/SYSTEMS.md`, Section 35.
  - Tuned with simulated runs: a simple player that wins 44% against the AI with equal decks completes about 1 run in 6
    without a level (3 of 18), and usually gets to act 2 to 4. On levels 10 and 20, almost half of its runs end in act 1. Not yet played by a person from start to end.
  - Lord of Atlantis, Zombie Master and Sedge Troll didn't do what their text says, so the themes leave them out. Fixed on 2026-12-25, see above.
- **Battlefields by land (Godot)** -- A duel is fought on the land it started on, in the mage's hall, or in a dungeon. Section 34.10.
- **What only the web game had (Godot)** -- A name, ante, food and rulesets that can be changed during a campaign, and the
  sandbox. Sections 34.5 and 34.11. Learn Mode and the phone layout stay on the web. The letters on the screen only show while a
  gamepad is in use.
  - Fixed on the way: a chosen card in a reward window showed no large picture until the player moved off it and back.
  - Checks for all three: `@engine` Vitest passes except for the 2 known Windows line ending failures, `@overworld` passes, `@learn` and
    `@premodern` pass except for the known time zone failure. C# tests: 129 passed, but once in 7 full runs, a recorded duel
    (Green Stompy against Sylvara) ended differently than in Node. 48 repeats of those duels passed. `AI.sim.test.js` has the same rare fault. Cause unknown. `--engine-check`, duels by mouse (seeds 2 and 3) and gamepad (seeds
    2 and 3) with different rulesets, `--walk=check` (lands 3, 7, and 9 with ante), `--tour` and `--ascent=check` (seeds 9, 12, 21 and 31, the last on level 20)
    pass. `test:audit` and the browser specs were not run. Not tried on a Steam Deck.
- **The Godot campaign has a chronicle, a score, relics that carry over, stakes to see before a duel, and search when selling** --
  Rules in `docs/SYSTEMS.md`, Sections 34.5, 34.7 and 34.9. Saves from before still open, and their relics count for later campaigns.
  - `campaign.js` draws a duel's seed when it is offered, and `stakesOf` in `duelHost.js` works out the stakes from it.
    `CampaignRecords.cs` keeps relics and the best score. Windows can have rows to read, and cards that are only to be looked at.
  - Fixed on the way: after moving or selling a card far down a long list, the list jumped and the chosen card was off the
    screen. Cards were purple for a moment when a campaign continued with a window open.
  - Checks: `@engine` Vitest 1987 passed, the 2 known Windows line ending failures, and `AI.sim.test.js` failing at random
    (2 of 3 repeats passed). `@overworld` 138 passed. `@learn` and `@premodern` 252 passed, and the known time zone failure. C#
    tests 117 passed, 5 of them new. `--engine-check`, duels by mouse and gamepad (seed 2), `--walk=check` (lands 3, 7, and 9 with
    ante, and selling 60 cards one by one) and `--tour` (land 7, bringing relics) pass. `test:audit` and the browser specs
    were not run. Not tried on a Steam Deck.
- **The Godot deck window can be searched, filtered and sorted** -- By any words from a card's name, type or rules text, by one
  or more colors, by cost, name or type, and by deck, collection or both. The web game searches names only and shows cards of
  several colors under none. Here they are under each of theirs, and lands under the colors of their mana. A gamepad gets
  letters on the screen, see `docs/GODOT_GAMEPAD.md`. Cards on show load their art first, and have their name below until then.
  - `campaignPlaces.js` says what each card is, `godot/Core/Overworld/CardSearch.cs` picks and sorts, `CardBar.cs` is the row above the cards.
  - Checks: `@engine` Vitest 1980 passed and its 2 known Windows line ending failures, `@overworld` 130 passed, C# tests 112
    passed, 4 of them new. `--engine-check`, a duel by gamepad (seed 2), `--walk=check` (land 7, and 9 with ante) and `--tour`
    (land 7) pass. The last two now search the deck with mouse, keyboard and gamepad. With 155 different cards it takes about 30
    ms on the owner's PC to show them again. `test:audit` and the browser specs were not run. Not tried on a Steam Deck.
- **Godot duels have four things only the web game had** -- Giving up (in the settings, with a warning first), looking through
  both graveyards, a duel log, and the castle's rule and the turn number on the screen. All of it works with the gamepad, see
  `docs/GODOT_GAMEPAD.md`. Giving up counts as a loss, see `docs/SYSTEMS.md` Section 34.5.
  - The log is written by `src/session/duelLog.js` from the events the host already gets, so it never says more than the player may see.
  - Checks: `@engine` Vitest 1979 passed and its 2 known Windows line ending failures, `@overworld` 129 passed, C# tests 108
    passed. `--engine-check`, `--walk=check` and `--tour` (land 7) pass, and so do whole duels by mouse and by gamepad (seed 2),
    which now also open the graveyards, and with the gamepad the log. `--give-up` passes at a decision, with a list open and while nobody asks.
    Giving up was not tried inside a campaign. `test:audit` and the browser specs were not run. Not tried on a Steam Deck.
- **The Godot editor and the export work again** -- The editor had hung while a failing USB stick was plugged in, and starts in 8
  seconds without it. The builds for Windows and the Steam Deck export, with licenses and the two summoned models. The exported Windows
  game passes `--engine-check`, `--tour` and a whole duel by gamepad.
- **Version 0.4.1 of the Godot game** -- Everything since 0.4.0: gamepad, duel effects, title screen, settings, ante, fewer
  enemies, the four duel features above and the licenses. The release script asks GitHub for both old file lists before it
  builds, because GitHub closed the connection during the first build. Checked before publishing: a copy of 0.4.0 updated itself
  to 0.4.1 with every file right, and then passed `--engine-check`, `--tour`, a duel by gamepad and `--give-up=main`.
- **Godot campaigns take fewer duels** -- At most 18 enemies on the map at the start instead of 40. In automatic campaigns that
  win 60% of their duels, the typical count fell from 68 duels to 54, and 12 of 12 were still won, as before. Those that win
  45% still take about 74, but won 12 of 12 instead of 7. The win rate is an assumption, so this says nothing about how hard
  the duels are. See `docs/SYSTEMS.md` Section 34.3.
  - Also measured: never defending a town wins as often. Attacks at twice the pace lost 3 of 12, so they stay as they are.
  - Checks: `@engine` Vitest 1972 passed and its 2 known Windows line ending failures, `@overworld` 129 passed, C# tests 107
    passed. `--engine-check`, `--walk=check` (lands 7 and 9) and `--tour` (land 7) pass.
- **Godot campaigns can be played for ante** -- A new campaign asks, and "No" is the default. Both stakes lie face up on the
  table, go to the winner in the end, and change the deck and the collection for good. All 7 ante cards work. Jeweled Bird
  needed a fix in `DuelCore.js`, which the owner approved. See `docs/SYSTEMS.md` Section 34.9 and `docs/MECHANICS_INDEX.md`, GODOT-ANTE-1.
- **The Godot game has settings** -- Full screen and duel speed (normal, fast, very fast), from the title screen, the map's menu
  and during a duel. They are kept in `user://settings.cfg`. The checks ignore that file.
  - Checks for both: `@engine` Vitest 1971 passed and its 2 known Windows line ending failures, `@overworld` 128 passed,
    `@learn` and `@premodern` 252 passed and the 1 known time zone failure. C# tests 107 passed, 11 of them new.
    `--engine-check`, whole duels by mouse and by gamepad (seed 2) and `--tour` (land 7) pass. `--walk=check` passes on lands 7
    and 9, and with ante four lost duels took exactly four cards from the deck. `test:audit` and the browser specs were not
    run. Not tried on a Steam Deck or in an exported build.
  - `--walk=check` with `--save` had failed since the title screen, because it looked for the old start screen. Fixed.
- **The Godot build carries the licenses of all its parts** -- Version 0.4.0 went out without them. The export now writes a
  `licenses` folder and fails if a library has no license. See `docs/GODOT_UPDATES.md`.
  - Checks: tried on the 0.4.0 builds for Windows and the Steam Deck, and with a made-up library without a license. C# tests
    96 passed. No new export yet, because the Godot editor hangs. No Vitest run, because nothing under `src/` changed.
- **The Godot game has a title screen** -- The player's wizard looks over the evening sea at the five castles, all made of the
  map's own models. The menu says whose campaign "Continue" goes on with, and the view turns to the castle of the color you
  point at. The castles match the save (the owner's wish): those of defeated mages are dark ruins, as on the map.
  - The difficulty texts come from `src/data/difficulties.js` through a new generated file, `start.json`.
  - Checks: C# tests 95 passed, 6 of them new. `--engine-check`, a whole duel by mouse and by gamepad (seed 2) and
    `--walk=check` (land 7) pass. `--tour` (land 7) passes, and now also covers the five colors, the warning before starting
    over and a broken save. 1.6 ms per frame on the owner's PC. Not tried on a Steam Deck or in an exported build. No Vitest
    run, because nothing under `src/` changed.
- **Big moments in Godot duels look big** -- Power or damage of 4 or more, X of 4 or more, sweepers and the end of the duel get
  magic circles, light in the joints of the table, scorch marks and shaking. Everything else stays quiet (the owner's decision).
  The loser's life total explodes. Each family of creatures arrives in its own way, such as bones for skeletons, grave dirt for
  zombies, fire for dragons and its own element for an elemental. Humans have nothing (the owner's decision). The table takes on
  the color of each player's lands. Purely visual, and nothing under `src/` changed.
  - Serra Angel and Shivan Dragon rise out of their card as 3D models when cast (the owner's wish). She raises her sword and fades
    away. It shakes its head left and right and breathes fire. The duel waits until they fade, about two seconds.
  - Checks: C# tests 89 passed. `--engine-check`, a whole duel by mouse and by gamepad (seed 2), `--walk=check` and `--tour`
    (land 7) pass. 2.4 ms per frame on the owner's PC, 3.3 ms in the slowest second. Not tried on a Steam Deck or in an exported
    build. The two models were converted by a script, because the Godot editor hung. No Vitest run, because nothing under `src/` changed.
- **The whole Godot game can be played with a gamepad** -- Duels, the start screen, windows and the map, with the button for
  each action shown while the gamepad is in use. Before this no button could be pressed with a gamepad, because Godot
  leaves A and B unassigned. See `docs/GODOT_GAMEPAD.md`.
  - Also fixed: opening the map's menu during an automatic save could end the visit and show the start screen.
  - Checks: 5 different duels played entirely by gamepad (`--autoplay=pad`), with every kind of decision among them. The
    menus and the map by gamepad on 7 lands (`--tour`). A whole duel by mouse (seed 2), `--walk=check` (land 7) and
    `--engine-check` pass, and 89 C# tests. Not tried on a Steam Deck. No Vitest run, because nothing under `src/` changed.
- **The Godot game updates itself** -- The start screen shows the version, and offers a newer one from GitHub Releases. It
  downloads only the files that changed, checks them against a signed list, and can go back to the version before. Taken over
  from Golem Factory. See `docs/GODOT_UPDATES.md`.
  - Checks: C# tests 89 passed, 34 of them new. An installed Windows build updated itself from a folder of releases through its
    buttons, passed `--engine-check` in the new version, and went back to exactly the old files. Not tried on a Steam Deck.
    No Vitest run, because nothing under `src/` changed.
- **14 cards whose triggers did nothing have their rules** -- Hypnotic Specter, Su-Chi, Erg Raiders, Fungusaur, Whirling
  Dervish, Verduran Enchantress, Mana Crypt, Sea Serpent, Dandan, Unstable Mutation, Thicket Basilisk, Paralyze, Sandals of
  Abdallah and War Barge. Owner approved. See `docs/MECHANICS_INDEX.md`, TRIGGER-CARDS-1.
  - Checks: `@engine` Vitest passes but for the 2 known Windows line ending failures, `@overworld` and `@premodern` pass, and
    `@learn` has its 1 known time zone failure. C# tests 55 passed. `--engine-check`, a whole duel by mouse (seed 2) and
    `--walk=check` (land 7) pass. 180 automatic duels with these cards in both decks had no fault. `test:audit` was not run.
  - Browser specs, stopped at the owner's request: `batch1a-desert-landwalk` fails 16 (15 on the known list) and Psychic Venom
    in `tap-triggered-auras` fails 1 (not on it). Not compared with the last commit.
- **Triggers use the stack in the Godot duel** -- Each trigger goes on the stack, and a panel shows its card, its owner
  and what it does before it resolves. You can reply to the opponent's when they threaten you. City of Brass now deals its
  damage there. The web game still resolves triggers at once. Edits to `DuelCore.js` and `AI.js`. See `docs/SYSTEMS.md`
  Section 17.4.4 and `docs/MECHANICS_INDEX.md`, TRIGGER-STACK-1.
- **Five playtest fixes** -- The AI holds Giant Growth until blocks and Tranquility until it is worth it, White Knight can block
  Juzam Djinn, Spirit Link pays its caster, and a defeat (Godot) leaves half the maximum life. See `docs/MECHANICS_INDEX.md`,
  "Playtest Fixes" of this date.
  - Checks for both: `@engine` Vitest 1931 passed, 2 known failures from Windows line endings. `@overworld` and `@premodern`
    pass, and `@learn` has its 1 known time zone failure. C# tests 55 passed. `--engine-check`, a whole duel by mouse (seed 2)
    and `--walk=check` (land 7) pass. 240 automatic duels with the
    cards that have triggers found one fault, a token without text. It is fixed, and 120 of them ran again without a fault.
    Nine browser specs (desktop Chromium project) pass except A4-E04 in `batch-a4-sphere-cycle`, which is on the known list
    in `docs/TEST_AUDIT_LOG.md`. `test:audit` was not run.
- **Every card without ante has its rules** -- The last 27 cards work, from the Mana Batteries to Whimsy, and 12 cards
  that played wrongly, such as The Abyss and Healing Salve, do what they say. That makes 737 of the 744 cards playable in
  the Godot duel. The other 7 are for ante. Owner approved the edits to `DuelCore.js`, `layers.js` and `cards.js`. See
  `docs/MECHANICS_INDEX.md`, LAST-CARDS-1.
  - Checks: `@engine` Vitest 1893 passed, 2 known failures from Windows line endings. `@overworld` and `@premodern` pass, and
    `@learn` has its 1 known time zone failure. C# tests 55 passed. `--engine-check`, a whole duel by mouse (seed 2) and
    `--walk=check` (land 7) pass. Random games with every playable card had no fault. `test:audit` was not run.
- **The AI pays upkeep costs, and six cards play as printed** -- The AI pays for Force of Nature instead of taking 8
  damage every turn, which makes three enemy decks harder. Demonic Hordes, Siren's Call, both Elemental Blasts, Gem Bazaar and
  Elephant Graveyard do what they say. Owner approved the edits to `DuelCore.js` and `cards.js`. See
  `docs/MECHANICS_INDEX.md`, FIVE-FIXES-1.
  - Checks: `@engine` Vitest 1841 passed, 2 known failures from Windows line endings. `@overworld` and `@premodern` pass, and
    `@learn` has its 1 known time zone failure. C# tests 55 passed. `--engine-check`, a whole duel by mouse (seed 2) and
    `--walk=check` (land 7) pass. In 275 automatic duels against the three decks, the AI paid for Force of Nature 109 times and
    took its damage 24 times, always with the five-color deck. `upkeep-cost-prompt.spec.ts` passes. `test:audit` was not run.
- **27 cards play as printed** -- Cards such as Mishra's Factory, Fork, Old Man of the Sea and Time Vault did something
  other than what they say, so the Godot duel refused them. All 27 now work, which makes 710 of the 744 cards playable.
  Of the rest, 27 have no rules and 7 are for ante. Owner approved the edits to `DuelCore.js`, `layers.js` and
  `cards.js`. See `docs/MECHANICS_INDEX.md`, AS-PRINTED-1.
  - Checks: `@engine` Vitest passes except the 2 known failures from Windows line endings. `@overworld` and `@premodern`
    pass, and `@learn` has its 1 known time zone failure. C# tests 55 passed. `--engine-check`, a whole duel by mouse
    (seed 2) and `--walk=check` (land 7) pass. Random games with each of the 27 had no fault.
- **Upkeep costs can be paid** -- Eleven cards, such as Stasis and Nicol Bolas, were lost or punished their owner every
  upkeep because the mana burned before the cost was checked. The player is now asked first, in the web game too. Owner
  approved the edit to `DuelCore.js`. See `docs/MECHANICS_INDEX.md`, UPKEEP-COST-1.
  - Checks: `@engine` Vitest 1764 passed, 2 known failures from Windows line endings. C# tests 55 passed. A whole duel by
    mouse and `--walk=check` pass. The new browser spec passes on both screen sizes. In `stub-batch-rd-conv-stasis`,
    the Conversion test fails at random, and just the same on `main` (8 of 20 runs).

## Completed (2026-12-23)
- **289 more cards (Godot)** -- 683 of the 744 cards can be played in the Godot duel, up from 394, with every question
  they ask. 27 of the rest needed a fix in the rules engine (see above), 27 have no rules, 7 are for ante. Four of them came with the
  upkeep fix above. The web game is unchanged apart from that fix. See `docs/MECHANICS_INDEX.md`.
  - Checks: `@engine` Vitest 1715 passed, 2 known failures from Windows line endings, and `AI.sim.test.js` fails at
    random as before. C# tests 55 passed. A random game with each of them had no fault. `--engine-check` and a
    whole duel by mouse pass. `--walk=check` passes on lands 1, 2 and 7.
    `test:audit` drew `@overworld`: Vitest passed, Playwright could not start on Windows
    (`docs/TEST_AUDIT_LOG.md`).
- **Playtest fixes, second round: the map (Godot)** -- A guild hall pays its quest once, Chart the Wilds asks for 60
  tiles, places carry their names, and a marker shows the way to a delivery, dungeon or castle. Works in older saves.
  Rules in `docs/SYSTEMS.md` Section 34.6. The web game is unchanged.
- **Playtest fixes, second round: duels** -- Backfire, Spirit Shackle and Aspect of Wolf work, damage goes to the blocker
  that dies first, the AI stops wasting creatures and burns good creatures, the red decks hold less burn, and the player can block with Wall of Fire right away. The guard
  for protected files now asks, once for each file and prompt. Owner approved the edits to protected files. See
  `docs/MECHANICS_INDEX.md`.
  - Checks: `@engine` Vitest 1666 passed, 2 known failures from Windows line endings, and `AI.sim.test.js` fails at
    random as before. C# tests 55 passed. Whole duels by mouse pass, now also seed 29, where a
    blocker covers the next attacker. `test:audit` and Playwright were not run.
- **Walkable dungeons (Godot G5)** -- Dungeons are rooms and corridors to explore, with enemies, chests and a hoard,
  instead of a row of duels. Rules in `docs/SYSTEMS.md` Section 34.8. The web game is unchanged. The dungeon modifiers
  still do nothing in a duel, which would need `DuelCore.js`.
  - Checks: `@engine` Vitest 1632 passed. `@overworld`, `@premodern` and `@learn` Vitest 351 passed. C# tests 55
    passed. About 1,000 random visits to dungeons, saved and loaded on the way, had no fault. `--walk=check` finds,
    enters and leaves one, and clears one by mouse. `test:audit` was not run.
- **Saving (Godot G6)** -- The campaign saves by itself, and "Continue" on the start screen goes on with it. One save,
  as in `docs/DECISIONS.md`. Rules in `docs/SYSTEMS.md` Section 34.7. The web game is unchanged.
  - Checks: `@engine` Vitest 1619 passed. `@overworld`, `@premodern` and `@learn` Vitest 338 passed. `AI.sim.test.js`
    still fails at random now and then, as before. C# tests 54 passed. `--walk=check --save=file` leaves and continues. 27
    random journeys with about 2,000 reloads went exactly as without. `test:audit` was not run.
- **Playtest fixes** -- Protection against Pestilence and the like, abilities of Auras, Auras leaving with their
  creature, Berserk, choices for Disrupting Scepter and Balance, Clockwork Beast's counters, regeneration against
  "destroy", the AI's aim with Shatter, and wrong keywords or costs on 34 cards. The Godot duel also tucks Auras under
  their creature and asks about bands. Owner approved the edits to protected files. See `docs/MECHANICS_INDEX.md`.
  - Checks: `@engine` Vitest 1610 passed, 2 failed. `@learn`, `@premodern` and `@overworld` Vitest 330 passed, 1
    failed. The 3 failures come from Windows line endings and the local time zone, and pass with LF and UTC. C# tests
    53 passed. `--engine-check`, `--walk=check` and two whole duels by mouse pass. Five related Playwright specs
    pass in chromium. `test:audit` was not run, and the effect on difficulty was not measured.
- **Deliveries pay favors** -- In the Godot version, a delivery that would have given a mage a mana link now pays the
  player 1 permanent life, a town freed from a mage, or 120 seconds without new attacks. A
  delivery that pays a card names it first. Rules in `docs/SYSTEMS.md` Section 34.6.
- **Mage's Focus and Holy Ground take effect** -- Owner approved the edits to `DuelCore.js`. Delenia's castle now takes
  landwalk from the player's creatures (`docs/SYSTEMS.md` Section 19), in the web game too. Mage's Focus deals one more
  card, in the Godot version only.
- **Godot G4 step 3, the campaign on the map** -- Towns (card shop, trades, selling, rest, sage, black market, gems,
  guild quests, deliveries), deck editing, food, the mages' attacks, henchmen, World Magics, relics, ruins, dungeons
  as a row of duels, castles, Arzakon, winning and losing. Rules in `docs/SYSTEMS.md` Section 34.6, code in
  `src/session/campaignPlaces.js` and `campaignThreats.js`. The web game is unchanged.
  - Attacks at the web game's pace lost the campaign in 22 seconds, so they come less often. See Section 34.4.
  - Fixed in the Godot version: lands with only four castles, Gaea's Liege breaking the card faces, extra lands with
    Fastbond, lands offered under Worms of the Earth, and double mana under Overgrowth.
  - Checks: `@engine` Vitest 1560 passed. `@learn`, `@premodern` and `@overworld` Vitest 324 passed. C# tests 52
    passed. `--walk=check` passes on nine lands. 140 random journeys through every window with made-up duel results, 1100 played-out castle duels and 288 duels with
    random decks finished. `test:audit` was not run.
- **Godot G4 step 2, fights on the road** -- An enemy that catches you opens a window (fight, pay, withdraw). The
  duel starts at your life, your life carries back, and a win pays gold and a card or a dungeon clue. Color and
  difficulty are chosen at the start. Rules in `src/session/campaign.js`.
  - The hosted duel now also handles seven more upkeep choices, Auras on lands, artifacts and enchantments, Spell
    Blast's X, and once a turn abilities. About 900 duels with random decks from every playable card finished.
- **Godot G4 step 1, walk the map in real time** -- Free movement by keys, stick or click, terrain speed, fog and
  roaming enemies on a modelled 3D land. Rules in `docs/SYSTEMS.md` Section 34 (owner approved), code in
  `src/session/overworld.js`. A start screen now leads to the map or a duel. The web game is unchanged.
  - Checks: `@engine` Vitest 1515 passed. `@learn`, `@premodern` and `@overworld` Vitest 288 passed. C# tests 49
    passed. `--walk=check` reaches four places on each of seven lands. `test:audit` was not run.
- **Brass Man and Colossus of Sardia stay tapped until paid for, and the AI untaps Basalt Monolith** -- Owner
  approved the edits to `cards.js`, `DuelCore.js` and `AI.js`. The web game changes too. See `docs/MECHANICS_INDEX.md`.
  - Difficulty: Artifact Control against a scripted player went from 746 of 870 wins to 698 of 839 (86% to 83%).
  - Checks: `@engine` Vitest 1497 passed. `@learn`, `@premodern` and `@overworld` Vitest 270 passed. All 225 deck
    pairings finish. Four related Playwright specs give the same 17 passes and 6 failures with and without the
    change, all 6 in `ability-stack-bugs`. `test:audit` was not run.
- **Mana Vault, Basalt Monolith and Nevinyrral's Disk follow their text** -- The first two stay tapped until paid
  for, a tapped Vault deals 1 damage each draw step, and the Disk enters tapped. Owner approved the edits to
  `cards.js` and `DuelCore.js`. The web game changes too. See `docs/MECHANICS_INDEX.md`.
  - Difficulty: Artifact Control against a scripted player went from 592 of 670 wins to 558 of 654 (88% to 85%).
  - Checks: `@engine` Vitest 1487 passed, 1 failed (`AI.sim` determinism, a known random failure, 3 of 3 on
    re-run). `@learn`, `@premodern` and `@overworld` Vitest 270 passed. All 225 deck pairings finish. Four related
    Playwright specs pass, 20 of 20. `test:audit` was not run.
- **AI casts artifacts and enchantments** -- All 16 noncreature ones in the AI decks, including the abilities of
  Icy Manipulator, Jayemdae Tome, Disrupting Scepter, Rod of Ruin, Nevinyrral's Disk and Pestilence. Owner
  approved the edit to `AI.js`. The web game changes too. See `docs/MECHANICS_INDEX.md`.
  - Difficulty: against a scripted player the ten affected decks went from 342 of 664 wins to 442 of 682.
    Artifact Control moved most, 27 of 67 to 62 of 69.
  - Checks: `@engine` Vitest 1474 passed. `@learn`, `@premodern` and `@overworld` Vitest 270 passed. All 225 deck
    pairings finish. Three live web duels ran without a stall. `test:audit` was not run.
    The `end-turn-*` and `ai-mana-tracking` Playwright specs pass. DEADLOCK-04 failed 2 of 13 runs, from a race in the
    test that the old code has too: the AI can cast its Counterspell before the test does. The two AI smoke
    specs fail on a 404 with and without the change.
- **AI mana from Black Lotus and Fellwar Stone** -- Both give the AI real mana when tapped. Owner approved
  edits to `DuelCore.js` and `AI.js`.
  - Checks: `@engine` Vitest 1456 passed. `@learn`, `@premodern` and `@overworld` Vitest 270 passed. All 225 deck
    pairings finish. `lotus-cancel-undo` and `batch-simple-tier-forge-1` pass in Playwright (chromium, 16 cases).
    `test:audit` was not run.
- **Rules fixes for six cards** -- Fireball, Orcish Artillery, Animate Dead, Power Sink, Mana Vault, and the
  AI's Birds of Paradise. Owner approved edits to the protected `DuelCore.js`, `cards.js` and `AI.js`.
  The web game shares these files, so it changes too. See `docs/MECHANICS_INDEX.md`.
  - Checks: `@engine` Vitest 1448 passed, with only the known `AI.sim.test.js` flake failing (2 of 12 runs, 3 of
    12 without the change). All 225 deck pairings finish. The four Playwright specs that use these cards
    give the same 98 results as before the change, 61 of them failures that were already there. `test:audit`
    was not run. The `@overworld`, `@premodern` and `@learn` Vitest halves pass.
- **Godot conversion G3, first part: every AI deck** -- all 15 decks playable on both sides, with a deck
  screen, card and button choices, counterspells, automatic payment and a mana display. What is left is in
  `docs/GODOT_CONVERSION_PLAN.md` (G3).
  - New: `src/session/{mana,cardSupport}.js`.
  - Fixed on the way: a raised hand card blocked clicks on creatures behind it, and a spell dragged straight
    onto your own life total did nothing.
  - Checks: all 225 deck pairings finish with random play. C# tests 46 passed. `@engine` Vitest 1430
    passed. Each deck played whole by simulated mouse. Nothing the web game imports changed, so
    Playwright and `test:audit` were not run.
  - No protected file touched.

## Completed (2026-12-22)
- **Godot conversion G2, one animated duel** -- built, and the owner said go (2026-12-23). Red Burn
  against White Weenie, played with the mouse. See `docs/GODOT_CONVERSION_PLAN.md` (G2, as built).
  - New: `src/session/{duelFlow,duelView}.js`, `godot/Core/Duel/{DuelGame,Autoplayer}.cs`,
    `godot/Scenes/Duel.tscn`, `godot/Scripts/Duel/`, `godot/Shaders/`, `godot/Fonts/` (all OFL).
  - Checks: C# tests 31 passed. 12 different duels played whole by simulated mouse
    inside Godot, at up to 2560x1440, and one in the packaged Deck build. `@engine` Vitest 1405 passed. The web build is byte-identical to `main`, so Playwright and `test:audit`
    were not run.
  - Known flake, also on untouched `main`: `AI.sim.test.js` "is deterministic given the same
    initial state" failed 3 of 12 runs there. It never seeds `Math.random`.
  - No protected file touched.
- **Godot conversion G1, foundation** -- built, waiting on a check on real Windows and Steam Deck
  hardware. See `docs/GODOT_CONVERSION_PLAN.md`. Next is G2, one animated duel.
  - New: `src/session/` (duel host with no React), `godot/` (Godot project, V8 host, tests),
    `scripts/godot-bundle.mjs`, `scripts/godot-export.mjs`, and `godot:*` npm scripts.
  - `esbuild` is now a direct dev dependency, at the version Vite already installed.
  - Checks: C# tests 22 passed, 15 of 15 parity games match Node. `@engine` Vitest 1395 passed
    (1384 + 11 new). `learn:check` 0 errors / 1 warning. The web build is byte-identical to `main`,
    so Playwright and `test:audit` were not run.
  - No protected file touched.

## Completed (2026-12-06)
- **End Turn hang after casting Black Lotus** -- removed the stale `'Black Lotus'`
  entry in `src/engine/cardHandlers.js` that set `pendingLotus` when the Lotus
  spell resolved. New `tests/scenarios/black-lotus-resolve-no-pending.test.js`.
- **AI stall watchdog false positive** -- `useDuelController.ts` no longer raises
  the fatal overlay while the opponent's turn is waiting on the player (AI has
  passed priority, or player declaring blockers).
  - See `docs/MECHANICS_INDEX.md` (both 2026-12-06 Bug Fix entries).
  - Protected files edited with owner approval: `cardHandlers.js`, `useDuelController.ts`.
  - Checks: `@engine` Vitest green (1384). Playwright `end-turn-skip-ahead`,
    `end-turn-stack-priority-deadlock`, `engine-fatal-error-overlay`,
    `lotus-cancel-undo`: 28 passed.

## Completed (2026-12-04)
- **PixiJS duel board renderer** -- default on, both duel screens. Pixi draws
  and animates every card (battlefields, land pips, player hand, opponent
  card backs); the DOM cards stay as an invisible hit layer. See
  `docs/DECISIONS.md` (2026-12-04) and `docs/COMPONENT_REGISTRY.md`
  (`PixiBoardLayer`). `?board=dom` turns it off.
  - New: `src/ui/Pixi/{PixiBoardLayer.tsx,BoardRenderer.ts,faces.ts,model.ts,spring.ts}`,
    `src/ui/Pixi/__tests__/pixiModel.test.ts` (11 cases, `@module-tag engine`),
    `tests/e2e/pixi-board.spec.ts` (6 cases at both viewports, added to `mobile-chrome`'s `testMatch`).
  - Edited: `src/DuelScreen.tsx`, `src/ui/Mobile/DuelScreenMobile.tsx` (mount the layer);
    `src/ui/Card/{FieldCard,LandPip,HandCard,CardBack}.tsx`, `src/ui/Mobile/{FieldCard,LandPip,HandCard}.tsx`,
    `src/ui/Hand/Hand.tsx`, `src/ui/Battlefield/Half.tsx` (emit the `data-pixi` model).
  - `npm install pixi.js@^8` -> 8.23.0. Loaded lazily with a dynamic import:
    `BoardRenderer` chunk 85 kB gzip plus a ~21 kB WebGL renderer chunk.
  - Regression check: `@engine` Vitest green (1382), `@learn` Vitest 237 and `learn:check`
    0 errors / 1 warning (both same as main). 14 board-related Playwright specs run with Pixi
    on: 171 passed, 23 failed. All 23 are also failing with Pixi forced off (22 identical) or
    flake: ARCANE-E2E-02 failed once with Pixi on, then passed 12/12 on repeat. The failing
    files (`ancestral-recall-targeting`, `card-type-line`, `duel-board-height`,
    `duel-controller`, `mobile-targeting`) were already failing before this change.
  - No protected file touched.

## Completed (2026-09-22)
- **Learn Mode L4a-2 -- the Learn card pool.** Closes the L4a milestone.
  `tools/generate-learn-pool.mjs` generates `src/data/cardsLearn.js`, exporting
  `CARD_DB_LEARN` (27 cards) and `LEARN_POOL_META`, from the pinned Scryfall bulk data.
  `PuzzleSetup.pool: 'shandalar' | 'learn'` selects it, resolved in `puzzleRunner.ts`
  before each of its four `makeCardInstance` calls. Defaulting to `'shandalar'` leaves all
  45 Tier 1 exercises unchanged. `learn:check` stays at 0 errors / 1 warning, `@learn` at
  its pinned 184 Vitest / 57 Playwright. No protected file touched.
  - **Selection is curated, not filtered.** The opposite of `generate-premodern-pool.mjs`.
    27 cards derived from `docs/LEARN_CURRICULUM.md`'s Tier 1-3 skill tags, covering 27
    skills across Tier 2 units 2.1-2.5/2.7 and Tier 3 units 3.1-3.3. Each entry carries a
    `skills` array recording why it was picked; no engine code reads it.
  - **The generator refuses to emit a card it cannot stand behind.** Four gates, each a
    non-zero exit with a printed diagnostic: shape (`validateCardShape`'s field list),
    effect keys (every `effect` must match a `case` in `DuelCore.js`), keywords (a
    six-keyword allowlist; anything else fails rather than being silently stripped), and
    ASCII encoding.
  - **Oracle drift gate.** `learn:check` version-stamps the pool against the pinned bulk
    file, then compares every stored `text` against it, exiting 1 on a mismatch. Strictly
    local -- no network call, ever. Both gates were verified to fire by deliberately
    breaking each, not assumed.
  - **Current Oracle templating is deliberate.** `CARD_DB_LEARN` reads `({T}: Add {W}.)`
    where `CARD_DB` reads `T: Add W.`. Per roadmap 4.4, paper-as-currently-templated is the
    canonical model. Not drift to reconcile.
  - **Nothing authored against it.** No exercise sets `pool: 'learn'`; that is Tier 2/3
    content work gated on L5.

## Completed (2026-09-19)
- **Learn Mode L3b -- best-defense grading in scenario mode.** The slice L3 deferred.
  Scenario mode can now grade `OPPONENT_DEAD_THIS_TURN` exercises; `checkGoal` still
  handles every other goal kind. Vitest `@learn` 177 -> 184, Playwright 55 -> 57,
  `learn:check` unchanged at 0 errors / 1 warning. No engine, duel-UI or hook file
  touched -- the diff is four files, all under `src/learn/` and `tests/e2e/`.
  - **L3's diagnosis of the problem was wrong, and the correction matters.** It expected a
    snapshot check to grade losing attacks as wins. In fact, with `allowed:
    ['DECLARE_ATTACKER']` and the AI suppressed, a scenario board never advances past
    `COMBAT_ATTACKERS`, so `checkGoal` returned false for winning and losing attacks alike.
    Unit 1.4 was ungradeable, not mis-graded.
  - **One implementation of best-defense analysis, not two.** `gradeBestDefense` was split
    out of `resolveAttack`; `declareAttackers` was split out alongside it so there is a
    single definition of "a board with these attackers declared". `gradeDeclaredAttack`
    reads `s.attackers` off the live board, since scenario mode has no attacker list to
    hand over. Seven Vitest cases include an explicit agreement check against
    `resolveAttack` on four boards.
  - **Grading runs on a clone.** `duelReducer` is expected to be pure and `resolveAttack`
    has always relied on it, but there it walks a throwaway state; here a stray mutation
    would corrupt a lesson in progress. A test asserts the live board is byte-identical
    after grading.
  - **Blocked, and not hidden:** Unit 1.4 still cannot move to scenario mode. Attacker
    clicks on a scenario combat board are intercepted by `banner-you` at **both** viewports
    (`elementFromPoint` at a card's centre returns the banner), so no attacker can be
    declared and the new grading is unreachable from the UI. Learn-S14/S15 are `test.fixme`
    -- asserting the correct behaviour, not deleted, not counted as passes. Learn-S16 passes
    and proves the grading path is wired. The click defect is a duel-UI prompt.
- **Playwright baseline repair (causes 1, 2 and 4)** -- 61 of the 261 pre-existing
  Playwright failures cleared: 56 repaired, 5 converted to honest `hasTouch` skips.
  New baseline ~200 +/- ~3. Full diagnosis in `docs/TEST_AUDIT_LOG.md`, 2026-09-19.
  - **Cause 1, 32 -> 0.** `overworld-visual.spec.ts` and `plaque-visibility.spec.ts`
    both died in `beforeEach`. The audit called this one missing `data-testid`; the
    title screen is actually a three-step flow, so the testid alone would only have
    moved the timeout. Added `start-game` and `enter-shandalar` testids
    (`src/ui/layout/GameWrapper.jsx`) and drove all three steps in both specs.
  - **A stale assertion surfaced underneath and was rewritten, not deleted.** OVP-01
    ran for the first time once its hook was fixed and asserted the
    pre-sprite-migration icon rendering. Probed live: zero spans across all 308
    tiles. Rewritten to the current contract; not weakened to pass.
  - **Cause 2, 24 -> 0.** The mulligan dismissal was necessary but sufficient in
    neither spec. Underneath it: `SANDBOX_FORCE_HAND`'s `cards` parameter takes card
    objects and appends them unvalidated, so passing the string `'Black Lotus'` put a
    raw string in the hand (the suite passed only when the shuffle happened to deal a
    real Lotus -- the source of its intermittency); Black Lotus is an Artifact, so
    `PLAY_LAND` was silently refused; and `tutor-modal.spec.ts` clicked the first hand
    card hoping it was the Tutor. Both suites now run in ~1s per case instead of
    timing out at 30s.
  - **Cause 4, 5 red -> 5 skipped.** Touch-driven cases using the `page` fixture now
    guard on `hasTouch`: skipped on `chromium`, still running on `mobile-chrome`
    (verified on both). No coverage removed.
  - **Attempted and reverted: `mobile-targeting.spec.ts`.** Three real defects
    confirmed in it (its own context omits `hasTouch`; `cards`/`addManaSupport` are
    both wrong parameter names; no mulligan dismissal), but fixing all three moved the
    failure without clearing it. Reverted rather than shipped half-done; diagnosis
    recorded for the next prompt.
  - **Flagged, not fixed (protected files):** `SANDBOX_FORCE_HAND` appending unvalidated
    entries, `PLAY_LAND` refusing silently, and the `__duelState` render-time snapshot
    (cause 3) which is now the dominant residual bucket.

## Completed (2026-09-18)
- **Test infrastructure cleanup** -- the three out-of-scope defects the `@engine` triage
  logged rather than fixed (`docs/TEST_AUDIT_LOG.md`, 2026-09-18, Findings 4, 5 and 6).
  All three made the tooling actively misleading. No engine or `src/` file was touched.
  - **"No tests matched" is now a third outcome, not a pass and not a failure.** It was
    being miscounted in both directions: Playwright exits non-zero on an empty `--grep`,
    so `@premodern` could never pass an audit whatever the change under test; Vitest
    exits zero after skipping everything, so `@mobile` was silently counted as a pass
    while verifying nothing. `scripts/run-targeted.js` had the same Playwright
    vulnerability, confirmed by reproducing it. Both scripts now probe each half first
    (new shared `scripts/lib/test-scope.js`) and label it `PASSED`, `FAILED` or
    `NO TESTS MATCHED`, naming the tag. A skipped half never touches the exit code, and
    the run ends `PARTIAL` or `NOTHING AUDITED` rather than "Audit passed".
    **The STOP path is unchanged and was re-proved with deliberate failures in both
    halves** -- a no-tests skip in one half cannot mask a real failure in the other.
    `--pass-with-no-tests` was rejected on its own: it turns a typo'd tag into a pass.
  - **Vitest runs no longer dirty the working tree.** `tools/enemy-deck-audit/analyze.mjs`
    took an `ENEMY_DECK_AUDIT_OUT_DIR` override (defaulting to `__dirname`, so CLI use is
    unchanged) and `enemy-deck-audit-stub-batch.test.js` now points it at a temp dir. The
    analyzer still runs for real end to end; no assertion was weakened. A full
    `npx vitest run` followed by `git status --porcelain` is now clean.
  - **Deliberately not done:** the tag taxonomy is unchanged (no file was tagged `mobile`
    to inflate a count, no tag removed from the pool), and the committed enemy-deck
    reports were left stale rather than regenerated as a side effect of the fix.
  - **Flagged, not fixed:** whether mobile logic warrants Vitest coverage at all, and the
    now-unsignalled staleness of the committed enemy-deck reports.
- **@engine test infrastructure triage** -- the `@engine` gate now terminates, and the
  Vitest half of it is green for the first time in an unknown number of sprints.
  - **The AI.sim hang was an engine bug, not a slow test.** `rollout()` in `MCTS.js`
    spun forever once a simulated state reached CLEANUP with `pendingCleanupDiscard`
    set: `ADVANCE_PHASE` returns the state unchanged while that prompt is open, nothing
    in a rollout answers it, so `s.turn` never advanced past `depthLimit`. The spin is
    synchronous, so it blocked the worker's event loop and the file's own 30s per-test
    timeouts could never fire -- the suite hung instead of failing. **Live bug, not just
    a test one:** `AI.js` reaches `rollout()` via `getBestMove()` on every AI turn.
    Fixed in `stepOnce()` (resolves the prompt) plus an absolute step cap in `rollout()`
    (so the other six `pending*` blockers degrade to heuristic evaluation, not a hang).
  - **Two more real engine bugs**, caught by the tap-centralization tripwire: Feint and
    Telekinesis set the tapped flag inline, bypassing `tapPermanent`, so neither emitted
    `ON_TAP`. Both now route through it. Tawnos's Coffin's third inline site was checked
    against CR 603.2e and deliberately left alone -- that creature *enters* tapped, which
    never counts as becoming tapped.
  - **13 stale tests fixed, none skipped or deleted.** Three were worse than stale: they
    were green or red for reasons unrelated to what they claimed to test. AL-03
    dispatched `{ type: 'DRAW' }`, an action type `duelReducer` has no case for, so it
    asserted against an untouched state. AL-02 passed vacuously. GA-01/GA-03 never gave
    the player mana, so `CAST_SPELL` was refused silently and their `RESOLVE_STACK` was a
    no-op.
  - **Four source-shape tripwires rewritten to assert scope or identity, not a count.**
    A bare count re-breaks on every legitimate addition and lets a real violation hide
    behind a bump -- which is exactly how CDMG-12 and TAP-14 had drifted. The card-id
    allowlist was made rule-based for the same reason.
  - **Playwright baseline established** (this was the open question, not a formality):
    **261 failed | 709 passed | 2 skipped, 1.3h** on clean `origin/main` at `0fb0ecd`,
    matching the L3 branch run exactly. The 261 are pre-existing, now on the record in
    `docs/TEST_AUDIT_LOG.md` with a per-file table and four probe-confirmed root causes.
    Two are single-point fixes worth ~64 failures between them (one missing
    `data-testid` on the title screen; an undismissed mulligan modal in two specs).
    **The baseline is 261 +/- ~3, not exactly 261** -- a handful of specs are genuinely
    flaky on clean main with `retries: 0` (`overworld-sprites.spec.ts` fails a different
    test each run). The branch's own run came in at 263; diffed at test level all three
    new failures reproduce as flaky on clean main, and on the churning specs in isolation
    main scored one *worse* than the branch. No regression from this prompt's engine
    changes.
  - **Policy gap raised in `CLAUDE.md`, not left for prompts to discover:** the Vitest
    half of the `@engine` gate is 15s and green; the Playwright half is 80 minutes with
    261 known failures. The second cannot serve as the per-prompt gate CLAUDE.md mandates
    until the baseline is repaired. Repairing it is its own prompt.
  - **The audit mechanism itself is partly broken** (found by running it, reported not
    fixed). Two of its four selectable tags cannot produce a usable audit: `@mobile` has
    **zero** Vitest files tagged for it, so its Vitest half runs nothing; `@premodern` has
    **zero** Playwright specs, so Playwright exits non-zero on an empty grep and
    `run-audit.js` reads that as a **false hard STOP**. Only `@engine` and `@overworld`
    audit meaningfully. The side-effect question was answered instead by the full
    two-tree Playwright diff.
  - **Reported, not fixed (outside scope):** every Vitest run rewrites
    `tools/enemy-deck-audit/report.json` and `report.md`, because
    `enemy-deck-audit-stub-batch.test.js` shells out to `analyze.mjs`. Any prompt that
    runs the suite then commits will sweep them in or have to revert them. Logged as
    Finding 4 with a proposed two-edit fix; needs a go-ahead.

- **Learn Mode L3: duel UI scenario mode** -- an engine exercise now renders on the real duel
  screen, with legal actions restricted to the exercise's `allowed` list, campaign chrome
  suppressed and lesson chrome as an overlay. Both viewports, from slice one.
  - **State injection seam.** `useDuel.js` takes an optional pre-built GameState and
    **short-circuits** `buildDuelState` when one is supplied -- it is never called and its
    result discarded, because a scenario state has an empty library and the deck handling
    must not run against it. Surfaced as `DuelConfig.initialState`, passed through unchanged
    by `useDuelController.ts`. This was the core blocker: there was no seam before.
  - **Lifecycle machine.** `src/learn/engine/scenarioMachine.ts` -- one discriminated union,
    a complete `TRANSITIONS` table, a reducer that returns the same object for any pair not
    in it. `scenarioLoad -> playerActing -> evaluating -> feedback -> (retry | exit)`.
    Deliberately NOT modelled on `useLessonPlayer.ts`'s four loose `useState` calls.
    It holds the mount `seed`, never the live GameState, so nothing can disagree with
    DuelCore about what is on the board. Retry resets by remounting on a changed key.
  - **Action restriction in the controller only.** `useDuelController.ts` wraps the
    player-facing dispatchers behind `isActionAllowed(kind)` and exposes the predicate; the
    screens consume a boolean and decide nothing. Also suppressed in scenario mode: the AI
    main loop, AI priority responder and AI stall watchdog (opt back in with `'AI_TURN'`),
    the mulligan modal, and the game-over auto-exit.
  - **Restriction is not legality.** It governs what the UI offers. DuelCore remains the sole
    authority on whether an action is legal and on every outcome.
  - **Both screens, same contract.** `DuelScreen.tsx` and `src/ui/Mobile/DuelScreenMobile.tsx`
    take a `scenarioPanel` render prop handed the live state. The overlay is top-docked on
    mobile (every HUD control is at the bottom) and collapsible; a Playwright case asserts the
    two bounding boxes do not overlap.
  - **Non-breaking.** With `scenario` unset and `initialState` absent, every path behaves as
    before: the new `show*` props on both ActionBars and `showCampaignChrome` on both Topbars
    all default to true, and `isActionAllowed` returns true for every kind. Two Playwright
    cases exist to catch a regression here -- one boots the sandbox duel and asserts its
    chrome is intact, one drives the old lesson player to a success.
  - **Entry point:** `learn.html?scenario=<exercise id>` (engine exercises only).
  - **Known limitation, not a regression:** scenario mode grades with `checkGoal`, a snapshot
    test, which covers Units 1.1 and 1.2 end to end. Unit 1.4's `OPPONENT_DEAD_THIS_TURN`
    exercises need `resolveAttack`'s every-legal-block analysis, which asks a different
    question than "has combat resolved lethally." Porting that is its own slice; until then
    every shipped exercise still runs on the untouched bespoke lesson player. Written up in
    `docs/LEARN_MODE.md` section 8.
  - **Design choice recorded** (the alternative, per the unattended-run rule): the machine
    could have carried a copy of the live GameState and had the chrome dispatch into it
    directly. Rejected -- it recreates the two-sources-of-truth problem, and the render-prop
    route keeps DuelCore the only owner. The cost is that the chrome cannot observe an action
    it did not cause; with the AI suppressed nothing else moves the board, so nothing is lost
    today. Revisit if a scenario ever opts the AI back in.
  - **Boundary revised, not left standing.** `CLAUDE.md`'s "Learn Mode prompts never edit
    engine, data, hook, or UI files outside `src/learn/`" was made false by this milestone and
    is replaced by an explicit table of what Learn Mode may import and what stays forbidden.
  - **Baseline moved** (recorded in `CLAUDE.md`, not silently): `@learn` Vitest 160 -> 177
    (`scenarioMachine.test.ts`, 17 cases); `@learn` Playwright 30 -> 55
    (`learn-scenario.spec.ts`, 13 cases at both viewports, one mobile-only).
    `npm run learn:check` unchanged at 0 errors / 1 warning.
  - **Pre-existing failures found, not caused here:** `npm run test:targeted -- @engine`
    surfaces 15 Vitest failures across 10 `tests/scenarios/` files. Verified identical on a
    clean `origin/main` checkout (15 failed / 133 passed both with and without this change).
    Logged in `docs/TEST_AUDIT_LOG.md`. Not fixed here -- out of scope, and several are in
    protected engine files.
  - Added: `src/learn/engine/scenarioMachine.ts`, `src/learn/hooks/useScenarioMachine.ts`,
    `src/learn/ui/ScenarioLesson.tsx`, `src/learn/ui/ScenarioChrome.tsx`,
    `src/ui/duel/ScenarioOverlay.tsx` + `.module.css`,
    `src/learn/__tests__/scenarioMachine.test.ts`, `tests/e2e/learn-scenario.spec.ts`.
  - Edited: `src/types/duel.ts`, `src/hooks/useDuel.js`, `src/hooks/useDuelController.ts`,
    `src/DuelScreen.tsx`, `src/ui/Mobile/DuelScreenMobile.tsx`, `src/ui/ActionBar/ActionBar.tsx`,
    `src/ui/Mobile/ActionBar.tsx`, `src/ui/Topbar/Topbar.tsx`, `src/ui/Mobile/Topbar.tsx`,
    `src/ui/Mobile/PhaseBar.tsx`, `src/ui/Card/FieldCard.tsx`, `src/ui/Card/LandPip.tsx`,
    `src/ui/Mobile/FieldCard.tsx`, `src/ui/Mobile/LandPip.tsx`,
    `src/learn/LearnApp.tsx`, `src/learn/engine/puzzleRunner.ts`, `playwright.config.js`.
  - Docs: `CLAUDE.md` (boundary revision, testid inventory, pinned baseline),
    `docs/ENGINE_CONTRACT_SPEC.md` (S6.3), `docs/LEARN_MODE.md` (section 8),
    `docs/LEARN_MODE_ROADMAP.md` (L3 status), `docs/COMPONENT_REGISTRY.md`,
    `docs/TEST_AUDIT_LOG.md`. `docs/MECHANICS_INDEX.md` deliberately NOT updated -- no
    mechanic, handler or card group was added, so the Tier 2 trigger is not met.

- **Learn Mode decision closed: `multiSelect` stays cost-shaped** -- Chris's call. Card types
  are taught implicitly in Tier 1 and tested in Tier 2 unit 2.3. No generalization to a
  `{stem, options, answer}` type, no third exercise type, no code change.
  - **Why it holds up:** `MULTI_THEME_CHECKS` derives every expected answer from
    `castableWith`, so the engine proves it. A free-text stem cannot be engine-verified and
    makes correctness authorial -- spending the one property this project has over a quiz app
    on the first content that could not use it. Unit 1.2 already casts an Artifact, an
    Enchantment and creatures in three colours with the type line rendered on every card, so a
    learner meets the distinction repeatedly without it being named.
  - **Accepted consequence, stated plainly:** Tier 1 ships as mana, casting and attacking, and
    never names or tests a card type. Turn structure and blocking were already Tier 2 (units
    2.2 and 2.1), gated on L5.
  - **Revisit trigger recorded:** if Tiers 4 and 5 are brought forward, build the general
    question type once rather than twice, since that substrate is question-bank-graded anyway.
  - **Still binding:** Tier 1 must not ship an ungraded text page explaining card types
    (roadmap 4.4 -- content that cannot be graded is not a lesson). Implicit exposure through
    graded casting exercises is not such a page.
  - Also recorded: Fan Content Policy verification is not a release gate (no intent to publish
    or monetise).
  - Doc-only change; per `CLAUDE.md` no test run is required. Nothing under `src/` touched.
  - Edited: `docs/DECISIONS.md` (both decisions), `docs/LEARN_CURRICULUM.md` (section 6 closed,
    rejected options kept so the reasoning is not re-derived),
    `docs/LEARN_MODE_ROADMAP.md` (section 8, decisions 4 and 5).

- **Learn Mode: LC-1 and LC-2 resolved** -- both fixed inside `src/learn/` with no engine
  change, so the `CLAUDE.md` Learn Mode boundary rule did not need an exception.
  - **LC-1's original diagnosis was wrong, and is corrected.** It was logged as
    "player-targeted spells silently do nothing." Player targeting always worked:
    `CAST_SPELL` with `tgt: 'o'` deals damage to the opponent and can be lethal, and
    `tgt: '<iid>'` kills a creature. The probe that "found" the defect returned on its first
    accepted result, and `tgt: null` is accepted, so it never tested `'o'`. The conclusion came
    from a control-flow bug in the probe, not from the runner.
  - **The real LC-1 defect, now fixed:** `tryAction` did no target validation, so a spell
    requiring a target, cast with none, was accepted, left hand, resolved, and changed nothing.
    It now rejects with `MSG.needsTarget`. The guard is scoped to instants and sorceries whose
    text says "target", because several permanents in this pool say "target" in an activated
    ability they are not cast with -- a Circle of Protection must still cast with no target,
    and a regression test covers exactly that.
  - **LC-2 was real, and is fixed.** `TAP_LAND` passed `produces[0]`, so a dual land always
    made its first colour. The `TAP_LAND` step now takes an optional `color`, validated against
    the land's `produces` and rejected with `MSG.wrongColor` otherwise. Omitting it preserves
    the old behaviour, so all 45 existing exercises are untouched. `puzzleChecker`'s
    enumeration branches over each colour a land produces, so a dual-land exercise explores
    both options rather than half its search space; a basic produces one colour and costs no
    extra enumeration.
  - **Authoring constraint lifted.** "Basic lands only, no player-targeted spells" no longer
    applies. Burn-for-lethal (Tier 2 `burn-for-lethal`) and dual-land colour content are both
    authorable now.
  - **Policy framing softened** per Chris: this is a fan project with no intent to publish or
    monetise, so the unverified Fan Content Policy string is not a gate. Recorded in the
    roadmap's L2c entry and `LEARN_MODE.md` rather than left as a standing blocker.
  - 5 new Vitest cases in `puzzleRunner.test.ts` covering both fixes and the
    permanent-says-target false-positive guard. `learn:check`: 0 errors, 1 warning (unchanged).
    Vitest `@learn`: 155 -> 160. Playwright: 30, unchanged.
  - Edited: `src/learn/engine/puzzleRunner.ts`, `src/learn/engine/types.ts`,
    `src/learn/engine/puzzleChecker.ts`, `src/learn/__tests__/puzzleRunner.test.ts`,
    `docs/LEARN_CURRICULUM.md`, `docs/LEARN_MODE.md`, `docs/LEARN_MODE_ROADMAP.md`,
    `CLAUDE.md` (pinned `@learn` baseline 155 -> 160).

- **Learn Mode L2c -- fan content notice and release framing** -- the last gate before Tier 1
  can ship. All four roadmap items closed and asserted by new Playwright case `Learn-10` at
  both viewports, so they survive a refactor.
  - **Notice replaced.** `src/learn/content.ts` placeholder is gone, replaced with the Fan
    Content Policy's standard form. The copyright sign is written as `\u00A9` so the source
    stays ASCII.
  - **OPEN ITEM FOR CHRIS, and the one thing blocking an actual release:** the notice string
    could not be verified against the live policy page -- the build environment blocks egress
    to `company.wizards.com`. It was written from the policy's long-standing wording, which is
    not the same as confirmed. Check it before publishing. Flagged in a comment above the
    constant and in the roadmap's L2c entry, not just here.
  - **Asset audit: clean.** Nothing under `src/learn/` references an image, background, or
    icon of any kind -- no `<img>`, no image file extensions, no `background-image`, no
    `url(`. So there is no Wizards logo, set symbol, or lifted mana symbol art to remove.
    Mana renders as the plain cost string (`1G`, `2B`) in project CSS, which meets the
    "project-owned glyphs" requirement by using no glyph art at all. `src/learn/` imports
    neither `scryfallArt.js` nor `useCardArt.js`. `learn.html` declares no favicon.
  - **Framing added to the unit list:** a tutorial tagline stating this is not a place to play
    games, an early-and-incomplete line naming Tier 1 as all that exists, and a
    free-with-no-ads-and-nothing-to-buy line (the Fan Content Policy's core condition and
    Scryfall's, now promised in the product rather than only in a doc).
  - **Nothing was published, deliberately.** Deciding to release is Chris's call, not a
    milestone checkbox, and the notice needs verifying first.
  - `learn:check`: 0 errors, 1 warning (unchanged). Vitest `@learn`: 155, unchanged.
    Playwright: 28 -> 30.
  - Edited: `src/learn/content.ts`, `src/learn/LearnApp.tsx`, `src/learn/ui/learn.css`,
    `tests/e2e/learn-slice.spec.ts`, `docs/LEARN_MODE.md`, `docs/LEARN_MODE_ROADMAP.md`,
    `CLAUDE.md` (learn-slice baseline 18 -> 20).
  - Not edited: `docs/COMPONENT_REGISTRY.md` -- no component was added, renamed, or removed,
    only strings and markup inside `LearnApp`. Trigger not met.

- **Learn Mode L2b complete -- Tier 1 content fill done** -- Unit 1.4 filled to 12
  (`1.4-04` .. `1.4-12`) and Unit 1.1 filled to 12 (`1.1-09` .. `1.1-12`). Tier 1 is now
  **45 exercises across 4 units and 16 skills**, inside the roadmap's 40 to 50 target.
  - Final two skill tags with matching `THEME_CHECKS`: **`lethal-tapped-defender`** (untapping
    their creatures must close a winning line -- the same removal trick `summoning-sickness`
    uses, applied to the opponent's side) and **`lethal-flying-defender`** (flying stops being
    evasion when they fly too).
  - **`lethal-flying-defender` reads blockability out of the engine, not out of card text.**
    Attacking alone with one creature, each defender that can legally block it doubles the
    assignments `resolveAttack` enumerates, so `log2(outcomes)` is exactly how many defenders
    can block that attacker. The check demands one attacker blockable by some defenders and
    not others, and no attacker blockable by none. That second half is what stops it being a
    `lethal-evasion` puzzle wearing a different tag.
  - **Unit 1.1's fill added no new tags.** `tap-for-mana` deliberately stays at one exercise:
    with only `TAP_LAND` allowed and an empty hand there is no losing line and no rejectable
    move, so the checker cannot make it discriminating. That is why `1.1-01` is `guided` and
    carries the file's one standing warning; a second such exercise would buy a second warning
    and no teaching. Colour coverage is carried by `colored-vs-generic` instead, now spanning
    red, white, blue, and black.
  - **New Playwright case Learn-09** walks every Tier 1 unit from the unit list and opens each
    unit's first exercise, at both viewports. That is L2b's "a first-time player can complete
    Tier 1 end to end" exit criterion, made executable rather than asserted.
  - **Two authoring errors caught by `units.test.ts`, not by me.** `1.4-07` and `1.4-09` had
    `reasonIncludes` set to the opponent's *starting* life, but `resolveAttack`'s summary
    reports life *after* damage. Annotations corrected to the true output.
  - Scope guard held: two exercise types only, every exercise graded, basic lands only and no
    player-targeted spells per LC-1/LC-2, FLYING and DEFENDER the only keywords used.
  - `learn:check`: 0 errors, 1 warning (unchanged). Vitest `@learn`: 130 -> 155. Playwright:
    26 -> 28.
  - Edited: `src/learn/data/units.ts`, `src/learn/engine/puzzleChecker.ts`,
    `tests/e2e/learn-slice.spec.ts`, `docs/LEARN_CURRICULUM.md`, `docs/LEARN_MODE.md`,
    `docs/LEARN_MODE_ROADMAP.md`, `CLAUDE.md` (pinned baseline 130 -> 155, learn-slice
    16 -> 18).
  - **Next: L2c** -- fan content notice and first public release. That is the last gate.

- **Learn Mode L2b -- Unit 1.3 "Who can attack"** -- 9 exercises (`1.3-01` .. `1.3-09`),
  completing the unit. Tier 1 now stands at 32 of 45 exercises; Units 1.2 and 1.3 are done.
  - Two new skill tags with matching `THEME_CHECKS` written in the same prompt:
    **`defender-cant-attack`** and **`tapped-cant-attack`**. Both use a no-slack rule rather
    than the removal trick `summoning-sickness` uses -- a Wall cannot be un-walled, so the
    check instead requires a creature barred for the right reason plus every winning attacker
    set using every legal attacker. If the puzzle still wins with an attacker left home, the
    barred creature was never the constraint.
  - **`1.4-04` moved to `1.3-01`.** It is a summoning-sickness lesson and this is the
    summoning-sickness unit. `stableId` stays `3.1-04`, so progress carries. The
    `learn-slice.spec.ts` deep link moved with it. Unit 1.4 is now 3 exercises.
  - **Tier 1 target dropped 48 -> 45**, from the `summoning-sickness` move plus the two
    banned keyword skills leaving for Tier 2 last prompt.
  - **Bug fixed in `units.test.ts` phantom-card check.** A card name that is a whole-word
    substring of a longer name was flagged as a phantom every time the longer card was
    legitimately named -- Savannah inside Savannah Lions, and latently Island inside Volcanic
    Island, Tundra inside Tundra Wolves. Present card names are now blanked out longest-first
    before the scan. Verified by injecting a real phantom ("Black Lotus") and confirming the
    check still fails, so this is a narrowed check and not a disabled one.
  - `learn:check`: 0 errors, 1 warning (unchanged). Vitest `@learn`: 114 -> 130. Playwright:
    26, unchanged.
  - Edited: `src/learn/data/units.ts`, `src/learn/engine/puzzleChecker.ts`,
    `src/learn/__tests__/units.test.ts`, `tests/e2e/learn-slice.spec.ts`,
    `docs/LEARN_CURRICULUM.md`, `docs/LEARN_MODE.md`, `docs/LEARN_MODE_ROADMAP.md`,
    `CLAUDE.md` (pinned `@learn` baseline 114 -> 130).
  - Not edited, deliberately: `docs/MECHANICS_INDEX.md`, same reasoning as the Unit 1.2 entry.

- **Learn Mode L2b -- Unit 1.2 "Casting spells"** -- 12 new exercises (`1.2-01` .. `1.2-12`),
  completing the unit. Tier 1 now stands at 24 of 48 exercises.
  - Three new skill tags, each with a matching `THEME_CHECKS` entry written in the same
    prompt per `CLAUDE.md`: **`cast-noncreature`** (goal permanent must not be a creature,
    so an "artifacts are spells too" lesson cannot quietly cast a creature),
    **`pay-exact-mana`** (every winning line must tap every land on the battlefield),
    **`choose-what-to-cast`** (some other card in hand must be affordable from the opening
    board, or there is no choice to make).
  - **`cast-sequencing` drafted then dropped.** It would have required the played land to be
    tapped for the cast, which `land-per-turn` already covers in `1.1-05`/`1.1-07`. Two tags
    for one behaviour splits that skill's evidence across two mastery scores in L8.
    `pay-exact-mana` replaced it.
  - **Correction to L2's curriculum output.** `lethal-first-strike` and `lethal-trample` were
    marked green last prompt on the strength of a runner probe. The probe was right and the
    conclusion was wrong: `units.test.ts` `BLOCKED_KEYWORDS` fails any exercise referencing
    TRAMPLE, BANDING, FIRST_STRIKE, DOUBLE_STRIKE, or DEATHTOUCH, pending the
    damage-assignment gap in `LEARN_MODE.md` section 6. Both tags moved to Tier 2;
    `lethal-flying-defender` replaces them in Unit 1.4 and is the better lesson anyway, since
    it stops `lethal-evasion` teaching "flying always gets through". `LEARN_CURRICULUM.md`
    section 2 gains a policy-constraint subsection so the next author does not repeat this.
  - Cards used are all clear of `BLOCKED_KEYWORDS`: Scathe Zombies, Gray Ogre, Azure Drake,
    Howling Mine, Crusade, Jayemdae Tome, Hill Giant, Keepers of the Faith, Squire, Bog Imp.
    Basic lands only, per the LC-1/LC-2 constraint.
  - `learn:check`: 0 errors, 1 warning (unchanged). Vitest `@learn`: 90 -> 114 (data-driven,
    no test-file edit needed). Playwright: 26, unchanged.
  - Edited: `src/learn/data/units.ts`, `src/learn/engine/puzzleChecker.ts`,
    `docs/LEARN_CURRICULUM.md`, `docs/LEARN_MODE.md`, `docs/LEARN_MODE_ROADMAP.md`,
    `CLAUDE.md` (pinned `@learn` baseline 90 -> 114, per the "never silently" rule).
  - Not edited, deliberately: `docs/MECHANICS_INDEX.md`. Its Tier 2 trigger is a new
    mechanic, card effect handler, or card group. Learn Mode exercises and their theme
    checks are content and content-validation code, not game mechanics, so the trigger is
    not met. Flagging rather than assuming -- say the word and I will add a Learn Mode
    traceability section instead.

- **Learn Mode L2 -- curriculum spine** -- new `docs/LEARN_CURRICULUM.md`, now the authority
  on Learn Mode content. Tier 1 fully specified: 16 skills across 4 units (1.1 Lands and mana,
  1.2 Casting spells, 1.3 Who can attack, 1.4 Winning this turn), 48 target exercises, 13 built,
  35 to author. Every Tier 1 skill verified green by probing `puzzleRunner.ts` directly rather
  than reading its types. Tiers 2 to 5 at skill-name granularity with substrate tags, which is
  the L5 work list. Section 2 records the runner's real capability envelope.
  - **Renumber** (roadmap 4.3): Unit 3.1 "Lethal this turn" -> Unit 1.4 "Winning this turn",
    exercises `3.1-01..04` -> `1.4-01..04`. `id` changed, `stableId` did not, so saved progress
    survives. Deep links `?exercise=3.1-NN` now 404 into the default exercise; no redirect layer
    was built, deliberately, for a pre-release app.
  - **Two runner defects found while drafting**, logged as LC-1/LC-2 in `LEARN_CURRICULUM.md`
    section 7 and `LEARN_MODE.md` section 6. **LC-1**: player-targeted spells are accepted and
    silently do nothing -- the card leaves hand, opponent life is unchanged, no rejection. That
    is a content trap, not a gap, and it blocks burn-for-lethal at every tier. **LC-2**:
    `TAP_LAND` passes `produces[0]`, so dual lands always make their first colour. Both fixes
    belong in L5 slices. Until then L2b authors basic lands only, no player-targeted spells.
  - **Decision made**: the "what a digital client does for you" skill goes in early Tier 2, not
    late Tier 1 (roadmap left this open in 4.4 and section 8).
  - **Decision raised, not made**: applying L2's exit criterion strictly pushes card types, turn
    structure, and blocking out of Tier 1, so the first public release teaches mana, casting, and
    attacking and never names a card type. `LEARN_CURRICULUM.md` section 6 recommends
    generalizing `multiSelect` to a `{stem, options, answer}` shape after the first release, not
    before it. Chris's call.
  - Baseline unchanged: `learn:check` 0 errors / 1 warning, 90 Vitest, 26 Playwright.
  - New: `docs/LEARN_CURRICULUM.md`.
  - Edited: `src/learn/data/units.ts`, `src/learn/__tests__/units.test.ts`,
    `src/learn/__tests__/puzzleChecker.test.ts`, `tests/e2e/learn-slice.spec.ts`,
    `docs/LEARN_MODE.md`, `docs/LEARN_MODE_ROADMAP.md`.
  - Not edited, deliberately: `docs/MECHANICS_INDEX.md`. L2 implements no mechanic, card
    effect handler, or card group, so its Tier 2 trigger condition is not met. LC-1 and LC-2
    are content blockers logged where content authors will read them
    (`LEARN_CURRICULUM.md` section 7, `LEARN_MODE.md` section 6), not bug-fix records.

- **Learn Mode L1 -- persistence, profile, onboarding survey** -- new save layer
  (`src/learn/persistence.ts`, `learn:progress` key, mirrors `usePersistence.ts`'s
  shape-validation pattern), an onboarding survey gating the unit list until answered
  (bypassed by a `?exercise=` deep link), and a derived (not stored) per-unit resume position.
  Four corrections applied to `docs/LEARN_L1_SPEC.md` during implementation: **C1** -- the
  attempt write fires in the event handler (`tapCard`/`attack`/`checkMultiSelect`), never inside
  a `setState` updater, since `React.StrictMode` double-invokes those in dev and would double
  `attempts`. **C2** -- `dailyActivity` now records `attemptsCompleted` and
  `successfulCompletions` separately, crediting every completed attempt, not only successes.
  **C3** -- `monthlyActivity` and `longestStreak` are reserved in the save shape for L9's future
  roll-up; L1 writes empty/zero defaults and implements no roll-up or pruning logic. **C4** -- no
  stored resume position exists; a unit's start index is derived from `exercises` records
  (`lastCompletedAt` presence, not `firstTrySuccess`) every time that unit is re-entered.
  `learn-slice.spec.ts` Learn-01 through Learn-08 pass unmodified. Vitest `@learn`: 57 -> 90.
  Playwright: `learn-slice.spec.ts` unchanged at 16 passing; new `learn-persistence.spec.ts` at
  10 passing.
  - New: `src/learn/persistence.ts`, `src/learn/hooks/useLearnProgress.ts`,
    `src/learn/ui/OnboardingSurvey.tsx`, `src/learn/__tests__/persistence.test.ts`,
    `tests/e2e/learn-persistence.spec.ts`.
  - Edited: `src/learn/engine/types.ts` (`stableId`), `src/learn/data/units.ts` (`stableId` on
    all 12 exercises), `src/learn/hooks/useLessonPlayer.ts`, `src/learn/LearnApp.tsx`,
    `src/learn/ui/learn.css`, `playwright.config.js` (registered the new spec in the
    `mobile-chrome` project's `testMatch`), `CLAUDE.md` (baseline table, Learn Mode section),
    `docs/LEARN_L1_SPEC.md`, `docs/LEARN_MODE.md`, `docs/LEARN_MODE_ROADMAP.md`,
    `docs/COMPONENT_REGISTRY.md`.

## Completed (2026-09-16)
- **Learn Mode decision closure and process fixes** -- audited Learn Mode for doc-to-code
  drift, added a base-freshness rule and a pinned Learn Mode test baseline to `CLAUDE.md`,
  and closed all three open roadmap decisions (physical handling cut, card pool reversed to
  a tagged single database, hosting shared with Shandalar). Wrote `docs/LEARN_L1_SPEC.md`.
  No application code touched.
  - New: `docs/LEARN_L1_SPEC.md`.
  - Edited: `CLAUDE.md`, `docs/LEARN_MODE_ROADMAP.md`, `docs/DECISIONS.md`.
- **Learn Mode canonical model** -- resolved open decision 2. Paper Magic is the canonical
  model at every tier. Digital-client behavior becomes its own mapping skill. Added
  roadmap section 4.4, constrained L2 drafting and L2b authoring, and raised physical
  handling content as a new open decision gating L2. Documents-only change, no code touched.
  - Edited: `docs/LEARN_MODE_ROADMAP.md`, `docs/DECISIONS.md`.
- **Learn Mode release order** -- resolved open decision 1. Tier 1 ships publicly on its
  own, first. Added milestones L2b (Tier 1 content fill, 40-50 exercises, hand-authored)
  and L2c (fan content notice and first public release, pulled forward from L11). Scoped
  L2 so Tier 1 is specified in full and Tiers 2-5 at skill-name granularity only.
  Documents-only change, no code touched.
  - Edited: `docs/LEARN_MODE_ROADMAP.md`, `docs/DECISIONS.md`.

## Completed (2026-09-16)
- **Learn Mode roadmap** -- new `docs/LEARN_MODE_ROADMAP.md`. Five curriculum tiers
  (zero player through judge prep), eleven milestones, fan content posture, open
  decisions. Documents-only change, no code touched.
  - New: `docs/LEARN_MODE_ROADMAP.md`.
  - Edited: `docs/LEARN_MODE.md` (section 7 now history, points at the roadmap),
    `docs/DECISIONS.md` (Learn Mode scope decisions), `docs/ROADMAP.md` (pointer).

## Completed (2026-09-16)
- **Learn Mode Slice 3a** -- 3 new Unit 1.1 exercises (`1.1-06` colored-vs-generic, `1.1-07` land-per-turn, `1.1-08` read-costs multiSelect), each a same-skill parallel to an existing exercise in white/black instead of green/red. No new skill tags, no new files. `npm run learn:check`: 0 errors, 1 warning (unchanged, still the intended `1.1-01` guided warning). `units.test.ts` goes from 20 to 25 tests (data-driven, no test-file edit needed); suite total 52 -> 57.
  - Edited: `src/learn/data/units.ts`, `docs/LEARN_MODE.md`.

## Completed (2026-09-15)
- **Learn Mode Slice 2** -- puzzle checker. `src/learn/engine/puzzleChecker.ts` (pure, imports only the runner) plus `npm run learn:check`. Checks solvable, complete, discriminating, theme, enumerate. All 9 shipped exercises pass with one intended warning on the guided first exercise. 13 new Vitest cases, including 9 mutation cases proving each check fires on a deliberately broken exercise.
  - New: `src/learn/engine/puzzleChecker.ts`, `src/learn/__tests__/puzzleChecker.test.ts`, `scripts/learn-check.js`.
  - Edited: `src/learn/engine/types.ts` (`guided?`), `src/learn/data/units.ts` (1.1-01 flag), `package.json`, `CLAUDE.md`, `docs/LEARN_MODE.md`, `docs/TEST_AUDIT_LOG.md`.

## Completed (2026-09-15)
- **Learn Mode Slice 1** -- new Vite entry `learn.html` (unofficial MTG teaching app on DuelCore). Puzzle runner grades combat against every legal block. 9 exercises across Unit 1.1 (lands and mana) and Unit 3.1 (lethal this turn). No engine, data, hook, or Shandalar UI files touched. See `docs/LEARN_MODE.md`.
  - New: `learn.html`, `src/learn/**`, `tests/e2e/learn-slice.spec.ts` (8 cases, added to the `mobile-chrome` allowlist), `docs/LEARN_MODE.md`.
  - Edited: `vite.config.js` (multi-page input, `learn` tag), `playwright.config.js`, `scripts/run-targeted.js`, `scripts/run-audit.js`, `CLAUDE.md`.

## Completed (2026-09-09)
- **Phaser rendering layer — Phase 1 POC** -- feature-flagged (`?duel=sandbox-phaser`)
  Phaser 4 canvas mounted alongside the existing (unchanged, still-default)
  `DuelScreen`. Renders the player's hand via `handLayout.ts` (pure,
  unit-tested viewport -> card-position math) and animates a tapped land
  from its hand slot to center stage before dispatching `PLAY_LAND` through
  the same sandbox `window.__duelDispatch` hatch Playwright already uses.
  `src/ui/Phaser/` never imports from `src/engine/` (verified by grep); the
  only desktop/mobile difference is the numbers `getHandLayoutConfig()`
  returns. Card art renders as placeholder rectangles + name text rather
  than fetched Scryfall art -- a deliberate scope choice for reliability in
  this POC, not because art loading required an engine import (it doesn't;
  `useCardArt`/`scryfallArt.js` are engine-free). Battlefield, stack,
  targeting, and combat remain untouched -- Phase 2 scope. Go/no-go on
  Phase 2 is open; see `docs/DECISIONS.md` for the hybrid rendering
  decision this phase sets up.
  - New: `src/ui/Phaser/handLayout.ts`, `HandScene.ts`, `PhaserDuelHost.tsx`,
    `src/ui/Phaser/__tests__/handLayout.test.ts` (9 cases),
    `tests/e2e/phaser-hand-poc.spec.ts` (6 cases, added to the
    `mobile-chrome` `testMatch` allowlist in `playwright.config.js`).
  - Edited: `src/App.jsx` (new `SandboxPhaserApp` entry point, copied from
    `SandboxMobileApp`'s config verbatim).
  - `npm install phaser@^4.1.0` -> resolved 4.2.1. Bundle grew from 292.32 kB
    to 676.09 kB gzip (+383.77 kB) -- under the 1.5 MB STOP threshold.

## Up Next (backlog, not scheduled)
- Premodern card effect handlers -- ongoing batched track. Scryfall oracle verification required per batch. Continue the Batch 1A/1B cadence.
- **Resume duel v2** (future): Checkpoint-gated resume -- only safe to load when `stack.length === 0` and phase is in a safe set (MAIN_1, MAIN_2). Requires `LOAD_STATE` reducer (currently dead code) and a gated modal.
- Roadmap Milestone A remaining: A9 only (A1-A8 complete). A9 audit (2026-07-19):
  258 cards absent from `cards.js` across 21 shared-mechanic buckets; the
  upkeep-trigger bucket is in progress -- 13 closed by the A9 Upkeep-Trigger
  Batch, 11 more closed by A9 Upkeep-Trigger Batch 2 (24 landed total; see
  `docs/ROADMAP.md` -- Milestone A for the corrected 27-member bucket count
  and the running 228-card absent total). Remaining upkeep-trigger members are
  blocked on infra this track hasn't built yet (Divine Intervention, All
  Hallow's Eve, Glyph of Delusion -- see the Batch 2 entry below for why). The
  6 phase-restricted "activate only during upkeep" cards reclassified out of
  this bucket are now all closed (Giant Slug 2026-07-20; Dwarven Weaponsmith,
  Hell's Caretaker, Life Matrix, Mirror Universe, Tolaria 2026-07-21).
- A9 damage-prevention/redirect sub-track: all 22 non-legendary cards
  closed (sub-batches 1+2 on 2026-07-28, sub-batch 3 on 2026-07-29, batch 4
  on 2026-08-01, see Completed above). Rasputin Dreamweaver
  (Legendary Creature) shipped in Legendary Creatures Batch 6
  (2026-08-01, see Completed below) via the separately-tracked
  legendary-creature sub-track, not this bucket.
- Legendary-creature sub-track: 49/55 shipped as of Legendary Creatures
  Batch 6 (2026-08-01, see Completed below). 6 remain absent, each deferred
  pending its own scoped prompt (not attempted in Batch 6):
  - **Arcades Sabboth** -- needs a new turn-conditional anthem CDA ("each
    untapped, non-attacking creature you control gets +0/+2", re-evaluated
    live) plus a new 3-color `sacrificeUnless_GWU` upkeep variant. No
    precedent for the anthem shape; scope it alone.
  - **Axelrod Gunnarson** -- needs a generalized "creatures damaged by this
    specific creature this turn" tracker. The only precedent
    (`turnState.sengirDamagedIids`) is hardcoded to Sengir Vampire by name
    check, not reusable -- this card is the trigger to actually generalize
    it (real trigger-pipeline work, own prompt).
  - **Halfdane** -- "change base P/T to target creature's P/T until the end
    of your *next* upkeep" spans a full turn cycle; the established "until
    your next upkeep -> approximate as until end of turn" simplification
    (Erhnam Djinn/Xenic Poltergeist/Gabriel Angelfire) would be materially
    wrong here. Needs real duration-design work, not a reused approximation.
  - **Johan** -- "attacking doesn't tap your creatures this combat if Johan
    is untapped" is a new conditional-vigilance-grant mechanism tied to the
    granting creature's own tapped status. No precedent.
  - **Nebuchadnezzar** -- "choose a card name" has zero precedent anywhere
    in this codebase (no card-naming UI exists at all). Blocks the card
    entirely until that interaction is designed -- not a per-card fix.
  - **Stangg** -- the ETB token (Stangg Twin) and Stangg itself are
    mutually dependent (exile the token if Stangg leaves; sacrifice Stangg
    if the token leaves), a bidirectional linked-pair distinct from
    Tetravus's self-referential remembered-token tracking. Doable, but
    needs a focused prompt to avoid a subtle infinite-loop or
    double-trigger bug.
- Milestone C combat-AI port (`docs/AI_COMBAT_PORT_PLAN.md`) -- not yet batched. `docs/MAGE_GO_AI_REFERENCE.md` has pattern-level notes (not portable code, different license) to weigh when this is planned.

## Completed (2026-08-02)
- **Vitest tag scoping — real fix** -- `--testNamePattern` had zero filtering
  effect in this repo (confirmed directly against Vitest 4.1.5: a nonsense
  pattern and the real pattern produced identical results, every test run every
  time), which is why `test:targeted -- @engine` was silently running the full
  suite. Migrated to Vitest 4.1's native tag system: `vite.config.js` now
  declares `engine`/`overworld`/`mobile`/`premodern` as real tags with
  `strictTags` enforcement, every Vitest test file carries a `@module-tag`
  JSDoc header, and `run-targeted.js`/`run-audit.js` call `--tags-filter`
  instead of `--testNamePattern`. Playwright's `--grep` path was already
  correct and is unchanged. Verified against the live suite: `--tags-filter`
  correctly narrows execution and reproduces the exact same 10-file/15-test
  pre-existing failure set already logged in `TEST_AUDIT_LOG.md`, confirming no
  regression.

## Completed (2026-08-01)
- **A9 Damage Prevention/Redirect bucket, batch 4 (4 cards)** -- Al-abara's
  Carpet, Scarecrow, Whippoorwill, Marble Priest. Closes the A9
  damage-prevention/redirect bucket entirely (22/22 non-legendary cards).
  New `turnState.filteredDamagePrevention` mechanism ({p:[],o:[]}) backs
  Al-abara's Carpet/Scarecrow: repeatable ({T}), player-scoped, standing
  filter ('flying' or 'attackingNonFlying') checked in `hurt()` and NOT
  consumed on match -- distinct from the pre-existing one-time
  exact-source `damageShields`. Not gated on `meta.combat`, per the
  2004-10-04 Oracle ruling that Scarecrow also prevents non-combat damage
  from a matching creature. Whippoorwill's `{G}{G},{T}` curse adds two new
  creature fields -- `cantPreventOrRedirectDamage` (bypasses every
  recipient-side prevention/redirect mechanism, checked in `dmgWithShield`
  and `consumeCreatureDamageShields`, leaving the underlying shield
  unconsumed) and `exileOnDeathThisTurn` (read in `checkDeath` alongside
  the existing `exileNextDeath` global flag) -- reusing the existing
  `cantRegenerateThisTurn` field for its regen clause. Marble Priest adds a
  third `preventDamageFromWalls` clause to the existing
  `staticDamagePrevented` helper (Batch 3), plus an AI-only
  `mustBeBlockedByWalls` forced-block heuristic in `AI.js`'s `planBlock`
  (same precedent as the existing Lure heuristic). No new UI: Carpet/
  Scarecrow reuse the generic untargeted activation button, Whippoorwill
  reuses the existing creature-targeting flow (Kry Shield/Maze of Ith),
  Marble Priest has no activated ability. `CARD_DB`: 731 -> 735. Tests: 22
  Vitest (`tests/scenarios/damage-prevention-batch-4.test.js`), 4
  Playwright x 2 viewports = 8 executions
  (`tests/e2e/damage-prevention-batch-4.spec.js`, chromium only --
  engine-only `page.evaluate` cases, no new UI surface). See
  `docs/MECHANICS_INDEX.md` -- Batch: Damage Prevention/Redirect 4.
- **Legendary Creatures Batch 6 (9 cards)** -- Sol'kanar the Swamp King,
  Boris Devilboon, Gosta Dirk, Lord Magnus, Ur-Drago, Livonya Silone,
  Rubinia Soulsinger, Ayesha Tanaka, Rasputin Dreamweaver. Four new shared
  mechanisms: (1) landwalk nullification (`nullifiesLandwalk` field,
  checked globally across both battlefields in `canBlockDuel()` -- Gosta
  Dirk/island, Lord Magnus/plains+forest, Ur-Drago/swamp); (2) legendary
  landwalk (`landwalkLegendary` field, reuses `isLegendary()` from the
  Legend Rule Infrastructure batch -- Livonya Silone; a no-op until one of
  the 5 still-absent Legendary Lands ships); (3) a new
  `whileGrantorControlledAndTapped` `checkControlGrants()` condition
  (Rubinia Soulsinger's `rubiniaSteal`, modeled on Old Man of the Sea's
  `whileTappedAndPowerLte` but with no power ceiling); (4) a colored/
  ability-aware extension to `pendingConditionalCounter`/
  `CONDITIONAL_COUNTER_CHOICE` -- new `costColor` (deduct one specific
  color instead of generic cheapest-first) and `targetIsAbility` (skip the
  graveyard move on decline, since the target is an ability, not a spell)
  fields, used by Ayesha Tanaka's `counterActivatedAbilityUnlessPay`.
  Discovered and fixed two real pre-existing UI gaps while wiring Ayesha's
  targeting flow: `isCounterEffect()`/`ACTIVATE_TARGET_EFFECTS` only
  recognized spell-shaped `card.effect`, never an activated ability's
  `card.activated.effect` (extended additively); and the stack-targeting
  gate in `DuelScreen.tsx`/`DuelScreenMobile.tsx` derived `sourceCard` from
  hand only, so an activated-ability counter effect could never open the
  stack-click flow at all (fixed to check `card.activated`/battlefield too,
  mirroring the existing kind-aware lookup already used by `castPrompt`).
  Also fixed the AI's `pendingConditionalCounter` auto-resolve
  (`useDuelController.ts`) to read the already-computed `canPay` flag
  instead of recomputing a generic `totalMana >= cost` check -- harmless
  for Force Spike/Power Sink's generic costs, but would have let the AI
  "pay" a colored cost (Ayesha's `{W}`) without actually holding that
  color. Boris Devilboon adds a Minor Demon token
  (`src/data/tokens.js`). Rasputin Dreamweaver enters with 7 DREAM
  counters (`etbCounters`) and exposes its two counter-cost abilities via
  the `activatedAbilities[]` array (a card can only have one
  `card.activated` object); each resolves immediately without the stack,
  matching every other array-shaped ability in this codebase (Mishra's
  Factory, Pyramids, Vaevictis Asmadi, Safe Haven, Voodoo Doll). `CARD_DB`:
  735 -> 744. Legendary-creature sub-track: 40 -> 49 shipped (49/55); 6
  remain absent, deferred to their own prompts (see Up Next above).
  6 of the original 15 candidates deferred (Arcades Sabboth, Axelrod
  Gunnarson, Halfdane, Johan, Nebuchadnezzar, Stangg -- see Up Next).
  Tests: 34 Vitest (`tests/scenarios/legendary-creatures-batch-6.test.js`),
  6 Playwright x 2 viewports = 12 executions
  (`tests/e2e/legendary-creatures-batch-6.spec.js`). See
  `docs/MECHANICS_INDEX.md` -- Legendary Creatures Batch 6.

## Completed (2026-07-29)
- **A9 Damage Prevention/Redirect bucket, sub-batch 3 (6 cards)** -- Bronze
  Horse, Enchanted Being, Demonic Torment, Wall of Putrid Flesh, Wall of
  Shadows, Wall of Vapor. Closes the A9 damage-prevention/redirect bucket's
  final 6 non-legendary cards (18/22 closed by sub-batches 1+2; all 22 now
  closed). Three new per-creature flags
  (`preventDamageFromEnchanted`/`preventDamageFromBlocked`/
  `preventDamageFromTargetingSpellsIfOtherCreature`) and two new Aura `mod`
  fields (`cantAttack`/`preventCombatDamageBySelf`), all static abilities on
  vanilla creatures or a single Aura -- no new UI, targeting registration,
  or activated ability needed. A single `staticDamagePrevented` helper in
  `resolveCombat` covers all three combat-facing preventions at the 14
  existing damage-application call sites (7 first-strike pass, 7 regular
  pass); two new non-combat checks were added to `hurtCreature()` (Wall of
  Putrid Flesh's broader `'all'` scope, Bronze Horse's targeting-spell
  check); one new check was added to the `DECLARE_ATTACKER` reducer case
  (Demonic Torment's `cantAttack`). Wall of Shadows' "can't be the target of
  spells/abilities that can target only Walls" clause is a documented no-op
  (no such targeting restriction exists anywhere in this engine). `CARD_DB`:
  725 -> 731. Tests: 19 Vitest
  (`tests/scenarios/damage-prevention-batch-3.test.js`), 6 Playwright x 2
  viewports = 12 executions
  (`tests/e2e/damage-prevention-batch-3.spec.js`, chromium only --
  engine-only `page.evaluate` cases, no new UI surface). See
  `docs/MECHANICS_INDEX.md` -- Batch: Damage Prevention/Redirect 3.

## Completed (2026-07-28)
- **Legendary Creatures Batch 5: Rampage Keyword (4 cards)** -- Chromium,
  Marhault Elsdragon, Hunding Gjornersen, Gabriel Angelfire. Introduces the
  Rampage keyword: resolved generically once per combat in `DuelCore.js`'s
  `advPhase()` at the `COMBAT_BLOCKERS` -> `COMBAT_AFTER_BLOCKERS`
  transition (same keyword-driven-inline-scan idiom as the existing
  `MUST_ATTACK` auto-declare block, not a named per-card trigger), applying
  `+N*(blockers-1)` via the existing `eotBuffs` bucket. Chromium's
  `sacrificeUnless_WUB` upkeep tax copies `sacrificeUnless_RGW`/`UBR`/`BRG`
  (Palladia-Mors/Nicol Bolas/Vaevictis Asmadi, Batch 3) verbatim, including
  their documented mana-burn-first quirk (mana always wipes before the
  affordability check runs, so the tax is never actually payable through the
  normal upkeep transition -- pre-existing, protected-file behavior, not
  something this batch introduced or was asked to fix). Gabriel Angelfire's
  "choose flying/first strike/trample/rampage 3 until your next upkeep" is
  approximated as "until end of turn" via `eotBuffs` -- the same
  simplification already established for that exact wording on Erhnam Djinn
  and Xenic Poltergeist; AI auto-grants rampage 3, human gets a new
  `gabrielAngelfireUpkeep` upkeep-choice modal (`GabrielAngelfireUpkeepModal.tsx`,
  registered in `upkeepChoiceRegistry.tsx`, modeled on `LandPickerUpkeepModal.tsx`
  with 4 fixed options instead of a dynamic land list). No legend-rule work
  needed (generic, `type`-string-driven). Closes 4 more of A9's
  legendary-creature count: 38 of 55 (34 from Batch 1+2/Cleanup/Batch 3/
  Batch 4, plus these 4); see `docs/ROADMAP.md` A9 for the remaining
  backlog. Tests: 8 Vitest
  (`tests/scenarios/legendary-creatures-batch-5-rampage.test.js`), 2
  Playwright (`tests/e2e/legendary-creatures-batch-5-rampage.spec.js`, 1
  file x 2 viewports -- desktop and mobile both exercised directly by the
  spec itself via `test.use({viewport})`, same pattern as
  `tests/e2e/upkeep-batch-a9.spec.js`, covering Gabriel Angelfire's upkeep
  modal and all 4 option buttons; the other 3 cards and the Rampage combat
  math itself are engine-only, no new UI surface, so Vitest-only). See
  `docs/MECHANICS_INDEX.md` -- Legendary Creatures Batch 5: Rampage Keyword.
- **A9 Damage Prevention/Redirect bucket, sub-batches 1+2 (12 cards)** --
  Horn of Deafening, Subdue, Feint, Reverberation, Indestructible Aura,
  Silhouette, Kry Shield, Maze of Ith, Glyph of Destruction, Dark Sphere,
  Nova Pentacle, Telekinesis. Two new per-creature flags
  (`preventAllDamageToThisTurn`/`preventAllDamageByThisTurn`, both
  cleared at `CLEANUP`), two new `hurt()` shield modes (`preventHalf` for
  Dark Sphere's half-damage rounding, `redirectToCreature` for Nova
  Pentacle's redirect-to-a-creature), a new `redirectInstead` mode for
  Reverberation (distinct from Eye for an Eye's `redirect` mode, which
  wrongly would have also dealt the primary damage to the original target --
  Reverberation's "instead" wording needs the original target to take
  zero), a `destroyAtNextEnd` delayed-destroy field (Glyph of Destruction,
  sibling to `returnToHandNextEnd`), and an `untapStepsSkipRemaining`
  countdown field (Telekinesis, sibling to `skipNextUntap`). Silhouette
  shares Indestructible Aura's case verbatim (SIMPLIFICATION: "all damage
  this turn" instead of tracking targeting provenance); Nova Pentacle's
  "opponent's choice" of redirect target is auto-picked (no picker UI
  exists for that shape). No `DuelScreen.tsx`/`DuelScreenMobile.tsx`
  changes -- every effect reuses the existing generic creature-target flow
  or the existing damage-shield-choice modal via data-only Set additions
  in `useDuelController.ts`. `CARD_DB`: 713 -> 725. Tests: 23 Vitest
  (`tests/scenarios/damage-prevention-batch-1-2.test.js`), 8 Playwright
  (`tests/e2e/damage-prevention-batch-1-2.spec.js`, chromium only --
  engine-only `page.evaluate` cases, no new UI surface). See
  `docs/MECHANICS_INDEX.md` -- Batch: Damage Prevention/Redirect 1+2.

## Completed (2026-07-23)
- **Batch: Enemy Deck Audit Coverage (follow-up, 6 cards)** -- closes the
  gaps deliberately deferred by the 2026-07-20 "Enemy Deck Audit -- Missing
  Cards" batch (Ragman, Zephyr Falcons, Whimsy, the 4 non-white Mana
  Batteries, V. Enchantress, Deep Water, Abu Jafar). Of those 8 deck-file
  names, 4 (Ragman, Zephyr Falcons, V. Enchantress, Abu Jafar) already had
  matching `CARD_DB` entries under their real Scryfall names (Rag Man,
  Zephyr Falcon, Verduran Enchantress, Abu Ja'far) -- the gap was
  `tools/enemy-deck-audit/analyze.mjs`'s `ALIASES` table missing the
  deck-file spelling, not a missing card; fixed with 4 new alias entries.
  The other 6 needed genuine new `CARD_DB` entries, all `effect:"STUB"`:
  `black_mana_battery`, `blue_mana_battery`, `green_mana_battery`,
  `red_mana_battery` (siblings of the pre-existing `white_mana_battery`),
  `whimsy`, `deep_water`. `CARD_DB`: 703 -> 709. Audit now reports 100%
  coverage on both `original` and `spells-of-the-ancients` enemy deck packs
  (Prismatic Dragon, previously the last deferred gap, was already resolved
  by the prior batch). See `docs/MECHANICS_INDEX.md` -- Batch: Enemy Deck
  Audit Coverage (6 cards) for full detail.
  Tests: 5 Vitest (`tests/scenarios/enemy-deck-audit-stub-batch.test.js`), 0
  Playwright (data-only change, no UI surface).
- **Fix: OUB-24 / SAC-21 stale STUB count assertions** -- both tests counted
  `effect:"STUB"` occurrences via a raw-text regex on `cards.js` source,
  which also matched a comment on line 819 (giving 30 vs. the real 29), and
  asserted an exact global STUB total -- an invariant that keeps drifting
  now that STUB cards are a normal, ongoing backlog rather than a fixed
  milestone. Replaced both with named-card checks parsed from `CARD_DB`
  directly: OUB-24 now asserts `blaze_of_glory` and `ring_of_maruf` stay
  non-STUB; SAC-21 now asserts `sacrifice` stays non-STUB. No engine files
  touched. Tests: 2 Vitest cases modified in place in
  `tests/scenarios/oubliette.test.js` and
  `tests/scenarios/additional-cost-sacrifice.test.js` (net zero test-case
  count change), 0 Playwright.
- **Known open issues (found while running `test:targeted -- @engine` for
  the batch above, confirmed pre-existing via a clean-checkout comparison,
  not caused by this batch):**
  - Same stale-count pattern also currently fails in
    `tests/scenarios/animate-artifact.test.js` (`AA-23`),
    `tests/scenarios/ring-of-maruf.test.js` (`RM-22`), and
    `tests/scenarios/gloom.test.js` (`GLOOM-22`) -- all assert an exact
    remaining-STUB-count or STUB-membership that's since drifted.
  - `tests/scenarios/tap-centralization.test.js` (`TAP-14`),
    `tests/scenarios/coral-helm.test.js` (`HELM-02`),
    `tests/scenarios/raging-river.test.js` (`RR-17`),
    `tests/scenarios/guardian-angel.test.js` (`GA-01`, `GA-03`), and
    `tests/scenarios/aladdins-lamp.test.js` (`AL-01`, `AL-02`, `AL-03`,
    `AL-04`, `AL-14`) also fail on a clean `main` checkout, unrelated to any
    card/engine file this batch touched. Not diagnosed further here (out of
    scope for a data-only batch); flagging so a future pass doesn't have to
    rediscover that these predate it.
  - `validateCardIds()` in `src/data/cards.js` has the same diacritic/
    apostrophe-regex bug fixed in `analyze.mjs` here, logging false-positive
    ID-mismatch warnings on every dev-mode run (e.g. `hells_caretaker` ->
    `hellss_caretaker` for "Hell's Caretaker", plus the ~14 previously
    logged for other accented/apostrophe cards) -- separate fix, not
    bundled here.

## Completed (2026-07-21)
- **A9 Upkeep-Restricted Activated-Ability Batch (5 cards)** -- Dwarven
  Weaponsmith, Hell's Caretaker, Life Matrix, Mirror Universe, Tolaria.
  `CARD_DB`: 698 -> 703. Closes the remaining 5 of the 6 cards deferred from
  A9 Upkeep-Trigger Batch 2 as "activate only during upkeep" activated
  abilities rather than upkeep triggers (the 6th, Giant Slug, closed
  2026-07-20, see above). Two reusable patterns: a new `anyUpkeepOnly` gate
  flag (sibling to `myUpkeepOnly`, no `s.active` constraint -- Tolaria's
  "activate only during any upkeep step"), and Life Matrix's combination of
  the Regeneration Aura's grant-if-none-present convention with the
  counter-cost regen idiom (Scavenging Ghoul/Triskelion) to grant a new
  activated ability onto an arbitrary target creature. Hell's Caretaker
  reuses the `regrowthCreature`/`gyCardChoice` mechanism redirected to "bf"
  instead of "hand"; per a 2018-03-16 ruling it can be the creature
  sacrificed to pay its own cost but never targets itself. Mirror Universe
  adds a new `exchangeLifeTotals` effect (no prior life-exchange effect
  existed, though both halves were precedented). Tolaria is a dual-ability
  land, same shape as Strip Mine.
  Two issues found and logged (not fixed -- both are in files out of this
  batch's scope): a pre-existing `layers.js` Layer-6 filter bug
  (`e.layer === 6` compares a number against the string `'6'` that
  `removeFlying`/`removeBandingEOT` set, so the removeKeywords effect is
  silently dropped -- predates this batch, already affecting Radjan Spirit);
  and a UI click-routing gap where dual-ability lands (Tolaria, pre-existing
  Strip Mine) have no click path to their non-mana ability on either
  screen, since untapped-land clicks always tap for mana first on both
  desktop and mobile. See `docs/MECHANICS_INDEX.md` -- A9 Upkeep-Restricted
  Activated-Ability Batch for full detail.
  Tests: 17 Vitest (`tests/scenarios/a9-upkeep-activated-batch.test.js` x13,
  `tests/scenarios/life-matrix.test.js` x4), 4 Playwright (1 file x 2
  viewports, `tests/e2e/a9-upkeep-activated-batch.spec.js`).

## Completed (2026-07-20)
- **A9 Upkeep-Trigger Batch 2 (11 cards)** -- Fasting, Primordial Ooze, Psychic
  Allergy, Safe Haven, Takklemaggot, The Abyss, Venarian Gold, Voodoo Doll,
  Cocoon, Season of the Witch, Worms of the Earth. `CARD_DB`: 686 -> 697.
  Excluded from this batch (with reasons, so they don't get re-scoped by
  accident): **Divine Intervention** (its "game is a draw" end condition has
  no engine precedent -- `ns.over` only ever sets a binary winner); **All
  Hallow's Eve** (triggers from the exile zone, which the upkeep loop doesn't
  scan); **Glyph of Delusion** (dynamically grants a new upkeep effect onto an
  arbitrary creature at cast time -- no generic granted-ability system
  exists); **Dwarven Weaponsmith, Giant Slug, Hell's Caretaker, Life Matrix,
  Mirror Universe, Tolaria** (6 cards -- these are "activate only during
  upkeep" activated abilities, a different mechanic than an upkeep trigger;
  Giant Slug closed 2026-07-20, see below; the other 5 closed 2026-07-21, see
  A9 Upkeep-Restricted Activated-Ability Batch below);
  **Rapid Fire** (a Rampage-granting combat trick, not upkeep-related --
  belongs with the deferred Rampage infra work). See `docs/ROADMAP.md` --
  Milestone A for the corrected upkeep-trigger bucket accounting.
  New primitives, reusable by future cards: a land-lock check (`Worms of the
  Earth`, gated at the `PLAY_LAND` reducer case and at the top of `zMove`),
  and a counter-gated "doesn't untap normally" idiom (`Venarian Gold`'s own
  SLEEP counter, `Cocoon`'s attached Aura's own PUPA counter) extending the
  existing static-flag version. Takklemaggot's death-triggered
  reattach-or-become-a-pinger sequence uses a new `pendingChoice` kind
  (`takklemaggotReattachChoice`, created directly from `zMove`'s aura-cascade,
  same "not a triggered ability" convention as Alchor's Tomb's `colorChoice`)
  since an embedded `enchantments[]` record has no `triggeredAbilities` slot
  the `emitEvent` scan would find.
  Four new upkeep-choice modals (`SafeHavenUpkeepModal`,
  `WormsOfTheEarthUpkeepModal`, `SeasonOfTheWitchUpkeepModal`,
  `PsychicAllergyUpkeepModal`), registered in `upkeepChoiceRegistry.tsx`.
  Tests: 31 Vitest (`tests/scenarios/upkeep-counter-batch-a9-2.test.js` x10,
  `upkeep-aura-and-eachplayer-batch-a9-2.test.js` x12,
  `upkeep-choice-batch-a9-2.test.js` x9), 4 Playwright
  (`tests/e2e/upkeep-batch-a9-2.spec.js`, 2 cases x 2 viewports). See
  `docs/MECHANICS_INDEX.md` -- A9 Upkeep-Trigger Batch 2 (11 cards).
- **Enemy Deck Audit: false-positive fixes + 23 missing cards** -- fixed 3 bug
  categories in `tools/enemy-deck-audit/analyze.mjs` (from not-yet-merged PR
  #355) that caused 15 of ~39 reported "missing" cards to be false positives:
  a Unicode-diacritics bug in `slugify()` (6 cards -- Dandân, Juzám Djinn,
  El-Hajjâj, Ghazbán Ogre, Khabál Ghoul, Junún Efreet), 9 spacing/typo/old-
  possessive-form `ALIASES` entries, and old Shandalar-manual naming in the
  `original` pack for 2 cards whose real Scryfall names differ ("Necropolis
  of Azaar" -> Necropolis of Azar; "Knights of the Rainbow Vale" -> Rainbow
  Knights, neither of which exists under the longer/double-a name -- verified
  during research, not part of the original false-positive list). A 16th
  false positive turned up mid-batch: "Mons Goblin Raiders" (both packs) was
  already in `CARD_DB` as "Mons's Goblin Raiders", just missing an alias for
  the apostrophe-dropped deck-file spelling.
  Added 23 genuinely-missing cards to `CARD_DB` (19 from
  `scryfall/shandalar-card-pool.json`, 4 live-fetched from Scryfall), all
  `effect:"STUB"` with full oracle text -- see `docs/MECHANICS_INDEX.md` --
  Batch: Enemy Deck Audit -- Missing Cards for the full id list, naming-
  correction detail, and the `nafs_asp`/`Naf's Asp` data-quality flag.
  Coverage: original 95.7% -> 97.4% (Part 1) -> 99.7% (Part 2);
  spells-of-the-ancients 96.1% -> 98.4% -> 99.8%. Remaining gaps (Ragman,
  Zephyr Falcons, Whimsy, 4 non-white Mana Batteries, V. Enchantress, Deep
  Water, Abu Jafar) are out of this batch's scope, deferred.
  Tests: 8 Vitest (`tests/scenarios/enemy-deck-audit-missing-cards.test.js`),
  1 Playwright spec x 2 projects (`tests/e2e/enemy-deck-audit-missing-cards.spec.ts`,
  added to the `mobile-chrome` project's `testMatch` list in
  `playwright.config.js`).
- **Giant Slug (1 card)** -- `CARD_DB`: 697 -> 698. **Record correction:**
  this card was excluded from A9 Upkeep-Trigger Batch 2 above as an
  "activate only during upkeep" activated ability, distinct from an upkeep
  trigger -- accurate as far as it went, but a separate later claim (that
  implementing it would require net-new delayed/scheduled-effect
  infrastructure for a "next upkeep" one-shot) was wrong: Hazezon Tamar's
  `pendingUpkeepTokens` array (same batch, above) already covers exactly
  this shape. Implemented as `pendingUpkeepLandwalk`, a sibling array to
  `pendingUpkeepTokens` -- both are now named as one general pattern
  ("delayed one-shot effect at a specific player's next upkeep") in
  `docs/MECHANICS_INDEX.md` so the next card needing it doesn't require
  re-discovering the shape. The land-type choice reuses Phantasmal Terrain's
  `basicLandTypeChoice` `pendingChoice` kind verbatim (new `grantsLandwalkEOT`
  flag distinguishes it from that card's land-recolor use); the landwalk
  grant reuses Jump/Stone Giant's `grantFlyingEOT` `eotBuffs` shape so it
  expires naturally at `CLEANUP`. **Data correction:** the prompt's
  Forge-derived card data (`4G`, 4/4, green) did not match Scryfall --
  implemented against the actual printing per the local pool cache
  (`{1}{B}`, 1/1, black, Chronicles, rarity C). No new AI heuristic needed
  (existing generic `pendingChoice` fallback already answers it) and no
  interaction issue with Holy Ground's landwalk suppression (already
  keyword-source-agnostic in `layers.js`) -- both were pre-flight STOP
  conditions on this prompt, checked and cleared without stopping.
  Tests: 5 Vitest (`tests/scenarios/giant-slug.test.js`). No Playwright (no
  new modal shape). See `docs/MECHANICS_INDEX.md` -- Giant Slug.

## Completed (2026-07-19)
- **A9 Upkeep-Trigger Batch (13 cards)** -- Serendib Efreet, Cursed Land, Copper
  Tablet, Storm World, Junún Efreet, Curse Artifact, The Fallen, Serendib Djinn,
  Dance of Many, Forethought Amulet, Hazezon Tamar, Rohgahh of Kher Keep, Mana
  Vortex. Adds `anthemNamed` (name-matched static anthem in `layers.js`),
  `pendingUpkeepTokens` (Hazezon Tamar's delayed upkeep tokens, parallel to Rukh
  Egg's `pendingEndStepTokens`), a narrowly-scoped damage-reduction replacement
  effect in `hurt()` (Forethought Amulet), and a `sacrificeLand` sibling to the
  existing `sacrificeCreature` additionalCost gate at 4 sites (2 more than
  originally scoped -- `selectAdditionalCost`'s click-eligibility filter and the
  `DuelScreen.tsx`/`DuelScreenMobile.tsx` click-routing gates one level up both
  also hardcoded `isCre`). Three new upkeep-choice modals
  (`CurseArtifactUpkeepModal`, `RohgahhUpkeepModal`, `LandPickerUpkeepModal`).
  Tests: 29 Vitest (`tests/scenarios/upkeep-damage-batch-a9.test.js`,
  `upkeep-sacrifice-batch-a9.test.js`, `upkeep-delayed-and-control-a9.test.js`),
  6 Playwright (`tests/e2e/upkeep-batch-a9.spec.js`, 3 cases x 2 viewports). See
  `docs/MECHANICS_INDEX.md` -- A9 Upkeep-Trigger Batch (13 cards).
- **Legend Rule / Legendary Creatures Mobile Spec Gap** -- `legend-rule.spec.js`
  (LEGEND-E06) and `legendary-creatures-batch-1-2.spec.js` (LGB-E08) both render
  the real `ChoiceModal` via the sandbox harness but were never in
  `playwright.config.js`'s `mobile-chrome` `testMatch` allowlist, so neither had
  ever actually been verified against the mobile viewport despite
  `legendary-creatures-batch-1-2.spec.js`'s header comment claiming otherwise.
  Fix: added both files to the allowlist, no test-code changes. Other spec
  files across the suite may carry the same unverified assumption in their
  header comments -- out of scope for this fix, which only touched the two
  files flagged. Tests: 0 Vitest, 2 Playwright files (14 cases) now also
  verified passing under `mobile-chrome` (28 total executions across both
  projects). See `docs/MECHANICS_INDEX.md` -- Legend Rule / Legendary
  Creatures Mobile Spec Gap.
- **Legendary Creatures Batch 4 (4 cards)** -- Lady Evangela, Angus Mackenzie,
  Dakkon Blackblade, Tetsuo Umezawa. Angus Mackenzie's "Prevent all combat damage
  that would be dealt this turn" reuses the existing `fog` effect directly as an
  activated ability (the same effect Fog/Holy Day/Darkness already use as a
  spell) -- no new resolveEff case needed. Its "Activate only before the combat
  damage step" restriction is a new `beforeCombatDamageOnly` field, checked in
  `DuelCore.js` alongside `myUpkeepOnly`/`myTurnOnly` via
  `PHASE_SEQUENCE.indexOf(s.phase) >= PHASE_SEQUENCE.indexOf(PHASE.COMBAT_DAMAGE)`
  (resets naturally each turn when phase cycles back to `UNTAP`). Lady Evangela's
  "Prevent all combat damage that would be dealt by target creature this turn" is
  a one-shot, single-target sibling of Sewers of Estark's `preventCombatDamageDealt`
  flag (new `preventCombatDamageDealtTarget` case) -- that flag is already checked
  at all 6 attacker/blocker combat-damage checkpoints and cleared at CLEANUP, so no
  new damage-prevention mechanism or state tracking was needed, just a new case
  that sets it unconditionally on the chosen target instead of deriving it from
  attacking/blocking state. Dakkon Blackblade's "power and toughness are each
  equal to the number of lands you control" adds a new `landCount` evaluator to
  `CDA_EVALUATORS` in `layers.js` (same shape as `swampCount`/`forestCount`,
  counting all lands instead of a subtype), wired via `layerDef` with
  `power:0,toughness:0` matching the Plague Rats/Nightmare/Keldon Warlord CDA
  convention. Tetsuo Umezawa's "can't be the target of Aura spells" reuses Bartel
  Runeaxe's `cantBeTargetOfAuraSpells` flag directly; its "Destroy target tapped
  or blocking creature" is a new `destroyTappedOrBlocking` case (same shape as
  `destroyTapped`/`destroyEnchantedCreature`, predicate widened to
  `tgtC.tapped || tgtC.blocking != null`), registered in **both**
  `CREATURE_ONLY_TARGET_EFFECTS` and `ACTIVATE_TARGET_EFFECTS` in
  `useDuelController.ts` (along with `preventCombatDamageDealtTarget`) --
  double-checked live against the exact split-registration gap Bug 1 from the
  Bugfixes batch above already flagged once. No AI.js changes: consistent with
  every other single-creature-sourced targeted activated ability added in prior
  legendary-creature batches (`pingCombatant2`/`pingCombatant3`/
  `destroyEnchantedCreature` are also absent from `AI.js`), these new effects are
  not wired into AI decision-making -- a pre-existing, non-blocking pattern, not a
  new gap. Closes 4 more of A9's legendary-creature count: 34 of 55 (30 from
  Batch 1+2/Cleanup/Batch 3, plus these 4); see `docs/ROADMAP.md` A9 for the
  remaining backlog. Tests: 14 Vitest
  (`tests/scenarios/legendary-creatures-batch-4.test.js`), 6 Playwright
  (`tests/e2e/legendary-creatures-batch-4.spec.js`, engine-only `page.evaluate`
  cases, `chromium` project only -- matches the precedent set by
  `legendary-creatures-batch-3.spec.js`/`legendary-creatures-cleanup.spec.js`
  for cards with no UI-visible interaction beyond existing targeting/activation
  flows; no `DuelScreen.tsx`/`DuelScreenMobile.tsx` changes were needed). See
  `docs/MECHANICS_INDEX.md` -- Legendary Creatures Batch 4.
- **Legendary Creatures Bugfixes (3 bugs)** -- fixes the three bugs surfaced (found,
  not fixed) by the Legendary Creatures Cleanup batch's completion report below.
  Bug 1: Ramses Overdark's `destroyEnchantedCreature` was registered in
  `CREATURE_ONLY_TARGET_EFFECTS` but missing from `ACTIVATE_TARGET_EFFECTS`, so
  `beginActivateFlow` never opened its targeting step -- added the missing
  registration and removed the now-stale comment documenting the gap. Bug 2: no
  `myTurnOnly`-style gate existed for "Activate only during your turn." abilities
  -- added the check in `DuelCore.js` alongside `myUpkeepOnly`, and `myTurnOnly:
  true` to both Gwendlyn Di Corci's (new) and Rag Man's (pre-existing,
  already-shipped) `activated` ability data; Chris explicitly approved fixing the
  inherited Rag Man gap alongside Gwendlyn's. Bug 3: Regrowth/Adun Oakenshield had
  no graveyard-card-picker UI, silently taking the most-recent card -- added a new
  `gyCardChoice` `pendingChoice` (2+ eligible cards) reusing the existing
  `createPendingChoice()`/`ChoiceModal.tsx` mechanism, with a new deterministic AI
  policy `chooseGYCardReturn` (`AI.js`). Exactly-1-eligible auto-select behavior is
  preserved, so existing Regrowth/Adun Oakenshield coverage is unaffected except
  one pre-existing regression test whose fixture had 2 eligible cards, updated to
  resolve through `RESOLVE_CHOICE` (same asserted outcome). Tests: 12 Vitest
  (`tests/scenarios/legendary-creatures-bugfixes.test.js`), 5 Playwright
  (`tests/e2e/legendary-creatures-bugfixes.spec.js`, added to
  `playwright.config.js`'s `mobile-chrome` `testMatch` allowlist). See
  `docs/MECHANICS_INDEX.md` -- Legendary Creatures Bugfixes.

## Completed (2026-07-18)
- **Legendary Creatures Cleanup (6 cards)** -- the 5 cards deferred from Batch 1+2
  (Xira Arien, Tor Wauki, Lady Caleria, Gwendlyn Di Corci, Adun Oakenshield) plus
  Kei Takahashi (left out of Batch 1+2's scope by an unrelated counting mistake).
  Each fix is a small, localized parameterization of a near-miss `DuelCore.js`
  case, not a new subsystem: `draw1` (Xira Arien) and `discardOne` (Gwendlyn Di
  Corci) each gained a `tgt`-respecting fallback shared, in place, with the
  pre-existing card that used them (Library of Alexandria/Jayemdae
  Tome/Jandor's Ring/Book of Rass/Greed for `draw1`; Rag Man/Disrupting Scepter
  for `discardOne`) -- safe because neither pre-existing card ever passes a
  `tgt`, so the old caster-only/opp-only fallback is unchanged for them.
  `regrowthCreature` (Adun Oakenshield) similarly gained `regrowth`'s
  `tgt`-respecting graveyard lookup in place, safe for the same reason (Raise
  Dead never passes a `tgt` either). `pingCombatant` (Tor Wauki/Lady Caleria)
  and `preventDamage1Creature` (Kei Takahashi, reusing Oasis's shape) each got
  new sibling cases (`pingCombatant2`/`pingCombatant3`, `preventDamage2Creature`)
  instead of an in-place edit, since D'Avenant Archer and Oasis both depend on
  their fixed 1-damage amount. **Scope discrepancy found and resolved with
  Chris mid-prompt:** none of this is reachable from the actual UI without
  also registering the new targeting-effect names in `useDuelController.ts`'s
  `ACTIVATE_TARGET_EFFECTS`/`CREATURE_ONLY_TARGET_EFFECTS`/
  `PLAYER_ONLY_TARGET_EFFECTS`/`PLAYER_TARGETABLE_ABILITY_EFFECTS` sets --
  a protected file the prompt's engine-edit approval didn't name (only
  `cards.js`/`DuelCore.js` were named). Confirmed live that without this,
  clicking any of these 5 abilities in the real UI would activate immediately
  with no target prompt and silently fizzle -- the same class of gap that
  caused the original Batch 1+2 deferral, one layer deeper. Chris approved
  expanding scope to add the new (purely additive) `Set` entries, mirroring
  the same registration pattern already used for Ramses Overdark/Bartel
  Runeaxe/Jade Monolith in prior batches; no existing registration was
  changed. `draw1Tgt`/`discardOneTgt` are new sibling *effect names* (not
  reused on the old cards) for the same in-place-unsafe-to-register reason --
  registering `draw1`/`discardOne` themselves in `ACTIVATE_TARGET_EFFECTS`
  would force an unwanted extra target-click onto Library of
  Alexandria/Jayemdae Tome/Jandor's Ring/Book of Rass/Greed/Rag Man/Disrupting
  Scepter, none of which currently prompt for one. Also found and logged
  (not fixed, per CLAUDE.md's protected-file rule): Ramses Overdark's
  `destroyEnchantedCreature` was never added to `ACTIVATE_TARGET_EFFECTS` in
  Batch 1+2, so its ability has been unreachable via the live UI since it
  shipped -- a pre-existing gap, unrelated to this batch's 6 cards, noted
  inline in `useDuelController.ts`. Gwendlyn Di Corci's and Rag Man's shared
  "Activate only during your turn" restriction is not enforced by either card
  (no `myTurnOnly`-style gate exists anywhere in the engine, only
  `myUpkeepOnly` and other phase-scoped fields) -- an inherited, pre-existing
  gap, not a new regression, left undocumented-but-unfixed exactly as Rag
  Man's copy of the same gap already was. Adun Oakenshield's `tgt`-respecting
  graveyard lookup is real in `DuelCore.js` but currently has no matching
  graveyard-card-picker UI (Regrowth has the identical, pre-existing gap --
  the human player has never been able to choose a specific graveyard card
  for either card; only the read-only AI passes an explicit `tgt`, which
  happens to already equal the most-recent-card fallback). Closes 6 more of
  A9's legendary-creature count: 30 of 55 (24 from Batch 1+2 + Batch 3, plus
  these 6); see `docs/ROADMAP.md` A9 for the remaining backlog. Tests: 16
  Vitest (`tests/scenarios/legendary-creatures-cleanup.test.js`, including
  regression coverage for Ancestral Recall/Rag Man/Regrowth/Oasis), 6
  Playwright (`tests/e2e/legendary-creatures-cleanup.spec.js`, both viewport
  projects -- added to `playwright.config.js`'s `mobile-chrome` `testMatch`
  allowlist). See `docs/MECHANICS_INDEX.md` -- Legendary Creatures Cleanup.
- **Legendary Creatures Batch 3 (Elder Dragons -- 3 cards)** -- Palladia-Mors,
  Nicol Bolas, Vaevictis Asmadi. All three reuse the existing
  `sacrificeUnless_U`/`sacrificeUnless_WW` upkeep-sacrifice shape (Phantasmal
  Forces/Stasis/Conversion/Sunken City), extended to three-color costs:
  new `sacrificeUnless_RGW`/`sacrificeUnless_UBR`/`sacrificeUnless_BRG` cases
  in `DuelCore.js`'s `switch (c.upkeep)`. Nicol Bolas's "whenever this
  creature deals damage to an opponent, that player discards their hand"
  reuses the generic `ON_DAMAGE_DEALT` + `selfIsDamageSourceToPlayer` trigger
  pipeline Marsh Viper/Pit Scorpion already use for poison counters (new
  `discardHandOnDamage` triggered-effect case, a per-card-in-hand
  `discardCard` loop matching Wheel of Fortune's shape but with no redraw) --
  **not** a "Hypnotic Specter" trigger as the authoring prompt assumed:
  verified live that Hypnotic Specter's identical oracle wording has never
  actually been wired to any engine trigger (its `text` field is flavor-only).
  Documented as a discrepancy, not a STOP, since a better-fitting real
  precedent (Marsh Viper/Pit Scorpion) already existed to reuse instead.
  Vaevictis Asmadi's three independently-repeatable `{B}/{R}/{G}: +1/+0`
  abilities use the pre-existing `activatedAbilities[]` array (Wormwood
  Treefolk/Mishra's Factory/Pyramids precedent) -- new `pumpPowerSelf` case in
  the array's `ACTIVATE_ABILITY` branch -- rather than a schema change; this
  array already supports exactly this "more than one ability on one card"
  need, so no schema-level change was required (Option A from the prompt,
  already load-bearing infrastructure, not new).
  Documented, non-blocking deviation from the original test plan: mana burns
  to zero at the same phase-transition boundary this upkeep-sacrifice shape
  checks affordability in (verified live, and already documented by the
  pre-existing CONV-04/STAS-04 tests) -- paying is unreachable through
  `duelReducer` for any card using this shape, not something new to these 3
  dragons, so the "survives when paid"/"mana deducted on payment" sub-tests
  the plan called for were redirected to a burn-then-check ordering
  regression per card instead. Closes 3 more of A9's legendary-creature count:
  24 of 55 (21 from Batch 1+2 plus these 3); see `docs/ROADMAP.md` A9 for the
  remaining backlog. Tests: 14 Vitest
  (`tests/scenarios/legendary-creatures-batch-3.test.js`), 4 Playwright
  (`tests/e2e/legendary-creatures-batch-3.spec.js`). See
  `docs/MECHANICS_INDEX.md` -- Legendary Creatures Batch 3.
- **Legend Rule Infrastructure (CR 704.5j)** -- state-based action enforcing
  "a player can't control two or more legendary permanents with the same
  name." Infrastructure only: no `cards.js` entry sets `Legendary` yet, so
  this unlocks **0 cards** by itself -- same shape as how the Layer system
  shipped before the cards that needed it were batched in. The 61 Legends-set
  creatures this enables going forward are a separate future batch; see the
  A9 audit in `docs/ROADMAP.md`. New `isLegendary(c)` type helper mirrors
  `isCre`/`isLand` exactly. New `checkLegendRule(state)` (exported,
  `DuelCore.js`) is threaded manually at every battlefield-composition/
  control-change site, matching `checkDeath`'s own ~15-site manual-call
  convention rather than a single centralized wrapper -- piggybacks on
  existing centralization (`RESOLVE_STACK`'s tail, `PLAY_LAND`, `createToken`,
  `checkDeath`'s `checkControlGrants` tail, `tawnosCoffinReturn`'s shared
  helper) plus explicit threads at Nether Shadow's graveyard recursion,
  Ghazbán Ogre's `controlToHighestLife`, the `modalChoice` `RESOLVE_CHOICE`
  re-entry, and Transmute Artifact's direct tutor-to-bf placement. Resolution
  goes through a new `legendRuleChoice` `pendingChoice` kind (CR 704.5j gives
  the controller the choice, unlike `checkDeath`'s automatic loss) --
  `RESOLVE_CHOICE` moves every non-chosen same-named copy to its owner's
  graveyard via `zMove` directly (a legend-rule loss, not a destroy). New
  deterministic AI policy `chooseLegendRuleKeep` (`AI.js`, no `Math.random()`)
  dispatched from `useDuelController.ts`, same shape as
  `bandAttackerDamageOrder`/`discardToLibraryChoice`. No new UI component --
  `ChoiceModal.tsx` already renders any `{id,label}[]` options array
  generically. Tests: 10 Vitest
  (`tests/scenarios/legend-rule-infrastructure.test.js`), 6 Playwright
  (`tests/e2e/legend-rule.spec.js`, including the AI auto-resolving its own
  choice with no modal shown to the human). See `docs/MECHANICS_INDEX.md` --
  Legend Rule Infrastructure, `docs/SYSTEMS.md` Section 30,
  `docs/ENGINE_CONTRACT_SPEC.md` Section 7.14.
- **Legendary Creatures Batch 1+2 (partial -- 21 of 26)** -- first `cards.js`
  entries to set the `Legendary` supertype: 11 vanilla creatures (Jedit
  Ojanen, Tobias Andrion, Barktooth Warbeard, Lady Orca, The Lady of the
  Mountain, Sivitri Scarzam, Kasimir the Lone Wolf, Sir Shandlar of Eberyn,
  Jasmine Boreal, Jerrard of the Closed Fist, Torsten Von Ursus) and 10
  single-ability creatures (Ramirez DePietro, Riven Turnbull, Princess
  Lucrezia, Sunastian Falconer, Jacques le Vert, Ramses Overdark, Ragnar,
  Pavel Maliki, Bartel Runeaxe, Tuknir Deathlock). Two small new engine
  pieces, both pre-approved: `destroyEnchantedCreature` (Ramses Overdark,
  added to `CREATURE_ONLY_TARGET_EFFECTS`) and a `cantBeTargetOfAuraSpells`
  flag checked in `DuelCore.js`'s `enchantCreature` case (Bartel Runeaxe).
  **5 cards deferred** (Xira Arien, Tor Wauki, Lady Caleria, Gwendlyn Di
  Corci, Adun Oakenshield) -- a pre-flight STOP condition fired because their
  named "reuse an existing effect" precedents (`draw1`, `pingCombatant`/
  `damage1AttackerOrBlocker`, `discardOne`, `regrowthCreature`) don't
  actually support what these cards need on inspection, and fixing that
  needs new `DuelCore.js` resolver logic beyond the two-piece scope this
  batch was approved for. Also two documented (not fixed) deviations:
  Sunastian Falconer's mana ability uses the array `mana` form to sidestep a
  pre-existing `addMana` bug where a 2-char mana string silently adds
  nothing (also affects Sol Ring/Mana Vault/Mana Crypt, unrelated to this
  batch); Jacques le Vert doesn't buff itself because `layers.js`'s
  `lordEffect` collector unconditionally excludes the source's own `iid`.
  Closes roughly half of A9's legendary-creature count: 21 of 55, with the 5
  deferred cards plus Batches 3-5 and the held-out near-neighbors (Boris
  Devilboon, Ur-Drago, Gosta Dirk, Livonya Silone, Tetsuo Umezawa, Angus
  Mackenzie) still open. Tests: 34 Vitest
  (`tests/scenarios/legendary-creatures-batch-1-2.test.js`), 8 Playwright
  (`tests/e2e/legendary-creatures-batch-1-2.spec.js`). See
  `docs/MECHANICS_INDEX.md` -- Legendary Creatures Batch 1+2.

## Completed (2026-07-16)
- **Ring of Ma'ruf** -- "{5}, {T}, Exile this artifact: The next time you would
  draw a card this turn, instead put a card you own from outside the game into
  your hand." No new zone: "outside the game" is the overworld **binder**,
  snapshotted as card IDs into `duelCfg.binderIds` at duel launch (same
  boundary-crossing convention as `pDeckIds`); the AI opponent gets a
  pseudo-binder (its archetype deck list). Reuses the `exile` cost token
  (Feldon's Cane) and extends the `performDraws` draw-replacement core
  (`marufCharges`/`pendingMarufPicks`/`MARUF_PICK`, consumed before
  `lampCharges` -- documented ordering simplification; resume has NO `+ 1`,
  the fetched card satisfies the replaced draw). Empty binder at consumption
  fizzles to a normal draw. Fetched cards are ephemeral fresh instances; the
  overworld binder is never mutated (`handleDuelEnd` untouched). AI pick is
  `chooseMarufFetch` (`AI.js`), a deterministic policy function -- no
  `Math.random()`. Human pick UI reuses `TutorModal` on both screens. Stub
  count as of this commit: **2 -> 1** (`blaze_of_glory` is the only remaining
  `effect:"STUB"` entry, milestone-blocked on the combat/blocking model).
  Tests: 22 Vitest (`tests/scenarios/ring-of-maruf.test.js`), 4 Playwright
  (`tests/e2e/ring-of-maruf.spec.ts`, both viewports,
  `@engine-card-scenarios-2`). See `docs/MECHANICS_INDEX.md` -- Ring of
  Ma'ruf, `docs/ENGINE_CONTRACT_SPEC.md` Section 17.
- **Blaze of Glory** -- "Cast this spell only during combat before blockers
  are declared. Target creature defending player controls can block any
  number of creatures this turn. It blocks each attacking creature this turn
  if able." The last remaining `effect:"STUB"` entry. Deferral reason
  ("blockers dict can't represent one blocker blocking multiple attackers")
  is resolved by read-time synthesis rather than a data-model change: a new
  `getBlockerRecipients(ns, bl)` helper generalizes banding's existing
  blocker-shares math (band-derived recipients UNION, for a flagged
  creature, every attacker `canBlockDuel` still allows), so
  `getEffectiveBlockers`/`computeBandBlockerShares`/the two combat-damage
  passes all pick it up without a stored multi-value blocking assignment.
  New `blazeOfGloryDamageOrder` pendingChoice kind (CR 509.2's ordinary
  blocker-side damage-order rule -- the blocker's OWN controller chooses,
  unlike banding's 702.22k active-player deviation). UI: `Half.tsx`'s
  committed-blocker/BLOCKED-badge checks and `DuelScreenMobile.tsx`'s
  `isAssignedBlocker` both fall back to state-driven queries since the
  flagged creature never gets a `blockers` dict entry. AI gets a defensive
  `planInstantResponse` heuristic only (casts on its own highest-toughness
  untapped creature facing 2+ attackers); the attacker-side "force
  overextension" use has no AI heuristic, matching the existing
  Reset/Relic Bind precedent. Stub count: **1 -> 0** (last `effect:"STUB"`
  entry closed -- this is unrelated to Roadmap Milestone A, which tracks a
  separate, much larger unimplemented-mechanic backlog). Tests: 18 Vitest
  (`tests/scenarios/blaze-of-glory.test.js`), 4 Playwright
  (`tests/e2e/blaze-of-glory.spec.ts`, both viewports). See
  `docs/MECHANICS_INDEX.md` -- Blaze of Glory, `docs/ENGINE_CONTRACT_SPEC.md`
  Section 7.3.
- **Test-only fixes for two hand-off items** (`docs/handoff-dungeon-and-overlay-tests.md`):
  `tests/e2e/dungeon-tileset.spec.ts` console-error checks were tripped by unrelated
  Google Fonts requests hanging/resetting under this environment's outbound network
  policy, not by broken sprites (all 135 sprite paths confirmed present on disk) --
  scoped the checks to `/assets/dungeon/` via a `requestfailed` listener.
  `tests/e2e/engine-fatal-error-overlay.spec.ts` ENGINE-ERR-02/03/04 were fixed:
  the mobile suite was waiting on a `data-testid="duel-screen"` that
  `DuelScreenMobile.tsx` never renders (switched to `duel-screen-wrapper`, an
  already-established pattern elsewhere); `page.goto()` calls were switched to
  `waitUntil: 'domcontentloaded'` (also an established convention, see
  `ante-system-complete.spec.ts`) since the default `'load'` was blocking ~25s on
  the same Google Fonts hang; and `page.waitForURL()` was replaced with
  `expect(page).toHaveURL()` after finding the former never resolves in this
  Playwright build once the target URL already matches. Also fixed a real product
  gap found along the way: the mobile `ActionBar.tsx`'s actual clickable "End Turn"
  button was missing `data-testid="end-turn-button"` (only the disabled "Ending
  Turn..." placeholder had it). See `docs/MECHANICS_INDEX.md` -- Bug Fix Log,
  `DUNGEON-TILESET-TEST-1` and `ENGINE-ERR-TEST-1`.
- **Oubliette** -- "target creature phases out until this enchantment leaves
  the battlefield. Tap that creature as it phases in this way." One-shot
  phasing built on the Tawnos's Coffin snapshot-before-`zMove` exile/return
  machinery (extracted into a shared `snapshotAndExileCreature` helper) --
  not a new phasing subsystem. `zMove` gained a purely additive `opts`
  parameter (`suppressLeaveEvent`, all ~40+ existing call sites unchanged);
  `tawnosCoffinReturn` gained an `opts.phasing` parameter (returned creature
  gets `summoningSick: false`, log wording becomes "phases in"). Tawnos's
  Coffin's own shipped behavior is byte-identical throughout -- its
  pre-existing 28-test suite passes unchanged. Three faithful-phasing
  guarantees confirmed: no leave triggers on phase-out, no enter effects on
  phase-in (this engine has no ETB event at all), and the phased-in
  creature is not summoning sick despite returning tapped.
  `oubliettePhaseOut` added to `EXPLICIT_TARGET_EFFECTS`/
  `CREATURE_ONLY_TARGET_EFFECTS` (`useDuelController.ts`), mirroring Tawnos's
  Coffin's own registrations -- no new component. Stub count: **3 -> 2**
  (Blaze of Glory, Ring of Ma'ruf remain, both milestone-blocked). Tests: 24
  Vitest (`tests/scenarios/oubliette.test.js`), 4 Playwright
  (`tests/e2e/oubliette.spec.ts`, both viewports, `@engine-card-scenarios-1`).
  See `docs/MECHANICS_INDEX.md` -- Oubliette, `docs/ENGINE_CONTRACT_SPEC.md`
  S7.13.

## Completed (2026-07-15)
- **Tawnos's Coffin** -- "{3}, {T}: Exile target creature and all Auras
  attached to it. Note the number and kind of counters that were on that
  creature. When this artifact leaves the battlefield or becomes untapped,
  return that exiled card..." New `tawnosCoffinExile` `resolveEff` case
  snapshots counters and attached Auras (embedded + a generic, currently
  unexercised Kudzu-style `enchantedCreatureIid` check) onto the Coffin
  itself before calling `zMove`, since `zMove` unconditionally strips
  counters and cascades embedded Auras to the graveyard on every
  bf-leaving move. New shared `tawnosCoffinReturn(state, sourceCard)`
  helper resolves the return from three sites: the `ON_PERMANENT_LEAVES_BF`
  triggered ability (leaves-the-battlefield clause, same
  `findLeftBattlefieldCard` pattern as Titania's Song/Cyclopean Tomb), and
  two new narrow, `id === 'tawnos_coffin'`-gated insertion points added to
  the existing `optionalUntapAlways` machinery for the "becomes untapped"
  clause (the UNTAP-phase map, the `optionalUntap` upkeep-choice resolver)
  -- no general `ON_UNTAP` event was built, matching `ON_TAP`'s precedent
  without extending it. Fixed a pre-existing bug found along the way: the
  UNTAP-phase map only honored `optionalUntapAlways` for creatures
  (Phyrexian Gremlins, its only prior user); the non-creature branch
  checked `whileTappedPump` only, so an artifact using `optionalUntapAlways`
  (as Tawnos's Coffin does) would have auto-untapped every turn regardless
  of the player's decline choice. `tawnosCoffinExile` added to
  `ACTIVATE_TARGET_EFFECTS`/`CREATURE_ONLY_TARGET_EFFECTS`
  (`useDuelController.ts`) -- reuses the existing Jade Monolith-style
  click-guard, no new component. Stub count: untriaged bucket **1 -> 0**
  (Blaze of Glory, Oubliette, and Ring of Ma'ruf remain, milestone-blocked,
  not untriaged). Tests: 28 Vitest (`tests/scenarios/tawnos-coffin.test.js`),
  4 Playwright (`tests/e2e/tawnos-coffin.spec.ts`, both viewports,
  `@engine-card-scenarios-2`). See `docs/MECHANICS_INDEX.md` -- Tawnos's
  Coffin, `docs/ENGINE_CONTRACT_SPEC.md` S7.12.

## Completed (2026-07-13)
- **Bug Fix: End Turn Stack-Priority Deadlock** -- clicking End Turn with an
  open priority window and a non-empty stack (opponent responds with a
  counterspell and passes) previously hung on "Ending Turn..." forever --
  root cause was a check-ordering bug in `useDuelController.ts`'s End Turn
  skip-ahead effect (stack-non-empty guard ran before the open-priority-window
  guard). Fixed by swapping the two checks. See `docs/MECHANICS_INDEX.md` --
  Bug Fix: End Turn Stack-Priority Deadlock.
- **Cleanup-Step Hand-Limit Discard** -- CR 514.1 fix: the cleanup-step
  hand-limit discard previously auto-discarded the last N cards in hand array
  order with zero player choice. New `pendingCleanupDiscard` state (parallel
  to `pendingUpkeepChoice`/`pendingConditionalCounter`/`pendingSphereTrigger`)
  and `RESOLVE_CLEANUP_DISCARD` reducer case give the human player ('p') an
  interactive multi-select-then-confirm picker; the AI ('o') keeps its
  existing auto-discard, already documented as fully delegated to
  `DuelCore.js` by `AI.js`'s `planEnd`. New shared `CleanupDiscardModal.tsx`
  (modeled on `TutorModal.tsx`'s visuals + `BandFormationPanel.tsx`'s
  toggle-to-select mechanic, no decline option since the discard is
  mandatory), wired into both `DuelScreen.tsx` and `DuelScreenMobile.tsx`.
  New `resolveCleanupDiscard` dispatcher in `useDuel.js`;
  `useDuelController.ts`'s End Turn auto-pass effect gained
  `s.pendingCleanupDiscard` in its player-required-choice guard. Discards
  route through the existing `discardCard` choke point unchanged (Library of
  Leng's infinite-hand-size case preserved). See `docs/SYSTEMS.md` Section 29
  and `docs/MECHANICS_INDEX.md` -- Cleanup-Step Hand-Limit Discard.
- **Coral Helm** -- "{3}, Discard a card at random: Target creature gets
  +2/+2 until end of turn." New `discardRandom` cost token in the
  `ACTIVATE_ABILITY` reducer (preflight guard + cost-execution block via
  `discardCard(..., {cause:'cost'})` + mana-strip regex), matching the
  existing `discardLastDrawn` pattern. Uses `Math.random()` with a flag
  comment matching all other random sites (pending Milestone B). Card
  entry: `activated:{cost:"3,discardRandom", effect:"pumpCreature"},
  mod:{power:2, toughness:2}` -- `pumpCreature` was already in
  `ACTIVATE_TARGET_EFFECTS` and `resolveEff`, so no routing or UI changes
  were needed. New `planActivatedAbilities` branch in `AI.js` fires when
  the AI has a creature to pump, a card to discard, and >= 3 mana. Stub
  count: **5 -> 4** (remaining: Tawnos's Coffin, Blaze of Glory, Oubliette,
  Ring of Ma'ruf). Tests: 4 Vitest (`tests/scenarios/coral-helm.test.js`),
  4 Playwright (`tests/e2e/coral-helm.spec.ts`, both viewports). See
  `docs/MECHANICS_INDEX.md` -- Coral Helm.
- **Animate Artifact** -- "Enchant artifact. As long as enchanted artifact
  isn't a creature, it's an artifact creature with power and toughness each
  equal to its mana value." `enchantArtifact` gains a `card.mod` embedded-attach
  branch mirroring `enchantLand`'s existing `if (card.mod) {embedded} else
  {Kudzu-style}` split -- the three pre-existing `enchantArtifact` users
  (Living Artifact, Artifact Possession, Relic Bind) have no `mod` field, so
  their Kudzu-style behavior is unchanged. Reuses Titania's Song's
  `manaValueCDA` CDA evaluator unchanged. `collectEffects` (`layers.js`)
  gained `mod.addTypes`/`mod.powerFn`/`mod.toughnessFn` field checks, gated by
  a new opt-in `mod.onlyIfNotCreature` flag that reads the raw printed
  `card.type` (never `typeEff`) to avoid a self-reference/oscillation bug,
  mirroring `matchesGlobalTypeFilter`'s `nonCreatureArtifact` branch. A
  Guardian Beast check (ported from `enchantCreature`) guards only the new
  embedded path. Side-benefit fix: added `enchantArtifact` to
  `EXPLICIT_TARGET_EFFECTS` (`useDuelController.ts`), closing a known
  pre-existing gap where Living Artifact/Artifact Possession/Relic Bind
  silently auto-resolved their target instead of prompting a picker; new
  `ARTIFACT_ONLY_TARGET_EFFECTS`/`isArtifactOnlyTarget` click-guard mirrors
  `LAND_ONLY_TARGET_EFFECTS`/`isLandOnlyTarget` in both `DuelScreen.tsx` and
  `DuelScreenMobile.tsx`. Also fixed a pre-existing mobile-only bug found
  while writing this card's e2e coverage: `src/ui/Mobile/FieldCard.tsx`
  checked raw `card.type` instead of the engine's real `isCre` (which reads
  `typeEff`), so no `typeEff`-driven creature-type change ever displayed
  correctly on the true `?duel=sandbox-mobile` route; fixed to mirror
  desktop's already-correct pattern. Stub count: **2 -> 1** (untriaged
  bucket: Tawnos's Coffin only). Tests: 26 Vitest
  (`tests/scenarios/animate-artifact.test.js`), 4 Playwright
  (`tests/e2e/animate-artifact.spec.ts`, both viewports). See
  `docs/ENGINE_CONTRACT_SPEC.md` and `docs/MECHANICS_INDEX.md` -- Animate
  Artifact.
- **Gloom** -- "White spells cost {3} more to cast. Activated abilities of
  white enchantments cost {3} more to activate." New shared
  `applyCostTax(costStr, targetCard, state, requireEnchantment)` helper
  (`DuelCore.js`) appends a plain digit-string tax to the end of a raw cost
  string -- safe against `parseMana`'s digit-run accumulation and the
  `ACTIVATE_ABILITY` cost-stripping regex chain with no change to
  `parseMana`/`canPay`/`payMana` themselves. Wired into 7 call sites: the
  server-side `CAST_SPELL` and single-ability `ACTIVATE_ABILITY` cost checks
  (`DuelCore.js`), 3 spell-cast `canPay` checks + `getMaxAffordableX` +
  2 activated-ability `canPay` checks (`useDuelController.ts`), and both
  `getManaShortfall` call sites (`DuelScreen.tsx`, `DuelScreenMobile.tsx`).
  The Pyramids array-ability cost-check site is deliberately untouched
  (explicit scope boundary -- Pyramids is not a white enchantment). The
  card's own printed cost display (`HandCard.tsx`/`FieldCard.tsx`) is
  unaffected by design, matching paper Magic -- only the actual mana
  requirement/deduction reflects the tax. Stub count: **3 -> 2** (untriaged
  bucket: Animate Artifact, Tawnos's Coffin). Tests: 22 Vitest
  (`tests/scenarios/gloom.test.js`), 4 Playwright (`tests/e2e/gloom.spec.ts`,
  both viewports). See `docs/ENGINE_CONTRACT_SPEC.md` S15 and
  `docs/MECHANICS_INDEX.md` -- Gloom.

## Completed (2026-07-12)
- **Protection-from-Artifact Extension + Artifact Ward** -- extends the
  pre-existing color-only protection system with an "artifact" type-based
  quality via a new shared `isProtectedFromSource(target, sourceCard, state)`
  helper (`DuelCore.js`), and closes two previously-unenforced DEBT legs: T
  (targeting) and the non-combat half of D (damage). The 4 pre-existing
  color-only combat sites (`canBlockDuel`, the two `resolveCombat`
  damage-prevention checks, `DECLARE_BLOCKER`'s explicit check) each gained
  one additional inline `artifact`-matching branch rather than being
  consolidated; two of those sites previously read protection from a raw
  `card.protection` field (never populated by an Aura's `mod.protection`)
  and now read through `computeCharacteristics` so Aura-granted protection
  attached mid-combat is caught correctly. `consumeCreatureDamageShields`
  gained an always-on protection check ahead of its existing one-shot
  shield passes -- because this lives in the shared choke point, all 9
  `dmgWithShield()` sites and every `hurtCreature` caller inherit it for
  free. `CAST_SPELL` and the plain `ACTIVATE_ABILITY` path each gained a
  preflight targeting-legality rejection (no stack item, no mana spent);
  the Pyramids array-ability branch is deliberately untouched. A matching
  click-time guard was added to both `DuelScreen.tsx` and
  `DuelScreenMobile.tsx` (3 call sites), importing `isProtectedFromSource`
  directly rather than duplicating its match logic. Unstubs Artifact Ward
  (`effect:"enchantCreature", mod:{protection:["artifact"]}` -- full reuse
  of the Ward-cycle template, no card-specific logic needed). The "E"
  clause (protection from being enchanted/equipped) is explicitly out of
  scope. Stub count: **5 -> 4**. Tests: 32 Vitest
  (`tests/scenarios/protection-artifact-ward.test.js`), 4 Playwright
  (`tests/e2e/protection-artifact-ward.spec.ts`, both viewports). See
  `docs/ENGINE_CONTRACT_SPEC.md` S7.11 and `docs/MECHANICS_INDEX.md` --
  Protection-from-Artifact Extension + Artifact Ward.
- **Land Destruction Centralization + Pyramids** -- new
  `destroyLand(state, targetIid, src, meta)` choke point
  (`turnState.landDestructionShields`, keyed by land iid) migrated all 9 raw
  `zMove(..., "gy")` land-destroy sites off ad hoc inline mutation:
  `destroyTargetLand` (Stone Rain-style single target -- also gained an
  `INDESTRUCTIBLE` check it did not previously have, a rules-accuracy fix),
  `destroyAllLands`/`destroyIslands`/`destroyPlains`/`destroyForests`
  (Armageddon/Flashfires-cycle mass-destroy loops), `kudzuUpkeep` (enchanted
  land only -- Kudzu's own "falls off" zMoves are unrelated and untouched),
  Erosion (AI branch + human `erosionUpkeep` choice-resolve), and
  `blightDestroyHost`. Four sacrifice sites (Balance's excess-land trim,
  Elder Spawn's Island-sacrifice upkeep, Leviathan's two-Island sacrifice
  upkeep x2) were deliberately left as raw, unmigrated `zMove` calls --
  sacrifice and destruction are different actions in Magic's rules, and
  Pyramids' text says "destroyed." A new `getEffectiveAbilityEffect` helper
  (`useDuelController.ts`) generalizes the click-routing target-type guards
  (`isPlayerOnlyTarget`/`isCreatureOnlyTarget`, now also `isLandOnlyTarget`)
  across all three targeting-effect shapes this codebase uses, including
  Pyramids' new `activatedAbilities[]` array shape. Closed three
  load-bearing, previously-dormant gaps in the array-shaped-ability
  machinery along the way (none caused by this phase; all first hit by
  Pyramids being the first array-ability that both targets and costs mana):
  the `ACTIVATE_ABILITY` reducer's array branch silently no-op'd for any
  effect outside four hardcoded names; array-shaped `{generic:N}` costs were
  read as raw mana-cost strings at three sites, one of which crashed the
  React tree; and mobile had no multi-ability "choose one" picker at all
  (silently broken for the pre-existing Mishra's Factory too), plus its
  dedicated land-tap-for-mana handler bypassed cast-flow targeting entirely.
  Unstubs Pyramids: mode 1 reuses Savaen Elves' `destroyLandAura` completely
  unchanged; mode 2 (`preventLandDestructionOnce`) is new. Stub count:
  **6 -> 5**. Tests: 25 Vitest
  (`tests/scenarios/land-destruction-pyramids.test.js`), 4 Playwright
  (`tests/e2e/land-destruction-pyramids.spec.ts`, both viewports). See
  `docs/ENGINE_CONTRACT_SPEC.md` S7.10 and `docs/MECHANICS_INDEX.md` --
  Land Destruction Centralization + Pyramids.
- **Stub Batch: Reverse Damage, Conversion, Stasis** -- three small,
  data-driven cards batched together (no shared code between them). Reverse
  Damage reuses `chooseDamageShieldSource` (Eye for an Eye's shape) with a new
  `gainLifeOnPrevent` card flag threaded through the shield entry and read by
  `hurt()`'s `prevent` branch. Conversion reuses the `globalTypeEffect`
  continuous-effect pipeline (Blood Moon's shape) plus one new `Mountain`
  filter branch in `layers.js` and a new `sacrificeUnless_WW` upkeep case.
  Stasis reuses `sacrificeUnless_U` unchanged (Phantasmal Forces) and adds a
  `stasisOut` gate wrapping the entire untap-step block, sibling to the
  existing `winterOrbOut`/`dampingFieldOut`/`magneticMountainOut` gates.
  Two pre-flight discrepancies surfaced and were resolved rather than
  silently worked around: (1) Blood Moon actually carries
  `effect:"globalTypeEffect"` (a log-only resolve case), so Conversion's
  entry includes it too, to genuinely mirror Blood Moon; (2) `ADVANCE_PHASE`
  always runs `burnMana` (zeroing the mana pool) before the `PHASE.UPKEEP`
  switch reads `c.upkeep`, so a pre-loaded, cost-matching mana pool can never
  actually save a `sacrificeUnless_*` permanent through a plain
  `ADVANCE_PHASE` dispatch -- this is pre-existing behavior shared with
  Phantasmal Forces and Force of Nature's AI branch (see `phase6.test.js`
  FN-02), not something introduced here, and the CONV-04/STAS-04 tests
  document it rather than asserting a scenario that cannot occur. Stub
  counts: the originally-tracked count stays at **7** (unaffected by this
  batch). Separately, the not-yet-triaged bucket of 7 lowercase-stub cards
  (Reverse Damage, Conversion, Stasis, Animate Artifact, Gloom, Jade
  Monolith, Tawnos's Coffin) goes to **4**: Animate Artifact, Gloom, Jade
  Monolith, Tawnos's Coffin remain. Tests: 18 Vitest
  (`tests/scenarios/stub-batch-rd-conv-stasis.test.js`), 6 Playwright
  (`tests/e2e/stub-batch-rd-conv-stasis.spec.ts`, both viewports). See
  `docs/MECHANICS_INDEX.md` -- Stub Batch: Reverse Damage, Conversion,
  Stasis.
- **Creature Damage Centralization + Jade Monolith, Personal Incarnation** --
  new `hurtCreature`/`consumeCreatureDamageShields` choke point
  (`turnState.creatureDamageShields`, keyed by creature iid) migrated 24 of
  the 25 raw `damage: c.damage + N` sites in `DuelCore.js` off ad hoc inline
  mutation (the 25th, inside `hurt()`'s pre-existing player-to-creature
  redirect, was explicitly out of scope); the pre-existing flat
  `dmgWithShield()` system gained a shield-check insertion at all 9 of its
  own call sites (5 non-combat, 4 combat -- regular/first-strike x
  attacker/blocker) but is otherwise untouched. Unblocks Jade Monolith
  (exact-source whole-amount redirect to its controller, reusing
  `chooseDamageShieldSource`'s picker machinery via a new
  `chooseDamageShieldSourceForTarget` case and a shared
  `resolveDamageShieldChoice` helper) and Personal Incarnation (freely
  repeatable `{0}` point-redirect to its owner, plus a death-trigger clause
  that turned out to need no engine change -- `loseHalfLifeRoundedUp` already
  existed, just unwired). New click-routing guard,
  `isCreatureOnlyTarget`/`CREATURE_ONLY_TARGET_EFFECTS`, added to both
  `DuelScreen.tsx` and `DuelScreenMobile.tsx` for Jade Monolith's "target
  creature" restriction. Stub count: **7 -> 5**; within the separate
  not-yet-triaged lowercase-stub bucket, Jade Monolith drops out, leaving 3
  (Animate Artifact, Gloom, Tawnos's Coffin). Tests: 35 Vitest
  (`tests/scenarios/creature-damage-centralization.test.js`), 6 Playwright
  (`tests/e2e/creature-damage-centralization.spec.ts`, both viewports). See
  `docs/ENGINE_CONTRACT_SPEC.md` S7.9 and `docs/MECHANICS_INDEX.md` --
  Creature Damage Centralization + Jade Monolith, Personal Incarnation.

## Completed (2026-07-11)
- **Discard Centralization Phase 1** -- all 14 ad hoc hand-to-gy discard
  mutation sites in `DuelCore.js` now route through a single new choke
  point, `discardCard(state, who, iid, opts)`, mirroring the shipped
  `tapPermanent`/`ON_TAP` pattern: a `DISCARD_REPLACEMENTS` registry pass
  (keyed by permanent card id, Forge's CR 614.5 intercept-before-mutate
  model) runs before the mutation, then a new `ON_DISCARD` event is emitted
  and immediately followed by `processTriggerQueue`. `opts.cause` is
  required (`'effect' | 'cost' | 'gameRule'`) and throws if missing/invalid;
  not-found-in-hand is a runtime no-op (`console.error` + unchanged state),
  matching `tapPermanent`'s philosophy. `discardCard` adds no dlog of its
  own -- every migrated site kept its existing site-specific dlog call
  verbatim. Pure refactor, no card behavior changes: Bazaar of Baghdad,
  Jalum Tome, Sindbad, Mind Twist (`discardX`), Rag Man/Disrupting Scepter
  (`discardOne`), Wheel of Fortune, Balance, Amnesia (`discardAllNonland`),
  Contract from Below, Mishra's War Machine upkeep (both branches), Mind
  Bomb, the CLEANUP hand-size while-loop, and Jandor's Ring
  (`discardLastDrawn` as cost) all now share the one choke point.
  `DISCARD_REPLACEMENTS` ships EMPTY this phase -- inert infrastructure,
  no production consumers yet. Stub count: unchanged at 9. Tests: 24 Vitest
  (`tests/scenarios/discard-centralization.test.js`), 4 Playwright
  (`tests/e2e/discard-centralization.spec.ts`, both viewports). Phase 2
  (Library of Leng as the first `DISCARD_REPLACEMENTS` consumer) and Phase 3
  (additional-cost cast-flow rollback) are not built here. See
  `docs/ENGINE_CONTRACT_SPEC.md` S7.7 and `docs/MECHANICS_INDEX.md` --
  Discard Centralization Phase 1.
- **Library of Leng Phase 2** -- unstubbed Library of Leng as the first
  production `DISCARD_REPLACEMENTS` consumer. No maximum hand size: the
  CLEANUP hand-size while-loop now compares against `Infinity` instead of
  `ruleset.maxHandSize` whenever the active player controls Library of Leng.
  Effect discards: `DISCARD_REPLACEMENTS['library_of_leng']` performs the
  normal hand-to-gy discard and `ON_DISCARD` emission (graveyard-first,
  retroactive-lift simplification -- the discard is never suspended), then
  offers a `discardToLibraryChoice` to lift the card from the graveyard to
  the top of the library. A single `pendingChoice` chains multi-card
  discards (Wheel of Fortune, Mind Bomb) one card at a time via
  `queuedIids`; a collision with an unrelated pending choice degrades to
  `console.error` + graveyard rather than overwriting it (unreachable
  today). New AI policy `chooseDiscardToLibrary` in `AI.js` (same shape as
  `chooseBandingDamageOrder`), dispatched from `useDuelController.ts` ahead
  of the `pay_gggg` fallback. Stub count: 9 -> 8. Tests: 16 Vitest
  (`tests/scenarios/library-of-leng.test.js`), 4 Playwright
  (`tests/e2e/library-of-leng.spec.ts`, both viewports). See
  `docs/ENGINE_CONTRACT_SPEC.md` S7.7.1 and `docs/MECHANICS_INDEX.md` --
  Library of Leng Phase 2.
- **Additional Costs Infrastructure + Sacrifice** -- a general "additional
  cost to cast" mechanism for spells, alongside the cast-flow state
  machine's existing X-select/targeting/mana steps (`xSelect -> targeting ->
  additionalCost -> mana -> dispatch`), and its first consumer, Sacrifice
  ("As an additional cost to cast this spell, sacrifice a creature. Add an
  amount of {B} equal to the sacrificed creature's mana value."). A card
  carrying `additionalCost:{type:'sacrificeCreature'}` can never take the
  existing "no target, already affordable" instant-cast shortcut. Zero
  eligible creatures blocks the cast at initiation and again at the
  `CAST_SPELL` reducer (defense in depth). Payment is atomic: the reducer
  moves the sacrificed creature `bf -> gy` in the same transaction as mana
  payment, before the stack item is pushed, attaching
  `additionalCostPaid:{type,card}` (the full pre-sacrifice card) to it.
  `additionalCostSnapshot`/`UNDO_ADDITIONAL_COST` mirror
  `manaTapSnapshot`/`UNDO_MANA_TAPS` for `cancelCastFlow` rollback symmetry.
  New `resolveEff` case `addManaFromSacrificedValue` adds `{B}` x the
  sacrificed creature's cmc to the caster's mana pool. Both `DuelScreen.tsx`
  and `DuelScreenMobile.tsx` route battlefield clicks to a new
  `selectAdditionalCost` during the new mode, reusing the existing
  `'targeting'`-mode cast-prompt UI. Discard-as-cost (the shape anticipates
  a future `{type:'discard',count:n}` variant) is explicitly not built --
  no shipped card needs it. Stub count: 8 -> 7. Tests: 22 Vitest
  (`tests/scenarios/additional-cost-sacrifice.test.js`), 4 Playwright
  (`tests/e2e/additional-cost-sacrifice.spec.ts`, both viewports). See
  `docs/ENGINE_CONTRACT_SPEC.md` S7.8 and `docs/MECHANICS_INDEX.md` --
  Additional Costs Infrastructure + Sacrifice.

## Completed (2026-07-10)
- **Tap Centralization Phase 1 + Relic Bind, Blight, Psychic Venom** -- all 28
  ad hoc "becomes tapped" mutation sites in `DuelCore.js` now route through a
  single new choke point, `tapPermanent(state, who, iid)`, which emits a new
  `ON_TAP` event (CR 701.21) after the mutation and no-ops safely if the
  permanent is already tapped or not found. `tapPermanent` pairs its
  `emitEvent` call with an immediate `processTriggerQueue` (matching every
  other emitEvent call site in the file) so ON_TAP-triggered effects resolve
  at the moment of tapping rather than sitting queued. New
  `enchantedHostTapped` condition in `evaluateCondition` restricts a Kudzu-
  style Aura's ON_TAP trigger to firing only for its own specific host.
  Unstubs three previously-STUB cards: Blight (destroys its enchanted land
  when tapped, one-time), Psychic Venom (2 damage to enchanted land's
  controller on tap, repeatable), Relic Bind (modal 1-damage-or-1-lifegain
  choice on enchanted-opponent-artifact tap, via the existing
  `requiresChoice` triggered-ability infrastructure). Stub count: 15 -> 12.
  Also fixed a real, confirmed infra gap found during implementation: there
  is no general SBA sweep for orphaned Kudzu-style Auras (a Kudzu-style Aura
  whose host permanent has died) -- Kudzu and Living Artifact each already
  handle this reactively via their own `upkeep` case. Blight/Psychic
  Venom/Relic Bind now do the same via two small new shared upkeep cases,
  `kudzuStyleLandOrphanCheck`/`kudzuStyleArtifactOrphanCheck`. Tests: 30
  Vitest (`tests/scenarios/tap-centralization.test.js`,
  `tests/scenarios/relic-bind-blight-psychic-venom.test.js`), 6 Playwright
  (`tests/e2e/tap-triggered-auras.spec.ts`, both viewports). Phase 2 (ability
  activated without {T} in its cost, needed by Artifact Possession, Haunting
  Wind, Powerleech) shipped separately the same day -- see below. See
  `docs/ENGINE_CONTRACT_SPEC.md` S7.5 and `docs/MECHANICS_INDEX.md` --
  Tap Centralization Phase 1.
- **Tap Centralization Phase 2 + Artifact Possession, Haunting Wind,
  Powerleech** -- completes the tap-centralization project. New
  `ON_ABILITY_ACTIVATED_NO_TAP` event, emitted from the `ACTIVATE_ABILITY`
  `addMana` branch and the generic "1. Tap cost" step whenever an ability's
  cost has no `{T}`, paired with an immediate `processTriggerQueue` (same
  convention as `ON_TAP`). Deliberately not emitted from the
  `activatedAbilities`-array path (Mishra's Factory, Desert, Wormwood
  Treefolk) -- none are artifacts, out of scope for this batch. Two new
  `evaluateCondition` types, `affectedPermanentIsArtifact` (Haunting Wind) and
  `affectedPermanentIsOpponentArtifact` (Powerleech), look up the affected
  permanent live on the battlefield rather than tracking a host (both cards
  are plain Enchantments, not Auras). Artifact Possession reuses Phase 1's
  `enchantedHostTapped` condition unchanged for its new trigger. Unstubs
  Artifact Possession (2 damage to enchanted artifact's controller, Kudzu-
  style Aura), Haunting Wind (1 damage to any tapped/activated artifact's
  controller, unrestricted), and Powerleech (1 life gain, opponent-artifacts
  only). Stub count: 12 -> 9. Tests: 20 Vitest
  (`tests/scenarios/artifact-possession-haunting-wind-powerleech.test.js`), 6
  Playwright (`tests/e2e/no-tap-activation-auras.spec.ts`, both viewports).
  Tap centralization (Phases 1 and 2) is now fully complete -- no further
  phases remain open. See `docs/ENGINE_CONTRACT_SPEC.md` S7.6 and
  `docs/MECHANICS_INDEX.md` -- Tap Centralization Phase 2.
- **Emblem infrastructure + Titania's Song + Cyclopean Tomb** -- new shared
  `state.p/o.emblems` mechanism for "this effect continues after its source
  leaves the battlefield" cards, hooked into `layers.js collectEffects`
  (Layer 4/6/7a), `computeCharacteristics` (Layer 6 ability wipe),
  `DuelCore.js emitEvent`/`resolveTrigger` (emblem-sourced triggered
  abilities), and the `PHASE.CLEANUP` sweep (`endOfTurn`-duration emblems
  expire and force a `recomputeTypeEffects` rebake; `permanent`-duration
  emblems persist). Unstubs Titania's Song (noncreature artifacts become
  artifact creatures with power/toughness equal to mana value, losing all
  abilities; effect persists until end of turn if the enchantment leaves)
  and Cyclopean Tomb (mires a target land into a Swamp; on death, its
  emblem removes mire counters one land per upkeep for the rest of the
  game). Reused three existing mechanisms instead of adding new ones:
  the `myUpkeepOnly` activation gate (Gate to Phyrexia/Life Chisel) for
  Cyclopean Tomb's "activate only during your upkeep," the
  `destinationIsGY` condition (Lich) for its "put into a graveyard from
  the battlefield" trigger, and the existing `globalTypeEffect`/step 14
  Living Lands-style pipeline for Titania's Song's on-battlefield static
  ability. One correctness note: a mired land's Swamp subtype folds into
  the same `landTypeOverride` mechanism Evil Presence already uses, so it
  also gains the intrinsic Swamp mana ability -- not a "subtype only, no
  mana ability" simplification. Stub count 17 -> 15. Tests: 34 Vitest
  (`tests/scenarios/emblem-infrastructure.test.js`,
  `titanias-song.test.js`, `cyclopean-tomb.test.js`), 8 Playwright cases
  across 2 spec files x 2 viewports (`tests/e2e/titanias-song.spec.ts`,
  `cyclopean-tomb.spec.ts`). See `docs/MECHANICS_INDEX.md` -- Emblem
  Infrastructure / Titania's Song / Cyclopean Tomb.

## Completed (2026-07-09)
- **Fatal AI Error Silent Hang (fail-fast hardening)** -- Neither of
  `useDuelController.ts`'s two `aiDecide()` call sites (the "AI priority
  window effect" and the AI main-loop heuristic path) had any error handling,
  and the app has no ErrorBoundary, so an uncaught throw there died silently
  -- the confirmed mechanism behind a reported bug where "End Turn" left the
  button stuck on "Ending Turn..." forever with no visible error. Both call
  sites now wrap `aiDecide()`/the dispatch that follows it in a try/catch;
  on error, `reportFatalAiError()` logs full context and sets a new
  `fatalError` state, rendered as a blocking `EngineErrorOverlay` (new file,
  `src/ui/duel/EngineErrorOverlay.tsx`) on both `DuelScreen.tsx` and
  `DuelScreenMobile.tsx`, with a debug-info copy button and a guaranteed
  "Exit to Overworld" (forfeit) way out. Root cause of the original crash is
  still unconfirmed -- this hardens the symptom (silent hang) regardless of
  what eventually throws. See `docs/MECHANICS_INDEX.md` -- Bug Fix: Fatal AI
  Error Silent Hang.
- **Dual land subtype + first-strike log gating + FieldCard P/T display fix** --
  Three fixes from a single bug report (Goblin King + Goblin Hero attacking into
  Badlands defense): (1) Added `subtype` field to all 9 ABUR dual lands (Tundra,
  Underground Sea, Badlands, Taiga, Savannah, Scrubland, Bayou, Plateau,
  Tropical Island) that were missing it, leaving only Volcanic Island already
  correct. Fixes mountainwalk, islandwalk, swampwalk, forestwalk, plainswalk
  silently never triggering. (2) Gated the "First strike damage." log line in
  `resolveCombat()` to only fire when at least one combatant actually has first
  strike, stopping misleading combat-never-happened log entries. (3) Threaded
  duel `state` prop through both FieldCard components (desktop + mobile) so
  battlefield tiles now display full-state P/T (layers 7a-7c: CDAs, animated-land
  P/T, lord/anthem effects like Goblin King) instead of the old no-state
  approximation that only saw eotBuffs + counters. Stub count unchanged (all
  cards involved are implemented, not stubs). Tests: 3 Vitest scenario tests
  (dual lands data + lord-granted mountainwalk blocking), 2 Vitest combat-damage
  tests (first-strike log gating), 3 Playwright e2e tests (Goblin King anthem
  P/T display + mountainwalk blocking with/without Badlands), plus 1 existing
  Playwright test (FS-E2E-02) assertion enhanced to verify no first-strike log
  when nobody has it. See `docs/MECHANICS_INDEX.md` Layer 7c display fix note.

## Completed (2026-07-08)
- **Banding target cards (phase 3 of 3, CR 702.22)** -- unstubs the 4 cards
  phases 1/2 left blocked: Battering Ram, Mishra's War Machine, Nalathni
  Dragon, Knights of Thorn. Stub count 24 -> 20. New `ON_COMBAT_BEGIN` event
  (fires once on the transition into `PHASE.COMBAT_BEGIN`, same shape as
  `ON_UPKEEP_START`/`ON_END_STEP`) drives Battering Ram's "gains banding until
  end of combat" grant, stored as a new `scope: 'combat'` `eotBuffs` option
  (default until-end-of-turn lifetime unchanged for every other eotBuff in
  the pool) stripped at `PHASE.COMBAT_END` alongside the pre-existing
  `turnState.endOfCombatDestroy` processing. Battering Ram's "destroy that
  Wall at end of combat" reuses the existing `blockedByDestroyFilter`
  mechanism (Abomination/Cockatrice) with a new `'wall'` filter value --
  no new destroy pathway needed. Mishra's War Machine's upkeep damage/discard
  is a direct structural copy of `yawgmothDemonUpkeep` (discard-a-card in
  place of sacrifice-an-artifact, including the "no cards means the damage is
  unavoidable" ruling). Nalathni Dragon's `{R}: +1/+0` activated ability
  (`nalathniDragonPump`) increments a new `turnState.activationCounts`
  per-iid map (reset at CLEANUP alongside `activatedOnceIids`), read by a new
  `ON_END_STEP` triggered ability (`activationCountAtLeast` condition +
  `nalathniDragonSacrifice` effect) that sacrifices it once activated 4+
  times in the turn. Knights of Thorn needed no new logic at all -- adding
  the `protection:["red"]` data field (alongside its already-correct
  keywords) is the entire fix, fully carried by pre-existing protection and
  the phase 1/2 banding subsystem. See `docs/MECHANICS_INDEX.md` -- Banding
  Target Cards, and `docs/SYSTEMS.md` S5.4 / `docs/ENGINE_CONTRACT_SPEC.md`
  7.4.
- **Banding AI heuristics (phase 2 of 3, CR 702.22)** -- AI decision-making
  only, no new player-facing UI, no card unstubbing. `AI.js`
  `getBandFormationAction` (called from `planAttack`) forms a band when the
  AI's already-declared attacker set has 2+ CR 702.22c-eligible members
  (aggression >= 0.8, same tier already used elsewhere in `planAttack`) and
  there's a meaningful value gap between the lowest and highest
  `evaluateCreatureValue` scores in that eligible set (lowest under 60% of
  highest); dispatches the existing `FORM_BAND` action, no new action type.
  New exported `chooseBandingDamageOrder(choice, state)` answers both
  702.22j/k `pendingChoice` kinds identically -- lowest-value-first order, so
  a lower-value creature absorbs lethal damage to spare a higher-value one --
  wired into `useDuelController.ts`'s existing `pendingChoice.controller ===
  'o'` branch as a new `bandAttackerDamageOrder`/`bandBlockerDamageOrder`
  case ahead of the pre-existing `pay_gggg`-specific logic, which is
  otherwise untouched. `planBlock` now uses a new `getBandRiskPower` helper
  so a per-candidate block-risk comparison against a banded attacker accounts
  for the whole band's combined power (CR 702.22h: blocking one member blocks
  them all), not just the targeted member's own power -- the aggregate
  lethal-check pass was already correct and is untouched. `AI.js` remains
  strictly read-only; every addition is a pure function, `DuelCore.js`
  remains the sole mutator via the existing `FORM_BAND`/`RESOLVE_CHOICE`
  actions. See `docs/MECHANICS_INDEX.md` -- Banding AI heuristics.
- **Banding core subsystem (phase 1 of 3, CR 702.22)** -- structural combat-
  engine addition, not a card batch. New `bandId` field + `FORM_BAND` action
  (band formation validity per 702.22c) in `DuelCore.js`; a live-computed
  `getEffectiveBlockers`/`getBandMemberIds` propagation helper (702.22h/i)
  replacing every "is this attacker blocked" check in `resolveCombat`, the
  Forcefield `isUnblocked` check, and the Murk Dwellers unblocked check; two
  new `pendingChoice` kinds (`bandAttackerDamageOrder` for 702.22j,
  `bandBlockerDamageOrder` for 702.22k), both gated to require 2+ candidates
  and both rendered for free through the existing generic `ChoiceModal` (no
  new choice-UI component needed). New `BandFormationPanel` in `src/ui/Card/`
  and `src/ui/Mobile/`, gated to render only when a declared attacker has
  banding -- a full attack/block flow with zero banding creatures is
  unchanged. `AI.js` untouched; the AI never forms a band, and both choices
  default to the pre-existing automatic order via `useDuelController.ts`'s
  existing generic AI pendingChoice fallback (no controller changes needed).
  Out of scope: the "bands with other" variant and the block-restriction
  bypass (documented in `docs/SYSTEMS.md` S5.4), and the 4 target cards'
  own stub effects (phase 3). See `docs/MECHANICS_INDEX.md` -- Banding core
  subsystem, and `docs/SYSTEMS.md` S5.4 / `docs/ENGINE_CONTRACT_SPEC.md`
  3.7 and 7.3.

## Completed (2026-07-07)
- **Batch 14: Quick-Win Stubs** -- Living Artifact, Elder Spawn, Osai
  Vultures, Scavenging Ghoul, Sage of Lat-Nam, Island of Wak-Wak, and Urza's
  Avenger (closing out the last deferral from the 2026-07-01 simple-tier
  batch, which originally punted it for lacking a generalized "choose one of
  N keywords" picker -- the `modalChoice` mechanism added 2026-07-05 covers
  it directly). New `ON_PLAYER_DAMAGED` event in `hurt()`; new counter types
  `VITALITY`/`CARRION`/`CORPSE`; new `canBlockDuel()` block-restriction check
  covering `cantBlockedByPower`/`cantBlockedByWalls`/`cantBlockedByColor`,
  which also fixed two silently-broken existing cards (Amrou Kithkin, Bog
  Rats) whose `mod` fields were declared but never read. Stub count: 31 -> 24.
  See `docs/MECHANICS_INDEX.md` -- Batch 14: Quick-Win Stubs.
- **Vitest scoping fix in `test:targeted`/`test:audit`** -- `--testNamePattern`
  doesn't reliably scope Vitest in this repo (a tag string isn't embedded in
  most `describe`/`it` names), so both scripts gained a `--files`/`--pw-files`
  mode that runs Vitest/Playwright directly against explicit file lists,
  gated by a declared-vs-actual test-case/file-count check and a 75/20
  backstop ceiling. The existing `@tag` path is unchanged.

## Completed (2026-07-06)
- **Damage Shields + hurt() Source Metadata Retrofit** -- retrofitted
  essentially every `hurt()` call site in `DuelCore.js` with
  `{ sourceIid, sourceType }` metadata (Deferral Sweep 1 left only 6 of
  ~118 tagged), then implemented `turnState.damageShields`, a one-time,
  exact-identity prevention/redirect shield against a *specific chosen*
  source (Forge's `ChosenCardStrict`, not a standing color ward). Backs
  eight cards: Circle of Protection (Black/Blue/Green/Red/White at `{1}`,
  Artifacts at `{2}`), Greater Realm of Preservation (`{1}{W}`, black or
  red), and Eye for an Eye (Instant, `mode: 'redirect'`). One shared
  resolveEff case (`chooseDamageShieldSource`) parameterized by
  per-card `damageShieldColors`/`damageShieldTypes`/`damageShieldMode`
  fields, reusing the generalized `TutorModal` picker (same precedent as
  Darkpact's `pendingAnteExchange`) for the human player; the opponent
  auto-picks the first legal source (no UI, matching the `sacArt`/`sacCre`
  auto-decide convention) so no pending choice is ever left outstanding for
  the AI. Stub count: -8. See `docs/MECHANICS_INDEX.md` -- Batch: Damage
  Shields + hurt() Source Metadata Retrofit, and `docs/SYSTEMS.md`
  Section 29.
- **Token Creation Infrastructure + Poison Counters** -- new `TOKEN_DB`
  (`src/data/tokens.js`, separate from `CARD_DB`), `makeTokenInstance`/
  `createToken` in `DuelCore.js`, and the CR 111.7 "tokens cease to exist
  once they leave the battlefield" rule enforced at `zMove`'s single
  choke point (covers death, bounce, exile, sacrifice from one call site;
  also fixed `ashesToAshes`'s manual zone splice to route through `zMove`).
  Six cards implemented: The Hive, Serpent Generator (token creation +
  poison-granting Snake token), Rukh Egg (delayed token creation via new
  `state.pendingEndStepTokens: []`, drained in the existing `PHASE.END`
  block), Tetravus (`etbCounters`, two optional variable-count upkeep
  abilities via the existing numberChoice pattern, remembered-token
  tracking via `sourceIid`), Marsh Viper, Pit Scorpion. Real bug fixed:
  `checkWinConditions()`'s poison-counter win threshold defaulted to 5,
  not the correct 10 (both real MTG rules and the affected cards' own
  oracle text say ten). New `selfIsDamageSourceToPlayer` condition and
  `grantPoisonCounters` effect follow El-Hajjâj's existing declarative
  `triggeredAbilities` shape. Poison-counter display added independently
  to both `Banner.tsx` components (desktop `src/ui/Battlefield/`, mobile
  `src/ui/Mobile/` -- confirmed separate, not shared). See
  `docs/MECHANICS_INDEX.md` -- Batch: Token Creation Infrastructure +
  Poison Counters, and `docs/SYSTEMS.md` Section 28.
- **Copy Mechanism Generalization (Vesuvan Doppelganger) + Primal Clay Modal
  Choice** -- extracted `applyPermanentCopy` from Copy Artifact's original
  one-shot `copyPermanentCharacteristics` case (now a thin wrapper, behavior
  unchanged) so it also covers Vesuvan Doppelganger's optional ETB copy
  (creature target, `colorOverride` keeps it printed-blue instead of adding
  a type) and its recurring upkeep re-copy. The upkeep re-copy required
  genuinely new infrastructure: no existing triggered ability previously
  needed a fresh battlefield target at trigger-resolution time (only fixed
  option lists via `requiresChoice`/`pendingChoice`). Added
  `ability.requiresTarget` to `resolveTrigger()`, a new
  `state.pendingTriggerTarget` suspend field, and a `RESOLVE_TRIGGER_TARGET`
  action -- and extended (not duplicated) the existing cast/activate
  targeting flow in `useDuelController.ts` with a third `castFlow.kind`,
  `'trigger'`, so the same battlefield-click targeting UI and cast-prompt
  confirm/skip buttons drive it; neither screen component needed changes.
  Primal Clay was re-verified against Scryfall and found to be a fixed
  three-mode ETB choice, not a copy effect (Forge's script reflects an
  older printing) -- routed through the existing direct-`resolveEff`
  `createPendingChoice` convention (`kind: 'primalClayChoice'`), same shape
  as Alchor's Tomb's `colorChoiceTarget`. Stub count: 41 -> 39. See
  `docs/SYSTEMS.md` Section 18.6 (and its new Triggered-ability-targeting /
  Primal Clay subsections), and `docs/MECHANICS_INDEX.md` -- copy_artifact
  (updated), vesuvan_doppelganger, primal_clay.

## Completed (2026-07-05)
- **Gemini LLM opponent integration removed at owner's request.** `src/engine/GeminiAdvisor.js`, `src/engine/LegalActions.js`, and `src/engine/geminiPrompts.js` deleted, along with all associated tests. The `useGemini` config flag, title-screen toggle, in-duel Gemini decision path, "thinking" indicator, and Gemini log-entry styling were removed from `useDuelController.ts`, `GameWrapper.jsx`, `useOverworldController.js`, `DuelScreen.tsx`, `DuelScreenMobile.tsx`, `LogSheet.tsx`, and both CSS files. The heuristic AI (`aiDecide` in `AI.js`) is now the sole opponent decision path for every opponent, including ARZAKON.
- **Complex-Tier C4 -- Triggered Abilities (Forge Reference), Checkpoint C
  (final)** -- final 7 cards implemented (Time Vault, Goblin Artisans,
  Leviathan, Yawgmoth Demon, Magnetic Mountain, Power Leak, Lich), no
  additional deferrals. Real correctness fix: Magnetic Mountain/Power Leak's
  first drafts computed their numberChoice option lists at the exact instant
  `burnMana()` zeroes mana, making the "may pay" choice unreachable for a
  human player -- fixed via the same queue-then-resolve pattern already
  used for Cosmic Horror/Sunken City. Lich needed the most new `hurt()`
  surface of the whole complex-tier batch (lifegain-to-draw, no-zero-loss,
  damage-forces-sacrifice). Flagged (not built): Goblin Artisans' stack-item
  activated-ability targeting has no UI wiring yet (new cross-cutting UI
  infra); several checkpoint B/C upkeep-choice handlers still have no
  `UPKEEP_CHOICE_MODALS` entry either. C4 totals across all three
  checkpoints: 30 implemented, 8 deferred by name (see
  `docs/MECHANICS_INDEX.md` for a flagged discrepancy against the
  originally-stated "41 targeted" count). See `docs/MECHANICS_INDEX.md` --
  Batch: Complex-Tier C4, Checkpoint C.
- **Complex-Tier C4 -- Triggered Abilities (Forge Reference), Checkpoint B**
  -- 11 more cards implemented (Goblins of the Flarg, Cosmic Horror, Nafs
  Asp, Sunken City, Drop of Honey, Erosion, Merchant Ship, Nether Shadow,
  Shapeshifter, Island Fish Jasconius, Jihad); 1 deferred (Personal
  Incarnation -- needs centralized creature-damage redirection, not built).
  Real correctness fix: the first draft of several "pay or sacrifice"
  upkeep checks auto-decided synchronously for both players, but
  `burnMana()` zeroes mana before any upkeep check runs, making the cost
  unpayable for a human player in a live game -- fixed to auto-decide only
  for the AI and queue via `UPKEEP_CHOICE_HANDLERS` for the human. See
  `docs/MECHANICS_INDEX.md` -- Batch: Complex-Tier C4, Checkpoint B.
- **Complex-Tier C4 -- Triggered Abilities (Forge Reference), Checkpoint A**
  -- first 12 cards implemented (El-Hajjâj, Feedback, Island Sanctuary, Mold
  Demon, Wall of Tombstones, Wanderlust, Warp Artifact, Ydwen Efreet,
  Abomination, Cockatrice, Infernal Medusa, Time Elemental); 7 deferred
  (Library of Leng, Psychic Venom, Artifact Possession, Artifact Ward,
  Blight, Relic Bind, Oubliette -- mostly a missing ON_TAP trigger event and
  missing phasing, both flagged rather than improvised). Fixed two real
  engine bugs: `ON_DAMAGE_DEALT` triggers were queued but never drained
  (`processTriggerQueue` wasn't called after `resolveCombat`), and
  `scope:'self'` triggers only ever matched `ON_CREATURE_DIES`. See
  `docs/MECHANICS_INDEX.md` -- Batch: Complex-Tier C4, Checkpoint A.
- **Complex-Tier C3 -- Static/Continuous Effects (Forge Reference)** -- 7 of 7
  targeted stub cards implemented, no deferrals: Angry Mob, Rabid Wombat,
  Damping Field, Farmstead, Hidden Path, Phantasmal Terrain, Energy Flux. New
  turn-conditional CDA evaluator, new `basicLandTypeChoice` pendingChoice
  kind. Observed (not fixed, pre-existing): the `burnMana()`/upkeep-check
  ordering means an AI opponent's "pay mana or sacrifice" upkeep choices
  always resolve to sacrifice in practice. See `docs/MECHANICS_INDEX.md` --
  Batch: Complex-Tier C3.
- **Complex-Tier C2 -- Keyword-Line Cards (Forge Reference)** -- 2 of 2
  targeted stub cards implemented, no deferrals: Phyrexian Gremlins
  (`lockArtifactWhileTapped`, new `optionalUntapAlways`/`lockedByIid`
  untap-phase hooks), Wall of Wonder (`wallOfWonderPump`, new
  `canAttackDespiteDefender` DECLARE_ATTACKER override). See
  `docs/MECHANICS_INDEX.md` -- Batch: Complex-Tier C2.
- **Complex-Tier C1 -- Activated Abilities and Spells (Forge Reference)** -- 13
  of 25 targeted stub cards implemented (Alabaster Potion, Sewers of Estark,
  Siren's Call, Tracker, Winter Blast, Banshee, Eternal Flame, Martyr's Cry,
  Volcanic Eruption, Winds of Change, Mana Clash, Mind Bomb, Forcefield); 12
  deferred (Guardian Angel, Ring of Ma'rûf, Greater Realm of Preservation, the
  full Circle of Protection cycle, Pyramids, Eye for an Eye, Aladdin's Lamp).
  Fixed a real pre-existing bug: `damageShield` was written by several
  already-shipped cards but never consumed by `hurt()`. New pendingChoice
  kinds `modalChoice` and `numberChoice`. See `docs/MECHANICS_INDEX.md` --
  Batch: Complex-Tier C1.
- **Generalized Choice Mechanisms** -- three narrow choice mechanisms
  (`pendingChoice`, `TutorModal`'s card-source, `pendingUpkeepChoice`) each
  generalized minimally, unblocking the last four STUB cards deferred on
  choice/picker UI gaps: Alchor's Tomb (`colorChoiceTarget`), Darkpact
  (`darkpactExchange` + new `pendingAnteExchange`), Ashnod's Battle Gear and
  Tawnos's Weaponry (`pumpWhileTapped` + new upkeep-choice registry). Also
  fixed a real mobile-parity bug found during pre-flight: `ChoiceModal` was
  desktop-only (never rendered by `DuelScreenMobile.tsx`) -- extracted to
  `src/ui/duel/ChoiceModal.tsx` and now shared by both screens. See
  `docs/MECHANICS_INDEX.md` -- Feature: Generalized Choice Mechanisms, and
  `docs/SYSTEMS.md` Section 27.

## Completed (2026-07-10)
- **Guardian Angel, Aladdin's Lamp, Raging River (Three Card Batch)** -- Instant-speed damage prevention (1994 fast-effect convention, no stack), draw replacement with X-based charge queue and library reordering, and combat pile division with block restriction. End-to-end: game state (tempAbilities, lampCharges, pendingLamp/River fields), DuelCore reducers (ACTIVATE_TEMP_ABILITY, LAMP_PICK, RIVER_DIVIDE, RIVER_SIDES, updates to canBlockDuel), AI helpers (planGuardianAngelTempAbilities, chooseLampPick, chooseRiverDivide, chooseRiverSides), UI components (TempAbilityBar, LampPickModal, RiverDividePanel/RiverSidesPanel for desktop and mobile), both duel screens wired to render components, useDuelController AI dispatch integrated, test suites (48 Vitest cases across three scenarios, 6 Playwright cases across three specs at dual viewports). Stub count: 20 -> 17. See `docs/SYSTEMS.md` Sections 9, 14, and 16; `docs/MECHANICS_INDEX.md` entries for each card.

## Completed (2026-07-04)
- **Bug Fix: Ancestral Recall creature-targeting crash (ARCANE-1)** -- fixed Ancestral Recall crash on creature-click during targeting, same root cause as the earlier Lava Axe fix (`draw3` was missing from `PLAYER_ONLY_TARGET_EFFECTS`). See `docs/MECHANICS_INDEX.md` -- Bug Fix: Ancestral Recall creature-targeting crash.

## Completed (2026-07-03)
- **Bug Fix: Black Vise Upkeep Guard + AI Priority Pass-Through Stall** -- two confirmed bugs from a live repro. (1) Black Vise's `blackVise` upkeep case in `DuelCore.js` was missing the active-player guard that `rackUpkeep` already had, so it fired on every upkeep transition instead of only the chosen player's -- root cause was a one-line omission, fixed with `if (ns.active !== opp2) break;`. (2) The "AI priority window effect" in `useDuelController.ts` had no fallback dispatch when `aiDecide()` returned `null`/`[]`, so `'o'` never explicitly passed priority and the window (plus the End Turn skip-loop) could hang indefinitely whenever a non-mana activated-ability permanent (e.g. Pestilence) was in play -- root cause was a missing `else` branch, fixed by adding an unconditional `dispatch({ type: 'PASS_PRIORITY', who: 'o' })` fallback. See `docs/MECHANICS_INDEX.md` -- Bug Fix: Black Vise Upkeep Guard, and Bug Fix: AI Priority Pass-Through Stall.
- **Complete Ante System** -- the ante mechanic had partial scaffolding (`anteEnabled`/`anteP`/`anteO`) but was fully unreachable: nothing in the UI ever called `setAnteEnabled`. Wired up end-to-end: title-screen toggle (defaults off) -> `startConfig.anteEnabled` -> `useOverworldController` -> `buildDuelState`; fixed a real bug where the anted card was never spliced out of the library (stayed fully drawable); generalized the ante zone with `anteExtraP`/`anteExtraO` arrays for mid-game additions; added `ownershipChanges` for unconditional (non-ante) permanent ownership exchanges; ported the ante banner to mobile; implemented six of the seven ante cards (Contract from Below, Demonic Attorney, Jeweled Bird, Rebirth, Bronze Tablet, Tempest Efreet), deferring Darkpact (needs ante-zone target-selection UI that doesn't exist). See `docs/MECHANICS_INDEX.md` -- Feature: Complete Ante System, and `docs/SYSTEMS.md` Section 26.
- **SPRITE-SAMPLE-CONVERT-1** -- Two new overworld sprite kinds converted from project-owner-provided sample renders: `merfolk` and `vampire`. New deterministic converter `tools/convert-sample-sprites.py` turns three high-res sample views (front/side/back on a baked checkerboard background) into a Sprite.jsx-compatible 128x128 sheet (4 dirs x 4 walk frames of 32x32 cells; main mass grayscaled for runtime palette tint, skin/wood/coral accents kept saturated; `--bg-mode flood` variant for characters with pale or neutral-gray regions). Sheets registered in `SHEET_URLS` in `src/ui/overworld/Sprite.jsx`; no terrain/archetype mapping assigned yet. Provenance recorded in `src/assets/sprites/CREDITS.md`.
- **Bug Fix: Sprite Black Boxes + Tree Clipping (Overworld Presentation)** -- three presentation bugs, no engine files touched. (1) `goblin.png`/`zombie.png` shipped with opaque near-black backgrounds (1.6%/0.0% transparent vs. 43-67% for the other five sheets), rendering as black boxes on the overworld map; repaired via a border-connected flood fill keying near-black background pixels to alpha (threshold max-channel < 14), preserving interior blacks (eyes, outlines) not connected to the background. Post-repair: 44.5%/71.3% transparent. See `src/assets/sprites/CREDITS.md`. (2) Tree horizontal clipping -- the per-tile terrain canvas in `WorldMap.jsx` was exactly `tileSize` wide, so `bigTree1`/`smallTree1` decorations (scaled to ~37px with +/-6px anchor jitter) got sliced at the canvas edge. Added `OVERFLOW_X = 8` to `terrainRenderer.js` (mirrors the existing `OVERFLOW_TOP` pattern); the canvas is now `tileSize + 2*OVERFLOW_X` wide, translated so ground/decoration drawing stays in tile-local coordinates. Also fixed a secondary defect in `makeDecorInstance`: `vary` was multiplied in after the `maxH` clamp for tall decor, letting max-vary trees exceed `TILE_SIZE + OVERFLOW_TOP` by ~1px and clip at the canvas top -- reordered so the clamp is final. (3) Tree tops vanishing at the fog frontier -- the inline `mask-image` on fog-edge tile root divs masked against the border box, fully hiding the overflowing canvas bands above the tile. Replaced with a `.ow-fog-fade` overlay div (rendered only on fog-edge tiles) that fades to the void color (`#050302`, matching the grid wrapper's radial-gradient outer stop) instead of masking to transparent, so overflowing decor fades into darkness rather than hard-cutting. `fogFadeOverlayStyle()` computes gradient stop percentages from `tileSize`/`OVERFLOW_TOP`/`OVERFLOW_X` rather than hardcoding them. Two existing Playwright assertions in `tests/e2e/overworld-tileset.spec.ts` that checked `style.maskImage` directly were updated to check the new overlay instead, since they tested the mechanism this fix removes. New tests: `tests/scenarios/terrain-decoration-bounds.test.js` (Vitest, horizontal/vertical overflow bounds + determinism), `tests/e2e/overworld-sprite-and-tree-rendering.spec.ts` (Playwright, both viewports: sprite alpha ratio, canvas geometry, no-mask/overlay-present, overflow band actually painted). Files: `src/assets/sprites/goblin.png`, `zombie.png`, `CREDITS.md`; `src/ui/overworld/terrainRenderer.js`; `src/ui/overworld/WorldMap.jsx`; `tests/scenarios/terrain-decoration-bounds.test.js` (new); `tests/e2e/overworld-sprite-and-tree-rendering.spec.ts` (new); `tests/e2e/overworld-tileset.spec.ts` (2 tests updated).

## Completed (2026-07-02)
- **Bug Fix: Pestilence Sacrifice Condition** -- the end-step check in `DuelCore.js` (`PHASE.CLEANUP` handling) was gated on "controller has no black creatures" instead of the oracle condition "no creatures are on the battlefield." Fixed to check `[...p.bf, ...o.bf]` for any creature, evaluated once per end step; if false, every Pestilence on either battlefield is sacrificed (direct `zMove` to graveyard, log wording changed from "destroyed" to "sacrificed"). See `docs/MECHANICS_INDEX.md` -- Bug Fix: Pestilence Sacrifice Condition.
- **Feature: The Rack Upkeep Trigger.** `the_rack` was previously `effect:"STUB"` with no implementation at all. Added `upkeep:"rackUpkeep"` case to `DuelCore.js`'s per-card upkeep switch: fires only on the opponent-of-controller's upkeep (2-player simplification of "choose an opponent"), dealing `max(0, 3 - handSize)` damage. See `docs/MECHANICS_INDEX.md` -- Feature: The Rack Upkeep Trigger.
- **Type-Changing Continuous Effects (Deferral Sweep 2)** -- closed the gap where `layers.js` computed a Layer-4 type change for characteristics/display, but `isCre`/`isLand`/`checkDeath`/combat eligibility in `DuelCore.js` read `card.type` directly and never saw it. New baked fields (`typeEff`, `subtypeEff`, `colorEff`, `landTypeOverride`) written by `recomputeTypeEffects()` at three choke points (`zMove`, `PLAY_LAND`, `RESOLVE_STACK`); `isCre`/`isLand` read the baked fields with a raw-type fallback. Handles mid-combat revert (a permanent that stops being a creature is spliced out of `state.attackers`, following the existing `ebonyHorse` leaves-combat-alive pattern), summoning sickness (fixed a latent `PLAY_LAND` bug that hardcoded `summoningSick:false`), and Blood Moon/Evil Presence's mana-and-ability-loss simplification (`landTypeOverride` forces `applyOvergrowthTap`'s tapped-for color and blocks `ACTIVATE_ABILITY`). Cards implemented: Living Lands, Kormus Bell, Blood Moon, Evil Presence. `useDuelController.ts`/`Half.tsx`/`FieldCard.tsx` UI updated to route creature/land classification through `isCre`/`isLand` instead of raw `card.type` checks, so an animated land is clickable in combat and renders once (creature row, not both). Stub count: 114 -> 110 (Cyclopean Tomb's dependency on this gap is now unblocked but was not implemented -- counter tracking + delayed upkeep triggers make it a separate, more complex card). See `docs/SYSTEMS.md` S18.9 and `docs/MECHANICS_INDEX.md` -- Deferral Sweep 2: Type-Changing Continuous Effects.
- **Trigger-Event Expansion + Damage Source Infrastructure (Deferral Sweep 1)** -- closed the two highest-yield infrastructure gaps surfaced by the moderate-tier M4 deferrals, then implemented the 12 cards they unblocked. `ON_ATTACKS_DECLARED`, `ON_SPELL_CAST`, `ON_PERMANENT_LEAVES_BF` (emitted from `zMove()`, the single bf-leaving choke point, alongside the existing `ON_CREATURE_DIES`), and `ON_END_STEP` added to the trigger/event system. `hurt()` gained an optional structured `meta` param (`{ sourceIid, sourceType, combat, unblocked }`), backward compatible with all pre-existing call sites; `turnState.damageBySourceType` tracks per-player, per-source-type damage this turn (reset at CLEANUP); a targeted `damageRedirect` static-flag hook inside `hurt()` handles Martyrs of Korlis and Veteran Bodyguard. Cards implemented: Cave People, Hasran Ogress, Citanul Druid, Throne of Bone, Urza's Chalice, Dingus Egg, Tablet of Epityr, Urza's Miter, Khabál Ghoul, Reverse Polarity, Martyrs of Korlis, Veteran Bodyguard. Stub count: 126 -> 114. See `docs/SYSTEMS.md` Sections 17.3.5-17.3.8 and 17.9, and `docs/MECHANICS_INDEX.md` -- Batch: Trigger-Event Expansion + Damage Source Infrastructure (Deferral Sweep 1).
- **Moderate-tier Alpha/Beta stub batch (Card-Forge/forge reference, GPL-3.0)** -- 55 of 84 targeted stub cards implemented across four sub-batches (M1 activated abilities/spells: 28/33; M2 keyword-line: 6/11; M3 static/continuous: 11/15; M4 triggered abilities: 10/25); 29 deferred with a reason comment in `cards.js`. Fixed a real latent bug in the triggered-ability pipeline: self-scoped "when this dies" triggers could never fire because both `emitEvent` and `resolveTrigger` only scanned the live battlefield, but the dying card is already in the graveyard by the time `checkDeath` calls `emitEvent` -- new `findLeftBattlefieldCard()` helper fixes this for both. New `ACTIVATE_ABILITY` cost tokens (`payLife2`, `sacCre`), X-cost activated abilities now actually work (previously hardcoded to X=1), `PHASE.END` delayed-effects hook, `hurt()` damage-this-turn tracking, `lordControllerOnly` scoping for the generic lord-effect matcher, and a Mountain-tap checkpoint in `applyOvergrowthTap`. See `docs/MECHANICS_INDEX.md` -- Batch: Moderate-Tier Stub Cards (Forge Reference).
- **Creature Evaluator Port (Milestone C, pulled forward)** -- `evaluateCreatureValue()` ported from Card-Forge/forge's `CreatureEvaluator.java` (GPL-3.0), wired into `sumCreaturePower()`/`evaluateBoard()` in `AI.js`. Per-creature keyword-aware scoring (flying, deathtouch, lifelink, trample, vigilance, first/double strike, defender penalty, protection suite, etc.) replaces the old flat power sum. `docs/AI_COMBAT_PORT_PLAN.md` scopes the follow-on attack/block/simulation-lookahead port as a separate future batch -- not implemented here. See `docs/MECHANICS_INDEX.md` -- Feature: Creature Evaluator Port.

## Completed (2026-07-01)
- **Simple-tier Alpha/Beta stub batch (Card-Forge/forge reference, GPL-3.0)** -- 47 of 50 targeted stub cards implemented; 3 deferred (Serpent Generator, The Hive -- no token-creation mechanic exists in this engine yet; Urza's Avenger -- needs a new "choose one of N keywords" picker UI). New `resolveEff` cases in `DuelCore.js`: `tapTargetWall`, `discardAllNonland`, `returnArtifactFromGYToHand`, `preventDamage2ArtifactCreature`, `pumpAttackersPower2EOT`, `counterArtifact`, `addMana3Red`, `preventDamage2Self`, `colorLace` (Chaoslace/Deathlace/Lifelace/Purelace/Thoughtlace cycle, parameterized by `card.laceColor`), `destroyBlackCreature`, `shuffleGYIntoLibrary`, `addManaReflected`, `revealHand`, `damage1Flying`, `tapOrUntapArtifact`, `globalDebuffPower2EOT`, `destroyAuraOnOwnCreature`, `scryTop3Reveal`, `bouncePermanentControlled`, `damage2Any`, `pumpBlockersToughness3EOT`, `debuffTargetPower2EOT`, `untapAllOwnLands`, `tapAllBlueCreatures`, `setAttackerPower0EOT`, `fetchBasicToBf`. New ACTIVATE_ABILITY cost tokens: `sacArt` (sacrifice an artifact you control, not necessarily self), `exile` (exile self as a cost), `discardLastDrawn` (approximated as "last card in hand array"). New continuous effects in `layers.js` `collectEffects` (Holy Ground name-based-check pattern): Castle, Fortified Area, Weakstone; new CDA evaluator `waterWurmToughness` (kird_ape pattern). Moat implemented as a `DECLARE_ATTACKER` legality gate. `applyOvergrowthTap` gained a per-card amount override for Mishra's Workshop (3 colorless). `useDuelController.ts` UI-targeting allowlists (`EXPLICIT_TARGET_EFFECTS`, `PLAYER_ONLY_TARGET_EFFECTS`, `ACTIVATE_TARGET_EFFECTS`, `PLAYER_TARGETABLE_ABILITY_EFFECTS`, `isCounterEffect`, `needsStackTarget`) extended for the new effect ids; `DuelScreen.tsx`/`DuelScreenMobile.tsx` desktop+mobile stack-click condition switched from the narrower `isCounterEffect` to `needsStackTarget` so `colorLace`'s dual permanent-or-stack targeting works on both. See `docs/MECHANICS_INDEX.md` -- Batch: Simple-Tier Stub Cards (Forge Reference).

## Completed (2026-06-30)
- **TINT-BLEND-DITHER-1** -- Cross-blended tint boundary dithering for overworld biome seams. `getTintCells()` in `terrainRenderer.js` replaces the old flat per-tile `fillRect` tint with a dithered band that cross-blends each tile's tint with its neighbor's (or grass if untinted) along each differing edge. Both tiles on either side of a seam dither symmetrically using world-aligned `hashTile()` hashes (no `Math.random()`). Tunables: `TINT_CELL_PX=4`, `TINT_BAND_CELLS=3`. Interior tiles hit the cheap path (pixel-identical to prior flat fill). Distinct from the WATER/SWAMP ground autotile (`blobSubOffset`/`getGroundLayers`), which was not touched. See `docs/MECHANICS_INDEX.md` -- Feature: Cross-Blended Tint Boundary Dithering.
- **END-TURN-SKIP-1** -- End Turn now skips ahead to the opponent's turn instead of advancing one phase per click. `endTurn()`/`endTurnPending` added to `useDuelController.ts`, driving the existing `passPriority`/`requestPhaseAdvance` dispatchers in a loop until a new turn, game-over, or a player-choice pending state is hit. Desktop and mobile `ActionBar` both show a disabled "Ending Turn..." state while the loop runs. See `docs/MECHANICS_INDEX.md` -- Feature: End Turn skip-ahead.

## Completed (2026-06-29)
- **Batch A1 -- Layer System Completion (Layers 1, 2, 3)**: Copy Artifact (Layer 1 copiable-values snapshot), Aladdin + Old Man of the Sea + Guardian Beast (Layer 2 conditional control-change with revert), Sleight of Mind + Magical Hack (Layer 3 persistent text-word substitution). `revertControlGrant` + `checkControlGrants` helpers; Old Man pre-untap hook; indestructible enforcement in `checkDeath` and artifact-destroy call sites; `alreadyOnBf` guard in RESOLVE_STACK. See `docs/SYSTEMS.md` Sections 18.6/18.7/18.8 and `docs/MECHANICS_INDEX.md` Batch A1 entry. 18 new tests.

## Completed (2026-06-28)
- **Batch A4 -- Sphere Lifegain Cycle**: Crystal Rod, Iron Star, Ivory Cup, Wooden Sphere implemented. `pendingSphereTrigger` state field and `SPHERE_TRIGGER_RESOLVE` action added to `DuelCore.js`. `SphereTriggerModal.tsx` shared modal on both screen variants. AI auto-resolves (always pay if able). Trigger fires at cast time, includes caster's own spells. See `docs/SYSTEMS.md` Section 25 and `docs/MECHANICS_INDEX.md` Sphere Lifegain Cycle entry.

## Verified complete during 2026-06-25 planning (pulled from prior backlog/horizon)
- `ali_from_cairo` life floor -- `lifeFloor` field, `getLifeFloor()` + `hurt()` clamp in `DuelCore.js`.
- Power Sink / `xSelect` cast flow -- present on both `DuelScreen.tsx` and `DuelScreenMobile.tsx`.
- Test tagging + e2e consolidation -- single `tests/e2e/`, tagged describes, `run-audit.js` / `run-targeted.js`, `test:audit` / `test:targeted` scripts.
- `AUDIT_REPORT.md` deletion.
- TD-004 -- `draw3` (Ancestral Recall) explicit player target.
- TD-005 -- `PLAY_LAND` rejected while the stack is non-empty.
- Batch 1A (Desert/landwalk) and Batch 1B (Wall/sacrifice) -- e2e specs present. _Assumed green; confirm via `npm run test:audit -- @premodern` if in doubt._
- **BLOCK-GUARD-1** -- COMBAT_BLOCKERS AI auto-advance: Added `if (s.phase === 'COMBAT_BLOCKERS') return;` guard in the AI driver useEffect in `useDuelController.ts`. Human defender's blocker-declaration window is no longer skipped when the AI is the attacking player. See `docs/MECHANICS_INDEX.md` -- Bug Fix: COMBAT_BLOCKERS AI auto-advance.
- **LAXA-PSIONIC-1** -- Lava Axe / Psionic Blast targeting crash: `damage5` defensive fallback + `psionicBlast` creature-damage branch added to `DuelCore.js`; `PLAYER_ONLY_TARGET_EFFECTS` guard added to `useDuelController.ts`, `DuelScreen.tsx`, `DuelScreenMobile.tsx`. See `docs/MECHANICS_INDEX.md` -- Bug Fix: Lava Axe / Psionic Blast creature-targeting crash.
- **RESUME-REMOVE-1** -- Resume-duel modal removed: `ResumeDuelModal.tsx` deleted; resume flow wiring removed from both screen files; autosave retained as crash-recovery; `LOAD_STATE` reducer left as dead code for future safe-phases-only checkpoint design. See `docs/MECHANICS_INDEX.md` -- Bug Fix: Resume-duel modal removed.
- **CASTLE-BOSS-1** -- Castle challenges now route to `BOSS_*` decks. `MAGE_BOSS_ARCHS` added to `src/engine/MapGenerator.js`; `handleChallenge` in `useOverworldController.js` swapped from `MAGE_ARCHS[col]` to `MAGE_BOSS_ARCHS[col]`. See `docs/MECHANICS_INDEX.md` -- Bug Fix: Castle boss-deck routing.

See `docs/SPRINT_ARCHIVE_2026-06-24.md` for the prior sprint's completed work.
