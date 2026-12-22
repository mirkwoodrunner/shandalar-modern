# Godot Conversion Plan

**Status:** draft, waiting on the decisions in section 7. Nothing is built yet.
**Date:** 2026-12-22. **Base:** `main` at `ad15e37`.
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

**Not tested:** the Windows build (it exports, but was not run), a Steam Deck, real rendering,
and the overworld code.

## 3. Risks and unknowns

1. **The browser version can't come along.** Godot 4 can't export C# projects to the web.
2. **iPhone is a poor fit.** Export needs a Mac with Xcode and Godot labels C# on iOS experimental.
   V8 also depends on a technique iOS blocks, so the AI would have to use slow Jint.
3. **The engine doesn't announce what happened.** It returns a new game state, not a list of
   events. Animation needs events such as "this creature hit that one for 3". Most can be worked
   out by comparing states, because cards keep the same `iid` across zones. Some can't, such as
   who dealt damage inside one combined step. Those may need a small `DuelCore.js` addition, which
   needs `ENGINE FILE EDIT APPROVED`.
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
   release. The GPL also means shipping the source. Get real legal advice before any store release.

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

**Done when** all 15 test games match Node in `dotnet test`, and both exported builds run one on
real hardware.

### G2. One great duel (go or no-go)
- One matchup, playable start to finish, with mouse.
- Animations for draw, play land, tap, cast, resolve, target, attack, block, damage, death and life
  change.
- Real card art. Only the prompts this matchup needs.

**Done when** you have played it and said yes or no. If the feel isn't clearly better than PixiJS,
stop here. The web game is untouched.

### G3. Full duel
- Every casting step and all the special-case prompts (about 20 today).
- Every AI deck. Ante, mulligan, game over. Gamepad if Steam Deck is a target.
- Decide on the engine event addition, using the gaps G2 found.

**Done when** every card that works on the web can be played, and a headless run finishes a game
with each AI deck.

### G4. Overworld
- Pull map, quest, shop, encounter and reward logic into `src/session/`.
- World map, movement, towns, castles, encounters.

**Done when** you can walk the map, enter a duel, and return with the right result.

### G5. Everything else
- Dungeons, deck and binder screens, title, difficulty, settings.

**Done when** a full campaign can be won in one sitting.

### G6. Campaign save
- The web game never had this. Closing the tab loses the run.
- Needs the slot and autosave choices left open in `docs/DECISIONS.md`.

**Done when** quitting and reopening continues the same campaign.

### G7. Cutover
- Parity playtest, then decide what happens to the web game.
- Update `CLAUDE.md`, `SYSTEMS.md`, `ENGINE_CONTRACT_SPEC.md` and `gdd.md`.

## 6. Out of scope

- Rewriting the rules in C#. It can happen later, piece by piece, if there is ever a reason.
- Missing cards, AI upgrades and Learn Mode. All can continue in the shared JavaScript.

## 7. Decisions needed

| # | Decision | Recommendation |
|---|---|---|
| 1 | Which platforms? | Windows and Steam Deck. **This one can change the whole plan.** If browser or iPhone play must stay, C# is the wrong choice and the design needs rework before G1. |
| 2 | What happens to the web game? | Keep it live, bug fixes only, until G7. |
| 3 | What should the animation feel like? | Name one or two games to aim for. G2 is judged against them. |

Decision 1 blocks G1. Decision 3 blocks G2.

## Sources

- [Godot docs, exporting for the web](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html)
- [Godot docs, exporting for iOS](https://docs.godotengine.org/en/4.7/tutorials/export/exporting_for_ios.html)
- [Golem Factory port notes](https://github.com/mirkwoodrunner/golem-factory/blob/main/docs/godot-spike.md)
