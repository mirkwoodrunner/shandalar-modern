# Godot Conversion Plan

**Status:** approved 2026-12-22. G1 and G2 are built. The owner played G2 and said go (2026-12-23). G3 is in progress. G4 is built.
**Date:** 2026-12-22. **Base:** `main` at `ad15e37`.
**Targets:** Windows and Steam Deck.
**Goal:** much better duel animation and feel than the web build can give.

## 1. Recommendation

Keep the JavaScript rules engine and run it inside Godot. Rebuild only what the player sees.
Use Godot 4.7.2 with C#, the same setup as Golem Factory.

Build one animated duel first (G2). Play it. Then decide whether to convert the rest.

## 2. What was tested

A throwaway spike bundled the real `DuelCore.js`, `AI.js` and `cards.js` into one 800 KB file and
ran it from C#. No engine file was changed.

| Question | Result |
|---|---|
| Does it play the same? | Yes. 15 seeded games, covering all 15 AI decks, ended in the same full game state (matching checksums) in Node, V8 and Jint. 13 finished. 2 hit the 400-step cap and still matched. |
| Does it work inside Godot? | Yes, in the headless editor build and in an exported Linux build. One game was checked there and it matched. |
| Is it fast enough? | With V8, yes. A 297-step game took about 0.1 s in Godot. |
| How big is a build? | About 230 MB before any new art. V8 is about 70 MB of the Linux build. |

There are two ways to host JavaScript in C#.

| | V8 (ClearScript 7.5.1.1) | Jint 4.18.2 |
|---|---|---|
| Normal move, average | about 0.1 ms | about 0.3 ms |
| Longest AI think, fixed search size | 0.4 s | 6.9 s |
| Needs a native library per platform | Yes | No |

**Use V8.** Jint is the fallback for a platform V8 can't run on.

**Not tested in the spike:** the Windows build (it exports, but was not run), a Steam Deck, real
rendering, and the overworld code.

## 3. Risks and unknowns

1. **The browser version can't come along.** Godot 4 can't export C# projects to the web.
2. **iPhone is a poor fit.** Export needs a Mac with Xcode and Godot labels C# on iOS experimental.
   V8 also depends on a technique iOS blocks, so the AI would have to use slow Jint.
3. **The engine doesn't announce what happened.** It returns a new game state, not a list of
   events. Animation needs events such as "this creature hit that one for 3". Most can be worked
   out by comparing states, because cards keep the same `iid` across zones. Some can't, such as
   who dealt damage inside one combined step. Those may need a small `DuelCore.js` addition, which
   needs the owner's approval.
4. **Real game logic lives in React hooks.** `useDuelController.ts` (1,807 lines) and
   `useOverworldController.js` (1,784 lines) hold AI timing, priority, casting steps, quests, shops
   and rewards. This has to be pulled out, and it is where new bugs are most likely.
5. **Browser tests don't carry over.** The Vitest suite keeps protecting the rules. The Playwright
   specs need Godot replacements.
6. **AI thinking can freeze the picture.** It can take close to a second, so it must run on a
   background thread.
7. **Two versions for a while.** Card and rules work reaches both builds through the shared engine.
   UI work does not. Freeze web UI work except for bugs.
8. **It can't be sold.** Card names and art belong to Wizards of the Coast. Plan on a free fan
   release. The GPL also means shipping the source, and V8 and ClearScript need their own license
   notices in the download. Get real legal advice before any store release.

Godot also won't make the animation good by itself. That comes from design and tuning, which is why
G2 is a gate.

## 4. Design

```
src/engine, src/data      unchanged rules, AI and cards (JavaScript)
src/session/   (new)      duel and overworld flow, no React, tested with Vitest
        |  esbuild makes one bundle
godot/Core/    (new)      C#, no Godot types: V8 host, state diff, animation queue
godot/Scripts/ (new)      Godot nodes: board, cards, map, menus
```

- **Same repo, in a `godot/` folder.** Both builds then share one engine and one set of card data.
- **`DuelCore.js` stays the only thing that changes game state.** Godot sends the same actions the
  web UI sends today. The boundary in `ENGINE_CONTRACT_SPEC.md` holds.
- **AI moves go in one at a time.** The web build applies them as one batch. `AI_ACTS` is already
  just a loop, so the results are the same and each move gets its own animation.
- **Animations queue up.** The rules finish at once and the picture catches up. The player can
  speed up or skip.
- **Randomness is seeded at the host.** The spike replaced `Math.random` with a seeded version from
  outside. That makes Godot games repeatable without editing protected files.
- **The web hooks stay as they are.** The new session code is written beside them, so the live web
  game isn't put at risk.

### What carries over

| Area | Lines | Plan |
|---|---|---|
| Rules, AI, map generation (`src/engine`) | 15,300 | Reuse as is |
| Card and deck data (`src/data`) | 7,200 | Reuse as is |
| Game flow (`src/hooks`) | 4,000 | Extract to `src/session/`, still JavaScript |
| Screens (`src/ui`) | 16,500 | Rebuild in Godot |
| Learn Mode (`src/learn`) | 3,800 | Leave on the web |
| Sprites and tiles | under 1 MB | Reuse, check `CREDITS.md` |

## 5. Milestones

Each one is its own branch and PR.

### G1. Foundation
- `godot/` project, bundle script, V8 host, seeded randomness, background AI thread.
- Exported Windows and Steam Deck builds.

**Done when** all 15 test games match Node in `dotnet test`, and both exported builds pass the
engine check on real hardware.

**As built (2026-12-22):**
- 15 of 15 games match in `dotnet test`, in Godot, and in the exported Linux build.
- While the AI thinks, no frame out of about 1,500 was slow, apart from one of about 0.1 s at startup.
  That was measured headless, so real graphics hardware still has to confirm it.
- The AI's search is a fixed count, not a time limit, so a seeded duel is the same on every machine.
- **Open:** run the exported builds on a Windows PC and on the Steam Deck.

### G2. One great duel (go or no-go)
- One matchup, playable start to finish, with mouse.
- Animations for draw, play land, tap, cast, resolve, target, attack, block, damage, death and life
  change.
- Real card art. Only the prompts this matchup needs.
- Judged against Magic Arena, using the targets in section 5a.

**Done when** you have played it and said yes or no. If the feel isn't clearly better than PixiJS,
stop here. The web game is untouched.

**Decision (owner, 2026-12-23): go.** It is close enough to convert the rest. The owner still wants some
adjustments to the duel, not yet listed.

**As built (2026-12-22):**
- You play Red Burn against White Weenie on a 3D table. Every moment in section 5a is animated.
- `src/session/duelFlow.js` runs the turn and stops when the player has something to decide.
  `duelView.js` works out what happened by comparing the state before and after each engine action.
  `duelLog.js` puts that into words for the duel log, never with more than the player may see.
  DuelCore needed no change, so G3's engine event addition may not be needed either.
- Cards use the old border look (owner, 2026-12-22), painted by `CardFaces.cs` and
  `old_frame.gdshader`. No scan is used, and each
  card names its artist. Art comes from Scryfall on first run and stays on the
  player's computer. Without a connection, cards show a plain painted picture.
- There was no sound yet. Duels have it since 2026-12-28, see G5.
- **The opponent blocks here and never does in the web game.** `AI.js` can plan blocks, but
  `useDuelController.ts` never asks it to. The Godot duel does ask, so it is harder. The web game stays
  as it is (decision 5).

### 5a. Animation targets (Magic Arena)

Arena's principal designer said the hard part was speed. Effects should tell the player what happened,
then get out of the way, and he pointed to effects that finish in about 300 ms
([PCGamesN](https://www.pcgamesn.com/magic-the-gathering-arena/mtg-arena-snappiness-flow)). The times
below are starting points to tune by playing, not measurements of Arena.

| Moment | What it should look like | Start at |
|---|---|---|
| Hand | Cards fan out. The one under the pointer rises and grows. Drag to play. | instant |
| Play a card | It flies to the table, tilts as it moves, and lands with weight and dust | 350 ms |
| Cast | It hangs large at the side while it waits to resolve | 250 ms in |
| Target | A glowing curved arrow that stays until the spell resolves | while choosing |
| Attack and block | Attackers step forward. Blockers slide in to face them. | 200 ms |
| Damage | A lunge, a hit flash, a number, and a small shake for big hits | 300 ms |
| Death | The card burns away to the graveyard | 400 ms |
| Big moments | A few chosen cards get a longer entrance | up to 1.5 s |

The style is the target. No Arena art, sound or effects get copied.

### G3. Full duel
- Every casting step and all the special-case prompts (about 20 today).
- Every AI deck. Ante, mulligan, game over. Gamepad if Steam Deck is a target.
- Decide on the engine event addition, using the gaps G2 found.

**Done when** every card that works on the web can be played, and a headless run finishes a game
with each AI deck.

**Built so far (2026-12-23):**
- All 15 AI decks can be played by either side, picked on a deck screen. That covers the 117 cards in
  those decks. `src/session/cardSupport.js` lists which cards need a target and which abilities work.
- The questions those decks ask: pay for a conditional counterspell, pick a card from the library, pick a
  color, damage order, and upkeep costs. The view reports them all as one `choice`, shown as a list of
  cards or buttons.
- Lands are tapped automatically (`mana.js`), and the player can also tap them by hand at any time, and take
  that back with Untap. With "Tapping for mana: By hand" in the settings, nothing is tapped for a spell or ability.
  Mana sources with a price, such as Black Lotus, are always tapped by the player. Unspent mana is shown, because it burns.
- Bands: after attackers are declared, the duel asks for one band at a time (`band` in `duelFlow.js`).
- Auras lie under the right side of what they enchant (`attachedTo` in the view, `LayAuras` in `Board.cs`).
- All 744 cards (the last 7 came with ante), with everything they ask for (`cardSupport.test.js` plays each one). `cardSupport.js` says what
  each effect may be aimed at and when it is worth a stop.
- No engine event addition was needed. `duelView.js` also finds countered spells and stolen permanents.

**Built 2026-12-24:** gamepad (`docs/GODOT_GAMEPAD.md`) and ante (`docs/SYSTEMS.md` Section 34.9).

**Rules code fixed (owner approved, 2026-12-23):** Fireball, Orcish Artillery, Animate Dead, Power Sink,
Mana Vault, and the AI's Birds of Paradise. See `docs/MECHANICS_INDEX.md`, "Rules Fixes for Six Cards".

Black Lotus and Fellwar Stone now give the AI real mana too, once they are in play. See "AI Mana from Black
Lotus and Fellwar Stone" in the same file.

The AI also casts artifacts and enchantments now, and uses the ones with abilities. See "AI Casts Artifacts
and Enchantments" in the same file.

**Gaps in the card data** (protected file, waiting for the owner):
- None known.

**Gap in the duel flow:** the player can't tap Mana Vault or Basalt Monolith during their upkeep, so those can't
help pay {9} for Colossus of Sardia.

### G4. Overworld
- Pull map, quest, shop, encounter and reward logic into `src/session/`.
- World map, movement, towns, castles, encounters.
- Reference is the 1997 MicroProse overworld with modern graphics. A large map you roam freely, with
  enemies moving on it, and towns, castles and dungeons to find.
- **Travel runs in real time** (decision 4), as
  [in the original](https://en.wikipedia.org/wiki/Magic:_The_Gathering_(1997_video_game)). You move freely
  instead of tile by tile. This is a rules change, not just new art.

**How the step rules turn into time.** One of today's steps becomes half a second. The clock also runs while you
stand still. It stops in towns, windows, dungeons and duels. The numbers are first values, to be tuned by playing.

| Rule | Web game today | Real time |
|---|---|---|
| Walking | One tile per key press, as fast as the key repeats | 0.25 seconds per plains tile |
| Terrain | Shows a cost of 1 to 3 but never charges it | Forest, mountain and island take twice as long as plains, swamp three times |
| Boots, Dwarven Pick, Amulet of Swampwalk | Only change the cost shown | Make you faster, as their text says |
| Enemies | Already on a clock, one tile per 0.6 seconds | The same speed, moving smoothly |
| Safe start after a duel | Enemies wait for 3 steps | Enemies wait 1.5 seconds |
| Food | 8 gold every 15 steps | 8 gold every 7.5 seconds |
| A mage attacks a town | Rolls every 6 to 12 steps, 10 steps to respond | Rolls every 45 to 90 seconds, 15 seconds to respond |
| Nomad's Map | Every 20 steps | Every 10 seconds |
| Finding a World Magic | 3% per step | 3% on entering a new tile, so waiting around finds nothing |
| Henchmen | After 80 steps, 4% per step | After 40 seconds, 4% every half second |

**Changed while building step 3:** food is only charged while walking. Attacks at the converted pace (every 3 to 6
seconds) lost the campaign in 22 seconds, so they come far less often. Both still need tuning by playing.

**How it is built**
- New rules in `src/session/`, advanced in small fixed time slices with the seeded random numbers. The same seed
  and input always give the same result. Godot draws smoothly between slices.
- The web game keeps its steps. `useOverworldController.js` is not touched.
- The rules are in `docs/SYSTEMS.md`, Section 34 (owner approved, 2026-12-23).

**Order**
1. **Walk the map.** Built 2026-12-23. Free movement, terrain speed, fog, roaming enemies. Check here that travel feels right.
2. **Meeting an enemy, the duel, and coming back with the right result.** Built 2026-12-23.
3. **Towns, shops, quests, food, town attacks, World Magics, castles.** Built 2026-12-23. Also deck editing, ruins,
   Arzakon, and winning or losing. Dungeons came with G5.

**Done when** you can walk the map, enter a duel, and return with the right result.

### G5. Everything else (after G6)
- **Walkable dungeons.** Built 2026-12-23. Rules in `docs/SYSTEMS.md` Section 34.8.
- **Updates from the start screen.** Built 2026-12-24. See `docs/GODOT_UPDATES.md`.
- **Title screen and settings.** Built 2026-12-24. The settings began with full screen and duel speed.
- **Sound**, in three steps (owner, 2026-12-28). Only public domain recordings, and what no pack has is computed.
  1. Duels, battle music, and a volume each for sound and music. Built 2026-12-28.
  2. Map, towns, dungeons, the Ascent and the menus: footsteps, doors, coins, buttons and quiet surroundings. Built 2026-12-28.
  3. Music for the map, towns, dungeons and castles, and credits that scroll. Built 2026-12-28.
- Deck editing and difficulty came with G4.

**Done when** a full campaign can be won in one sitting.

### G6. Campaign save (built 2026-12-23, moved before G5 by the owner)
- The web game never had this. Closing the tab loses the run.
- Saves are written automatically, 5 places for campaigns. Rules in `docs/SYSTEMS.md` Section 34.7, code in `src/session/campaignSave.js`.
- A duel starts again from its beginning when the game is closed during it.

**Done when** quitting and reopening continues the same campaign.

### G7. Cutover
- **Compared with the web game, 2026-12-24.** The 15 recorded duels end in the same state in Godot as in Node. The campaign
  and the screens were compared by reading both, not by playing the web game. Every place, quest, relic and World Magic is
  there. The table lists what the web game has and Godot doesn't. Rules that differ on purpose are in `docs/SYSTEMS.md`, Section 34.
- Play a whole campaign in Godot, then decide what happens to the web game.
- Update `CLAUDE.md`, `SYSTEMS.md`, `ENGINE_CONTRACT_SPEC.md` and `gdd.md`.

| Only in the web game | In Godot |
|---|---|
| Learn Mode | Stays on the web (owner, 2026-12-24) |
| Phone layout | None. The Godot game runs on Windows and Steam Deck only (Section 7), and its script engine is only built for those |

Only in Godot: a battlefield for each kind of land, and the Ascent (`docs/SYSTEMS.md`, Section 35).

## 6. Out of scope

- Rewriting the rules in C#. It can happen later, piece by piece, if there is ever a reason.
- Missing cards, AI upgrades and Learn Mode. All can continue in the shared JavaScript.

## 7. Decisions

| # | Decision | Answer |
|---|---|---|
| 1 | Which platforms? | **Windows and Steam Deck** (owner, 2026-12-22). No browser or phone version. |
| 2 | What should duels feel like? | **Magic Arena** (owner, 2026-12-22). See section 5a. |
| 3 | What should the overworld be like? | **The original Shandalar with updated graphics** (owner, 2026-12-22). |
| 4 | Real-time travel, or today's steps with smooth movement? | **Real time** (owner, 2026-12-23). See G4. |
| 5 | What happens to the web game? | **Godot is the focus** (owner, 2026-12-23). The web game stays up as it is. Issues that only affect it are left alone. |
| 6 | Which card frame? | **The old border, as used from 1993 to 2003** (owner, 2026-12-22). |

## Sources

- [Godot docs, exporting for the web](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html)
- [Godot docs, exporting for iOS](https://docs.godotengine.org/en/4.7/tutorials/export/exporting_for_ios.html)
- [Golem Factory port notes](https://github.com/mirkwoodrunner/golem-factory/blob/main/docs/godot-spike.md)
