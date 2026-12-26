# CLAUDE.md — Agent Operating Rules for Shandalar Modern

This file is read automatically by Claude Code at session start.
All rules here are mandatory. Do not deviate without explicit instruction from the project owner.

---

## Project Overview

Shandalar Modern is a browser-based reimplementation of the 1996 MicroProse Magic: The Gathering
roguelike. Stack: React + TypeScript + Vite. Hosted on GitHub Codespaces.

The game loop mirrors the original: overworld exploration → ante-based duels → dungeon crawling.
Card effects use an event/listener system — not hard-coded if/else chains.

---

## Source of Truth Hierarchy

In order of authority:

1. `docs/SYSTEMS.md` — mechanical specifications for this codebase (authoritative).
   Defines which rules are implemented, simplified, or deliberately omitted.
   Do not implement behavior not defined in `docs/SYSTEMS.md`.

2. Codebase implementation

3. `docs/CURRENT_SPRINT.md` — active work scope

4. `docs/gdd.md` — design intent (non-binding)

5. `docs/DECISIONS.md` — closed architectural decisions (non-binding on new work)

If any conflict exists between these sources, `docs/SYSTEMS.md` wins.

## Magic: The Gathering Rules Reference

The file `docs/MagicCompRules*.pdf` contains the official Magic: The Gathering
Comprehensive Rules. The filename begins with "MagicCompRules" followed by a date
stamp; the exact name may change as new versions are released. Always locate it by
glob pattern, not hardcoded name.

This PDF is the reference for understanding how MTG rules work. When a rules question
arises during implementation, consult the relevant section before deciding on an
approach. It is not an authority on what this codebase implements — that is
`docs/SYSTEMS.md`. SYSTEMS.md simplifications and omissions are intentional.

For rules verification during planning, see `docs/LVL5_MTG_JUDGE.md`.

---

## Engine Architecture — Mandatory Boundaries

| System | Can Mutate GameState | Can Create Actions | Can Resolve Rules |
|---|---|---|---|
| `DuelCore.js` | YES | YES | YES |
| `AI.js` | NO | YES (read-only) | NO |
| `useDuel.js` | NO | YES (player only) | NO |
| `useDuelController.ts` | NO | NO | NO |
| UI components | NO | YES (via input) | NO |
| `src/learn/` (Learn Mode) | NO (dispatches through `duelReducer` only) | YES (player steps only) | NO |

### Hard Rules

- `DuelCore.js` is the **sole authority** for all GameState mutation.
- `AI.js` is **strictly read-only** — it produces `GameAction` objects only. It never mutates state.
- UI components are **presentation-only** — no game logic.
- `useDuel.js` dispatches `GameAction` objects to DuelCore only — no rule resolution.

`useDuelController.ts` is the shared orchestration hook for both duel screens. It owns the AI loop,
priority window effects, mulligan state, game-over timer, and battlefield click routing for combat
phases. `handleBfClick(card)` is the canonical entry point for COMBAT_BLOCKERS and COMBAT_ATTACKERS
interactions. Any change to AI behaviour, priority handling, or combat click behaviour must be made
here and only here. Do not add AI, priority, or combat click logic directly to
`DuelScreen.tsx` or `DuelScreenMobile.tsx`.

`useOverworldController.js` is the shared orchestration hook for both overworld
layouts. It owns all overworld state, movement logic, encounter dispatching,
duel bridging, dungeon progression, and viewport computation. Any change to
overworld game behaviour must be made here and only here. Do not add game
logic, state declarations, or `useCallback` handlers directly to
`OverworldGameDesktop.jsx` or `OverworldGameMobile.jsx`. These files are
presentation-only and receive the controller result object as a `ctrl` prop.

### Stack Resolution (Universal)
As of Sprint 7, all non-land spells use the stack. CAST_SPELL pushes every spell
to s.stack and opens a priority window. RESOLVE_STACK handles ETB for permanents.
The priority loop: cast -> window opens -> both players pass -> RESOLVE_STACK ->
window reopens if more items remain -> repeat until stack empty -> ADVANCE_PHASE.

### Protected Files (Off-Limits Without Explicit Instruction)

Do not modify these files unless the prompt explicitly names them:

- `src/engine/DuelCore.js`
- `src/engine/layers.js`
- `src/engine/AI.js`
- `src/data/cards.js`
- `src/hooks/useDuel.js`
- `src/hooks/useDuelController.ts`
- `src/hooks/useOverworldController.js`
- `src/engine/cardHandlers.js`
- `src/engine/phases.js`
- State reducers

If you identify a bug in one of these files while working on something else, log the observation
in a comment — do not fix it.

---

## Operational Rules

### Base Freshness
Before branching or editing, run `git fetch origin` and report `git log --oneline -3 origin/main`
as the first line of the prompt's output. A prompt whose pre-flight anchors fail must state
whether the base included the expected commits before concluding that upstream work is missing.
A stale base and a genuinely unmerged branch produce identical symptoms and require opposite fixes.

### No Unsolicited Work
Only modify files or implement features explicitly requested by the prompt.
Do not refactor for cleanliness, rename variables, or restructure modules unless that work is
the explicit goal of the prompt.

### Non-Breaking by Default
All changes must include graceful fallbacks. Do not break existing functionality.
If a change is breaking by nature, flag it explicitly before proceeding.

### Determinism Required
All game logic must be fully deterministic given `GameState` + `rngSeed`.
Never use `Math.random()` in gameplay logic. All randomness routes through the seeded RNG.

### Encoding Hygiene
Do not introduce smart quotes (`""`), em-dashes (`—`), or any non-ASCII characters
into `.js` or `.jsx` files.

### Background Process Hygiene
Before committing or ending a session, check for stray background processes left
over from test runs or polling loops: `ps -ef | grep -E "node|vite|playwright|chrome"`
(excluding the harness's own process). Kill anything left over that isn't doing
active work.

Do not write `while pgrep -f "<pattern>"; do sleep N; done`-style polling loops to
wait on another background command. The harness runs each backgrounded command
inside a wrapper shell whose own command line contains the full command text, so
a `pgrep -f` pattern matching the target process (e.g. `run-targeted.js`,
`workerProcessEntry`) also matches the polling loop's own wrapper -- the loop
never sees its target exit and spins forever, even after the real process is
long gone. Instead:
- Prefer waiting on the background task's own completion notification (the
  harness delivers one automatically) over polling for it yourself.
- If a wait is unavoidable, capture the target's PID at spawn time (`cmd & pid=$!`)
  and poll `kill -0 "$pid"`, never a `pgrep -f` command-line substring.

## CLAUDE.md Scope Policy

CLAUDE.md contains only agent operating rules and session-start constraints.
It is not a feature spec, implementation log, or decision archive.

**What belongs here:**
- Mandatory constraints on agent behavior (boundaries, anti-patterns, encoding rules)
- File scope and protection rules
- Hook behavior and override protocols
- Testing infrastructure and escape hatches
- Cross-references to authoritative docs

**What does not belong here:**
- Mechanical specs for individual cards or systems -> `docs/SYSTEMS.md`
- Closed architectural decisions -> `docs/DECISIONS.md`
- Completed feature summaries or batch notes -> `docs/CURRENT_SPRINT.md`
- Bug fix records -> `docs/MECHANICS_INDEX.md`

**Trim rule:** When a feature merges, any CLAUDE.md entry for it is replaced with a
one-line cross-reference to the doc where the spec now lives. The prompt that closes
a feature is responsible for this migration -- not a future cleanup pass.

### Claude Code Hooks

Five hooks enforce project rules automatically. They live in `.claude/hooks/` and are
registered in `.claude/settings.json`. All hooks are shell scripts; make them executable
with `chmod +x .claude/hooks/*.sh`.

| Hook | Type | Fires on | Behaviour |
|---|---|---|---|
| `pre-edit-engine-guard.sh` | PreToolUse, PostToolUse, UserPromptSubmit | Edit/Write/Create | Makes Claude Code ask the project owner before the first write to a protected engine/data file. |
| `pre-edit-screen-controller-redirect.sh` | PreToolUse | Edit/Write/Create | Warns when controller-scope logic (AI loop, priority window, phase dispatch) is detected in `DuelScreen.tsx` or `DuelScreenMobile.tsx`. Non-blocking -- a confirmation prompt. |
| `post-edit-dual-screen-parity.sh` | PostToolUse | Edit/Write/Create | After edits to either screen file, diffs their `useDuelController` import lists and emits a parity checklist on divergence. Non-blocking. |
| `post-edit-documentation-gate.sh` | PostToolUse | Edit/Write/Create | After any `src/` edit, checks git working tree for doc file changes. Prints the documentation checklist if none are found. Non-blocking. |
| `post-edit-encoding-hygiene.sh` | PostToolUse | Edit/Write/Create | After any JS/TS file edit, scans for raw emoji, smart quotes, and em/en-dashes. Prints offending lines with line numbers. Non-blocking. |

**Engine guard:** The owner's yes covers that file until their next prompt, so finish the approved work
there. It covers no other work. If they say no, leave that edit out. Never write to a
protected file in a way the hook can't see, such as a shell command.

**Hook failure:** If a hook script errors internally, Claude Code logs the error and
continues -- hooks are advisory infrastructure, not a hard dependency of the build.

**Adding hooks:** Register new scripts in `.claude/settings.json` under the appropriate
`PreToolUse` or `PostToolUse` array. Use the `matcher` field to scope by tool name.

### Mobile/Desktop Isolation
All mobile UI changes must be scoped behind `isMobile` guards or `@media` rules.
Mobile changes must not impact the desktop experience. Desktop changes must not break mobile.
The `useIsMobile` hook lives at `src/hooks/useIsMobile.ts` (640px breakpoint).

### Player Targeting

See `docs/MOBILE_VS_PC.md` — Player-target effects (draw3 / Ancestral Recall).

### TutorModal

See `docs/COMPONENT_REGISTRY.md` — TutorModal and `docs/SYSTEMS.md` — Tutor Framework.

### Emoji in JSX
Emoji in JSX must use Unicode escape expressions to survive rewrites without corruption.
Example: `{'\u{1F480}'}` not the raw emoji character.

---

## System Separation

World Map, Duel Engine, and Card Database logic must remain strictly separated.
State transitions between systems (e.g., overworld → duel) must be explicitly defined.
Do not blur these boundaries.

### Overworld Structure Types

See `docs/SYSTEMS.md` -- Section 22: Overworld Structure Types.

---

## Learn Mode

`learn.html` is a second Vite entry for an unofficial MTG teaching app built on DuelCore. Full spec in `docs/LEARN_MODE.md`.

- `src/learn/engine/puzzleRunner.ts` is the only file under `src/learn/` that may import from `src/engine/` or `src/data/`. `src/learn/engine/puzzleChecker.ts` imports only from `./types` and `./puzzleRunner`.
- New exercise content must pass `npm run learn:check` with zero errors. Every new skill tag needs a matching entry in `THEME_CHECKS` or `MULTI_THEME_CHECKS`, written in the same prompt that introduces the tag.

### Learn Mode <-> duel UI boundary (revised at L3, scenario mode)

The old rule -- "Learn Mode prompts never edit engine, data, hook, or UI files
outside `src/learn/`" -- is retired. L3 (duel UI scenario mode) made it false:
Learn Mode now renders exercises on the real duel screen. What replaces it:

**What Learn Mode MAY import from outside `src/learn/`:**

| From | What | Who |
|---|---|---|
| `src/DuelScreen.tsx`, `src/ui/Mobile/DuelScreenMobile.tsx` | the components, as components | `src/learn/ui/ScenarioLesson.tsx` only |
| `src/ui/duel/ScenarioOverlay.tsx` | the lesson-chrome shell | `src/learn/ui/ScenarioChrome.tsx` only |
| `src/hooks/useIsMobile.ts` | the breakpoint hook | `src/learn/ui/ScenarioLesson.tsx` only |
| `src/types/duel.ts` | `DuelConfig`, `ScenarioPanelContext` | type-only imports, anywhere under `src/learn/` |
| `src/engine/`, `src/data/` | anything | `src/learn/engine/puzzleRunner.ts` only -- unchanged |
| `src/utils/scryfallArt.js`, `src/utils/useCardArt.js` | the utilities, as utilities | `src/learn/ui/LearnCard.tsx` only |

**What stays forbidden, without exception:**

- No Learn Mode file may import `DuelCore.js`, `AI.js`, `cardHandlers.js`,
  `phases.js`, `layers.js`, `cards.js`, `rulesets.js` or any other
  `src/engine/` or `src/data/` module except through `puzzleRunner.ts`. Learn
  UI code that needs a value from there reads a constant `puzzleRunner.ts`
  re-exports (e.g. `SCENARIO_RULESET`).
- No Learn Mode file may import `useDuel.js` or `useDuelController.ts`
  directly. A scenario reaches the engine only by handing a `DuelConfig` to a
  duel screen.
- Learn Mode never mutates GameState. Scenario mode restricts which actions the
  UI OFFERS; DuelCore stays the sole authority on legality and every outcome.
- No Learn Mode code reads or writes a `shandalar:` key (see below), and
  scenario mode does not write the campaign duel save.
- A duel screen, a duel UI component, or a hook must never import from
  `src/learn/`. The dependency runs one way only. `ScenarioOverlay` is
  content-agnostic for exactly this reason.

**Prompt scope.** A Learn Mode prompt may now edit the duel UI files named
above when the work is scenario mode. It still may not edit protected engine
files (see "Protected Files") without the owner's approval,
and a Learn Mode prompt that needs a DuelCore change is still a STOP until a
separate engine prompt lands it.

Scenario mode's own contract lives in `docs/LEARN_MODE.md` and
`docs/ENGINE_CONTRACT_SPEC.md` S6.3.

- Every exercise in `src/learn/data/` must pass `src/learn/__tests__/units.test.ts`. Never edit exercise data just to make a test pass.
- Tests use the `learn` Vitest tag and the `@learn-` Playwright title prefix. Run with `npm run test:targeted -- @learn`.
- The save layer lives in `src/learn/persistence.ts` and uses the `learn:` key prefix (`learn:progress`). No Learn Mode code may read or write a `shandalar:` key.

## Documentation — Tiered Update Policy

Not every change requires updating every doc. Use the trigger conditions below.
Updating a doc when its trigger condition is not met is as wrong as skipping it when it is.

### Tier 1 — Update only on structural/architectural changes

| Doc | Update when... |
|---|---|
| `CLAUDE.md` | Agent operating rules change, protected file list changes, or architectural boundaries are formally revised. **Never** update for card implementations, bug fixes, or UI work. |
| `docs/SYSTEMS.md` | A new mechanical system is added, or an existing system's behavior is formally changed. Not for individual card implementations or bug fixes. |
| `docs/ENGINE_CONTRACT_SPEC.md` | System boundary contracts between DuelCore, AI, or UI layers change. |

### License & Third-Party Provenance Policy

This project is GPL-3.0-or-later. The following rules are binding for all future prompts:

1. Any code adapted, translated, or closely derived from a GPL-3.0 source
   (currently: Card-Forge/forge) must carry a comment at the point of
   adaptation identifying the source, e.g.:
   `// Adapted from Card-Forge/forge (<path>), GPL-3.0. See THIRD_PARTY_NOTICES.md.`
2. Every such adaptation must have a corresponding entry added to
   `THIRD_PARTY_NOTICES.md` in the same prompt that introduces it — not
   deferred to a later cleanup pass.
3. Card oracle text/rules correctness is still governed exclusively by
   Scryfall's current oracle text (existing project rule, unchanged). Forge
   source is a reference for implementation *pattern* only — Forge's own
   `Oracle:` annotations can be stale and must never be trusted as the
   authoritative effect text.

### Tier 2 — Update on most feature work

| Doc | Update when... |
|---|---|
| `docs/MECHANICS_INDEX.md` | Any new mechanic, card effect handler, or card group is implemented. Add a traceability entry. |
| `docs/CURRENT_SPRINT.md` | A sprint deliverable is completed or the "Up Next" list changes. |

### Tier 3 — Update only for structural changes

| Doc | Update when... |
|---|---|
| `docs/gdd.md` | A phase completes or design intent formally changes. Routine card work does not warrant a changelog entry. |
| `docs/COMPONENT_REGISTRY.md` | A new component is added, renamed, or removed. |

### Milestone doc (outside the per-prompt cadence)

`docs/ROADMAP.md` — milestone-level planning doc. Updated only at milestone boundaries (not per-feature, per-card-batch, or per-sprint). Not part of the Tier 1/2/3 per-prompt update cadence.

### Quick Reference for Card Implementation Prompts

Card implementation prompts (handler groups, stub fills, missing card entries) should typically
update **only** `docs/MECHANICS_INDEX.md` and `docs/CURRENT_SPRINT.md`. No other docs unless
a trigger condition above is explicitly met.

---

## Key File Map
```

src/engine/DuelCore.js       — sole GameState mutation authority
src/engine/AI.js             — read-only AI planner; outputs GameAction[]
src/engine/aiCards.js        — what the AI knows about each kind of card (read-only, used by AI.js)
src/engine/cardHandlers.js   — card effect resolution (called by DuelCore)
src/engine/phases.js         — phase constants and sequence
src/engine/MapGenerator.js   — overworld map generation
src/engine/EnemyAI.js        — overworld enemy movement
src/data/cards.js            — card database (CARD_DB + ARCHETYPES)
src/data/keywords.js         — authoritative keyword string registry
src/data/rulesets.js         — ruleset config objects (read-only)
src/hooks/useDuel.js         — React ↔ DuelCore adapter (dispatch only)
src/hooks/useIsMobile.ts     — 640px breakpoint mobile detection hook
src/utils/scryfallArt.js     — Scryfall art fetch/cache pipeline
src/utils/useCardArt.js      — React hook for card art
src/OverworldGame.jsx        — overworld game loop
src/DuelScreen.tsx           — active duel screen (design-system component tree)
tests/scenarios/                        — scenario-based regression tests (one file per bug/feature)
tests/scenarios/_template.test.js       — copy this to start a new scenario
src/engine/__tests__/_factory.js        — shared test factories; import from here, do not duplicate
docs/SYSTEMS.md              — mechanical specifications (source of truth)
docs/gdd.md                  — design intent and phase history
docs/CURRENT_SPRINT.md       — active sprint state
docs/MECHANICS_INDEX.md      — mechanic-to-code traceability
docs/COMPONENT_REGISTRY.md   — component inventory
docs/ENGINE_CONTRACT_SPEC.md — system boundary contracts
docs/AI.md                   — AI role definitions
docs/TEST_AUDIT_LOG.md       — test:audit hard-stop failure log

```
---

## Anti-Patterns — Never Do These

- Invent new mechanics not defined in `docs/SYSTEMS.md`
- Modify `SYSTEMS.md` without an explicit architecture proposal
- Mix design intent with implementation logic
- Use `Math.random()` in gameplay code
- Hard-code if/else chains for card effects instead of using the handler system
- Assume "common sense" MTG rules not defined in `docs/SYSTEMS.md`
- Touch engine files while working on a UI bug
- Skip documentation updates
- Introduce raw emoji characters into JSX files
- Duplicate makeState/makeCreature/makeLand/makeSpell factory functions in test files
  instead of importing from `src/engine/__tests__/_factory.js`

---

## Testing

### Default testing policy -- targeted, not full-suite

**Targeted testing is mandatory, not optional.** For any prompt that edits files under
`src/`, run `npm run test:targeted -- <tag1> <tag2> ...` for the tag(s) that match the
files changed (see the lookup table below), then `npm run test:audit -- <same tags>`
once targeted passes. This is the default for every scoped change -- do not skip straight
to a full-suite run because it "feels safer."

**The two halves of `test:targeted -- @engine` are not equally usable (measured
2026-09-18, partially repaired 2026-09-19).** The Vitest half runs in about 15
seconds and is green. The Playwright half takes about 80 minutes and has
**~200 pre-existing failures**, down from the 261 across 33 spec files verified
on a clean `origin/main` at `0fb0ecd`. Until that baseline is repaired:

- Run the Vitest half on every `src/engine/` change. It is fast, green, and a
  genuine gate. `npx vitest run --tags-filter engine` gives just that half.
- Do **not** treat the Playwright half as a per-prompt gate. Run the specific
  spec files your change plausibly touches, and compare any failure against the
  reference baseline in `docs/TEST_AUDIT_LOG.md` (2026-09-18, Finding 3) before
  reporting it as a regression. A failure already on that list is not yours.
  Check the 2026-09-19 entry above it too -- five spec files have since been
  repaired and are no longer expected to fail.
- **The baseline carries a +/- ~3 flake band.** A few specs are genuinely
  flaky on clean `origin/main` with `retries: 0` -- `overworld-sprites.spec.ts`
  fails a different test on each run. Expect churn in both directions. Re-run a
  suspect spec two or three times before calling it a regression.
- A prompt that cannot clear the Playwright half is not thereby blocked. Say
  which specs you ran and what they did.

This is a known, documented gap, not licence to skip verification. The
underlying causes are concentrated. Causes 1, 2 and 4 were repaired on
2026-09-19 (61 tests: 56 fixed, 5 converted to honest `hasTouch` skips). What
remains is dominated by cause 3 -- `window.__duelState()` is a render-time
snapshot, so a spec that dispatches and reads without waiting sees pre-dispatch
state. That is an architectural mismatch, not a single-point fix, and it is its
own prompt.

`npm test` and `npm run test:e2e` run the **entire** suite unscoped (~350+ Vitest cases
plus ~340+ Playwright specs, doubled again by the `mobile-chrome` project -- 600-700+
individual test executions). Do not run these bare commands by default. Only run the
full suite when Chris explicitly asks for it -- a full-suite or
pre-merge/pre-release validation request. A `test:audit` failure is NOT
itself permission to run the full suite. See the escalation path below.

Doc-only changes (nothing under `src/` touched) need no test run at all. Verification for a
doc-only prompt is `git status --porcelain` plus whatever content greps the prompt specifies.
A doc-only prompt that demands a test run is over-specified -- follow this rule, not the prompt.

**Learn Mode pinned baseline (as of 2026-09-18, Tier 1 release-ready).** When a prompt says "same as main," it means
these numbers:

| Command | Expected |
|---|---|
| `npm run learn:check` | `0 error(s), 1 warning(s).` |
| `npm run test:targeted -- @learn` | 237 Vitest passing, 93 Playwright passing |
| `npx playwright test tests/e2e/learn-slice.spec.ts` | 20 passing (10 cases x chromium + mobile-chrome) |
| `npx playwright test tests/e2e/learn-persistence.spec.ts` | 10 passing (5 cases x chromium + mobile-chrome) |
| `npx playwright test tests/e2e/learn-scenario.spec.ts` | 33 passing, 1 skipped (Learn-S3 is mobile-only) |
| `npx playwright test tests/e2e/learn-card-art.spec.ts` | 10 passing (5 cases x chromium + mobile-chrome) |
| `npx playwright test tests/e2e/learn-blocking.spec.ts` | 20 passing (10 cases x chromium + mobile-chrome) |

Moved at L3 (2026-09-18, scenario mode): Vitest 160 -> 177 (`scenarioMachine.test.ts`,
17 cases) and Playwright 30 -> 55 (`learn-scenario.spec.ts`, 13 cases at both viewports,
one of which is mobile-only).

Moved at L3b (2026-09-19, best-defense grading): Vitest 177 -> 184 (7 cases on
`gradeDeclaredAttack` in `puzzleRunner.test.ts`) and Playwright 55 -> 57 (Learn-S16 at both
viewports; Learn-S14/S15 are `test.fixme` and counted as skips, not passes).

Moved at L4b-2 (2026-09-23, card art): Playwright 57 -> 67 (`learn-card-art.spec.ts`, 5 cases
at both viewports). No Vitest change -- this milestone's coverage is Playwright-only, per its
own prompt. `learn-card-art.spec.ts` is also registered in `playwright.config.js`'s
`mobile-chrome` `testMatch` list, same as the other `learn-*` spec files.

Moved at the duel board height fix (2026-09-24): Playwright 67 -> 73. Learn-S14/S15 are no longer
`test.fixme` and pass at both viewports (+4), and Learn-S17, the board-height regression lock,
is new at both viewports (+2). No Vitest change.

Moved at L5 slice 1 (2026-09-30, player-side blocking): Vitest 184 -> 237 (32 runner cases on
the `COMBAT_BLOCKERS` build path, `resolveBlocks`, combat goals, `gradeDeclaredBlocks` and the
division arithmetic; 8 checker cases on block enumeration, the division gate and the blocking
theme checks; 3 content rules; 10 replays of the four new exercises' solutions and wrong lines)
and Playwright 73 -> 93 (`learn-blocking.spec.ts`, 10 cases at both viewports, registered in
`mobile-chrome`'s `testMatch`).

Pass counts only. Do not treat skip counts as baseline -- they vary with how the runner reports
and have already been reported two different ways for the same command. Update this table in the
prompt that legitimately changes a number, never silently.

### Unit tests (Vitest)
```
npm run test:targeted -- @engine @overworld     # DEFAULT: run only tagged tests
npm run test:audit -- @engine                   # DEFAULT: audit a random untouched tag area
npm test                     # full suite -- audit-failure escalation or explicit user request only
npm run test:e2e             # full Playwright suite -- same restriction
npm run test:e2e:ui          # Playwright UI mode
```

### Test locations

All Playwright e2e specs now live in `tests/e2e/` (consolidated 2026-06-24 from the former `e2e/` split). Vitest unit tests are in `src/engine/__tests__/`, `src/hooks/__tests__/`, and `tests/scenarios/`.

### Tag taxonomy

Every `test.describe` block carries a tag prefix in its title for human
readability. Playwright still filters on that title text via `--grep`.
Vitest no longer does — `--testNamePattern` does not reliably scope Vitest in
this repo (confirmed: it has no filtering effect at all as of Vitest 4.1.5).
Vitest test files instead carry a `@module-tag <name>` JSDoc header (Vitest
4.1's native tag system, defined in `vite.config.js`), filtered via
`--tags-filter`. `scripts/run-targeted.js` and `scripts/run-audit.js` already
do this — you don't need to pass `--tags-filter` yourself.

Four tags are defined:

| Tag | Coverage |
|---|---|
| `@engine` | Duel engine: DuelCore, AI, MCTS, phases, combat, cardHandlers, cast-flow |
| `@overworld` | Overworld/map/dungeon/sprite/structure specs and scenario tests |
| `@mobile` | Any describe with a mobile viewport; desktop/mobile parity pairs |
| `@premodern` | Premodern card pool structural integrity tests |

Tags are additive prefixes: `@engine @mobile Combat parity [mobile]` means the test belongs to both the engine and mobile areas.

Persistence tests (`@persistence`) were removed pending a save-state retool; see `src/hooks/usePersistence.ts` for the untested hook they used to cover.

### File path -> tag lookup

Use this to pick the tag(s) for `test:targeted`/`test:audit` mechanically instead of guessing.
A change often matches more than one row -- pass all matching tags. If a touched file isn't
covered here, fall back to the tag taxonomy table above.

| Path pattern | Tag(s) |
|---|---|
| `src/engine/DuelCore.js`, `AI.js`, `MCTS.js`, `cardHandlers.js`, `phases.js`, `layers.js` | `@engine` |
| `src/hooks/useDuel.js`, `useDuelController.ts`, `usePhaseAdvance.ts` | `@engine` |
| `src/DuelScreen.tsx`, `src/ui/duel/*`, `src/ui/Battlefield/*`, `src/ui/Card/*`, `src/ui/Hand/*`, `src/ui/Stack/*`, `src/ui/ActionBar/*`, `src/ui/Phase/*` | `@engine` |
| `src/engine/MapGenerator.js`, `DungeonGenerator.js`, `EnemyAI.js` | `@overworld` |
| `src/hooks/useOverworldController.js` | `@overworld` |
| `src/OverworldGame.jsx`, `src/ui/overworld/*`, `src/ui/dungeon/*` | `@overworld` |
| `src/hooks/useIsMobile.ts`, `src/ui/Mobile/*`, `DuelScreenMobile.tsx`, `OverworldGameMobile.jsx`, any `isMobile`/`@media`-guarded code | `@mobile` |
| `src/data/cardsPremodern.js`, premodern pool structural files | `@premodern` |
| `src/data/cards.js`, `src/data/keywords.js` | `@engine` (add `@premodern` too if the change is premodern-pool-specific) |

### Targeted and audit scripts

`npm run test:targeted -- @tag1 @tag2` runs both Vitest and Playwright for the given tags (OR-combined). This is the default command for scoped changes -- see policy above.

`npm run test:audit -- @tag1` picks one random tag from the untargeted remainder, runs its full suite, and exits non-zero with a **STOP** message if anything fails. **An audit failure is a hard stop** -- it means the current change has a side effect outside its declared scope:

```
1. STOP. Do not run the full suite automatically.
2. Document the failure in `docs/TEST_AUDIT_LOG.md` -- date, which tag/file
   was audited, which specific test(s) failed, and your diagnosis. Check
   that file first too: if the same file/tag failed before with the same
   signature, you may be looking at an already-logged, already-diagnosed
   issue rather than a fresh one.
3. Report to Chris: point to the log entry, plus a short summary.
4. Wait for Chris's permission before running `npm test && npm run
   test:e2e` or any broader diagnostic command.
5. Only resume the original task once Chris has responded.
```

**Three outcomes per half, not two.** Both scripts report each half (Vitest,
Playwright) as exactly one of **PASSED**, **FAILED**, or **NO TESTS MATCHED**.
The third is neither of the other two: it means the tag has no tests of that
kind, so that half verified nothing. It does not fail the run and does not make
it a pass.

Read it as a coverage gap, not a green light. A run ending in
`PARTIAL audit for tag: <tag>` checked only one half; a run ending in
`NOTHING AUDITED for tag: <tag>` checked nothing at all and tells you nothing
about your change. Neither is grounds for a STOP, and neither is grounds for
claiming the tag audited clean.

Two tags are in this state today: `@premodern` has no Playwright specs, and
`@mobile` has no Vitest files (mobile coverage here is Playwright-only). Before
this was reported, `@premodern` produced a false hard STOP on every audit and
`@mobile` produced a silent false pass. See `docs/TEST_AUDIT_LOG.md`,
2026-09-18, Findings 5 and 6.

A **FAILED** half is still a hard stop, and the protocol above is unchanged.

### Playwright setup (one-time)
```
npx playwright install chromium
```

### Sandbox entry point
Navigate to `/?duel=sandbox` to bypass the title screen and boot directly
into a duel using `public/sandbox-decklist.txt`.

URL params:
- `?duel=sandbox` -- required to activate sandbox mode
- `?aiSpeed=0` -- set AI delay to 0 ms (use in all e2e tests)
- `?cards=card_id,card_id` -- prepend specific card IDs to the player deck;
  basic lands to cover their mana costs are automatically prepended alongside them
- `?board=dom` -- turn off the PixiJS board renderer and draw cards with the DOM
  (see `docs/COMPONENT_REGISTRY.md` -- `PixiBoardLayer`)

### Escape hatches (sandbox mode only)
```
window.__duelDispatch(action)   // drive the engine directly from page.evaluate
window.__duelState()            // read current GameState snapshot
window.__pixiBoard()            // drawn position of every Pixi board card (read-only)
```

While the Pixi board is live, DOM cards have `opacity: 0` but stay clickable and
"visible" to Playwright. Assert on game state or DOM attributes, not on pixels.

### data-testid inventory
| testid | element |
|---|---|
| `duel-screen` | DuelScreen wrapper div |
| `sandbox-loading` | loading placeholder during decklist fetch |
| `phase-bar` | PhaseBar container (both viewports) |
| `phase-active` | currently active phase pill |
| `phase-pip-<PHASE>` | inactive phase pill |
| `cast-button` | Cast / Play action button |
| `cancel-button` | Cancel action button |
| `undo-taps-button` | Undo Taps action button |
| `pass-priority-button` | Pass Priority action button |
| `end-turn-button` | End Turn action button |
| `hand-card-<iid>` | individual card in player hand (desktop) |
| `hand-card` | individual card in player hand (mobile; carries `data-iid`) |
| `bf-card-<iid>` | battlefield card or land pip, both viewports |
| `action-bar` | mobile action bar container |
| `scenario-overlay` | lesson chrome shell (scenario mode only) |
| `scenario-title` | exercise title in the lesson chrome |
| `scenario-prompt` | exercise prompt text |
| `scenario-hint` | hint text, once revealed |
| `scenario-rejection` | refused-action explanation |
| `scenario-feedback` | graded result; `data-outcome` is success/fail/error |
| `scenario-<id>-button` | lesson chrome button: hint, check, retry, exit |
| `scenario-collapse-toggle` | mobile-only show/hide for the lesson chrome |
| `scenario-shell` | pre-mount wrapper while the seed state is built |
| `scenario-loading` | placeholder during scenario load |
| `scenario-load-error` | shown when the seed state could not be built |
| `pixi-board-layer` | PixiJS board host (both duel screens); `pixi-board-canvas` is its canvas |

---

## Card Tools MCP Server

Located at `tools/card-mcp-server/`. Provides five tools for card database work:

| Tool | Purpose |
|------|---------|
| `shandalar_card_lookup` | Oracle text + metadata for any card; pool cache first, Scryfall fallback |
| `shandalar_audit_crossref` | All cards in a handler group (A-P) with oracle text |
| `shandalar_stub_validator` | Cross-check cards.js stubs against pool JSON; flag drift |
| `shandalar_rules_conflict` | Card oracle text + rulings alongside a proposed implementation |
| `shandalar_missing_card_gen` | Generate a cards.js entry for a missing card |

**Setup:** `cd tools/card-mcp-server && npm install && npm run build`

**Claude Code config:** See `tools/card-mcp-server/README.md` for `.claude/settings.json` snippet.

**Note:** Server reads `scryfall/shandalar-card-pool.json` at startup. If the file is missing, it fails immediately with a clear error message.

**Browser artifact:** `tools/card-mcp-server/artifact/shandalar-card-tools.jsx`
A Claude.ai artifact providing a browser UI for all five tools above. Uses the Anthropic
API with a live Scryfall tool-use loop — no local server required. Use this for ad-hoc
card validation, stub checking, and missing card generation directly in Claude.ai.

---

## Reference Documents

- [`docs/SYSTEMS.md`](docs/SYSTEMS.md) -- mechanical truth
- [`docs/AI.md`](docs/AI.md) -- full AI role definitions
- [`docs/ENGINE_CONTRACT_SPEC.md`](docs/ENGINE_CONTRACT_SPEC.md) -- system contracts
- [`docs/LVL5_MTG_JUDGE.md`](docs/LVL5_MTG_JUDGE.md) -- rules arbiter protocol
- [`CONTRIBUTING.md`](CONTRIBUTING.md) -- contribution guidelines
- [`docs/DECISIONS.md`](docs/DECISIONS.md) -- closed architectural decisions
- [`docs/TEST_AUDIT_LOG.md`](docs/TEST_AUDIT_LOG.md) -- `test:audit` hard-stop failure log

See [docs/DECISIONS.md](docs/DECISIONS.md) for confirmed architectural decisions and MCTS design records.

See [docs/SYSTEMS.md](docs/SYSTEMS.md) -- Continuous Effects and Aura Mechanics for layer system, aura patterns, lord effects, protection, pump routing, and individual card mechanic specs.

See [docs/SYSTEMS.md](docs/SYSTEMS.md) -- Tutor Framework.

See [docs/CURRENT_SPRINT.md](docs/CURRENT_SPRINT.md) -- Completed Work Archive.

See [docs/MECHANICS_INDEX.md](docs/MECHANICS_INDEX.md) -- Bug Fix Log.
