# Card scripts

Status: Phases 1 and 2 are done, and this proposal is closed. Phase 3 continues in `docs/TEMPEST_PLAN.md`. The sections below
are as they were approved, with the results in 6 and 10. The owner decided that card scripts get a test after Spectral Chaos and before Premodern
(`CARD_SETS_PLAN.md`, "Order"). The owner approved the design and the pilot cards on 2026-12-30, and Phase 1 is built
(section 10).
Date: 2026-12-30. Base: `origin/main` at `ef284c7`, after the DuelCore split.

This version replaces the one of 2026-12-28. That one put a `script` field on the card and a second interpreter
beside the engine. Section 3 says why that doesn't fit.

---

## 1. Problem

Most card effects are code. A card names an effect (`effect: "pumpPower"`), and the engine has a case for that
name in `resolveEff` (`DuelCore.js`) or an entry in `MORE_EFFECTS` (`core/effects.js`). The numbers are usually
part of the code, so "+2/+0" and "+1/+0" can be two effects. A card with a new combination of known actions needs
a new name and new engine code.

This matters for two things:

- **Premodern.** `cardsPremodern.js` lists 5,408 cards, and 505 are playable today. By the comparison in
  `CARD_SETS_PLAN.md`, 13 % of the new ones are keywords or an ability we have with other numbers, and another
  30 % are close to one we have. That compared wording only. Section 10 has what scripts really reach.
- **Three Spectral Chaos cards.** Negate, Numerical Hack and Some Enchanted Evening change numbers and signs in
  the texts of other cards. They can't work while those numbers are in code.

## 2. Goal and test of success

A card that only combines known actions needs a data entry and nothing else: no engine code, no AI code and no
Godot code.

The pilot succeeds if that is true for the new cards in it (section 5). If they still need code in several places,
stop there.

## 3. What the code requires of a design

| Fact | What follows |
|---|---|
| An ability goes on the stack as a copy of its card with the ability's effect swapped in (`ACTIVATE_ABILITY` in `DuelCore.js`). | Steps belong to the spell, ability or trigger, not to the card. The copy must carry the ability's `steps`. |
| Only `DuelCore.js`, `core/` and `layers.js` import from `core/`. | The step runner lives in `core/`, next to the damage, destroy and pump functions that it calls. |
| Color Hack and Sleight of Mind rewrite a fixed list of fields (`HACKED_FIELDS` in `core/effects.js`). | A spell's `steps` join that list. Steps on abilities are inside `activated`, which is on it, but need a test. |
| Fusion merges the ability lists of two creatures. | Abilities with steps stay in the same lists, so this keeps working. |
| `AI.js`, `aiCards.js` and `src/session/cardSupport.js` decide by effect name. | Each needs one `script` entry that reads the steps. Without it, the AI can't play the card and the Godot duel refuses the deck. |
| Triggers have their own dispatch on `effect.type` (`core/triggers.js`). | Triggers need their own `script` type that calls the same runner. |

## 4. Design

One more effect name, `script`, whose behavior is a list of steps in the card's data. There is no second system:
costs, limits, timing, targeting, the stack and countering work as they do today.

```js
// A spell
{ effect: "script", target: "creature",
  steps: [{ op: "damage", to: "target", amount: 3 }, { op: "draw", who: "caster", amount: 1 }] }

// Abbey Matron: {W}, {T}: This creature gets +0/+3 until end of turn.
{ activated: { cost: "W,T", effect: "script",
  steps: [{ op: "pump", to: "self", power: 0, toughness: 3 }] } }
```

- **Where it runs.** A new file, `src/engine/core/scripts.js`, holds one handler for each op. `MORE_EFFECTS` gets
  one entry, `script`, that runs the steps in order.
- **Ops.** A closed set. Start with `damage`, `draw`, `gainLife`, `destroy`, `pump`, `grantKeyword`,
  `addCounters`, `addMana` and `createToken`, and add one only when a card needs it. Each op is listed in
  `SYSTEMS.md`.
- **Targets.** A spell or ability names one filter from the lists that `cardSupport.js` already has. The player
  picks the target through the existing action flow. The runner never picks one.
- **Numbers.** An amount is a number, or `"x"` for the X that was paid. Nothing computed until a card needs it.
- **Triggers.** The events of `SYSTEMS.md` 17.3, with `effect: { type: "script", steps: [...] }`.
- **Mistakes.** A test checks every script in the card data for unknown ops and fields, so a bad card fails in
  testing. In a duel, an unknown op does nothing and logs a `script-error` line.
- **Not in scope.** Continuous effects, replacement effects and costs keep their present form (`layerDef` and the
  others). A card that needs something the ops can't say stays in code. That is normal, not a failure.

### Why not the alternatives

- **Forge's scripts.** A large language of its own, made for Forge's engine. Forge stays a reference for how a
  card works, with the provenance comment and `THIRD_PARTY_NOTICES.md` entry that `CLAUDE.md` requires.
- **Effect objects built in code**, as in `b0realis/ShandalarGodot`. Easier to type-check, but the numbers stay
  inside code, so it doesn't help with the three text-changing cards.

## 5. Phases

The owner reviews each phase before the next one starts.

**Phase 1: the runner and the pilot.**

The two come together, because a runner without cards proves nothing.

1. `core/scripts.js`, the `script` entries for spells, abilities and triggers, and the one-line change in
   `ACTIVATE_ABILITY` that carries `steps`.
2. The `script` entry in `AI.js`, `aiCards.js` and `cardSupport.js`, and button labels built from the steps.
3. About 10 **new** cards, taken from Tempest because Premodern starts there. Include a spell, an activated
   ability and a trigger. Spectral Chaos has none left to use, apart from the three text-changing cards. The new cards go in a small file of their own, because `cardsPremodern.js` is generated.
4. About 5 **existing** cards, converted, with a parity test on a shared table: same seed, same actions, same
   resulting state.

Report after the pilot: how many of the new cards needed only data, what the others needed, and how many of the
2,100 or so "other numbers" and "close" Premodern cards the ops could cover, based on a sample.

**Phase 2: the three text-changing cards.** See section 6.

**Phase 3: Premodern, block by block**, with scripts for the cards that fit and code for the rest.

Existing cards are converted only when there is a reason: a text-changing card needs their numbers, or their code
is being changed anyway. Converting all of them is not planned.

## 6. Negate, Numerical Hack and Some Enchanted Evening

**Done on 2026-12-31, the second way below.** The number places of cards are named in `src/data/cardNumbers.js`, and `core/numbers.js`
changes them. `docs/SYSTEMS.md` Section 37 has the rules, and what stays as printed.

Scripts make these possible for cards that have steps, because the numbers and signs are data. They do not make
the three work on the hundreds of cards whose numbers are still in code.

There are two ways to finish them, to be picked after the pilot:

- **Convert every card that has a number in its text.** Complete, and a large job.
- **Name the number places of unconverted cards**, as `hackPlaces` already names the color and land words of a
  card. Smaller, but it is more code in the engine.

The pilot must not promise either. It only shows whether changing a number in `steps` is enough for one card.

## 7. Files, tests and docs

| File | Change | Protected |
|---|---|---|
| `src/engine/core/scripts.js` | New: the runner | Yes (`core/`) |
| `src/engine/core/effects.js` | The `script` entry, `HACKED_FIELDS` | Yes |
| `src/engine/core/triggers.js` | The `script` trigger type | Yes |
| `src/engine/DuelCore.js` | Carry `steps` onto an ability's stack item | Yes |
| `src/engine/AI.js` | Read steps when choosing plays and targets | Yes |
| `src/data/cards.js` | Converted pilot cards | Yes |
| `src/engine/aiCards.js`, `src/session/cardSupport.js` | The `script` entry | No |
| New card file and other set files | Pilot cards | No |

The engine guard asks before each protected file.

Tests: `npm run test:targeted -- @engine @overworld`, `npm run test:audit` with the same tags, and
`npm run godot:test`. One test for each op, one shared table for the cards. An audit failure is a hard stop.

Docs: a new `SYSTEMS.md` section and the new boundary in `ENGINE_CONTRACT_SPEC.md` once this is approved, then
`MECHANICS_INDEX.md`, `CURRENT_SPRINT.md` and the owner's answers in `DECISIONS.md`.

## 8. Decisions for the owner

1. **Design.** Approve `effect: "script"` with a list of steps (section 4)? Recommended.
2. **Pilot cards.** About 10 new Tempest cards and 5 existing ones? Recommended. They are only dealt in tests and
   the sandbox until Premodern is a card set the player can choose.
3. **Start.** The agreed order is after Spectral Chaos, and the only cards it is missing are the three that wait
   for scripts. The 9 Specials stay out. Start now, or finish G7 of
   `GODOT_CONVERSION_PLAN.md` (the cutover) first?

Answered on 2026-12-30: yes to 1 and 2. As for 3, Phase 2 came first. What comes next is in `docs/TEMPEST_PLAN.md`, Section 8.

## 9. Risks

- **AI quality.** The AI may play a scripted card worse than a hand-written one, because it sees only the steps.
  The pilot's converted cards show the difference.
- **Ops that grow into a language.** Conditions, loops and computed amounts are tempting. Leave a card in code
  instead, until several cards need the same thing.
- **Two ways to write one card.** New cards that fit the ops are written as scripts. This goes in `SYSTEMS.md`,
  so it doesn't depend on habit.
- **Gaps in section 3.** The list of places that read effect names may not be complete: hints, previews and
  stops in `src/session/` also do. The pilot duels must be played in the Godot game, not only tested.

## 10. Results of Phase 1 (2026-12-30)

- **The pilot cards:** 11 new cards need only their data entry. They were chosen to fit the ops, so this shows that
  the design works, not how many cards it covers.
- **Comparison:** 4 existing cards, written again as scripts inside the test, leave the same state as their code.
  Their data is unchanged.
- **Differences from section 5:** not all pilot cards are from Tempest, because few of its unbuilt cards have a
  simple trigger. A trigger can't pick a target yet.
- **Reach into Premodern:** a random sample of 60 unbuilt cards. 2 would be scripts today and 5 more need only
  keywords or mana abilities that the game already has, about 1 in 9. Targets for entry abilities and triggers,
  computed amounts, group pumps and losing life would raise that to about 1 in 5. This is far below the 43 % that
  section 1 suggests, which compared wording only. The sample is small and was judged by reading, not by building.
- **Played by hand:** the owner played the card tests in the Godot game. That showed two mistakes of the AI, with Pit Imp and Mogg
  Fanatic, and that a boost didn't say how long it lasts. All three are fixed.
- **Tempest, read in full (2026-12-31):** about 40 % of its cards would need only data after a longer list of additions.
