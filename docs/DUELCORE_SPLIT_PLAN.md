# Splitting DuelCore.js (proposal)

Status: stages 1 to 4 are done (2026-12-29). The owner approved them, moving code with a script for this work,
and a change to `layers.js`. Stage 5 is not approved.
Date: 2026-12-29. Measured on `claude/small-fixes-2026-12-28` at `a6f4d35`, which `origin/main` has since merged
(`bd71335`).

## 1. Goal

Make `src/engine/DuelCore.js` (16,709 lines) easier to read, review and change, by moving its code into
smaller files by job.

**No behavior changes.** The same seed and the same actions give the same state, before and after. Bug fixes,
renames and cleanup are separate work.

## 2. What the measurements show

A parse of the file's 477 top-level declarations found:

- **128 of them, 13,328 lines, form one dependency loop.** Each can reach each of the others. `hurt`, `zMove`
  (move a card), `advPhase`, the effect switch, the upkeep functions and the action handler are all in it.
- So moved files will import each other. No order of moves avoids that, because helpers such as `hurt` set off
  triggers, and triggers run effects, which call `hurt`.
- Loops between files work in JavaScript when the imported names are used only inside functions. They break when
  a file uses one while it is still loading, for example to build a table. `layers.js` and `DuelCore.js`
  already import each other.

The largest parts:

| Part | Lines, about |
|---|---|
| Effect switch (`effectOf`) | 3,750 |
| Action handler (`reduceAction`) | 2,500 |
| Upkeep (11 declarations) | 1,600 |
| Questions to the player and their answers (`QUESTIONS` and the tables like it) | 1,000 |
| Effect table (`MORE_EFFECTS`) | 800 |
| Triggered effects (`resolveTriggeredEffect`) | 650 |

Upkeep uses 60 other declarations, 21 of them in the loop, but the rest of the file calls into upkeep from only
five places. It is a fair first test, not an isolated one.

## 3. Target layout

```
src/engine/
  DuelCore.js        entry point: the action handler, duelReducer, and every export it has today
  core/
    cardTypes.js     isCre, isLand and the other type checks
    mana.js          costs and mana pools
    state.js         hurt, zMove, destroy, draw, log
    upkeep.js
    questions.js     QUESTIONS and the answer tables
    triggers.js
    phases.js        advancing the turn
    combat.js
    effects/         effect tables, grouped by kind
```

Rules:

1. Only `DuelCore.js`, the files in `core/` and `layers.js` import from `core/`. Everything else imports from
   `DuelCore.js`, which re-exports what moves. This is required, not a preference: some `core/` files crash if
   they load before `DuelCore.js`.
2. Files in `core/` import each other directly, not through `DuelCore.js`.
3. No file in `core/` uses a name from `DuelCore.js` while loading. A name from another `core/` file is fine.
4. A comment that names a source, such as a Card-Forge adaptation, moves with its code.

`core/phases.js` and `src/engine/phases.js` would share a name. Call the new one `turn.js` if that's confusing.

## 4. Proving that nothing changed

For every move:

1. Before the move, run `node scripts/godot-bundle.mjs` and keep a copy of `godot/generated/parity.json`. It
   holds a fingerprint of the final state of one seeded game against each of the parity decks.
2. After the move, run it again. The file must be identical.
3. Run `npm run test:targeted -- @engine`, then `npm run test:audit -- @engine`. An audit failure is a hard
   stop, logged in `docs/TEST_AUDIT_LOG.md`.
4. At the end of each stage, run `npm run godot:test`.

Limits of the comparison: it compares only final states, and only the computer's side plays cards. A choice
that a human player makes is covered by the Vitest tests or not at all. Before stage 2, check which upkeep
choices have a test, and add one for each kind that has none.

Never regenerate a snapshot to make a move pass.

## 5. Stages

One commit for each file moved. Each stage ends with the owner's review.

| Stage | Moves | How hard |
|---|---|---|
| 1 | Type checks, mana and other helpers that call nothing in the loop | Easy. Sets up `core/` and the re-exports |
| 2 | Upkeep | First test of loops between files. Stop and judge here |
| 3 | Questions and answer tables, then `MORE_EFFECTS` | Mostly tables, so watch rule 3 |
| 4 | Triggered effects, turn advancing, combat, and the state helpers | Central code, one at a time |
| 5 | The effect switch | Not a plain move, see below |

**Stage 5** is different. The cases of the switch share local variables, so each has to be rewritten as a table
entry like those in `MORE_EFFECTS`. That can introduce mistakes that a move can't. Do it in small groups by
kind, and decide after stage 4 whether it is worth doing.

The action handler stays in `DuelCore.js`. Splitting it can be proposed later.

**Stop rule:** if stage 2 needs changes to how upkeep works, not only to where it lives, stop and report why.

## 6. What else has to change

- `.claude/hooks/pre-edit-engine-guard.sh`: protect `src/engine/core/` as it protects `DuelCore.js`.
- `CLAUDE.md`: the boundary table, the protected file list, the key file map and the file-to-tag table must
  cover `core/`.
- `docs/ENGINE_CONTRACT_SPEC.md`: `DuelCore.js` and `core/` together are the only code that changes the game
  state.
- `THIRD_PARTY_NOTICES.md`: it names `DuelCore.js` throughout. Add one note that the code may now be in
  `core/`, and correct entries as their code moves.
- `tools/generate-learn-pool.mjs` reads the source of `DuelCore.js` to find effect names, so it will stop
  working from stage 3 on. It belongs to Learn Mode, which won't be kept, so this plan doesn't fix it.

The Godot bundle follows imports, so it needs no change.

## Results of stages 1 and 2

- `DuelCore.js` went from 16,709 to 14,751 lines. `core/cardTypes.js` has 99, `core/mana.js` 209 and
  `core/upkeep.js` 1,707.
- The parity games end identically after every move. The `@engine` tests, one audit and `npm run godot:test` pass.
- Upkeep also took 12 helpers that only it used. Nothing in how upkeep works had to change.
- `DuelCore.js` now exports about 40 more names, which `upkeep.js` takes from it. That list should shrink as
  stage 4 moves the state helpers.
- Before the move, tests answered 34 of the 36 upkeep choices. The other two have tests now.

## Results of stage 3

- `core/questions.js` has 1,073 lines and `core/effects.js` 998. `DuelCore.js` is down to 12,750.
- The effect table builds some entries with four small factories, which moved with it. `isWall` moved to
  `core/cardTypes.js`.
- `effects.js` is one file, not the `effects/` folder of section 3. Grouping the entries by kind means rewriting
  the table, not moving it.
- `cardTypes.js`, `mana.js`, `questions.js` and `effects.js` crash if they load first, the first two since stage 1.
  Nothing does that today. In stage 4, moving `landColors` and `makesNoMana` would let `layers.js` stop importing
  from `DuelCore.js`, which may remove the problem for the type checks. That needs approval for `layers.js`.
- A scan for undeclared names found one that predates the split: `pArr` in `DuelCore.js` is used outside the
  block that declares it. It isn't fixed.

## Results of stage 4

- New: `core/state.js` (1,889 lines), `core/triggers.js` (1,398), `core/combat.js` (442), `core/turn.js` (1,072)
  and `core/lands.js` (47). `DuelCore.js` has 8,000 lines, mostly the effect switch and the action handler.
- `layers.js` imports from `core/` and no longer from `DuelCore.js`. Now only `questions.js`, `triggers.js` and
  `turn.js` crash if they load first. The list in the results of stage 3 is out of date.
- One thing couldn't just move. `TRIGGER_RUNS` took in `SECOND_RUNS` while loading, from a file that imports
  it back. `DuelCore.js` now joins the two tables, after every file in `core/` has loaded.
- The `pArr` bug from stage 3 is fixed, with a test: a permanent with custom code that resolved without reaching
  the battlefield crashed the duel.
- To check a move: run `@babel/traverse` over the files for undeclared names, and load each engine module first
  in its own process. Tests and the parity games alone miss both kinds of mistake.

## 7. Decisions for the owner

1. **Go ahead?** Recommended: approve stages 1 and 2 only, then decide.
2. **How to move code.** `CLAUDE.md` forbids writing to a protected file in a way the guard hook can't see, such
   as a shell command. Moving thousands of lines by hand edits is slow and error-prone. Recommended: allow a
   script to move named declarations for this work only, with the diff checked afterwards to show that lines
   moved and only imports and exports changed.
3. **Timing.** Nothing else may be editing `DuelCore.js` during a stage, or the merge will be painful.
4. **Order with card scripts.** Recommended: do stages 1 to 4 before the pilot in
   `CARD_SCRIPT_LAYER_PROPOSAL.md`, so new card files have clear functions to call.

## 8. What this does not do

It doesn't untangle the code. The loop stays, and so do the special cases for single cards. The files get
smaller and easier to search, and a change to one job becomes easier to review.
