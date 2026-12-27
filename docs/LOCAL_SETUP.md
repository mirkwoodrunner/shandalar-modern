# Moving to a local computer

**Written:** 2026-12-23. For the Godot version on Windows. The web version only needs `README.md`.

The steps were tried from a fresh copy on Linux, where they work. Nobody has run them on Windows yet.

## 1. Install

| What | Version | Note |
|---|---|---|
| Git for Windows | any recent | Includes Git Bash, which the project hooks need |
| Node | 22 | |
| .NET SDK | 10 | |
| Godot | 4.7.2, the **.NET** build | The standard build can't run this project |
| Python | 3 | Only for the project hooks. See section 3 |
| Claude Code | latest | |

## 2. Set up

In PowerShell:

```powershell
git clone -c core.autocrlf=input https://github.com/mirkwoodrunner/shandalar-modern.git
cd shandalar-modern
npm install
setx GODOT "C:\path\to\Godot_v4.7.2-stable_mono_win64_console.exe"
```

Open a new PowerShell window, so it knows `GODOT`, and go back to the folder. Then build and check:

```powershell
npm run godot:test                                     # builds everything, 89 tests should pass
& $env:GODOT --headless --path godot --import          # once per copy
& $env:GODOT --headless --path godot -- --engine-check
$LASTEXITCODE                                          # 0 means it passed
```

"RID allocations were leaked at exit" messages after a check are harmless.

**Play it** with `& $env:GODOT --path godot`, or open `godot/project.godot` in Godot and press F5.

The first time it runs, the game downloads the art of all 748 cards that have any from Scryfall (70 MB, half a minute on a fast
connection) and paints every card (160 MB, about a minute). Both happen in the background and stay in
`%APPDATA%\Godot\app_userdata\Shandalar Modern`, in `art` and `faces`. After that it needs no connection.
`--art=<folder>` uses another place, to try a first start. After adding cards, run `npm run godot:art`.

**Make a build to share.** First install the export templates in Godot, under Editor, Manage Export Templates. Then:

```powershell
npm run godot:export -- windows
npm run godot:export -- deck
```

Builds land in `godot/build/`. To give players a new version, see `docs/GODOT_UPDATES.md`. All other commands are in `godot/CLAUDE.md`.

## 3. Windows traps

- **The hook that guards the protected files can fail without a word.** It does nothing if its script has Windows
  line endings, or without a real Python.
  - `.gitattributes` keeps the line endings right.
  - In Git Bash, `python3 --version` or `python --version` must print a version. The Store shortcut doesn't count.
  - To test it, ask Claude for a small edit to `src/engine/DuelCore.js`. Claude Code should ask you first.
- **`npm run test:targeted` and `npm run test:audit` probably won't work.** They call Linux tools, and the browser
  half expects a browser at a cloud path. Use `npx vitest run --tags-filter engine` for the rules, and the same with
  `overworld`, `premodern` or `learn`.

## 4. Carry on with Claude

- `claude --teleport` lists your cloud sessions and brings one over. Run it from this folder, signed in to the same
  account, with nothing uncommitted. The session's branch has to exist on GitHub, so don't delete
  `claude/charming-rubin-9loees` first. Claude continues from its summary of the older messages.
- Or start fresh with `claude`. `CLAUDE.md`, `godot/CLAUDE.md` and this file hold what it needs.
- After that, start new work on a new branch from `main`.

## 5. Next steps

**Check on real machines first.** Neither has been done, and G1 in the plan still waits for it.
1. Run the Windows build. Play one duel and walk the map.
2. Run the Steam Deck build on the Deck. The whole game can be played with the gamepad. The buttons are in `docs/GODOT_GAMEPAD.md`.

**Then play, and note what feels wrong.** These numbers are first guesses:

| What | Where |
|---|---|
| Walking speed, terrain, enemy speed | `src/session/overworld.js` |
| Food, town attacks, truce, henchmen | top of `src/session/campaignThreats.js` |
| Prices, quests, rewards | `src/session/campaignPlaces.js` |
| Life totals and starting decks | `src/data/difficulties.js`, shared with the web game |
| Duel animation speed | `godot/Scripts/Duel/Director.cs` and `Effects.cs` |

**Then build**, in the suggested order:
1. **Power Struggle.** The one dungeon rule that does nothing yet (`docs/SYSTEMS.md`, Section 9.5). It needs edits to
   `DuelCore.js`, which the owner has to approve.
2. **Duel adjustments.** Bugs found by playing are fixed. Any other wishes for how it looks and feels are still open.
3. **The rest of G3.** 737 of 744 cards can appear. The other 7 are for ante. Ante is missing.
4. **Sound.** There is none yet.

The campaign is saved in `%APPDATA%\Godot\app_userdata\Shandalar Modern\campaign.json`.

Details are in `docs/GODOT_CONVERSION_PLAN.md`.

**Known and left alone**
- The web game still makes about 1 land in 6 with only four castles, which can't be won (`MapGenerator.js`).
- Its castle window for Delenia still shows the old text about non-white spells.
- About 200 browser tests of the web game failed before this work. See `docs/TEST_AUDIT_LOG.md`.
