# godot/

The Godot 4.7.2 (C#, .NET 10) version of the game, for Windows and Steam Deck. The root `CLAUDE.md` still
applies. The plan, milestones and decisions are in `docs/GODOT_CONVERSION_PLAN.md`.
Setup on Windows and the next steps are in `docs/LOCAL_SETUP.md`.

## Boundaries

| Part | Rule |
|---|---|
| `src/engine/`, `src/data/` | The only rules. Never re-implement or correct a rule in C#. Protected files stay protected. |
| `src/session/` | JavaScript with no React and no browser APIs. Holds the duel, dispatches actions. Resolves no rules. |
| `godot/Core/` | C# with **no Godot reference**. Runs the engine and prepares its results. Tested with `dotnet test`. |
| `godot/Scripts/`, `godot/Scenes/` | Nodes only. Draw what Core says and send input back as DuelCore actions. |

- All script calls go through `ScriptHost`, which runs V8 on its own thread. Never block on its tasks from a node
  (`.Result`, `.Wait()`). Await them, because an AI turn can take half a second.
- A duel is repeatable from its seed. The host swaps `Math.random` for a seeded version. In C#, never use
  `Random` for anything that affects play.
- One duel is a loop: `DuelGame` returns a `DuelStep` (what happened, the new view, and what it is waiting
  for). `Director` animates what happened, then `Board.Sync` makes the table match the view exactly.
  `PlayerInput` offers only what `Waiting` lists. Effects and motion never feed back into the duel.
- Cards use the old border look. `CardStock` fetches and paints all of them ahead of time, so nothing waits for a picture and the game works offline.
  Raise `Look` in `FaceStore` when cards are painted in another way, or the saved ones stay. After adding cards, run `npm run godot:art`.
- A card that needs a target or has an ability must be listed in `src/session/cardSupport.js`. A deck with a card
  the duel can't handle is refused up front, never half-played.
- The player divides combat damage on `DamagePanel` (question `damage`, answer `divide`): attackers with several blockers or trample, blockers of several, and banding. It starts with the usual division, or with nothing among the player's own creatures.
- The journey (`src/session/overworld.js`) advances in fixed slices of time. `MapScene` asks for slices as the clock
  runs and draws between the last two. It never moves anyone by itself.
- Everything around walking is in `src/session/campaign.js`. It opens windows as data (title, lines, cards, choices)
  and `WindowPanel` draws any of them. New campaign screens need no new C#. Places are in `campaignPlaces.js`, and
  food, attacks and henchmen in `campaignThreats.js`.
- The Ascent (`src/session/ascent.js`, map in `ascentMap.js`) offers the host what the campaign does, plus `travel`. `AscentScene`
  draws the act as an island with paths, from the same `Land`, `Scenery` and `Figure`. Rules in `docs/SYSTEMS.md`, Section 35.
  Its numbers and ascension levels are in `ascentLevels.js`, the themes of its cards in `ascentThemes.js` (`--ascent --level=20` to try one).
- A duel's setup names its `field`, and `Battlefield` builds it (`--field=SWAMP`, `INN` or `CASTLE:U` to look at one).
- `Opponent` stands behind the opponent's cards as the same `Figure` as on the map. The setup's `foe` names them, or else their deck decides (`--foe=Mortis` to look at one).
  It only looks alive, and nothing in the duel waits for it. Somebody new needs a case in `Figure` and a name in `Opponent.Known`.
  Gestures (`Figure.Gestures.cs`) are for big moments only, from `Director.Big` on. Look at the hands: whoever holds something with both must move both arms as one.
- In a dungeon (`src/session/dungeon.js`) the view has `dungeon`, and everybody's position is in there. `MapScene`
  then shows a `Cave` in the place of the `Land`. Both walk with `src/session/walking.js`.
- A window in a town has `town` (name, land, who holds it), and its choices can have a `keeper`. `MapScene` then shows a `TownSquare`, and `WindowPanel.Town.cs` hangs the
  buttons on the buildings. A new service needs a keeper in `src/session/townFolk.js` and a plot in `TownSquare.Plots`. Without them it is a button at the bottom. No models of map enemies in towns, also not as guests or thieves (the owner's wish). Models: `Models/Towns/town_<land>_<building>`.
- The campaign must be able to save at any moment, so its state is data only. An open page is a name in `pages` and its
  arguments, and what a duel changes is a name in `outcomes` and its arguments. Raise `FORMAT` in `campaignSave.js`
  when old saves can no longer be read.
- Anything made for a node (mesh, material, texture, style box, gradient, curve) ends in `.Kept()`, and scenes and
  shaders load with `Held.Load`, or stay in a static field. Otherwise .NET frees them on its own thread, and the game
  crashes now and then (`Held.cs`).
- The map and a duel each have their own engine. `Main.Fight` carries the setup in and the result out.
- The game updates itself from GitHub Releases (`docs/GODOT_UPDATES.md`). Once new files are in place, nothing can be loaded from
  the pack, so an update only runs on a page the player can't leave. Publishing a release is the owner's decision.
- Everything must work with the gamepad alone (`Scripts/Pad/`, `docs/GODOT_GAMEPAD.md`). A button that can be reached with the
  D-pad needs `FocusMode.All`. Any other needs a gamepad button of its own, shown with `PadBadge.On`. In duels
  `PlayerInput.Pad.cs` moves between cards, and both ways of playing end in the same methods.
- Effects in duels are rare on purpose, or they lose their impact. `Director.Big` says from when on something gets the full show.
  A creature's arrival is one short effect for its family (`Effects.Creatures.cs`), and Humans have none.
  Serra Angel, Shivan Dragon and Force of Nature rise out of their card as models (`Effects.Summons.cs`, the owner's wish). The duel waits until they fade.
- Sounds follow the same rule (`Sounds.cs`): routine is barely heard, only big moments are loud, and nothing waits for a sound. `tools/sounds/make.py` makes the files.
  `TravelSounds.cs` says what the journey sounds like, from what differs between two views. A new kind of window is a page turning until it gets a sound there.
  Only public domain (CC0) recordings, each listed in the folder's `SOURCES.md`, or the export stops. Music lies beside the pack, so that updates don't download it again. `map_`, `town_`, `held_`, `dungeon_` and `castle_` pieces are found by their names.
- `generated/` is built from `src/` and git-ignored. Don't edit it.

## Commands

Run from the repo root after `npm install`. `GODOT` is the path to the Godot 4.7.2 **mono** binary.

```sh
npm run godot:test                          # C# tests, including the 35 parity games
npm run godot:bundle                        # rebuild generated/ by hand (the C# build does it when src/ changes)
npm run godot:export -- windows             # or deck, into godot/build/<target>/
npm run godot:release -- 0.4.1              # both builds, signed, into godot/build/release/. Publishes nothing
"$GODOT" --headless --path godot -- --engine-check    # full check inside Godot, exits 0 or 1
"$GODOT" --headless --path godot --fixed-fps 30 -- --autoplay=mouse --seed=2   # a whole duel by mouse, exits 0 or 1
"$GODOT" --headless --path godot --fixed-fps 30 -- --autoplay=pad --seed=2     # the same by gamepad
"$GODOT" --headless --path godot --fixed-fps 30 -- --tour --seed=7 --save=some/file.json   # menus and map by gamepad, starts a campaign in that file and breaks it in the end
"$GODOT" --headless --path godot --fixed-fps 30 -- --walk=check --seed=7       # walk to four places, fight on the way, exits 0 or 1
# the same with --save=some/file.json also leaves and continues, and goes through a dungeon if it hears of one
"$GODOT" --headless --path godot --fixed-fps 30 -- --ascent=check --seed=9 --save=some/file.json   # a whole Ascent by gamepad, only its first duel is really played
npx vitest run --tags-filter engine         # covers src/session/ too
```

`Scripts/Main.cs`, `DuelScene.cs` and `MapScene.cs` list the other arguments, such as `--from-turn=15` to start at a late moment.

A parity failure means this host ran the engine differently from Node. Fix the host, never `parity.json`.
