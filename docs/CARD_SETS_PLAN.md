# Card sets instead of rule sets (proposal)

Status: proposed on 2026-12-28. The groundwork (step 1 below) is built, and so are the first 418 cards of Spectral Chaos,
both agreed to by the owner. The rest is not.

The player chooses by which cards there are, not by rules: Classic, Premodern or Spectral Chaos. Each card set stands
alone and brings its own rules. The three rule sets of today differ in only three things (mana burn, mulligans and
poison), and Contemporary plays exactly like Modern.

| | Cards | Playable today | Rules |
|---|---|---|---|
| Classic | the 901 of the original game and its expansions, as in `scryfall/shandalar-card-pool.json` and Aswan Jaguar | all | Classic, as today |
| Spectral Chaos | the 429 of the set that was never released, and nothing else (decided by the owner) | 426 | Classic, because some of its cards need mana burn |
| Premodern | 5,408, from Fourth Edition to Scourge, as in `cardsPremodern.js` | 505 | Modern, as today |

**Classic has lost 7 cards** that were not in the original game: Phantom Warrior, Glacial Wall, Stromgald Cabal, Fyndhorn
Elves, Dark Banishing, Lava Axe and Consume Spirit. The first six are in Premodern. Consume Spirit is too new for any of
the three. Enemy decks and the Ascent have others in their place.

## How much work the two new sets are

Every ability of both sets was compared with the abilities of the 908 cards the game plays today, by one script for both.
As a control, it also graded the 505 cards that Premodern shares with Classic: 497 came out as known. The grades compare
wording, not effort, so they are a guide and not a promise.

| | Spectral Chaos | Premodern, all new cards | One Premodern block |
|---|---|---|---|
| Cards | 429 | 4,903 | 587 to 646 |
| Only keywords, or an ability we have with other numbers | 68 (16 %) | 660 (13 %) | 41 to 104 |
| Close to an ability we have | 132 (31 %) | 1,473 (30 %) | 109 to 228 |
| New ability or new mechanic | 229 (53 %) | 2,770 (56 %) | 299 to 457 |
| Different wordings we don't have | 412 | 3,960 | not counted without those we have |
| Examples to work from | none, only the page's text and rulings | a Forge script for every card | same |
| Art | see below | Scryfall, as today | same |

- **Card for card, both are about equally hard.** Premodern is about 11 times the size. One of its eight blocks is
  about one and a half times Spectral Chaos.
- **Spectral Chaos has more cards that change the rules themselves**: 29 by reading all of them, 7 %. In a random sample
  of 90 Premodern cards there were 2.
- **Premodern needs the bigger mechanics**: morph, cycling, flashback, threshold, kicker, phasing, echo and others. They
  come block by block.

### The Premodern blocks

| Block | New cards | What it needs first |
|---|---|---|
| Ice Age, Homelands, Alliances | 596 | cumulative upkeep (39 cards), snow (31) |
| Mirage, Visions, Weatherlight | 646 | phasing (35), cumulative upkeep (24), flanking (20) |
| Tempest, Stronghold, Exodus | 595 | buyback (29), shadow (24), Licids (12) |
| Urza | 606 | cycling (48), echo (34) |
| Masques, Nemesis, Prophecy | 597 | other ways to pay (34), fading (17) |
| Invasion, Planeshift, Apocalypse | 587, and 10 split cards missing from our data | kicker (64), split cards |
| Odyssey, Torment, Judgment | 605 | threshold (84), flashback (55), madness (10) |
| Onslaught, Legions, Scourge | 607 | morph (99), cycling (50), storm (12), amplify, provoke |

64 more cards are in none of these sets. Because 505 cards already work, Premodern can open with a single block.
Tempest is the lightest start: its mechanics are small ones, and only Urza has fewer different wordings.

## Spectral Chaos

Source: <https://thechaosorb.com/spectralchaos-set-images/>, RagingRiver's reconstruction from 2020. It lists 438 cards.
9 of them are RagingRiver's own Specials, not part of the lost set. They ask for a player's age, or whether a song from
the 1990s is playing. They stay out.

- **Enough for a world of its own**: 186 creatures and 13 lands besides the basic ones, 37 to 50 cards of each color, and
  121 of several colors. The 35 enemy decks of Classic use 243 different cards. But many cards of one color need a second
  one in their text (51), so most enemies should play two colors.
- **Everything around the cards is new too**: the decks of all enemies and bosses, starting decks, the 15 themes of the
  Ascent, and the great prizes, since there is no Black Lotus.
- **Only 8 cards are the same as in Classic**: the 5 basic lands, Power Sink, Spell Blast and Celestial Prism. 13 others
  have a name from Classic with another cost or text, so they need ids of their own.
- **New to the engine, for several cards each**: Chaotic as a supertype (99 cards), creatures that need a kind of land to
  attack, hybrid mana, Equipment that moves in the upkeep, paying with another color, cumulative upkeep, kicker and
  cards with two sides.
- **The 29 hard ones**: Negate, Numerical Hack, Some Enchanted Evening (they change numbers and signs in texts), Spectral
  Chaos (the players switch places), Fusion, Stunt Double, Enqueue, High Treason, Battle Swap, Mirror, Manipulation,
  Changeling, Mimic, Polymorph, Pipe, Discovered Country, Undiscovered Country, Mox Diamond (half mana), Elric's Oath,
  Graveyard Waltz, Mind Twister, Instigator, Defensive Maneuvers, El Timtor's Tiny Staff, Moonstone, Brainwash,
  Unnatural Selection, Efficiency and Semaphore. They come last, and the set can be played before they are in.

### The 10 white cards that needed new rules (built)

The owner agreed to these rules on 2026-12-28.

| Card | Rule |
|---|---|
| Page's Lace | The caster picks one of five colors when casting it. The rest works like the five Laces of Classic. |
| Page's Ward | Its controller picks a color when it enters and again at each of their upkeeps. The creature has protection from the last one, and the Ward stays on. |
| Stream of Healing | X can't be chosen. It is the number of creatures the caster controls, and the mana for it is paid when casting. Every creature gets +0/+3. |
| Arizona Phoenix | The caster exiles a creature card from their graveyard to cast it, and can't cast it without one. Its base size stays set while it is in play. A card with X or * for its power makes it 3/3. |
| Cleric of Sameze | The green creature gets +0/+1, and until end of turn its controller can pay {W} for another +0/+1, as often as they like. |
| Medical Training | The creature gains the ability. Only green mana pays for X, which is at least 1. |
| Oasis | The land makes exactly {G}{W}, and no longer its own mana. Mana Flare and the like still add theirs. |
| Hyperion | It swaps the powers that the two creatures have as the ability resolves. Later boosts count on top. |
| Reflection | The caster picks a source. Its next damage this turn, to anyone, goes to the source if that is a creature, or else to its controller. If one source hits several targets at once, all of that is sent back. |
| Sanctuary | All damage to the creature is prevented, and it can't attack or block. Its controller may move it to another creature at each of their upkeeps. The AI puts it on the player's best creature. |

### The 8 blue cards that needed new rules (built)

The owner agreed to these rules on 2026-12-28.

| Card | Rule |
|---|---|
| Illusions of Grandeur | Cumulative upkeep: at each of its controller's upkeeps it gets an age counter, and they pay {U} for each counter or sacrifice it. They gain 20 life when it enters, and lose 20 when it leaves for any reason. The AI casts it when it is low on life, and pays as long as it can. |
| Illusion | The enchanted creature gets the counters, and its controller pays {1} or 1 life for each one, in any mix, or sacrifices the creature. The AI puts it on the player's best creature. |
| Tadpole // Giant Frog | One card with two sides. {T} turns Tadpole into Giant Frog for as long as it is on the battlefield, and there is no way back. The Frog is 1/1, the only size that the page gives, and can use its ability from its controller's next untap step on. In every other zone the card is Tadpole. |
| Copy Enchantment | It enters as a copy of any enchantment on the battlefield, or as itself. As a copy of an Aura, its controller picks what it enchants, without targeting. If nothing fits, it goes to the graveyard. Choices such as a color are made anew. |
| Imprison | It exiles the target creature until it leaves the battlefield. At each of its controller's upkeeps they are asked for {2} first, then the other player. If nobody pays, it is sacrificed. The player whose creature is gone gains nothing by paying, so the AI never does then. |
| Color Hack | The player picks one word or symbol from a list, and what it becomes. The list has the places that this game can change: a landwalk or landhome, a protection, a color that the card looks for, the mana it makes, and one symbol in the cost of an ability. Only that one place changes, for good. |
| Urza's Spectral Shift | The player picks a color, or colorless, for each of the X mana one after the other. What they don't use burns them, as always. The AI casts it only if that pays for a card whose colors it can't make otherwise. |
| Magic Marker | The player picks the permanent, then what to do from one list: remove 1 or 2 of its counters, or add 1 or 2 of a kind that is already there. |

### The 4 black cards that needed new rules (built)

The owner agreed to these rules on 2026-12-28. Elric's Oath is one of the 29 hard cards that come last.

| Card | Rule |
|---|---|
| Martyr | 1/3, as on its picture, because the text on the page has no size. {0}: its controller picks another creature of theirs and a source. The next damage from that source to that creature this turn goes to Martyr instead, all of it. What the source deals to anyone else stays where it is. The AI uses it to save a creature that is worth more than Martyr. |
| Wall of Death | {0}: its controller picks another target, which can be a creature or a player. The next time the Wall would be dealt damage this turn, it is dealt 1 less, and it deals 1 damage to that target. The ability can be used again once that has happened. The AI uses it when the Wall is about to be hit. |
| Avenger | {T}: 2 damage to a creature that killed another creature this turn, or to a player who controlled whatever did. Killing means that it destroyed the creature, or had dealt damage to it before it died that turn. Whoever was sacrificed for a cost has no killer. Spells count for the player. |
| Ophion | {T}: marks a creature. The next time it would die, on any turn, it is exiled instead, and its controller gets a 2/2 black Zombie. When that Zombie dies, the card goes to its owner's graveyard. If the Zombie leaves in any other way, the card stays in exile. The AI marks its own best creature. |

### The 10 red cards that need new rules (built)

The owner agreed to these. Of the red cards, only Polymorph is missing, one of the 29 hard cards that come last.

| Card | Rule |
|---|---|
| Fireblast | Only red and green mana pays for X. The game offers no higher X than that mana allows. A creature hit by it can't be regenerated this turn. |
| Prismatic Blast | At most two mana of each color and two colorless mana pay for X, so X is never more than 12. The {R} in the cost doesn't count toward that. The game picks the lands. |
| Shock Wave | The same with one mana of each kind, so X is never more than 6. It deals X damage to each creature and each player. |
| Plasma Balls | Its caster picks one of three ways as they cast it: 3 damage to one target, {B} more for 2 damage to each of two targets, or {G} more for 1 damage to each of three targets. The targets have to be different ones. The AI picks the way that kills the most. |
| Grenade | Its caster picks three different targets in order: 3 damage to the first, and 1 to each of the others. If one of them is gone by then, the others are still hit. Without three possible targets it can't be cast. |
| Orcish Flamethrower | X damage to each of two different targets, and X+2 to its caster. The AI keeps it if that would put its own life at 5 or less, unless it wins the duel. |
| Energy Boost | Its caster picks a red creature or a red spell that waits on the stack. The next time it deals damage this turn, it deals X more, where X is the number of red creatures that the caster controls as Energy Boost resolves. If it hits several at once, each of them takes X more. |
| Keldon Walker | Its controller taps one of their basic lands, which makes no mana then. The Walker gains the landwalk of that land until end of turn. It can also block creatures that slip past everyone else with a landwalk. |
| Mana Beetle | While it is in its owner's graveyard, they can exile it for {B}{B}{R}, whenever they could use a mana ability. The Beetle shows next to their hand for that, so it works by mouse and by gamepad. The AI does it when that pays for a card. |
| Starburst | Its caster picks a creature, and a source that isn't one. The next damage from that source to that creature this turn is prevented. Then each creature is dealt half of that amount, rounded down, the saved one too. |

### The 9 green cards that need new rules (built)

The owner agreed to these. Of the green cards, only Some Enchanted Evening is missing, one of the 29 hard cards that come last.

| Card | Rule |
|---|---|
| Craw Chameleon | Its controller picks one of the colors that they can make, and pays one mana of it. The Chameleon is only that color until end of turn. The AI uses it to get past the protection of a creature that it fights, or out of reach of a spell that names a color. |
| Fizzle | Its caster picks X different enchantments as targets, one after the other. They are destroyed. Then the caster picks X of their own enchantments and sacrifices them, or all of them if they have fewer. The AI casts it if the player loses more. |
| Worshipper of the Holy Flame | {T}: until end of turn, each land of its controller that makes white mana can make red instead, and the other way round, as with Arbez. The choice is made as the land is tapped. Mana that is in the pool already doesn't change. |
| Lemming | If its controller attacks with anything, it attacks too if it can. If they block with anything, it blocks something too if it can. If they left it out, the game adds it to the declaration. The AI plans for it. |
| Forbidden Lore | Whoever controls the enchanted land taps it for the ability, instead of for mana. They pick the target and one of the two boosts. If the land is a Plains, the second one is +0/+2. |
| Drought | Its caster pays X and picks up to X different Islands as it enters. They are tapped, and don't untap in their controller's untap step, also after Drought is gone. Something else can still untap them, and then the effect is over for that land. |
| Frumious Bandersnatch | If it dies in a turn in which it was dealt combat damage, it deals 5 damage to each creature that it blocked or that blocked it in that turn, if they are still there. |
| Alter Land | Its caster picks a basic land type that they want to change, X lands of that type, and the new type. The lands lose the old type and its mana, gain the new one, and keep all their other types. It lasts for the rest of the duel. |
| Lifebringer | Damage that it deals to the opponent gives its controller that much life. {1}{B}{B}: until end of turn, each life gain of its controller is doubled. Used twice, it is four times as much. |

### The last 136 cards (rules agreed on 2026-12-28)

With these the set is complete, apart from the 9 Specials. Built so far: the 56 cards of the first group, and 51 of the second. All 26 hard ones are built too. Only Negate, Numerical Hack and Some Enchanted Evening wait for the card scripts.

**56 cards do what their text says**, with rules that the game has or that leave nothing to decide:

Terramorph, Arsonist, Shield Bearer, Water Lilies, Poltergeist, Pettey's Hex, Crystal Sceptre, Iron Rose, Ivory
Chalice, Crown of Bone, Ivy Sphere, Soul Gate, Rainbow Orb, Shylock's Mazer, Lifegiver, Ethereal Shifter, Mana Magnet,
Jaccartel, Scroll of Papyrus, Sequential, Gymnasium, Unstable Terrain, Three-Headed Cyclops, Madness, Elvish Ranger,
Acid Rain, Gremlin, Viscous Blob, Lunar Ring, Holy Grail, Orcish Canal, Mystical Runes, Wand of Resurrection, Ring of
Unsummoning, Annihilator Orb, Jayellem Tome, The Hill, Symbol of Protection, Time Bomb, Segalasaurus,
Perimeterradactyl, Great Bearded Hulker, Dale, Moor, Village in the Clouds, Greater Demon, Ion Storm, Mass
Resurrection, Afterlife, Thief of Baghdad, Ring of Undoing, Symbol of Pain, Symbol of Power, Round Table, Felice of
Many Colors, Staff of Odin.

**51 cards need a decision:**

| Card | Proposed rule |
|---|---|
| Paxin's Gauntlets, Paxin's Winged Boots, Paxin's Helm, Paxin's Armor, Paxin's Shield, Paxin's Sword | Equipment. As it enters, and in each of its controller's upkeeps, they may put it on one of their creatures that isn't a Wall, for free, or leave it where it is. If the creature leaves, the Equipment stays behind, but Helm, Armor, Shield and Sword are destroyed if it dies. If somebody takes the creature, the Equipment stays on it until its own controller moves it. |
| Distracting Imp | The creature is gone until the Imp's controller's next upkeep, also if the Imp dies first. Its Auras go to the graveyard. A token doesn't come back. |
| Cleric of Amon-Ra | X is picked like the X of a spell, and each one costs {1}{G}. |
| Healing Potion | The caster picks the target of each of the 3 damage, one after the other. |
| SIFT | X is fixed as it is cast. Without artifacts it is 0. The artifacts are looked for again as it resolves. |
| Color Blindness | Both players can pay blue, red and green costs with any of the three. Lands and the mana pool look as before. |
| Spitting Cobra | The counter works like Paralyze, with {4} to untap in the controller's own upkeep. It stays after the Cobra is gone. |
| Voodoo Doll | The target is picked as it enters. If that creature leaves, the Doll does nothing more. Damage that is prevented doesn't count. |
| Punishment, Manaddiction | Only the difference counts: with one color it is 3 life less, with five it is 1 more. For Manaddiction the game notes the tapped basic lands before the untap step. |
| Lightning Rod | Either player picks a permanent or a spell on the stack. The next damage that it would deal this turn outside combat hits the Rod instead. |
| Shift | Power and toughness are switched after everything else is counted. Two of them cancel each other. A Wall with 0 power dies. |
| Entropy's Little Helper, Population Control, Psychic Storm | The player whose turn it is picks first, then the other one, and all of it is sacrificed at once. |
| Mana Explosion | Until end of turn, each basic land gives its own mana and both others. What isn't used burns as usual. |
| Mana Inversion | Each basic land makes one of its two new colors, picked as it is tapped, and every other land {C}. With two of them it is the same. |
| Equilibrium | It comes after the normal draw. Whoever has more than X cards draws none. X follows cards that change the hand size, up to 10. |
| Swarm, Army Ants | The number of kicks is picked like the X of a spell. |
| Empathy, Chain Reaction, Soulitude | They trigger once for each creature that dies. The dead creature's controller answers. New deaths trigger them again. For Chain Reaction they have to pick a target if there is one. |
| Virus | It spreads as blocks are declared. A creature can have only one counter. When the last Virus is gone, all of the counters are too. |
| Landfall | The caster picks the lands first, then the target of each damage, one after the other. |
| Lucky Number | X is fixed as it is cast. Each player can pay {2} for each of their creatures once in the upkeep of its controller. The game asks for them one after the other. |
| Copy Chaos | It asks like Copy Enchantment, for any Chaotic permanent. It is an enchantment as well. |
| Antiredundancy Coil | The game goes through all permanents with the same name but one, and asks for each: 1 life, {1}, or sacrifice it. The Coil's controller answers first. |
| Weakstone | Creatures don't untap in the untap step. In their upkeep, each player goes through their tapped creatures and pays the power of each one that they want to untap. |
| Hot Potato | In the final step the opponent gets it with one counter more. In their upkeep they pay one mana for each counter, or take that much damage, and it is destroyed. A player who pays keeps it until their own final step. |
| Kaleidescope Beast | Five abilities, one for each color, each once a turn. SIMPLIFICATION: mana of that color from any land counts, not only from basic ones. |
| Undo | Both cards go back to the hands of their owners. If the spell can't be countered, Undo goes to the graveyard. |
| Animate Lands | Every land is a 1/2 creature of the colors that it makes, on both sides. A new land can't be tapped for mana in the turn in which it comes, like any creature. |
| Bricklayer | Two counters. The creature can't block or be blocked. When it attacks, its damage takes off counters instead of hurting anybody, one for each damage. |
| Dawn of the Dead | The creatures are black 2/2 Zombies without a mana cost for as long as they stay. They keep their names, abilities and other types. |
| Python | A creature that it blocks becomes its prey. The counters and the damage are as printed. SIMPLIFICATION: a prey remembers its Python, so two Pythons each have their own. |
| Multichannel | It works like Channel, but for any color. The first mana of the turn is free, and each one after that costs 2 life. |
| Simplicity | All creatures are colorless artifact creatures, 2/2, without abilities. Counters and boosts still count. |
| Stream of Consciousness | Every artifact is a creature as large as its cost. Artifacts that cost 0 die. |
| Thought Stone, Earth Stone, Pure Stone, Death Stone, Life Stone | Spells of the color cost {1} less, for both players. If nothing generic is left in the cost, they cost one mana of the color less. SIMPLIFICATION: nobody has to pick. |
| Ruin | In the upkeep, its controller goes through their creatures and may add or take off the counter. The creature can't attack or block, and each source does 1 damage less to it. |
| Unruly Summons | With two or more creatures, the caster picks both of them: the one to keep first, then the one for the opponent. |

**26 of the 29 hard cards:**

| Card | Proposed rule |
|---|---|
| Spectral Chaos | The players trade everything: life, hand, library, graveyard and permanents. Then the turn ends, and the next one belongs to whoever cast it. That comes to the same as switching seats. |
| High Treason | The creature attacks its own controller, who may block it with creatures that don't attack. If they don't, it damages them. |
| Battle Swap | Its caster picks one: take a blocker out of combat, let it block another attacker, or exchange who blocks two attackers. |
| Fusion | One creature takes the other one in: names, types, colors, abilities, counters and Auras, with both sizes added up. If it dies, both cards go to the graveyard. If Fusion leaves, they come apart. |
| Stunt Double | The creature is exiled with its Auras, and one from the caster's hand takes its place, also in combat. At end of turn that one is sacrificed and the first one comes back. If it is gone already, the first one goes to the graveyard. |
| Enqueue | The hands lie open, and each player puts theirs in order once. Lands and instants can be played at any time, other cards only from the top down. New cards go to the end. |
| Mirror | As a creature with Auras blocks or is blocked, its Auras move to the other creature, if they can enchant it. With several blockers the defender picks for each Aura. |
| Manipulation | The caster goes through the Auras on creatures and may move each to another creature of the same player. |
| Changeling, Mimic | They copy like Clone, and may copy again in each upkeep. Changeling keeps its own colors and also gets the abilities that Auras give the creature. Mimic stays a blue 2/4 creature. |
| Polymorph | The permanent becomes a copy of another one for good. An Aura needs a creature that it can go to, which the caster picks. |
| Pipe | The caster picks one target of the spell and a new one that is allowed. |
| Undiscovered Country, Mox Diamond | Half mana, counted for each color. Two halves of a color make one mana of it, two of different colors make {C}. A half that is left over burns for 1. |
| Discovered Country | Its controller taps it for any color. The opponent may untap it, and gets one mana of a color of their choice. |
| Elric's Oath | As printed: life goes to 0, that many cards are drawn, and damage costs permanents instead. It ends the duel when there are too few. |
| Graveyard Waltz | In the draw step, the player is asked whether to exile an instant or sorcery instead of drawing. They can cast it that turn, and then it is exiled. |
| Mind Twister | The creatures without Auras are shuffled and dealt, so each player has as many as before. They are tapped, and keep counters. |
| Instigator, Defensive Maneuvers | The caster picks the creatures one after the other. The rest is as printed. |
| El Timtor's Tiny Staff | Auras on creatures only give +1/+1. What they did when they came stays done, but Control Magic and its like give the creature back. |
| Moonstone | Abilities of artifacts cost {1} less. If one cost less than that already, its controller gets {1}. |
| Brainwash | The creature lies beside the caster's hand, and they can cast it for its cost, with their own mana. |
| Unnatural Selection | The top card is played at once for free: a land also if one was played already. If it needs a target that isn't there, it goes to the graveyard. For X the caster is asked how much to pay. |
| Efficiency | It is a creature, 5/7, since the card has a size. Damage beyond what kills a creature goes to the creature that did it, or to whoever cast the spell. |
| Semaphore | The two permanents are picked as it is cast. When both are tapped, they are destroyed. When one leaves, Semaphore is sacrificed. |

**3 cards wait for the card scripts: Negate, Numerical Hack and Some Enchanted Evening.** They change signs and numbers in
the texts of other cards. Today the numbers of an effect are part of its code, so these three would need a change to almost
every effect. With scripts the numbers are data. So the three are a good test of `docs/CARD_SCRIPT_LAYER_PROPOSAL.md`.

### Pictures

- Every picture names its own artist, for example "Art by A. Petruk" and "Art by fotokostic". RagingRiver designed the
  cards around them. The game names RagingRiver and Barry Reich, who designed the set, but not the artists (the owner's
  decision, 2026-12-28).
- The page allows downloads that keep to Wizards' Fan Content Policy. It does not say that others may pass the pictures
  on. This repository and the releases are public, so putting the pictures in either one passes them on to everyone.
- Until RagingRiver has agreed, and has said whether the artists' terms allow it, the pictures stay out of both. The game
  reads them from a folder on the player's own computer and cuts out the art, which sits in the same place on the cards
  looked at. Without them, a card shows its text without art.

## What changes in the game

1. The start of a campaign, of an Ascent and of a single duel asks for the card set instead of the rules.
2. The card set stays fixed for the campaign. The Rules window keeps ante and food.
3. Shops, rewards, chests, binders and random effects only deal in cards of the set.
4. Each set has its own enemy decks. The 35 of today are for Classic.
5. The AI learns to play each new card.
6. Old campaigns continue as Classic and keep every card they own. Those played by Modern or Contemporary rules keep
   Modern rules.

## Order

1. **Groundwork (done).** Items 1 to 3 and 6 above, in `src/data/cardSets.js`. Classic is exactly the original game. The
   question at the start appears once there is a second set. Single duels and the sandbox don't ask yet, because the new
   sets have no decks. They come with step 2.
2. **Spectral Chaos.** First the easy cards and the mechanics that several cards share (done: 418 cards, SYSTEMS Section
   8.5, hidden from players), then the rest by color, with enemy decks. The 29 hard ones last.
   The decks, starting decks, themes, prizes and pictures are proposed in `docs/SPECTRAL_CHAOS_WORLD_PLAN.md`.
3. **A test of card scripts** (`docs/CARD_SCRIPT_LAYER_PROPOSAL.md`), decided by the owner: after Spectral Chaos and
   before Premodern.
4. **Premodern**, starting with Tempest, then block by block.
