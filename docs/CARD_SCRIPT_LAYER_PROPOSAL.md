# Card Script Layer (proposal)

Status: proposed. Nothing in this document is approved for implementation yet. The owner must answer the
decisions in section 8 before any protected file is touched.
Date: 2026-12-28. Base: `origin/main` at `4138f6b`.
Author: planning pass, for handoff to an implementation agent.

---

## 1. Problem

Card behaviour is spread across three places, and the largest one is the least structured:

| Where | What it holds | Size today |
|---|---|---|
| `src/data/cards.js`, `cardSets.js`, `cardsPremodern.js`, `cardsSpectralChaos.js` | Card data: cost, type, keywords, and a few structured fields (`activated`, `upkeep`, `layerDef`, `etbCounters`) | about 7,200 lines of data |
| `src/engine/cardHandlers.js` | Hand-written `onResolve` handlers, keyed by card name | 70 lines, 3 handlers |
| `src/engine/DuelCore.js` | `resolveEff` switch cases, plus named special cases for individual cards | 15,443 lines |

Most card effects therefore live as code inside `DuelCore.js`. Adding a card with a new ability means editing a
protected file, adding a switch case, and writing tests for that case.

Two stale references should be fixed in passing, but not by this proposal:

- The header of `cardHandlers.js` names an `effectSchemas.js` file that does not exist in `src/engine/`.
- `cardHandlers.js` says `DuelCore` checks `EFFECT_SCHEMAS` before the switch. Nothing defines that table.

Both are recorded here so they are not mistaken for a working data layer.

## 2. Why now

- Spectral Chaos (429 cards, 293 playable today per `CARD_SETS_PLAN.md`) and Premodern (about 4,900 unimplemented cards) both need many new
  effect shapes. Writing every shape as a switch case in `DuelCore.js` will not scale.
- Structured fields already exist for simple cards (`activated: { cost, effect, mana }`, `upkeep: 'willowUpkeep'`).
  The direction is already data; there is no shared interpreter for it.
- The Godot build bundles `src/engine` and `src/data` into `godot/generated/engine.bundle.js`
  (`scripts/godot-bundle.mjs`). A card-script layer written in JavaScript reaches both builds with no extra work.
  A C# port is not needed.

## 3. What the Forge, rolottr/new-shandalar and ShandalarGodot projects show

- `b0realis/ShandalarGodot` (GPL-3.0, inspected 2026-12-28, reference only, no code adapted) is a complete Godot 4.7
  remake in GDScript. Each card is one file (`cards/sets/<set>/<card>.gd`) whose `CardScript.build()` returns a
  `CardData` built from composable effect objects (`DamageEffect`, `DestroyEffect`, ...). The file header holds the
  oracle text, implementation notes and the tests that cover the card. All state changes go through one surface,
  `MtgGame`. Relevant to this proposal: its code-as-data builder is an alternative to the declarative schema in
  section 4. It is easier to type-check and test, but needs a programmer to write each card. The section 4 choice
  should say why we pick declarative data over it. Any adaptation of its code needs the provenance comment and a
  `THIRD_PARTY_NOTICES.md` entry under the license policy in CLAUDE.md.

- `rolottr/new-shandalar` (inspected 2026-12-28, see the earlier comparison) runs a Rust engine that reads Forge
  card scripts. Its card behaviour is data, not per-card code.
- Card-Forge/forge is GPL-3.0, the same license as this repo. Our CLAUDE.md already allows Forge as an
  implementation reference (`SYSTEMS.md` 6.10 is an existing port), with provenance comments and
  `THIRD_PARTY_NOTICES.md` entries.
- Forge's script format is a large, Forge-specific language. Adopting it means importing its vocabulary and its
  quirks (`Oracle:` annotations can be stale, per CLAUDE.md). That is a large cost for a small card pool.

Recommendation: a small, Shandalar-specific schema (section 4), with Forge used only as a reference when a card's
mechanics are unclear. Oracle text stays governed by Scryfall, as CLAUDE.md already requires.

## 4. Proposed design

### 4.1 Where the layer sits

```
card data (src/data/*)            declarative effect scripts (new: src/engine/effects/)
        |                                   |
        +---------- read by ----------------+
                        |
                        v
   DuelCore.resolveEff  (sole mutator; calls the interpreter for scripted cards)
                        |
          precedence:  CARD_HANDLERS  >  script interpreter  >  legacy switch
```

- The interpreter lives in a new module, `src/engine/effects/`. It is pure: it takes a GameState, a card, targets
  and a seeded RNG, and returns a new GameState, like `cardHandlers.js` does today.
- `DuelCore.js` gains one call: "if the card has a script, run the interpreter". That is the only change to
  DuelCore. Cards without a script keep the old path. Nothing is removed in the first phase.
- `AI.js` and `aiCards.js` read scripts, read-only, to describe what a card does. They never run them.

### 4.2 Script shape (illustrative)

A script is a plain JS object attached to a card as `script`. Example:

```js
// Dragon Pup: {U}: flying until end of turn. {R}: +1/+0, at most twice each turn.
script: {
  abilities: [
    { kind: 'activated', cost: { mana: 'U' },
      effects: [{ op: 'grantKeyword', keyword: 'FLYING', to: 'self', duration: 'endOfTurn' }] },
    { kind: 'activated', cost: { mana: 'R' }, limit: { perTurn: 2 },
      effects: [{ op: 'modifyStats', power: 1, toughness: 0, to: 'self', duration: 'endOfTurn' }] },
  ],
}
```

Rules for the schema:

- A fixed, closed set of **ops** (for example `dealDamage`, `drawCards`, `destroy`, `grantKeyword`,
  `modifyStats`, `addCounters`, `addMana`, `moveZone`, `createToken`). Adding an op is a documented change to
  `SYSTEMS.md`, not a per-card change.
- **Triggers** use the event names already in `SYSTEMS.md` 17.3 (`ON_DAMAGE_DEALT`, `ON_CREATURE_DIES`, and so on).
  A trigger never invents a new event name without a `SYSTEMS.md` entry.
- **Targets** use a small filter vocabulary (`creature`, `land`, `artifact`, `controller: 'self' | 'opponent'`,
  `keyword`, `color`). Targets are chosen through the existing action flow, never inside the interpreter.
- **Durations**: `endOfTurn`, `untilSourceLeaves`, `permanent`. Anything else needs a `SYSTEMS.md` entry first.
- **Limits** (`perTurn`, `perGame`) are counted by DuelCore, not by the script.
- **Unknown op or field**: the interpreter returns the state unchanged and logs a `script-error` entry. It never
  throws. Tests catch the error; players see a log line, not a crash. This matches the "graceful fallbacks" rule.
- **No randomness** except through the seeded RNG passed in. No `Math.random()`.

### 4.3 What the layer must not do

- It must not mutate state directly. It returns a new state, and DuelCore applies it.
- It must not decide legality. DuelCore still validates every action before a script runs.
- It must not read `window`, the DOM, or any Godot API. It is pure JavaScript, so it works in Node, the browser,
  and inside the Godot bundle.
- It must not carry per-card names in its code. A card is identified by its script, not by a `switch`.

## 5. Scope and phases

Each phase ends with the owner's review. Nothing in a later phase starts until the earlier one has passed.

**Phase 0 (owner decisions, section 8).** No code.

**Phase 1: interpreter, no cards.**
- New `src/engine/effects/` with the op table, the trigger hook, and the unknown-op fallback.
- A single change in `DuelCore.js`: the script check placed before the legacy switch.
- Tests: one per op and one per trigger hook, using `src/engine/__tests__/_factory.js`. No card names in the tests.
- Docs: a new `SYSTEMS.md` section for the layer, after owner approval of this proposal.

**Phase 2: pilot, 10 cards.**
- Choose 10 cards that already work through the legacy path and have a structured field today (the Spectral Chaos
  creatures with `activated: { effect: ... }` are the natural set).
- Convert each to a script. Keep the legacy path in place. Add a parity test: the same seed, the same actions, the
  same resulting state, with and without the script.
- If any pilot card cannot reach parity, stop and write down why before continuing.

**Phase 3: migration by group.**
- Migrate one handler group at a time (the A-P groups in `shandalar_audit_crossref` are a usable grouping).
- Each group has a parity test on a shared table, not one test per card (per the "fewer tests" memory).
- Legacy switch cases are not deleted until the group has been played in both the web and Godot builds.

**Phase 4 (not scheduled): retire the legacy switch.** Only with an explicit owner request.

## 6. Protected files and approvals

The following changes need the owner's yes before the first write (engine guard hook):

| File | Change in this plan | Phase |
|---|---|---|
| `src/engine/DuelCore.js` | One call site for the interpreter | 1 |
| `src/engine/cardHandlers.js` | Only the stale header comment, if the owner wants it fixed | 1 (optional) |
| `src/engine/aiCards.js` | Read-only description of scripted cards, for the AI | 2 |
| `src/data/cards.js` and the set files | Add `script` fields to pilot cards | 2 and 3 |
| `src/engine/layers.js`, `phases.js` | Not touched by this plan | none |

New files under `src/engine/effects/` are not protected files, but the DuelCore call site makes the whole feature
an engine change, so the owner approves the feature as a whole.

`SYSTEMS.md` gets a new section. That needs an architecture proposal, which this document is intended to be, and
the owner's approval.

## 7. Documentation and tests

Docs, by the tiered policy in CLAUDE.md:

- `docs/SYSTEMS.md`: new section for the script layer (Tier 1, approved first).
- `docs/ENGINE_CONTRACT_SPEC.md`: the new boundary (DuelCore -> interpreter) (Tier 1).
- `docs/MECHANICS_INDEX.md`: one entry per migrated group (Tier 2).
- `docs/CURRENT_SPRINT.md`: phase status (Tier 2).
- `docs/DECISIONS.md`: record the owner's answers in section 8, once given.
- `THIRD_PARTY_NOTICES.md`: only if any Forge-derived code or data is adopted.

Tests, by the CLAUDE.md tag table:

- `npm run test:targeted -- @engine` for every phase.
- `npm run test:audit -- @engine` after each phase. An audit failure is a hard stop: log it in
  `docs/TEST_AUDIT_LOG.md` and report to the owner. Do not run `npm test` without asking.

## 8. Decisions the owner needs to make

1. **Schema source.** (a) Our own schema as in section 4, recommended. (b) Read Forge scripts directly, which
   means adopting Forge's vocabulary and GPL provenance for every script.
2. **Pilot cards.** (a) Spectral Chaos creatures that already have structured `activated` fields, recommended.
   (b) Another set.
3. **Start.** Approve Phase 1 now, or wait until the Godot milestone in `GODOT_CONVERSION_PLAN.md` is finished.
4. **Legacy switch.** Confirm that it stays in place until the owner asks for it to be removed (section 5, Phase 4).

## 9. Handoff to the implementation agent

Opus should:

1. Read this document, `docs/SYSTEMS.md` section 17 (triggers), `docs/ENGINE_CONTRACT_SPEC.md`, and
   `src/engine/cardHandlers.js`.
2. Stop and ask the owner for the decisions in section 8 before writing code.
3. After approval, do Phase 1 only. Ask for each protected-file write, as the engine guard requires.
4. Run `npm run test:targeted -- @engine` and `npm run test:audit -- @engine` and report results with output.
5. Not commit unless the owner asks. Commit messages carry the attribution lines set for this session.

## 10. Risks

- **DuelCore size.** The one call site is small, but a later merge conflict in a 15k-line file is likely. Keep the
  change to a single hunk.
- **Parity drift.** Two paths for one card can diverge. The parity test in Phase 2 is the guard; do not skip it.
- **Scope creep into rules.** Scripts can tempt us to add mechanics that `SYSTEMS.md` does not define. Section 4.2
  forbids this: a new op or event needs a doc entry first.
- **Bundle size.** The Godot bundle grows with every script. Measure it at the end of Phase 2.
